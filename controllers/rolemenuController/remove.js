const prisma = require("../../prisma/prisma");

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

    await prisma.roleMenu.delete({
      where: { id: rolemenuIdNum },
    });

    return res.status(200).json({ message: "rolemenu deleted successfully!" });
  } catch (err) {
    if (err.code === "P2025") {
      return res.status(404).json({ message: "rolemenu not found" });
    }
    if (err.code === "P2003") {
      return res.status(400).json({
        message: "ບໍ່ສາມາດລຶບເມນູນີ້ໄດ້ ເນື່ອງຈາກມີຂໍ້ມູນສິດທີ່ກຳລັງໃຊ້ງານຢູ່",
      });
    }
    console.error("Error deleting rolemenu:", err);
    return res.status(500).json({ message: "Server Error" });
  }
};
