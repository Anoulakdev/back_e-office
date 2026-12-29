const prisma = require("../../prisma/prisma");

module.exports = async (req, res) => {
  try {
    const priorityIdNum = Number(req.params.priorityId);
    if (
      !req.params.priorityId ||
      !Number.isInteger(priorityIdNum) ||
      priorityIdNum <= 0
    ) {
      return res.status(400).json({ message: "Invalid priorityId" });
    }

    await prisma.priority.delete({
      where: { id: priorityIdNum },
    });

    return res.status(200).json({ message: "priority deleted successfully!" });
  } catch (err) {
    if (err.code === "P2025") {
      return res.status(404).json({ message: "priority not found" });
    }
    if (err.code === "P2003") {
      return res.status(400).json({
        message: "ບໍ່ສາມາດລຶບລະດັບຄວາມເລັ່ງດ່ວນນີ້ໄດ້ ເນື່ອງຈາກມີເອກະສານທີ່ກຳລັງໃຊ້ງານຢູ່",
      });
    }
    console.error("Error deleting priority:", err);
    return res.status(500).json({ message: "Server Error" });
  }
};
