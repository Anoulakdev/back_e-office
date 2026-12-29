require("dotenv").config();

const express = require("express");
const fs = require("fs");
const path = require("path");
const morgan = require("morgan");
const cors = require("cors");
const compression = require("compression");
const prisma = require("./prisma/prisma");
const { auth } = require("./middleware/auth");
const { apiLimiter } = require("./middleware/rateLimiter");

const app = express();

// ซ่อน header X-Powered-By และเปิด trust proxy สำหรับ reverse proxy (Nginx/Load Balancer)
app.disable("x-powered-by");
app.set("trust proxy", 1);

// ป้องกัน MIME sniffing
app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  next();
});

// Middleware พื้นฐาน
app.use(compression());
app.use(morgan("dev"));
app.use(express.json({ limit: "10mb" }));
app.use(express.urlencoded({ extended: true, limit: "10mb" }));

const corsOptions = process.env.CORS_ORIGIN
  ? {
      origin: process.env.CORS_ORIGIN.split(",")
        .map((o) => o.trim())
        .filter(Boolean),
      credentials: true,
    }
  : undefined;
app.use(cors(corsOptions));

// Helper เสิร์ฟไฟล์อัปโหลดแบบ Non-blocking + ป้องกัน Path Traversal
const serveUploadedFile = (subFolder) => {
  const rootDir = path.join(__dirname, "uploads", subFolder);
  return (req, res) => {
    const safeFilename = path.basename(req.params.filename || "");
    if (!safeFilename || safeFilename === "." || safeFilename === "..") {
      return res.status(400).json({ error: "Invalid filename" });
    }

    return res.sendFile(
      safeFilename,
      { root: rootDir, dotfiles: "deny" },
      (err) => {
        if (err && !res.headersSent) {
          const status = err.statusCode === 403 ? 403 : 404;
          res.status(status).json({ error: "File not found" });
        }
      },
    );
  };
};

// File routes (มีทั้ง rate limit และ auth)
app.get("/upload/user/:filename", apiLimiter, auth, serveUploadedFile("user"));
app.get(
  "/upload/document/:filename",
  apiLimiter,
  auth,
  serveUploadedFile("document"),
);
app.get(
  "/upload/documentlog/:filename",
  apiLimiter,
  auth,
  serveUploadedFile("documentlog"),
);
app.get(
  "/upload/docexport/:filename",
  apiLimiter,
  auth,
  serveUploadedFile("docexport"),
);

// Rate limit general API requests
app.use("/api", apiLimiter);

// โหลดเฉพาะไฟล์ .js จากโฟลเดอร์ routers (กันไฟล์ระบบเช่น .DS_Store ทำให้แครช)
const routersDir = path.join(__dirname, "routers");
fs.readdirSync(routersDir)
  .filter((file) => file.endsWith(".js"))
  .sort()
  .forEach((file) => {
    app.use("/api", require(path.join(routersDir, file)));
  });

// Global error handler (ดัก JSON syntax error และ error ที่หลุดมาให้ตอบเป็น JSON เสมอ)
app.use((err, req, res, next) => {
  if (err?.type === "entity.parse.failed" || err instanceof SyntaxError) {
    return res.status(400).json({ message: "Invalid JSON payload" });
  }
  if (err?.type === "entity.too.large") {
    return res.status(413).json({ message: "Payload too large" });
  }
  console.error("Unhandled server error:", err);
  if (res.headersSent) {
    return next(err);
  }
  return res.status(err?.status || 500).json({ message: "Server Error" });
});

// Start Server
const port = process.env.PORT || 5000;
const server = app.listen(port, () =>
  console.log(`Server is running on port ${port}`),
);

// Graceful shutdown เมื่อปิดหรือ restart เซิร์ฟเวอร์
let isShuttingDown = false;
const shutdown = async (signal) => {
  if (isShuttingDown) return;
  isShuttingDown = true;
  console.log(`Received ${signal}, shutting down gracefully...`);
  server.close(async () => {
    try {
      await prisma.$disconnect();
    } catch (err) {
      console.error("Error disconnecting Prisma:", err);
    }
    process.exit(0);
  });
};

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
