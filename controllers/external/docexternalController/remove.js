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
    const idNum = Number(req.params.docexternalId);
    if (!req.params.docexternalId || !Number.isInteger(idNum) || idNum <= 0) {
      return res.status(400).json({ message: "Invalid docexternalId" });
    }

    // 1. ดึงเฉพาะชื่อไฟล์ที่ต้องลบพร้อมกันด้วย Promise.all
    const [docex, docexLogs, docexTrackings, docExports] = await Promise.all([
      prisma.docExternal.findUnique({
        where: { id: idNum },
        select: { id: true, docex_file: true },
      }),
      prisma.docexLog.findMany({
        where: { docexId: idNum, docexlog_file: { not: null } },
        select: { docexlog_file: true },
      }),
      prisma.docexTracking.findMany({
        where: { docexId: idNum, docexlog_file: { not: null } },
        select: { docexlog_file: true },
      }),
      prisma.docExport.findMany({
        where: { docexId: idNum, export_file: { not: null } },
        select: { export_file: true },
      }),
    ]);

    if (!docex) {
      return res.status(404).json({ message: "Document not found" });
    }

    // 2. ลบข้อมูลในฐานข้อมูลให้สำเร็จก่อนใน Transaction เดียว
    await prisma.$transaction([
      prisma.docExport.deleteMany({ where: { docexId: idNum } }),
      prisma.docexLog.deleteMany({ where: { docexId: idNum } }),
      prisma.docexTracking.deleteMany({ where: { docexId: idNum } }),
      prisma.docExternal.delete({ where: { id: idNum } }),
    ]);

    // 3. ลบไฟล์ทั้งหมดบน Disk แบบ Parallel หลังจากลบ DB สำเร็จแล้วเท่านั้น
    const filesToDelete = new Set();

    if (docex.docex_file) {
      filesToDelete.add(
        path.join(
          __dirname,
          "../../../uploads/document",
          path.basename(docex.docex_file),
        ),
      );
    }

    for (const item of [...docexLogs, ...docexTrackings]) {
      if (item.docexlog_file) {
        filesToDelete.add(
          path.join(
            __dirname,
            "../../../uploads/documentlog",
            path.basename(item.docexlog_file),
          ),
        );
      }
    }

    for (const exp of docExports) {
      if (exp.export_file) {
        filesToDelete.add(
          path.join(
            __dirname,
            "../../../uploads/docexport",
            path.basename(exp.export_file),
          ),
        );
      }
    }

    if (filesToDelete.size > 0) {
      await Promise.allSettled([...filesToDelete].map(safeUnlink));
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
