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

const isIdSequenceCollision = (err) => {
  if (err?.code !== "P2002") return false;
  const target = err.meta?.target;
  if (Array.isArray(target)) return target.includes("id");
  return typeof target === "string" && target.includes("id");
};

module.exports = async (req, res) => {
  try {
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

    const existing = await prisma.docType.findFirst({
      where: {
        doctype_name: { equals: doctype_name, mode: "insensitive" },
        soptype,
      },
      select: { id: true },
    });

    if (existing) {
      return res.status(409).json({ message: "doctype already exists" });
    }

    const data = {
      doctype_name,
      soptype,
      actionMax: toNonNegativeIntOrNull(req.body?.actionMax),
      followMax: toNonNegativeIntOrNull(req.body?.followMax),
    };

    let newDoctype;
    try {
      newDoctype = await prisma.docType.create({ data });
    } catch (createErr) {
      if (isIdSequenceCollision(createErr)) {
        await prisma.$queryRaw`
          SELECT setval(
            pg_get_serial_sequence('"DocType"', 'id'),
            COALESCE((SELECT MAX(id) FROM "DocType"), 1),
            true
          )::text
        `;
        newDoctype = await prisma.docType.create({ data });
      } else {
        throw createErr;
      }
    }

    return res.status(201).json({
      message: "doctype created successfully!",
      data: newDoctype,
    });
  } catch (err) {
    console.error("Server error:", err);
    return res.status(500).json({ message: "Server Error" });
  }
};
