const prisma = require("../../prisma/prisma");

module.exports = async (req, res) => {
  try {
    const positionIdNum = Number(req.params.positionId);
    if (
      !req.params.positionId ||
      !Number.isInteger(positionIdNum) ||
      positionIdNum <= 0
    ) {
      return res.status(400).json({ message: "Invalid positionId" });
    }

    const position = await prisma.position.findUnique({
      where: { id: positionIdNum },
      include: {
        positioncode: {
          include: {
            positiongroup: true,
          },
        },
      },
    });

    if (!position) {
      return res.status(404).json({ message: "position not found" });
    }

    return res.json(position);
  } catch (err) {
    console.error("Error fetching position:", err);
    return res.status(500).json({ message: "Server Error" });
  }
};
