const moment = require("moment-timezone");
const prisma = require("../../../prisma/prisma");

const MAX_LIMIT = 100;

const formatDateTime = (date) =>
  date ? moment(date).tz("Asia/Vientiane").format("YYYY-MM-DD HH:mm:ss") : null;

module.exports = async (req, res) => {
  try {
    const username =
      typeof req.user?.username === "string" ? req.user.username.trim() : "";

    if (!username) {
      return res.status(401).json({ message: "Unauthorized" });
    }

    const { selectDateStart, selectDateEnd, page, limit } = req.query;

    // รวมเงื่อนไขสิทธิ์ (EXISTS ผ่าน docinternal.docinlogs) + กรองไฟล์ไม่ว่างใน query เดียว
    const where = {
      AND: [
        { docinlog_file: { not: null } },
        { docinlog_file: { not: "" } },
      ],
      docinternal: {
        docinlogs: {
          some: {
            OR: [{ assignerCode: username }, { receiverCode: username }],
          },
        },
      },
    };

    if (selectDateStart && selectDateEnd) {
      const startDate = new Date(`${selectDateStart}T00:00:00+07:00`);
      const endDate = new Date(`${selectDateEnd}T23:59:59+07:00`);

      if (
        !Number.isNaN(startDate.getTime()) &&
        !Number.isNaN(endDate.getTime())
      ) {
        where.createdAt = {
          gte: startDate,
          lte: endDate,
        };
      }
    }

    const hasPagination = page !== undefined || limit !== undefined;
    const pageNumber = Math.max(1, parseInt(page, 10) || 1);
    const pageSize = Math.min(MAX_LIMIT, Math.max(1, parseInt(limit, 10) || 10));

    const documents = await prisma.docinLog.findMany({
      where,
      distinct: ["docinlog_file"],
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      ...(hasPagination && {
        skip: (pageNumber - 1) * pageSize,
        take: pageSize,
      }),
      select: {
        docinId: true,
        docinlog_original: true,
        docinlog_file: true,
        docinlog_type: true,
        docinlog_size: true,
        docinlog_url: true,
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
    });

    const uniqueDocs = documents.map((doc) => ({
      ...doc,
      createdAt: formatDateTime(doc.createdAt),
    }));

    return res.json(uniqueDocs);
  } catch (err) {
    console.error("Error fetching docinlog documents:", err);
    return res.status(500).json({ message: "Server Error" });
  }
};
