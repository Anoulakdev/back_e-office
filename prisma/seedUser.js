require("dotenv").config();
const bcrypt = require("bcrypt");
const prisma = require("./prisma");

const BATCH_SIZE = 50;

const ROLE_BY_POS_ID = [
  { roleId: 4, posIds: new Set([2, 3]) },
  { roleId: 11, posIds: new Set([4]) },
  { roleId: 6, posIds: new Set([5, 6, 7, 9, 10, 11, 105]) },
  {
    roleId: 7,
    posIds: new Set([
      13, 14, 15, 16, 17, 18, 19, 20, 21, 24, 25, 90, 99, 103, 100,
    ]),
  },
  {
    roleId: 8,
    posIds: new Set([
      22, 26, 27, 28, 29, 30, 31, 32, 33, 35, 36, 37, 38, 39, 40,
    ]),
  },
  { roleId: 9, posIds: new Set([44, 50, 91, 45, 51, 52, 102]) },
  {
    roleId: 10,
    posIds: new Set([
      55, 56, 57, 58, 59, 60, 64, 65, 66, 68, 69, 70, 71, 72, 73, 75, 76, 81,
      88, 89, 93, 94, 95, 96, 97, 23, 1, 8, 42,
    ]),
  },
];

const RANK1_POS_IDS = new Set([
  2, 6, 7, 5, 105, 103, 16, 18, 14, 13, 19, 20, 22, 106, 26, 112, 107, 28, 29,
  30, 31, 32, 33, 90, 34, 41, 43, 104, 49, 44, 91, 45, 57, 102, 55, 56, 100,
  114,
]);

const RANK2_POS_IDS = new Set([
  3, 9, 10, 11, 12, 15, 17, 21, 24, 25, 27, 35, 36, 37, 38, 39, 40, 47, 48, 50,
  51, 52, 54, 99,
]);

const resolveRoleId = (posId, validRoleIds) => {
  if (!posId) return undefined;
  for (const group of ROLE_BY_POS_ID) {
    if (group.posIds.has(posId)) {
      return validRoleIds.has(group.roleId) ? group.roleId : undefined;
    }
  }
  return undefined;
};

const resolveRankId = (posId, validRankIds) => {
  if (!posId) return undefined;
  if (RANK1_POS_IDS.has(posId)) {
    return validRankIds.has(1) ? 1 : undefined;
  }
  if (RANK2_POS_IDS.has(posId)) {
    return validRankIds.has(2) ? 2 : undefined;
  }
  return undefined;
};

async function seedUser() {
  // โหลดข้อมูลพนักงานจาก DB ตรงๆ พร้อม Lookup Sets ของ Role, Rank และ User เดิมในครั้งเดียว
  const [employees, existingUsers, roles, ranks, hashPassword] =
    await Promise.all([
      prisma.employee.findMany({
        select: {
          id: true,
          emp_code: true,
          posId: true,
        },
        orderBy: { id: "asc" },
      }),
      prisma.user.findMany({ select: { username: true } }),
      prisma.role.findMany({ select: { id: true } }),
      prisma.rank.findMany({ select: { id: true } }),
      bcrypt.hash(process.env.DEFAULT_PASSWORD || "123456", 10),
    ]);

  const existingUsernames = new Set(existingUsers.map((u) => u.username));
  const validRoleIds = new Set(roles.map((r) => r.id));
  const validRankIds = new Set(ranks.map((r) => r.id));
  const seenUsernames = new Set();

  let created = 0;
  let updated = 0;
  let skipped = 0;
  let failed = 0;

  for (let i = 0; i < employees.length; i += BATCH_SIZE) {
    const batch = employees.slice(i, i + BATCH_SIZE);
    await Promise.all(
      batch.map(async (emp) => {
        const username =
          typeof emp.emp_code === "string" ? emp.emp_code.trim() : "";

        if (!username || seenUsernames.has(username)) {
          skipped++;
          return;
        }
        seenUsernames.add(username);

        const roleId = resolveRoleId(emp.posId, validRoleIds);
        const rankId = resolveRankId(emp.posId, validRankIds);
        const now = new Date();

        try {
          await prisma.user.upsert({
            where: { username },
            update: {
              employee_code: username,
              employeeId: emp.id,
              ...(roleId !== undefined && { roleId }),
              ...(rankId !== undefined && { rankId }),
              updatedAt: now,
            },
            create: {
              username,
              password: hashPassword,
              employee_code: username,
              employeeId: emp.id,
              roleId: roleId ?? null,
              rankId: rankId ?? null,
              createdAt: now,
              updatedAt: now,
            },
          });

          if (existingUsernames.has(username)) {
            updated++;
          } else {
            created++;
            existingUsernames.add(username);
          }
        } catch (rowErr) {
          failed++;
          console.error(
            `Upsert user username=${username} (empId=${emp.id}) failed:`,
            rowErr.message,
          );
        }
      }),
    );
  }

  await prisma.$queryRaw`
    SELECT setval(
      pg_get_serial_sequence('"User"', 'id'),
      COALESCE((SELECT MAX(id) FROM "User"), 1),
      true
    )::text
  `;

  console.log(
    `[seedUser] total=${employees.length} created=${created} updated=${updated} skipped=${skipped} failed=${failed}`,
  );
  return { total: employees.length, created, updated, skipped, failed };
}

module.exports = seedUser;
