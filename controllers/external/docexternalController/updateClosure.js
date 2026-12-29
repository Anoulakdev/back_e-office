const prisma = require("../../../prisma/prisma");

module.exports = async (req, res) => {
  try {
    const idNum = Number(req.params.docexternalId);
    if (!req.params.docexternalId || !Number.isInteger(idNum) || idNum <= 0) {
      return res.status(400).json({ message: "Invalid docexternalId" });
    }

    const rawStatusId = req.body?.closureStatusId;
    if (
      rawStatusId === undefined ||
      rawStatusId === null ||
      rawStatusId === ""
    ) {
      return res.status(400).json({ message: "closureStatusId is required" });
    }

    const statusId = Number(rawStatusId);
    if (!Number.isInteger(statusId) || statusId <= 0) {
      return res.status(400).json({ message: "Invalid closureStatusId" });
    }

    // อัปเดต closureStatusId และลบ tracking (กรณี statusId === 3) ใน Transaction เดียวกัน
    const updated = await prisma.$transaction(async (tx) => {
      const doc = await tx.docExternal.update({
        where: { id: idNum },
        data: { closureStatusId: statusId },
        include: { closureStatus: true },
      });

      if (statusId === 3) {
        await tx.docexTracking.deleteMany({
          where: { docexId: idNum },
        });
      }

      return doc;
    });

    return res.status(200).json({ message: "Update successful!", data: updated });
  } catch (err) {
    if (err.code === "P2025") {
      return res.status(404).json({ message: "Document not found" });
    }
    if (err.code === "P2003") {
      return res.status(400).json({ message: "Invalid closureStatusId" });
    }
    console.error("Error updating closure status:", err);
    return res.status(500).json({ message: "Server Error" });
  }
};
