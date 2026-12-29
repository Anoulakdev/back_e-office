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

async function seedDivision(existingToken) {
  const token = existingToken || (await loginAndGetToken());
  const response = await axios.get(
    `${process.env.URL_API}/organization-svc/division/get`,
    {
      headers: { Authorization: `Bearer ${token}` },
      timeout: 60000,
    },
  );

  const divisionsData = response.data?.data;
  if (!Array.isArray(divisionsData)) {
    throw new Error("Invalid division data format from HRM");
  }

  const [existing, departments] = await Promise.all([
    prisma.division.findMany({ select: { id: true } }),
    prisma.department.findMany({ select: { id: true } }),
  ]);

  const existingIds = new Set(existing.map((d) => d.id));
  const departmentIds = new Set(departments.map((d) => d.id));
  const seenIds = new Set();

  let created = 0;
  let updated = 0;
  let skipped = 0;
  let failed = 0;

  for (let i = 0; i < divisionsData.length; i += BATCH_SIZE) {
    const batch = divisionsData.slice(i, i + BATCH_SIZE);
    await Promise.all(
      batch.map(async (d) => {
        const divId = Number(d.division_id);
        const depId = Number(d.department_id);
        if (
          !Number.isInteger(divId) ||
          divId <= 0 ||
          !Number.isInteger(depId) ||
          !departmentIds.has(depId) ||
          seenIds.has(divId)
        ) {
          skipped++;
          return;
        }
        seenIds.add(divId);

        const rawBranchId = Number(d.branch?.branch_id ?? d.branch_id);
        const branchId =
          Number.isInteger(rawBranchId) && rawBranchId > 0 ? rawBranchId : null;

        const payload = {
          division_name: d.division_name ?? null,
          division_code: d.division_code ?? null,
          division_status: d.division_status || "A",
          branch_id: branchId,
          departmentId: depId,
        };

        try {
          await prisma.division.upsert({
            where: { id: divId },
            update: payload,
            create: { id: divId, ...payload },
          });
          if (existingIds.has(divId)) {
            updated++;
          } else {
            created++;
            existingIds.add(divId);
          }
        } catch (rowErr) {
          failed++;
          console.error(`Upsert division id=${divId} failed:`, rowErr.message);
        }
      }),
    );
  }

  await prisma.$queryRaw`
    SELECT setval(
      pg_get_serial_sequence('"Division"', 'id'),
      COALESCE((SELECT MAX(id) FROM "Division"), 1),
      true
    )::text
  `;

  console.log(
    `[seedDivision] total=${divisionsData.length} created=${created} updated=${updated} skipped=${skipped} failed=${failed}`,
  );
  return { total: divisionsData.length, created, updated, skipped, failed };
}

module.exports = seedDivision;
