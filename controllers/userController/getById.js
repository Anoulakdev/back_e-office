const prisma = require("../../prisma/prisma");
const moment = require("moment-timezone");

module.exports = async (req, res) => {
  try {
    const userIdNum = Number(req.params.userId);
    if (!req.params.userId || !Number.isInteger(userIdNum) || userIdNum <= 0) {
      return res.status(400).json({ message: "Invalid userId" });
    }

    const user = await prisma.user.findUnique({
      where: { id: userIdNum },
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
    });

    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }

    // Format dates
    const formattedUser = {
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
    };

    return res.json(formattedUser);
  } catch (err) {
    console.error("Error fetching user by id:", err);
    return res.status(500).json({ message: "Server Error" });
  }
};
