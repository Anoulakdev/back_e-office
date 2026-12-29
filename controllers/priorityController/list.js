const prisma = require("../../prisma/prisma");

module.exports = async (req, res) => {
  try {
    const priorities = await prisma.priority.findMany({
      orderBy: { id: "asc" },
    });

    return res.json(priorities);
  } catch (err) {
    console.error("Error listing priorities:", err);
    return res.status(500).json({ message: "Server Error" });
  }
};
