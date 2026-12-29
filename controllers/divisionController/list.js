const prisma = require("../../prisma/prisma");

module.exports = async (req, res) => {
  try {
    const rawDeptId = req.query?.departmentId;
    const where = {};

    if (
      rawDeptId !== undefined &&
      rawDeptId !== "" &&
      rawDeptId !== "null" &&
      rawDeptId !== "undefined"
    ) {
      const deptIdNum = Number(rawDeptId);
      if (!Number.isInteger(deptIdNum) || deptIdNum <= 0) {
        return res.status(400).json({ message: "Invalid departmentId" });
      }
      where.departmentId = deptIdNum;
    }

    const divisions = await prisma.division.findMany({
      where,
      include: { department: true },
      orderBy: [{ division_code: "asc" }, { id: "asc" }],
    });

    return res.json(divisions);
  } catch (err) {
    console.error("Error listing divisions:", err);
    return res.status(500).json({ message: "Server Error" });
  }
};
