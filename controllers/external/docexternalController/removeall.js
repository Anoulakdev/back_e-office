const fs = require("fs").promises;
const path = require("path");
const prisma = require("../../../prisma/prisma");

const safeUnlink = async (filePath) => {
  try {
    await fs.unlink(filePath);
  } catch (err) {
    if (err.code !== "ENOENT") {
      console.error(`Error deleting file ${filePath}:`, err.message);
    }
  }
};

module.exports = async (req, res) => {
  try {
    const { docexternalIds } = req.body || {};

    if (!Array.isArray(docexternalIds) || docexternalIds.length === 0) {
      return res.status(400).json({
        message: "docexternalIds must be a non-empty array",
      });
    }

    // แปลงเป็นจำนวนเต็มบวกและตัด ID ซ้ำ
    const targetIds = [
      ...new Set(
        docexternalIds
          .map((id) => Number(id))
          .filter((id) => Number.isInteger(id) && id > 0),
      ),
    ];

    if (targetIds.length === 0) {
      return res.status(400).json({
        message: "No valid IDs provided in docexternalIds",
      });
    }

    // 1. ค้นหาเอกสารที่มีอยู่จริงแบบ Batch
    const existingDocs = await prisma.docExternal.findMany({
      where: { id: { in: targetIds } },
      select: { id: true, docex_file: true },
    });

    if (existingDocs.length === 0) {
      return res.status(200).json({
        message: "Deleted 0 documents successfully!",
        deletedCount: 0,
      });
    }

    const existingIds = existingDocs.map((d) => d.id);

    // 2. ดึงเฉพาะชื่อไฟล์แนบจาก Log, Tracking และ DocExport พร้อมกันแบบ Parallel
    const [docexLogs, docexTrackings, docExports] = await Promise.all([
      prisma.docexLog.findMany({
        where: { docexId: { in: existingIds }, docexlog_file: { not: null } },
        select: { docexlog_file: true },
      }),
      prisma.docexTracking.findMany({
        where: { docexId: { in: existingIds }, docexlog_file: { not: null } },
        select: { docexlog_file: true },
      }),
      prisma.docExport.findMany({
        where: { docexId: { in: existingIds }, export_file: { not: null } },
        select: { export_file: true },
      }),
    ]);

    // 3. ลบข้อมูลทั้งหมดในฐานข้อมูลใน Transaction เดียว
    const [, , , deletedDocs] = await prisma.$transaction([
      prisma.docExport.deleteMany({
        where: { docexId: { in: existingIds } },
      }),
      prisma.docexLog.deleteMany({
        where: { docexId: { in: existingIds } },
      }),
      prisma.docexTracking.deleteMany({
        where: { docexId: { in: existingIds } },
      }),
      prisma.docExternal.deleteMany({
        where: { id: { in: existingIds } },
      }),
    ]);

    // 4. ลบไฟล์บน Disk แบบ Parallel หลังจากลบ DB สำเร็จแล้วเท่านั้น
    const filesToDelete = new Set();

    for (const doc of existingDocs) {
      if (doc.docex_file) {
        filesToDelete.add(
          path.join(
            __dirname,
            "../../../uploads/document",
            path.basename(doc.docex_file),
          ),
        );
      }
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

    return res.status(200).json({
      message: `Deleted ${deletedDocs.count} documents successfully!`,
      deletedCount: deletedDocs.count,
    });
  } catch (err) {
    console.error("Error in removeall (docexternal):", err);
    return res.status(500).json({ message: "Server Error" });
  }
};
