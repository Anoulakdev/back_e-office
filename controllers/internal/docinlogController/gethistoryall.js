const prisma = require("../../../prisma/prisma");
const moment = require("moment-timezone");

const TIMEZONE = "Asia/Vientiane";

const USER_SELECT = {
  username: true,
  rankId: true,
  roleId: true,
  employee: {
    select: {
      first_name: true,
      last_name: true,
      gender: true,
      tel: true,
      empimg: true,
      position: { select: { id: true, pos_name: true } },
      department: {
        select: { id: true, department_name: true, short_name: true },
      },
      division: {
        select: {
          id: true,
          division_name: true,
          short_name: true,
          branch_id: true,
        },
      },
      office: { select: { id: true, office_name: true } },
      unit: { select: { id: true, unit_name: true } },
    },
  },
};

// ---------------- Helper Functions ----------------

const formatDate = (val) => (val ? moment(val).tz(TIMEZONE).format() : null);

const formatPerson = (userObj) => {
  if (!userObj) return null;
  const emp = userObj.employee;
  const fullName = emp
    ? [emp.first_name, emp.last_name].filter(Boolean).join(" ").trim()
    : userObj.username;

  return {
    username: userObj.username,
    rankId: userObj.rankId ?? null,
    roleId: userObj.roleId ?? null,
    fullName: fullName || userObj.username,
    first_name: emp?.first_name ?? null,
    last_name: emp?.last_name ?? null,
    gender: emp?.gender ?? null,
    tel: emp?.tel ?? null,
    empimg: emp?.empimg ?? null,
    position: emp?.position ?? null,
    department: emp?.department ?? null,
    division: emp?.division ?? null,
    office: emp?.office ?? null,
    unit: emp?.unit ?? null,
  };
};

const formatAttachment = (record) => {
  if (!record?.docinlog_file && !record?.docinlog_url) return null;
  return {
    original: record.docinlog_original ?? null,
    file: record.docinlog_file ?? null,
    type: record.docinlog_type ?? null,
    size: record.docinlog_size ?? null,
    url: record.docinlog_url ?? null,
  };
};

// สร้าง Timeline เรียงตามเวลาจริงจากต้นจนจบ พร้อมรวบ log ที่มอบหมายพร้อมกันเป็น 1 ขั้นตอน
const buildTimeline = (docin, docinlogs) => {
  const steps = [];

  // Step 1: จุดเริ่มต้น (สร้างเอกสาร)
  const createdMs = new Date(docin.createdAt).getTime();
  steps.push({
    step: 1,
    type: "created",
    createdAt: formatDate(docin.createdAt),
    durationMinutes: 0,
    docstatus: { id: 0, docstatus_name: "ສ້າງເອກະສານ" },
    assigner: formatPerson(docin.creator),
    receivers: [],
    description: docin.docin_description ?? null,
    dateline: null,
    viewed: true,
    attachment: docin.docin_file
      ? {
          original: docin.docin_fileoriginal ?? null,
          file: docin.docin_file,
          type: docin.docin_filetype ?? null,
          size: docin.docin_filesize ?? null,
          url: null,
        }
      : null,
    _ts: createdMs,
    _mergeKey: null,
  });

  // Step 2+: ประวัติการดำเนินเอกสารตามลำดับเวลาจริง
  for (const log of docinlogs) {
    const logMs = new Date(log.createdAt).getTime();
    const prevStep = steps[steps.length - 1];

    const mergeKey = log.receiver
      ? `${log.assignerCode || ""}|${log.docstatusId || ""}|${log.description || ""}|${log.docinlog_file || ""}|${log.docinlog_url || ""}`
      : null;

    const canMergeWithPrev =
      mergeKey &&
      prevStep &&
      prevStep.type === "action" &&
      prevStep._mergeKey === mergeKey &&
      Math.abs(logMs - prevStep._ts) <= 3000;

    const receiverEntry = log.receiver
      ? {
          ...formatPerson(log.receiver),
          logId: log.id,
          viewed: Boolean(log.viewed),
          departmentactive: log.departmentactive ?? null,
          divisionactive: log.divisionactive ?? null,
          officeactive: log.officeactive ?? null,
        }
      : null;

    if (canMergeWithPrev && receiverEntry) {
      prevStep.receivers.push(receiverEntry);
      prevStep.viewed = prevStep.viewed && Boolean(log.viewed);
      continue;
    }

    const durationMinutes =
      prevStep && !Number.isNaN(logMs) && !Number.isNaN(prevStep._ts)
        ? Math.max(0, Math.round((logMs - prevStep._ts) / 60000))
        : 0;

    steps.push({
      step: steps.length + 1,
      type: "action",
      logId: log.id,
      createdAt: formatDate(log.createdAt),
      durationMinutes,
      docstatus: log.docstatus ?? null,
      assigner: formatPerson(log.assigner),
      receivers: receiverEntry ? [receiverEntry] : [],
      description: log.description ?? null,
      dateline: formatDate(log.dateline),
      viewed: Boolean(log.viewed),
      attachment: formatAttachment(log),
      _ts: logMs,
      _mergeKey: mergeKey,
    });
  }

  return steps.map(({ _ts, _mergeKey, ...cleanStep }) => cleanStep);
};

// จัดกลุ่มประวัติตามสายงาน Department -> Division -> Office พร้อมสถานะค้างดำเนินการ (O(n) ด้วย Map)
const buildDepartmentTracks = (docinlogs, currentHolders) => {
  // นับจำนวนเอกสารที่ยังค้างอยู่ในแต่ละระดับจาก docinTracking
  const pendingByDept = new Map();
  const pendingByDiv = new Map();
  const pendingByOffice = new Map();
  const holdersByDept = new Map();

  for (const holder of currentHolders) {
    const deptId = holder.receiver?.department?.id ?? "Unknown";
    const divId = holder.receiver?.division?.id ?? null;
    const offId = holder.receiver?.office?.id ?? null;

    pendingByDept.set(deptId, (pendingByDept.get(deptId) || 0) + 1);
    if (!holdersByDept.has(deptId)) holdersByDept.set(deptId, []);
    holdersByDept.get(deptId).push(holder);

    if (divId !== null) {
      const divKey = `${deptId}|${divId}`;
      pendingByDiv.set(divKey, (pendingByDiv.get(divKey) || 0) + 1);
    }
    if (divId !== null && offId !== null) {
      const offKey = `${deptId}|${divId}|${offId}`;
      pendingByOffice.set(offKey, (pendingByOffice.get(offKey) || 0) + 1);
    }
  }

  const deptMap = new Map();

  for (const log of docinlogs) {
    const emp = log.receiver?.employee || log.assigner?.employee;
    const deptInfo = emp?.department;
    const divInfo = emp?.division;
    const offInfo = emp?.office;

    const deptId = deptInfo?.id ?? "Unknown";
    const deptName = deptInfo?.department_name ?? "Unknown";
    const deptShortName = deptInfo?.short_name ?? null;

    if (!deptMap.has(deptId)) {
      const deptPending = pendingByDept.get(deptId) || 0;
      deptMap.set(deptId, {
        departmentId: deptId,
        department_name: deptName,
        short_name: deptShortName,
        departmentactive: log.departmentactive ?? null,
        status: deptPending > 0 ? "in_progress" : "completed",
        pendingCount: deptPending,
        totalLogs: 0,
        logs: [],
        divisionsMap: new Map(),
        latestLog: null,
      });
    }

    const deptGroup = deptMap.get(deptId);
    if (deptGroup.departmentactive === null && log.departmentactive !== null) {
      deptGroup.departmentactive = log.departmentactive;
    }

    const formattedLog = {
      id: log.id,
      docinId: log.docinId,
      docstatusId: log.docstatusId,
      docstatus: log.docstatus ?? null,
      assignerCode: log.assignerCode,
      receiverCode: log.receiverCode,
      assigner: formatPerson(log.assigner),
      receiver: formatPerson(log.receiver),
      description: log.description ?? null,
      dateline: formatDate(log.dateline),
      viewed: Boolean(log.viewed),
      departmentactive: log.departmentactive ?? null,
      divisionactive: log.divisionactive ?? null,
      officeactive: log.officeactive ?? null,
      attachment: formatAttachment(log),
      createdAt: formatDate(log.createdAt),
      updatedAt: formatDate(log.updatedAt),
    };

    deptGroup.totalLogs += 1;
    deptGroup.latestLog = formattedLog;

    // ฝ่าย 15 (คณะผู้บริหาร) หรือกรณีไม่มี division ให้เก็บไว้ที่ logs ระดับฝ่าย
    if (deptId === 15 || !divInfo?.id) {
      deptGroup.logs.push(formattedLog);
      continue;
    }

    const divId = divInfo.id;
    const divKey = `${deptId}|${divId}`;
    if (!deptGroup.divisionsMap.has(divId)) {
      const divPending = pendingByDiv.get(divKey) || 0;
      deptGroup.divisionsMap.set(divId, {
        divisionId: divId,
        division_name: divInfo.division_name ?? "Unknown",
        short_name: divInfo.short_name ?? null,
        branch_id: divInfo.branch_id ?? 1,
        divisionactive: log.divisionactive ?? null,
        status: divPending > 0 ? "in_progress" : "completed",
        pendingCount: divPending,
        logs: [],
        officesMap: new Map(),
      });
    }

    const divGroup = deptGroup.divisionsMap.get(divId);
    if (divGroup.divisionactive === null && log.divisionactive !== null) {
      divGroup.divisionactive = log.divisionactive;
    }

    if (offInfo?.id) {
      const offId = offInfo.id;
      const offKey = `${deptId}|${divId}|${offId}`;
      if (!divGroup.officesMap.has(offId)) {
        const offPending = pendingByOffice.get(offKey) || 0;
        divGroup.officesMap.set(offId, {
          officeId: offId,
          office_name: offInfo.office_name ?? "Unknown",
          officeactive: log.officeactive ?? null,
          status: offPending > 0 ? "in_progress" : "completed",
          pendingCount: offPending,
          logs: [],
        });
      }

      const offGroup = divGroup.officesMap.get(offId);
      if (offGroup.officeactive === null && log.officeactive !== null) {
        offGroup.officeactive = log.officeactive;
      }
      offGroup.logs.push(formattedLog);
    } else {
      divGroup.logs.push(formattedLog);
    }
  }

  const tracksByDepartment = [];
  const departmentSummary = [];

  for (const dept of deptMap.values()) {
    const divisions = Array.from(dept.divisionsMap.values()).map((div) => ({
      divisionId: div.divisionId,
      division_name: div.division_name,
      short_name: div.short_name,
      branch_id: div.branch_id,
      divisionactive: div.divisionactive,
      status: div.status,
      pendingCount: div.pendingCount,
      logs: div.logs,
      offices: Array.from(div.officesMap.values()),
    }));

    tracksByDepartment.push({
      departmentId: dept.departmentId,
      department_name: dept.department_name,
      short_name: dept.short_name,
      departmentactive: dept.departmentactive,
      status: dept.status,
      pendingCount: dept.pendingCount,
      totalLogs: dept.totalLogs,
      logs: dept.logs,
      divisions,
    });

    departmentSummary.push({
      departmentId: dept.departmentId,
      department_name: dept.department_name,
      short_name: dept.short_name,
      departmentactive: dept.departmentactive,
      status: dept.status,
      pendingCount: dept.pendingCount,
      totalLogs: dept.totalLogs,
      currentAssignees: holdersByDept.get(dept.departmentId) || [],
      latestAction: dept.latestLog
        ? {
            logId: dept.latestLog.id,
            docstatus: dept.latestLog.docstatus,
            assigner: dept.latestLog.assigner,
            receiver: dept.latestLog.receiver,
            description: dept.latestLog.description,
            createdAt: dept.latestLog.createdAt,
          }
        : null,
    });
  }

  return { tracksByDepartment, departmentSummary };
};

// ---------------- Main Controller ----------------

module.exports = async (req, res) => {
  try {
    const docIdNum = Number(req.params.docinId);
    if (!req.params.docinId || !Number.isInteger(docIdNum) || docIdNum <= 0) {
      return res.status(400).json({ message: "Invalid document ID" });
    }

    // [ขั้นตอน 1] ดึงหัวเอกสาร, ประวัติทั้งหมด (เรียงตามเวลาจริง), และ tracking ที่ยังค้างอยู่พร้อมกัน
    const [docin, docinlogs, docintrackings] = await Promise.all([
      prisma.docInternal.findUnique({
        where: { id: docIdNum },
        include: {
          priority: true,
          doctype: true,
          closureStatus: true,
          fromDepartment: {
            select: { id: true, department_name: true, short_name: true },
          },
          fromDivision: {
            select: { id: true, division_name: true, short_name: true },
          },
          creator: { select: USER_SELECT },
        },
      }),
      prisma.docinLog.findMany({
        where: { docinId: docIdNum },
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        include: {
          docstatus: true,
          assigner: { select: USER_SELECT },
          receiver: { select: USER_SELECT },
        },
      }),
      prisma.docinTracking.findMany({
        where: { docinId: docIdNum },
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        include: {
          docstatus: true,
          assigner: { select: USER_SELECT },
          receiver: { select: USER_SELECT },
        },
      }),
    ]);

    if (!docin) {
      return res.status(404).json({ message: "Document not found" });
    }

    // [ขั้นตอน 2] จัดเตรียมข้อมูลหัวเอกสารและรายการผู้ถือเอกสารปัจจุบัน
    const documentInfo = {
      id: docin.id,
      docinId: docin.id,
      docin_no: docin.docin_no,
      docin_title: docin.docin_title,
      docin_description: docin.docin_description,
      docin_date: formatDate(docin.docin_date),
      priority: docin.priority,
      doctype: docin.doctype,
      closureStatus: docin.closureStatus,
      fromDepartment: docin.fromDepartment,
      fromDivision: docin.fromDivision,
      creator: formatPerson(docin.creator),
      createdAt: formatDate(docin.createdAt),
      updatedAt: formatDate(docin.updatedAt),
    };

    const currentHolders = docintrackings.map((t) => ({
      trackingId: t.id,
      receiverCode: t.receiverCode,
      receiver: formatPerson(t.receiver),
      assigner: formatPerson(t.assigner),
      docstatus: t.docstatus ?? null,
      viewed: Boolean(t.viewed),
      dateline: formatDate(t.dateline),
      description: t.description ?? null,
      departmentactive: t.departmentactive ?? null,
      divisionactive: t.divisionactive ?? null,
      officeactive: t.officeactive ?? null,
      receivedAt: formatDate(t.createdAt),
    }));

    // [ขั้นตอน 3] สร้างข้อมูลสำหรับ UI แบบ Hybrid (Timeline + สรุปรายฝ่าย + กลุ่มสายงาน)
    const timeline = buildTimeline(docin, docinlogs);
    const { tracksByDepartment, departmentSummary } = buildDepartmentTracks(
      docinlogs,
      currentHolders,
    );

    const completedDepartments = departmentSummary.filter(
      (d) => d.status === "completed",
    ).length;

    return res.json({
      document: documentInfo,
      summary: {
        totalLogs: docinlogs.length,
        totalSteps: timeline.length,
        totalDepartments: departmentSummary.length,
        completedDepartments,
        pendingCount: currentHolders.length,
        currentHolders,
      },
      timeline,
      departmentSummary,
      tracksByDepartment,
      // คง key groupedLogs ไว้เพื่อไม่ให้หน้าบ้านเดิมพังระหว่างย้ายไปใช้ tracksByDepartment
      groupedLogs: tracksByDepartment,
    });
  } catch (err) {
    console.error("Error in gethistoryall:", err);
    return res.status(500).json({
      message: "Server Error",
      ...(process.env.NODE_ENV === "development" && { error: err.message }),
    });
  }
};
