const prisma = require("../../prisma/prisma");

const parseBoolean = (val) => {
  if (typeof val === "boolean") return { value: val };
  if (val === 1 || val === "1" || val === "true") return { value: true };
  if (val === 0 || val === "0" || val === "false") return { value: false };
  return { error: true };
};

module.exports = async (req, res) => {
  try {
    const permissionIdNum = Number(req.params.permissionId);
    if (
      !req.params.permissionId ||
      !Number.isInteger(permissionIdNum) ||
      permissionIdNum <= 0
    ) {
      return res.status(400).json({ message: "Invalid permissionId" });
    }

    const body = req.body || {};
    const updateData = {};

    if (body.rolemenuId !== undefined) {
      const rolemenuIdNum = Number(body.rolemenuId);
      if (
        body.rolemenuId === "" ||
        body.rolemenuId === null ||
        !Number.isInteger(rolemenuIdNum) ||
        rolemenuIdNum <= 0
      ) {
        return res.status(400).json({ message: "Invalid rolemenuId" });
      }

      const duplicate = await prisma.permission.findFirst({
        where: {
          rolemenuId: rolemenuIdNum,
          id: { not: permissionIdNum },
        },
        select: { id: true },
      });

      if (duplicate) {
        return res.status(409).json({ message: "rolemenu already exists" });
      }

      updateData.rolemenuId = rolemenuIdNum;
    }

    for (const key of ["C", "R", "U", "D"]) {
      if (body[key] !== undefined) {
        const parsed = parseBoolean(body[key]);
        if (parsed.error) {
          return res.status(400).json({ message: `Invalid ${key} flag` });
        }
        updateData[key] = parsed.value;
      }
    }

    if (Object.keys(updateData).length === 0) {
      return res.status(400).json({ message: "Invalid input fields" });
    }

    const updated = await prisma.permission.update({
      where: { id: permissionIdNum },
      data: updateData,
    });

    return res.json({ message: "Updated Success!!", data: updated });
  } catch (err) {
    if (err.code === "P2025") {
      return res.status(404).json({ message: "permission not found" });
    }
    if (err.code === "P2003") {
      return res.status(400).json({ message: "Invalid rolemenuId" });
    }
    console.error("Error updating permission:", err);
    return res.status(500).json({ message: "Server Error" });
  }
};
