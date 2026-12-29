const prisma = require("../../prisma/prisma");

module.exports = async (req, res) => {
  try {
    const docstatusIdNum = Number(req.params.docstatusId);
    if (
      !req.params.docstatusId ||
      !Number.isInteger(docstatusIdNum) ||
      docstatusIdNum <= 0
    ) {
      return res.status(400).json({ message: "Invalid docstatusId" });
    }

    await prisma.docStatus.delete({
      where: { id: docstatusIdNum },
    });

    return res.status(200).json({ message: "docstatus deleted successfully!" });
  } catch (err) {
    if (err.code === "P2025") {
      return res.status(404).json({ message: "docstatus not found" });
    }
    if (err.code === "P2003") {
      return res.status(400).json({
        message: "ບໍ່ສາມາດລຶບສະຖານະນີ້ໄດ້ ເນື່ອງຈາກມີຂໍ້ມູນເອກະສານທີ່ກຳລັງໃຊ້ງານຢູ່",
      });
    }
    console.error("Error deleting docstatus:", err);
    return res.status(500).json({ message: "Server Error" });
  }
};
