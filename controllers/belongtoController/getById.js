const prisma = require("../../prisma/prisma");

module.exports = async (req, res) => {
  try {
    const belongIdNum = Number(req.params.belongId);
    if (
      !req.params.belongId ||
      !Number.isInteger(belongIdNum) ||
      belongIdNum <= 0
    ) {
      return res.status(400).json({ message: "Invalid belongId" });
    }

    const belongto = await prisma.belongTo.findUnique({
      where: { id: belongIdNum },
    });

    if (!belongto) {
      return res.status(404).json({ message: "belongto not found" });
    }

    return res.json(belongto);
  } catch (err) {
    console.error("Error fetching belongto:", err);
    return res.status(500).json({ message: "Server Error" });
  }
};
