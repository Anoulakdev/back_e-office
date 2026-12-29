const prisma = require("../../prisma/prisma");

module.exports = async (req, res) => {
  try {
    const outsiderIdNum = Number(req.params.outsiderId);
    if (
      !req.params.outsiderId ||
      !Number.isInteger(outsiderIdNum) ||
      outsiderIdNum <= 0
    ) {
      return res.status(400).json({ message: "Invalid outsiderId" });
    }

    const outsider = await prisma.outsider.findUnique({
      where: { id: outsiderIdNum },
    });

    if (!outsider) {
      return res.status(404).json({ message: "outsider not found" });
    }

    return res.json(outsider);
  } catch (err) {
    console.error("Error fetching outsider:", err);
    return res.status(500).json({ message: "Server Error" });
  }
};
