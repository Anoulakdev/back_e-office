const prisma = require("../../prisma/prisma");

module.exports = async (req, res) => {
  try {
    const emp_code =
      typeof req.params?.emp_code === "string"
        ? req.params.emp_code.trim()
        : "";

    if (!emp_code) {
      return res.status(400).json({ message: "Invalid emp_code" });
    }

    const employee = await prisma.employee.findUnique({
      where: { emp_code },
      include: {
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
      },
    });

    if (!employee) {
      return res.status(404).json({ message: "employee not found" });
    }

    return res.json(employee);
  } catch (err) {
    console.error("Error fetching employee:", err);
    return res.status(500).json({ message: "Server Error" });
  }
};
