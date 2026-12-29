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

    // 2. Fetch positions
    const response = await axios.get(
      `${process.env.URL_API}/organization-svc/position/get`,
      {
        headers: { Authorization: `Bearer ${token}` },
        timeout: 60000,
      },
    );

    const positionsData = response.data?.data;
    if (!Array.isArray(positionsData)) {
      return res.status(400).json({
        success: false,
        message: "Invalid position data format",
      });
    }

    // 3. ดึง lookup IDs พร้อมกันด้วย Promise.all และ Upsert เป็น batch
    const [existing, positionCodes] = await Promise.all([
      prisma.position.findMany({ select: { id: true } }),
      prisma.positionCode.findMany({ select: { id: true } }),
    ]);

    const existingIds = new Set(existing.map((d) => d.id));
    const positionCodeIds = new Set(positionCodes.map((d) => d.id));
    const seenIds = new Set();

    let updated = 0;
    let created = 0;
    let skipped = 0;

    for (let i = 0; i < positionsData.length; i += BATCH_SIZE) {
      const batch = positionsData.slice(i, i + BATCH_SIZE);
      await Promise.all(
        batch.map(async (d) => {
          const posId = Number(d.pos_id);
          const posCodeId = Number(d.pos_code_id);

          if (
            !posId ||
            Number.isNaN(posId) ||
            !posCodeId ||
            !positionCodeIds.has(posCodeId) ||
            seenIds.has(posId)
          ) {
            skipped++;
            return null;
          }
          seenIds.add(posId);

          if (existingIds.has(posId)) {
            updated++;
          } else {
            created++;
            existingIds.add(posId);
          }

          return prisma.position.upsert({
            where: { id: posId },
            update: {
              pos_name: d.pos_name,
              pos_status: d.pos_status,
              poscodeId: posCodeId,
            },
            create: {
              id: posId,
              pos_name: d.pos_name,
              pos_status: d.pos_status,
              poscodeId: posCodeId,
            },
          });
        }),
      );
    }

    return res.status(200).json({
      success: true,
      total: positionsData.length,
      updated,
      created,
      skipped,
      message: "position sync completed",
    });
  } catch (err) {
    console.error("Sync position error:", err.response?.data || err.message);
    return res.status(500).json({
      success: false,
      message: "Server Error",
    });
  }
};
