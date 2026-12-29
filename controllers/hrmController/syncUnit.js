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

    // 2. Fetch units
    const response = await axios.get(
      `${process.env.URL_API}/organization-svc/unit/get`,
      {
        headers: { Authorization: `Bearer ${token}` },
        timeout: 60000,
      },
    );

    const unitsData = response.data?.data;
    if (!Array.isArray(unitsData)) {
      return res.status(400).json({
        success: false,
        message: "Invalid unit data format",
      });
    }

    // 3. ดึง lookup IDs พร้อมกันด้วย Promise.all และ Upsert เป็น batch
    const [existing, divisions, offices] = await Promise.all([
      prisma.unit.findMany({ select: { id: true } }),
      prisma.division.findMany({ select: { id: true } }),
      prisma.office.findMany({ select: { id: true } }),
    ]);

    const existingIds = new Set(existing.map((d) => d.id));
    const divisionIds = new Set(divisions.map((d) => d.id));
    const officeIds = new Set(offices.map((o) => o.id));
    const seenIds = new Set();

    let updated = 0;
    let created = 0;
    let skipped = 0;

    for (let i = 0; i < unitsData.length; i += BATCH_SIZE) {
      const batch = unitsData.slice(i, i + BATCH_SIZE);
      await Promise.all(
        batch.map(async (d) => {
          const unitId = Number(d.unit_id);
          if (!unitId || Number.isNaN(unitId) || seenIds.has(unitId)) {
            skipped++;
            return null;
          }
          seenIds.add(unitId);

          if (existingIds.has(unitId)) {
            updated++;
          } else {
            created++;
            existingIds.add(unitId);
          }

          const rawDivId = Number(d.division_id);
          const validDivisionId =
            rawDivId && divisionIds.has(rawDivId) ? rawDivId : null;

          const rawOfficeId = Number(d.office_id);
          const validOfficeId =
            rawOfficeId && officeIds.has(rawOfficeId) ? rawOfficeId : null;

          return prisma.unit.upsert({
            where: { id: unitId },
            update: {
              unit_name: d.unit_name,
              unit_code: d.unit_code,
              unit_status: d.unit_status,
              unit_type: d.unit_type,
              divisionId: validDivisionId,
              officeId: validOfficeId,
            },
            create: {
              id: unitId,
              unit_name: d.unit_name,
              unit_code: d.unit_code,
              unit_status: d.unit_status,
              unit_type: d.unit_type,
              divisionId: validDivisionId,
              officeId: validOfficeId,
            },
          });
        }),
      );
    }

    return res.status(200).json({
      success: true,
      total: unitsData.length,
      updated,
      created,
      skipped,
      message: "unit sync completed",
    });
  } catch (err) {
    console.error("Sync unit error:", err.response?.data || err.message);
    return res.status(500).json({
      success: false,
      message: "Server Error",
    });
  }
};
