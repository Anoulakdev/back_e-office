require("dotenv").config();
const axios = require("axios");
const prisma = require("./prisma");

const LARGE_DEPARTMENT_IDS = [10, 11, 12]; // ຝ່າຍຂະໜາດໃຫຍ່ (ພາກກາງ, ພາກເໜືອ, ພາກໃຕ້)
const DB_BATCH_SIZE = 50;
const HTTP_CONCURRENCY = 8;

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

async function seedEmployee(existingToken) {
  const token = existingToken || (await loginAndGetToken());

  const fetchByDivision = async (divId) => {
    try {
      const response = await axios.get(
        `${process.env.URL_API}/organization-svc/employee/get?division_id=${divId}`,
        {
          headers: { Authorization: `Bearer ${token}` },
          timeout: 60000,
        },
      );
      const data = response.data?.data?.employees || response.data?.data;
      return Array.isArray(data) ? data : [];
    } catch (divErr) {
      console.error(`Fetch division ${divId} error:`, divErr.message);
      return [];
    }
  };

  const fetchDivisionsInBatches = async (divisions) => {
    const collected = [];
    for (let i = 0; i < divisions.length; i += HTTP_CONCURRENCY) {
      const chunk = divisions.slice(i, i + HTTP_CONCURRENCY);
      const results = await Promise.all(
        chunk.map((div) => fetchByDivision(div.id)),
      );
      for (const list of results) {
        collected.push(...list);
      }
    }
    return collected;
  };

  const fetchByDepartmentWithFallback = async (depIdNum) => {
    if (LARGE_DEPARTMENT_IDS.includes(depIdNum)) {
      const divisions = await prisma.division.findMany({
        where: { departmentId: depIdNum },
        select: { id: true },
      });
      return fetchDivisionsInBatches(divisions);
    }

    try {
      const response = await axios.get(
        `${process.env.URL_API}/organization-svc/employee/get?department_id=${depIdNum}`,
        {
          headers: { Authorization: `Bearer ${token}` },
          timeout: 60000,
        },
      );
      const data = response.data?.data?.employees || response.data?.data;
      return Array.isArray(data) ? data : [];
    } catch (fetchErr) {
      console.warn(
        `Fetch dept ${depIdNum} failed (${fetchErr.message}), falling back to divisions`,
      );
      const divisions = await prisma.division.findMany({
        where: { departmentId: depIdNum },
        select: { id: true },
      });
      if (divisions.length > 0) {
        return fetchDivisionsInBatches(divisions);
      }
      return [];
    }
  };

  // 1. โหลด Lookup Sets ทั้งหมดพร้อมกันด้วย Promise.all
  const [
    existing,
    positions,
    departments,
    divisions,
    offices,
    units,
    subunits,
  ] = await Promise.all([
    prisma.employee.findMany({ select: { id: true, emp_code: true } }),
    prisma.position.findMany({ select: { id: true } }),
    prisma.department.findMany({ select: { id: true } }),
    prisma.division.findMany({ select: { id: true } }),
    prisma.office.findMany({ select: { id: true } }),
    prisma.unit.findMany({ select: { id: true } }),
    prisma.subunit.findMany({ select: { id: true } }),
  ]);

  const existingIds = new Set(existing.map((e) => e.id));
  const positionIds = new Set(positions.map((p) => p.id));
  const departmentIds = new Set(departments.map((d) => d.id));
  const divisionIds = new Set(divisions.map((d) => d.id));
  const officeIds = new Set(offices.map((o) => o.id));
  const unitIds = new Set(units.map((u) => u.id));
  const subunitIds = new Set(subunits.map((u) => u.id));

  // 2. ดึงพนักงานจาก HRM ตามแต่ละฝ่าย (ฝ่ายใหญ่ 10, 11, 12 แยกดึงรายแผนกป้องกัน 504)
  const employeesData = [];
  for (const dep of departments) {
    console.log(`[seedEmployee] Fetching department_id=${dep.id}...`);
    const deptEmps = await fetchByDepartmentWithFallback(dep.id);
    employeesData.push(...deptEmps);
  }

  if (employeesData.length === 0) {
    throw new Error("No employee data returned from HRM");
  }

  // 3. กรองและตัดข้อมูลซ้ำ (emp_id / emp_code) เฉพาะพนักงานประจำการ (emps_id = 1)
  const seenEmpIds = new Set();
  const seenEmpCodes = new Set();
  const validEmployees = [];
  let skipped = 0;

  for (const d of employeesData) {
    const empId = Number(d.emp_id);
    const empsId = Number(
      d.office?.employeeStatus?.emps_id || d.office?.emps_id,
    );
    const empCode = typeof d.emp_code === "string" ? d.emp_code.trim() : "";
    const firstName =
      typeof d.first_name_la === "string" ? d.first_name_la.trim() : "";
    const lastName =
      typeof d.last_name_la === "string" ? d.last_name_la.trim() : "";

    if (
      !Number.isInteger(empId) ||
      empId <= 0 ||
      empsId !== 1 ||
      !empCode ||
      !firstName ||
      !lastName ||
      seenEmpIds.has(empId) ||
      seenEmpCodes.has(empCode)
    ) {
      skipped++;
      continue;
    }

    seenEmpIds.add(empId);
    seenEmpCodes.add(empCode);
    validEmployees.push({ ...d, empId, empCode, firstName, lastName });
  }

  let created = 0;
  let updated = 0;
  let failed = 0;

  // 4. Upsert เป็น Batch เท่านั้นละ 50 แถว
  for (let i = 0; i < validEmployees.length; i += DB_BATCH_SIZE) {
    const batch = validEmployees.slice(i, i + DB_BATCH_SIZE);
    await Promise.all(
      batch.map(async (d) => {
        const { empId, empCode, firstName, lastName } = d;

        const rawPosId = Number(d.office?.pos_id);
        const rawDepId = Number(d.office?.department_id);
        const rawDivId = Number(d.office?.division_id);
        const rawOffId = Number(d.office?.office_id);
        const rawUnitId = Number(d.office?.unit_id);
        const rawSubUnitId = Number(d.office?.sub_unit_id);

        const posId = rawPosId && positionIds.has(rawPosId) ? rawPosId : null;
        const departmentId =
          rawDepId && departmentIds.has(rawDepId) ? rawDepId : null;
        const divisionId =
          rawDivId && divisionIds.has(rawDivId) ? rawDivId : null;
        const officeId = rawOffId && officeIds.has(rawOffId) ? rawOffId : null;
        const unitId = rawUnitId && unitIds.has(rawUnitId) ? rawUnitId : null;
        const subunitId =
          rawSubUnitId && subunitIds.has(rawSubUnitId) ? rawSubUnitId : null;

        const gender = d.gender === "Female" ? "Female" : "Male";
        const empimg = d.image
          ? `${process.env.URL_API}/organization-svc/employee/getEmpImg/${empCode}/${d.image}`
          : null;
        const now = new Date();
        const createdAt = d.created_at ? new Date(d.created_at) : now;

        const payload = {
          first_name: firstName,
          last_name: lastName,
          emp_code: empCode,
          gender,
          posId,
          departmentId,
          divisionId,
          officeId,
          unitId,
          subunitId,
          tel: d.phone || null,
          email: d.email || null,
          empimg,
          updatedAt: now,
        };

        try {
          await prisma.employee.upsert({
            where: { id: empId },
            update: payload,
            create: {
              id: empId,
              ...payload,
              createdAt: Number.isNaN(createdAt.getTime()) ? now : createdAt,
            },
          });

          if (existingIds.has(empId)) {
            updated++;
          } else {
            created++;
            existingIds.add(empId);
          }
        } catch (rowErr) {
          failed++;
          console.error(
            `Upsert employee id=${empId} (${empCode}) failed:`,
            rowErr.message,
          );
        }
      }),
    );
  }

  await prisma.$queryRaw`
    SELECT setval(
      pg_get_serial_sequence('"Employee"', 'id'),
      COALESCE((SELECT MAX(id) FROM "Employee"), 1),
      true
    )::text
  `;

  console.log(
    `[seedEmployee] total=${employeesData.length} created=${created} updated=${updated} skipped=${skipped} failed=${failed}`,
  );
  return { total: employeesData.length, created, updated, skipped, failed };
}

module.exports = seedEmployee;
