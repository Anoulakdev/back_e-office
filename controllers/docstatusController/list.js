const prisma = require("../../prisma/prisma");

module.exports = async (req, res) => {
  try {
    const docstatus = await prisma.docStatus.findMany({
      orderBy: { id: "asc" },
    });

    return res.json(docstatus);
  } catch (err) {
    console.error("Error listing docstatus:", err);
    return res.status(500).json({ message: "Server Error" });
  }
};
