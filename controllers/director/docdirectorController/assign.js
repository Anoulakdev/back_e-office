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

const upload = multer({ storage }).single("docdt_file");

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
  if (val === undefined || val === null || val === "") return null;
  const num = Number(val);
  return Number.isNaN(num) ? null : num;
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

// แปลงรายการ ID พร้อมกำหนดค่า active (1 หรือ 2) และกัน ID ซ้ำ
const buildOrgItems = (ids1, ids2, activeKey) => {
  const seen = new Set();
  const items = [];

  const append = (rawIds, activeValue) => {
    for (const raw of parseArray(rawIds)) {
      const id = toIntOrNull(raw);
      if (id !== null && !seen.has(id)) {
        seen.add(id);
        items.push({ id, [activeKey]: activeValue });
      }
    }
  };

  append(ids1, 1);
  append(ids2, 2);
  return items;
};

// ดึงหัวหน้าหน่วยงานแบบ Batch Query (1 query ต่อระดับองค์กร) พร้อมกรอง user status = "A"
const resolveOrgHeads = async ({
  model,
  nameField,
  label,
  roleId,
  items,
  activeKey,
}) => {
  if (!items.length) return { heads: [], error: null };

  const ids = items.map((item) => item.id);
  const orgs = await prisma[model].findMany({
    where: { id: { in: ids } },
    select: {
      id: true,
      [nameField]: true,
      employees: {
        where: {
          user: { some: { roleId, status: "A" } },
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
            where: { roleId, status: "A" },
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

  const orgMap = new Map(orgs.map((o) => [o.id, o]));
  const heads = [];

  for (const item of items) {
    const org = orgMap.get(item.id);
    const orgName = org?.[nameField] || item.id;

    if (!org || !org.employees.length) {
      return {
        heads: [],
        error: {
          status: 404,
          message: `ບໍ່ພົບເຫັນພະນັກງານໃນ${label} ${orgName}`,
        },
      };
    }

    let matchedEmp = null;
    let matchedUser = null;

    for (const rankId of RANK_PRIORITY) {
      matchedEmp = org.employees.find((emp) => {
        const u = emp.user.find(
          (usr) => usr.rankId === rankId && usr.roleId === roleId,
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
          message: `ບໍ່ພົບເຫັນພະນັກງານທີ່ກົງກັນໃນ${label} ${orgName} ທີ່ມີລະດັບແລະບົດບາດທີ່ລະບຸ`,
        },
      };
    }

    heads.push({
      orgId: item.id,
      activeValue: item[activeKey],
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
        message: "ເກີດຂໍ້ຜິດພາດໃນລະຫວ່າງການອັບໂຫລດ.",
        error: err,
      });
    } else if (err) {
      return res.status(500).json({
        message: "ເກີດຂໍ້ຜິດພາດທີ່ບໍ່ຮູ້ຈັກໃນລະຫວ່າງການອັບໂຫລດ.",
        error: err,
      });
    }

    try {
      // [ขั้นตอน 1] ตรวจสอบและจัดเตรียมข้อมูลจาก req.body
      const {
        docdtId,
        receiverCode,
        departmentId1,
        departmentId2,
        divisionId1,
        divisionId2,
        docstatusId,
        description,
      } = req.body;

      const docIdNum = toIntOrNull(docdtId);
      if (!docIdNum) {
        cleanupFile(req.file);
        return res.status(400).json({ message: "ຕ້ອງປ້ອນ docdtId" });
      }

      const docStatusNum = toIntOrNull(docstatusId);
      const receiverCodes = parseArray(receiverCode);
      const departmentItems = buildOrgItems(
        departmentId1,
        departmentId2,
        "departmentactive",
      );
      const divisionItems = buildOrgItems(
        divisionId1,
        divisionId2,
        "divisionactive",
      );

      if (
        !receiverCodes.length &&
        !departmentItems.length &&
        !divisionItems.length
      ) {
        cleanupFile(req.file);
        return res.status(400).json({
          message: "ຂໍ້ມູນມີການຜິດພາດ",
          error: "Invalid payload: no matching assignment condition found",
        });
      }

      // [ขั้นตอน 2] ดึงข้อมูลเอกสาร, ผู้รับตรง, หัวหน้าฝ่าย และหัวหน้าแผนกพร้อมกันแบบขนาน
      const [docdt, fetchedUsers, deptResult, divResult] = await Promise.all([
        prisma.docDirector.findUnique({
          where: { id: docIdNum },
          select: { id: true },
        }),
        receiverCodes.length
          ? prisma.user.findMany({
              where: { username: { in: receiverCodes } },
              include: { employee: true },
            })
          : Promise.resolve([]),
        resolveOrgHeads({
          model: "department",
          nameField: "department_name",
          label: "ຝ່າຍ",
          roleId: 6,
          items: departmentItems,
          activeKey: "departmentactive",
        }),
        resolveOrgHeads({
          model: "division",
          nameField: "division_name",
          label: "ພະແນກ",
          roleId: 7,
          items: divisionItems,
          activeKey: "divisionactive",
        }),
      ]);

      if (!docdt) {
        cleanupFile(req.file);
        return res.status(404).json({ message: "Document not found" });
      }

      if (deptResult.error) {
        cleanupFile(req.file);
        return res
          .status(deptResult.error.status)
          .json({ message: deptResult.error.message });
      }

      if (divResult.error) {
        cleanupFile(req.file);
        return res
          .status(divResult.error.status)
          .json({ message: divResult.error.message });
      }

      // [ขั้นตอน 3] รวบรวมรายชื่อผู้รับปลายทาง (targets) พร้อมตัดผู้รับซ้ำระหว่าง receiverCode กับหัวหน้าหน่วยงาน
      const targets = [];
      const addedCodes = new Set();
      const userMap = new Map(fetchedUsers.map((u) => [u.username, u]));

      // 3.1 ผู้รับที่ระบุโดยตรงผ่าน receiverCode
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
          divisionactive: null,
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
          divisionactive: null,
        });
      }

      // 3.3 หัวหน้าแผนก (divisionId1 / divisionId2)
      for (const { orgId, activeValue, employee, user } of divResult.heads) {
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
          departmentId: toIntOrNull(employee.departmentId),
          divisionId: orgId,
          officeId: toIntOrNull(employee.officeId),
          unitId: toIntOrNull(employee.unitId),
          subunitId: toIntOrNull(employee.subunitId),
          departmentactive: null,
          divisionactive: activeValue,
        });
      }

      // [ขั้นตอน 4] ป้องกันการมอบหมายซ้ำใน docdtTracking เมื่อสถานะเป็น 1 หรือ 2
      if ([1, 2].includes(docStatusNum) && targets.length > 0) {
        const existingTracking = await prisma.docdtTracking.findFirst({
          where: {
            docdtId: docIdNum,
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

      // [ขั้นตอน 5] บันทึกอัปเดตสถานะเอกสาร + สร้าง log และ tracking ใน Transaction เดียว
      const assignerCode = req.user.username;
      const logAndTrackingCreates = targets.flatMap((target) => [
        prisma.docdtLog.create({
          data: {
            docdtId: docIdNum,
            assignerCode,
            receiverCode: target.receiverCode,
            rankId: target.rankId,
            roleId: target.roleId,
            positionId: target.positionId,
            docstatusId: docStatusNum,
            description,
            departmentId: target.departmentId,
            divisionId: target.divisionId,
            officeId: target.officeId,
            unitId: target.unitId,
            subunitId: target.subunitId,
            departmentactive: target.departmentactive,
            divisionactive: target.divisionactive,
          },
        }),
        prisma.docdtTracking.create({
          data: {
            docdtId: docIdNum,
            assignerCode,
            receiverCode: target.receiverCode,
            docstatusId: docStatusNum,
            description,
            departmentactive: target.departmentactive,
            divisionactive: target.divisionactive,
          },
        }),
      ]);

      const results = await prisma.$transaction([
        prisma.docDirector.update({
          where: { id: docIdNum },
          data: { assignto: 1 },
        }),
        ...logAndTrackingCreates,
      ]);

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
