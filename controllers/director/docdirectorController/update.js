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
      const idNum = toIntOrNull(req.params.docdirectorId);
      if (!idNum || idNum <= 0) {
        cleanupFile(req.file);
        return res.status(400).json({ message: "Invalid docdirectorId" });
      }

      const {
        docdt_date,
        docdt_title,
        docdt_description,
        priorityId,
        doctypeId,
      } = req.body;

      // Step 1: ตรวจสอบว่ามีเอกสารนี้อยู่จริง (ดึงเฉพาะฟิลด์ที่ต้องใช้)
      const docdt = await prisma.docDirector.findUnique({
        where: { id: idNum },
        select: {
          id: true,
          docdt_date: true,
          docdt_fileoriginal: true,
          docdt_file: true,
          docdt_filetype: true,
          docdt_filesize: true,
        },
      });

      if (!docdt) {
        cleanupFile(req.file);
        return res.status(404).json({ message: "Document not found" });
      }

      // เตรียมข้อมูลไฟล์ใหม่ (ยังไม่ลบไฟล์เก่าจนกว่า DB จะอัปเดตสำเร็จ)
      let docdtfileoriginal = docdt.docdt_fileoriginal;
      let docdtfile = docdt.docdt_file;
      let docdttype = docdt.docdt_filetype;
      let docdtsize = docdt.docdt_filesize;

      if (req.file) {
        docdtfileoriginal = Buffer.from(req.file.originalname, "latin1")
          .toString("utf8")
          .slice(0, 255);
        docdtfile = req.file.filename;
        docdttype = req.file.mimetype.slice(0, 50);
        docdtsize = req.file.size;
      }

      // แปลงวันที่อย่างปลอดภัย (ถ้าไม่ส่งมาหรือผิดรูปแบบ ให้คงค่าเดิม)
      let docdtDateValue = docdt.docdt_date;
      if (docdt_date) {
        const parsedDate = new Date(docdt_date);
        if (!Number.isNaN(parsedDate.getTime())) {
          docdtDateValue = parsedDate;
        }
      }

      // Step 2: อัปเดตข้อมูล (ไม่แก้ทับ docdt_no และ creatorCode เดิม)
      const updated = await prisma.docDirector.update({
        where: { id: idNum },
        data: {
          docdt_date: docdtDateValue,
          docdt_title,
          docdt_description,
          priorityId: toIntOrNull(priorityId),
          doctypeId: toIntOrNull(doctypeId),
          docdt_fileoriginal: docdtfileoriginal,
          docdt_file: docdtfile,
          docdt_filetype: docdttype,
          docdt_filesize: docdtsize,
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

      // Step 3: ลบไฟล์เก่าทิ้งหลังจากอัปเดต DB สำเร็จแล้วเท่านั้น
      if (req.file && docdt.docdt_file) {
        const oldfiledocPath = path.join(
          __dirname,
          "../../../uploads/document",
          path.basename(docdt.docdt_file),
        );
        fs.unlink(oldfiledocPath, (unlinkErr) => {
          if (unlinkErr && unlinkErr.code !== "ENOENT") {
            console.error("Error deleting old file:", unlinkErr);
          }
        });
      }

      return res.json({ message: "ອັບເດດເອກະສານສຳເລັດ", data: updated });
    } catch (err) {
      cleanupFile(req.file);
      console.error("Error updating document:", err);
      return res
        .status(500)
        .json({ message: "Server Error", error: err.message });
    }
  });
};
