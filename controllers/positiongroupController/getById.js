const prisma = require("../../prisma/prisma");

module.exports = async (req, res) => {
  try {
    const rawId = req.params?.posgroupId ?? req.params?.posgroudId;
    const posgroupIdNum = Number(rawId);
    if (!rawId || !Number.isInteger(posgroupIdNum) || posgroupIdNum <= 0) {
      return res.status(400).json({ message: "Invalid posgroupId" });
    }

    const positionGroup = await prisma.positionGroup.findUnique({
      where: { id: posgroupIdNum },
      include: {
        positioncodes: {
          orderBy: { id: "asc" },
          include: {
            positions: {
              orderBy: { id: "asc" },
            },
          },
        },
      },
    });

    if (!positionGroup) {
      return res.status(404).json({ message: "position not found" });
    }

    return res.json(positionGroup);
  } catch (err) {
    console.error("Error fetching position group:", err);
    return res.status(500).json({ message: "Server Error" });
  }
};
