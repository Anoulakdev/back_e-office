const prisma = require("../../prisma/prisma");
const axios = require("axios");

const BATCH_SIZE = 50;

module.exports = async (req, res) => {
  try {
    // 1. Login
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
      return res.status(401).json({
        success: false,
        message: "Cannot get access token",
      });
    }

    // 2. Fetch departments
    const response = await axios.get(
      `${process.env.URL_API}/organization-svc/department/get`,
      {
        headers: { Authorization: `Bearer ${token}` },
        timeout: 60000,
      },
    );

    const departmentsData = response.data?.data;
    if (!Array.isArray(departmentsData)) {
      return res.status(400).json({
        success: false,
        message: "Invalid department data format",
      });
    }

    // 3. Upsert แบบแบ่ง batch ทีละ 50 รายการ (ไม่แตะ short_name ที่ตั้งเองใน DB)
    const existing = await prisma.department.findMany({
      select: { id: true },
    });
    const existingIds = new Set(existing.map((d) => d.id));
    const seenIds = new Set();

    let updated = 0;
    let created = 0;
    let skipped = 0;

    for (let i = 0; i < departmentsData.length; i += BATCH_SIZE) {
      const batch = departmentsData.slice(i, i + BATCH_SIZE);
      await Promise.all(
        batch.map(async (d) => {
          const deptId = Number(d.department_id);
          if (!deptId || Number.isNaN(deptId) || seenIds.has(deptId)) {
            skipped++;
            return null;
          }
          seenIds.add(deptId);

          if (existingIds.has(deptId)) {
            updated++;
          } else {
            created++;
            existingIds.add(deptId);
          }

          return prisma.department.upsert({
            where: { id: deptId },
            update: {
              department_name: d.department_name,
              department_code: d.department_code,
              department_status: d.department_status,
            },
            create: {
              id: deptId,
              department_name: d.department_name,
              department_code: d.department_code,
              department_status: d.department_status,
            },
          });
        }),
      );
    }

    return res.status(200).json({
      success: true,
      total: departmentsData.length,
      updated,
      created,
      skipped,
      message: "Department sync completed",
    });
  } catch (err) {
    console.error("Sync department error:", err.response?.data || err.message);
    return res.status(500).json({
      success: false,
      message: "Server Error",
    });
  }
};
