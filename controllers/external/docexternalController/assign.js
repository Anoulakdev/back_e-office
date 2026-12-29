const fs = require("fs");
const path = require("path");
const multer = require("multer");
const prisma = require("../../../prisma/prisma");

const RANK_PRIORITY = [1, 2, 3, 4, 5, 6, 7];

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, "./uploads/document");
  },
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + "-" + Math.round(Math.random() * 1e9);
    cb(null, uniqueSuffix + path.extname(file.originalname));
  },
});

const upload = multer({ storage }).single("docex_file");

// ---------------- Helper Functions ----------------

const cleanupFile = (file) => {
  if (!file?.path) return;
  try {
    if (fs.existsSync(file.path)) {
      fs.unlinkSync(file.path);
    }
  } catch (err) {
    console.error("Failed to remove uploaded file:", err);
  }
};

const toIntOrNull = (val) => {
  if (
    val === undefined ||
    val === null ||
    val === "" ||
    val === "null" ||
    val === "undefined"
  ) {
    return null;
  }
  const num = Number(val);
  return Number.isInteger(num) ? num : null;
};

// รองรับทั้งค่าเดี่ยว (String จาก multipart/form-data) และ Array พร้อมตัดค่าซ้ำ
const parseArray = (val) => {
  if (val === undefined || val === null || val === "") return [];
  const rawList = Array.isArray(val) ? val : [val];
  const cleaned = rawList
    .map((item) => String(item).trim())
    .filter((item) => item.length > 0);
  return [...new Set(cleaned)];
};

// แปลงรายการ departmentId พร้อมกำหนดค่า departmentactive (1 หรือ 2) และกัน ID ซ้ำ
const buildOrgItems = (ids1, ids2, activeKey) => {
  const seen = new Set();
  const items = [];

  const append = (rawIds, activeValue) => {
    for (const raw of parseArray(rawIds)) {
      const id = toIntOrNull(raw);
      if (id !== null && id > 0 && !seen.has(id)) {
        seen.add(id);
        items.push({ id, [activeKey]: activeValue });
      }
    }
  };

  append(ids1, 1);
  append(ids2, 2);
  return items;
};

// ดึงหัวหน้าฝ่ายแบบ Batch Query (1 query แทนลูป) พร้อมกรอง user status = "A"
const resolveDepartmentHeads = async (items) => {
  if (!items.length) return { heads: [], error: null };

  const ids = items.map((item) => item.id);
  const departments = await prisma.department.findMany({
    where: { id: { in: ids } },
    select: {
      id: true,
      department_name: true,
      employees: {
        where: {
          user: { some: { roleId: 6, status: "A" } },
        },
        select: {
          emp_code: true,
          posId: true,
          departmentId: true,
          divisionId: true,
          officeId: true,
          unitId: true,
          subunitId: true,
          user: {
            where: { roleId: 6, status: "A" },
            select: {
              username: true,
              rankId: true,
              roleId: true,
            },
          },
        },
      },
    },
  });

  const deptMap = new Map(departments.map((d) => [d.id, d]));
  const heads = [];

  for (const item of items) {
    const dept = deptMap.get(item.id);
    const deptName = dept?.department_name || item.id;

    if (!dept || !dept.employees.length) {
      return {
        heads: [],
        error: {
          status: 404,
          message: `ບໍ່ພົບເຫັນພະນັກງານໃນຝ່າຍ ${deptName}`,
        },
      };
    }

    let matchedEmp = null;
    let matchedUser = null;

    for (const rankId of RANK_PRIORITY) {
      matchedEmp = dept.employees.find((emp) => {
        const u = emp.user.find(
          (usr) => usr.rankId === rankId && usr.roleId === 6,
        );
        if (u) {
          matchedUser = u;
          return true;
        }
        return false;
      });
      if (matchedEmp) break;
    }

    if (!matchedEmp || !matchedUser) {
      return {
        heads: [],
        error: {
          status: 404,
          message: `ບໍ່ພົບເຫັນພະນັກງານທີ່ກົງກັນໃນຝ່າຍ ${deptName} ທີ່ມີລະດັບແລະບົດບາດທີ່ລະບຸ`,
        },
      };
    }

    heads.push({
      orgId: item.id,
      activeValue: item.departmentactive,
      employee: matchedEmp,
      user: matchedUser,
    });
  }

  return { heads, error: null };
};

// ---------------- Main Controller ----------------

module.exports = async (req, res) => {
  upload(req, res, async function (err) {
    if (err instanceof multer.MulterError) {
      return res.status(500).json({
        message: "Multer error occurred during upload.",
        error: err.message,
      });
    } else if (err) {
      return res.status(500).json({
        message: "Unknown error occurred during upload.",
        error: err.message,
      });
    }

    try {
      // [ขั้นตอน 1] ตรวจสอบและจัดเตรียมข้อมูลจาก req.body
      const {
        docexId,
        receiverCode,
        departmentId1,
        departmentId2,
        docstatusId,
        description,
      } = req.body;

      const docIdNum = toIntOrNull(docexId);
      if (!docIdNum || docIdNum <= 0) {
        cleanupFile(req.file);
        return res.status(400).json({ message: "docexId is required" });
      }

      const docStatusNum = toIntOrNull(docstatusId);
      const receiverCodes = parseArray(receiverCode);
      const departmentItems = buildOrgItems(
        departmentId1,
        departmentId2,
        "departmentactive",
      );

      if (!receiverCodes.length && !departmentItems.length) {
        cleanupFile(req.file);
        return res.status(400).json({
          message: "ຂໍ້ມູນມີການຜິດພາດ",
          error: "Invalid payload: no matching assignment condition found",
        });
      }

      // [ขั้นตอน 2] ดึงข้อมูลเอกสาร, ผู้รับตรง และหัวหน้าฝ่ายพร้อมกันแบบขนาน
      const [docex, fetchedUsers, deptResult] = await Promise.all([
        prisma.docExternal.findUnique({
          where: { id: docIdNum },
          select: { id: true, extype: true },
        }),
        receiverCodes.length
          ? prisma.user.findMany({
              where: { username: { in: receiverCodes }, status: "A" },
              select: {
                username: true,
                rankId: true,
                roleId: true,
                employee: {
                  select: {
                    emp_code: true,
                    posId: true,
                    departmentId: true,
                    divisionId: true,
                    officeId: true,
                    unitId: true,
                    subunitId: true,
                  },
                },
              },
            })
          : Promise.resolve([]),
        resolveDepartmentHeads(departmentItems),
      ]);

      if (!docex) {
        cleanupFile(req.file);
        return res.status(404).json({
          message: "Document not found with the provided docexId",
        });
      }

      if (deptResult.error) {
        cleanupFile(req.file);
        return res
          .status(deptResult.error.status)
          .json({ message: deptResult.error.message });
      }

      // [ขั้นตอน 3] รวบรวมรายชื่อผู้รับปลายทาง (targets) พร้อมตัดผู้รับซ้ำ
      const targets = [];
      const addedCodes = new Set();
      const userMap = new Map(fetchedUsers.map((u) => [u.username, u]));

      // 3.1 ผู้รับโดยตรงผ่าน receiverCode
      for (const code of receiverCodes) {
        const user = userMap.get(code);
        if (!user) {
          cleanupFile(req.file);
          return res.status(404).json({
            message: `ບໍ່ພົບເຫັນພະນັກງານ: ${code}`,
          });
        }

        const normalizedUsername = String(user.username).trim();
        if (addedCodes.has(normalizedUsername)) continue;

        addedCodes.add(normalizedUsername);
        if (user.employee?.emp_code) {
          addedCodes.add(String(user.employee.emp_code).trim());
        }

        targets.push({
          receiverCode: user.username,
          rankId: toIntOrNull(user.rankId),
          roleId: toIntOrNull(user.roleId),
          positionId: toIntOrNull(user.employee?.posId),
          departmentId: toIntOrNull(user.employee?.departmentId),
          divisionId: toIntOrNull(user.employee?.divisionId),
          officeId: toIntOrNull(user.employee?.officeId),
          unitId: toIntOrNull(user.employee?.unitId),
          subunitId: toIntOrNull(user.employee?.subunitId),
          departmentactive: null,
        });
      }

      // 3.2 หัวหน้าฝ่าย (departmentId1 / departmentId2)
      for (const { orgId, activeValue, employee, user } of deptResult.heads) {
        const targetCode = user.username || employee.emp_code;
        const normalizedCode = String(targetCode).trim();
        const normalizedEmpCode = String(employee.emp_code || "").trim();

        if (
          addedCodes.has(normalizedCode) ||
          (normalizedEmpCode && addedCodes.has(normalizedEmpCode))
        ) {
          continue;
        }

        addedCodes.add(normalizedCode);
        if (normalizedEmpCode) addedCodes.add(normalizedEmpCode);

        targets.push({
          receiverCode: targetCode,
          rankId: toIntOrNull(user.rankId),
          roleId: toIntOrNull(user.roleId),
          positionId: toIntOrNull(employee.posId),
          departmentId: orgId,
          divisionId: toIntOrNull(employee.divisionId),
          officeId: toIntOrNull(employee.officeId),
          unitId: toIntOrNull(employee.unitId),
          subunitId: toIntOrNull(employee.subunitId),
          departmentactive: activeValue,
        });
      }

      // [ขั้นตอน 4] ป้องกันการมอบหมายซ้ำใน docexTracking เมื่อสถานะเป็น 1 หรือ 2
      if ([1, 2].includes(docStatusNum) && targets.length > 0) {
        const existingTracking = await prisma.docexTracking.findFirst({
          where: {
            docexId: docIdNum,
            docstatusId: { in: [1, 2] },
            receiverCode: { in: targets.map((t) => t.receiverCode) },
          },
          select: { id: true, receiverCode: true },
        });

        if (existingTracking) {
          cleanupFile(req.file);
          return res.status(400).json({
            message: "ເອກະສານໄດ້ມອບໝາຍໃຫ້ທ່ານນີ້ແລ້ວ",
          });
        }
      }

      // [ขั้นตอน 5] บันทึกอัปเดตเอกสาร + สร้าง log และ tracking ใน Transaction เดียว
      const assignerCode = req.user.username;
      const extypeVal = toIntOrNull(docex.extype);
      const isMd = targets.some((t) => t.roleId === 4);

      const logAndTrackingCreates = targets.flatMap((target) => [
        prisma.docexLog.create({
          data: {
            docexId: docIdNum,
            assignerCode,
            receiverCode: target.receiverCode,
            rankId: target.rankId,
            roleId: target.roleId,
            positionId: target.positionId,
            docstatusId: docStatusNum,
            extype: extypeVal,
            description,
            departmentId: target.departmentId,
            divisionId: target.divisionId,
            officeId: target.officeId,
            unitId: target.unitId,
            subunitId: target.subunitId,
            departmentactive: target.departmentactive,
          },
        }),
        prisma.docexTracking.create({
          data: {
            docexId: docIdNum,
            assignerCode,
            receiverCode: target.receiverCode,
            docstatusId: docStatusNum,
            extype: extypeVal,
            description,
            departmentactive: target.departmentactive,
          },
        }),
      ]);

      const results = await prisma.$transaction([
        prisma.docExternal.update({
          where: { id: docIdNum },
          data: {
            assignto: 1,
            ...(isMd ? { md: true } : {}),
          },
        }),
        ...logAndTrackingCreates,
      ]);

      // ไฟล์ไม่ได้ถูกเก็บใน assign จึงลบทิ้งหากมีการส่งไฟล์มาเพื่อไม่ให้ค้างบน Disk
      cleanupFile(req.file);

      return res.status(201).json({
        message: "ມອບໝາຍເອກະສານສຳເລັດ",
        data: results,
      });
    } catch (error) {
      cleanupFile(req.file);
      console.error("Error assigning document:", error);
      return res
        .status(500)
        .json({ message: "Server Error", error: error.message });
    }
  });
};
