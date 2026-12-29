const prisma = require("../../prisma/prisma");

module.exports = async (req, res) => {
  try {
    const includeChildren = req.query?.includeChildren !== "false";

    const positionGroups = await prisma.positionGroup.findMany({
      orderBy: { id: "asc" },
      ...(includeChildren && {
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
      }),
    });

    return res.json(positionGroups);
  } catch (err) {
    console.error("Error listing position groups:", err);
    return res.status(500).json({ message: "Server Error" });
  }
};
