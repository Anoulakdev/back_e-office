const prisma = require("../../prisma/prisma");

const isIdSequenceCollision = (err) => {
  if (err?.code !== "P2002") return false;
  const target = err.meta?.target;
  if (Array.isArray(target)) return target.includes("id");
  return typeof target === "string" && target.includes("id");
};

module.exports = async (req, res) => {
  try {
    const belongIdNum = Number(req.body?.belongId);
    const name =
      typeof req.body?.name === "string" ? req.body.name.trim() : "";

    if (
      !req.body?.belongId ||
      !Number.isInteger(belongIdNum) ||
      belongIdNum <= 0 ||
      !name ||
      name.length > 255
    ) {
      return res.status(400).json({ message: "Invalid input fields" });
    }

    const checkOutsider = await prisma.outsider.findFirst({
      where: {
        belongId: belongIdNum,
        name: { equals: name, mode: "insensitive" },
      },
      select: { id: true },
    });

    if (checkOutsider) {
      return res.status(409).json({ message: "Outsider already exists" });
    }

    const data = {
      belongId: belongIdNum,
      name,
    };

    let newOutsider;
    try {
      newOutsider = await prisma.outsider.create({ data });
    } catch (createErr) {
      if (isIdSequenceCollision(createErr)) {
        await prisma.$queryRaw`
          SELECT setval(
            pg_get_serial_sequence('"Outsider"', 'id'),
            COALESCE((SELECT MAX(id) FROM "Outsider"), 1),
            true
          )::text
        `;
        newOutsider = await prisma.outsider.create({ data });
      } else {
        throw createErr;
      }
    }

    return res.status(201).json({
      message: "outsider created successfully!",
      data: newOutsider,
    });
  } catch (err) {
    if (err.code === "P2003") {
      return res.status(400).json({ message: "Invalid belongId" });
    }
    console.error("Error creating outsider:", err);
    return res.status(500).json({ message: "Server Error" });
  }
};
