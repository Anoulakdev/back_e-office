const prisma = require("../../prisma/prisma");

module.exports = async (req, res) => {
  try {
    const rankIdNum = Number(req.params.rankId);
    if (!req.params.rankId || !Number.isInteger(rankIdNum) || rankIdNum <= 0) {
      return res.status(400).json({ message: "Invalid rankId" });
    }

    await prisma.rank.delete({
      where: { id: rankIdNum },
    });

    return res.status(200).json({ message: "rank deleted successfully!" });
  } catch (err) {
    if (err.code === "P2025") {
      return res.status(404).json({ message: "rank not found" });
    }
    if (err.code === "P2003") {
      return res.status(400).json({
        message: "ບໍ່ສາມາດລຶບຂັ້ນຕຳແໜ່ງນີ້ໄດ້ ເນື່ອງຈາກມີຂໍ້ມູນທີ່ກຳລັງໃຊ້ງານຢູ່",
      });
    }
    console.error("Error deleting rank:", err);
    return res.status(500).json({ message: "Server Error" });
  }
};
