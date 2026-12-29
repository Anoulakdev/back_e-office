const prisma = require("../../prisma/prisma");

module.exports = async (req, res) => {
  try {
    const docstatusIdNum = Number(req.params.docstatusId);
    if (
      !req.params.docstatusId ||
      !Number.isInteger(docstatusIdNum) ||
      docstatusIdNum <= 0
    ) {
      return res.status(400).json({ message: "Invalid docstatusId" });
    }

    const rawName = req.body?.docstatus_name;
    const docstatus_name = typeof rawName === "string" ? rawName.trim() : "";
    if (!docstatus_name || docstatus_name.length > 255) {
      return res.status(400).json({ message: "Invalid input fields" });
    }

    const duplicate = await prisma.docStatus.findFirst({
      where: {
        docstatus_name: { equals: docstatus_name, mode: "insensitive" },
        id: { not: docstatusIdNum },
      },
      select: { id: true },
    });

    if (duplicate) {
      return res.status(409).json({ message: "docstatus already exists" });
    }

    const updated = await prisma.docStatus.update({
      where: { id: docstatusIdNum },
      data: { docstatus_name },
    });

    return res.json({ message: "Updated Success!!", data: updated });
  } catch (err) {
    if (err.code === "P2025") {
      return res.status(404).json({ message: "docstatus not found" });
    }
    console.error("Error updating docstatus:", err);
    return res.status(500).json({ message: "Server Error" });
  }
};
