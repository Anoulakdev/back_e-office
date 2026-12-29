const prisma = require("../../prisma/prisma");

module.exports = async (req, res) => {
  try {
    const divisionIdNum = Number(req.params.divisionId);
    if (
      !req.params.divisionId ||
      !Number.isInteger(divisionIdNum) ||
      divisionIdNum <= 0
    ) {
      return res.status(400).json({ message: "Invalid divisionId" });
    }

    const division = await prisma.division.findUnique({
      where: { id: divisionIdNum },
      include: { department: true },
    });

    if (!division) {
      return res.status(404).json({ message: "Division not found" });
    }

    return res.json(division);
  } catch (err) {
    console.error("Error fetching division:", err);
    return res.status(500).json({ message: "Server Error" });
  }
};
