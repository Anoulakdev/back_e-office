const moment = require("moment-timezone");
const prisma = require("../../../prisma/prisma");

const formatDate = (date) =>
  date ? moment(date).tz("Asia/Vientiane").format() : null;

module.exports = async (req, res) => {
  try {
    const idNum = Number(req.params.docdirectorId);
    if (!req.params.docdirectorId || !Number.isInteger(idNum) || idNum <= 0) {
      return res.status(400).json({ message: "Invalid docdirectorId" });
    }

    const docdt = await prisma.docDirector.findUnique({
      where: { id: idNum },
      select: {
        docdt_fileoriginal: true,
        docdt_file: true,
        docdt_filetype: true,
        docdt_filesize: true,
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
        docdtlogs: {
          // กรองเฉพาะ log ที่มีข้อมูลไฟล์แนบตั้งแต่ใน DB
          where: {
            OR: [
              { docdtlog_original: { not: null } },
              { docdtlog_file: { not: null } },
              { docdtlog_type: { not: null } },
              { docdtlog_size: { not: null } },
            ],
          },
          orderBy: [{ createdAt: "asc" }, { id: "asc" }],
          select: {
            docdtlog_original: true,
            docdtlog_file: true,
            docdtlog_type: true,
            docdtlog_size: true,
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

    if (!docdt) {
      return res.status(404).json({ message: "document not found" });
    }

    // ลบ log ซ้ำตาม 4 ฟิลด์ไฟล์แนบ
    const uniqueMap = new Map();
    for (const log of docdt.docdtlogs) {
      const key = `${log.docdtlog_original ?? ""}\0${log.docdtlog_file ?? ""}\0${log.docdtlog_type ?? ""}\0${log.docdtlog_size ?? ""}`;
      if (!uniqueMap.has(key)) {
        uniqueMap.set(key, {
          ...log,
          createdAt: formatDate(log.createdAt),
        });
      }
    }

    return res.json({
      docdt_fileoriginal: docdt.docdt_fileoriginal,
      docdt_file: docdt.docdt_file,
      docdt_filetype: docdt.docdt_filetype,
      docdt_filesize: docdt.docdt_filesize,
      createdAt: formatDate(docdt.createdAt),
      creator: docdt.creator,
      docdtlogs: Array.from(uniqueMap.values()),
    });
  } catch (err) {
    console.error("Error fetching docdirector documents:", err);
    return res.status(500).json({ message: "Server Error" });
  }
};
