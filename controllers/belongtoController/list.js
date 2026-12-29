const prisma = require("../../prisma/prisma");

module.exports = async (req, res) => {
  try {
    const belongto = await prisma.belongTo.findMany({
      orderBy: { id: "asc" },
    });

    return res.json(belongto);
  } catch (err) {
    console.error("Error listing belongto:", err);
    return res.status(500).json({ message: "Server Error" });
  }
};
