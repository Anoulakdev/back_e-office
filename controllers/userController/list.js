const prisma = require("../../prisma/prisma");
const moment = require("moment-timezone");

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

module.exports = async (req, res) => {
  try {
    // ตรวจสอบสิทธิ์ผู้ดูรายชื่อผู้ใช้: อนุญาตเฉพาะ roleId = 1 และ 5
    const actorRoleId = Number(req.user?.roleId);
    const actorId = toPositiveInt(req.user?.id);
    if (![1, 5].includes(actorRoleId)) {
      return res.status(403).json({
        message: "ທ່ານບໍ່ມີສິດເບິ່ງລາຍຊື່ຜູ້ໃຊ້",
      });
    }

    const {
      status,
      search,
      roleId,
      departmentId,
      divisionId,
      officeId,
      unitId,
      subunitId,
      page = 1,
      limit = 10,
    } = req.query;

    const currentPage = Math.max(1, parseInt(page, 10) || 1);
    const take = Math.min(100, Math.max(1, parseInt(limit, 10) || 10));
    const skip = (currentPage - 1) * take;

    const where = {};

    if (typeof status === "string" && status.trim()) {
      where.status = status.trim();
    }

    const trimmedSearch = typeof search === "string" ? search.trim() : "";
    if (trimmedSearch) {
      where.OR = [
        {
          username: { contains: trimmedSearch, mode: "insensitive" },
        },
        {
          employee: {
            first_name: { contains: trimmedSearch, mode: "insensitive" },
          },
        },
        {
          employee: {
            last_name: { contains: trimmedSearch, mode: "insensitive" },
          },
        },
      ];
    }

    const roleIdNum = toPositiveInt(roleId);
    if (roleIdNum) where.roleId = roleIdNum;

    // รวมเงื่อนไขของ employee ไว้ใน object เดียว ไม่ให้เขียนทับกัน
    const employeeWhere = {};
    const deptIdNum = toPositiveInt(departmentId);
    const divIdNum = toPositiveInt(divisionId);
    const offIdNum = toPositiveInt(officeId);
    const unitIdNum = toPositiveInt(unitId);
    const subUnitIdNum = toPositiveInt(subunitId);

    // roleId = 1 ดูได้ทุกฝ่าย (กรองตาม query ได้), roleId = 5 บังคับเห็นเฉพาะฝ่ายตัวเอง
    if (actorRoleId === 5) {
      const actorRecord = actorId
        ? await prisma.user.findUnique({
            where: { id: actorId },
            select: { employee: { select: { departmentId: true } } },
          })
        : null;

      const actorDeptId =
        toPositiveInt(actorRecord?.employee?.departmentId) ??
        toPositiveInt(req.user?.employee?.departmentId);

      if (!actorDeptId) {
        return res.json({
          data: [],
          pagination: {
            total: 0,
            page: currentPage,
            limit: take,
            totalPages: 0,
          },
        });
      }

      employeeWhere.departmentId = actorDeptId;
    } else if (deptIdNum) {
      employeeWhere.departmentId = deptIdNum;
    }

    if (divIdNum) employeeWhere.divisionId = divIdNum;
    if (offIdNum) employeeWhere.officeId = offIdNum;
    if (unitIdNum) employeeWhere.unitId = unitIdNum;
    if (subUnitIdNum) employeeWhere.subunitId = subUnitIdNum;

    if (Object.keys(employeeWhere).length > 0) {
      where.employee = employeeWhere;
    }

    const [users, total] = await Promise.all([
      prisma.user.findMany({
        where,
        skip,
        take,
        orderBy: [{ roleId: "asc" }, { rankId: "asc" }, { id: "asc" }],
        select: {
          id: true,
          username: true,
          status: true,
          employee_code: true,
          employeeId: true,
          rankId: true,
          roleId: true,
          createdById: true,
          createdAt: true,
          updatedAt: true,
          rank: true,
          role: true,
          employee: {
            include: {
              position: true,
              department: true,
              division: true,
              office: true,
              unit: true,
              subunit: true,
            },
          },
        },
      }),
      prisma.user.count({ where }),
    ]);

    const formattedUsers = users.map((user) => ({
      ...user,
      createdAt: moment(user.createdAt).tz("Asia/Vientiane").format(),
      updatedAt: moment(user.updatedAt).tz("Asia/Vientiane").format(),
      employee: user.employee
        ? {
            ...user.employee,
            createdAt: moment(user.employee.createdAt)
              .tz("Asia/Vientiane")
              .format(),
            updatedAt: moment(user.employee.updatedAt)
              .tz("Asia/Vientiane")
              .format(),
          }
        : null,
    }));

    return res.json({
      data: formattedUsers,
      pagination: {
        total,
        page: currentPage,
        limit: take,
        totalPages: Math.ceil(total / take),
      },
    });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ message: "Server Error" });
  }
};
