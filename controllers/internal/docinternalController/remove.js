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
    const idNum = Number(req.params.docinternalId);
    if (!req.params.docinternalId || !Number.isInteger(idNum) || idNum <= 0) {
      return res.status(400).json({ message: "Invalid docinternalId" });
    }

    // 1. ดึงเฉพาะชื่อไฟล์ที่ต้องลบพร้อมกันด้วย Promise.all
    const [docin, docinLogs, docinTrackings] = await Promise.all([
      prisma.docInternal.findUnique({
        where: { id: idNum },
        select: { id: true, docin_file: true },
      }),
      prisma.docinLog.findMany({
        where: { docinId: idNum, docinlog_file: { not: null } },
        select: { docinlog_file: true },
      }),
      prisma.docinTracking.findMany({
        where: { docinId: idNum, docinlog_file: { not: null } },
        select: { docinlog_file: true },
      }),
    ]);

    if (!docin) {
      return res.status(404).json({ message: "Document not found" });
    }

    // 2. ลบข้อมูลในฐานข้อมูลให้สำเร็จก่อนใน Transaction เดียว
    await prisma.$transaction([
      prisma.docinLog.deleteMany({ where: { docinId: idNum } }),
      prisma.docinTracking.deleteMany({ where: { docinId: idNum } }),
      prisma.docInternal.delete({ where: { id: idNum } }),
    ]);

    // 3. ลบไฟล์ทั้งหมดบน Disk แบบ Parallel (non-blocking) หลังจากลบ DB สำเร็จแล้ว
    const filesToDelete = [];

    if (docin.docin_file) {
      filesToDelete.push(
        path.join(
          __dirname,
          "../../../uploads/document",
          path.basename(docin.docin_file),
        ),
      );
    }

    const uniqueLogFiles = new Set([
      ...docinLogs.map((l) => l.docinlog_file),
      ...docinTrackings.map((t) => t.docinlog_file),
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
    console.error("Error deleting document:", err);
    return res.status(500).json({ message: "Server Error" });
  }
};
