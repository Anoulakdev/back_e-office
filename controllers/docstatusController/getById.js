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

    const docstatus = await prisma.docStatus.findUnique({
      where: { id: docstatusIdNum },
    });

    if (!docstatus) {
      return res.status(404).json({ message: "docstatus not found" });
    }

    return res.json(docstatus);
  } catch (err) {
    console.error("Error fetching docstatus:", err);
    return res.status(500).json({ message: "Server Error" });
  }
};
