const prisma = require("../../prisma/prisma");

module.exports = async (req, res) => {
  try {
    const departmentIdNum = Number(req.params.departmentId);
    if (
      !req.params.departmentId ||
      !Number.isInteger(departmentIdNum) ||
      departmentIdNum <= 0
    ) {
      return res.status(400).json({ message: "Invalid departmentId" });
    }

    const department = await prisma.department.findUnique({
      where: { id: departmentIdNum },
      include: {
        divisions: {
          orderBy: [{ division_code: "asc" }, { id: "asc" }],
          include: {
            units: { orderBy: [{ unit_code: "asc" }, { id: "asc" }] },
            offices: {
              orderBy: [{ office_code: "asc" }, { id: "asc" }],
              include: {
                units: { orderBy: [{ unit_code: "asc" }, { id: "asc" }] },
              },
            },
          },
        },
      },
    });

    if (!department) {
      return res.status(404).json({ message: "Department not found" });
    }

    return res.json(department);
  } catch (err) {
    console.error("Error fetching department:", err);
    return res.status(500).json({ message: "Server Error" });
  }
};
