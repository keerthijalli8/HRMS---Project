// src/services/leaveService.js
// Frontend service layer backed by /src/data/mockLeaves.js & localStorage.
// Designed so a real REST/GraphQL API can replace these async methods without changing any UI components.

import { apiClient, hasBackendSession } from '../../../api/index.js';
import { MOCK_LEAVE_BALANCES, MOCK_LEAVE_REQUESTS } from '../data/mockLeaves.js';
import { INITIAL_HOLIDAYS } from '../data/employee.js';
import { LEAVE_POLICY } from '../config/leavePolicy.js';
import { getFinalStatus } from '../utils/leaveStatus.js';

const STORAGE_BALANCES_KEY = 'hrms_emp_leave_balances_v2';
const STORAGE_REQUESTS_KEY = 'hrms_emp_leave_requests_v2';
export const LEAVE_SYNC_STORAGE_KEY = 'hrms_leave_sync_ts';

const EMPTY_BALANCES = {
  casual: { total: 12, used: 0, available: 0, pending: 0 },
  sick: { total: 8, used: 0, available: 0, pending: 0 },
  earned: { total: 15, used: 0, available: 0, pending: 0 },
  compoff: { total: 0, used: 0, available: 0, pending: 0 },
};

export function notifyLeaveUpdated(detail = {}) {
  const ts = String(Date.now());
  try {
    localStorage.setItem(LEAVE_SYNC_STORAGE_KEY, ts);
    localStorage.setItem('hrms_leave_updated', JSON.stringify({ ...detail, ts }));
  } catch {
    // Ignore storage quota or private mode issues
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('hrms:leaves-updated', { detail: { ...detail, ts } }));
    window.dispatchEvent(new CustomEvent('hrms_leave_updated', { detail: { ...detail, ts } }));
  }
}

export function syncLocalLeaveDecision(leaveId, nextStatus, remark = '', reviewerName = 'Manager') {
  try {
    const raw = localStorage.getItem(STORAGE_REQUESTS_KEY);
    if (!raw) {
      notifyLeaveUpdated({ id: leaveId, status: nextStatus });
      return false;
    }
    const list = JSON.parse(raw);
    if (!Array.isArray(list)) {
      notifyLeaveUpdated({ id: leaveId, status: nextStatus });
      return false;
    }

    let matchedReq = null;
    const updatedList = list.map((item) => {
      if (String(item.id) !== String(leaveId)) return item;
      matchedReq = item;
      const existingApprovals = Array.isArray(item.approvals) ? item.approvals : [];
      const hasManagerStep = existingApprovals.some((a) => String(a.role).toUpperCase() === 'MANAGER');
      const updatedApprovals = existingApprovals.length > 0
        ? existingApprovals.map((a, idx) =>
            (hasManagerStep ? String(a.role).toUpperCase() === 'MANAGER' : idx === 0)
              ? {
                  ...a,
                  name: reviewerName || a.name,
                  decision: nextStatus,
                  remark: remark || nextStatus,
                  decidedAt: new Date().toISOString()
                }
              : a
          )
        : [
            {
              role: 'MANAGER',
              name: reviewerName || 'Manager',
              decision: nextStatus,
              remark: remark || nextStatus,
              decidedAt: new Date().toISOString()
            }
          ];
      return {
        ...item,
        status: nextStatus,
        approvals: updatedApprovals
      };
    });

    if (matchedReq && String(matchedReq.status).toLowerCase() === 'pending') {
      localStorage.setItem(STORAGE_REQUESTS_KEY, JSON.stringify(updatedList));

      const rawBalances = localStorage.getItem(STORAGE_BALANCES_KEY);
      if (rawBalances) {
        const balances = JSON.parse(rawBalances);
        const balKey = resolveBalanceKey(matchedReq.leaveType);
        const days = Number(matchedReq.days || 1);
        if (balKey && balances && typeof balances === 'object' && balances[balKey]) {
          const cur = balances[balKey];
          const nextPending = Math.max(0, Number(cur.pending || 0) - days);
          const nextUsed = nextStatus === 'Approved' ? Number(cur.used || 0) + days : Number(cur.used || 0);
          const total = Number(cur.total || 0);
          balances[balKey] = {
            ...cur,
            pending: nextPending,
            used: nextUsed,
            available: Math.max(0, total - nextUsed - nextPending)
          };
          localStorage.setItem(STORAGE_BALANCES_KEY, JSON.stringify(balances));
        }
      }

      if (!hasBackendSession()) {
        try {
          const rawNotifs = localStorage.getItem('hrms_emp_notifications');
          const notifs = rawNotifs ? JSON.parse(rawNotifs) : [];
          if (Array.isArray(notifs)) {
            const newNotif = {
              id: `NOTIF_LOCAL_${Date.now()}`,
              category: 'leave',
              icon: nextStatus === 'Approved' ? 'check-circle' : 'x-circle',
              title: `Leave Request ${nextStatus}`,
              message: `Your ${matchedReq.leaveType || 'leave'} (${matchedReq.fromDate || ''} to ${matchedReq.toDate || ''}) was ${nextStatus.toLowerCase()} by ${reviewerName || 'Manager'}.`,
              isRead: false,
              createdAt: new Date().toISOString()
            };
            localStorage.setItem('hrms_emp_notifications', JSON.stringify([newNotif, ...notifs]));
          }
        } catch {
          // Ignore notification storage failure in demo mode
        }
      }

      notifyLeaveUpdated({ id: leaveId, status: nextStatus });
      return true;
    }
  } catch {
    // Fallback to firing notification event only
  }
  notifyLeaveUpdated({ id: leaveId, status: nextStatus });
  return false;
}

<<<<<<< HEAD
=======
export function hasBackendSession() {
  const token = getStoredToken();
  return Boolean(token && !token.startsWith('hrms-test-only:'));
}

>>>>>>> fa47073 (chnages leaves front end and backend)
function mapServerLeaveToUi(row) {
  const decisionStatus = row.status === 'Withdrawn' ? 'Cancelled' : (row.status || 'Pending');
  return {
    id: row.id,
    leaveType: row.leaveType,
    fromDate: row.startDate || row.fromDate,
    toDate: row.endDate || row.toDate,
    days: Number(row.days || row.daysCount || 1),
    reason: row.reason || '',
    status: decisionStatus,
    appliedOn: row.createdAt || new Date().toISOString(),
    approvals: [
      {
        role: 'MANAGER',
        name: row.reviewedByName || row.reviewedBy || 'Manager',
        decision: decisionStatus,
        remark: row.reviewComment || (decisionStatus === 'Pending' ? 'Awaiting approval.' : decisionStatus),
        decidedAt: decisionStatus === 'Pending' ? null : (row.createdAt || null)
      }
    ]
  };
}

function mergeBalancesFromApi(apiData) {
<<<<<<< HEAD
  const fallbackBal = hasBackendSession() ? EMPTY_BALANCES : MOCK_LEAVE_BALANCES;
  if (!apiData) return load(STORAGE_BALANCES_KEY, fallbackBal);
  const base = hasBackendSession()
    ? JSON.parse(JSON.stringify(EMPTY_BALANCES))
    : { ...MOCK_LEAVE_BALANCES };
  ['casual', 'sick', 'earned', 'compoff'].forEach((k) => {
=======
  if (!apiData) throw new Error('Leave balance API returned no data.');
  const base = {};
  ['casual', 'sick', 'earned'].forEach((k) => {
>>>>>>> fa47073 (chnages leaves front end and backend)
    if (apiData[k]) {
      base[k] = {
        ...(base[k] || {}),
        total: apiData[k].total ?? 0,
        used: apiData[k].used ?? 0,
        available: apiData[k].available ?? 0,
        pending: apiData[k].pending ?? base[k]?.pending ?? 0
      };
    }
  });
  return base;
}

function load(key, defaultVal) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : defaultVal;
  } catch {
    return defaultVal;
  }
}

function save(key, val) {
  try {
    localStorage.setItem(key, JSON.stringify(val));
  } catch {
    // ignore storage quota errors
  }
}

function resolveBalanceKey(leaveType = '') {
  const lower = String(leaveType).toLowerCase();
  if (lower.includes('casual')) return 'casual';
  if (lower.includes('sick')) return 'sick';
  if (lower.includes('earned')) return 'earned';
  return null;
}

/**
 * Calculates working days between two YYYY-MM-DD dates (inclusive), excluding weekends and known holidays.
 */
export function calculateWorkingDays(startDateStr, endDateStr, holidays = INITIAL_HOLIDAYS) {
  if (!startDateStr || !endDateStr) return 0;
  const start = new Date(`${startDateStr}T00:00:00`);
  const end = new Date(`${endDateStr}T00:00:00`);

  if (isNaN(start.getTime()) || isNaN(end.getTime()) || start > end) return 0;

  const holidayDates = new Set((holidays || []).map((h) => h.date));
  let count = 0;
  const cur = new Date(start);

  while (cur <= end) {
    const dayOfWeek = cur.getDay(); // 0 = Sunday, 6 = Saturday
    const yyyy = cur.getFullYear();
    const mm = String(cur.getMonth() + 1).padStart(2, '0');
    const dd = String(cur.getDate()).padStart(2, '0');
    const dateStr = `${yyyy}-${mm}-${dd}`;

    if (dayOfWeek !== 0 && dayOfWeek !== 6 && !holidayDates.has(dateStr)) {
      count++;
    }
    cur.setDate(cur.getDate() + 1);
  }

  return count;
}

export const leaveService = {
  /**
   * Simulates network fetch for both leave balances and leave requests.
   * Pass { simulateError: true } to test the Error/Retry UI flow.
   */
  async getLeaveDashboardData({ simulateError = false, delayMs = 450 } = {}) {
    if (simulateError) {
      throw new Error('Failed to fetch leave records from HRMS API (Simulated 503 Service Unavailable).');
    }
    if (hasBackendSession()) {
      try {
        const [balRes, reqRes] = await Promise.all([
          apiClient.get('/v1/leaves/balances'),
          apiClient.get('/v1/leaves')
        ]);
        const balances = mergeBalancesFromApi(balRes?.data);
        const requests = Array.isArray(reqRes?.data) ? reqRes.data.map(mapServerLeaveToUi) : [];
        save(STORAGE_BALANCES_KEY, balances);
        save(STORAGE_REQUESTS_KEY, requests);
        return { balances, requests };
      } catch (err) {
        console.warn('Failed to fetch leave dashboard data from API:', err);
<<<<<<< HEAD
        return {
          balances: load(STORAGE_BALANCES_KEY, EMPTY_BALANCES),
          requests: load(STORAGE_REQUESTS_KEY, []),
        };
=======
        throw err;
>>>>>>> fa47073 (chnages leaves front end and backend)
      }
    }
    await new Promise((r) => setTimeout(r, delayMs));
    const balances = hasBackendSession()
      ? await this.getBalances()
      : load(STORAGE_BALANCES_KEY, MOCK_LEAVE_BALANCES);
    const requests = load(STORAGE_REQUESTS_KEY, MOCK_LEAVE_REQUESTS);
    return { balances, requests };
  },

  async getBalances() {
    if (hasBackendSession()) {
      try {
        const res = await apiClient.get('/v1/leaves/balances');
        const balances = mergeBalancesFromApi(res?.data);
        save(STORAGE_BALANCES_KEY, balances);
        return balances;
      } catch (err) {
        console.warn('Failed to fetch leave balances from API:', err);
<<<<<<< HEAD
        return load(STORAGE_BALANCES_KEY, EMPTY_BALANCES);
=======
        throw err;
>>>>>>> fa47073 (chnages leaves front end and backend)
      }
    }
    await new Promise((r) => setTimeout(r, 250));
    return load(STORAGE_BALANCES_KEY, MOCK_LEAVE_BALANCES);
  },

  async getRequests() {
    if (hasBackendSession()) {
      try {
        const res = await apiClient.get('/v1/leaves');
        const requests = Array.isArray(res?.data) ? res.data.map(mapServerLeaveToUi) : [];
        save(STORAGE_REQUESTS_KEY, requests);
        return requests;
      } catch (err) {
        console.warn('Failed to fetch leave requests from API:', err);
<<<<<<< HEAD
        return load(STORAGE_REQUESTS_KEY, []);
=======
        throw err;
>>>>>>> fa47073 (chnages leaves front end and backend)
      }
    }
    await new Promise((r) => setTimeout(r, 300));
    return load(STORAGE_REQUESTS_KEY, MOCK_LEAVE_REQUESTS);
  },

  /**
   * Validates leave form inputs against required fields, date bounds, balance limits, and overlaps.
   */
  async validateRequest(form) {
    const backend = hasBackendSession();
    const { leaveType, fromDate, toDate, reason = '', isHalfDay = false } = form;
    const errors = [];
    const warnings = [];
    const balances = load(STORAGE_BALANCES_KEY, backend ? EMPTY_BALANCES : MOCK_LEAVE_BALANCES);

    if (!leaveType) {
      errors.push('Leave type is required.');
    }
    if (!fromDate || !toDate) {
      errors.push('Both From Date and To Date are required.');
      return { isValid: false, errors, warnings, days: 0 };
    }

    const start = new Date(`${fromDate}T00:00:00`);
    const end = new Date(`${toDate}T00:00:00`);

    if (end < start) {
      errors.push('To Date cannot be before From Date.');
    }

    const workingDays = isHalfDay ? 0.5 : calculateWorkingDays(fromDate, toDate);
    if (end >= start && workingDays <= 0) {
      errors.push('Selected date range contains only weekends or public holidays (0 working days).');
    }

    // Balance check
    const balKey = resolveBalanceKey(leaveType);
    if (balKey && balances[balKey] && workingDays > balances[balKey].available) {
      errors.push(
        `Requested ${workingDays} day(s) exceeds your available ${leaveType} balance (${balances[balKey].available} days available).`
      );
    }

    // Overlap check against active (non-cancelled, non-rejected) requests
<<<<<<< HEAD
    const existing = load(STORAGE_REQUESTS_KEY, backend ? [] : MOCK_LEAVE_REQUESTS);
=======
    const existing = hasBackendSession()
      ? await this.getRequests()
      : load(STORAGE_REQUESTS_KEY, MOCK_LEAVE_REQUESTS);
>>>>>>> fa47073 (chnages leaves front end and backend)
    const hasOverlap = existing.some((req) => {
      const effectiveStatus = getFinalStatus(req);
      if (effectiveStatus === 'Cancelled' || effectiveStatus === 'Rejected') return false;
      const rStart = new Date(`${req.fromDate}T00:00:00`);
      const rEnd = new Date(`${req.toDate}T00:00:00`);
      return start <= rEnd && end >= rStart;
    });

    if (hasOverlap) {
      errors.push('Selected dates overlap with an existing active or pending leave request.');
    }

    if (reason && reason.trim().length > 0 && reason.trim().length < 5) {
      errors.push('Please provide a clear reason (at least 5 characters).');
    }

    // Policy informational notice
    const policy = LEAVE_POLICY.types.find((t) =>
      t.name.toLowerCase().includes(String(leaveType).toLowerCase())
    );
    if (policy && policy.minNoticeDays > 0) {
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      const diffDays = Math.ceil((start - today) / (1000 * 60 * 60 * 24));
      if (diffDays < policy.minNoticeDays) {
        warnings.push(`${policy.name} policy recommends ${policy.minNoticeDays} day(s) advance notice.`);
      }
    }

    return {
      isValid: errors.length === 0,
      errors,
      warnings,
      days: workingDays
    };
  },

  /**
   * Submits a new leave request with 3-step approval structure (TL, MANAGER [Final], HR).
   * Persists to localStorage and updates pending quota.
   */
  async applyLeave({ leaveType, fromDate, toDate, reason, days: customDays }) {
    const days = customDays ?? calculateWorkingDays(fromDate, toDate);
    if (days <= 0) {
      throw new Error('Cannot submit leave for 0 working days.');
    }

    if (hasBackendSession()) {
      const res = await apiClient.post('/v1/leaves', {
        leaveType,
        startDate: fromDate,
        endDate: toDate,
        days,
        reason: String(reason).trim()
      });
      if (res?.success !== true || !res.data || !res.balances) {
        throw new Error('Leave API did not confirm the application and balances.');
      }
      const newRequest = mapServerLeaveToUi(res.data);
      const currentReq = load(STORAGE_REQUESTS_KEY, []);
      const updatedRequests = [newRequest, ...currentReq.filter((r) => r.id !== newRequest.id)];
<<<<<<< HEAD
      const balances = res.balances ? mergeBalancesFromApi(res.balances) : load(STORAGE_BALANCES_KEY, EMPTY_BALANCES);
=======
      const balances = mergeBalancesFromApi(res.balances);
>>>>>>> fa47073 (chnages leaves front end and backend)
      save(STORAGE_REQUESTS_KEY, updatedRequests);
      save(STORAGE_BALANCES_KEY, balances);
      notifyLeaveUpdated({ action: 'applied', id: newRequest.id });
      return { newRequest, requests: updatedRequests, balances };
    }

    await new Promise((r) => setTimeout(r, 350));

    const requests = load(STORAGE_REQUESTS_KEY, MOCK_LEAVE_REQUESTS);
    const balances = load(STORAGE_BALANCES_KEY, MOCK_LEAVE_BALANCES);

    const balKey = resolveBalanceKey(leaveType);
    if (balKey && balances[balKey] && days > balances[balKey].available) {
      throw new Error(`Insufficient ${leaveType} balance (${balances[balKey].available} days available).`);
    }

    const nowIso = new Date().toISOString();
    const nextNum = requests.length + 110;
    const newRequest = {
      id: `LR-2026-${nextNum}`,
      leaveType,
      fromDate,
      toDate,
      days,
      reason: String(reason).trim(),
      status: 'Pending',
      appliedOn: nowIso,
      approvals: [
        {
          role: 'TL',
          name: 'Vikram Rao',
          decision: 'Pending',
          remark: 'Awaiting Team Lead recommendation.',
          decidedAt: null
        },
        {
          role: 'MANAGER',
          name: 'Priya Nair',
          decision: 'Pending',
          remark: 'Awaiting Manager final decision (48h SLA active).',
          decidedAt: null
        },
        {
          role: 'HR',
          name: 'Ananya Deshmukh',
          decision: 'Pending',
          remark: 'Awaiting HR policy verification.',
          decidedAt: null
        }
      ]
    };

    const updatedRequests = [newRequest, ...requests];
    save(STORAGE_REQUESTS_KEY, updatedRequests);

    if (balKey && balances[balKey]) {
      const updatedBal = { ...balances[balKey] };
      updatedBal.pending = Number((updatedBal.pending || 0) + days);
      updatedBal.available = Math.max(0, updatedBal.total - updatedBal.used - updatedBal.pending);
      balances[balKey] = updatedBal;
      save(STORAGE_BALANCES_KEY, balances);
    }

    notifyLeaveUpdated({ action: 'applied', id: newRequest.id });

    return {
      newRequest,
      requests: updatedRequests,
      balances
    };
  },

  /**
   * Cancels a Pending leave request and restores pending quota.
   */
  async cancelLeave(id) {
    if (hasBackendSession()) {
      const res = await apiClient.post(`/v1/leaves/${encodeURIComponent(id)}/withdraw`, {});
<<<<<<< HEAD
      const requests = load(STORAGE_REQUESTS_KEY, []).map((r) =>
        r.id === id ? { ...r, status: 'Cancelled' } : r
      );
      const balances = res?.balances ? mergeBalancesFromApi(res.balances) : load(STORAGE_BALANCES_KEY, EMPTY_BALANCES);
=======
      if (res?.success !== true || res.status !== 'Withdrawn' || !res.balances) {
        throw new Error('Leave API did not confirm the withdrawal and updated balance.');
      }
      const requests = load(STORAGE_REQUESTS_KEY, []).map((r) =>
        r.id === id ? { ...r, status: 'Cancelled' } : r
      );
      const balances = mergeBalancesFromApi(res.balances);
>>>>>>> fa47073 (chnages leaves front end and backend)
      save(STORAGE_REQUESTS_KEY, requests);
      save(STORAGE_BALANCES_KEY, balances);
      notifyLeaveUpdated({ action: 'cancelled', id });
      return { requests, balances };
    }
    await new Promise((r) => setTimeout(r, 300));
    const requests = load(STORAGE_REQUESTS_KEY, MOCK_LEAVE_REQUESTS);
    const balances = load(STORAGE_BALANCES_KEY, MOCK_LEAVE_BALANCES);

    const target = requests.find((r) => r.id === id);
    if (!target) throw new Error('Leave request not found.');

    const effectiveStatus = getFinalStatus(target);
    if (effectiveStatus !== 'Pending') {
      throw new Error(`Only Pending requests can be cancelled (current status: ${effectiveStatus}).`);
    }

    const nowIso = new Date().toISOString();
    const updatedRequests = requests.map((r) => {
      if (r.id !== id) return r;
      return {
        ...r,
        status: 'Cancelled',
        cancelledAt: nowIso,
        approvals: (r.approvals || []).map((a) => ({
          ...a,
          remark:
            a.role === 'MANAGER'
              ? 'Withdrawn and cancelled by employee prior to manager final decision.'
              : a.remark
        }))
      };
    });
    save(STORAGE_REQUESTS_KEY, updatedRequests);

    const balKey = resolveBalanceKey(target.leaveType);
    if (balKey && balances[balKey]) {
      const updatedBal = { ...balances[balKey] };
      updatedBal.pending = Math.max(0, (updatedBal.pending || 0) - target.days);
      updatedBal.available = Math.max(0, updatedBal.total - updatedBal.used - updatedBal.pending);
      balances[balKey] = updatedBal;
      save(STORAGE_BALANCES_KEY, balances);
    }

    notifyLeaveUpdated({ action: 'cancelled', id });

    return {
      requests: updatedRequests,
      balances
    };
  },

  // Backward-compatible alias
  async cancelRequest(id) {
    return this.cancelLeave(id);
  },

  /**
   * Resets local storage mock data back to defaults (useful for demo/testing).
   */
  async resetMockData() {
    save(STORAGE_BALANCES_KEY, MOCK_LEAVE_BALANCES);
    save(STORAGE_REQUESTS_KEY, MOCK_LEAVE_REQUESTS);
    return {
      balances: MOCK_LEAVE_BALANCES,
      requests: MOCK_LEAVE_REQUESTS
    };
  }
};

export default leaveService;
