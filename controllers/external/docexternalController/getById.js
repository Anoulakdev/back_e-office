const moment = require("moment-timezone");
const prisma = require("../../../prisma/prisma");

const formatDate = (date) =>
  date ? moment(date).tz("Asia/Vientiane").format() : null;

module.exports = async (req, res) => {
  try {
    const idNum = Number(req.params.docexternalId);
    if (!req.params.docexternalId || !Number.isInteger(idNum) || idNum <= 0) {
      return res.status(400).json({ message: "Invalid docexternalId" });
    }

    const docex = await prisma.docExternal.findUnique({
      where: { id: idNum },
      include: {
        priority: true,
        doctype: true,
        closureStatus: true,
        outsider: {
          include: {
            belongto: true,
          },
        },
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
                office: true,
                unit: true,
                position: true,
              },
            },
          },
        },
        docexlogs: {
          orderBy: [{ createdAt: "asc" }, { id: "asc" }],
          include: {
            docstatus: true,
            assigner: {
              select: {
                username: true,
                employee: {
                  select: {
                    first_name: true,
                    last_name: true,
                    gender: true,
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
                    position: true,
                  },
                },
              },
            },
          },
        },
      },
    });

    if (!docex) {
      return res.status(404).json({ message: "document not found" });
    }

    return res.json({
      ...docex,
      createdAt: formatDate(docex.createdAt),
      updatedAt: formatDate(docex.updatedAt),
    });
  } catch (err) {
    console.error("Error fetching docexternal:", err);
    return res.status(500).json({ message: "Server Error" });
  }
};
