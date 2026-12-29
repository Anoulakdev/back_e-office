const prisma = require("../../prisma/prisma");

module.exports = async (req, res) => {
  try {
    const closureIdNum = Number(req.params.closureId);
    if (
      !req.params.closureId ||
      !Number.isInteger(closureIdNum) ||
      closureIdNum <= 0
    ) {
      return res.status(400).json({ message: "Invalid closureId" });
    }

    const rawName = req.body?.name;
    const name = typeof rawName === "string" ? rawName.trim() : "";
    if (!name || name.length > 255) {
      return res.status(400).json({ message: "name is required" });
    }

    const duplicate = await prisma.closureStatus.findFirst({
      where: {
        name: { equals: name, mode: "insensitive" },
        id: { not: closureIdNum },
      },
      select: { id: true },
    });

    if (duplicate) {
      return res.status(409).json({ message: "Closure status already exists" });
    }

    const updated = await prisma.closureStatus.update({
      where: { id: closureIdNum },
      data: { name },
    });

    return res.json({ message: "Updated Success!!", data: updated });
  } catch (err) {
    if (err.code === "P2025") {
      return res.status(404).json({ message: "Closure status not found" });
    }
    console.error("Error updating closure status:", err);
    return res.status(500).json({ message: "Server Error" });
  }
};
