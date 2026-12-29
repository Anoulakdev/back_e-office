const prisma = require("../../prisma/prisma");

const parseBoolean = (val, defaultVal) => {
  if (val === undefined) return { value: defaultVal };
  if (typeof val === "boolean") return { value: val };
  if (val === 1 || val === "1" || val === "true") return { value: true };
  if (val === 0 || val === "0" || val === "false") return { value: false };
  return { error: true };
};

const isIdSequenceCollision = (err) => {
  if (err?.code !== "P2002") return false;
  const target = err.meta?.target;
  if (Array.isArray(target)) return target.includes("id");
  return typeof target === "string" && target.includes("id");
};

module.exports = async (req, res) => {
  try {
    const rolemenuIdNum = Number(req.body?.rolemenuId);

    if (
      !req.body?.rolemenuId ||
      !Number.isInteger(rolemenuIdNum) ||
      rolemenuIdNum <= 0
    ) {
      return res.status(400).json({ message: "Invalid input fields" });
    }

    const flags = {};
    for (const key of ["C", "R", "U", "D"]) {
      const parsed = parseBoolean(req.body?.[key], false);
      if (parsed.error) {
        return res.status(400).json({ message: `Invalid ${key} flag` });
      }
      flags[key] = parsed.value;
    }

    const checkRolemenu = await prisma.permission.findFirst({
      where: { rolemenuId: rolemenuIdNum },
      select: { id: true },
    });

    if (checkRolemenu) {
      return res.status(409).json({ message: "rolemenu already exists" });
    }

    const data = {
      rolemenuId: rolemenuIdNum,
      ...flags,
    };

    let newPermission;
    try {
      newPermission = await prisma.permission.create({ data });
    } catch (createErr) {
      if (isIdSequenceCollision(createErr)) {
        await prisma.$queryRaw`
          SELECT setval(
            pg_get_serial_sequence('"Permission"', 'id'),
            COALESCE((SELECT MAX(id) FROM "Permission"), 1),
            true
          )::text
        `;
        newPermission = await prisma.permission.create({ data });
      } else {
        throw createErr;
      }
    }

    return res.status(201).json({
      message: "Permission created successfully!",
      data: newPermission,
    });
  } catch (err) {
    if (err.code === "P2003") {
      return res.status(400).json({ message: "Invalid rolemenuId" });
    }
    console.error("Error creating permission:", err);
    return res.status(500).json({ message: "Server Error" });
  }
};
