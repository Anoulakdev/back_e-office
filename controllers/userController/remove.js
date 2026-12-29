const prisma = require("../../prisma/prisma");

const toPositiveInt = (val) => {
  const num = Number(val);
  return Number.isInteger(num) && num > 0 ? num : null;
};

module.exports = async (req, res) => {
  try {
    // ตรวจสอบสิทธิ์ผู้ลบ: อนุญาตเฉพาะ roleId = 1 และ 5
    const actorRoleId = Number(req.user?.roleId);
    const actorId = toPositiveInt(req.user?.id);
    if (![1, 5].includes(actorRoleId)) {
      return res.status(403).json({
        message: "ທ່ານບໍ່ມີສິດລຶບຜູ້ໃຊ້",
      });
    }

    const userIdNum = toPositiveInt(req.params.userId);
    if (!userIdNum) {
      return res.status(400).json({ message: "Invalid userId" });
    }

    if (actorId && actorId === userIdNum) {
      return res
        .status(400)
        .json({ message: "ບໍ່ສາມາດລຶບບັນຊີຂອງຕົນເອງໄດ້" });
    }

    // กรณี roleId = 5 ต้องตรวจสอบว่าผู้ใช้ปลายทางอยู่ฝ่ายเดียวกัน
    if (actorRoleId === 5) {
      const [targetUser, actorRecord] = await Promise.all([
        prisma.user.findUnique({
          where: { id: userIdNum },
          select: { id: true, employee: { select: { departmentId: true } } },
        }),
        actorId
          ? prisma.user.findUnique({
              where: { id: actorId },
              select: { employee: { select: { departmentId: true } } },
            })
          : Promise.resolve(null),
      ]);

      if (!targetUser) {
        return res.status(404).json({ message: "User not found" });
      }

      const actorDeptId =
        toPositiveInt(actorRecord?.employee?.departmentId) ??
        toPositiveInt(req.user?.employee?.departmentId);
      const targetDeptId = toPositiveInt(targetUser.employee?.departmentId);

      if (!actorDeptId || targetDeptId !== actorDeptId) {
        return res.status(403).json({
          message: "ທ່ານສາມາດລຶບຜູ້ໃຊ້ໄດ້ສະເພາະພະນັກງານໃນຝ່າຍຂອງທ່ານເທົ່ານັ້ນ",
        });
      }
    }

    await prisma.user.delete({
      where: { id: userIdNum },
    });

    return res.status(200).json({ message: "User deleted successfully!" });
  } catch (err) {
    if (err.code === "P2025") {
      return res.status(404).json({ message: "User not found" });
    }
    if (err.code === "P2003") {
      return res.status(400).json({
        message:
          "ບໍ່ສາມາດລຶບຜູ້ໃຊ້ນີ້ໄດ້ ເນື່ອງຈາກມີຂໍ້ມູນເອກະສານທີ່ກ່ຽວຂ້ອງຢູ່ໃນລະບົບ (ແນະນຳໃຫ້ປິດການໃຊ້ງານແທນ)",
      });
    }
    console.error("Error deleting user:", err);
    return res.status(500).json({ message: "Server Error" });
  }
};
