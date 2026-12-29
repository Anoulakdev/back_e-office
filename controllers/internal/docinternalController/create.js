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

const upload = multer({ storage }).single("docin_file");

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
  return Number.isNaN(num) ? null : num;
};

// สร้างเลข docin_no อัตโนมัติ: 000001{departmentId}{year}/{short_name}
// รันเลขแยกตาม departmentId และรีเซ็ตเป็น 1 ใหม่ทุกปี (Asia/Vientiane)
async function generateDocinNo(tx, { departmentId, shortName }) {
  const now = moment().tz("Asia/Vientiane");
  const currentYear = now.year();
  const startOfYear = now.clone().startOf("year").toDate();
  const endOfYear = now.clone().endOf("year").toDate();

  // ล็อกระดับ Transaction ตาม (departmentId, currentYear) ป้องกันเลขซ้ำเมื่อสร้างพร้อมกัน
  // ต้องใช้ $queryRaw เพราะ SELECT pg_advisory_xact_lock คืนค่า result row
  const lockKey = `doc_internal_no_${departmentId}_${currentYear}`;
  await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${lockKey}))::text AS locked`;

  const suffix = `${departmentId}${currentYear}`;
  const regexPattern = `^[0-9]{6}${suffix}(/|$)`;

  // หาเลข 6 หลักสูงสุดของฝ่ายนี้ในปีปัจจุบันตรง ๆ จาก docin_no
  const rows = await tx.$queryRaw`
    SELECT MAX(CAST(substring("docin_no" FROM '^([0-9]{6})') AS INTEGER)) AS max_running
    FROM "DocInternal"
    WHERE "createdAt" >= ${startOfYear}
      AND "createdAt" <= ${endOfYear}
      AND "docin_no" ~ ${regexPattern}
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
        docin_date,
        docin_title,
        docin_description,
        priorityId,
        doctypeId,
        departure_type,
        fromDepartmentId,
        fromDivisionId,
      } = req.body;

      if (!req.user?.id) {
        cleanupFile(req.file);
        return res.status(401).json({ message: "User not authenticated" });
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

      const departmentId = creator?.employee?.departmentId;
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
      const shortName = rawShortName ? String(rawShortName).trim() : "";

      const parsedDate = docin_date ? new Date(docin_date) : new Date();
      const docinDateValue = Number.isNaN(parsedDate.getTime())
        ? new Date()
        : parsedDate;

      const newDocInternal = await prisma.$transaction(async (tx) => {
        const autoDocinNo = await generateDocinNo(tx, {
          departmentId,
          shortName,
        });

        return tx.docInternal.create({
          data: {
            docin_no: autoDocinNo,
            docin_date: docinDateValue,
            docin_title,
            docin_description,
            priorityId: toIntOrNull(priorityId),
            doctypeId: toIntOrNull(doctypeId),
            closureStatusId: 1,
            departure_type: toIntOrNull(departure_type) ?? 1,
            fromDepartmentId: toIntOrNull(fromDepartmentId),
            fromDivisionId: toIntOrNull(fromDivisionId),
            creatorCode: creator.username,
            docin_fileoriginal: req.file
              ? Buffer.from(req.file.originalname, "latin1")
                  .toString("utf8")
                  .slice(0, 255)
              : null,
            docin_file: req.file ? req.file.filename : null,
            docin_filetype: req.file ? req.file.mimetype.slice(0, 50) : null,
            docin_filesize: req.file ? req.file.size : null,
          },
          include: {
            priority: true,
            doctype: true,
            fromDepartment: true,
            fromDivision: true,
            creator: {
              select: {
                username: true,
                employee: {
                  select: {
                    first_name: true,
                    last_name: true,
                    gender: true,
                  },
                },
              },
            },
          },
        });
      });

      return res.status(201).json({
        message: "Document created successfully",
        data: {
          docinId: newDocInternal.id,
          ...newDocInternal,
        },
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
