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

async function seedOffice(existingToken) {
  const token = existingToken || (await loginAndGetToken());
  const response = await axios.get(
    `${process.env.URL_API}/organization-svc/office/get`,
    {
      headers: { Authorization: `Bearer ${token}` },
      timeout: 60000,
    },
  );

  const officesData = response.data?.data;
  if (!Array.isArray(officesData)) {
    throw new Error("Invalid office data format from HRM");
  }

  // โหลด lookup IDs ครั้งเดียวด้วย Promise.all แทนการยิง findUnique ในลูป
  const [existing, divisions] = await Promise.all([
    prisma.office.findMany({ select: { id: true } }),
    prisma.division.findMany({ select: { id: true } }),
  ]);

  const existingIds = new Set(existing.map((o) => o.id));
  const divisionIds = new Set(divisions.map((d) => d.id));
  const seenIds = new Set();

  let created = 0;
  let updated = 0;
  let skipped = 0;
  let failed = 0;

  for (let i = 0; i < officesData.length; i += BATCH_SIZE) {
    const batch = officesData.slice(i, i + BATCH_SIZE);
    await Promise.all(
      batch.map(async (d) => {
        const officeId = Number(d.office_id);
        const divId = Number(d.division_id);
        if (
          !Number.isInteger(officeId) ||
          officeId <= 0 ||
          !Number.isInteger(divId) ||
          !divisionIds.has(divId) ||
          seenIds.has(officeId)
        ) {
          skipped++;
          return;
        }
        seenIds.add(officeId);

        const payload = {
          office_name: d.office_name ?? null,
          office_code: d.office_code ?? null,
          office_status: d.office_status || "A",
          divisionId: divId,
        };

        try {
          await prisma.office.upsert({
            where: { id: officeId },
            update: payload,
            create: { id: officeId, ...payload },
          });
          if (existingIds.has(officeId)) {
            updated++;
          } else {
            created++;
            existingIds.add(officeId);
          }
        } catch (rowErr) {
          failed++;
          console.error(`Upsert office id=${officeId} failed:`, rowErr.message);
        }
      }),
    );
  }

  await prisma.$queryRaw`
    SELECT setval(
      pg_get_serial_sequence('"Office"', 'id'),
      COALESCE((SELECT MAX(id) FROM "Office"), 1),
      true
    )::text
  `;

  console.log(
    `[seedOffice] total=${officesData.length} created=${created} updated=${updated} skipped=${skipped} failed=${failed}`,
  );
  return { total: officesData.length, created, updated, skipped, failed };
}

module.exports = seedOffice;
