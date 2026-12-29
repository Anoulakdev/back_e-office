const prisma = require("../../prisma/prisma");

module.exports = async (req, res) => {
  try {
    const rolemenuIdNum = Number(req.params.rolemenuId);
    if (
      !req.params.rolemenuId ||
      !Number.isInteger(rolemenuIdNum) ||
      rolemenuIdNum <= 0
    ) {
      return res.status(400).json({ message: "Invalid rolemenuId" });
    }

    const rolemenu = await prisma.roleMenu.findUnique({
      where: { id: rolemenuIdNum },
    });

    if (!rolemenu) {
      return res.status(404).json({ message: "rolemenu not found" });
    }

    return res.json(rolemenu);
  } catch (err) {
    console.error("Error fetching rolemenu:", err);
    return res.status(500).json({ message: "Server Error" });
  }
};
