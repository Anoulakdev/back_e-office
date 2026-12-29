const prisma = require("../../../prisma/prisma");
const moment = require("moment-timezone");

module.exports = async (req, res) => {
  try {
    const { doctrackingId } = req.params;
    const idNum = Number(doctrackingId);

    if (!doctrackingId || Number.isNaN(idNum)) {
      return res.status(400).json({ message: "Invalid doctrackingId" });
    }

    const doctrackings = await prisma.docinTracking.findUnique({
      where: {
        id: idNum,
      },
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
              },
            },
          },
        },
      },
    });

    if (!doctrackings) {
      return res.status(404).json({ message: "Document tracking not found" });
    }

    // Format dates
    const formattedDoc = {
      ...doctrackings,
      createdAt: moment(doctrackings.createdAt)
        .tz("Asia/Vientiane")
        .format("YYYY-MM-DD HH:mm:ss"),
      updatedAt: moment(doctrackings.updatedAt)
        .tz("Asia/Vientiane")
        .format("YYYY-MM-DD HH:mm:ss"),
      docinternal: doctrackings.docinternal
        ? {
            ...doctrackings.docinternal,
            createdAt: moment(doctrackings.docinternal.createdAt)
              .tz("Asia/Vientiane")
              .format("YYYY-MM-DD HH:mm:ss"),
            updatedAt: moment(doctrackings.docinternal.updatedAt)
              .tz("Asia/Vientiane")
              .format("YYYY-MM-DD HH:mm:ss"),
          }
        : null,
    };

    return res.status(200).json(formattedDoc);
  } catch (err) {
    console.error("Error fetching document tracking:", err);
    return res.status(500).json({ message: "Server Error" });
  }
};
