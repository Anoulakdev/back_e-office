const prisma = require("../../prisma/prisma");

module.exports = async (req, res) => {
  try {
    const ranks = await prisma.rank.findMany({
      orderBy: { id: "asc" },
    });

    return res.json(ranks);
  } catch (err) {
    console.error("Error listing ranks:", err);
    return res.status(500).json({ message: "Server Error" });
  }
};
