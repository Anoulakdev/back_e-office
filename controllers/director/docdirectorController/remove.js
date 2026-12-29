const fs = require("fs").promises;
const path = require("path");
const prisma = require("../../../prisma/prisma");

const safeUnlink = async (filePath) => {
  try {
    await fs.unlink(filePath);
  } catch (err) {
    if (err.code !== "ENOENT") {
      console.error("Error deleting file:", filePath, err.message);
    }
  }
};

module.exports = async (req, res) => {
  try {
    const idNum = Number(req.params.docdirectorId);
    if (!req.params.docdirectorId || !Number.isInteger(idNum) || idNum <= 0) {
      return res.status(400).json({ message: "Invalid docdirectorId" });
    }

    // 1. ดึงเฉพาะชื่อไฟล์ที่ต้องลบพร้อมกันด้วย Promise.all
    const [docdt, docdtLogs, docdtTrackings] = await Promise.all([
      prisma.docDirector.findUnique({
        where: { id: idNum },
        select: { id: true, docdt_file: true },
      }),
      prisma.docdtLog.findMany({
        where: { docdtId: idNum, docdtlog_file: { not: null } },
        select: { docdtlog_file: true },
      }),
      prisma.docdtTracking.findMany({
        where: { docdtId: idNum, docdtlog_file: { not: null } },
        select: { docdtlog_file: true },
      }),
    ]);

    if (!docdt) {
      return res.status(404).json({ message: "Document not found" });
    }

    // 2. ลบข้อมูลในฐานข้อมูลให้สำเร็จก่อนใน Transaction เดียว
    await prisma.$transaction([
      prisma.docdtLog.deleteMany({ where: { docdtId: idNum } }),
      prisma.docdtTracking.deleteMany({ where: { docdtId: idNum } }),
      prisma.docDirector.delete({ where: { id: idNum } }),
    ]);

    // 3. ลบไฟล์ทั้งหมดบน Disk แบบ Parallel (non-blocking) หลังจากลบ DB สำเร็จแล้ว
    const filesToDelete = [];

    if (docdt.docdt_file) {
      filesToDelete.push(
        path.join(
          __dirname,
          "../../../uploads/document",
          path.basename(docdt.docdt_file),
        ),
      );
    }

    const uniqueLogFiles = new Set([
      ...docdtLogs.map((l) => l.docdtlog_file),
      ...docdtTrackings.map((t) => t.docdtlog_file),
    ]);

    for (const filename of uniqueLogFiles) {
      if (filename) {
        filesToDelete.push(
          path.join(
            __dirname,
            "../../../uploads/documentlog",
            path.basename(filename),
          ),
        );
      }
    }

    if (filesToDelete.length > 0) {
      await Promise.allSettled(filesToDelete.map(safeUnlink));
    }

    return res.status(200).json({ message: "Document deleted successfully!" });
  } catch (err) {
    if (err.code === "P2025") {
      return res.status(404).json({ message: "Document not found" });
    }
    console.error("Error deleting document:", err);
    return res.status(500).json({ message: "Server Error" });
  }
};
