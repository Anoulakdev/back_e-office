const prisma = require("../../prisma/prisma");

const VALID_GENDERS = new Set(["Male", "Female"]);

const parseOptionalPositiveInt = (val, fieldName) => {
  if (
    val === undefined ||
    val === null ||
    val === "" ||
    val === "null" ||
    val === "undefined"
  ) {
    return { value: null };
  }
  const num = Number(val);
  if (!Number.isInteger(num) || num <= 0) {
    return { error: `Invalid ${fieldName}` };
  }
  return { value: num };
};

const formatEmpImg = (empimg, empCode) => {
  if (typeof empimg !== "string") return null;
  const trimmed = empimg.trim();
  if (!trimmed) return null;
  if (/^https?:\/\//i.test(trimmed)) {
    return trimmed;
  }
  const baseUrl = (process.env.URL_API || "").replace(/\/+$/, "");
  return `${baseUrl}/organization-svc/employee/getEmpImg/${encodeURIComponent(empCode)}/${trimmed}`;
};

const isP2002Target = (err, field) => {
  if (err?.code !== "P2002") return false;
  const target = err.meta?.target;
  if (Array.isArray(target)) return target.includes(field);
  return typeof target === "string" && target.includes(field);
};

module.exports = async (req, res) => {
  try {
    const first_name =
      typeof req.body?.first_name === "string" ? req.body.first_name.trim() : "";
    const last_name =
      typeof req.body?.last_name === "string" ? req.body.last_name.trim() : "";
    const emp_code =
      typeof req.body?.emp_code === "string" ? req.body.emp_code.trim() : "";
    const gender =
      typeof req.body?.gender === "string" ? req.body.gender.trim() : "";

    if (!first_name || !last_name || !emp_code) {
      return res.status(400).json({ message: "Missing required fields" });
    }
    if (
      first_name.length > 255 ||
      last_name.length > 255 ||
      emp_code.length > 255
    ) {
      return res.status(400).json({ message: "Input fields exceed max length" });
    }
    if (!VALID_GENDERS.has(gender)) {
      return res
        .status(400)
        .json({ message: "Invalid gender (must be Male or Female)" });
    }

    const status =
      typeof req.body?.status === "string" && req.body.status.trim()
        ? req.body.status.trim().slice(0, 50)
        : "A";
    const tel =
      typeof req.body?.tel === "string" && req.body.tel.trim()
        ? req.body.tel.trim().slice(0, 255)
        : null;
    const email =
      typeof req.body?.email === "string" && req.body.email.trim()
        ? req.body.email.trim().slice(0, 255)
        : null;

    const fkFields = [
      "posId",
      "departmentId",
      "divisionId",
      "officeId",
      "unitId",
      "subunitId",
    ];
    const fkValues = {};
    for (const field of fkFields) {
      const parsed = parseOptionalPositiveInt(req.body?.[field], field);
      if (parsed.error) {
        return res.status(400).json({ message: parsed.error });
      }
      fkValues[field] = parsed.value;
    }

    const data = {
      first_name,
      last_name,
      emp_code,
      status,
      gender,
      tel,
      email,
      empimg: formatEmpImg(req.body?.empimg, emp_code),
      ...fkValues,
    };

    let newEmployee;
    try {
      newEmployee = await prisma.employee.create({ data });
    } catch (createErr) {
      if (isP2002Target(createErr, "id")) {
        await prisma.$queryRaw`
          SELECT setval(
            pg_get_serial_sequence('"Employee"', 'id'),
            COALESCE((SELECT MAX(id) FROM "Employee"), 1),
            true
          )::text
        `;
        newEmployee = await prisma.employee.create({ data });
      } else {
        throw createErr;
      }
    }

    return res.status(201).json({
      message: "Employee created successfully!",
      data: newEmployee,
    });
  } catch (err) {
    if (isP2002Target(err, "emp_code")) {
      return res.status(409).json({ message: "emp_code already exists" });
    }
    if (err.code === "P2003") {
      return res
        .status(400)
        .json({ message: "Invalid organization or position reference" });
    }
    console.error("Error creating employee:", err);
    return res.status(500).json({ message: "Server Error" });
  }
};
