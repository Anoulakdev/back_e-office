const prisma = require("../../prisma/prisma");
const bcrypt = require("bcrypt");

module.exports = async (req, res) => {
  try {
    const userIdNum = Number(req.params.userId);
    if (!req.params.userId || !Number.isInteger(userIdNum) || userIdNum <= 0) {
      return res.status(400).json({ message: "Invalid userId" });
    }

    const user = await prisma.user.findUnique({
      where: { id: userIdNum },
      select: { id: true },
    });
    if (!user) {
      return res.status(404).json({ message: "ບໍ່ພົບຜູ້ໃຊ້" });
    }

    const salt = await bcrypt.genSalt(10);
    const hashPassword = await bcrypt.hash(
      process.env.DEFAULT_PASSWORD || "123456",
      salt,
    );

    await prisma.user.update({
      where: { id: userIdNum },
      data: { password: hashPassword },
    });

    return res.status(200).json({
      message: "ຣີ​ເສັດ​ລະ​ຫັດ​ສຳ​ເລ​ັດ",
    });
  } catch (err) {
    console.error("Server error:", err);
    return res.status(500).json({ message: "Server Error" });
  }
};
