const prisma = require("../../../prisma/prisma");
const moment = require("moment-timezone");

module.exports = async (req, res) => {
  try {
    const {
      search,
      priority,
      assignto,
      selectDateStart,
      selectDateEnd,
      doctypeId,
      page = 1,
      limit = 10,
    } = req.query;

    // แปลงค่า page & limit เป็นตัวเลข
    const pageNumber = Math.max(1, parseInt(page, 10) || 1);
    const pageSize = Math.min(100, Math.max(1, parseInt(limit, 10) || 10));

    // คำนวณค่าการแบ่งหน้า
    const skip = (pageNumber - 1) * pageSize;
    const take = pageSize;

    // สร้างเงื่อนไข where
    const where = {
      creatorCode: req.user.username,
    };

    if (doctypeId) {
      where.doctypeId = Number(doctypeId);
    }

    if (search) {
      where.OR = [
        { docin_no: { contains: search, mode: "insensitive" } },
        { docin_title: { contains: search, mode: "insensitive" } },
      ];
    }

    if (priority) {
      where.priorityId = Number(priority);
    }

    if (assignto === null || assignto === "null") {
      where.assignto = null;
    } else if (assignto) {
      where.assignto = Number(assignto);
    }

    if (selectDateStart && selectDateEnd) {
      const startDate = new Date(`${selectDateStart}T00:00:00+07:00`);
      const endDate = new Date(`${selectDateEnd}T23:59:59+07:00`);

      where.createdAt = {
        gte: new Date(startDate.toISOString()),
        lte: new Date(endDate.toISOString()),
      };
    }

    const [docinternals, total] = await Promise.all([
      prisma.docInternal.findMany({
        where,
        skip,
        take,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        include: {
          docinlogs: {
            include: {
              docstatus: true,
            },
            take: 1,
            orderBy: { createdAt: "desc" },
          },
          priority: true,
          doctype: true,
          closureStatus: true,
          fromDepartment: true,
          fromDivision: true,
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
                  departmentId: true,
                  divisionId: true,
                  officeId: true,
                  unitId: true,
                },
              },
            },
          },
        },
      }),
      prisma.docInternal.count({ where }),
    ]);

    // Format dates
    const formattedDocs = docinternals.map((doc) => ({
      docinId: doc.id,
      ...doc,
      createdAt: moment(doc.createdAt).tz("Asia/Vientiane").format(),
      updatedAt: moment(doc.updatedAt).tz("Asia/Vientiane").format(),
    }));

    return res.json({
      total,
      page: pageNumber,
      limit: pageSize,
      totalPages: Math.ceil(total / pageSize),
      formattedDocs,
    });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ message: "Server Error" });
  }
};
