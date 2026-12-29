const prisma = require("../../prisma/prisma");

module.exports = async (req, res) => {
  try {
    const closureIdNum = Number(req.params.closureId);
    if (
      !req.params.closureId ||
      !Number.isInteger(closureIdNum) ||
      closureIdNum <= 0
    ) {
      return res.status(400).json({ message: "Invalid closureId" });
    }

    // ป้องกันการลบสถานะเริ่มต้นของระบบ (id = 1 ถูกใช้งานตอนสร้างเอกสารทุกประเภท)
    if (closureIdNum === 1) {
      return res.status(400).json({
        message: "ບໍ່ສາມາດລຶບສະຖານະເລີ່ມຕົ້ນຂອງລະບົບໄດ້",
      });
    }

    await prisma.closureStatus.delete({
      where: { id: closureIdNum },
    });

    return res
      .status(200)
      .json({ message: "Closure status deleted successfully!" });
  } catch (err) {
    if (err.code === "P2025") {
      return res.status(404).json({ message: "Closure status not found" });
    }
    if (err.code === "P2003") {
      return res.status(400).json({
        message: "ບໍ່ສາມາດລຶບສະຖານະນີ້ໄດ້ ເນື່ອງຈາກມີເອກະສານທີ່ກຳລັງໃຊ້ງານຢູ່",
      });
    }
    console.error("Error deleting closure status:", err);
    return res.status(500).json({ message: "Server Error" });
  }
};
