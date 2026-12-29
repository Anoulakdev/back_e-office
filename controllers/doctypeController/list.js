const prisma = require("../../prisma/prisma");

module.exports = async (req, res) => {
  try {
    const rawSoptype = req.query?.soptype;
    const soptype =
      typeof rawSoptype === "string" && rawSoptype.trim()
        ? rawSoptype.trim()
        : null;

    const doctype = await prisma.docType.findMany({
      ...(soptype && { where: { soptype } }),
      orderBy: { id: "asc" },
    });

    return res.json(doctype);
  } catch (err) {
    console.error("Error listing doctypes:", err);
    return res.status(500).json({ message: "Server Error" });
  }
};
