const prisma = require("../../prisma/prisma");

module.exports = async (req, res) => {
  try {
    const belongIdNum = Number(req.params.belongId);
    if (
      !req.params.belongId ||
      !Number.isInteger(belongIdNum) ||
      belongIdNum <= 0
    ) {
      return res.status(400).json({ message: "Invalid belongId" });
    }

    await prisma.belongTo.delete({
      where: { id: belongIdNum },
    });

    return res.status(200).json({ message: "belongto deleted successfully!" });
  } catch (err) {
    if (err.code === "P2025") {
      return res.status(404).json({ message: "belongto not found" });
    }
    if (err.code === "P2003") {
      return res.status(400).json({
        message: "ບໍ່ສາມາດລຶບຂໍ້ມູນນີ້ໄດ້ ເນື່ອງຈາກມີຂໍ້ມູນພາກສ່ວນພາຍນອກຜູກຢູ່",
      });
    }
    console.error("Error deleting belongto:", err);
    return res.status(500).json({ message: "Server Error" });
  }
};
