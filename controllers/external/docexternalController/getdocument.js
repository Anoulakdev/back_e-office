const moment = require("moment-timezone");
const prisma = require("../../../prisma/prisma");

const formatDate = (date) =>
  date ? moment(date).tz("Asia/Vientiane").format() : null;

module.exports = async (req, res) => {
  try {
    const idNum = Number(req.params.docexternalId);
    if (!req.params.docexternalId || !Number.isInteger(idNum) || idNum <= 0) {
      return res.status(400).json({ message: "Invalid docexternalId" });
    }

    const docex = await prisma.docExternal.findUnique({
      where: { id: idNum },
      select: {
        docex_fileoriginal: true,
        docex_file: true,
        docex_filetype: true,
        docex_filesize: true,
        createdAt: true,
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
        docexlogs: {
          // กรองเฉพาะ log ที่มีข้อมูลไฟล์แนบตั้งแต่ใน DB
          where: {
            OR: [
              { docexlog_original: { not: null } },
              { docexlog_file: { not: null } },
              { docexlog_type: { not: null } },
              { docexlog_size: { not: null } },
            ],
          },
          orderBy: [{ createdAt: "asc" }, { id: "asc" }],
          select: {
            docexlog_original: true,
            docexlog_file: true,
            docexlog_type: true,
            docexlog_size: true,
            docstatus: true,
            createdAt: true,
            assigner: {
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
            receiver: {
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
        },
      },
    });

    if (!docex) {
      return res.status(404).json({ message: "document not found" });
    }

    // ลบ log ซ้ำตาม 4 ฟิลด์ไฟล์แนบ
    const uniqueMap = new Map();
    for (const log of docex.docexlogs) {
      const key = `${log.docexlog_original ?? ""}\0${log.docexlog_file ?? ""}\0${log.docexlog_type ?? ""}\0${log.docexlog_size ?? ""}`;
      if (!uniqueMap.has(key)) {
        uniqueMap.set(key, {
          ...log,
          createdAt: formatDate(log.createdAt),
        });
      }
    }

    return res.json({
      docex_fileoriginal: docex.docex_fileoriginal,
      docex_file: docex.docex_file,
      docex_filetype: docex.docex_filetype,
      docex_filesize: docex.docex_filesize,
      createdAt: formatDate(docex.createdAt),
      creator: docex.creator,
      docexlogs: Array.from(uniqueMap.values()),
    });
  } catch (err) {
    console.error("Error fetching docexternal documents:", err);
    return res.status(500).json({ message: "Server Error" });
  }
};
