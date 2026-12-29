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
    const {
      departmentId,
      search,
      startDate,
      endDate,
      doctypeId,
      page = 1,
      limit = 10,
    } = req.query;

    // Clamp page & limit ป้องกัน skip ติดลบและ limit สูงเกินไป
    const pageNumber = Math.max(1, parseInt(page, 10) || 1);
    const pageSize = Math.min(100, Math.max(1, parseInt(limit, 10) || 10));
    const skip = (pageNumber - 1) * pageSize;
    const take = pageSize;

    const emptyResponse = () =>
      res.json({
        total: 0,
        page: pageNumber,
        limit: pageSize,
        totalPages: 0,
        formattedDocs: [],
      });

    // สร้างเงื่อนไข where ตาม role
    const where = {};
    const roleId = Number(req.user?.roleId);

    if (roleId === 6) {
      const userDeptId = toPositiveInt(req.user?.employee?.departmentId);
      if (!userDeptId) return emptyResponse();
      where.creator = { employee: { departmentId: userDeptId } };
    } else if (roleId === 7) {
      const userDivId = toPositiveInt(req.user?.employee?.divisionId);
      if (!userDivId) return emptyResponse();
      where.creator = { employee: { divisionId: userDivId } };
    } else if (roleId === 8) {
      const userOfficeId = toPositiveInt(req.user?.employee?.officeId);
      if (!userOfficeId) return emptyResponse();
      where.creator = { employee: { officeId: userOfficeId } };
    } else if (roleId === 1) {
      const filterDeptId = toPositiveInt(departmentId);
      if (filterDeptId) {
        where.creator = { employee: { departmentId: filterDeptId } };
      }
    }

    const filterDoctypeId = toPositiveInt(doctypeId);
    if (filterDoctypeId) {
      where.doctypeId = filterDoctypeId;
    }

    const trimmedSearch = typeof search === "string" ? search.trim() : "";
    if (trimmedSearch) {
      where.OR = [
        { docdt_no: { contains: trimmedSearch, mode: "insensitive" } },
        { docdt_title: { contains: trimmedSearch, mode: "insensitive" } },
      ];
    }

    if (startDate && endDate) {
      const sDate = new Date(`${startDate}T00:00:00+07:00`);
      const eDate = new Date(`${endDate}T23:59:59+07:00`);
      if (!Number.isNaN(sDate.getTime()) && !Number.isNaN(eDate.getTime())) {
        where.createdAt = { gte: sDate, lte: eDate };
      }
    }

    // ดึงข้อมูลและนับจำนวนพร้อมกันแบบ Parallel
    const [docdirectors, total] = await Promise.all([
      prisma.docDirector.findMany({
        where,
        skip,
        take,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        include: {
          priority: true,
          doctype: true,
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
      prisma.docDirector.count({ where }),
    ]);

    const formattedDocs = docdirectors.map((doc) => ({
      docdtId: doc.id,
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
    console.error("Error listing docdirectors by department:", err);
    return res.status(500).json({ message: "Server Error" });
  }
};
