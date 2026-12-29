const prisma = require("../../../prisma/prisma");

module.exports = async (req, res) => {
  try {
    const { docinId } = req.params;
    const docinIdNum = Number(docinId);

    if (!docinId || Number.isNaN(docinIdNum)) {
      return res.status(400).json({ message: "Invalid docinId" });
    }

    await prisma.docinTracking.deleteMany({
      where: {
        docinId: docinIdNum,
      },
    });

    return res
      .status(200)
      .json({ message: "docinTracking deleted successfully!" });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ message: "Server Error" });
  }
};
