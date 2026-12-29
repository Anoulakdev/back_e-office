const prisma = require("../../prisma/prisma");

const VALID_GENDERS = new Set(["Male", "Female"]);

const parseOptionalPositiveInt = (val, fieldName) => {
  if (val === null || val === "" || val === "null" || val === "undefined") {
    return { value: null };
  }
  const num = Number(val);
  if (!Number.isInteger(num) || num <= 0) {
    return { error: `Invalid ${fieldName}` };
  }
  return { value: num };
};

const formatEmpImg = (empimg, empCode) => {
  if (empimg === null || empimg === "" || empimg === "null") return null;
  if (typeof empimg !== "string") return null;
  const trimmed = empimg.trim();
  if (!trimmed) return null;
  if (/^https?:\/\//i.test(trimmed)) {
    return trimmed;
  }
  const baseUrl = (process.env.URL_API || "").replace(/\/+$/, "");
  return `${baseUrl}/organization-svc/employee/getEmpImg/${encodeURIComponent(empCode)}/${trimmed}`;
};

module.exports = async (req, res) => {
  try {
    const emp_code =
      typeof req.params?.emp_code === "string"
        ? req.params.emp_code.trim()
        : "";

    if (!emp_code) {
      return res.status(400).json({ message: "Invalid emp_code" });
    }

    const body = req.body || {};
    const updateData = {};

    if (body.first_name !== undefined) {
      const first_name =
        typeof body.first_name === "string" ? body.first_name.trim() : "";
      if (!first_name || first_name.length > 255) {
        return res.status(400).json({ message: "Invalid first_name" });
      }
      updateData.first_name = first_name;
    }

    if (body.last_name !== undefined) {
      const last_name =
        typeof body.last_name === "string" ? body.last_name.trim() : "";
      if (!last_name || last_name.length > 255) {
        return res.status(400).json({ message: "Invalid last_name" });
      }
      updateData.last_name = last_name;
    }

    if (body.status !== undefined) {
      const status =
        typeof body.status === "string" ? body.status.trim() : "";
      if (!status || status.length > 50) {
        return res.status(400).json({ message: "Invalid status" });
      }
      updateData.status = status;
    }

    if (body.gender !== undefined) {
      const gender =
        typeof body.gender === "string" ? body.gender.trim() : "";
      if (!VALID_GENDERS.has(gender)) {
        return res
          .status(400)
          .json({ message: "Invalid gender (must be Male or Female)" });
      }
      updateData.gender = gender;
    }

    if (body.tel !== undefined) {
      updateData.tel =
        typeof body.tel === "string" && body.tel.trim()
          ? body.tel.trim().slice(0, 255)
          : null;
    }

    if (body.email !== undefined) {
      updateData.email =
        typeof body.email === "string" && body.email.trim()
          ? body.email.trim().slice(0, 255)
          : null;
    }

    if (body.empimg !== undefined) {
      updateData.empimg = formatEmpImg(body.empimg, emp_code);
    }

    const fkFields = [
      "posId",
      "departmentId",
      "divisionId",
      "officeId",
      "unitId",
      "subunitId",
    ];
    for (const field of fkFields) {
      if (body[field] !== undefined) {
        const parsed = parseOptionalPositiveInt(body[field], field);
        if (parsed.error) {
          return res.status(400).json({ message: parsed.error });
        }
        updateData[field] = parsed.value;
      }
    }

    if (Object.keys(updateData).length === 0) {
      return res.status(400).json({ message: "No fields provided to update" });
    }

    const updated = await prisma.employee.update({
      where: { emp_code },
      data: updateData,
    });

    return res.json({ message: "Update successful!", data: updated });
  } catch (err) {
    if (err.code === "P2025") {
      return res.status(404).json({ message: "employee not found" });
    }
    if (err.code === "P2003") {
      return res
        .status(400)
        .json({ message: "Invalid organization or position reference" });
    }
    console.error("Error updating employee:", err);
    return res.status(500).json({ message: "Server Error" });
  }
};
