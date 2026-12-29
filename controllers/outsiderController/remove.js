const prisma = require("../../prisma/prisma");

module.exports = async (req, res) => {
  try {
    const outsiderIdNum = Number(req.params.outsiderId);
    if (
      !req.params.outsiderId ||
      !Number.isInteger(outsiderIdNum) ||
      outsiderIdNum <= 0
    ) {
      return res.status(400).json({ message: "Invalid outsiderId" });
    }

    await prisma.outsider.delete({
      where: { id: outsiderIdNum },
    });

    return res.status(200).json({ message: "outsider deleted successfully!" });
  } catch (err) {
    if (err.code === "P2025") {
      return res.status(404).json({ message: "outsider not found" });
    }
    if (err.code === "P2003") {
      return res.status(400).json({
        message: "ບໍ່ສາມາດລຶບພາກສ່ວນພາຍນອກນີ້ໄດ້ ເນື່ອງຈາກມີເອກະສານທີ່ກຳລັງໃຊ້ງານຢູ່",
      });
    }
    console.error("Error deleting outsider:", err);
    return res.status(500).json({ message: "Server Error" });
  }
};
