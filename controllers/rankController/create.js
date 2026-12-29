const prisma = require("../../prisma/prisma");

const isIdSequenceCollision = (err) => {
  if (err?.code !== "P2002") return false;
  const target = err.meta?.target;
  if (Array.isArray(target)) return target.includes("id");
  return typeof target === "string" && target.includes("id");
};

module.exports = async (req, res) => {
  try {
    const rank_name =
      typeof req.body?.rank_name === "string" ? req.body.rank_name.trim() : "";

    if (!rank_name || rank_name.length > 255) {
      return res.status(400).json({ message: "Invalid input fields" });
    }

    const existing = await prisma.rank.findFirst({
      where: {
        rank_name: { equals: rank_name, mode: "insensitive" },
      },
      select: { id: true },
    });

    if (existing) {
      return res.status(409).json({ message: "rank already exists" });
    }

    const data = { rank_name };

    let newRank;
    try {
      newRank = await prisma.rank.create({ data });
    } catch (createErr) {
      if (isIdSequenceCollision(createErr)) {
        await prisma.$queryRaw`
          SELECT setval(
            pg_get_serial_sequence('"Rank"', 'id'),
            COALESCE((SELECT MAX(id) FROM "Rank"), 1),
            true
          )::text
        `;
        newRank = await prisma.rank.create({ data });
      } else {
        throw createErr;
      }
    }

    return res.status(201).json({
      message: "rank created successfully!",
      data: newRank,
    });
  } catch (err) {
    console.error("Error creating rank:", err);
    return res.status(500).json({ message: "Server Error" });
  }
};
