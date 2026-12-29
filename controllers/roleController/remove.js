const prisma = require("../../prisma/prisma");

module.exports = async (req, res) => {
  try {
    const roleIdNum = Number(req.params.roleId);
    if (!req.params.roleId || !Number.isInteger(roleIdNum) || roleIdNum <= 0) {
      return res.status(400).json({ message: "Invalid roleId" });
    }

    if (roleIdNum === 1) {
      return res.status(400).json({
        message: "ບໍ່ສາມາດລຶບສິດຜູ້ດູແລລະບົບຫຼັກ (Admin) ໄດ້",
      });
    }

    await prisma.role.delete({
      where: { id: roleIdNum },
    });

    return res.status(200).json({ message: "role deleted successfully!" });
  } catch (err) {
    if (err.code === "P2025") {
      return res.status(404).json({ message: "role not found" });
    }
    if (err.code === "P2003") {
      return res.status(400).json({
        message: "ບໍ່ສາມາດລຶບສິດນີ້ໄດ້ ເນື່ອງຈາກມີຂໍ້ມູນທີ່ກຳລັງໃຊ້ງານຢູ່",
      });
    }
    console.error("Error deleting role:", err);
    return res.status(500).json({ message: "Server Error" });
  }
};
