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

    // 2. Fetch positioncodes
    const response = await axios.get(
      `${process.env.URL_API}/organization-svc/positionCode/get`,
      {
        headers: { Authorization: `Bearer ${token}` },
        timeout: 60000,
      },
    );

    const positioncodesData = response.data?.data;
    if (!Array.isArray(positioncodesData)) {
      return res.status(400).json({
        success: false,
        message: "Invalid positioncode data format",
      });
    }

    // 3. ดึง lookup IDs พร้อมกันด้วย Promise.all และ Upsert เป็น batch
    const [existing, positionGroups] = await Promise.all([
      prisma.positionCode.findMany({ select: { id: true } }),
      prisma.positionGroup.findMany({ select: { id: true } }),
    ]);

    const existingIds = new Set(existing.map((d) => d.id));
    const positionGroupIds = new Set(positionGroups.map((d) => d.id));
    const seenIds = new Set();

    let updated = 0;
    let created = 0;
    let skipped = 0;

    for (let i = 0; i < positioncodesData.length; i += BATCH_SIZE) {
      const batch = positioncodesData.slice(i, i + BATCH_SIZE);
      await Promise.all(
        batch.map(async (d) => {
          const posCodeId = Number(d.pos_code_id);
          const posGroupId = Number(d.pos_group_id);

          if (
            !posCodeId ||
            Number.isNaN(posCodeId) ||
            !posGroupId ||
            !positionGroupIds.has(posGroupId) ||
            seenIds.has(posCodeId)
          ) {
            skipped++;
            return null;
          }
          seenIds.add(posCodeId);

          if (existingIds.has(posCodeId)) {
            updated++;
          } else {
            created++;
            existingIds.add(posCodeId);
          }

          return prisma.positionCode.upsert({
            where: { id: posCodeId },
            update: {
              pos_code_name: d.pos_code_name,
              pos_code_status: d.pos_code_status,
              posgroupId: posGroupId,
            },
            create: {
              id: posCodeId,
              pos_code_name: d.pos_code_name,
              pos_code_status: d.pos_code_status,
              posgroupId: posGroupId,
            },
          });
        }),
      );
    }

    return res.status(200).json({
      success: true,
      total: positioncodesData.length,
      updated,
      created,
      skipped,
      message: "positioncode sync completed",
    });
  } catch (err) {
    console.error(
      "Sync positioncode error:",
      err.response?.data || err.message,
    );
    return res.status(500).json({
      success: false,
      message: "Server Error",
    });
  }
};
