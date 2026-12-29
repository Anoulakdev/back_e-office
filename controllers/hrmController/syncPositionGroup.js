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

    // 2. Fetch positiongroups
    const response = await axios.get(
      `${process.env.URL_API}/organization-svc/positionGroup/get`,
      {
        headers: { Authorization: `Bearer ${token}` },
        timeout: 60000,
      },
    );

    const positiongroupsData = response.data?.data;
    if (!Array.isArray(positiongroupsData)) {
      return res.status(400).json({
        success: false,
        message: "Invalid positiongroup data format",
      });
    }

    // 3. Upsert เป็น batch
    const existing = await prisma.positionGroup.findMany({
      select: { id: true },
    });
    const existingIds = new Set(existing.map((d) => d.id));
    const seenIds = new Set();

    let updated = 0;
    let created = 0;
    let skipped = 0;

    for (let i = 0; i < positiongroupsData.length; i += BATCH_SIZE) {
      const batch = positiongroupsData.slice(i, i + BATCH_SIZE);
      await Promise.all(
        batch.map(async (d) => {
          const groupId = Number(d.pos_group_id);
          if (!groupId || Number.isNaN(groupId) || seenIds.has(groupId)) {
            skipped++;
            return null;
          }
          seenIds.add(groupId);

          if (existingIds.has(groupId)) {
            updated++;
          } else {
            created++;
            existingIds.add(groupId);
          }

          return prisma.positionGroup.upsert({
            where: { id: groupId },
            update: { pos_group_name: d.pos_group_name },
            create: { id: groupId, pos_group_name: d.pos_group_name },
          });
        }),
      );
    }

    return res.status(200).json({
      success: true,
      total: positiongroupsData.length,
      updated,
      created,
      skipped,
      message: "positiongroup sync completed",
    });
  } catch (err) {
    console.error(
      "Sync positiongroup error:",
      err.response?.data || err.message,
    );
    return res.status(500).json({
      success: false,
      message: "Server Error",
    });
  }
};
