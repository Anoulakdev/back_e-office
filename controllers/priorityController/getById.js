const prisma = require("../../prisma/prisma");

module.exports = async (req, res) => {
  try {
    const priorityIdNum = Number(req.params.priorityId);
    if (
      !req.params.priorityId ||
      !Number.isInteger(priorityIdNum) ||
      priorityIdNum <= 0
    ) {
      return res.status(400).json({ message: "Invalid priorityId" });
    }

    const priority = await prisma.priority.findUnique({
      where: { id: priorityIdNum },
    });

    if (!priority) {
      return res.status(404).json({ message: "priority not found" });
    }

    return res.json(priority);
  } catch (err) {
    console.error("Error fetching priority:", err);
    return res.status(500).json({ message: "Server Error" });
  }
};
