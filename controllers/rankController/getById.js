const prisma = require("../../prisma/prisma");

module.exports = async (req, res) => {
  try {
    const rankIdNum = Number(req.params.rankId);
    if (!req.params.rankId || !Number.isInteger(rankIdNum) || rankIdNum <= 0) {
      return res.status(400).json({ message: "Invalid rankId" });
    }

    const rank = await prisma.rank.findUnique({
      where: { id: rankIdNum },
    });

    if (!rank) {
      return res.status(404).json({ message: "rank not found" });
    }

    return res.json(rank);
  } catch (err) {
    console.error("Error fetching rank:", err);
    return res.status(500).json({ message: "Server Error" });
  }
};
