const prisma = require("../../prisma/prisma");

module.exports = async (req, res) => {
  try {
    const departments = await prisma.department.findMany({
      where: { department_status: "A" },
      orderBy: [{ department_code: "asc" }, { id: "asc" }],
      select: {
        id: true,
        department_name: true,
        department_code: true,
        short_name: true,
        department_status: true,
        employees: {
          where: {
            user: { some: { status: "A" } },
          },
          select: {
            id: true,
            first_name: true,
            last_name: true,
            emp_code: true,
            gender: true,
            tel: true,
            email: true,
            empimg: true,
            posId: true,
            divisionId: true,
            officeId: true,
            unitId: true,
            user: {
              where: { status: "A" },
              select: {
                id: true,
                username: true,
                status: true,
                rankId: true,
                roleId: true,
              },
            },
          },
          orderBy: { id: "asc" },
        },
      },
    });

    return res.json(departments);
  } catch (err) {
    console.error("Error listing department users:", err);
    return res.status(500).json({ message: "Server Error" });
  }
};
