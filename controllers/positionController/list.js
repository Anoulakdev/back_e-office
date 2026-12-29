const prisma = require("../../prisma/prisma");

module.exports = async (req, res) => {
  try {
    const rawPoscodeId = req.query?.poscodeId;
    const where = {};

    if (
      rawPoscodeId !== undefined &&
      rawPoscodeId !== "" &&
      rawPoscodeId !== "null" &&
      rawPoscodeId !== "undefined"
    ) {
      const poscodeIdNum = Number(rawPoscodeId);
      if (!Number.isInteger(poscodeIdNum) || poscodeIdNum <= 0) {
        return res.status(400).json({ message: "Invalid poscodeId" });
      }
      where.poscodeId = poscodeIdNum;
    }

    const positions = await prisma.position.findMany({
      where,
      orderBy: [{ poscodeId: "asc" }, { id: "asc" }],
      include: {
        positioncode: {
          include: {
            positiongroup: true,
          },
        },
      },
    });

    return res.json(positions);
  } catch (err) {
    console.error("Error listing positions:", err);
    return res.status(500).json({ message: "Server Error" });
  }
};
