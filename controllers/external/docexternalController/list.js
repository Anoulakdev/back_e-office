const moment = require("moment-timezone");
const prisma = require("../../../prisma/prisma");

const toPositiveInt = (val) => {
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
  return Number.isInteger(num) && num > 0 ? num : null;
};

const formatDate = (date) =>
  date ? moment(date).tz("Asia/Vientiane").format() : null;

module.exports = async (req, res) => {
  try {
    const username = req.user?.username;
    if (!username) {
      return res.status(401).json({ message: "Unauthorized" });
    }

    const {
      search,
      priority,
      outsider,
      assignto,
      selectDateStart,
      selectDateEnd,
      doctypeId,
      page = 1,
      limit = 10,
    } = req.query;

    const pageNumber = Math.max(1, parseInt(page, 10) || 1);
    const pageSize = Math.min(100, Math.max(1, parseInt(limit, 10) || 10));
    const skip = (pageNumber - 1) * pageSize;
    const take = pageSize;

    const where = {};

    if (Number(req.user?.roleId) === 2) {
      where.extype = 1;
    } else {
      where.creatorCode = username;
    }

    const doctypeIdNum = toPositiveInt(doctypeId);
    if (doctypeIdNum) {
      where.doctypeId = doctypeIdNum;
    }

    const trimmedSearch = typeof search === "string" ? search.trim() : "";
    if (trimmedSearch) {
      where.OR = [
        { docex_no: { contains: trimmedSearch, mode: "insensitive" } },
        { docex_title: { contains: trimmedSearch, mode: "insensitive" } },
      ];
    }

    const priorityNum = toPositiveInt(priority);
    if (priorityNum) {
      where.priorityId = priorityNum;
    }

    if (assignto === null || assignto === "null") {
      where.assignto = null;
    } else if (assignto !== undefined && assignto !== "") {
      const assignNum = Number(assignto);
      if (Number.isInteger(assignNum)) {
        where.assignto = assignNum;
      }
    }

    const trimmedOutsider = typeof outsider === "string" ? outsider.trim() : "";
    if (trimmedOutsider) {
      where.outsider = {
        is: {
          name: { contains: trimmedOutsider, mode: "insensitive" },
        },
      };
    }

    if (selectDateStart && selectDateEnd) {
      const startDate = new Date(`${selectDateStart}T00:00:00+07:00`);
      const endDate = new Date(`${selectDateEnd}T23:59:59+07:00`);
      if (
        !Number.isNaN(startDate.getTime()) &&
        !Number.isNaN(endDate.getTime())
      ) {
        where.createdAt = { gte: startDate, lte: endDate };
      }
    }

    const [docexternals, total] = await Promise.all([
      prisma.docExternal.findMany({
        where,
        skip,
        take,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        include: {
          docexlogs: {
            include: { docstatus: true },
            take: 1,
            orderBy: [{ createdAt: "desc" }, { id: "desc" }],
          },
          priority: true,
          doctype: true,
          closureStatus: true,
          outsider: {
            include: { belongto: true },
          },
          creator: {
            select: {
              username: true,
              employee: {
                select: {
                  first_name: true,
                  last_name: true,
                  emp_code: true,
                  gender: true,
                  tel: true,
                  email: true,
                },
              },
            },
          },
        },
      }),
      prisma.docExternal.count({ where }),
    ]);

    const formattedDocs = docexternals.map((doc) => ({
      ...doc,
      createdAt: formatDate(doc.createdAt),
      updatedAt: formatDate(doc.updatedAt),
    }));

    return res.json({
      total,
      page: pageNumber,
      limit: pageSize,
      totalPages: Math.ceil(total / pageSize),
      formattedDocs,
    });
  } catch (err) {
    console.error("Error listing docexternals:", err);
    return res.status(500).json({ message: "Server Error" });
  }
};
