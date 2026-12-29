const prisma = require("../../prisma/prisma");

module.exports = async (req, res) => {
  try {
    const rawDivisionId = req.query?.divisionId;
    const where = {};

    if (
      rawDivisionId !== undefined &&
      rawDivisionId !== "" &&
      rawDivisionId !== "null" &&
      rawDivisionId !== "undefined"
    ) {
      const divisionIdNum = Number(rawDivisionId);
      if (!Number.isInteger(divisionIdNum) || divisionIdNum <= 0) {
        return res.status(400).json({ message: "Invalid divisionId" });
      }
      where.divisionId = divisionIdNum;
    }

    const offices = await prisma.office.findMany({
      where,
      include: { division: true },
      orderBy: [{ office_code: "asc" }, { id: "asc" }],
    });

    return res.json(offices);
  } catch (err) {
    console.error("Error listing offices:", err);
    return res.status(500).json({ message: "Server Error" });
  }
};
