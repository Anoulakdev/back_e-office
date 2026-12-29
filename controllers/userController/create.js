const prisma = require("../../prisma/prisma");
const bcrypt = require("bcrypt");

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

const isIdSequenceCollision = (err) => {
  if (err?.code !== "P2002") return false;
  const target = err.meta?.target;
  if (Array.isArray(target)) return target.includes("id");
  return typeof target === "string" && target.includes("id");
};

const USER_CREATE_SELECT = {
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
    // ตรวจสอบสิทธิ์ผู้ป้อนข้อมูล: อนุญาตเฉพาะ roleId = 1 และ 5
    const actorRoleId = Number(req.user?.roleId);
    const actorId = toIntOrNull(req.user?.id);
    if (![1, 5].includes(actorRoleId)) {
      return res.status(403).json({
        message: "ທ່ານບໍ່ມີສິດເພີ່ມຜູ້ໃຊ້",
      });
    }

    const rawUsername = req.body?.username;
    const rawEmployeeCode = req.body?.employee_code;
    const { rankId, roleId } = req.body || {};

    // Step 1: ตรวจสอบและจัดรูปค่า input
    const username =
      typeof rawUsername === "string" ? rawUsername.trim() : "";
    if (!username) {
      return res.status(400).json({ message: "Missing required username" });
    }

    const roleIdNum = toIntOrNull(roleId);
    if (!roleIdNum) {
      return res
        .status(400)
        .json({ message: "Missing or invalid required roleId" });
    }

    const rankIdNum = toIntOrNull(rankId);
    const empCode =
      typeof rawEmployeeCode === "string" ? rawEmployeeCode.trim() : "";
    if (!empCode) {
      return res
        .status(400)
        .json({ message: "Missing required employee_code" });
    }

    // Step 2: เช็ค username ซ้ำ, ค้นหาพนักงาน, ข้อมูลฝ่ายของผู้ป้อน (กรณี roleId = 5) และ hash รหัสผ่านพร้อมกัน
    const [checkUser, checkEmp, actorRecord, hashPassword] = await Promise.all([
      prisma.user.findUnique({
        where: { username },
        select: { id: true },
      }),
      prisma.employee.findUnique({
        where: { emp_code: empCode },
        select: { id: true, departmentId: true },
      }),
      actorRoleId === 5 && actorId
        ? prisma.user.findUnique({
            where: { id: actorId },
            select: { employee: { select: { departmentId: true } } },
          })
        : Promise.resolve(null),
      bcrypt.hash(process.env.DEFAULT_PASSWORD || "123456", 10),
    ]);

    if (checkUser) {
      return res.status(409).json({ message: "Username already exists" });
    }

    if (!checkEmp) {
      return res.status(404).json({
        message: `ບໍ່ພົບຂໍ້ມູນພະນັກງານລະຫັດ: ${empCode}`,
      });
    }

    // กรณี roleId = 5 ต้องป้อนได้เฉพาะพนักงานที่อยู่ departmentId เดียวกันกับผู้ป้อนเท่านั้น
    if (actorRoleId === 5) {
      const actorDeptId =
        toIntOrNull(actorRecord?.employee?.departmentId) ??
        toIntOrNull(req.user?.employee?.departmentId);

      if (!actorDeptId || checkEmp.departmentId !== actorDeptId) {
        return res.status(403).json({
          message:
            "ທ່ານສາມາດເພີ່ມຜູ້ໃຊ້ໄດ້ສະເພາະພະນັກງານໃນຝ່າຍຂອງທ່ານເທົ່ານັ້ນ",
        });
      }
    }

    // Step 3: สร้างผู้ใช้ใหม่โดยให้ PostgreSQL autoincrement รัน id เอง และไม่คืนฟิลด์ password
    // ถ้าชน P2002 ที่ id (กรณี sequence บน DB ตามหลัง MAX(id)) ให้ซิงก์ sequence อัตโนมัติแล้วลองสร้างซ้ำ 1 ครั้ง
    const createPayload = {
      data: {
        username,
        password: hashPassword,
        employee_code: empCode,
        employeeId: checkEmp.id,
        rankId: rankIdNum,
        roleId: roleIdNum,
        createdById: toIntOrNull(req.user?.id),
      },
      select: USER_CREATE_SELECT,
    };

    let newUser;
    try {
      newUser = await prisma.user.create(createPayload);
    } catch (createErr) {
      if (isIdSequenceCollision(createErr)) {
        await prisma.$queryRaw`
          SELECT setval(
            pg_get_serial_sequence('"User"', 'id'),
            COALESCE((SELECT MAX(id) FROM "User"), 1),
            true
          )::text
        `;
        newUser = await prisma.user.create(createPayload);
      } else {
        throw createErr;
      }
    }

    return res.status(201).json({
      message: "User created successfully!",
      data: newUser,
    });
  } catch (err) {
    if (err.code === "P2002") {
      return res.status(409).json({ message: "Username already exists" });
    }
    if (err.code === "P2003") {
      return res
        .status(400)
        .json({ message: "Invalid roleId, rankId, or employee reference" });
    }
    console.error("Server error:", err);
    return res.status(500).json({ message: "Server Error" });
  }
};
