const prisma = require("../../prisma/prisma");

const isIdSequenceCollision = (err) => {
  if (err?.code !== "P2002") return false;
  const target = err.meta?.target;
  if (Array.isArray(target)) return target.includes("id");
  return typeof target === "string" && target.includes("id");
};

module.exports = async (req, res) => {
  try {
    const rawName = req.body?.name;
    const name = typeof rawName === "string" ? rawName.trim() : "";

    if (!name || name.length > 255) {
      return res.status(400).json({ message: "Invalid input fields" });
    }

    const checkBelong = await prisma.belongTo.findFirst({
      where: {
        name: { equals: name, mode: "insensitive" },
      },
      select: { id: true },
    });

    if (checkBelong) {
      return res.status(409).json({ message: "BelongTo already exists" });
    }

    // ให้ PostgreSQL autoincrement รัน id เอง พร้อม Auto-sync sequence กรณี P2002 ที่ id
    let newBelongTo;
    try {
      newBelongTo = await prisma.belongTo.create({ data: { name } });
    } catch (createErr) {
      if (isIdSequenceCollision(createErr)) {
        await prisma.$queryRaw`
          SELECT setval(
            pg_get_serial_sequence('"BelongTo"', 'id'),
            COALESCE((SELECT MAX(id) FROM "BelongTo"), 1),
            true
          )::text
        `;
        newBelongTo = await prisma.belongTo.create({ data: { name } });
      } else {
        throw createErr;
      }
    }

    return res.status(201).json({
      message: "belongTo created successfully!",
      data: newBelongTo,
    });
  } catch (err) {
    console.error("Server error:", err);
    return res
      .status(500)
      .json({ message: "Server Error", error: err.message });
  }
};
