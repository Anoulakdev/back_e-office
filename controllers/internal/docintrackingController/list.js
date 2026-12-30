const prisma = require("../../../prisma/prisma");
const moment = require("moment-timezone");

module.exports = async (req, res) => {
  try {
    const {
      search,
      selectDateStart,
      selectDateEnd,
      doctypeId,
      page = 1,
      limit = 10,
    } = req.query;

    const pageNumber = Math.max(1, parseInt(page, 10) || 1);
    const pageSize = Math.min(100, Math.max(1, parseInt(limit, 10) || 10));
    const skip = (pageNumber - 1) * pageSize;
    const take = pageSize;

    const where = {};

    if (selectDateStart && selectDateEnd) {
      const startDate = new Date(`${selectDateStart}T00:00:00+07:00`);
      const endDate = new Date(`${selectDateEnd}T23:59:59+07:00`);

      if (
        !Number.isNaN(startDate.getTime()) &&
        !Number.isNaN(endDate.getTime())
      ) {
        where.createdAt = {
          gte: startDate,
          lte: endDate,
        };
      }
    }

    if (req.user.roleId === 2) {
      where.receiver = {
        roleId: 2,
      };
    } else {
      where.receiverCode = req.user.username;
    }

    const docinternalWhere = {};

    if (doctypeId) {
      const doctypeIdNum = Number(doctypeId);
      if (Number.isInteger(doctypeIdNum) && doctypeIdNum > 0) {
        docinternalWhere.doctypeId = doctypeIdNum;
      }
    }

    const trimmedSearch = typeof search === "string" ? search.trim() : "";
    if (trimmedSearch) {
      docinternalWhere.OR = [
        { docin_no: { contains: trimmedSearch, mode: "insensitive" } },
        { docin_title: { contains: trimmedSearch, mode: "insensitive" } },
      ];
    }

    if (Object.keys(docinternalWhere).length > 0) {
      where.docinternal = docinternalWhere;
    }

    const [doctrackings, total] = await Promise.all([
      prisma.docinTracking.findMany({
        where,
        skip,
        take,
        include: {
          docstatus: true,
          docinternal: {
            include: {
              priority: true,
              doctype: true,
              creator: {
                select: {
                  username: true,
                  rankId: true,
                  roleId: true,
                  employee: {
                    select: {
                      first_name: true,
                      last_name: true,
                      emp_code: true,
                      status: true,
                      gender: true,
                      tel: true,
                      email: true,
                      empimg: true,
                      posId: true,
                      departmentId: true,
                      divisionId: true,
                      department: true,
                      division: true,
                      office: true,
                      unit: true,
                    },
                  },
                },
              },
            },
          },
          assigner: {
            select: {
              username: true,
              employee: {
                select: {
                  first_name: true,
                  last_name: true,
                  gender: true,
                  tel: true,
                  departmentId: true,
                  divisionId: true,
                  officeId: true,
                  unitId: true,
                },
              },
            },
          },
          receiver: {
            select: {
              username: true,
              roleId: true,
            },
          },
        },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      }),
      prisma.docinTracking.count({ where }),
    ]);

    // Format dates
    const formattedDocs = doctrackings.map((doc) => ({
      ...doc,
      createdAt: moment(doc.createdAt).tz("Asia/Vientiane").format(),
      updatedAt: moment(doc.updatedAt).tz("Asia/Vientiane").format(),
      docinternal: doc.docinternal
        ? {
            ...doc.docinternal,
            createdAt: moment(doc.docinternal.createdAt)
              .tz("Asia/Vientiane")
              .format(),
            updatedAt: moment(doc.docinternal.updatedAt)
              .tz("Asia/Vientiane")
              .format(),
          }
        : null,
    }));

    return res.status(200).json({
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
