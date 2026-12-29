const prisma = require("../../prisma/prisma");
const axios = require("axios");

const LARGE_DEPARTMENT_IDS = [10, 11, 12]; // ຝ່າຍຂະໜາດໃຫຍ່ (ພາກກາງ, ພາກເໜືອ, ພາກໃຕ້)
const DB_BATCH_SIZE = 50;
const HTTP_CONCURRENCY = 8;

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

    // ຮັບຄ່າ department_id ຫຼື division_id ຈາກທັງ body ແລະ query
    const department_id = req.body?.department_id || req.query?.department_id;
    const division_id = req.body?.division_id || req.query?.division_id;

    if (department_id && Number.isNaN(Number(department_id))) {
      return res.status(400).json({
        success: false,
        message: "department_id must be number",
      });
    }
    if (division_id && Number.isNaN(Number(division_id))) {
      return res.status(400).json({
        success: false,
        message: "division_id must be number",
      });
    }

    // Helper ດຶງຂໍ້ມູນພະນັກງານຕາມ division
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

    // ດຶງຫຼາຍ division ແບບຈຳກັດ concurrency ເພື່ອບໍ່ໃຫ້ HRM ປາຍທາງ timeout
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

    // 2. Fetch employees
    let employeesData = [];

    if (division_id) {
      const divIdNum = Number(division_id);
      employeesData = await fetchByDivision(divIdNum);
    } else if (department_id) {
      employeesData = await fetchByDepartmentWithFallback(
        Number(department_id),
      );
    } else {
      const departments = await prisma.department.findMany({
        select: { id: true },
      });
      for (const dep of departments) {
        const deptEmps = await fetchByDepartmentWithFallback(dep.id);
        employeesData.push(...deptEmps);
      }
    }

    if (!employeesData.length) {
      return res.status(400).json({
        success: false,
        message: "No employee data found or invalid format",
      });
    }

    // 3. ກຽມ Lookup Sets ພ້ອມກັນດ້ວຍ Promise.all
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

    const existingIds = new Set(existing.map((d) => d.id));
    const positionIds = new Set(positions.map((p) => p.id));
    const departmentIds = new Set(departments.map((d) => d.id));
    const divisionIds = new Set(divisions.map((d) => d.id));
    const officeIds = new Set(offices.map((o) => o.id));
    const unitIds = new Set(units.map((u) => u.id));
    const subunitIds = new Set(subunits.map((u) => u.id));

    // ຕັດພະນັກງານຊ້ຳ (emp_id / emp_code) ແລະ ກັ່ນຕອງສະເພາະຜູ້ປະຈຳການ (emps_id = 1)
    const seenEmpIds = new Set();
    const seenEmpCodes = new Set();
    const validEmployees = [];
    let skipped = 0;

    for (const d of employeesData) {
      const empId = Number(d.emp_id);
      const empsId = Number(
        d.office?.employeeStatus?.emps_id || d.office?.emps_id,
      );
      const empCode =
        typeof d.emp_code === "string" ? d.emp_code.trim() : "";
      const firstName =
        typeof d.first_name_la === "string" ? d.first_name_la.trim() : "";
      const lastName =
        typeof d.last_name_la === "string" ? d.last_name_la.trim() : "";

      if (
        !empId ||
        Number.isNaN(empId) ||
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

    let updated = 0;
    let created = 0;
    let failed = 0;

    // ແບ່ງ batch upsert ເທື່ອລະ 50 ຄົນ ເພື່ອບໍ່ໃຫ້ DB connection pool ເຕັມ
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
          const officeId =
            rawOffId && officeIds.has(rawOffId) ? rawOffId : null;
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

    return res.status(200).json({
      success: true,
      total: employeesData.length,
      updated,
      created,
      skipped,
      failed,
      message: "employee sync completed",
    });
  } catch (err) {
    console.error("Sync employee error:", err.response?.data || err.message);
    return res.status(500).json({
      success: false,
      message: "Server Error",
    });
  }
};
