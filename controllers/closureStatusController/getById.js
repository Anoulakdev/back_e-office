const prisma = require("../../prisma/prisma");

module.exports = async (req, res) => {
  try {
    const closureIdNum = Number(req.params.closureId);
    if (
      !req.params.closureId ||
      !Number.isInteger(closureIdNum) ||
      closureIdNum <= 0
    ) {
      return res.status(400).json({ message: "Invalid closureId" });
    }

    const closure = await prisma.closureStatus.findUnique({
      where: { id: closureIdNum },
    });

    if (!closure) {
      return res.status(404).json({ message: "Closure status not found" });
    }

    return res.json(closure);
  } catch (err) {
    console.error("Error fetching closure status:", err);
    return res.status(500).json({ message: "Server Error" });
  }
};
