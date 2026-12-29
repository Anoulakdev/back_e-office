const prisma = require("../../prisma/prisma");

module.exports = async (req, res) => {
  try {
    const doctypeIdNum = Number(req.params.doctypeId);
    if (
      !req.params.doctypeId ||
      !Number.isInteger(doctypeIdNum) ||
      doctypeIdNum <= 0
    ) {
      return res.status(400).json({ message: "Invalid doctypeId" });
    }

    await prisma.docType.delete({
      where: { id: doctypeIdNum },
    });

    return res.status(200).json({ message: "doctype deleted successfully!" });
  } catch (err) {
    if (err.code === "P2025") {
      return res.status(404).json({ message: "doctype not found" });
    }
    if (err.code === "P2003") {
      return res.status(400).json({
        message: "ບໍ່ສາມາດລຶບປະເພດເອກະສານນີ້ໄດ້ ເນື່ອງຈາກມີເອກະສານທີ່ກຳລັງໃຊ້ງານຢູ່",
      });
    }
    console.error("Error deleting doctype:", err);
    return res.status(500).json({ message: "Server Error" });
  }
};
