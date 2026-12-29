const prisma = require("../../prisma/prisma");

module.exports = async (req, res) => {
  try {
    const rawName = req.body?.name;
    const name = typeof rawName === "string" ? rawName.trim() : "";

    if (!name || name.length > 255) {
      return res.status(400).json({ message: "name is required" });
    }

    const existing = await prisma.closureStatus.findFirst({
      where: { name: { equals: name, mode: "insensitive" } },
      select: { id: true },
    });

    if (existing) {
      return res.status(409).json({ message: "Closure status already exists" });
    }

    const newClosure = await prisma.closureStatus.create({
      data: { name },
    });

    return res.status(201).json({
      message: "Closure status created successfully!",
      data: newClosure,
    });
  } catch (err) {
    console.error("Server error:", err);
    return res.status(500).json({ message: "Server Error" });
  }
};
