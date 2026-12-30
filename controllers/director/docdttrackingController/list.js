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

    const where = {
      receiverCode: req.user.username,
    };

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

    const docdirectorWhere = {};

    if (doctypeId) {
      const doctypeIdNum = Number(doctypeId);
      if (Number.isInteger(doctypeIdNum) && doctypeIdNum > 0) {
        docdirectorWhere.doctypeId = doctypeIdNum;
      }
    }

    const trimmedSearch = typeof search === "string" ? search.trim() : "";
    if (trimmedSearch) {
      docdirectorWhere.OR = [
        { docdt_no: { contains: trimmedSearch, mode: "insensitive" } },
        { docdt_title: { contains: trimmedSearch, mode: "insensitive" } },
      ];
    }

    if (Object.keys(docdirectorWhere).length > 0) {
      where.docdirector = docdirectorWhere;
    }

    const [doctrackings, total] = await Promise.all([
      prisma.docdtTracking.findMany({
        where,
        skip,
        take,
        include: {
          docstatus: true,
          docdirector: {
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
                      officeId: true,
                      unitId: true,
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
                },
              },
            },
          },
        },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      }),
      prisma.docdtTracking.count({ where }),
    ]);

    // Format dates
    const formattedDocs = doctrackings.map((doc) => ({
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

    return res.status(200).json({
      total,
      page: pageNumber,
      limit: pageSize,
      totalPages: Math.ceil(total / pageSize),
      formattedDocs,
    });
  } catch (err) {
    console.log(err);
    return res.status(500).json({ message: "Server Error" });
  }
};
