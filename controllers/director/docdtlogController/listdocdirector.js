const prisma = require("../../../prisma/prisma");
const moment = require("moment-timezone");

const DOCDT_LOG_INCLUDE = {
  docdirector: {
    include: {
      docdtlogs: {
        select: {
          docstatus: true,
          assigner: {
            select: {
              username: true,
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
              username: true,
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
    const docdirectorWhere = {};

    const trimmedSearch = typeof search === "string" ? search.trim() : "";
    if (trimmedSearch) {
      docdirectorWhere.OR = [
        { docdt_no: { contains: trimmedSearch, mode: "insensitive" } },
        { docdt_title: { contains: trimmedSearch, mode: "insensitive" } },
      ];
    }

    if (selectDateStart && selectDateEnd) {
      const startDate = new Date(`${selectDateStart}T00:00:00+07:00`);
      const endDate = new Date(`${selectDateEnd}T23:59:59+07:00`);

      if (
        !Number.isNaN(startDate.getTime()) &&
        !Number.isNaN(endDate.getTime())
      ) {
        docdirectorWhere.createdAt = {
          gte: startDate,
          lte: endDate,
        };
      }
    }

    const closureFilter = parseClosureStatusFilter(closureStatusId);
    if (closureFilter !== undefined) {
      docdirectorWhere.closureStatusId = closureFilter;
    }

    if (Object.keys(docdirectorWhere).length > 0) {
      where.docdirector = docdirectorWhere;
    }

    // ค้นหา tracking ที่ยังค้างอยู่ (สถานะ 1, 2) เพื่อตัดออกจากหน้าประวัติ
    const existingTrackings = await prisma.docdtTracking.findMany({
      where: {
        receiverCode: req.user.username,
        OR: [{ docstatusId: 1 }, { docstatusId: 2 }],
      },
      select: { docdtId: true, receiverCode: true, docstatusId: true },
    });

    const logIdsToExclude = [];
    if (existingTrackings.length > 0) {
      const matchedLogs = await prisma.docdtLog.findMany({
        where: {
          OR: existingTrackings.map((t) => ({
            docdtId: t.docdtId,
            receiverCode: t.receiverCode,
            docstatusId: t.docstatusId,
          })),
        },
        select: {
          id: true,
          docdtId: true,
          receiverCode: true,
          docstatusId: true,
        },
        orderBy: { id: "asc" },
      });

      const seen = new Set();
      for (const log of matchedLogs) {
        const key = `${log.docdtId}|${log.receiverCode}|${log.docstatusId}`;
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

    const [docdtlogs, distinctGroups] = await Promise.all([
      prisma.docdtLog.findMany({
        where: finalWhere,
        orderBy: { id: "desc" },
        distinct: ["docdtId"],
        skip,
        take,
        include: DOCDT_LOG_INCLUDE,
      }),
      prisma.docdtLog.groupBy({
        by: ["docdtId"],
        where: finalWhere,
      }),
    ]);

    const total = distinctGroups.length;

    const formattedDocs = docdtlogs.map((doc) => ({
      ...doc,
      createdAt: moment(doc.createdAt).tz("Asia/Vientiane").format(),
      updatedAt: moment(doc.updatedAt).tz("Asia/Vientiane").format(),
      docdirector: doc.docdirector
        ? {
            ...doc.docdirector,
            createdAt: moment(doc.docdirector.createdAt)
              .tz("Asia/Vientiane")
              .format(),
            updatedAt: moment(doc.docdirector.updatedAt)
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
