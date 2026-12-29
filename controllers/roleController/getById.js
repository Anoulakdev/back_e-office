const prisma = require("../../prisma/prisma");

module.exports = async (req, res) => {
  try {
    const roleIdNum = Number(req.params.roleId);
    if (!req.params.roleId || !Number.isInteger(roleIdNum) || roleIdNum <= 0) {
      return res.status(400).json({ message: "Invalid roleId" });
    }

    const role = await prisma.role.findUnique({
      where: { id: roleIdNum },
    });

    if (!role) {
      return res.status(404).json({ message: "role not found" });
    }

    return res.json(role);
  } catch (err) {
    console.error("Error fetching role:", err);
    return res.status(500).json({ message: "Server Error" });
  }
};
