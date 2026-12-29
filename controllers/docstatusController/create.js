const prisma = require("../../prisma/prisma");

const isIdSequenceCollision = (err) => {
  if (err?.code !== "P2002") return false;
  const target = err.meta?.target;
  if (Array.isArray(target)) return target.includes("id");
  return typeof target === "string" && target.includes("id");
};

module.exports = async (req, res) => {
  try {
    const rawName = req.body?.docstatus_name;
    const docstatus_name = typeof rawName === "string" ? rawName.trim() : "";

    if (!docstatus_name || docstatus_name.length > 255) {
      return res.status(400).json({ message: "Invalid input fields" });
    }

    const existing = await prisma.docStatus.findFirst({
      where: { docstatus_name: { equals: docstatus_name, mode: "insensitive" } },
      select: { id: true },
    });

    if (existing) {
      return res.status(409).json({ message: "docstatus already exists" });
    }

    let newDocstatus;
    try {
      newDocstatus = await prisma.docStatus.create({
        data: { docstatus_name },
      });
    } catch (createErr) {
      if (isIdSequenceCollision(createErr)) {
        await prisma.$queryRaw`
          SELECT setval(
            pg_get_serial_sequence('"DocStatus"', 'id'),
            COALESCE((SELECT MAX(id) FROM "DocStatus"), 1),
            true
          )::text
        `;
        newDocstatus = await prisma.docStatus.create({
          data: { docstatus_name },
        });
      } else {
        throw createErr;
      }
    }

    return res.status(201).json({
      message: "docstatus created successfully!",
      data: newDocstatus,
    });
  } catch (err) {
    console.error("Server error:", err);
    return res.status(500).json({ message: "Server Error" });
  }
};
