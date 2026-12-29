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
    const roleIdNum = Number(req.body?.roleId);
    if (!req.body?.roleId || !Number.isInteger(roleIdNum) || roleIdNum <= 0) {
      return res.status(400).json({ message: "Invalid input fields" });
    }

    const parsedTitle = parseOptionalString(req.body?.title, 255, "title");
    if (parsedTitle.error) {
      return res.status(400).json({ message: parsedTitle.error });
    }

    const parsedPath = parseOptionalString(req.body?.path, 255, "path");
    if (parsedPath.error) {
      return res.status(400).json({ message: parsedPath.error });
    }

    const data = {
      roleId: roleIdNum,
      title: parsedTitle.value,
      path: parsedPath.value,
    };

    let newRoleMenu;
    try {
      newRoleMenu = await prisma.roleMenu.create({ data });
    } catch (createErr) {
      if (isIdSequenceCollision(createErr)) {
        await prisma.$queryRaw`
          SELECT setval(
            pg_get_serial_sequence('"RoleMenu"', 'id'),
            COALESCE((SELECT MAX(id) FROM "RoleMenu"), 1),
            true
          )::text
        `;
        newRoleMenu = await prisma.roleMenu.create({ data });
      } else {
        throw createErr;
      }
    }

    return res.status(201).json({
      message: "Rolemenu created successfully!",
      data: newRoleMenu,
    });
  } catch (err) {
    if (err.code === "P2003") {
      return res.status(400).json({ message: "Invalid roleId" });
    }
    console.error("Error creating rolemenu:", err);
    return res.status(500).json({ message: "Server Error" });
  }
};
