const prisma = require("../../prisma/prisma");
const bcrypt = require("bcrypt");

module.exports = async (req, res) => {
  try {
    if (!req.user?.id) {
      return res.status(401).json({ message: "User not authenticated" });
    }

    const { oldpassword, password1, password2 } = req.body || {};

    if (
      typeof oldpassword !== "string" ||
      typeof password1 !== "string" ||
      typeof password2 !== "string" ||
      !oldpassword ||
      !password1 ||
      !password2
    ) {
      return res.status(400).json({ message: "Missing required fields" });
    }

    if (password1 !== password2) {
      return res.status(400).json({ message: "ລະ​ຫັດ​ໃໝ່​ບໍ່​ຕົງ​ກັນ" });
    }

    if (password1.length < 6) {
      return res
        .status(400)
        .json({ message: "ລະ​ຫັດ​ໃໝ່​ຕ້ອງ​ມີ​ຢ່າງ​ໜ້ອຍ 6 ຕົວ​ອັກ​ສອນ" });
    }

    const user = await prisma.user.findUnique({
      where: { id: req.user.id },
      select: { id: true, password: true },
    });

    if (!user) {
      return res.status(404).json({ message: "ບໍ່ພົບຜູ້ໃຊ້" });
    }

    const isPasswordValid = await bcrypt.compare(oldpassword, user.password);
    if (!isPasswordValid) {
      return res
        .status(400)
        .json({ message: "ລະ​ຫັດ​ເກ​ົ່າ​ບໍ່​ຕົງ​ກັບ​ຖານ​ຂໍ້​ມູນ" });
    }

    const salt = await bcrypt.genSalt(10);
    const hashPassword = await bcrypt.hash(password1, salt);

    await prisma.user.update({
      where: { id: req.user.id },
      data: { password: hashPassword },
    });

    return res.status(200).json({ message: "ອັບ​ເດດ​ລະ​ຫັດ​ສຳ​ເລ​ັດ" });
  } catch (err) {
    console.error("Server error:", err);
    return res.status(500).json({ message: "Server Error" });
  }
};
