const prisma = require("../../prisma/prisma");

module.exports = async (req, res) => {
  try {
    const rawRolemenuId = req.query?.rolemenuId;
    const where = {};

    if (
      rawRolemenuId !== undefined &&
      rawRolemenuId !== "" &&
      rawRolemenuId !== "null" &&
      rawRolemenuId !== "undefined"
    ) {
      const rolemenuIdNum = Number(rawRolemenuId);
      if (!Number.isInteger(rolemenuIdNum) || rolemenuIdNum <= 0) {
        return res.status(400).json({ message: "Invalid rolemenuId" });
      }
      where.rolemenuId = rolemenuIdNum;
    }

    const permissions = await prisma.permission.findMany({
      where,
      orderBy: { id: "asc" },
    });

    return res.json(permissions);
  } catch (err) {
    console.error("Error listing permissions:", err);
    return res.status(500).json({ message: "Server Error" });
  }
};
