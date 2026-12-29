const prisma = require("../../../prisma/prisma");

const TRACKING_INCLUDE = {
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
};

module.exports = async (req, res) => {
  try {
    const { docinId, docstatusId } = req.query;

    const docinIdNum = Number(docinId);
    const docstatusIdNum = Number(docstatusId);

    if (
      !docinId ||
      !docstatusId ||
      Number.isNaN(docinIdNum) ||
      Number.isNaN(docstatusIdNum)
    ) {
      return res
        .status(400)
        .json({ message: "Invalid docinId or docstatusId" });
    }

    const isRole2 = req.user.roleId === 2;

    const trackingWhere = isRole2
      ? {
          docinId: docinIdNum,
          docstatusId: docstatusIdNum,
          receiver: { roleId: 2 },
        }
      : {
          docinId: docinIdNum,
          docstatusId: docstatusIdNum,
          receiverCode: req.user.username,
        };

    const logWhere = isRole2
      ? {
          docinId: docinIdNum,
          docstatusId: docstatusIdNum,
          roleId: 2,
        }
      : {
          docinId: docinIdNum,
          docstatusId: docstatusIdNum,
          receiverCode: req.user.username,
        };

    const [docintrackings, docinlogs] = await Promise.all([
      prisma.docinTracking.findFirst({
        where: trackingWhere,
        orderBy: { createdAt: "desc" },
        select: { id: true },
      }),
      prisma.docinLog.findFirst({
        where: logWhere,
        orderBy: { createdAt: "desc" },
        select: { id: true },
      }),
    ]);

    const [updatedTracking, updatedLog] = await Promise.all([
      docintrackings
        ? prisma.docinTracking.update({
            where: { id: docintrackings.id },
            data: { viewed: true },
            include: TRACKING_INCLUDE,
          })
        : Promise.resolve(null),
      docinlogs
        ? prisma.docinLog.update({
            where: { id: docinlogs.id },
            data: { viewed: true },
          })
        : Promise.resolve(null),
    ]);

    return res.json({
      message: "Update successful!",
      tracking: updatedTracking,
      log: updatedLog,
    });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ message: "Server Error" });
  }
};
