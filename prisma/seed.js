require("dotenv").config();
const axios = require("axios");
const bcrypt = require("bcrypt");
const prisma = require("./prisma");

const seedDepartment = require("./seedDepartment");
const seedDivision = require("./seedDivision");
const seedOffice = require("./seedOffice");
const seedUnit = require("./seedUnit");
const seedPositionGroup = require("./seedPositionGroup");
const seedPositionCode = require("./seedPositionCode");
const seedPosition = require("./seedPosition");
const seedEmployee = require("./seedEmployee");
const seedUser = require("./seedUser");

const DEFAULT_ROLES = [
  {
    id: 1,
    role_name: "SuperAdmin",
    role_code: "01",
    role_description: "ສິດ Dev ເຫັນໝົດທຸກເມນູ ເພື່ອຮັກສາລະບົບ",
    authrole: "superadmin",
  },
  {
    id: 2,
    role_name: "EDL Office",
    role_code: "02",
    role_description: "ສິດ ພະນັກງານຊັ້ນ 1 ເຫັນສະເພາະເມນູ ເອກະສານມາຝ່າຍ ແລະ ນອກ",
    authrole: "edloffice",
  },
  {
    id: 3,
    role_name: "Admin",
    role_code: "03",
    role_description:
      "ສິດ ຫົວໜ້າຄຸ້ມຄ້ອງ E-office ເຫັນທຸກເມນູເອກະສານ ແລະ ການເຄື່ອນໄຫວຂອງຝ່າຍ & ຝ່າຍນອກ",
    authrole: "admin",
  },
  {
    id: 4,
    role_name: "Director",
    role_code: "04",
    role_description:
      "ສິດ ຄະນະ ຜອ ເຫັນທຸກເມນູເອກະສານ ແລະ ການເຄື່ອນໄຫວຂອງຝ່າຍ & ຝ່າຍນອກ",
    authrole: "director",
  },
  {
    id: 5,
    role_name: "Admin Department",
    role_code: "06",
    role_description:
      "ສິດ ຄຸ້ມຄ້ອງຝ່າຍ ເຫັນທຸກເມນູເອກະສານ ແລະ ການເຄື່ອນໄຫວຂອງຝ່າຍ & ຝ່າຍນອກ",
    authrole: "admindepartment",
  },
  {
    id: 6,
    role_name: "Department",
    role_code: "07",
    role_description:
      "ສິດ ຄະນະ ຝ່າຍ ເຫັນທຸກເມນູເອກະສານ ແລະ ການເຄື່ອນໄຫວຂອງຝ່າຍ & ຝ່າຍນອກ",
    authrole: "department",
  },
  {
    id: 7,
    role_name: "Division",
    role_code: "08",
    role_description:
      "ສິດ ຄະນະ ພະແນກ ເຫັນທຸກເມນູເອກະສານ ແລະ ການເຄື່ອນໄຫວຂອງຝ່າຍ & ຝ່າຍນອກ",
    authrole: "division",
  },
  {
    id: 8,
    role_name: "Office",
    role_code: "09",
    role_description:
      "ສິດ ຄະນະ ຫ້ອງການ ເຫັນທຸກເມນູເອກະສານ ແລະ ການເຄື່ອນໄຫວຂອງຝ່າຍ & ຝ່າຍນອກ",
    authrole: "office",
  },
  {
    id: 9,
    role_name: "Unit",
    role_code: "10",
    role_description:
      "ສິດ ຄະນະ ໜ່ວຍງານ ເຫັນທຸກເມນູເອກະສານ ແລະ ການເຄື່ອນໄຫວຂອງຝ່າຍ & ຝ່າຍນອກ",
    authrole: "unit",
  },
  {
    id: 10,
    role_name: "Staff",
    role_code: "11",
    role_description:
      "ສິດ ຄະນະ ວິຊາາກນ ເຫັນທຸກເມນູເອກະສານ ແລະ ການເຄື່ອນໄຫວຂອງຝ່າຍ & ຝ່າຍນອກ",
    authrole: "staff",
  },
  {
    id: 11,
    role_name: "AssistantDirector",
    role_code: "05",
    role_description: "ສິດ ຜູ້​ຊ່ວຍ​ອຳ​ນວຍ​ການ",
    authrole: "assistantdirector",
  },
  {
    id: 12,
    role_name: "EDL Exporter",
    role_code: "12",
    role_description: null,
    authrole: "edlexporter",
  },
];

async function loginAndGetToken() {
  const loginResponse = await axios.post(
    `${process.env.URL_API}/auth-svc/auth/login`,
    {
      username: process.env.USERNAME_API,
      password: process.env.PASSWORD_API,
    },
    { timeout: 15000 },
  );

  const token = loginResponse?.data?.data?.accessToken;
  if (!token) {
    throw new Error("Cannot get access token from HRM");
  }
  return token;
}

async function seedRoles() {
  await Promise.all(
    DEFAULT_ROLES.map((role) =>
      prisma.role.upsert({
        where: { id: role.id },
        update: {
          role_name: role.role_name,
          role_code: role.role_code,
          role_description: role.role_description,
          authrole: role.authrole,
        },
        create: role,
      }),
    ),
  );

  await prisma.$queryRaw`
    SELECT setval(
      pg_get_serial_sequence('"Role"', 'id'),
      COALESCE((SELECT MAX(id) FROM "Role"), 1),
      true
    )::text
  `;

  console.log(`[seedRoles] Upserted ${DEFAULT_ROLES.length} roles`);
}

async function seedDefaultUser() {
  const username = "TTT";
  const employeeCode = "40607";
  const roleId = 1;

  const employee = await prisma.employee.findUnique({
    where: { emp_code: employeeCode },
    select: { id: true, emp_code: true },
  });

  if (!employee) {
    console.warn(
      `[seedDefaultUser] Employee with emp_code=${employeeCode} not found, setting employeeId=null`,
    );
  }

  const hashPassword = await bcrypt.hash(
    process.env.DEFAULT_PASSWORD || "123456",
    10,
  );

  const user = await prisma.user.upsert({
    where: { username },
    update: {
      roleId,
      employee_code: employeeCode,
      employeeId: employee ? employee.id : null,
      status: "A",
    },
    create: {
      username,
      password: hashPassword,
      roleId,
      employee_code: employeeCode,
      employeeId: employee ? employee.id : null,
      status: "A",
    },
    select: {
      id: true,
      username: true,
      roleId: true,
      employee_code: true,
      employeeId: true,
      status: true,
    },
  });

  await prisma.$queryRaw`
    SELECT setval(
      pg_get_serial_sequence('"User"', 'id'),
      COALESCE((SELECT MAX(id) FROM "User"), 1),
      true
    )::text
  `;

  console.log("[seedDefaultUser] Upserted user:", user);
  return user;
}

async function main() {
  // 1. เพิ่ม Role ทั้ง 12 รายการก่อน
  await seedRoles();

  // 2. ขอ HRM Token ครั้งเดียวแล้วส่งต่อให้ทุก seed ที่ดึงจาก HRM
  const token = await loginAndGetToken();

  await seedDepartment(token);
  await seedDivision(token);
  await seedOffice(token);
  await seedUnit(token);
  await seedPositionGroup(token);
  await seedPositionCode(token);
  await seedPosition(token);
  await seedEmployee(token);
  await seedUser();

  // 3. เพิ่ม User เริ่มต้น (username=TTT, roleId=1, ค้นหา employeeId จาก employee_code=40607)
  await seedDefaultUser();

  console.log("Seeding complete!");
}

main()
  .catch((e) => {
    console.error("Seeding failed:", e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
