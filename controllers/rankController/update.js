const prisma = require("../../prisma/prisma");

module.exports = async (req, res) => {
  try {
    const rankIdNum = Number(req.params.rankId);
    if (!req.params.rankId || !Number.isInteger(rankIdNum) || rankIdNum <= 0) {
      return res.status(400).json({ message: "Invalid rankId" });
    }

    const rank_name =
      typeof req.body?.rank_name === "string" ? req.body.rank_name.trim() : "";

    if (!rank_name || rank_name.length > 255) {
      return res.status(400).json({ message: "Invalid input fields" });
    }

    const duplicate = await prisma.rank.findFirst({
      where: {
        rank_name: { equals: rank_name, mode: "insensitive" },
        id: { not: rankIdNum },
      },
      select: { id: true },
    });

    if (duplicate) {
      return res.status(409).json({ message: "rank already exists" });
    }

    const updated = await prisma.rank.update({
      where: { id: rankIdNum },
      data: { rank_name },
    });

    return res.json({ message: "Updated Success!!", data: updated });
  } catch (err) {
    if (err.code === "P2025") {
      return res.status(404).json({ message: "rank not found" });
    }
    console.error("Error updating rank:", err);
    return res.status(500).json({ message: "Server Error" });
  }
};
