require("dotenv").config();
const axios = require("axios");
const prisma = require("./prisma");

const BATCH_SIZE = 50;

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

async function seedPositionGroup(existingToken) {
  const token = existingToken || (await loginAndGetToken());
  const response = await axios.get(
    `${process.env.URL_API}/organization-svc/positionGroup/get`,
    {
      headers: { Authorization: `Bearer ${token}` },
      timeout: 60000,
    },
  );

  const positionGroupsData = response.data?.data;
  if (!Array.isArray(positionGroupsData)) {
    throw new Error("Invalid positionGroup data format from HRM");
  }

  const existing = await prisma.positionGroup.findMany({
    select: { id: true },
  });
  const existingIds = new Set(existing.map((d) => d.id));
  const seenIds = new Set();

  let created = 0;
  let updated = 0;
  let skipped = 0;
  let failed = 0;

  for (let i = 0; i < positionGroupsData.length; i += BATCH_SIZE) {
    const batch = positionGroupsData.slice(i, i + BATCH_SIZE);
    await Promise.all(
      batch.map(async (d) => {
        const groupId = Number(d.pos_group_id);
        const groupName =
          typeof d.pos_group_name === "string" ? d.pos_group_name.trim() : "";

        if (
          !Number.isInteger(groupId) ||
          groupId <= 0 ||
          !groupName ||
          seenIds.has(groupId)
        ) {
          skipped++;
          return;
        }
        seenIds.add(groupId);

        const payload = { pos_group_name: groupName };

        try {
          await prisma.positionGroup.upsert({
            where: { id: groupId },
            update: payload,
            create: { id: groupId, ...payload },
          });
          if (existingIds.has(groupId)) {
            updated++;
          } else {
            created++;
            existingIds.add(groupId);
          }
        } catch (rowErr) {
          failed++;
          console.error(
            `Upsert positionGroup id=${groupId} failed:`,
            rowErr.message,
          );
        }
      }),
    );
  }

  await prisma.$queryRaw`
    SELECT setval(
      pg_get_serial_sequence('"PositionGroup"', 'id'),
      COALESCE((SELECT MAX(id) FROM "PositionGroup"), 1),
      true
    )::text
  `;

  console.log(
    `[seedPositionGroup] total=${positionGroupsData.length} created=${created} updated=${updated} skipped=${skipped} failed=${failed}`,
  );
  return { total: positionGroupsData.length, created, updated, skipped, failed };
}

module.exports = seedPositionGroup;
