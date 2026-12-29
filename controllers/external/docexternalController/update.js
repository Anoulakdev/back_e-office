const fs = require("fs");
const path = require("path");
const multer = require("multer");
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

module.exports = async (req, res) => {
  upload(req, res, async function (err) {
    if (err instanceof multer.MulterError) {
      return res.status(500).json({
        message: "Multer error occurred during upload.",
        error: err.message,
      });
    } else if (err) {
      return res.status(500).json({
        message: "Unknown error occurred during upload.",
        error: err.message,
      });
    }

    try {
      const idNum = toIntOrNull(req.params.docexternalId);
      if (!idNum || idNum <= 0) {
        cleanupFile(req.file);
        return res.status(400).json({ message: "Invalid docexternalId" });
      }

      const {
        docex_date,
        docex_title,
        docex_description,
        outsiderId,
        priorityId,
        doctypeId,
      } = req.body;

      // Step 1: ตรวจสอบว่ามีเอกสารนี้อยู่จริง (ดึงเฉพาะฟิลด์ที่ต้องใช้)
      const docex = await prisma.docExternal.findUnique({
        where: { id: idNum },
        select: {
          id: true,
          docex_date: true,
          docex_fileoriginal: true,
          docex_file: true,
          docex_filetype: true,
          docex_filesize: true,
        },
      });

      if (!docex) {
        cleanupFile(req.file);
        return res.status(404).json({ message: "Document not found" });
      }

      // เตรียมข้อมูลไฟล์ใหม่ (ยังไม่ลบไฟล์เก่าจนกว่า DB จะอัปเดตสำเร็จ)
      let docexfileoriginal = docex.docex_fileoriginal;
      let docexfile = docex.docex_file;
      let docextype = docex.docex_filetype;
      let docexsize = docex.docex_filesize;

      if (req.file) {
        docexfileoriginal = Buffer.from(req.file.originalname, "latin1")
          .toString("utf8")
          .slice(0, 255);
        docexfile = req.file.filename;
        docextype = req.file.mimetype.slice(0, 50);
        docexsize = req.file.size;
      }

      // แปลงวันที่อย่างปลอดภัย (ถ้าไม่ส่งมาหรือผิดรูปแบบ ให้คงค่าเดิม)
      let docexDateValue = docex.docex_date;
      if (docex_date) {
        const parsedDate = new Date(docex_date);
        if (!Number.isNaN(parsedDate.getTime())) {
          docexDateValue = parsedDate;
        }
      }

      // Step 2: อัปเดตข้อมูล (ไม่แก้ทับ docex_no, extype และ creatorCode เดิม)
      const updated = await prisma.docExternal.update({
        where: { id: idNum },
        data: {
          docex_date: docexDateValue,
          docex_title,
          docex_description,
          outsiderId: toIntOrNull(outsiderId),
          priorityId: toIntOrNull(priorityId),
          doctypeId: toIntOrNull(doctypeId),
          docex_fileoriginal: docexfileoriginal,
          docex_file: docexfile,
          docex_filetype: docextype,
          docex_filesize: docexsize,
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

      // Step 3: ลบไฟล์เก่าทิ้งหลังจากอัปเดต DB สำเร็จแล้วเท่านั้น
      if (req.file && docex.docex_file) {
        const oldfiledocPath = path.join(
          __dirname,
          "../../../uploads/document",
          path.basename(docex.docex_file),
        );
        fs.unlink(oldfiledocPath, (unlinkErr) => {
          if (unlinkErr && unlinkErr.code !== "ENOENT") {
            console.error("Error deleting old file:", unlinkErr);
          }
        });
      }

      return res.json({ message: "Update successful!", data: updated });
    } catch (err) {
      cleanupFile(req.file);
      console.error("Error updating document:", err);
      return res
        .status(500)
        .json({ message: "Server Error", error: err.message });
    }
  });
};
