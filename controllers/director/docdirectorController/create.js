const fs = require("fs");
const path = require("path");
const multer = require("multer");
const moment = require("moment-timezone");
const prisma = require("../../../prisma/prisma");

const ALLOWED_CREATOR_ROLES = [4, 6];

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, "./uploads/document");
  },
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + "-" + Math.round(Math.random() * 1e9);
    cb(null, uniqueSuffix + path.extname(file.originalname));
  },
});

const upload = multer({ storage }).single("docdt_file");

const cleanupFile = (file) => {
  if (!file?.path) return;
  try {
    if (fs.existsSync(file.path)) {
      fs.unlinkSync(file.path);
    }
  } catch (err) {
    console.error("Failed to remove uploaded file:", err);
  }
};

const toIntOrNull = (val) => {
  if (
    val === undefined ||
    val === null ||
    val === "" ||
    val === "null" ||
    val === "undefined"
  ) {
    return null;
  }
  const num = Number(val);
  return Number.isInteger(num) ? num : null;
};

// สร้างเลข docdt_no อัตโนมัติ: 000001{departmentId}{year}/{department.short_name}
// รันเลขแยกตาม departmentId และรีเซ็ตเป็น 1 ใหม่ทุกปี (Asia/Vientiane)
async function generateDocdtNo(tx, { departmentId, shortName }) {
  const now = moment().tz("Asia/Vientiane");
  const currentYear = now.year();
  const startOfYear = now.clone().startOf("year").toDate();
  const endOfYear = now.clone().endOf("year").toDate();

  // ล็อกระดับ Transaction ตาม (departmentId, currentYear) ป้องกันเลขซ้ำเมื่อสร้างพร้อมกัน
  const lockKey = `doc_director_no_${departmentId}_${currentYear}`;
  await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${lockKey}))::text AS locked`;

  const suffix = `${departmentId}${currentYear}`;
  const regexPattern = `^[0-9]{6}${suffix}(/|$)`;

  // หาเลข 6 หลักสูงสุดของฝ่ายนี้ในปีปัจจุบันตรง ๆ จาก docdt_no
  const rows = await tx.$queryRaw`
    SELECT MAX(CAST(substring("docdt_no" FROM '^([0-9]{6})') AS INTEGER)) AS max_running
    FROM "DocDirector"
    WHERE "createdAt" >= ${startOfYear}
      AND "createdAt" <= ${endOfYear}
      AND "docdt_no" ~ ${regexPattern}
  `;

  const maxRunning = Number(rows?.[0]?.max_running) || 0;
  const nextRunning = String(maxRunning + 1).padStart(6, "0");
  return shortName
    ? `${nextRunning}${suffix}/${shortName}`
    : `${nextRunning}${suffix}`;
}

module.exports = async (req, res) => {
  upload(req, res, async function (err) {
    if (err instanceof multer.MulterError) {
      return res
        .status(500)
        .json({ message: "Multer error", error: err.message });
    } else if (err) {
      return res
        .status(500)
        .json({ message: "Unknown error", error: err.message });
    }

    try {
      const {
        docdt_date,
        docdt_title,
        docdt_description,
        priorityId,
        doctypeId,
      } = req.body;

      if (!req.user?.id) {
        cleanupFile(req.file);
        return res.status(401).json({ message: "User not authenticated" });
      }

      // ดึงข้อมูลสิทธิ์, departmentId และ department.short_name ของผู้สร้างจาก DB
      const creator = await prisma.user.findUnique({
        where: { id: req.user.id },
        select: {
          id: true,
          username: true,
          roleId: true,
          employee: {
            select: {
              departmentId: true,
              department: { select: { short_name: true } },
            },
          },
        },
      });

      if (!creator) {
        cleanupFile(req.file);
        return res.status(404).json({ message: "ບໍ່ພົບຜູ້ໃຊ້" });
      }

      if (!ALLOWED_CREATOR_ROLES.includes(Number(creator.roleId))) {
        cleanupFile(req.file);
        return res.status(403).json({
          message: "ທ່ານບໍ່ມີສິດສ້າງເອກະສານນີ້",
        });
      }

      const departmentId = creator?.employee?.departmentId;
      if (!departmentId) {
        cleanupFile(req.file);
        return res.status(400).json({
          message: "ບໍ່ພົບຂໍ້ມູນຝ່າຍຂອງຜູ້ສ້າງເອກະສານ",
        });
      }

      const rawShortName = creator.employee.department?.short_name;
      const shortName = rawShortName ? String(rawShortName).trim() : "";

      const parsedDate = docdt_date ? new Date(docdt_date) : new Date();
      const docdtDateValue = Number.isNaN(parsedDate.getTime())
        ? new Date()
        : parsedDate;

      const newDirector = await prisma.$transaction(async (tx) => {
        const autoDocdtNo = await generateDocdtNo(tx, {
          departmentId,
          shortName,
        });

        return tx.docDirector.create({
          data: {
            docdt_no: autoDocdtNo,
            docdt_date: docdtDateValue,
            docdt_title,
            docdt_description,
            priorityId: toIntOrNull(priorityId),
            doctypeId: toIntOrNull(doctypeId),
            closureStatusId: 1,
            creatorCode: creator.username,
            docdt_fileoriginal: req.file
              ? Buffer.from(req.file.originalname, "latin1")
                  .toString("utf8")
                  .slice(0, 255)
              : null,
            docdt_file: req.file ? req.file.filename : null,
            docdt_filetype: req.file ? req.file.mimetype.slice(0, 50) : null,
            docdt_filesize: req.file ? req.file.size : null,
          },
          include: {
            priority: true,
            doctype: true,
            creator: {
              select: {
                username: true,
              },
            },
          },
        });
      });

      return res.status(201).json({
        message: "ສ້າງເອກະສານສຳເລັດ",
        data: newDirector,
      });
    } catch (error) {
      cleanupFile(req.file);
      console.error("Error creating document:", error);
      return res
        .status(500)
        .json({ message: "Server Error", error: error.message });
    }
  });
};
