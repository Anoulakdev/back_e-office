const { rateLimit, ipKeyGenerator } = require("express-rate-limit");
const jwt = require("jsonwebtoken");

const parsePositiveInt = (val, fallback) => {
  const parsed = parseInt(val, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
};

const getClientIp = (req) =>
  ipKeyGenerator(req.ip || req.socket?.remoteAddress || "unknown");

/**
 * Helper to identify the user making the request
 * Priority: req.user.username -> Verified JWT from Authorization header -> Client IP (IPv4/IPv6 safe)
 */
const getUserIdentifier = (req) => {
  if (req.user?.username) {
    return `user_${req.user.username}`;
  }

  const authHeader = req.headers?.authorization || req.header?.("authorization");
  if (typeof authHeader === "string") {
    const [scheme, token] = authHeader.split(" ");
    if (/^Bearer$/i.test(scheme) && token) {
      try {
        const decoded = jwt.verify(token, process.env.JWT_SECRET);
        if (decoded?.username) {
          return `user_${decoded.username}`;
        }
        if (decoded?.id) {
          return `user_${decoded.id}`;
        }
      } catch {
        // Invalid or expired token -> fallback to IP
      }
    }
  }

  return getClientIp(req);
};

/**
 * Rate limiter specifically for authentication endpoints (Login, Password changes, etc.)
 * Limits failed attempts per (IP + targeted user account) to prevent brute-force & account-lockout DoS.
 */
const authLimiter = rateLimit({
  windowMs: parsePositiveInt(
    process.env.AUTH_RATE_LIMIT_WINDOW_MS,
    1 * 60 * 1000,
  ),
  max: parsePositiveInt(process.env.AUTH_RATE_LIMIT_MAX, 30),
  skipSuccessfulRequests: true,
  keyGenerator: (req) => {
    const ip = getClientIp(req);
    if (req.user?.username) {
      return `auth_${ip}_${req.user.username}`;
    }
    if (typeof req.body?.username === "string" && req.body.username.trim()) {
      return `auth_${ip}_${req.body.username.trim().toLowerCase()}`;
    }
    return `auth_${ip}`;
  },
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    status: 429,
    message:
      "ມີການພະຍາຍາມເຂົ້າສູ່ລະບົບຫຼາຍເກີນໄປ, ກະລຸນາລອງໃໝ່ອີກຄັ້ງໃນ 1 ນາທີ (Too many login attempts, please try again in 1 minute)",
  },
  handler: (req, res, next, options) => {
    res.status(options.statusCode).json(options.message);
  },
});

/**
 * General API rate limiter
 * Limits requests per authenticated user (or per IP for guest/unauthenticated traffic)
 */
const apiLimiter = rateLimit({
  windowMs: parsePositiveInt(
    process.env.API_RATE_LIMIT_WINDOW_MS,
    1 * 60 * 1000,
  ),
  max: parsePositiveInt(process.env.API_RATE_LIMIT_MAX, 500),
  keyGenerator: (req) => getUserIdentifier(req),
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    status: 429,
    message:
      "ມີການຮ້ອງຂໍຫຼາຍເກີນໄປ, ກະລຸນາລອງໃໝ່ອີກຄັ້ງໃນ 1 ນາທີ (Too many requests, please try again in 1 minute)",
  },
  handler: (req, res, next, options) => {
    res.status(options.statusCode).json(options.message);
  },
});

module.exports = {
  authLimiter,
  apiLimiter,
};
