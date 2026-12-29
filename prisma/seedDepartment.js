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

async function seedDepartment(existingToken) {
  const token = existingToken || (await loginAndGetToken());
  const response = await axios.get(
    `${process.env.URL_API}/organization-svc/department/get`,
    {
      headers: { Authorization: `Bearer ${token}` },
      timeout: 60000,
    },
  );

  const departmentsData = response.data?.data;
  if (!Array.isArray(departmentsData)) {
    throw new Error("Invalid department data format from HRM");
  }

  const existing = await prisma.department.findMany({ select: { id: true } });
  const existingIds = new Set(existing.map((d) => d.id));
  const seenIds = new Set();

  let created = 0;
  let updated = 0;
  let skipped = 0;
  let failed = 0;

  for (let i = 0; i < departmentsData.length; i += BATCH_SIZE) {
    const batch = departmentsData.slice(i, i + BATCH_SIZE);
    await Promise.all(
      batch.map(async (d) => {
        const depId = Number(d.department_id);
        if (!Number.isInteger(depId) || depId <= 0 || seenIds.has(depId)) {
          skipped++;
          return;
        }
        seenIds.add(depId);

        const payload = {
          department_name: d.department_name ?? null,
          department_code: d.department_code ?? null,
          department_status: d.department_status || "A",
        };

        try {
          await prisma.department.upsert({
            where: { id: depId },
            update: payload,
            create: { id: depId, ...payload },
          });
          if (existingIds.has(depId)) {
            updated++;
          } else {
            created++;
            existingIds.add(depId);
          }
        } catch (rowErr) {
          failed++;
          console.error(
            `Upsert department id=${depId} failed:`,
            rowErr.message,
          );
        }
      }),
    );
  }

  await prisma.$queryRaw`
    SELECT setval(
      pg_get_serial_sequence('"Department"', 'id'),
      COALESCE((SELECT MAX(id) FROM "Department"), 1),
      true
    )::text
  `;

  console.log(
    `[seedDepartment] total=${departmentsData.length} created=${created} updated=${updated} skipped=${skipped} failed=${failed}`,
  );
  return { total: departmentsData.length, created, updated, skipped, failed };
}

module.exports = seedDepartment;
