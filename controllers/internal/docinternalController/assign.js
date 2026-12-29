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

const upload = multer({ storage }).single("docin_file");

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

// แปลงค่า ID ให้ปลอดภัย ป้องกัน Number(null) เป็น 0 หรือ NaN
const toId = (val) => {
  if (
    val === null ||
    val === undefined ||
    val === "" ||
    val === "null" ||
    val === "undefined"
  ) {
    return null;
  }
  const num = Number(val);
  return Number.isNaN(num) || num <= 0 ? null : num;
};

// รองรับทั้งค่าเดี่ยว (String), JSON array string, และ Array พร้อมตัดค่าซ้ำ
const parseArray = (val) => {
  if (val === undefined || val === null || val === "") return [];
  let rawList = [];
  if (Array.isArray(val)) {
    rawList = val;
  } else if (typeof val === "string") {
    try {
      const parsed = JSON.parse(val);
      rawList = Array.isArray(parsed) ? parsed : [val];
    } catch {
      rawList = [val];
    }
  } else {
    rawList = [val];
  }
  return [...new Set(rawList.map((item) => String(item).trim()).filter(Boolean))];
};

// แปลงรายการ ID หน่วยงานพร้อมกำหนดค่า active (1 หรือ 2) และกัน ID ซ้ำ
const buildOrgItems = (ids1, ids2, activeKey) => {
  const seen = new Set();
  const items = [];

  const append = (rawIds, activeValue) => {
    for (const raw of parseArray(rawIds)) {
      const id = toId(raw);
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
        docinId,
        receiverCode,
        departmentId1,
        departmentId2,
        divisionId1,
        divisionId2,
        officeId1,
        officeId2,
        docstatusId,
        description,
      } = req.body;

      const docIdNum = toId(docinId);
      if (!docIdNum) {
        cleanupFile(req.file);
        return res.status(400).json({ message: "docinId is required" });
      }

      const docStatusNum = toId(docstatusId);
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
      const officeItems = buildOrgItems(officeId1, officeId2, "officeactive");

      if (
        !receiverCodes.length &&
        !departmentItems.length &&
        !divisionItems.length &&
        !officeItems.length
      ) {
        cleanupFile(req.file);
        return res.status(400).json({
          message: "ຂໍ້ມູນມີການຜິດພາດ",
          error: "Invalid payload: no matching assignment condition found",
        });
      }

      // [ขั้นตอน 2] ดึงข้อมูลเอกสาร, ผู้รับตรง และหัวหน้าหน่วยงานทุกะดับพร้อมกันแบบขนาน
      const [docin, fetchedUsers, deptResult, divResult, officeResult] =
        await Promise.all([
          prisma.docInternal.findUnique({
            where: { id: docIdNum },
            select: { id: true },
          }),
          receiverCodes.length
            ? prisma.user.findMany({
                where: {
                  OR: [
                    { username: { in: receiverCodes } },
                    { employee: { emp_code: { in: receiverCodes } } },
                  ],
                },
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
          resolveOrgHeads({
            model: "office",
            nameField: "office_name",
            label: "ຫ້ອງການ",
            roleId: 8,
            items: officeItems,
            activeKey: "officeactive",
          }),
        ]);

      if (!docin) {
        cleanupFile(req.file);
        return res
          .status(404)
          .json({ message: "Document not found with the provided docinId" });
      }

      for (const result of [deptResult, divResult, officeResult]) {
        if (result.error) {
          cleanupFile(req.file);
          return res
            .status(result.error.status)
            .json({ message: result.error.message });
        }
      }

      // [ขั้นตอน 3] รวบรวมรายชื่อผู้รับปลายทาง (targets) พร้อมตัดผู้รับซ้ำระหว่าง receiverCode กับหัวหน้าหน่วยงาน
      const targets = [];
      const addedCodes = new Set();

      const userByUsername = new Map();
      const userByEmpCode = new Map();
      for (const u of fetchedUsers) {
        if (u.username) userByUsername.set(u.username, u);
        if (u.employee?.emp_code) userByEmpCode.set(u.employee.emp_code, u);
      }

      const addTargetIfUnique = (codesToCheck, targetData) => {
        const normalized = codesToCheck
          .map((c) => String(c || "").trim())
          .filter(Boolean);
        if (normalized.some((c) => addedCodes.has(c))) return;
        for (const c of normalized) addedCodes.add(c);
        targets.push(targetData);
      };

      // 3.1 ผู้รับที่ระบุโดยตรงผ่าน receiverCode
      for (const code of receiverCodes) {
        const user = userByUsername.get(code) || userByEmpCode.get(code);
        if (!user) {
          cleanupFile(req.file);
          return res.status(404).json({
            message: `ບໍ່ພົບເຫັນພະນັກງານ: ${code}`,
          });
        }

        addTargetIfUnique([user.username, user.employee?.emp_code], {
          receiverCode: user.username,
          rankId: toId(user.rankId),
          roleId: toId(user.roleId),
          positionId: toId(user.employee?.posId),
          departmentId: toId(user.employee?.departmentId),
          divisionId: toId(user.employee?.divisionId),
          officeId: toId(user.employee?.officeId),
          unitId: toId(user.employee?.unitId),
          subunitId: toId(user.employee?.subunitId),
          departmentactive: null,
          divisionactive: null,
          officeactive: null,
        });
      }

      // 3.2 หัวหน้าฝ่าย (departmentId1 / departmentId2)
      for (const { orgId, activeValue, employee, user } of deptResult.heads) {
        const targetCode = user.username || employee.emp_code;
        addTargetIfUnique([targetCode, employee.emp_code], {
          receiverCode: targetCode,
          rankId: toId(user.rankId),
          roleId: toId(user.roleId),
          positionId: toId(employee.posId),
          departmentId: toId(employee.departmentId) ?? orgId,
          divisionId: toId(employee.divisionId),
          officeId: toId(employee.officeId),
          unitId: toId(employee.unitId),
          subunitId: toId(employee.subunitId),
          departmentactive: activeValue,
          divisionactive: null,
          officeactive: null,
        });
      }

      // 3.3 หัวหน้าแผนก (divisionId1 / divisionId2)
      for (const { orgId, activeValue, employee, user } of divResult.heads) {
        const targetCode = user.username || employee.emp_code;
        addTargetIfUnique([targetCode, employee.emp_code], {
          receiverCode: targetCode,
          rankId: toId(user.rankId),
          roleId: toId(user.roleId),
          positionId: toId(employee.posId),
          departmentId: toId(employee.departmentId),
          divisionId: toId(employee.divisionId) ?? orgId,
          officeId: toId(employee.officeId),
          unitId: toId(employee.unitId),
          subunitId: toId(employee.subunitId),
          departmentactive: null,
          divisionactive: activeValue,
          officeactive: null,
        });
      }

      // 3.4 หัวหน้าห้องการ (officeId1 / officeId2)
      for (const { orgId, activeValue, employee, user } of officeResult.heads) {
        const targetCode = user.username || employee.emp_code;
        addTargetIfUnique([targetCode, employee.emp_code], {
          receiverCode: targetCode,
          rankId: toId(user.rankId),
          roleId: toId(user.roleId),
          positionId: toId(employee.posId),
          departmentId: toId(employee.departmentId),
          divisionId: toId(employee.divisionId),
          officeId: toId(employee.officeId) ?? orgId,
          unitId: toId(employee.unitId),
          subunitId: toId(employee.subunitId),
          departmentactive: null,
          divisionactive: null,
          officeactive: activeValue,
        });
      }

      // [ขั้นตอน 4] ป้องกันการมอบหมายซ้ำใน docinTracking เมื่อสถานะเป็น 1 หรือ 2
      if ([1, 2].includes(docStatusNum) && targets.length > 0) {
        const existingTracking = await prisma.docinTracking.findFirst({
          where: {
            docinId: docIdNum,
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

      // [ขั้นตอน 5] อัปเดตสถานะเอกสาร + สร้าง docinLog และ docinTracking ใน Transaction เดียว
      const assignerCode = req.user.username;
      const logAndTrackingCreates = targets.flatMap((target) => [
        prisma.docinLog.create({
          data: {
            docinId: docIdNum,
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
            officeactive: target.officeactive,
          },
        }),
        prisma.docinTracking.create({
          data: {
            docinId: docIdNum,
            assignerCode,
            receiverCode: target.receiverCode,
            docstatusId: docStatusNum,
            description,
            departmentactive: target.departmentactive,
            divisionactive: target.divisionactive,
            officeactive: target.officeactive,
          },
        }),
      ]);

      const results = await prisma.$transaction([
        prisma.docInternal.update({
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
