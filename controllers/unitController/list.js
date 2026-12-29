const prisma = require("../../prisma/prisma");

const parseOptionalPositiveInt = (rawVal, fieldName) => {
  if (
    rawVal === undefined ||
    rawVal === null ||
    rawVal === "" ||
    rawVal === "null" ||
    rawVal === "undefined"
  ) {
    return { value: null };
  }
  const num = Number(rawVal);
  if (!Number.isInteger(num) || num <= 0) {
    return { error: `Invalid ${fieldName}` };
  }
  return { value: num };
};

module.exports = async (req, res) => {
  try {
    const where = {};

    const parsedDiv = parseOptionalPositiveInt(
      req.query?.divisionId,
      "divisionId",
    );
    if (parsedDiv.error) {
      return res.status(400).json({ message: parsedDiv.error });
    }
    if (parsedDiv.value !== null) {
      where.divisionId = parsedDiv.value;
    }

    const parsedOffice = parseOptionalPositiveInt(
      req.query?.officeId,
      "officeId",
    );
    if (parsedOffice.error) {
      return res.status(400).json({ message: parsedOffice.error });
    }
    if (parsedOffice.value !== null) {
      where.officeId = parsedOffice.value;
    }

    const units = await prisma.unit.findMany({
      where,
      include: {
        division: true,
        office: true,
      },
      orderBy: [{ unit_code: "asc" }, { id: "asc" }],
    });

    return res.json(units);
  } catch (err) {
    console.error("Error listing units:", err);
    return res.status(500).json({ message: "Server Error" });
  }
};
