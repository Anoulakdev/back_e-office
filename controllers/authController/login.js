const prisma = require("../../prisma/prisma");
const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");
const axios = require("axios");

const USER_INCLUDE = {
  rank: true,
  role: true,
  employee: {
    include: {
      position: true,
      department: true,
      division: true,
      office: true,
      unit: true,
      subunit: true,
    },
  },
};

// Cache HRM token ใน memory เพื่อลดการยิง login HRM ซ้ำทุกครั้ง
let cachedHrmToken = null;
let cachedHrmTokenExp = 0;
const HRM_TOKEN_TTL_MS = 10 * 60 * 1000;

async function getHrmToken() {
  if (cachedHrmToken && Date.now() < cachedHrmTokenExp) {
    return cachedHrmToken;
  }
  try {
    const loginResponse = await axios.post(
      `${process.env.URL_API}/auth-svc/auth/login`,
      {
        username: process.env.USERNAME_API,
        password: process.env.PASSWORD_API,
      },
      { timeout: 5000 },
    );

    const token = loginResponse.data?.data?.accessToken || null;
    if (token) {
      cachedHrmToken = token;
      cachedHrmTokenExp = Date.now() + HRM_TOKEN_TTL_MS;
    }
    return token;
  } catch (error) {
    console.error("Error during HRM login:", error.message);
    return null;
  }
}

async function syncEmployeeFromHrm(user) {
  const token = await getHrmToken();
  if (!token) return false;

  try {
    const response = await axios.get(
      `${process.env.URL_API}/organization-svc/employee/get?search=${encodeURIComponent(user.username)}`,
      {
        headers: { Authorization: `Bearer ${token}` },
        timeout: 5000,
      },
    );

    const employees = response.data?.data?.employees;
    if (!Array.isArray(employees) || employees.length === 0) return false;

    // หาเฉพาะพนักงานที่ emp_code ตรงกับ username จริง ๆ (กัน partial search หยิบผิดคน)
    const userData = employees.find(
      (e) => String(e.emp_code || "").trim() === String(user.username).trim(),
    );
    if (!userData) return false;

    const empId = Number(userData.emp_id);
    if (!empId || Number.isNaN(empId)) return false;

    const gender = userData.gender === "Female" ? "Female" : "Male";
    const empimg = userData.image
      ? `${process.env.URL_API}/organization-svc/employee/getEmpImg/${userData.emp_code}/${userData.image}`
      : null;

    const employeeData = {
      first_name: userData.first_name_la,
      last_name: userData.last_name_la,
      emp_code: userData.emp_code,
      gender,
      posId: Number(userData.office?.pos_id) || null,
      departmentId: Number(userData.office?.department_id) || null,
      divisionId: Number(userData.office?.division_id) || null,
      officeId: Number(userData.office?.office_id) || null,
      unitId: Number(userData.office?.unit_id) || null,
      subunitId: Number(userData.office?.sub_unit_id) || null,
      tel: userData.phone || null,
      email: userData.email || null,
      empimg,
      updatedAt: new Date(),
    };

    await prisma.employee.upsert({
      where: { emp_code: userData.emp_code },
      update: employeeData,
      create: {
        id: empId,
        ...employeeData,
        createdAt: userData.created_at
          ? new Date(userData.created_at)
          : new Date(),
      },
    });

    if (user.employeeId !== empId) {
      await prisma.user.update({
        where: { id: user.id },
        data: { employeeId: empId },
      });
    }

    return true;
  } catch (err) {
    if (err.response?.status === 401) {
      cachedHrmToken = null;
      cachedHrmTokenExp = 0;
    }
    console.warn("Failed to sync employee info from HRM:", err.message);
    return false;
  }
}

module.exports = async (req, res) => {
  try {
    const rawUsername = req.body?.username;
    const password = req.body?.password;

    const username =
      typeof rawUsername === "string" ? rawUsername.trim() : "";

    if (!username) {
      return res
        .status(401)
        .json({ message: "ກະ​ລຸ​ນາ​ເພີ່ມຊື່​ເຂົ້າ​ລະ​ບົບ" });
    }
    if (typeof password !== "string" || !password) {
      return res.status(401).json({ message: "ກະ​ລຸ​ນາ​ເພີ່ມລະ​ຫັດ" });
    }

    // Step 1 ดึงข้อมูลผู้ใช้พร้อม relation ใน query เดียว
    let userWithAll = await prisma.user.findUnique({
      where: { username },
      include: USER_INCLUDE,
    });

    if (!userWithAll) {
      return res.status(401).json({ message: "ບໍ່​ມີ​ຂໍ້​ມູນຜູ້​ໃຊ້" });
    }

    if (userWithAll.status !== "A") {
      return res.status(400).json({
        message: "ລະ​ຫັດ​ຂອງ​ທ່ານ​ໄດ້​ຖືກ​ປິດ​ການ​ໃຊ້​ງານ",
      });
    }

    // Step 2 ตรวจสอบรหัสผ่าน
    const isMatch = await bcrypt.compare(password, userWithAll.password);
    if (!isMatch) {
      return res.status(401).json({ message: "​ລະ​ຫັດ​ບໍ່​ຖືກ​ຕ້ອງ" });
    }

    // Step 3 ซิงก์ข้อมูลพนักงานจาก HRM:
    // - ถ้ายังไม่มี employeeId ให้รอซิงก์ก่อนเพื่อผูกข้อมูลให้ครบ
    // - ถ้ามีอยู่แล้ว ให้ซิงก์เบื้องหลัง (ไม่หน่วงเวลา Login)
    if (!userWithAll.employeeId) {
      const synced = await syncEmployeeFromHrm(userWithAll);
      if (synced) {
        userWithAll = await prisma.user.findUnique({
          where: { id: userWithAll.id },
          include: USER_INCLUDE,
        });
      }
    } else {
      syncEmployeeFromHrm(userWithAll).catch(() => {});
    }

    // Step 4 แยกข้อมูลเต็มสำหรับ response กับข้อมูลเฉพาะที่จำเป็นสำหรับ JWT Token
    const userResponse = {
      id: userWithAll.id,
      username: userWithAll.username,
      status: userWithAll.status,
      employee_code: userWithAll.employee_code,
      employeeId: userWithAll.employeeId,
      roleId: userWithAll.roleId,
      rankId: userWithAll.rankId,
      rank: userWithAll.rank,
      role: userWithAll.role,
      employee: userWithAll.employee,
    };

    const tokenPayload = {
      id: userWithAll.id,
      username: userWithAll.username,
      roleId: userWithAll.roleId,
      rankId: userWithAll.rankId,
      employee: userWithAll.employee
        ? {
            departmentId: userWithAll.employee.departmentId,
            divisionId: userWithAll.employee.divisionId,
            officeId: userWithAll.employee.officeId,
            unitId: userWithAll.employee.unitId,
            division: userWithAll.employee.division
              ? { branch_id: userWithAll.employee.division.branch_id }
              : null,
          }
        : null,
    };

    const accessToken = jwt.sign(tokenPayload, process.env.JWT_SECRET, {
      expiresIn: "8h",
    });

    return res.status(200).json({
      user: userResponse,
      token: accessToken,
    });
  } catch (err) {
    console.error("Login error:", err);
    return res.status(500).json({ message: "Server Error" });
  }
};
