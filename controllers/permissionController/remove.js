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

    await prisma.permission.delete({
      where: { id: permissionIdNum },
    });

    return res
      .status(200)
      .json({ message: "permission deleted successfully!" });
  } catch (err) {
    if (err.code === "P2025") {
      return res.status(404).json({ message: "permission not found" });
    }
    console.error("Error deleting permission:", err);
    return res.status(500).json({ message: "Server Error" });
  }
};
