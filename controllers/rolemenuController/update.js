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
    const rolemenuIdNum = Number(req.params.rolemenuId);
    if (
      !req.params.rolemenuId ||
      !Number.isInteger(rolemenuIdNum) ||
      rolemenuIdNum <= 0
    ) {
      return res.status(400).json({ message: "Invalid rolemenuId" });
    }

    const body = req.body || {};
    const updateData = {};

    if (body.roleId !== undefined) {
      const roleIdNum = Number(body.roleId);
      if (
        body.roleId === "" ||
        body.roleId === null ||
        !Number.isInteger(roleIdNum) ||
        roleIdNum <= 0
      ) {
        return res.status(400).json({ message: "Invalid roleId" });
      }
      updateData.roleId = roleIdNum;
    }

    if (body.title !== undefined) {
      const parsed = parseOptionalString(body.title, 255, "title");
      if (parsed.error) {
        return res.status(400).json({ message: parsed.error });
      }
      updateData.title = parsed.value;
    }

    if (body.path !== undefined) {
      const parsed = parseOptionalString(body.path, 255, "path");
      if (parsed.error) {
        return res.status(400).json({ message: parsed.error });
      }
      updateData.path = parsed.value;
    }

    if (Object.keys(updateData).length === 0) {
      return res.status(400).json({ message: "Invalid input fields" });
    }

    const updated = await prisma.roleMenu.update({
      where: { id: rolemenuIdNum },
      data: updateData,
    });

    return res.json({ message: "Updated Success!!", data: updated });
  } catch (err) {
    if (err.code === "P2025") {
      return res.status(404).json({ message: "rolemenu not found" });
    }
    if (err.code === "P2003") {
      return res.status(400).json({ message: "Invalid roleId" });
    }
    console.error("Error updating rolemenu:", err);
    return res.status(500).json({ message: "Server Error" });
  }
};
