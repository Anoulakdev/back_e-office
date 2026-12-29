const prisma = require("../../prisma/prisma");

module.exports = async (req, res) => {
  try {
    const includeChildren = req.query?.includeChildren !== "false";

    const queryOptions = {
      orderBy: [{ department_code: "asc" }, { id: "asc" }],
    };

    if (includeChildren) {
      queryOptions.include = {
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
      };
    }

    const departments = await prisma.department.findMany(queryOptions);

    return res.json(departments);
  } catch (err) {
    console.error("Error listing departments:", err);
    return res.status(500).json({ message: "Server Error" });
  }
};
