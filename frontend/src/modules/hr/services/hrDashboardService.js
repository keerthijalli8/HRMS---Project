import { apiClient, hasBackendSession } from '../../../api/index.js';

const TIMEZONE = 'Asia/Kolkata';

function unwrapList(res) {
  if (Array.isArray(res)) return res;
  if (Array.isArray(res?.data)) return res.data;
  return [];
}

function settledDataset(result, transform = (x) => x) {
  if (result.status === 'fulfilled') {
    return {
      status: 'ok',
      error: '',
      data: unwrapList(result.value).map(transform),
    };
  }
  const err = result.reason;
  return {
    status: err?.status === 403 ? 'forbidden' : 'error',
    error: err?.message || 'Unable to load dataset from server.',
    data: [],
  };
}

export function getIstDateKey(input = new Date()) {
  if (!input) return '';
  if (typeof input === 'string' && /^\d{4}-\d{2}-\d{2}/.test(input.trim())) {
    return input.trim().slice(0, 10);
  }
  const dateObj = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(dateObj.getTime())) return '';
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(dateObj);
}

export function addDaysToDateKey(dateKey, deltaDays) {
  if (!dateKey || !/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return '';
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return dt.toISOString().slice(0, 10);
}

export function isWeekendDateKey(dateKey) {
  if (!dateKey || !/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return false;
  const [y, m, d] = dateKey.split('-').map(Number);
  const day = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return day === 0 || day === 6;
}

export function resolveDateRange(preset = '30d', customStart = '', customEnd = '', now = new Date()) {
  const todayKey = getIstDateKey(now);
  let startDate = todayKey;
  let endDate = todayKey;

  if (preset === '7d') {
    startDate = addDaysToDateKey(todayKey, -6);
  } else if (preset === '30d') {
    startDate = addDaysToDateKey(todayKey, -29);
  } else if (preset === '90d') {
    startDate = addDaysToDateKey(todayKey, -89);
  } else if (preset === '180d') {
    startDate = addDaysToDateKey(todayKey, -179);
  } else if (preset === 'year') {
    startDate = `${todayKey.slice(0, 4)}-01-01`;
  } else if (preset === 'custom') {
    const validStart = /^\d{4}-\d{2}-\d{2}$/.test(customStart) ? customStart : addDaysToDateKey(todayKey, -29);
    const validEnd = /^\d{4}-\d{2}-\d{2}$/.test(customEnd) ? customEnd : todayKey;
    startDate = validStart <= validEnd ? validStart : validEnd;
    endDate = validEnd >= validStart ? validEnd : validStart;
  } else {
    startDate = addDaysToDateKey(todayKey, -29);
  }

  const startMs = Date.parse(`${startDate}T00:00:00Z`);
  const endMs = Date.parse(`${endDate}T00:00:00Z`);
  const spanDays = Math.max(1, Math.round((endMs - startMs) / 86400000) + 1);
  const prevEndDate = addDaysToDateKey(startDate, -1);
  const prevStartDate = addDaysToDateKey(prevEndDate, -(spanDays - 1));

  return {
    preset,
    todayKey,
    startDate,
    endDate,
    prevStartDate,
    prevEndDate,
    spanDays,
  };
}

export function normalizeHrEmployee(row) {
  const extra = row?.profile && typeof row.profile === 'object' ? row.profile : {};
  const isActiveFlag = row?.is_active !== 0 && row?.isActive !== 0;
  const rawStatus = String(
    extra.status || row?.employment_status || (isActiveFlag ? 'Active' : 'Inactive')
  ).trim();
  const normalizedStatus = !isActiveFlag
    ? 'Inactive'
    : rawStatus.toUpperCase() === 'ACTIVE'
    ? 'Active'
    : rawStatus;

  return {
    id: row?.id || '',
    name: row?.name || 'Employee',
    email: row?.work_email || row?.email || extra.email || '',
    department: row?.department || extra.dept || 'General',
    designation: row?.designation || row?.role || extra.jobRole || 'Employee',
    role: row?.role || 'EMPLOYEE',
    isActive: isActiveFlag,
    status: normalizedStatus,
    workMode: row?.work_mode || extra.workMode || 'office',
    employmentType: extra.type || extra.employmentType || 'Full-Time',
    joiningDate: getIstDateKey(row?.joining_date || row?.joiningDate || extra.joined || ''),
    dob: getIstDateKey(extra.dob || extra.dateOfBirth || row?.dob || ''),
    gender: String(extra.gender || row?.gender || '').trim(),
    location: extra.location || row?.location || '',
    manager: extra.mgr || extra.reportingManager || '',
    lastWorkingDate: getIstDateKey(row?.last_working_date || row?.lastWorkingDate || ''),
    createdAt: row?.created_at || row?.createdAt || '',
    profile: extra,
  };
}

export function isEmployeeActiveRecord(emp) {
  if (!emp) return false;
  if (emp.isActive === false || emp.is_active === 0) return false;
  const st = String(emp.status || 'Active').trim().toLowerCase();
  return !['inactive', 'terminated', 'deactivated', 'resigned', 'exited', 'disabled'].includes(st);
}

export async function fetchHrDashboardData() {
  const empty = { status: 'ok', error: '', data: [] };
  if (!hasBackendSession()) {
    return {
      isBackend: false,
      fetchedAt: new Date().toISOString(),
      employees: empty,
      departments: empty,
      attendance: empty,
      leaves: empty,
      jobs: empty,
      applicants: empty,
      onboarding: empty,
      offboarding: empty,
      holidays: empty,
      auditLogs: empty,
      announcements: empty,
      payrollRuns: empty,
    };
  }

  const results = await Promise.allSettled([
    apiClient.get('/v1/employees?includeInactive=true'),
    apiClient.get('/v1/departments'),
    apiClient.get('/v1/attendance'),
    apiClient.get('/v1/leaves'),
    apiClient.get('/v1/recruitment/jobs'),
    apiClient.get('/v1/recruitment/applicants'),
    apiClient.get('/v1/onboarding/candidates'),
    apiClient.get('/v1/offboarding'),
    apiClient.get('/v1/holidays'),
    apiClient.get('/v1/audit-logs'),
    apiClient.get('/v1/announcements'),
    apiClient.get('/v1/payroll/runs'),
  ]);

  const [
    empRes,
    deptRes,
    attRes,
    leaveRes,
    jobRes,
    appRes,
    onbRes,
    offRes,
    holRes,
    auditRes,
    annRes,
    payRes,
  ] = results;

  return {
    isBackend: true,
    fetchedAt: new Date().toISOString(),
    employees: settledDataset(empRes, normalizeHrEmployee),
    departments: settledDataset(deptRes),
    attendance: settledDataset(attRes),
    leaves: settledDataset(leaveRes),
    jobs: settledDataset(jobRes),
    applicants: settledDataset(appRes),
    onboarding: settledDataset(onbRes),
    offboarding: settledDataset(offRes),
    holidays: settledDataset(holRes),
    auditLogs: settledDataset(auditRes),
    announcements: settledDataset(annRes),
    payrollRuns: settledDataset(payRes),
  };
}

function getNextOccurrenceDays(monthDayDateKey, todayKey) {
  if (!monthDayDateKey || !todayKey || !/^\d{4}-\d{2}-\d{2}$/.test(monthDayDateKey)) return null;
  const [, mStr, dStr] = monthDayDateKey.split('-');
  const month = Number(mStr);
  const day = Number(dStr);
  const [ty, tm, td] = todayKey.split('-').map(Number);
  const todayUtc = Date.UTC(ty, tm - 1, td);
  let targetUtc = Date.UTC(ty, month - 1, day);
  if (targetUtc < todayUtc) {
    targetUtc = Date.UTC(ty + 1, month - 1, day);
  }
  const diffDays = Math.round((targetUtc - todayUtc) / 86400000);
  const targetIso = new Date(targetUtc).toISOString().slice(0, 10);
  return { diffDays, targetIso };
}

function pctDelta(current, previous) {
  if (previous <= 0) return null;
  const raw = ((current - previous) / previous) * 100;
  return Math.round(raw * 10) / 10;
}

export function computeHrKpis({
  employees = [],
  attendance = [],
  leaves = [],
  jobs = [],
  applicants = [],
  offboarding = [],
  holidays = [],
  range,
}) {
  const r = range || resolveDateRange('30d');
  const refDate = r.endDate || r.todayKey;

  const totalEmployees = employees.length;
  const activeEmps = employees.filter(isEmployeeActiveRecord);
  const activeIds = new Set(activeEmps.map((e) => e.id));
  const activeEmployees = activeEmps.length;
  const inactiveEmployees = Math.max(totalEmployees - activeEmployees, 0);

  const newJoinersCurrent = employees.filter(
    (e) => e.joiningDate && e.joiningDate >= r.startDate && e.joiningDate <= r.endDate
  ).length;
  const newJoinersPrev = employees.filter(
    (e) => e.joiningDate && e.joiningDate >= r.prevStartDate && e.joiningDate <= r.prevEndDate
  ).length;
  const newJoinersDelta = pctDelta(newJoinersCurrent, newJoinersPrev);

  const approvedLeavesOnRef = leaves.filter((l) => {
    if (String(l.status || '').toLowerCase() !== 'approved') return false;
    const start = getIstDateKey(l.startDate || l.fromDate);
    const end = getIstDateKey(l.endDate || l.toDate || l.startDate);
    return start && end && start <= refDate && refDate <= end;
  });
  const onLeaveEmpIds = new Set(approvedLeavesOnRef.map((l) => l.employeeId).filter(Boolean));
  const employeesOnLeave = onLeaveEmpIds.size;

  const attendanceOnRef = attendance.filter(
    (a) => getIstDateKey(a.workDate || a.date) === refDate
  );
  const presentEmpIds = new Set(
    attendanceOnRef
      .filter((a) => {
        const st = String(a.status || 'Present').toLowerCase();
        return (a.checkIn || st !== 'absent') && activeIds.has(a.employeeId);
      })
      .map((a) => a.employeeId)
  );
  const presentToday = presentEmpIds.size;

  const isHolidayRef = holidays.some(
    (h) => getIstDateKey(h.holidayDate || h.date) === refDate
  );
  const isWeekendRef = isWeekendDateKey(refDate);
  const eligibleCount = Math.max(activeEmployees - employeesOnLeave, 0);

  const absentToday =
    isHolidayRef || isWeekendRef
      ? 0
      : Math.max(
          activeEmps.filter((e) => !onLeaveEmpIds.has(e.id) && !presentEmpIds.has(e.id)).length,
          0
        );

  const attendanceRate =
    eligibleCount > 0 ? Math.round((presentToday / eligibleCount) * 1000) / 10 : 0;

  const pendingLeaveRequests = leaves.filter(
    (l) => String(l.status || '').toLowerCase() === 'pending'
  ).length;

  const openJobs = jobs.filter((j) => {
    const st = String(j.status || '').toUpperCase();
    return st === 'ACTIVE' || st === 'OPEN';
  });
  const openJobPositions = openJobs.length;
  const totalJobOpenings = openJobs.reduce((acc, j) => acc + Number(j.openings || 1), 0);

  const closedStages = new Set(['rejected', 'hired', 'offer declined', 'offer expired']);
  const pipelineApplicants = applicants.filter(
    (a) => !closedStages.has(String(a.stage || 'Applied').trim().toLowerCase())
  );
  const candidatesInPipeline = pipelineApplicants.length;

  const upcomingBirthdayList = activeEmps
    .map((e) => {
      if (!e.dob) return null;
      const occ = getNextOccurrenceDays(e.dob, r.todayKey);
      if (!occ || occ.diffDays < 0 || occ.diffDays > 30) return null;
      return { ...e, eventDate: occ.targetIso, daysUntil: occ.diffDays };
    })
    .filter(Boolean)
    .sort((a, b) => a.daysUntil - b.daysUntil);

  const upcomingAnniversaryList = activeEmps
    .map((e) => {
      if (!e.joiningDate) return null;
      const occ = getNextOccurrenceDays(e.joiningDate, r.todayKey);
      if (!occ || occ.diffDays < 0 || occ.diffDays > 30) return null;
      const joinYear = Number(e.joiningDate.slice(0, 4));
      const eventYear = Number(occ.targetIso.slice(0, 4));
      const years = eventYear - joinYear;
      if (years < 1) return null;
      return { ...e, eventDate: occ.targetIso, daysUntil: occ.diffDays, years };
    })
    .filter(Boolean)
    .sort((a, b) => a.daysUntil - b.daysUntil);

  // Attrition Rate = Exits in selected range / Total active+exited workforce in period * 100
  const exitedEmpIds = new Set();
  offboarding.forEach((o) => {
    const lwd = getIstDateKey(o.lastWorkingDate || o.lastWorkingDay || o.createdAt);
    const st = String(o.status || o.clearanceStatus || '').toLowerCase();
    if (st !== 'cancelled' && (!lwd || (lwd >= r.startDate && lwd <= r.endDate))) {
      if (o.employeeId || o.empId) exitedEmpIds.add(o.employeeId || o.empId);
    }
  });
  employees.forEach((e) => {
    if (!isEmployeeActiveRecord(e)) {
      const lwd = e.lastWorkingDate || getIstDateKey(e.createdAt);
      if (!lwd || (lwd >= r.startDate && lwd <= r.endDate)) {
        exitedEmpIds.add(e.id);
      }
    }
  });
  const exitCount = exitedEmpIds.size;
  const attritionRate =
    totalEmployees > 0 ? Math.round((exitCount / totalEmployees) * 1000) / 10 : 0;

  return {
    totalEmployees,
    activeEmployees,
    inactiveEmployees,
    newJoiners: newJoinersCurrent,
    newJoinersDelta,
    employeesOnLeave,
    presentToday,
    absentToday,
    isHolidayRef,
    isWeekendRef,
    eligibleCount,
    attendanceRate,
    pendingLeaveRequests,
    openJobPositions,
    totalJobOpenings,
    candidatesInPipeline,
    totalApplicants: applicants.length,
    upcomingBirthdays: upcomingBirthdayList.length,
    upcomingBirthdayList,
    upcomingAnniversaries: upcomingAnniversaryList.length,
    upcomingAnniversaryList,
    exitCount,
    attritionRate,
    refDate,
  };
}

export function buildHrAnalytics({
  employees = [],
  departments = [],
  attendance = [],
  leaves = [],
  jobs = [],
  applicants = [],
  offboarding = [],
  range,
}) {
  const r = range || resolveDateRange('30d');
  const activeEmps = employees.filter(isEmployeeActiveRecord);

  // A. Employee Status Overview
  const statusMap = new Map();
  employees.forEach((e) => {
    const key = isEmployeeActiveRecord(e) ? (e.status || 'Active') : 'Inactive';
    statusMap.set(key, (statusMap.get(key) || 0) + 1);
  });
  const employeeStatusSeries = Array.from(statusMap.entries()).map(([name, value]) => ({ name, value }));

  // B. Workforce Distribution (Department, Designation, Gender)
  const deptMap = new Map();
  departments.forEach((d) => {
    if (d?.name) deptMap.set(d.name, 0);
  });
  activeEmps.forEach((e) => {
    const dept = e.department || 'General';
    deptMap.set(dept, (deptMap.get(dept) || 0) + 1);
  });
  const departmentDistribution = Array.from(deptMap.entries())
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count);

  const desigMap = new Map();
  activeEmps.forEach((e) => {
    const d = e.designation || 'Staff';
    desigMap.set(d, (desigMap.get(d) || 0) + 1);
  });
  const designationDistribution = Array.from(desigMap.entries())
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 8);

  const genderMap = new Map();
  activeEmps.forEach((e) => {
    if (e.gender) {
      const label = e.gender.charAt(0).toUpperCase() + e.gender.slice(1).toLowerCase();
      genderMap.set(label, (genderMap.get(label) || 0) + 1);
    }
  });
  const genderDistribution = Array.from(genderMap.entries()).map(([name, value]) => ({ name, value }));

  // C. Attendance Analytics (daily buckets inside range, capped to <= 31 displayed points or aggregated cleanly)
  const attInRange = attendance.filter((a) => {
    const dk = getIstDateKey(a.workDate || a.date);
    return dk && dk >= r.startDate && dk <= r.endDate;
  });
  const attDayMap = new Map();
  attInRange.forEach((a) => {
    const dk = getIstDateKey(a.workDate || a.date);
    if (!attDayMap.has(dk)) {
      attDayMap.set(dk, { date: dk, label: dk.slice(5), present: 0, late: 0, absent: 0, total: 0 });
    }
    const bucket = attDayMap.get(dk);
    const st = String(a.status || 'Present').toLowerCase();
    bucket.total += 1;
    if (st === 'absent') {
      bucket.absent += 1;
    } else if (st === 'late') {
      bucket.late += 1;
      bucket.present += 1;
    } else {
      bucket.present += 1;
      if (a.checkIn && typeof a.checkIn === 'string') {
        const match = a.checkIn.match(/(\d{2}):(\d{2})/);
        if (match && Number(match[1]) * 60 + Number(match[2]) > 9 * 60 + 45) {
          bucket.late += 1;
        }
      }
    }
  });
  const attendanceTrend = Array.from(attDayMap.values())
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((b) => ({
      ...b,
      attendanceRate: b.total > 0 ? Math.round((b.present / b.total) * 100) : 0,
    }));

  // D. Leave Analytics (status, type, monthly trend)
  const leaveInRange = leaves.filter((l) => {
    const sd = getIstDateKey(l.startDate || l.submittedDate || l.createdAt);
    return !sd || (sd >= r.startDate && sd <= r.endDate);
  });
  const leaveStatusMap = new Map();
  const leaveTypeMap = new Map();
  const leaveMonthMap = new Map();

  leaveInRange.forEach((l) => {
    const st = l.status || 'Pending';
    leaveStatusMap.set(st, (leaveStatusMap.get(st) || 0) + 1);
    const tp = l.leaveType || 'Leave';
    leaveTypeMap.set(tp, (leaveTypeMap.get(tp) || 0) + 1);
    const mKey = getIstDateKey(l.startDate || l.createdAt).slice(0, 7);
    if (mKey) {
      if (!leaveMonthMap.has(mKey)) {
        leaveMonthMap.set(mKey, { month: mKey, requests: 0, days: 0, approved: 0 });
      }
      const b = leaveMonthMap.get(mKey);
      b.requests += 1;
      b.days += Number(l.days || 1);
      if (String(st).toLowerCase() === 'approved') b.approved += 1;
    }
  });

  const leaveByStatus = Array.from(leaveStatusMap.entries()).map(([name, value]) => ({ name, value }));
  const leaveByType = Array.from(leaveTypeMap.entries()).map(([name, count]) => ({ name, count }));
  const leaveMonthlyTrend = Array.from(leaveMonthMap.values()).sort((a, b) => a.month.localeCompare(b.month));

  // E. Recruitment Analytics
  const stageCounts = {
    openPositions: jobs.filter((j) => ['ACTIVE', 'OPEN'].includes(String(j.status || '').toUpperCase())).length,
    totalApplicants: applicants.length,
    shortlisted: 0,
    interview: 0,
    selected: 0,
    rejected: 0,
  };
  applicants.forEach((a) => {
    const s = String(a.stage || 'Applied').toLowerCase();
    if (s.includes('screen') || s.includes('shortlist')) stageCounts.shortlisted += 1;
    else if (s.includes('interview')) stageCounts.interview += 1;
    else if (s.includes('offer accepted') || s === 'hired' || s === 'selected' || s === 'offer') stageCounts.selected += 1;
    else if (s.includes('reject') || s.includes('declined') || s.includes('expired')) stageCounts.rejected += 1;
  });
  const recruitmentFunnel = [
    { stage: 'Open Jobs', count: stageCounts.openPositions },
    { stage: 'Applicants', count: stageCounts.totalApplicants },
    { stage: 'Screening', count: stageCounts.shortlisted },
    { stage: 'Interview', count: stageCounts.interview },
    { stage: 'Selected / Offer', count: stageCounts.selected },
    { stage: 'Rejected', count: stageCounts.rejected },
  ];

  // F. Employee Growth (monthly new joiners, exits, cumulative workforce)
  const monthBuckets = new Map();
  const startMonth = r.startDate.slice(0, 7);
  const endMonth = r.endDate.slice(0, 7);
  let [cy, cm] = startMonth.split('-').map(Number);
  const [ey, em] = endMonth.split('-').map(Number);
  let guard = 0;
  while ((cy < ey || (cy === ey && cm <= em)) && guard < 24) {
    const mStr = `${cy}-${String(cm).padStart(2, '0')}`;
    monthBuckets.set(mStr, { month: mStr, joiners: 0, exits: 0, headcount: 0 });
    cm += 1;
    if (cm > 12) {
      cm = 1;
      cy += 1;
    }
    guard += 1;
  }

  employees.forEach((e) => {
    if (e.joiningDate) {
      const jm = e.joiningDate.slice(0, 7);
      if (monthBuckets.has(jm)) monthBuckets.get(jm).joiners += 1;
    }
    if (!isEmployeeActiveRecord(e) && e.lastWorkingDate) {
      const xm = e.lastWorkingDate.slice(0, 7);
      if (monthBuckets.has(xm)) monthBuckets.get(xm).exits += 1;
    }
  });
  offboarding.forEach((o) => {
    const lwd = getIstDateKey(o.lastWorkingDate || o.lastWorkingDay);
    if (lwd && String(o.status || '').toLowerCase() !== 'cancelled') {
      const xm = lwd.slice(0, 7);
      if (monthBuckets.has(xm)) monthBuckets.get(xm).exits += 1;
    }
  });

  const sortedMonths = Array.from(monthBuckets.values()).sort((a, b) => a.month.localeCompare(b.month));
  sortedMonths.forEach((b) => {
    const monthEnd = `${b.month}-31`;
    b.headcount = employees.filter((e) => {
      const joined = !e.joiningDate || e.joiningDate <= monthEnd;
      const notExited = isEmployeeActiveRecord(e) || !e.lastWorkingDate || e.lastWorkingDate > monthEnd;
      return joined && notExited;
    }).length;
  });

  return {
    employeeStatusSeries,
    departmentDistribution,
    designationDistribution,
    genderDistribution,
    attendanceTrend,
    leaveByStatus,
    leaveByType,
    leaveMonthlyTrend,
    recruitmentFunnel,
    growthTrend: sortedMonths,
  };
}

export function buildOperationalLists({
  employees = [],
  leaves = [],
  jobs = [],
  applicants = [],
  holidays = [],
  auditLogs = [],
  announcements = [],
  onboarding = [],
  offboarding = [],
  kpis,
  todayKey,
}) {
  const refToday = todayKey || getIstDateKey(new Date());

  const pendingLeaves = leaves
    .filter((l) => String(l.status || '').toLowerCase() === 'pending')
    .sort((a, b) => String(b.createdAt || b.submittedDate || '').localeCompare(String(a.createdAt || a.submittedDate || '')));

  const recentJoiners = [...employees]
    .filter(isEmployeeActiveRecord)
    .sort((a, b) => String(b.joiningDate || b.createdAt || '').localeCompare(String(a.joiningDate || a.createdAt || '')))
    .slice(0, 6);

  const upcomingHolidays = holidays
    .map((h) => ({
      ...h,
      holidayDate: getIstDateKey(h.holidayDate || h.date),
    }))
    .filter((h) => h.holidayDate && h.holidayDate >= refToday)
    .sort((a, b) => a.holidayDate.localeCompare(b.holidayDate))
    .slice(0, 5);

  const hrAnnouncements = announcements
    .filter((a) => String(a.status || 'Published').toLowerCase() !== 'draft')
    .slice(0, 4);

  const activityItems = [];
  auditLogs.forEach((evt) => {
    activityItems.push({
      id: `audit-${evt.id}`,
      type: evt.category || 'System',
      title: evt.summary || evt.description || evt.action,
      actor: evt.actor || evt.actorId || 'System',
      timestamp: evt.timestamp || evt.createdAt || '',
      module: evt.module || 'Audit',
    });
  });
  leaves.slice(0, 8).forEach((l) => {
    activityItems.push({
      id: `leave-${l.id}`,
      type: 'Leave',
      title: `${l.employeeName || l.employeeId} — ${l.leaveType} (${l.status})`,
      actor: l.reviewedBy || l.employeeName || l.employeeId,
      timestamp: l.createdAt || l.submittedDate || '',
      module: 'Leaves',
    });
  });
  onboarding.slice(0, 5).forEach((c) => {
    activityItems.push({
      id: `onb-${c.id}`,
      type: 'Onboarding',
      title: `Onboarding: ${c.name} (${c.status || 'In Progress'})`,
      actor: c.department || 'HR',
      timestamp: c.createdAt || c.joiningDate || '',
      module: 'Onboarding',
    });
  });
  offboarding.slice(0, 5).forEach((o) => {
    activityItems.push({
      id: `off-${o.id}`,
      type: 'Offboarding',
      title: `Exit Initiated: ${o.name || o.employeeId} (${o.status || 'Pending'})`,
      actor: o.department || 'HR',
      timestamp: o.createdAt || o.lastWorkingDay || '',
      module: 'Offboarding',
    });
  });

  const recentActivities = activityItems
    .sort((a, b) => String(b.timestamp || '').localeCompare(String(a.timestamp || '')))
    .slice(0, 10);

  return {
    pendingLeaves,
    recentJoiners,
    upcomingBirthdays: kpis?.upcomingBirthdayList || [],
    upcomingAnniversaries: kpis?.upcomingAnniversaryList || [],
    upcomingHolidays,
    hrAnnouncements,
    recentActivities,
    openJobs: jobs.filter((j) => ['ACTIVE', 'OPEN'].includes(String(j.status || '').toUpperCase())).slice(0, 5),
    recentCandidates: applicants.slice(0, 5),
  };
}
