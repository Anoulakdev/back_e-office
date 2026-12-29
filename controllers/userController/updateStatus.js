const prisma = require("../../prisma/prisma");

const toPositiveInt = (val) => {
  const num = Number(val);
  return Number.isInteger(num) && num > 0 ? num : null;
};

module.exports = async (req, res) => {
  try {
    // ตรวจสอบสิทธิ์ผู้แก้ไขสถานะ: อนุญาตเฉพาะ roleId = 1 และ 5
    const actorRoleId = Number(req.user?.roleId);
    const actorId = toPositiveInt(req.user?.id);
    if (![1, 5].includes(actorRoleId)) {
      return res.status(403).json({
        message: "ທ່ານບໍ່ມີສິດແກ້ໄຂສະຖານະຜູ້ໃຊ້",
      });
    }

    const userIdNum = toPositiveInt(req.params.userId);
    if (!userIdNum) {
      return res.status(400).json({ message: "Invalid userId" });
    }

    const rawStatus = req.body?.status;
    const status = typeof rawStatus === "string" ? rawStatus.trim() : "";

    if (!status || status.length > 50) {
      return res.status(400).json({ message: "Invalid status" });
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
          message:
            "ທ່ານສາມາດແກ້ໄຂສະຖານະໄດ້ສະເພາະພະນັກງານໃນຝ່າຍຂອງທ່ານເທົ່ານັ້ນ",
        });
      }
    }

    // อัปเดตพร้อม select ตัด password ออก (ถ้าไม่พบ record จะเข้า P2025 -> 404)
    const updatedUser = await prisma.user.update({
      where: { id: userIdNum },
      data: { status },
      select: {
        id: true,
        username: true,
        status: true,
        employee_code: true,
        employeeId: true,
        rankId: true,
        roleId: true,
        createdById: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    return res.json({ message: "Update successful!", data: updatedUser });
  } catch (err) {
    if (err.code === "P2025") {
      return res.status(404).json({ message: "User not found" });
    }
    console.error("Error updating user status:", err);
    return res.status(500).json({ message: "Server Error" });
  }
};
