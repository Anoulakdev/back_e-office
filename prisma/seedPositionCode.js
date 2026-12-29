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

async function seedPositionCode(existingToken) {
  const token = existingToken || (await loginAndGetToken());
  const response = await axios.get(
    `${process.env.URL_API}/organization-svc/positionCode/get`,
    {
      headers: { Authorization: `Bearer ${token}` },
      timeout: 60000,
    },
  );

  const positionCodesData = response.data?.data;
  if (!Array.isArray(positionCodesData)) {
    throw new Error("Invalid positionCode data format from HRM");
  }

  const [existing, positionGroups] = await Promise.all([
    prisma.positionCode.findMany({ select: { id: true } }),
    prisma.positionGroup.findMany({ select: { id: true } }),
  ]);

  const existingIds = new Set(existing.map((d) => d.id));
  const positionGroupIds = new Set(positionGroups.map((d) => d.id));
  const seenIds = new Set();

  let created = 0;
  let updated = 0;
  let skipped = 0;
  let failed = 0;

  for (let i = 0; i < positionCodesData.length; i += BATCH_SIZE) {
    const batch = positionCodesData.slice(i, i + BATCH_SIZE);
    await Promise.all(
      batch.map(async (d) => {
        const posCodeId = Number(d.pos_code_id);
        const posGroupId = Number(d.pos_group_id);
        const posCodeName =
          typeof d.pos_code_name === "string" ? d.pos_code_name.trim() : "";

        if (
          !Number.isInteger(posCodeId) ||
          posCodeId <= 0 ||
          !Number.isInteger(posGroupId) ||
          !positionGroupIds.has(posGroupId) ||
          !posCodeName ||
          seenIds.has(posCodeId)
        ) {
          skipped++;
          return;
        }
        seenIds.add(posCodeId);

        const payload = {
          pos_code_name: posCodeName,
          pos_code_status: d.pos_code_status || "A",
          posgroupId: posGroupId,
        };

        try {
          await prisma.positionCode.upsert({
            where: { id: posCodeId },
            update: payload,
            create: { id: posCodeId, ...payload },
          });
          if (existingIds.has(posCodeId)) {
            updated++;
          } else {
            created++;
            existingIds.add(posCodeId);
          }
        } catch (rowErr) {
          failed++;
          console.error(
            `Upsert positionCode id=${posCodeId} failed:`,
            rowErr.message,
          );
        }
      }),
    );
  }

  await prisma.$queryRaw`
    SELECT setval(
      pg_get_serial_sequence('"PositionCode"', 'id'),
      COALESCE((SELECT MAX(id) FROM "PositionCode"), 1),
      true
    )::text
  `;

  console.log(
    `[seedPositionCode] total=${positionCodesData.length} created=${created} updated=${updated} skipped=${skipped} failed=${failed}`,
  );
  return { total: positionCodesData.length, created, updated, skipped, failed };
}

module.exports = seedPositionCode;
