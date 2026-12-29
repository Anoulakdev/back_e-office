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
      const idNum = toIntOrNull(req.params.docinternalId);
      if (!idNum) {
        cleanupFile(req.file);
        return res.status(400).json({ message: "Invalid docinternalId" });
      }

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

      // Step 1: ตรวจสอบว่ามีเอกสารนี้อยู่จริง (ดึงเฉพาะฟิลด์ที่ต้องใช้)
      const docin = await prisma.docInternal.findUnique({
        where: { id: idNum },
        select: {
          id: true,
          docin_date: true,
          docin_fileoriginal: true,
          docin_file: true,
          docin_filetype: true,
          docin_filesize: true,
        },
      });

      if (!docin) {
        cleanupFile(req.file);
        return res.status(404).json({ message: "Document not found" });
      }

      // เตรียมข้อมูลไฟล์ใหม่ (ยังไม่ลบไฟล์เก่าจนกว่า DB จะอัปเดตสำเร็จ)
      let docinfileoriginal = docin.docin_fileoriginal;
      let docinfile = docin.docin_file;
      let docintype = docin.docin_filetype;
      let docinsize = docin.docin_filesize;

      if (req.file) {
        docinfileoriginal = Buffer.from(req.file.originalname, "latin1")
          .toString("utf8")
          .slice(0, 255);
        docinfile = req.file.filename;
        docintype = req.file.mimetype.slice(0, 50);
        docinsize = req.file.size;
      }

      // แปลงวันที่อย่างปลอดภัย (ถ้าไม่ส่งมาหรือผิดรูปแบบ ให้คงค่าเดิม)
      let docinDateValue = docin.docin_date;
      if (docin_date) {
        const parsedDate = new Date(docin_date);
        if (!Number.isNaN(parsedDate.getTime())) {
          docinDateValue = parsedDate;
        }
      }

      // Step 2: อัปเดตข้อมูล (ไม่แก้ทับ docin_no และ creatorCode เดิม)
      const updateData = {
        docin_date: docinDateValue,
        docin_title,
        docin_description,
        priorityId: toIntOrNull(priorityId),
        doctypeId: toIntOrNull(doctypeId),
        fromDepartmentId: toIntOrNull(fromDepartmentId),
        fromDivisionId: toIntOrNull(fromDivisionId),
        docin_fileoriginal: docinfileoriginal,
        docin_file: docinfile,
        docin_filetype: docintype,
        docin_filesize: docinsize,
      };

      if (departure_type !== undefined) {
        updateData.departure_type = toIntOrNull(departure_type) ?? 1;
      }

      const updated = await prisma.docInternal.update({
        where: { id: idNum },
        data: updateData,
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

      // Step 3: ลบไฟล์เก่าทิ้งหลังจากอัปเดต DB สำเร็จแล้วเท่านั้น
      if (req.file && docin.docin_file) {
        const oldfiledocPath = path.join(
          __dirname,
          "../../../uploads/document",
          path.basename(docin.docin_file),
        );
        fs.unlink(oldfiledocPath, (unlinkErr) => {
          if (unlinkErr && unlinkErr.code !== "ENOENT") {
            console.error("Error deleting old file:", unlinkErr);
          }
        });
      }

      return res.json({
        message: "Update successful!",
        data: {
          docinId: updated.id,
          ...updated,
        },
      });
    } catch (err) {
      cleanupFile(req.file);
      console.error("Error updating document:", err);
      return res
        .status(500)
        .json({ message: "Server Error", error: err.message });
    }
  });
};
