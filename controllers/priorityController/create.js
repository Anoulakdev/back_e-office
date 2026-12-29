const prisma = require("../../prisma/prisma");

const isIdSequenceCollision = (err) => {
  if (err?.code !== "P2002") return false;
  const target = err.meta?.target;
  if (Array.isArray(target)) return target.includes("id");
  return typeof target === "string" && target.includes("id");
};

module.exports = async (req, res) => {
  try {
    const priority_name =
      typeof req.body?.priority_name === "string"
        ? req.body.priority_name.trim()
        : "";
    const rawCode = req.body?.priority_code;
    const priority_code =
      typeof rawCode === "string" && rawCode.trim() ? rawCode.trim() : null;

    if (
      !priority_name ||
      priority_name.length > 255 ||
      (priority_code && priority_code.length > 50)
    ) {
      return res.status(400).json({ message: "Invalid input fields" });
    }

    const existing = await prisma.priority.findFirst({
      where: {
        priority_name: { equals: priority_name, mode: "insensitive" },
      },
      select: { id: true },
    });

    if (existing) {
      return res.status(409).json({ message: "priority already exists" });
    }

    const data = {
      priority_name,
      priority_code,
    };

    let newPriority;
    try {
      newPriority = await prisma.priority.create({ data });
    } catch (createErr) {
      if (isIdSequenceCollision(createErr)) {
        await prisma.$queryRaw`
          SELECT setval(
            pg_get_serial_sequence('"Priority"', 'id'),
            COALESCE((SELECT MAX(id) FROM "Priority"), 1),
            true
          )::text
        `;
        newPriority = await prisma.priority.create({ data });
      } else {
        throw createErr;
      }
    }

    return res.status(201).json({
      message: "priority created successfully!",
      data: newPriority,
    });
  } catch (err) {
    console.error("Error creating priority:", err);
    return res.status(500).json({ message: "Server Error" });
  }
};
