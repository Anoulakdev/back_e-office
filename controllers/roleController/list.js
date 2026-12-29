const prisma = require("../../prisma/prisma");

module.exports = async (req, res) => {
  try {
    const roles = await prisma.role.findMany({
      orderBy: [{ role_code: "asc" }, { id: "asc" }],
    });

    return res.json(roles);
  } catch (err) {
    console.error("Error listing roles:", err);
    return res.status(500).json({ message: "Server Error" });
  }
};
