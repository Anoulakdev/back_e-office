const prisma = require("../../prisma/prisma");

module.exports = async (req, res) => {
  try {
    const rawPosgroupId = req.query?.posgroupId;
    const where = {};

    if (
      rawPosgroupId !== undefined &&
      rawPosgroupId !== "" &&
      rawPosgroupId !== "null" &&
      rawPosgroupId !== "undefined"
    ) {
      const posgroupIdNum = Number(rawPosgroupId);
      if (!Number.isInteger(posgroupIdNum) || posgroupIdNum <= 0) {
        return res.status(400).json({ message: "Invalid posgroupId" });
      }
      where.posgroupId = posgroupIdNum;
    }

    const positionCodes = await prisma.positionCode.findMany({
      where,
      orderBy: { id: "asc" },
      include: { positiongroup: true },
    });

    return res.json(positionCodes);
  } catch (err) {
    console.error("Error listing position codes:", err);
    return res.status(500).json({ message: "Server Error" });
  }
};
