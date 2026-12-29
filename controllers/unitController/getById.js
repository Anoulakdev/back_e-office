const prisma = require("../../prisma/prisma");

module.exports = async (req, res) => {
  try {
    const unitIdNum = Number(req.params.unitId);
    if (!req.params.unitId || !Number.isInteger(unitIdNum) || unitIdNum <= 0) {
      return res.status(400).json({ message: "Invalid unitId" });
    }

    const unit = await prisma.unit.findUnique({
      where: { id: unitIdNum },
      include: {
        division: true,
        office: true,
      },
    });

    if (!unit) {
      return res.status(404).json({ message: "unit not found" });
    }

    return res.json(unit);
  } catch (err) {
    console.error("Error fetching unit:", err);
    return res.status(500).json({ message: "Server Error" });
  }
};
