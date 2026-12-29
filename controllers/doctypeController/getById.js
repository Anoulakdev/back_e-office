const prisma = require("../../prisma/prisma");

module.exports = async (req, res) => {
  try {
    const doctypeIdNum = Number(req.params.doctypeId);
    if (
      !req.params.doctypeId ||
      !Number.isInteger(doctypeIdNum) ||
      doctypeIdNum <= 0
    ) {
      return res.status(400).json({ message: "Invalid doctypeId" });
    }

    const doctype = await prisma.docType.findUnique({
      where: { id: doctypeIdNum },
    });

    if (!doctype) {
      return res.status(404).json({ message: "doctype not found" });
    }

    return res.json(doctype);
  } catch (err) {
    console.error("Error fetching doctype:", err);
    return res.status(500).json({ message: "Server Error" });
  }
};
