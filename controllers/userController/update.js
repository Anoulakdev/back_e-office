const prisma = require("../../prisma/prisma");

const toIntOrNull = (val) => {
  if (
    val === undefined ||
    val === null ||
    val === "" ||
    val === "null" ||
    val === "undefined"
  ) {
    return null;
  }
  const num = Number(val);
  return Number.isInteger(num) && num > 0 ? num : null;
};

const USER_UPDATE_SELECT = {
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
  employee: true,
};

module.exports = async (req, res) => {
  try {
    // ตรวจสอบสิทธิ์ผู้แก้ไข: อนุญาตเฉพาะ roleId = 1 และ 5
    const actorRoleId = Number(req.user?.roleId);
    const actorId = toIntOrNull(req.user?.id);
    if (![1, 5].includes(actorRoleId)) {
      return res.status(403).json({
        message: "ທ່ານບໍ່ມີສິດແກ້ໄຂຂໍ້ມູນຜູ້ໃຊ້",
      });
    }

    const userIdNum = toIntOrNull(req.params.userId);
    if (!userIdNum) {
      return res.status(400).json({ message: "Invalid userId" });
    }

    const rawEmployeeCode = req.body?.employee_code;
    const { rankId, roleId } = req.body || {};

    const empCode =
      typeof rawEmployeeCode === "string" && rawEmployeeCode.trim()
        ? rawEmployeeCode.trim()
        : null;

    // Step 1: ดึงข้อมูลผู้ใช้ปลายทาง, พนักงาน (ถ้าส่งมา) และฝ่ายของผู้แก้ไข (กรณี roleId = 5) พร้อมกัน
    const [user, checkEmp, actorRecord] = await Promise.all([
      prisma.user.findUnique({
        where: { id: userIdNum },
        select: {
          id: true,
          employeeId: true,
          employee: { select: { departmentId: true } },
        },
      }),
      empCode
        ? prisma.employee.findUnique({
            where: { emp_code: empCode },
            select: { id: true, departmentId: true },
          })
        : Promise.resolve(null),
      actorRoleId === 5 && actorId
        ? prisma.user.findUnique({
            where: { id: actorId },
            select: { employee: { select: { departmentId: true } } },
          })
        : Promise.resolve(null),
    ]);

    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }

    if (empCode && !checkEmp) {
      return res.status(404).json({
        message: `ບໍ່ພົບຂໍ້ມູນພະນັກງານລະຫັດ: ${empCode}`,
      });
    }

    // กรณี roleId = 5 ต้องแก้ไขได้เฉพาะผู้ใช้และพนักงานที่อยู่ใน departmentId เดียวกันเท่านั้น
    if (actorRoleId === 5) {
      const actorDeptId =
        toIntOrNull(actorRecord?.employee?.departmentId) ??
        toIntOrNull(req.user?.employee?.departmentId);

      const targetUserDeptId = toIntOrNull(user.employee?.departmentId);
      const newEmpDeptId = checkEmp
        ? toIntOrNull(checkEmp.departmentId)
        : targetUserDeptId;

      if (
        !actorDeptId ||
        targetUserDeptId !== actorDeptId ||
        newEmpDeptId !== actorDeptId
      ) {
        return res.status(403).json({
          message:
            "ທ່ານສາມາດແກ້ໄຂຜູ້ໃຊ້ໄດ້ສະເພາະພະນັກງານໃນຝ່າຍຂອງທ່ານເທົ່ານັ້ນ",
        });
      }
    }

    // Step 2: อัปเดตข้อมูลโดยไม่คืนฟิลด์ password กลับไปใน response
    const updateData = {
      rankId: toIntOrNull(rankId),
      roleId: toIntOrNull(roleId),
    };

    if (empCode) {
      updateData.employee_code = empCode;
      updateData.employeeId = checkEmp.id;
    }

    const updated = await prisma.user.update({
      where: { id: userIdNum },
      data: updateData,
      select: USER_UPDATE_SELECT,
    });

    return res.json({ message: "Update successful!", data: updated });
  } catch (err) {
    if (err.code === "P2003") {
      return res
        .status(400)
        .json({ message: "Invalid roleId, rankId, or employee reference" });
    }
    console.error("Error updating user:", err);
    return res.status(500).json({ message: "Server Error" });
  }
};
