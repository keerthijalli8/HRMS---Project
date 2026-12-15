import { apiClient, hasBackendSession } from "../../../api/index.js";
import { normalizeBackendEmployee } from "./employeeRecords";
import { getDateKeyInTimezone, isLateArrival } from "./attendanceSettings";

function unwrapList(res) {
  if (Array.isArray(res)) return res;
  if (Array.isArray(res?.data)) return res.data;
  return [];
}

function settledList(result, transform = (x) => x) {
  if (result.status === "fulfilled") {
    return {
      status: "ok",
      error: "",
      data: unwrapList(result.value).map(transform),
    };
  }
  const err = result.reason;
  const msg = err?.message || "Failed to load data from server.";
  return {
    status: err?.status === 403 ? "forbidden" : "error",
    error: msg,
    data: [],
  };
}

export function normalizeLeaveDateKey(value, timezone = "Asia/Kolkata") {
  if (!value) return "";
  const str = String(value).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(str)) return str.slice(0, 10);
  const parsed = new Date(str);
  return Number.isNaN(parsed.getTime()) ? "" : getDateKeyInTimezone(parsed, timezone);
}

export function isLeaveCoveringDate(leave, dateKey, timezone = "Asia/Kolkata") {
  const from = normalizeLeaveDateKey(leave.startDate || leave.fromDate || leave.from, timezone);
  const to = normalizeLeaveDateKey(leave.endDate || leave.toDate || leave.to, timezone);
  return Boolean(from && to && from <= dateKey && dateKey <= to);
}

export function isEmployeeActive(emp) {
  if (!emp) return false;
  if (emp.is_active === 0 || emp.isActive === 0) return false;
  const status = String(emp.status || emp.employmentStatus || "Active").trim().toLowerCase();
  return !["inactive", "terminated", "deactivated", "disabled"].includes(status);
}

export async function fetchAdminDashboardData() {
  if (!hasBackendSession()) {
    const empty = { status: "ok", error: "", data: [] };
    return {
      isBackend: false,
      fetchedAt: new Date().toISOString(),
      employees: empty,
      departments: empty,
      attendance: empty,
      leaves: empty,
      payrollRuns: empty,
      payslips: empty,
      jobs: empty,
      applicants: empty,
      performance: empty,
      auditLogs: empty,
      notifications: empty,
      holidays: empty,
    };
  }

  const results = await Promise.allSettled([
    apiClient.get("/v1/employees?includeInactive=true"),
    apiClient.get("/v1/departments"),
    apiClient.get("/v1/attendance"),
    apiClient.get("/v1/leaves"),
    apiClient.get("/v1/payroll/runs"),
    apiClient.get("/v1/payroll/payslips"),
    apiClient.get("/v1/recruitment/jobs"),
    apiClient.get("/v1/recruitment/applicants"),
    apiClient.get("/v1/performance"),
    apiClient.get("/v1/audit-logs"),
    apiClient.get("/v1/notifications"),
    apiClient.get("/v1/holidays"),
  ]);

  const [
    empRes,
    deptRes,
    attRes,
    leaveRes,
    runRes,
    slipRes,
    jobRes,
    appRes,
    perfRes,
    auditRes,
    notifRes,
    holidayRes,
  ] = results;

  return {
    isBackend: true,
    fetchedAt: new Date().toISOString(),
    employees: settledList(empRes, normalizeBackendEmployee),
    departments: settledList(deptRes),
    attendance: settledList(attRes),
    leaves: settledList(leaveRes),
    payrollRuns: settledList(runRes),
    payslips: settledList(slipRes),
    jobs: settledList(jobRes),
    applicants: settledList(appRes),
    performance: settledList(perfRes),
    auditLogs: settledList(auditRes),
    notifications: settledList(notifRes),
    holidays: settledList(holidayRes),
  };
}

export function computeAdminKpis({
  employees = [],
  departments = [],
  attendance = [],
  leaves = [],
  payrollRuns = [],
  payslips = [],
  jobs = [],
  holidays = [],
  selectedDate,
  attendanceSettings = {},
}) {
  const resolvedSettings = {
    timezone: "Asia/Kolkata",
    lateAfter: "09:45",
    ...(attendanceSettings || {}),
  };
  const timezone = resolvedSettings.timezone;
  const dateKey = selectedDate || getDateKeyInTimezone(new Date(), timezone);

  const activeList = employees.filter(isEmployeeActive);
  const activeIds = new Set(activeList.map((e) => String(e.id)));
  const totalEmployees = employees.length;
  const activeEmployees = activeList.length;
  const inactiveEmployees = Math.max(0, totalEmployees - activeEmployees);

  const isHoliday = holidays.some((h) => normalizeLeaveDateKey(h.holidayDate || h.date, timezone) === dateKey);

  const dayAttendance = attendance.filter(
    (rec) => normalizeLeaveDateKey(rec.workDate || rec.date, timezone) === dateKey
  );

  const presentIds = new Set();
  const lateIds = new Set();
  dayAttendance.forEach((rec) => {
    const empId = String(rec.employeeId || "");
    if (!empId) return;
    if (rec.checkIn && rec.checkIn !== "--") {
      if (!activeIds.size || activeIds.has(empId)) {
        presentIds.add(empId);
        if (String(rec.status || "").toLowerCase() === "late" || isLateArrival(rec.checkIn, resolvedSettings)) {
          lateIds.add(empId);
        }
      }
    }
  });

  const onLeaveIds = new Set();
  leaves.forEach((lv) => {
    if (String(lv.status || "").toLowerCase() !== "approved") return;
    const empId = String(lv.employeeId || "");
    if (!empId) return;
    if ((!activeIds.size || activeIds.has(empId)) && isLeaveCoveringDate(lv, dateKey, timezone)) {
      onLeaveIds.add(empId);
    }
  });

  const presentToday = presentIds.size;
  const onLeaveToday = onLeaveIds.size;

  const absentToday = isHoliday
    ? 0
    : activeList.filter((e) => !presentIds.has(String(e.id)) && !onLeaveIds.has(String(e.id))).length;

  const eligibleToday = isHoliday ? 0 : Math.max(0, activeEmployees - onLeaveToday);
  const attendanceRate = eligibleToday > 0
    ? Math.round((presentToday / eligibleToday) * 1000) / 10
    : 0;

  const pendingLeaveRequests = leaves.filter(
    (lv) => String(lv.status || "").trim().toLowerCase() === "pending"
  ).length;

  const totalDepartments = departments.length;

  const activeJobs = jobs.filter((j) => {
    const st = String(j.status || "").trim().toUpperCase();
    return ["ACTIVE", "OPEN"].includes(st);
  });
  const openPositions = activeJobs.reduce((sum, j) => sum + Math.max(1, Number(j.openings || 1)), 0);

  const selectedMonth = dateKey.slice(0, 7);
  const monthRuns = payrollRuns.filter((r) => String(r.payPeriod || r.pay_period || "").startsWith(selectedMonth));
  const referenceRuns = monthRuns.length ? monthRuns : payrollRuns;

  let totalPayrollAmount = referenceRuns.reduce(
    (sum, r) => sum + Number(r.totalNet ?? r.total_net ?? 0),
    0
  );
  if (totalPayrollAmount === 0 && payslips.length > 0) {
    const monthSlips = payslips.filter((p) => String(p.payPeriod || "").startsWith(selectedMonth));
    const targetSlips = monthSlips.length ? monthSlips : payslips;
    totalPayrollAmount = targetSlips.reduce((sum, p) => sum + Number(p.netSalary || 0), 0);
  }

  const pendingRunStatuses = new Set(["draft", "pending", "processing"]);
  const pendingRuns = payrollRuns.filter((r) => pendingRunStatuses.has(String(r.status || "").trim().toLowerCase()));
  const pendingSlips = payslips.filter((p) => pendingRunStatuses.has(String(p.status || "").trim().toLowerCase()));
  const pendingPayrollCount = pendingRuns.length > 0 ? pendingRuns.length : pendingSlips.length;
  const pendingPayrollAmount = pendingRuns.length > 0
    ? pendingRuns.reduce((sum, r) => sum + Number(r.totalNet ?? r.total_net ?? 0), 0)
    : pendingSlips.reduce((sum, p) => sum + Number(p.netSalary || 0), 0);

  return {
    dateKey,
    isHoliday,
    totalEmployees,
    activeEmployees,
    inactiveEmployees,
    presentToday,
    lateToday: lateIds.size,
    absentToday,
    onLeaveToday,
    pendingLeaveRequests,
    totalDepartments,
    openPositions,
    activeJobCount: activeJobs.length,
    totalPayrollAmount,
    payrollPeriodLabel: monthRuns.length ? selectedMonth : (payrollRuns[0]?.payPeriod || payrollRuns[0]?.pay_period || "All periods"),
    pendingPayrollCount,
    pendingPayrollAmount,
    attendanceRate,
    eligibleToday,
  };
}

export function buildAttendanceTrendSeries(attendance = [], timeframe = "monthly", selectedDate = "", attendanceSettings = {}) {
  const resolvedSettings = {
    timezone: "Asia/Kolkata",
    lateAfter: "09:45",
    ...(attendanceSettings || {}),
  };
  const timezone = resolvedSettings.timezone;
  const refDateStr = selectedDate || getDateKeyInTimezone(new Date(), timezone);
  const buckets = new Map();

  if (timeframe === "weekly") {
    const end = new Date(`${refDateStr}T00:00:00`);
    for (let i = 6; i >= 0; i -= 1) {
      const d = new Date(end);
      d.setDate(end.getDate() - i);
      const key = getDateKeyInTimezone(d, timezone);
      const label = d.toLocaleDateString("en-IN", { day: "2-digit", month: "short" });
      buckets.set(key, { key, label, present: 0, late: 0, checkedOut: 0 });
    }
    attendance.forEach((rec) => {
      const key = normalizeLeaveDateKey(rec.workDate || rec.date, timezone);
      const bucket = buckets.get(key);
      if (!bucket) return;
      if (rec.checkIn && rec.checkIn !== "--") {
        if (String(rec.status || "").toLowerCase() === "late" || isLateArrival(rec.checkIn, resolvedSettings)) {
          bucket.late += 1;
        } else {
          bucket.present += 1;
        }
      }
      if (rec.checkOut && rec.checkOut !== "--") bucket.checkedOut += 1;
    });
    return [...buckets.values()];
  }

  if (timeframe === "yearly") {
    const year = refDateStr.slice(0, 4);
    for (let m = 0; m < 12; m += 1) {
      const d = new Date(Number(year), m, 1);
      const key = `${year}-${String(m + 1).padStart(2, "0")}`;
      const label = d.toLocaleDateString("en-IN", { month: "short" });
      buckets.set(key, { key, label, present: 0, late: 0, checkedOut: 0 });
    }
    attendance.forEach((rec) => {
      const dKey = normalizeLeaveDateKey(rec.workDate || rec.date, timezone);
      const mKey = dKey.slice(0, 7);
      const bucket = buckets.get(mKey);
      if (!bucket) return;
      if (rec.checkIn && rec.checkIn !== "--") {
        if (String(rec.status || "").toLowerCase() === "late" || isLateArrival(rec.checkIn, resolvedSettings)) {
          bucket.late += 1;
        } else {
          bucket.present += 1;
        }
      }
      if (rec.checkOut && rec.checkOut !== "--") bucket.checkedOut += 1;
    });
    return [...buckets.values()].filter((b) => b.present + b.late + b.checkedOut > 0).length
      ? [...buckets.values()]
      : [];
  }

  // Monthly: last 6 months aggregated or current month days
  const monthPrefix = refDateStr.slice(0, 7);
  const monthRecords = attendance.filter((rec) =>
    normalizeLeaveDateKey(rec.workDate || rec.date, timezone).startsWith(monthPrefix)
  );

  if (monthRecords.length > 0) {
    monthRecords.forEach((rec) => {
      const key = normalizeLeaveDateKey(rec.workDate || rec.date, timezone);
      if (!key) return;
      if (!buckets.has(key)) {
        const d = new Date(`${key}T00:00:00`);
        buckets.set(key, {
          key,
          label: Number.isNaN(d.getTime()) ? key : d.toLocaleDateString("en-IN", { day: "2-digit", month: "short" }),
          present: 0,
          late: 0,
          checkedOut: 0,
        });
      }
      const bucket = buckets.get(key);
      if (rec.checkIn && rec.checkIn !== "--") {
        if (String(rec.status || "").toLowerCase() === "late" || isLateArrival(rec.checkIn, resolvedSettings)) {
          bucket.late += 1;
        } else {
          bucket.present += 1;
        }
      }
      if (rec.checkOut && rec.checkOut !== "--") bucket.checkedOut += 1;
    });
    return [...buckets.values()].sort((a, b) => a.key.localeCompare(b.key));
  }

  // Fallback across available months
  attendance.forEach((rec) => {
    const key = normalizeLeaveDateKey(rec.workDate || rec.date, timezone).slice(0, 7);
    if (!key) return;
    if (!buckets.has(key)) {
      buckets.set(key, { key, label: key, present: 0, late: 0, checkedOut: 0 });
    }
    const bucket = buckets.get(key);
    if (rec.checkIn && rec.checkIn !== "--") {
      if (String(rec.status || "").toLowerCase() === "late" || isLateArrival(rec.checkIn, attendanceSettings)) {
        bucket.late += 1;
      } else {
        bucket.present += 1;
      }
    }
    if (rec.checkOut && rec.checkOut !== "--") bucket.checkedOut += 1;
  });
  return [...buckets.values()].sort((a, b) => a.key.localeCompare(b.key)).slice(-6);
}

export function buildEmployeeGrowthSeries(employees = [], timeframe = "monthly") {
  if (!employees.length) return [];
  const counts = new Map();
  employees.forEach((emp) => {
    const rawDate = emp.joiningDate || emp.joining_date || emp.created_at || "";
    const normalized = normalizeLeaveDateKey(rawDate);
    if (!normalized) return;
    const key = timeframe === "yearly" ? normalized.slice(0, 4) : normalized.slice(0, 7);
    counts.set(key, (counts.get(key) || 0) + 1);
  });

  const sortedKeys = [...counts.keys()].sort();
  let cumulative = 0;
  return sortedKeys.slice(timeframe === "weekly" ? -6 : -12).map((key) => {
    const joined = counts.get(key) || 0;
    cumulative += joined;
    let label = key;
    if (/^\d{4}-\d{2}$/.test(key)) {
      const [y, m] = key.split("-");
      label = new Date(Number(y), Number(m) - 1, 1).toLocaleDateString("en-IN", { month: "short", year: "2-digit" });
    }
    return { key, label, joined, headcount: cumulative };
  });
}

export function buildDepartmentDistribution(employees = [], departments = []) {
  const counts = new Map();
  departments.forEach((d) => {
    if (d?.name) counts.set(d.name, 0);
  });
  employees.filter(isEmployeeActive).forEach((emp) => {
    const dept = String(emp.department || "Unassigned").trim() || "Unassigned";
    counts.set(dept, (counts.get(dept) || 0) + 1);
  });
  return [...counts.entries()]
    .map(([department, count]) => ({ department, count }))
    .filter((row) => row.count > 0 || departments.some((d) => d.name === row.department))
    .sort((a, b) => b.count - a.count)
    .slice(0, 10);
}

export function buildLeaveStatsSeries(leaves = [], timeframe = "monthly", selectedDate = "") {
  if (!leaves.length) return { byType: [], byStatus: [] };
  const ref = selectedDate || new Date().toISOString().slice(0, 10);
  const filtered = leaves.filter((lv) => {
    const dt = normalizeLeaveDateKey(lv.startDate || lv.fromDate || lv.createdAt);
    if (!dt) return true;
    if (timeframe === "yearly") return dt.startsWith(ref.slice(0, 4));
    if (timeframe === "weekly") {
      const d = new Date(`${dt}T00:00:00`);
      const refD = new Date(`${ref}T00:00:00`);
      return Math.abs(refD - d) <= 7 * 86400000;
    }
    return true;
  });

  const typeMap = new Map();
  const statusMap = { Approved: 0, Pending: 0, Rejected: 0 };

  filtered.forEach((lv) => {
    const t = String(lv.leaveType || "Leave").trim() || "Leave";
    if (!typeMap.has(t)) typeMap.set(t, { leaveType: t, approved: 0, pending: 0, rejected: 0, total: 0 });
    const entry = typeMap.get(t);
    const st = String(lv.status || "Pending").trim().toLowerCase();
    entry.total += 1;
    if (st === "approved") {
      entry.approved += 1;
      statusMap.Approved += 1;
    } else if (st === "rejected") {
      entry.rejected += 1;
      statusMap.Rejected += 1;
    } else if (st === "pending") {
      entry.pending += 1;
      statusMap.Pending += 1;
    }
  });

  return {
    byType: [...typeMap.values()].sort((a, b) => b.total - a.total),
    byStatus: Object.entries(statusMap).map(([status, count]) => ({ status, count })),
  };
}

export function buildPayrollTrendSeries(payrollRuns = [], payslips = []) {
  const byPeriod = new Map();
  payrollRuns.forEach((r) => {
    const period = String(r.payPeriod || r.pay_period || "").slice(0, 7);
    if (!period) return;
    if (!byPeriod.has(period)) byPeriod.set(period, { period, gross: 0, deductions: 0, net: 0 });
    const entry = byPeriod.get(period);
    entry.gross += Number(r.totalGross ?? r.total_gross ?? 0);
    entry.deductions += Number(r.totalDeductions ?? r.total_deductions ?? 0);
    entry.net += Number(r.totalNet ?? r.total_net ?? 0);
  });

  if (!byPeriod.size && payslips.length) {
    payslips.forEach((p) => {
      const period = String(p.payPeriod || "").slice(0, 7);
      if (!period) return;
      if (!byPeriod.has(period)) byPeriod.set(period, { period, gross: 0, deductions: 0, net: 0 });
      const entry = byPeriod.get(period);
      entry.gross += Number(p.grossSalary || 0);
      entry.deductions += Number(p.totalDeductions || 0);
      entry.net += Number(p.netSalary || 0);
    });
  }

  return [...byPeriod.values()].sort((a, b) => a.period.localeCompare(b.period)).slice(-12);
}

export function buildWorkModeDistribution(employees = []) {
  const counts = { Office: 0, Hybrid: 0, Remote: 0 };
  employees.filter(isEmployeeActive).forEach((emp) => {
    const mode = String(emp.workMode || emp.work_mode || "office").trim().toLowerCase();
    if (mode === "hybrid") counts.Hybrid += 1;
    else if (mode === "remote" || mode === "wfh") counts.Remote += 1;
    else counts.Office += 1;
  });
  return Object.entries(counts)
    .map(([name, value]) => ({ name, value }))
    .filter((item) => item.value > 0);
}

export function buildRecruitmentPipeline(jobs = [], applicants = []) {
  const stageOrder = ["Applied", "Screening", "Interview", "Offer", "Hired", "Rejected"];
  const stageMap = new Map(stageOrder.map((s) => [s, 0]));
  applicants.forEach((app) => {
    const stage = String(app.stage || "Applied").trim() || "Applied";
    stageMap.set(stage, (stageMap.get(stage) || 0) + 1);
  });

  const pipeline = [...stageMap.entries()]
    .map(([stage, count]) => ({ stage, count }))
    .filter((row) => row.count > 0 || applicants.length > 0 && stageOrder.includes(row.stage));

  const jobsByDeptMap = new Map();
  jobs.forEach((j) => {
    const st = String(j.status || "").trim().toUpperCase();
    if (!["ACTIVE", "OPEN"].includes(st)) return;
    const dept = String(j.department || j.dept || "General").trim();
    jobsByDeptMap.set(dept, (jobsByDeptMap.get(dept) || 0) + Math.max(1, Number(j.openings || 1)));
  });

  return {
    pipeline: applicants.length ? pipeline : [],
    jobsByDept: [...jobsByDeptMap.entries()].map(([department, openings]) => ({ department, openings })),
  };
}
