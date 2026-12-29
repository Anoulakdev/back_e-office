const prisma = require("../../prisma/prisma");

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

    const permission = await prisma.permission.findUnique({
      where: { id: permissionIdNum },
    });

    if (!permission) {
      return res.status(404).json({ message: "permission not found" });
    }

    return res.json(permission);
  } catch (err) {
    console.error("Error fetching permission:", err);
    return res.status(500).json({ message: "Server Error" });
  }
};
