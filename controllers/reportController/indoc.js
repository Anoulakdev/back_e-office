const prisma = require("../../prisma/prisma");

const ALLOWED_ROLES = [2, 6, 7, 8];

const toPositiveInt = (val) => {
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
  return Number.isInteger(num) && num > 0 ? num : null;
};

// แปลง doctypeId รองรับทั้งค่าเดียว (1) และหลายค่า ([1,2], "1,2", array)
const parseIdFilter = (raw) => {
  if (
    raw === undefined ||
    raw === null ||
    raw === "" ||
    raw === "null" ||
    raw === "undefined"
  ) {
    return undefined;
  }

  let tokens = [];
  if (Array.isArray(raw)) {
    tokens = raw.flatMap((v) => String(v).split(","));
  } else {
    const str = String(raw).trim();
    if (!str) return undefined;
    if (str.startsWith("[") && str.endsWith("]")) {
      try {
        const parsed = JSON.parse(str);
        tokens = Array.isArray(parsed) ? parsed : [parsed];
      } catch {
        tokens = str.slice(1, -1).split(",");
      }
    } else {
      tokens = str.split(",");
    }
  }

  const ids = [
    ...new Set(
      tokens
        .map((v) => Number(String(v).trim()))
        .filter((n) => Number.isInteger(n) && n > 0),
    ),
  ];

  if (ids.length === 1) return ids[0];
  if (ids.length > 1) return { in: ids };
  return undefined;
};

// นับจำนวนเอกสาร (ไม่ซ้ำ) โดยอิงจากวันที่เอกสารเข้ามาหาหน่วยงานเป็นครั้งแรก (MIN(createdAt))
const countFirstIncomingDocs = async (
  model,
  docKey,
  relationKey,
  baseWhere,
  doctypeFilter,
  dateRange,
) => {
  const where = {
    ...baseWhere,
    ...(doctypeFilter !== undefined && {
      [relationKey]: { doctypeId: doctypeFilter },
    }),
  };

  const groups = await model.groupBy({
    by: [docKey],
    where,
    ...(dateRange
      ? {
          having: {
            createdAt: {
              _min: {
                gte: dateRange.gte,
                lte: dateRange.lte,
              },
            },
          },
        }
      : {}),
  });

  return groups.length;
};

module.exports = async (req, res) => {
  try {
    const user = req.user;
    const roleId = toPositiveInt(user?.roleId);

    // อนุญาตเฉพาะ user.roleId = 2, 6, 7, 8 เท่านั้น
    if (!roleId || !ALLOWED_ROLES.includes(roleId)) {
      return res.status(403).json({
        message: "ທ່ານບໍ່ມີສິດເຂົ້າເຖິງລາຍງານນີ້",
      });
    }

    const baseWhere = { roleId };

    if (roleId === 2) {
      // roleId = 2 (ຫ້ອງການໄຟຟ້າລາວ) มี rankId เป็น null จึงไม่กรอง rankId และไม่จำกัดฝ่าย
    } else {
      baseWhere.rankId = 1;

      if (roleId === 6) {
        const departmentId = toPositiveInt(
          user?.employee?.departmentId ?? user?.departmentId,
        );
        if (!departmentId) {
          return res.json({
            Externals: 0,
            Internals: 0,
            Directors: 0,
            total: 0,
          });
        }
        baseWhere.departmentId = departmentId;
      } else if (roleId === 7) {
        const divisionId = toPositiveInt(
          user?.employee?.divisionId ?? user?.divisionId,
        );
        if (!divisionId) {
          return res.json({
            Externals: 0,
            Internals: 0,
            Directors: 0,
            total: 0,
          });
        }
        baseWhere.divisionId = divisionId;
      } else if (roleId === 8) {
        const officeId = toPositiveInt(
          user?.employee?.officeId ?? user?.officeId,
        );
        if (!officeId) {
          return res.json({
            Externals: 0,
            Internals: 0,
            Directors: 0,
            total: 0,
          });
        }
        baseWhere.officeId = officeId;
      }
    }

    const { selectDateStart, selectDateEnd } = req.query || {};
    const rawDoctypeId = req.query?.doctypeId ?? req.query?.["doctypeId[]"];
    const doctypeFilter = parseIdFilter(rawDoctypeId);

    let dateRange = null;
    if (selectDateStart && selectDateEnd) {
      const startDate = new Date(`${selectDateStart}T00:00:00+07:00`);
      const endDate = new Date(`${selectDateEnd}T23:59:59+07:00`);

      if (
        !Number.isNaN(startDate.getTime()) &&
        !Number.isNaN(endDate.getTime())
      ) {
        dateRange = { gte: startDate, lte: endDate };
      }
    }

    const [Externals, Internals, Directors] = await Promise.all([
      countFirstIncomingDocs(
        prisma.docexLog,
        "docexId",
        "docexternal",
        baseWhere,
        doctypeFilter,
        dateRange,
      ),
      countFirstIncomingDocs(
        prisma.docinLog,
        "docinId",
        "docinternal",
        baseWhere,
        doctypeFilter,
        dateRange,
      ),
      countFirstIncomingDocs(
        prisma.docdtLog,
        "docdtId",
        "docdirector",
        baseWhere,
        doctypeFilter,
        dateRange,
      ),
    ]);

    return res.json({
      Externals,
      Internals,
      Directors,
      total: Externals + Internals + Directors,
    });
  } catch (err) {
    console.error("Error generating indoc1 report:", err);
    return res.status(500).json({ message: "Server Error" });
  }
};
