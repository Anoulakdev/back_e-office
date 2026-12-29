const prisma = require("../../prisma/prisma");

const parseOptionalString = (val, maxLen, fieldName) => {
  if (val === null || val === "") {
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

module.exports = async (req, res) => {
  try {
    const roleIdNum = Number(req.params.roleId);
    if (!req.params.roleId || !Number.isInteger(roleIdNum) || roleIdNum <= 0) {
      return res.status(400).json({ message: "Invalid roleId" });
    }

    const body = req.body || {};
    const updateData = {};

    if (body.role_name !== undefined) {
      const role_name =
        typeof body.role_name === "string" ? body.role_name.trim() : "";
      if (!role_name || role_name.length > 255) {
        return res.status(400).json({ message: "Invalid role_name" });
      }

      const duplicate = await prisma.role.findFirst({
        where: {
          role_name: { equals: role_name, mode: "insensitive" },
          id: { not: roleIdNum },
        },
        select: { id: true },
      });

      if (duplicate) {
        return res.status(409).json({ message: "role already exists" });
      }

      updateData.role_name = role_name;
    }

    if (body.role_code !== undefined) {
      const parsed = parseOptionalString(body.role_code, 50, "role_code");
      if (parsed.error) {
        return res.status(400).json({ message: parsed.error });
      }
      updateData.role_code = parsed.value;
    }

    if (body.role_description !== undefined) {
      const parsed = parseOptionalString(
        body.role_description,
        null,
        "role_description",
      );
      if (parsed.error) {
        return res.status(400).json({ message: parsed.error });
      }
      updateData.role_description = parsed.value;
    }

    if (body.authrole !== undefined) {
      const parsed = parseOptionalString(body.authrole, 255, "authrole");
      if (parsed.error) {
        return res.status(400).json({ message: parsed.error });
      }
      updateData.authrole = parsed.value;
    }

    if (Object.keys(updateData).length === 0) {
      return res.status(400).json({ message: "Invalid input fields" });
    }

    const updated = await prisma.role.update({
      where: { id: roleIdNum },
      data: updateData,
    });

    return res.json({ message: "Updated Success!!", data: updated });
  } catch (err) {
    if (err.code === "P2025") {
      return res.status(404).json({ message: "role not found" });
    }
    console.error("Error updating role:", err);
    return res.status(500).json({ message: "Server Error" });
  }
};
