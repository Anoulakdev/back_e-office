const prisma = require("../../../prisma/prisma");
const moment = require("moment-timezone");

const DOCEX_LOG_INCLUDE = {
  docexternal: {
    include: {
      docexlogs: {
        select: {
          docstatus: true,
          assigner: {
            select: {
              employee: {
                select: {
                  first_name: true,
                  last_name: true,
                  gender: true,
                  tel: true,
                  position: true,
                },
              },
            },
          },
          receiver: {
            select: {
              employee: {
                select: {
                  first_name: true,
                  last_name: true,
                  gender: true,
                  tel: true,
                  position: true,
                },
              },
            },
          },
        },
        take: 1,
        orderBy: { createdAt: "desc" },
      },
      priority: true,
      doctype: true,
      closureStatus: true,
      outsider: true,
      creator: {
        select: {
          username: true,
          employee: {
            select: {
              first_name: true,
              last_name: true,
              emp_code: true,
              gender: true,
              tel: true,
              email: true,
              department: true,
              division: true,
            },
          },
        },
      },
    },
  },
};

// แปลง closureStatusId รองรับทั้งค่าเดียว (1), หลายค่า ([1,2], "1,2", array) และ "null"
const parseClosureStatusFilter = (raw) => {
  if (raw === undefined || raw === null || raw === "") return undefined;
  if (raw === "null") return null;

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

module.exports = async (req, res) => {
  try {
    const {
      search,
      selectDateStart,
      selectDateEnd,
      page = 1,
      limit = 10,
    } = req.query;
    const closureStatusId =
      req.query.closureStatusId ?? req.query["closureStatusId[]"];

    const pageNumber = Math.max(1, parseInt(page, 10) || 1);
    const pageSize = Math.min(100, Math.max(1, parseInt(limit, 10) || 10));
    const skip = (pageNumber - 1) * pageSize;
    const take = pageSize;

    const where = {};
    const docexternalWhere = {};

    const trimmedSearch = typeof search === "string" ? search.trim() : "";
    if (trimmedSearch) {
      docexternalWhere.OR = [
        { docex_no: { contains: trimmedSearch, mode: "insensitive" } },
        { docex_title: { contains: trimmedSearch, mode: "insensitive" } },
      ];
    }

    if (selectDateStart && selectDateEnd) {
      const startDate = new Date(`${selectDateStart}T00:00:00+07:00`);
      const endDate = new Date(`${selectDateEnd}T23:59:59+07:00`);

      if (
        !Number.isNaN(startDate.getTime()) &&
        !Number.isNaN(endDate.getTime())
      ) {
        docexternalWhere.createdAt = {
          gte: startDate,
          lte: endDate,
        };
      }
    }

    const closureFilter = parseClosureStatusFilter(closureStatusId);
    if (closureFilter !== undefined) {
      docexternalWhere.closureStatusId = closureFilter;
    }

    if (Object.keys(docexternalWhere).length > 0) {
      where.docexternal = docexternalWhere;
    }

    // ค้นหา tracking ที่ยังค้างอยู่ (สถานะ 1, 2, 10) เพื่อตัดออกจากหน้าประวัติ
    const isRoleId2 = req.user.roleId === 2;
    const trackingWhere = isRoleId2
      ? {
          receiver: { roleId: 2 },
          docstatusId: { in: [1, 2, 10] },
        }
      : {
          receiverCode: req.user.username,
          docstatusId: { in: [1, 2, 10] },
        };

    const existingTrackings = await prisma.docexTracking.findMany({
      where: trackingWhere,
      select: {
        docexId: true,
        receiverCode: true,
        docstatusId: true,
      },
    });

    const logIdsToExclude = [];
    if (existingTrackings.length > 0) {
      const matchedLogs = await prisma.docexLog.findMany({
        where: {
          OR: existingTrackings.map((t) => ({
            docexId: t.docexId,
            receiverCode: t.receiverCode,
            docstatusId: t.docstatusId,
          })),
        },
        select: {
          id: true,
          docexId: true,
          receiverCode: true,
          docstatusId: true,
        },
        orderBy: { id: "asc" },
      });

      const seen = new Set();
      for (const log of matchedLogs) {
        const key = `${log.docexId}|${log.receiverCode}|${log.docstatusId}`;
        if (!seen.has(key)) {
          seen.add(key);
          logIdsToExclude.push(log.id);
        }
      }
    }

    const idFilter = logIdsToExclude.length
      ? { id: { notIn: logIdsToExclude } }
      : {};

    // กำหนดเงื่อนไข where ตาม roleId
    let roleWhere = null;
    switch (req.user.roleId) {
      case 2:
        roleWhere = { roleId: req.user.roleId };
        break;
      case 4:
        roleWhere = { rankId: req.user.rankId, roleId: req.user.roleId };
        break;
      case 6:
        roleWhere = {
          docstatusId: { not: 4 },
          roleId: req.user.roleId,
          departmentId: req.user.employee?.departmentId,
          rankId: req.user.rankId,
        };
        break;
      case 7:
        roleWhere = {
          rankId: req.user.rankId,
          roleId: req.user.roleId,
          divisionId: req.user.employee?.divisionId,
        };
        break;
      case 8:
        roleWhere = {
          rankId: req.user.rankId,
          roleId: req.user.roleId,
          officeId: req.user.employee?.officeId,
        };
        break;
      case 9:
        roleWhere = {
          rankId: req.user.rankId,
          roleId: req.user.roleId,
          unitId: req.user.employee?.unitId,
        };
        break;
      case 10:
      case 11:
        roleWhere = { receiverCode: req.user.username };
        break;
    }

    if (!roleWhere) {
      return res.json({
        total: 0,
        page: pageNumber,
        limit: pageSize,
        totalPages: 0,
        formattedDocs: [],
      });
    }

    const finalWhere = { ...where, ...idFilter, ...roleWhere };

    const [docexlogs, distinctGroups] = await Promise.all([
      prisma.docexLog.findMany({
        where: finalWhere,
        orderBy: { id: "desc" },
        distinct: ["docexId"],
        skip,
        take,
        include: DOCEX_LOG_INCLUDE,
      }),
      prisma.docexLog.groupBy({
        by: ["docexId"],
        where: finalWhere,
      }),
    ]);

    const total = distinctGroups.length;

    // แปลงเวลาเป็น Asia/Vientiane
    const formattedDocs = docexlogs.map((doc) => ({
      ...doc,
      createdAt: moment(doc.createdAt).tz("Asia/Vientiane").format(),
      updatedAt: moment(doc.updatedAt).tz("Asia/Vientiane").format(),
      docexternal: doc.docexternal
        ? {
            ...doc.docexternal,
            createdAt: moment(doc.docexternal.createdAt)
              .tz("Asia/Vientiane")
              .format(),
            updatedAt: moment(doc.docexternal.updatedAt)
              .tz("Asia/Vientiane")
              .format(),
          }
        : null,
    }));

    return res.json({
      total,
      page: pageNumber,
      limit: pageSize,
      totalPages: Math.ceil(total / pageSize),
      formattedDocs,
    });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ message: "Server Error" });
  }
};
