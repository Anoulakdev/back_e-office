const prisma = require("../../prisma/prisma");

const toNonNegativeIntOrNull = (val) => {
  if (
    val === undefined ||
    val === null ||
    val === "" ||
    val === "null" ||
    val === "undefined"
  ) {
    return null;
  }
  const num = Number(val);
  return Number.isInteger(num) && num >= 0 ? num : null;
};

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

    const rawName = req.body?.doctype_name;
    const rawSoptype = req.body?.soptype;
    const doctype_name = typeof rawName === "string" ? rawName.trim() : "";
    const soptype =
      typeof rawSoptype === "string" && rawSoptype.trim()
        ? rawSoptype.trim()
        : null;

    if (!doctype_name || doctype_name.length > 255) {
      return res.status(400).json({ message: "Invalid input fields" });
    }

    const duplicate = await prisma.docType.findFirst({
      where: {
        doctype_name: { equals: doctype_name, mode: "insensitive" },
        soptype,
        id: { not: doctypeIdNum },
      },
      select: { id: true },
    });

    if (duplicate) {
      return res.status(409).json({ message: "doctype already exists" });
    }

    const updated = await prisma.docType.update({
      where: { id: doctypeIdNum },
      data: {
        doctype_name,
        soptype,
        actionMax: toNonNegativeIntOrNull(req.body?.actionMax),
        followMax: toNonNegativeIntOrNull(req.body?.followMax),
      },
    });

    return res.json({ message: "Updated Success!!", data: updated });
  } catch (err) {
    if (err.code === "P2025") {
      return res.status(404).json({ message: "doctype not found" });
    }
    console.error("Error updating doctype:", err);
    return res.status(500).json({ message: "Server Error" });
  }
};
