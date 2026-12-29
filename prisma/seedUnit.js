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

async function seedUnit(existingToken) {
  const token = existingToken || (await loginAndGetToken());
  const response = await axios.get(
    `${process.env.URL_API}/organization-svc/unit/get`,
    {
      headers: { Authorization: `Bearer ${token}` },
      timeout: 60000,
    },
  );

  const unitsData = response.data?.data;
  if (!Array.isArray(unitsData)) {
    throw new Error("Invalid unit data format from HRM");
  }

  // โหลด lookup IDs ครั้งเดียวด้วย Promise.all แทนการยิง findUnique 2 ครั้งต่อแถว
  const [existing, divisions, offices] = await Promise.all([
    prisma.unit.findMany({ select: { id: true } }),
    prisma.division.findMany({ select: { id: true } }),
    prisma.office.findMany({ select: { id: true } }),
  ]);

  const existingIds = new Set(existing.map((u) => u.id));
  const divisionIds = new Set(divisions.map((d) => d.id));
  const officeIds = new Set(offices.map((o) => o.id));
  const seenIds = new Set();

  let created = 0;
  let updated = 0;
  let skipped = 0;
  let failed = 0;

  for (let i = 0; i < unitsData.length; i += BATCH_SIZE) {
    const batch = unitsData.slice(i, i + BATCH_SIZE);
    await Promise.all(
      batch.map(async (d) => {
        const unitId = Number(d.unit_id);
        if (!Number.isInteger(unitId) || unitId <= 0 || seenIds.has(unitId)) {
          skipped++;
          return;
        }

        const rawDivId = Number(d.division_id);
        const hasDiv = Number.isInteger(rawDivId) && rawDivId > 0;
        if (hasDiv && !divisionIds.has(rawDivId)) {
          skipped++;
          return;
        }

        const rawOffId = Number(d.office_id);
        const hasOff = Number.isInteger(rawOffId) && rawOffId > 0;
        if (hasOff && !officeIds.has(rawOffId)) {
          skipped++;
          return;
        }

        seenIds.add(unitId);

        const payload = {
          unit_name: d.unit_name ?? null,
          unit_code: d.unit_code ?? null,
          unit_status: d.unit_status || "A",
          unit_type: d.unit_type ?? null,
          divisionId: hasDiv ? rawDivId : null,
          officeId: hasOff ? rawOffId : null,
        };

        try {
          await prisma.unit.upsert({
            where: { id: unitId },
            update: payload,
            create: { id: unitId, ...payload },
          });
          if (existingIds.has(unitId)) {
            updated++;
          } else {
            created++;
            existingIds.add(unitId);
          }
        } catch (rowErr) {
          failed++;
          console.error(`Upsert unit id=${unitId} failed:`, rowErr.message);
        }
      }),
    );
  }

  await prisma.$queryRaw`
    SELECT setval(
      pg_get_serial_sequence('"Unit"', 'id'),
      COALESCE((SELECT MAX(id) FROM "Unit"), 1),
      true
    )::text
  `;

  console.log(
    `[seedUnit] total=${unitsData.length} created=${created} updated=${updated} skipped=${skipped} failed=${failed}`,
  );
  return { total: unitsData.length, created, updated, skipped, failed };
}

module.exports = seedUnit;
