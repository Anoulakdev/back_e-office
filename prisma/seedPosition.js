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

async function seedPosition(existingToken) {
  const token = existingToken || (await loginAndGetToken());
  const response = await axios.get(
    `${process.env.URL_API}/organization-svc/position/get`,
    {
      headers: { Authorization: `Bearer ${token}` },
      timeout: 60000,
    },
  );

  const positionsData = response.data?.data;
  if (!Array.isArray(positionsData)) {
    throw new Error("Invalid position data format from HRM");
  }

  const [existing, positionCodes] = await Promise.all([
    prisma.position.findMany({ select: { id: true } }),
    prisma.positionCode.findMany({ select: { id: true } }),
  ]);

  const existingIds = new Set(existing.map((d) => d.id));
  const positionCodeIds = new Set(positionCodes.map((d) => d.id));
  const seenIds = new Set();

  let created = 0;
  let updated = 0;
  let skipped = 0;
  let failed = 0;

  for (let i = 0; i < positionsData.length; i += BATCH_SIZE) {
    const batch = positionsData.slice(i, i + BATCH_SIZE);
    await Promise.all(
      batch.map(async (d) => {
        const posId = Number(d.pos_id);
        const posCodeId = Number(d.pos_code_id);
        const posName =
          typeof d.pos_name === "string" ? d.pos_name.trim() : "";

        if (
          !Number.isInteger(posId) ||
          posId <= 0 ||
          !Number.isInteger(posCodeId) ||
          !positionCodeIds.has(posCodeId) ||
          !posName ||
          seenIds.has(posId)
        ) {
          skipped++;
          return;
        }
        seenIds.add(posId);

        const payload = {
          pos_name: posName,
          pos_status: d.pos_status || "A",
          poscodeId: posCodeId,
        };

        try {
          await prisma.position.upsert({
            where: { id: posId },
            update: payload,
            create: { id: posId, ...payload },
          });
          if (existingIds.has(posId)) {
            updated++;
          } else {
            created++;
            existingIds.add(posId);
          }
        } catch (rowErr) {
          failed++;
          console.error(`Upsert position id=${posId} failed:`, rowErr.message);
        }
      }),
    );
  }

  await prisma.$queryRaw`
    SELECT setval(
      pg_get_serial_sequence('"Position"', 'id'),
      COALESCE((SELECT MAX(id) FROM "Position"), 1),
      true
    )::text
  `;

  console.log(
    `[seedPosition] total=${positionsData.length} created=${created} updated=${updated} skipped=${skipped} failed=${failed}`,
  );
  return { total: positionsData.length, created, updated, skipped, failed };
}

module.exports = seedPosition;
