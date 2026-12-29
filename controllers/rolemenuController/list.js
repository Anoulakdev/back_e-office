const prisma = require("../../prisma/prisma");

module.exports = async (req, res) => {
  try {
    const rawRoleId = req.query?.roleId;
    const where = {};

    if (
      rawRoleId !== undefined &&
      rawRoleId !== "" &&
      rawRoleId !== "null" &&
      rawRoleId !== "undefined"
    ) {
      const roleIdNum = Number(rawRoleId);
      if (!Number.isInteger(roleIdNum) || roleIdNum <= 0) {
        return res.status(400).json({ message: "Invalid roleId" });
      }
      where.roleId = roleIdNum;
    }

    const rolemenus = await prisma.roleMenu.findMany({
      where,
      orderBy: { id: "asc" },
      include: {
        permissions: {
          orderBy: { id: "asc" },
          take: 1,
        },
      },
    });

    const formattedRoleMenus = rolemenus.map((rolemenu) => ({
      ...rolemenu,
      permissions: rolemenu.permissions[0] || {},
    }));

    return res.json(formattedRoleMenus);
  } catch (err) {
    console.error("Error listing rolemenus:", err);
    return res.status(500).json({ message: "Server Error" });
  }
};
