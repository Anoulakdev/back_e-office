const prisma = require("../../prisma/prisma");

module.exports = async (req, res) => {
  try {
    const officeIdNum = Number(req.params.officeId);
    if (
      !req.params.officeId ||
      !Number.isInteger(officeIdNum) ||
      officeIdNum <= 0
    ) {
      return res.status(400).json({ message: "Invalid officeId" });
    }

    const office = await prisma.office.findUnique({
      where: { id: officeIdNum },
      include: { division: true },
    });

    if (!office) {
      return res.status(404).json({ message: "Office not found" });
    }

    return res.json(office);
  } catch (err) {
    console.error("Error fetching office:", err);
    return res.status(500).json({ message: "Server Error" });
  }
};
