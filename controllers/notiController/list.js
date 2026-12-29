const prisma = require("../../prisma/prisma");
const moment = require("moment-timezone");

const MAX_LIMIT = 200;

const parseLimit = (rawLimit) => {
  if (rawLimit === undefined || rawLimit === null || rawLimit === "") {
    return null;
  }
  const num = Number(rawLimit);
  if (!Number.isInteger(num) || num <= 0) {
    return null;
  }
  return Math.min(num, MAX_LIMIT);
};

const formatDate = (date) =>
  date ? moment(date).tz("Asia/Vientiane").format() : null;

const formatTracking = (list, docRelationKey) =>
  list.map((doc) => ({
    ...doc,
    createdAt: formatDate(doc.createdAt),
    updatedAt: formatDate(doc.updatedAt),
    [docRelationKey]: doc[docRelationKey]
      ? {
          ...doc[docRelationKey],
          createdAt: formatDate(doc[docRelationKey].createdAt),
          updatedAt: formatDate(doc[docRelationKey].updatedAt),
        }
      : null,
  }));

module.exports = async (req, res) => {
  try {
    const username =
      typeof req.user?.username === "string" ? req.user.username.trim() : "";

    if (!username) {
      return res.status(401).json({ message: "Unauthorized" });
    }

    const limit = parseLimit(req.query?.limit);
    const where = {
      receiverCode: username,
      viewed: false,
    };
    const orderBy = [{ createdAt: "desc" }, { id: "desc" }];
    const takeOption = limit ? { take: limit } : {};

    const docexFind = prisma.docexTracking.findMany({
      where,
      ...takeOption,
      include: {
        docstatus: true,
        docexternal: {
          include: {
            priority: true,
            doctype: true,
            outsider: true,
          },
        },
      },
      orderBy,
    });

    const docinFind = prisma.docinTracking.findMany({
      where,
      ...takeOption,
      include: {
        docstatus: true,
        docinternal: {
          include: {
            priority: true,
            doctype: true,
            fromDepartment: true,
            fromDivision: true,
          },
        },
      },
      orderBy,
    });

    const docdtFind = prisma.docdtTracking.findMany({
      where,
      ...takeOption,
      include: {
        docstatus: true,
        docdirector: {
          include: {
            priority: true,
            doctype: true,
          },
        },
      },
      orderBy,
    });

    let docexTrackings;
    let docinTrackings;
    let docdtTrackings;
    let docexCount;
    let docinCount;
    let docdtCount;

    if (limit) {
      // เมื่อจำกัดจำนวนรายการ ให้ดึง count จริงคู่กันแบบ Parallel เพื่อให้ตัวเลขแจ้งเตือนรวมถูกต้อง
      [
        docexCount,
        docexTrackings,
        docinCount,
        docinTrackings,
        docdtCount,
        docdtTrackings,
      ] = await Promise.all([
        prisma.docexTracking.count({ where }),
        docexFind,
        prisma.docinTracking.count({ where }),
        docinFind,
        prisma.docdtTracking.count({ where }),
        docdtFind,
      ]);
    } else {
      // ไม่จำกัดจำนวน: ยิงแค่ 3 query แล้วใช้ .length (ลด query 6 -> 3 และกัน count ไม่ตรงกับ data)
      [docexTrackings, docinTrackings, docdtTrackings] = await Promise.all([
        docexFind,
        docinFind,
        docdtFind,
      ]);
      docexCount = docexTrackings.length;
      docinCount = docinTrackings.length;
      docdtCount = docdtTrackings.length;
    }

    const formattedDocex = formatTracking(docexTrackings, "docexternal");
    const formattedDocin = formatTracking(docinTrackings, "docinternal");
    const formattedDocdt = formatTracking(docdtTrackings, "docdirector");

    return res.status(200).json({
      total: docexCount + docinCount + docdtCount,
      docexternal: {
        count: docexCount,
        data: formattedDocex,
      },
      docinternal: {
        count: docinCount,
        data: formattedDocin,
      },
      docdirector: {
        count: docdtCount,
        data: formattedDocdt,
      },
    });
  } catch (err) {
    console.error("Error listing notifications:", err);
    return res.status(500).json({ message: "Server Error" });
  }
};
