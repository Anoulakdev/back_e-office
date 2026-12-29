const prisma = require("../../prisma/prisma");

module.exports = async (req, res) => {
  try {
    const priorityIdNum = Number(req.params.priorityId);
    if (
      !req.params.priorityId ||
      !Number.isInteger(priorityIdNum) ||
      priorityIdNum <= 0
    ) {
      return res.status(400).json({ message: "Invalid priorityId" });
    }

    const body = req.body || {};
    const updateData = {};

    if (body.priority_name !== undefined) {
      const priority_name =
        typeof body.priority_name === "string"
          ? body.priority_name.trim()
          : "";
      if (!priority_name || priority_name.length > 255) {
        return res.status(400).json({ message: "Invalid priority_name" });
      }

      const duplicate = await prisma.priority.findFirst({
        where: {
          priority_name: { equals: priority_name, mode: "insensitive" },
          id: { not: priorityIdNum },
        },
        select: { id: true },
      });

      if (duplicate) {
        return res.status(409).json({ message: "priority already exists" });
      }

      updateData.priority_name = priority_name;
    }

    if (body.priority_code !== undefined) {
      if (body.priority_code === null || body.priority_code === "") {
        updateData.priority_code = null;
      } else if (typeof body.priority_code === "string") {
        const trimmedCode = body.priority_code.trim();
        if (trimmedCode.length > 50) {
          return res.status(400).json({ message: "Invalid priority_code" });
        }
        updateData.priority_code = trimmedCode || null;
      } else {
        return res.status(400).json({ message: "Invalid priority_code" });
      }
    }

    if (Object.keys(updateData).length === 0) {
      return res.status(400).json({ message: "Invalid input fields" });
    }

    const updated = await prisma.priority.update({
      where: { id: priorityIdNum },
      data: updateData,
    });

    return res.json({ message: "Updated Success!!", data: updated });
  } catch (err) {
    if (err.code === "P2025") {
      return res.status(404).json({ message: "priority not found" });
    }
    console.error("Error updating priority:", err);
    return res.status(500).json({ message: "Server Error" });
  }
};
