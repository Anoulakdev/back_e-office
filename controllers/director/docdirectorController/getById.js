const moment = require("moment-timezone");
const prisma = require("../../../prisma/prisma");

const formatDate = (date) =>
  date ? moment(date).tz("Asia/Vientiane").format() : null;

module.exports = async (req, res) => {
  try {
    const idNum = Number(req.params.docdirectorId);
    if (!req.params.docdirectorId || !Number.isInteger(idNum) || idNum <= 0) {
      return res.status(400).json({ message: "Invalid docdirectorId" });
    }

    const docdt = await prisma.docDirector.findUnique({
      where: { id: idNum },
      include: {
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
                department: true,
                division: true,
                position: true,
              },
            },
          },
        },
        docdtlogs: {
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

    if (!docdt) {
      return res.status(404).json({ message: "document not found" });
    }

    return res.json({
      ...docdt,
      createdAt: formatDate(docdt.createdAt),
      updatedAt: formatDate(docdt.updatedAt),
    });
  } catch (err) {
    console.error("Error fetching docdirector:", err);
    return res.status(500).json({ message: "Server Error" });
  }
};
