const prisma = require("../../prisma/prisma");

const MAX_LIMIT = 200;

const parseQueryInt = (rawVal, fieldName) => {
  if (rawVal === undefined || rawVal === null || rawVal === "") {
    return { value: null };
  }
  const num = Number(rawVal);
  if (!Number.isInteger(num) || num <= 0) {
    return { error: `Invalid ${fieldName}` };
  }
  return { value: num };
};

module.exports = async (req, res) => {
  try {
    const rawSearch = req.query?.search;
    const search = typeof rawSearch === "string" ? rawSearch.trim() : "";

    const where = {};

    if (search) {
      where.OR = [
        { first_name: { contains: search, mode: "insensitive" } },
        { last_name: { contains: search, mode: "insensitive" } },
        { emp_code: { contains: search, mode: "insensitive" } },
      ];
    }

    const filterFields = [
      "departmentId",
      "divisionId",
      "officeId",
      "unitId",
      "subunitId",
    ];
    for (const field of filterFields) {
      const parsed = parseQueryInt(req.query?.[field], field);
      if (parsed.error) {
        return res.status(400).json({ message: parsed.error });
      }
      if (parsed.value !== null) {
        where[field] = parsed.value;
      }
    }

    const include = {
      position: true,
      department: true,
      division: true,
      office: true,
      unit: true,
      user: {
        select: {
          username: true,
          status: true,
          employee_code: true,
          employeeId: true,
          rankId: true,
          roleId: true,
        },
      },
    };

    const hasPagination =
      req.query?.page !== undefined || req.query?.limit !== undefined;

    if (hasPagination) {
      const rawPage = Number(req.query?.page);
      const rawLimit = Number(req.query?.limit);
      const page =
        Number.isInteger(rawPage) && rawPage > 0 ? rawPage : 1;
      const limit =
        Number.isInteger(rawLimit) && rawLimit > 0
          ? Math.min(rawLimit, MAX_LIMIT)
          : 50;
      const skip = (page - 1) * limit;

      const [total, employees] = await Promise.all([
        prisma.employee.count({ where }),
        prisma.employee.findMany({
          where,
          include,
          orderBy: { id: "asc" },
          skip,
          take: limit,
        }),
      ]);

      return res.json({
        data: employees,
        pagination: {
          total,
          page,
          limit,
          totalPages: Math.ceil(total / limit),
        },
      });
    }

    const employees = await prisma.employee.findMany({
      where,
      include,
      orderBy: { id: "asc" },
    });

    return res.json(employees);
  } catch (err) {
    console.error("Error listing employees:", err);
    return res.status(500).json({ message: "Server Error" });
  }
};
