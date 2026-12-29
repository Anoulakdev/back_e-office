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

    // 2. Fetch offices
    const response = await axios.get(
      `${process.env.URL_API}/organization-svc/office/get`,
      {
        headers: { Authorization: `Bearer ${token}` },
        timeout: 60000,
      },
    );

    const officesData = response.data?.data;
    if (!Array.isArray(officesData)) {
      return res.status(400).json({
        success: false,
        message: "Invalid office data format",
      });
    }

    // 3. ดึง lookup IDs พร้อมกันด้วย Promise.all และ Upsert เป็น batch
    const [existing, divisions] = await Promise.all([
      prisma.office.findMany({ select: { id: true } }),
      prisma.division.findMany({ select: { id: true } }),
    ]);

    const existingIds = new Set(existing.map((d) => d.id));
    const divisionIds = new Set(divisions.map((d) => d.id));
    const seenIds = new Set();

    let updated = 0;
    let created = 0;
    let skipped = 0;

    for (let i = 0; i < officesData.length; i += BATCH_SIZE) {
      const batch = officesData.slice(i, i + BATCH_SIZE);
      await Promise.all(
        batch.map(async (d) => {
          const officeId = Number(d.office_id);
          if (!officeId || Number.isNaN(officeId) || seenIds.has(officeId)) {
            skipped++;
            return null;
          }
          seenIds.add(officeId);

          if (existingIds.has(officeId)) {
            updated++;
          } else {
            created++;
            existingIds.add(officeId);
          }

          const rawDivId = Number(d.division_id);
          const validDivisionId =
            rawDivId && divisionIds.has(rawDivId) ? rawDivId : null;

          return prisma.office.upsert({
            where: { id: officeId },
            update: {
              office_name: d.office_name,
              office_code: d.office_code,
              office_status: d.office_status,
              divisionId: validDivisionId,
            },
            create: {
              id: officeId,
              office_name: d.office_name,
              office_code: d.office_code,
              office_status: d.office_status,
              divisionId: validDivisionId,
            },
          });
        }),
      );
    }

    return res.status(200).json({
      success: true,
      total: officesData.length,
      updated,
      created,
      skipped,
      message: "office sync completed",
    });
  } catch (err) {
    console.error("Sync office error:", err.response?.data || err.message);
    return res.status(500).json({
      success: false,
      message: "Server Error",
    });
  }
};
