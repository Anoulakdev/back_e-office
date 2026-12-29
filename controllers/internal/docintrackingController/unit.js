const fs = require("fs");
const path = require("path");
const multer = require("multer");
const prisma = require("../../../prisma/prisma");

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, "./uploads/documentlog");
  },
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + "-" + Math.round(Math.random() * 1e9);
    cb(null, uniqueSuffix + path.extname(file.originalname));
  },
});

const upload = multer({ storage }).single("docinlog_file");

// ---------------- Helper Functions ----------------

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
  if (val === undefined || val === null || val === "") return null;
  const num = Number(val);
  return Number.isNaN(num) ? null : num;
};

const parseDateOrNull = (val) => {
  if (!val) return null;
  const d = new Date(val);
  return Number.isNaN(d.getTime()) ? null : d;
};

const parseCodes = (val) => {
  if (!val) return [];
  let list = [];
  if (Array.isArray(val)) {
    list = val;
  } else if (typeof val === "string") {
    try {
      const parsed = JSON.parse(val);
      list = Array.isArray(parsed) ? parsed : [val];
    } catch {
      list = [val];
    }
  } else {
    list = [val];
  }
  return [...new Set(list.map((c) => String(c).trim()).filter(Boolean))];
};

const resolveFileData = (file, docStatusNum, existingTracking) => {
  const empty = {
    docinlog_original: null,
    docinlog_file: null,
    docinlog_type: null,
    docinlog_size: null,
  };

  if (file) {
    return {
      docinlog_original: Buffer.from(file.originalname, "latin1").toString(
        "utf8",
      ),
      docinlog_file: file.filename,
      docinlog_type: file.mimetype,
      docinlog_size: file.size,
    };
  }

  if (docStatusNum === 6 && existingTracking) {
    if (existingTracking.docstatusId === 5) return empty;
    if (existingTracking.docstatusId === 6) {
      return {
        docinlog_original: existingTracking.docinlog_original ?? null,
        docinlog_file: existingTracking.docinlog_file ?? null,
        docinlog_type: existingTracking.docinlog_type ?? null,
        docinlog_size: existingTracking.docinlog_size ?? null,
      };
    }
  } else if (docStatusNum === 7) {
    return {
      docinlog_original: existingTracking?.docinlog_original ?? null,
      docinlog_file: existingTracking?.docinlog_file ?? null,
      docinlog_type: existingTracking?.docinlog_type ?? null,
      docinlog_size: existingTracking?.docinlog_size ?? null,
    };
  }

  return empty;
};

// ---------------- Main Controller ----------------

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
      // [ขั้นตอน 1] ตรวจสอบและแปลงข้อมูลจาก req.body
      const {
        docinId,
        receiverCode,
        docstatusId,
        description,
        dateline,
        docinlog_url,
      } = req.body;

      const docIdNum = toIntOrNull(docinId);
      if (!docIdNum) {
        cleanupFile(req.file);
        return res.status(400).json({ message: "docinId is required" });
      }

      const docStatusNum = toIntOrNull(docstatusId);
      const receiverCodes = parseCodes(receiverCode);

      // [ขั้นตอน 2] ดึง existingTracking, docin และรายชื่อผู้รับพร้อมกันในรอบเดียว
      const [existingTracking, docin, fetchedUsers] = await Promise.all([
        prisma.docinTracking.findFirst({
          where: { docinId: docIdNum, receiverCode: req.user.username },
        }),
        prisma.docInternal.findUnique({
          where: { id: docIdNum },
          select: { id: true },
        }),
        receiverCodes.length > 0
          ? prisma.user.findMany({
              where: {
                OR: [
                  { username: { in: receiverCodes } },
                  { employee: { emp_code: { in: receiverCodes } } },
                ],
              },
              include: { employee: true },
            })
          : Promise.resolve([]),
      ]);

      if (!docin) {
        cleanupFile(req.file);
        return res.status(404).json({ message: "Document not found" });
      }

      // [ขั้นตอน 3] กรณีมีการระบุผู้รับ (receiverCode)
      if (receiverCodes.length > 0) {
        const userByUsername = new Map();
        const userByEmpCode = new Map();
        for (const u of fetchedUsers) {
          if (u.username) userByUsername.set(u.username, u);
          if (u.employee?.emp_code) userByEmpCode.set(u.employee.emp_code, u);
        }

        const resolvedUsers = [];
        const allCandidateCodes = new Set(receiverCodes);
        for (const code of receiverCodes) {
          const user = userByUsername.get(code) || userByEmpCode.get(code);
          if (!user) {
            cleanupFile(req.file);
            return res.status(404).json({
              message: `ບໍ່ພົບເຫັນພະນັກງານ: ${code}`,
            });
          }
          if (user.username) allCandidateCodes.add(user.username);
          if (user.employee?.emp_code) {
            allCandidateCodes.add(user.employee.emp_code);
          }
          resolvedUsers.push(user);
        }

        // ตรวจสอบการมอบหมายซ้ำใน docinTracking เฉพาะสถานะ 1 หรือ 2
        if ([1, 2].includes(docStatusNum)) {
          const existingInTracking = await prisma.docinTracking.findFirst({
            where: {
              docinId: docIdNum,
              docstatusId: { in: [1, 2] },
              receiverCode: { in: Array.from(allCandidateCodes) },
            },
            select: { id: true },
          });

          if (existingInTracking) {
            cleanupFile(req.file);
            return res.status(400).json({
              message: "ເອກະສານໄດ້ມອບໝາຍໃຫ້ທ່ານນີ້ແລ້ວ",
            });
          }
        }

        const datelineValue =
          parseDateOrNull(dateline) ??
          parseDateOrNull(existingTracking?.dateline);
        const docinlogfileData = resolveFileData(
          req.file,
          docStatusNum,
          existingTracking,
        );

        const logTransactions = [];
        for (const user of resolvedUsers) {
          logTransactions.push(
            prisma.docinLog.create({
              data: {
                docinId: docIdNum,
                assignerCode: req.user.username,
                receiverCode: user.username,
                rankId: toIntOrNull(user.rankId),
                roleId: toIntOrNull(user.roleId),
                positionId: toIntOrNull(user.employee?.posId),
                docstatusId: docStatusNum,
                dateline: datelineValue,
                description: description ?? null,
                departmentId: toIntOrNull(user.employee?.departmentId),
                divisionId: toIntOrNull(user.employee?.divisionId),
                officeId: toIntOrNull(user.employee?.officeId),
                unitId: toIntOrNull(user.employee?.unitId),
                ...docinlogfileData,
                docinlog_url: docinlog_url ?? null,
                departmentactive: existingTracking?.departmentactive ?? null,
                divisionactive: existingTracking?.divisionactive ?? null,
                officeactive: existingTracking?.officeactive ?? null,
              },
            }),
            prisma.docinTracking.create({
              data: {
                docinId: docIdNum,
                assignerCode: req.user.username,
                receiverCode: user.username,
                docstatusId: docStatusNum,
                dateline: datelineValue,
                description: description ?? null,
                ...docinlogfileData,
                docinlog_url: docinlog_url ?? null,
                departmentactive: existingTracking?.departmentactive ?? null,
                divisionactive: existingTracking?.divisionactive ?? null,
                officeactive: existingTracking?.officeactive ?? null,
              },
            }),
          );
        }

        if (existingTracking) {
          logTransactions.push(
            prisma.docinTracking.delete({ where: { id: existingTracking.id } }),
          );
        }

        const results = await prisma.$transaction(logTransactions);
        return res.status(201).json({
          message: "ມອບໝາຍເອກະສານສຳເລັດ",
          data: results,
        });
      }

      // [ขั้นตอน 4] กรณีไม่มี receiverCode (ปิด/อัปเดตสถานะของ tracking ปัจจุบัน)
      if (!existingTracking) {
        cleanupFile(req.file);
        return res.status(404).json({
          message: "ບໍ່ພົບຂໍ້ມູນການຕິດຕາມເອກະສານ",
        });
      }

      const results = await prisma.$transaction([
        prisma.docinLog.create({
          data: {
            docinId: docIdNum,
            assignerCode: req.user.username,
            docstatusId: docStatusNum,
            description: description ?? null,
            viewed: true,
            docinlog_original: req.file
              ? Buffer.from(req.file.originalname, "latin1").toString("utf8")
              : null,
            docinlog_file: req.file ? req.file.filename : null,
            docinlog_type: req.file ? req.file.mimetype : null,
            docinlog_size: req.file ? req.file.size : null,
            docinlog_url: docinlog_url ?? null,
          },
        }),
        prisma.docinTracking.delete({ where: { id: existingTracking.id } }),
      ]);

      return res.status(201).json({
        message: "updated docstatus success",
        data: results,
      });
    } catch (error) {
      cleanupFile(req.file);
      console.error("Error assigning document:", error);
      return res
        .status(500)
        .json({ message: "Server Error", error: error.message });
    }
  });
};
