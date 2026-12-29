const prisma = require("../../prisma/prisma");

module.exports = async (req, res) => {
  try {
    const rawBelongId = req.query?.belongId;
    const where = {};

    if (
      rawBelongId !== undefined &&
      rawBelongId !== "" &&
      rawBelongId !== "null" &&
      rawBelongId !== "undefined"
    ) {
      const belongIdNum = Number(rawBelongId);
      if (!Number.isInteger(belongIdNum) || belongIdNum < 0) {
        return res.status(400).json({ message: "Invalid belongId" });
      }

      if (belongIdNum === 0) {
        // ถ้า belongId = 0 ให้ดึงข้อมูลทั้งหมดแต่ไม่เอาที่ belongId = 1
        where.belongId = { not: 1 };
      } else {
        where.belongId = belongIdNum;
      }
    }

    const outsiders = await prisma.outsider.findMany({
      where,
      include: { belongto: true },
      orderBy: { id: "asc" },
    });

    return res.json(outsiders);
  } catch (err) {
    console.error("Error listing outsiders:", err);
    return res.status(500).json({ message: "Server Error" });
  }
};
