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

    const rawName = req.body?.name;
    const name = typeof rawName === "string" ? rawName.trim() : "";
    if (!name || name.length > 255) {
      return res.status(400).json({ message: "Invalid input fields" });
    }

    const duplicate = await prisma.belongTo.findFirst({
      where: {
        name: { equals: name, mode: "insensitive" },
        id: { not: belongIdNum },
      },
      select: { id: true },
    });

    if (duplicate) {
      return res.status(409).json({ message: "BelongTo already exists" });
    }

    const updated = await prisma.belongTo.update({
      where: { id: belongIdNum },
      data: { name },
    });

    return res.json({ message: "Updated Success!!", data: updated });
  } catch (err) {
    if (err.code === "P2025") {
      return res.status(404).json({ message: "belongto not found" });
    }
    console.error("Error updating belongto:", err);
    return res.status(500).json({ message: "Server Error" });
  }
};
