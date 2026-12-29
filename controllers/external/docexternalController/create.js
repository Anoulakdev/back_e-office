const fs = require("fs");
const path = require("path");
const multer = require("multer");
const moment = require("moment-timezone");
const prisma = require("../../../prisma/prisma");

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, "./uploads/document");
  },
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + "-" + Math.round(Math.random() * 1e9);
    cb(null, uniqueSuffix + path.extname(file.originalname));
  },
});

const upload = multer({ storage }).single("docex_file");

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

// สร้างเลข docex_no อัตโนมัติ (รีเซ็ตเป็น 1 ใหม่ทุกปีตามเวลา Asia/Vientiane)
// - extype = 1: 0000011{year}/ຟຟລ
// - extype = 2: 000001{departmentId}{year}/{short_name} (แยกตาม departmentId เหมือน docin_no)
async function generateDocexNo(tx, { extype, departmentId, shortName }) {
  const now = moment().tz("Asia/Vientiane");
  const currentYear = now.year();
  const startOfYear = now.clone().startOf("year").toDate();
  const endOfYear = now.clone().endOf("year").toDate();

  if (extype === 1) {
    const lockKey = `doc_external_no_extype1_${currentYear}`;
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${lockKey}))::text AS locked`;

    const suffix = `1${currentYear}`;
    const regexPattern = `^[0-9]{6}${suffix}/ຟຟລ$`;

    const rows = await tx.$queryRaw`
      SELECT MAX(CAST(substring("docex_no" FROM '^([0-9]{6})') AS INTEGER)) AS max_running
      FROM "DocExternal"
      WHERE "extype" = 1
        AND "createdAt" >= ${startOfYear}
        AND "createdAt" <= ${endOfYear}
        AND "docex_no" ~ ${regexPattern}
    `;

    const maxRunning = Number(rows?.[0]?.max_running) || 0;
    const nextRunning = String(maxRunning + 1).padStart(6, "0");
    return `${nextRunning}${suffix}/ຟຟລ`;
  }

  // extype = 2: รันเลขแยกตาม departmentId เหมือน docinternalController/create.js
  const lockKey = `doc_external_no_extype2_${departmentId}_${currentYear}`;
  await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${lockKey}))::text AS locked`;

  const suffix = `${departmentId}${currentYear}`;
  const regexPattern = `^[0-9]{6}${suffix}(/|$)`;

  const rows = await tx.$queryRaw`
    SELECT MAX(CAST(substring("docex_no" FROM '^([0-9]{6})') AS INTEGER)) AS max_running
    FROM "DocExternal"
    WHERE "extype" = 2
      AND "createdAt" >= ${startOfYear}
      AND "createdAt" <= ${endOfYear}
      AND "docex_no" ~ ${regexPattern}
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
        docex_date,
        docex_title,
        docex_description,
        outsiderId,
        priorityId,
        doctypeId,
        extype,
      } = req.body;

      if (!req.user?.id) {
        cleanupFile(req.file);
        return res.status(401).json({ message: "User not authenticated" });
      }

      const extypeNum = toIntOrNull(extype) ?? 1;
      if (extypeNum !== 1 && extypeNum !== 2) {
        cleanupFile(req.file);
        return res.status(400).json({ message: "Invalid extype (must be 1 or 2)" });
      }

      // ดึงข้อมูลฝ่าย/แผนก/สำนักงาน และ short_name ของผู้สร้างจาก DB
      const creator = await prisma.user.findUnique({
        where: { id: req.user.id },
        select: {
          id: true,
          username: true,
          roleId: true,
          employee: {
            select: {
              departmentId: true,
              officeId: true,
              department: { select: { short_name: true } },
              division: { select: { short_name: true, branch_id: true } },
              office: { select: { short_name: true } },
            },
          },
        },
      });

      if (!creator) {
        cleanupFile(req.file);
        return res.status(404).json({ message: "ບໍ່ພົບຜູ້ໃຊ້" });
      }

      if (extypeNum === 1 && Number(creator.roleId) !== 2) {
        cleanupFile(req.file);
        return res.status(403).json({
          message: "ທ່ານບໍ່ມີສິດສ້າງເອກະສານປະເພດນີ້",
        });
      }

      let departmentId = null;
      let shortName = "";

      if (extypeNum === 2) {
        departmentId = creator?.employee?.departmentId;
        if (!departmentId) {
          cleanupFile(req.file);
          return res.status(400).json({
            message: "ບໍ່ພົບຂໍ້ມູນຝ່າຍຂອງຜູ້ສ້າງເອກະສານ",
          });
        }

        // roleId = 6 ใช้ department.short_name
        // role อื่น: ถ้า division.branch_id = 2 และ officeId !== null ใช้ office.short_name, นอกนั้นใช้ division.short_name
        let rawShortName;
        if (Number(creator.roleId) === 6) {
          rawShortName = creator.employee.department?.short_name;
        } else if (
          Number(creator.employee.division?.branch_id) === 2 &&
          creator.employee.officeId !== null
        ) {
          rawShortName = creator.employee.office?.short_name;
        } else {
          rawShortName = creator.employee.division?.short_name;
        }
        shortName = rawShortName ? String(rawShortName).trim() : "";
      }

      const parsedDate = docex_date ? new Date(docex_date) : new Date();
      const docexDateValue = Number.isNaN(parsedDate.getTime())
        ? new Date()
        : parsedDate;

      const newDocExternal = await prisma.$transaction(async (tx) => {
        const autoDocexNo = await generateDocexNo(tx, {
          extype: extypeNum,
          departmentId,
          shortName,
        });

        return tx.docExternal.create({
          data: {
            docex_no: autoDocexNo,
            docex_date: docexDateValue,
            docex_title,
            docex_description,
            outsiderId: toIntOrNull(outsiderId),
            priorityId: toIntOrNull(priorityId),
            doctypeId: toIntOrNull(doctypeId),
            closureStatusId: 1,
            extype: extypeNum,
            creatorCode: creator.username,
            docex_fileoriginal: req.file
              ? Buffer.from(req.file.originalname, "latin1")
                  .toString("utf8")
                  .slice(0, 255)
              : null,
            docex_file: req.file ? req.file.filename : null,
            docex_filetype: req.file ? req.file.mimetype.slice(0, 50) : null,
            docex_filesize: req.file ? req.file.size : null,
          },
          include: {
            priority: true,
            doctype: true,
            outsider: true,
            creator: {
              select: {
                username: true,
              },
            },
          },
        });
      });

      return res.status(201).json({
        message: "Document created successfully",
        data: newDocExternal,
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
