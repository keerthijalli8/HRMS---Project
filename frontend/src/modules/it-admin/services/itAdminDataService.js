import { apiClient, hasBackendSession } from '../../../api/index.js';

const TIMEZONE = 'Asia/Kolkata';

function unwrapList(res) {
  if (Array.isArray(res)) return res;
  if (Array.isArray(res?.data)) return res.data;
  return [];
}

function settledList(result, transform = (x) => x) {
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

export function getItIstDateKey(input = new Date()) {
  if (!input) return '';
  if (typeof input === 'string' && /^\d{4}-\d{2}-\d{2}/.test(input.trim())) {
    return input.trim().slice(0, 10);
  }
  const dt = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(dt.getTime())) return '';
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(dt);
}

export function addDaysIt(dateKey, delta) {
  if (!dateKey || !/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return '';
  const [y, m, d] = dateKey.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + delta)).toISOString().slice(0, 10);
}

export function isWeekendIt(dateKey) {
  if (!dateKey || !/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return false;
  const [y, m, d] = dateKey.split('-').map(Number);
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return dow === 0 || dow === 6;
}

export function resolveItDateRange(preset = 'today', customStart = '', customEnd = '', now = new Date()) {
  const todayKey = getItIstDateKey(now);
  let startDate = todayKey;
  let endDate = todayKey;

  if (preset === 'today') {
    startDate = todayKey;
    endDate = todayKey;
  } else if (preset === 'weekly') {
    startDate = addDaysIt(todayKey, -6);
  } else if (preset === 'monthly') {
    startDate = `${todayKey.slice(0, 7)}-01`;
  } else if (preset === 'custom') {
    const s = /^\d{4}-\d{2}-\d{2}$/.test(customStart) ? customStart : todayKey;
    const e = /^\d{4}-\d{2}-\d{2}$/.test(customEnd) ? customEnd : todayKey;
    startDate = s <= e ? s : e;
    endDate = e >= s ? e : s;
  }

  return { preset, todayKey, startDate, endDate };
}

export function normalizeAssetStatus(rawStatus) {
  const s = String(rawStatus || 'available').trim().toLowerCase();
  if (s === 'available' || s === 'in stock' || s === 'stock') return 'available';
  if (s === 'assigned' || s === 'allocated') return 'assigned';
  if (s === 'in repair' || s === 'maintenance' || s === 'under maintenance' || s === 'repair') return 'maintenance';
  if (s === 'overdue return') return 'overdue';
  if (s === 'retired' || s === 'decommissioned') return 'retired';
  return s;
}

export function isSuperAdminRole(emp) {
  if (!emp || typeof emp !== 'object') return false;
  const roleList = Array.isArray(emp.roles) ? emp.roles : [];
  const candidates = [emp.role, emp.systemRole, emp.designation, ...roleList];
  return candidates.some((value) => {
    const norm = String(value || '').trim().toUpperCase().replace(/[\s-]+/g, '_');
    return (
      norm === 'SUPER_ADMIN' ||
      norm === 'SUPER_ADMINISTRATOR' ||
      norm === 'PLATFORM_ADMIN'
    );
  });
}

export function isOrganizationalEmployee(emp) {
  return Boolean(emp) && !isSuperAdminRole(emp);
}

export function isItEmployee(emp) {
  if (!isOrganizationalEmployee(emp)) return false;
  const dept = String(emp.department || '').toLowerCase();
  const desig = String(emp.designation || '').toLowerCase();
  const role = String(emp.role || '').toUpperCase();
  return (
    role === 'IT_ADMIN' ||
    dept.includes('it') ||
    dept.includes('infrastructure') ||
    dept.includes('information technology') ||
    desig.includes('it ') ||
    desig.includes('systems')
  );
}

export function isActiveEmployee(emp) {
  if (!emp) return false;
  if (emp.is_active === 0 || emp.isActive === false || emp.isActive === 0) return false;
  const st = String(emp.status || emp.employment_status || 'Active').trim().toLowerCase();
  return !['inactive', 'deactivated', 'terminated', 'resigned', 'disabled'].includes(st);
}

export function computeWorkingMinutes(checkIn, checkOut, breakMinutes = 0) {
  if (!checkIn || !checkOut) return null;
  const parseTime = (val) => {
    const str = String(val).trim();
    if (/^\d{4}-\d{2}-\d{2}/.test(str)) {
      const ms = Date.parse(str);
      return Number.isFinite(ms) ? ms : null;
    }
    const m = str.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)?$/i);
    if (!m) return null;
    let h = Number(m[1]);
    const min = Number(m[2]);
    const sec = Number(m[3] || 0);
    const ap = (m[4] || '').toUpperCase();
    if (ap === 'PM' && h < 12) h += 12;
    if (ap === 'AM' && h === 12) h = 0;
    return Date.UTC(2026, 0, 1, h, min, sec);
  };

  const t1 = parseTime(checkIn);
  const t2 = parseTime(checkOut);
  if (t1 === null || t2 === null || t2 < t1) return null;
  const mins = Math.max(0, Math.round((t2 - t1) / 60000) - Number(breakMinutes || 0));
  return mins;
}

export function formatMinutesAsHours(mins) {
  if (mins === null || mins === undefined || !Number.isFinite(mins)) return '—';
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `${h}h ${String(m).padStart(2, '0')}m`;
}

export function detectLateArrival(rec) {
  const st = String(rec?.status || '').toLowerCase();
  if (st.includes('late')) return true;
  if (!rec?.checkIn) return false;
  const str = String(rec.checkIn).trim();
  let hours = null;
  let minutes = null;
  if (str.includes('T')) {
    const dt = new Date(str);
    if (!Number.isNaN(dt.getTime())) {
      const hm = new Intl.DateTimeFormat('en-GB', {
        timeZone: TIMEZONE,
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      }).format(dt);
      const parts = hm.split(':').map(Number);
      hours = parts[0];
      minutes = parts[1];
    }
  } else {
    const m = str.match(/(\d{1,2}):(\d{2})\s*(AM|PM)?/i);
    if (m) {
      hours = Number(m[1]);
      minutes = Number(m[2]);
      const ap = (m[3] || '').toUpperCase();
      if (ap === 'PM' && hours < 12) hours += 12;
      if (ap === 'AM' && hours === 12) hours = 0;
    }
  }
  if (hours === null) return false;
  return hours * 60 + minutes > 9 * 60 + 45;
}

export async function fetchItAdminOperationalData({ signal } = {}) {
  const empty = { status: 'ok', error: '', data: [] };
  if (!hasBackendSession()) {
    return {
      isBackend: false,
      fetchedAt: new Date().toISOString(),
      assets: empty,
      software: empty,
      tickets: empty,
      employees: empty,
      departments: empty,
      attendance: empty,
      leaves: empty,
      leaveBalances: null,
      holidays: empty,
      auditLogs: empty,
      permissions: null,
    };
  }

  const reqOpts = signal ? { signal } : undefined;
  const results = await Promise.allSettled([
    apiClient.get('/v1/it/assets', reqOpts),
    apiClient.get('/v1/it/software', reqOpts),
    apiClient.get('/v1/support/tickets', reqOpts),
    apiClient.get('/v1/employees?includeInactive=true', reqOpts),
    apiClient.get('/v1/departments', reqOpts),
    apiClient.get('/v1/attendance', reqOpts),
    apiClient.get('/v1/leaves', reqOpts),
    apiClient.get('/v1/leaves/balances', reqOpts),
    apiClient.get('/v1/holidays', reqOpts),
    apiClient.get('/v1/audit-logs', reqOpts),
    apiClient.get('/v1/permissions/me', reqOpts),
  ]);

  const [
    assetRes,
    swRes,
    ticketRes,
    empRes,
    deptRes,
    attRes,
    leaveRes,
    balRes,
    holRes,
    auditRes,
    permRes,
  ] = results;

  return {
    isBackend: true,
    fetchedAt: new Date().toISOString(),
    assets: settledList(assetRes),
    software: settledList(swRes),
    tickets: settledList(ticketRes),
    employees: settledList(empRes),
    departments: settledList(deptRes),
    attendance: settledList(attRes),
    leaves: settledList(leaveRes),
    leaveBalances: balRes.status === 'fulfilled' ? balRes.value?.data || null : null,
    holidays: settledList(holRes),
    auditLogs: settledList(auditRes),
    permissions: permRes.status === 'fulfilled' ? permRes.value?.data || null : null,
  };
}

export function computeItDashboardKpis({
  assets = [],
  tickets = [],
  pendingAccessRequests = [],
  employees = [],
  attendance = [],
  leaves = [],
  holidays = [],
  currentUser = null,
  todayKey = getItIstDateKey(new Date()),
}) {
  const totalAssets = assets.length;
  const assignedAssets = assets.filter((a) => normalizeAssetStatus(a.status) === 'assigned').length;
  const availableAssets = assets.filter((a) => normalizeAssetStatus(a.status) === 'available').length;
  const maintenanceAssets = assets.filter((a) => normalizeAssetStatus(a.status) === 'maintenance').length;

  const isTicketResolved = (t) => ['resolved', 'closed'].includes(String(t.status || '').toLowerCase());
  const activeSupportTickets = tickets.filter((t) => !isTicketResolved(t)).length;
  const resolvedSupportTickets = tickets.filter(isTicketResolved).length;

  const pendingAccess = pendingAccessRequests.filter((r) => String(r.status || '').toLowerCase() === 'pending').length;
  const pendingTicketRequests = tickets.filter((t) =>
    ['open', 'on hold', 'pending'].includes(String(t.status || '').toLowerCase())
  ).length;
  const pendingItRequests = pendingAccess + pendingTicketRequests;

  const superAdminIds = new Set(
    employees.filter(isSuperAdminRole).map((e) => e.id).filter(Boolean)
  );
  const orgEmps = employees.filter(isOrganizationalEmployee);
  const activeEmps = orgEmps.filter(isActiveEmployee);
  const itEmps = activeEmps.filter(isItEmployee);
  const totalItEmployees = itEmps.length;
  const totalOrgEmployees = activeEmps.length;

  // Determine workforce scope for Attendance/Leave KPIs honestly based on user role
  const role = String(currentUser?.role || currentUser?.systemRole || '').trim().toUpperCase();
  const hasOrgAttendanceScope = ['SUPER_ADMIN', 'ADMIN', 'HR', 'HR_ADMIN', 'MANAGER', 'TEAM_LEAD'].includes(role);
  const scopedEmps = hasOrgAttendanceScope
    ? activeEmps
    : activeEmps.filter((e) => e.id === (currentUser?.employeeId || currentUser?.id));
  const scopedEmpIds = new Set(scopedEmps.map((e) => e.id));

  const orgLeaves = leaves.filter((l) => !superAdminIds.has(l.employeeId));
  const approvedTodayLeaves = orgLeaves.filter((l) => {
    if (String(l.status || '').toLowerCase() !== 'approved') return false;
    const s = getItIstDateKey(l.startDate || l.fromDate);
    const e = getItIstDateKey(l.endDate || l.toDate || l.startDate);
    return s && e && s <= todayKey && todayKey <= e;
  });
  const onLeaveIds = new Set(approvedTodayLeaves.map((l) => l.employeeId).filter(Boolean));
  const employeesOnLeave = onLeaveIds.size;

  const attToday = attendance.filter(
    (a) => !superAdminIds.has(a.employeeId) && getItIstDateKey(a.workDate || a.date) === todayKey
  );
  const presentIds = new Set(
    attToday
      .filter((a) => String(a.status || 'Present').toLowerCase() !== 'absent' && a.checkIn)
      .map((a) => a.employeeId)
  );
  const presentToday = presentIds.size;

  const isHolidayToday = holidays.some((h) => getItIstDateKey(h.holidayDate || h.date) === todayKey);
  const isWeekendToday = isWeekendIt(todayKey);

  const absentToday =
    isHolidayToday || isWeekendToday
      ? 0
      : Math.max(
          Array.from(scopedEmpIds).filter((id) => !onLeaveIds.has(id) && !presentIds.has(id)).length,
          0
        );

  const pendingLeaveRequests = orgLeaves.filter(
    (l) => String(l.status || '').toLowerCase() === 'pending'
  ).length;

  // Optional 30d ticket resolution % comparison only when historical tickets exist (>7d old)
  const cutoff7 = addDaysIt(todayKey, -7);
  const recentTickets = tickets.filter((t) => getItIstDateKey(t.createdAt) >= cutoff7);
  const olderTickets = tickets.filter((t) => {
    const dk = getItIstDateKey(t.createdAt);
    return dk && dk < cutoff7;
  });
  const ticketTrendDelta =
    olderTickets.length > 0 && recentTickets.length > 0
      ? Math.round(((recentTickets.length - olderTickets.length) / olderTickets.length) * 1000) / 10
      : null;

  return {
    totalAssets,
    assignedAssets,
    availableAssets,
    maintenanceAssets,
    activeSupportTickets,
    pendingItRequests,
    pendingAccessCount: pendingAccess,
    resolvedSupportTickets,
    ticketResolutionRate: tickets.length > 0 ? Math.round((resolvedSupportTickets / tickets.length) * 100) : null,
    ticketTrendDelta,
    totalItEmployees,
    totalOrgEmployees,
    presentToday,
    absentToday,
    employeesOnLeave,
    pendingLeaveRequests,
    isHolidayToday,
    isWeekendToday,
    hasOrgAttendanceScope,
    scopedEmployeeCount: scopedEmpIds.size,
  };
}

export function buildItAttendanceWorkspace({
  employees = [],
  attendance = [],
  leaves = [],
  holidays = [],
  range,
  currentUser = null,
}) {
  const r = range || resolveItDateRange('today');
  const todayKey = r.todayKey;
  const superAdminIds = new Set(
    employees.filter(isSuperAdminRole).map((e) => e.id).filter(Boolean)
  );
  const orgEmps = employees.filter(isOrganizationalEmployee);
  const activeEmps = orgEmps.filter(isActiveEmployee);
  const empById = new Map(orgEmps.map((e) => [e.id, e]));

  const role = String(currentUser?.role || currentUser?.systemRole || '').trim().toUpperCase();
  const hasOrgScope = ['SUPER_ADMIN', 'ADMIN', 'HR', 'HR_ADMIN', 'MANAGER', 'TEAM_LEAD'].includes(role);
  const accessibleEmps = hasOrgScope
    ? activeEmps
    : activeEmps.filter((e) => e.id === (currentUser?.employeeId || currentUser?.id));

  const orgAttendance = attendance.filter((rec) => !superAdminIds.has(rec.employeeId));
  const orgLeaves = leaves.filter((l) => !superAdminIds.has(l.employeeId));

  const enrichedLogs = orgAttendance.map((rec) => {
    const emp = empById.get(rec.employeeId);
    const workDate = getItIstDateKey(rec.workDate || rec.date);
    const isLate = detectLateArrival(rec);
    const rawStatus = String(rec.status || 'Present').trim();
    const displayStatus =
      rawStatus.toLowerCase() === 'present' && isLate ? 'Late' : rawStatus;
    const workedMins = computeWorkingMinutes(rec.checkIn, rec.checkOut, rec.breakMinutes);

    return {
      id: rec.id || `${rec.employeeId}-${workDate}`,
      employeeId: rec.employeeId,
      employeeName: emp?.name || rec.employeeId,
      department: emp?.department || 'IT Infrastructure',
      designation: emp?.designation || emp?.role || 'Staff',
      workDate,
      checkIn: rec.checkIn || '—',
      checkOut: rec.checkOut || '—',
      workingHours: workedMins !== null ? formatMinutesAsHours(workedMins) : rec.checkIn && !rec.checkOut ? 'In Progress' : '—',
      workedMins: workedMins ?? 0,
      workMode: rec.workMode || 'office',
      status: displayStatus,
      isLate,
      notes: rec.notes || '',
    };
  });

  const logsInRange = enrichedLogs.filter(
    (log) => log.workDate && log.workDate >= r.startDate && log.workDate <= r.endDate
  );

  // Today summary metrics
  const approvedTodayIds = new Set(
    orgLeaves
      .filter((l) => {
        if (String(l.status || '').toLowerCase() !== 'approved') return false;
        const s = getItIstDateKey(l.startDate || l.fromDate);
        const e = getItIstDateKey(l.endDate || l.toDate || l.startDate);
        return s && e && s <= todayKey && todayKey <= e;
      })
      .map((l) => l.employeeId)
  );

  const todayLogs = enrichedLogs.filter((l) => l.workDate === todayKey);
  const presentTodayIds = new Set(
    todayLogs.filter((l) => String(l.status).toLowerCase() !== 'absent').map((l) => l.employeeId)
  );
  const lateTodayCount = todayLogs.filter((l) => l.isLate).length;
  const isHolidayOrWeekend =
    holidays.some((h) => getItIstDateKey(h.holidayDate || h.date) === todayKey) || isWeekendIt(todayKey);

  // For single-day / today view, include absent/on-leave accessible staff who have no punch record so IT Admin sees complete daily accountability
  let displayRows = [...logsInRange];
  if (r.startDate === r.endDate) {
    const targetDay = r.startDate;
    const targetHolidayOrWknd =
      holidays.some((h) => getItIstDateKey(h.holidayDate || h.date) === targetDay) || isWeekendIt(targetDay);
    const punchedOnTarget = new Set(logsInRange.map((l) => l.employeeId));
    const onLeaveOnTarget = new Set(
      orgLeaves
        .filter((l) => {
          if (String(l.status || '').toLowerCase() !== 'approved') return false;
          const s = getItIstDateKey(l.startDate || l.fromDate);
          const e = getItIstDateKey(l.endDate || l.toDate || l.startDate);
          return s && e && s <= targetDay && targetDay <= e;
        })
        .map((l) => l.employeeId)
    );

    accessibleEmps.forEach((emp) => {
      if (punchedOnTarget.has(emp.id)) return;
      if (onLeaveOnTarget.has(emp.id)) {
        displayRows.push({
          id: `leave-${emp.id}-${targetDay}`,
          employeeId: emp.id,
          employeeName: emp.name,
          department: emp.department,
          designation: emp.designation,
          workDate: targetDay,
          checkIn: '—',
          checkOut: '—',
          workingHours: '—',
          workedMins: 0,
          workMode: '—',
          status: 'On Leave',
          isLate: false,
          notes: 'Approved Leave',
        });
      } else if (!targetHolidayOrWknd && targetDay <= todayKey) {
        displayRows.push({
          id: `absent-${emp.id}-${targetDay}`,
          employeeId: emp.id,
          employeeName: emp.name,
          department: emp.department,
          designation: emp.designation,
          workDate: targetDay,
          checkIn: '—',
          checkOut: '—',
          workingHours: '—',
          workedMins: 0,
          workMode: '—',
          status: 'Absent',
          isLate: false,
          notes: 'No check-in recorded',
        });
      }
    });
  }

  const totalAccessible = accessibleEmps.length;
  const presentTodayCount = presentTodayIds.size;
  const onLeaveTodayCount = accessibleEmps.filter((e) => approvedTodayIds.has(e.id)).length;
  const absentTodayCount = isHolidayOrWeekend
    ? 0
    : accessibleEmps.filter((e) => !approvedTodayIds.has(e.id) && !presentTodayIds.has(e.id)).length;
  const eligible = Math.max(totalAccessible - onLeaveTodayCount, 0);
  const attendancePercentage = eligible > 0 ? Math.round((presentTodayCount / eligible) * 1000) / 10 : 0;

  // Monthly/Period Summary per employee
  const summaryByEmp = new Map();
  accessibleEmps.forEach((emp) => {
    summaryByEmp.set(emp.id, {
      employeeId: emp.id,
      employeeName: emp.name,
      department: emp.department,
      designation: emp.designation,
      presentDays: 0,
      lateDays: 0,
      absentDays: 0,
      totalWorkedMins: 0,
    });
  });
  logsInRange.forEach((log) => {
    if (!summaryByEmp.has(log.employeeId)) {
      summaryByEmp.set(log.employeeId, {
        employeeId: log.employeeId,
        employeeName: log.employeeName,
        department: log.department,
        designation: log.designation,
        presentDays: 0,
        lateDays: 0,
        absentDays: 0,
        totalWorkedMins: 0,
      });
    }
    const row = summaryByEmp.get(log.employeeId);
    if (String(log.status).toLowerCase() === 'absent') {
      row.absentDays += 1;
    } else {
      row.presentDays += 1;
      if (log.isLate) row.lateDays += 1;
      row.totalWorkedMins += Number(log.workedMins || 0);
    }
  });

  const monthlySummary = Array.from(summaryByEmp.values()).map((row) => ({
    ...row,
    totalHoursFormatted: formatMinutesAsHours(row.totalWorkedMins),
  }));

  return {
    summary: {
      totalEmployees: totalAccessible,
      presentToday: presentTodayCount,
      absentToday: absentTodayCount,
      onLeave: onLeaveTodayCount,
      lateArrivals: lateTodayCount,
      attendancePercentage,
      hasOrgScope,
      isHolidayOrWeekend,
    },
    records: displayRows,
    allHistoryLogs: enrichedLogs,
    monthlySummary,
  };
}

export function buildItLeaveWorkspace({
  employees = [],
  leaves = [],
  permissions = null,
  currentUser = null,
  todayKey = getItIstDateKey(new Date()),
}) {
  const superAdminIds = new Set(
    employees.filter(isSuperAdminRole).map((e) => e.id).filter(Boolean)
  );
  const orgEmps = employees.filter(isOrganizationalEmployee);
  const empById = new Map(orgEmps.map((e) => [e.id, e]));
  const enrichedLeaves = leaves
    .filter((l) => !superAdminIds.has(l.employeeId))
    .map((l) => {
    const emp = empById.get(l.employeeId);
    const startDate = getItIstDateKey(l.startDate || l.fromDate);
    const endDate = getItIstDateKey(l.endDate || l.toDate || l.startDate);
    return {
      ...l,
      employeeName: l.employeeName || emp?.name || l.employeeId,
      department: l.department || emp?.department || 'General',
      designation: emp?.designation || emp?.role || 'Staff',
      startDate,
      endDate,
      daysCount: Number(l.daysCount ?? l.days ?? 1),
      requestDate: getItIstDateKey(l.submittedDate || l.createdAt) || '—',
      reason: l.reason || l.appliedReason || '—',
      status: l.status || 'Pending',
    };
  });

  const pending = enrichedLeaves.filter((l) => String(l.status).toLowerCase() === 'pending');
  const approved = enrichedLeaves.filter((l) => String(l.status).toLowerCase() === 'approved');
  const rejected = enrichedLeaves.filter((l) => String(l.status).toLowerCase() === 'rejected');
  const currentlyOnLeave = approved.filter(
    (l) => l.startDate && l.endDate && l.startDate <= todayKey && todayKey <= l.endDate
  );
  const upcomingLeaves = enrichedLeaves.filter(
    (l) =>
      ['approved', 'pending'].includes(String(l.status).toLowerCase()) &&
      l.startDate &&
      l.startDate > todayKey
  );

  const leaveActions = permissions?.actions?.Leaves || {};
  const role = String(currentUser?.role || currentUser?.systemRole || '').trim().toUpperCase();
  const backendAllowsApproval =
    ['SUPER_ADMIN', 'ADMIN', 'HR', 'HR_ADMIN', 'MANAGER', 'TEAM_LEAD'].includes(role) &&
    (Boolean(leaveActions['Approve Leave']) || Boolean(leaveActions['Reject Leave']));

  return {
    summary: {
      totalRequests: enrichedLeaves.length,
      pendingRequests: pending.length,
      approvedRequests: approved.length,
      rejectedRequests: rejected.length,
      currentlyOnLeave: currentlyOnLeave.length,
      upcomingLeaves: upcomingLeaves.length,
    },
    leaves: enrichedLeaves,
    canApproveLeave: Boolean(leaveActions['Approve Leave']) && backendAllowsApproval,
    canRejectLeave: Boolean(leaveActions['Reject Leave']) && backendAllowsApproval,
    canApplyLeave: leaveActions['Apply for Leave'] !== false,
    hasOrgLeaveScope: ['SUPER_ADMIN', 'ADMIN', 'HR', 'HR_ADMIN', 'MANAGER', 'TEAM_LEAD'].includes(role),
  };
}
