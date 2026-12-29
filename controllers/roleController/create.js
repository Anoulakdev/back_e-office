const prisma = require("../../prisma/prisma");

const parseOptionalString = (val, maxLen, fieldName) => {
  if (val === undefined || val === null || val === "") {
    return { value: null };
  }
  if (typeof val !== "string") {
    return { error: `Invalid ${fieldName}` };
  }
  const trimmed = val.trim();
  if (!trimmed) return { value: null };
  if (maxLen && trimmed.length > maxLen) {
    return { error: `${fieldName} exceeds max length` };
  }
  return { value: trimmed };
};

const isIdSequenceCollision = (err) => {
  if (err?.code !== "P2002") return false;
  const target = err.meta?.target;
  if (Array.isArray(target)) return target.includes("id");
  return typeof target === "string" && target.includes("id");
};

module.exports = async (req, res) => {
  try {
    const role_name =
      typeof req.body?.role_name === "string" ? req.body.role_name.trim() : "";

    if (!role_name || role_name.length > 255) {
      return res.status(400).json({ message: "Invalid input fields" });
    }

    const parsedCode = parseOptionalString(
      req.body?.role_code,
      50,
      "role_code",
    );
    if (parsedCode.error) {
      return res.status(400).json({ message: parsedCode.error });
    }

    const parsedDesc = parseOptionalString(
      req.body?.role_description,
      null,
      "role_description",
    );
    if (parsedDesc.error) {
      return res.status(400).json({ message: parsedDesc.error });
    }

    const parsedAuthrole = parseOptionalString(
      req.body?.authrole,
      255,
      "authrole",
    );
    if (parsedAuthrole.error) {
      return res.status(400).json({ message: parsedAuthrole.error });
    }

    const existing = await prisma.role.findFirst({
      where: {
        role_name: { equals: role_name, mode: "insensitive" },
      },
      select: { id: true },
    });

    if (existing) {
      return res.status(409).json({ message: "role already exists" });
    }

    const data = {
      role_name,
      role_code: parsedCode.value,
      role_description: parsedDesc.value,
      authrole: parsedAuthrole.value,
    };

    let newRole;
    try {
      newRole = await prisma.role.create({ data });
    } catch (createErr) {
      if (isIdSequenceCollision(createErr)) {
        await prisma.$queryRaw`
          SELECT setval(
            pg_get_serial_sequence('"Role"', 'id'),
            COALESCE((SELECT MAX(id) FROM "Role"), 1),
            true
          )::text
        `;
        newRole = await prisma.role.create({ data });
      } else {
        throw createErr;
      }
    }

    return res.status(201).json({
      message: "Role created successfully!",
      data: newRole,
    });
  } catch (err) {
    console.error("Error creating role:", err);
    return res.status(500).json({ message: "Server Error" });
  }
};
