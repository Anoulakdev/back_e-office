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
    const { docdirectorIds } = req.body || {};

    if (!Array.isArray(docdirectorIds) || docdirectorIds.length === 0) {
      return res.status(400).json({
        message: "docdirectorIds must be a non-empty array",
      });
    }

    // แปลงเป็นจำนวนเต็มบวกและตัด ID ซ้ำ
    const targetIds = [
      ...new Set(
        docdirectorIds
          .map((id) => Number(id))
          .filter((id) => Number.isInteger(id) && id > 0),
      ),
    ];

    if (targetIds.length === 0) {
      return res.status(400).json({
        message: "No valid IDs provided in docdirectorIds",
      });
    }

    // 1. ค้นหาเอกสารที่มีอยู่จริงแบบ Batch (select เฉพาะ id และชื่อไฟล์)
    const existingDocs = await prisma.docDirector.findMany({
      where: { id: { in: targetIds } },
      select: { id: true, docdt_file: true },
    });

    if (existingDocs.length === 0) {
      return res.status(200).json({
        message: "Deleted 0 documents successfully!",
        deletedCount: 0,
      });
    }

    const existingIds = existingDocs.map((d) => d.id);

    // 2. ดึงเฉพาะชื่อไฟล์แนบจาก Log และ Tracking พร้อมกันแบบ Parallel
    const [docdtLogs, docdtTrackings] = await Promise.all([
      prisma.docdtLog.findMany({
        where: { docdtId: { in: existingIds }, docdtlog_file: { not: null } },
        select: { docdtlog_file: true },
      }),
      prisma.docdtTracking.findMany({
        where: { docdtId: { in: existingIds }, docdtlog_file: { not: null } },
        select: { docdtlog_file: true },
      }),
    ]);

    // 3. ลบข้อมูลทั้งหมดในฐานข้อมูลใน Transaction เดียว
    const [, , deletedDocs] = await prisma.$transaction([
      prisma.docdtLog.deleteMany({
        where: { docdtId: { in: existingIds } },
      }),
      prisma.docdtTracking.deleteMany({
        where: { docdtId: { in: existingIds } },
      }),
      prisma.docDirector.deleteMany({
        where: { id: { in: existingIds } },
      }),
    ]);

    // 4. ลบไฟล์บน Disk แบบ Parallel หลังจากลบ DB สำเร็จแล้วเท่านั้น
    const filesToDelete = new Set();

    for (const doc of existingDocs) {
      if (doc.docdt_file) {
        filesToDelete.add(
          path.join(
            __dirname,
            "../../../uploads/document",
            path.basename(doc.docdt_file),
          ),
        );
      }
    }

    for (const item of [...docdtLogs, ...docdtTrackings]) {
      if (item.docdtlog_file) {
        filesToDelete.add(
          path.join(
            __dirname,
            "../../../uploads/documentlog",
            path.basename(item.docdtlog_file),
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
    console.error("Error in removeall:", err);
    return res.status(500).json({ message: "Server Error" });
  }
};
