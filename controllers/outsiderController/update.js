const prisma = require("../../prisma/prisma");

module.exports = async (req, res) => {
  try {
    const outsiderIdNum = Number(req.params.outsiderId);
    if (
      !req.params.outsiderId ||
      !Number.isInteger(outsiderIdNum) ||
      outsiderIdNum <= 0
    ) {
      return res.status(400).json({ message: "Invalid outsiderId" });
    }

    const body = req.body || {};
    const updateData = {};

    if (body.belongId !== undefined) {
      const belongIdNum = Number(body.belongId);
      if (
        body.belongId === "" ||
        body.belongId === null ||
        !Number.isInteger(belongIdNum) ||
        belongIdNum <= 0
      ) {
        return res.status(400).json({ message: "Invalid belongId" });
      }
      updateData.belongId = belongIdNum;
    }

    if (body.name !== undefined) {
      const name = typeof body.name === "string" ? body.name.trim() : "";
      if (!name || name.length > 255) {
        return res.status(400).json({ message: "Invalid name" });
      }
      updateData.name = name;
    }

    if (Object.keys(updateData).length === 0) {
      return res.status(400).json({ message: "Invalid input fields" });
    }

    // หา belongId และ name ที่มีผลจริงเพื่อเช็กซ้ำ
    let effectiveBelongId = updateData.belongId;
    let effectiveName = updateData.name;

    if (effectiveBelongId === undefined || effectiveName === undefined) {
      const existing = await prisma.outsider.findUnique({
        where: { id: outsiderIdNum },
        select: { belongId: true, name: true },
      });
      if (!existing) {
        return res.status(404).json({ message: "outsider not found" });
      }
      if (effectiveBelongId === undefined) effectiveBelongId = existing.belongId;
      if (effectiveName === undefined) effectiveName = existing.name;
    }

    if (effectiveBelongId !== null && effectiveName) {
      const duplicate = await prisma.outsider.findFirst({
        where: {
          belongId: effectiveBelongId,
          name: { equals: effectiveName, mode: "insensitive" },
          id: { not: outsiderIdNum },
        },
        select: { id: true },
      });

      if (duplicate) {
        return res.status(409).json({ message: "Outsider already exists" });
      }
    }

    const updated = await prisma.outsider.update({
      where: { id: outsiderIdNum },
      data: updateData,
    });

    return res.json({ message: "Updated Success!!", data: updated });
  } catch (err) {
    if (err.code === "P2025") {
      return res.status(404).json({ message: "outsider not found" });
    }
    if (err.code === "P2003") {
      return res.status(400).json({ message: "Invalid belongId" });
    }
    console.error("Error updating outsider:", err);
    return res.status(500).json({ message: "Server Error" });
  }
};
