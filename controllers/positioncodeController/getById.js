const prisma = require("../../prisma/prisma");

module.exports = async (req, res) => {
  try {
    const poscodeIdNum = Number(req.params.poscodeId);
    if (
      !req.params.poscodeId ||
      !Number.isInteger(poscodeIdNum) ||
      poscodeIdNum <= 0
    ) {
      return res.status(400).json({ message: "Invalid poscodeId" });
    }

    const positionCode = await prisma.positionCode.findUnique({
      where: { id: poscodeIdNum },
      include: { positiongroup: true },
    });

    if (!positionCode) {
      return res.status(404).json({ message: "position not found" });
    }

    return res.json(positionCode);
  } catch (err) {
    console.error("Error fetching position code:", err);
    return res.status(500).json({ message: "Server Error" });
  }
};
