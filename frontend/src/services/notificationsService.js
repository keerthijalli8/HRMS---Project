// src/services/notificationsService.js
// Single source of truth for real DB notifications across all role dashboards.

import { useCallback, useEffect, useState } from 'react';
import { apiClient, getStoredToken, hasBackendSession } from '../api/index.js';
import { subscribeLiveSync } from '../services/liveSync.js';
import { normalizeRoleToken } from '../auth/roles.js';

const NOTIF_EVENT = 'hrms:notifications-updated';

let memoryCache = {
  token: null,
  items: [],
  loading: false,
  error: '',
};

const listeners = new Set();

function emitChange() {
  const snapshot = {
    notifications: memoryCache.items,
    unreadCount: memoryCache.items.filter((n) => !n.isRead).length,
    loading: memoryCache.loading,
    error: memoryCache.error,
  };
  listeners.forEach((fn) => {
    try {
      fn(snapshot);
    } catch {
      // ignore subscriber errors
    }
  });
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(NOTIF_EVENT, { detail: snapshot }));
  }
}

function formatCategoryLabel(rawCategory) {
  const raw = String(rawCategory || 'system').trim();
  const lower = raw.toLowerCase();
  if (lower === 'announcement' || lower === 'announcements') return 'Announcement';
  if (lower === 'holiday' || lower === 'holidays') return 'Holiday';
  if (lower === 'leave' || lower === 'leaves' || lower === 'approval') return 'Leave';
  if (lower === 'restriction') return 'Access & Compliance';
  if (lower === 'compliance') return 'Compliance';
  if (lower === 'employee') return 'Employee';
  if (lower === 'organization') return 'Organization';
  if (lower === 'attendance') return 'Attendance';
  if (lower === 'payroll') return 'Payroll';
  if (lower === 'performance') return 'Performance';
  if (lower === 'task' || lower === 'tasks') return 'Tasks';
  if (lower === 'ticket' || lower === 'helpdesk' || lower === 'support') return 'Support';
  if (lower === 'security') return 'Security';
  if (lower === 'license' || lower === 'licence' || lower === 'software') return 'Software';
  if (lower === 'asset' || lower === 'allocation') return 'Assets';
  return raw.charAt(0).toUpperCase() + raw.slice(1);
}

function formatTimeLabel(isoValue) {
  if (!isoValue) return 'Just now';
  const dt = new Date(isoValue);
  if (Number.isNaN(dt.getTime())) return String(isoValue).slice(0, 16);
  const diffMs = Date.now() - dt.getTime();
  const diffMins = Math.floor(diffMs / 60000);
  if (diffMins >= 0 && diffMins < 1) return 'Just now';
  if (diffMins > 0 && diffMins < 60) return `${diffMins}m ago`;
  const diffHours = Math.floor(diffMins / 60);
  if (diffHours > 0 && diffHours < 24) return `${diffHours}h ago`;
  return dt.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

function deriveTimeGroup(isoValue) {
  if (!isoValue) return 'Today';
  const dt = new Date(isoValue);
  if (Number.isNaN(dt.getTime())) return 'Today';
  const toDay = (d) =>
    new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(d);
  const itemDay = toDay(dt);
  const now = new Date();
  if (itemDay === toDay(now)) return 'Today';
  if (itemDay === toDay(new Date(now.getTime() - 86400000))) return 'Yesterday';
  return 'Earlier this week';
}

export function normalizeDbNotification(raw) {
  const id = String(raw?.id || '');
  const isRead = Boolean(raw?.isRead);
  const message = raw?.message || raw?.desc || raw?.detail || '';
  const createdAt = raw?.createdAt || '';
  const rawCategory = String(raw?.category || raw?.type || 'system').trim().toLowerCase();
  return {
    id,
    employeeId: raw?.employeeId || raw?.targetEmployeeId || 'all',
    targetEmployeeId: raw?.targetEmployeeId || raw?.employeeId || 'all',
    rawCategory,
    category: formatCategoryLabel(rawCategory),
    type: rawCategory,
    icon: raw?.icon || 'bell',
    title: raw?.title || 'Notification',
    message,
    detail: message,
    desc: message,
    description: message,
    isRead,
    unread: !isRead,
    read: isRead,
    meta: raw?.meta && typeof raw.meta === 'object' ? raw.meta : {},
    createdAt,
    time: formatTimeLabel(createdAt),
    timestamp: Date.parse(createdAt) || 0,
    group: deriveTimeGroup(createdAt),
  };
}

function getEmployeeIdFromToken(token) {
  try {
    const parts = String(token || '').split('.');
    if (parts.length < 2) return '';
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
    const payload = JSON.parse(atob(padded));
    return String(payload?.employeeId || payload?.employee_id || '').trim();
  } catch {
    return '';
  }
}

let activeFetchPromise = null;

function dedupeNotifications(list) {
  const seen = new Set();
  const unique = [];
  for (const item of list) {
    const key = [
      String(item?.rawCategory || item?.category || 'system').trim().toLowerCase(),
      String(item?.title || '').trim().toLowerCase(),
      String(item?.message || item?.desc || '').trim().toLowerCase(),
    ].join('::');
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(item);
  }
  return unique;
}

export async function fetchDbNotifications({ force = false } = {}) {
  const token = getStoredToken();
  if (!token || !hasBackendSession()) {
    memoryCache = { token: null, items: [], loading: false, error: '' };
    emitChange();
    return [];
  }

  if (memoryCache.token !== token) {
    memoryCache = { token, items: [], loading: true, error: '' };
    emitChange();
  }

  if (activeFetchPromise && !force) {
    return activeFetchPromise;
  }

  memoryCache = { ...memoryCache, loading: memoryCache.items.length === 0, error: '' };
  emitChange();

  const currentEmpId = getEmployeeIdFromToken(token);

  activeFetchPromise = apiClient
    .get('/v1/notifications')
    .then((res) => {
      const rows = Array.isArray(res?.data) ? res.data : [];
      const normalized = dedupeNotifications(
        rows
          .map(normalizeDbNotification)
          .filter((item) => {
            const target = String(item.employeeId || 'all').trim();
            if (!currentEmpId || target.toLowerCase() === 'all') return true;
            return target.toUpperCase() === currentEmpId.toUpperCase();
          })
      );
      memoryCache = { token, items: normalized, loading: false, error: '' };
      emitChange();
      return normalized;
    })
    .catch((err) => {
      memoryCache = {
        ...memoryCache,
        loading: false,
        error: err?.message || 'Unable to load notifications from database.',
      };
      emitChange();
      return memoryCache.items;
    })
    .finally(() => {
      activeFetchPromise = null;
    });

  return activeFetchPromise;
}

export async function setDbNotificationRead(notifId, isRead = true) {
  if (!notifId || !hasBackendSession()) return null;
  const idStr = String(notifId);
  memoryCache = {
    ...memoryCache,
    items: memoryCache.items.map((item) =>
      item.id === idStr ? { ...item, isRead: Boolean(isRead), unread: !isRead, read: Boolean(isRead) } : item
    ),
  };
  emitChange();

  try {
    const res = await apiClient.patch(`/v1/notifications/${encodeURIComponent(idStr)}/read`, {
      isRead: Boolean(isRead),
    });
    if (res?.data) {
      const updated = normalizeDbNotification(res.data);
      memoryCache = {
        ...memoryCache,
        items: memoryCache.items.map((item) => (item.id === idStr ? updated : item)),
      };
      emitChange();
    }
    return res?.data || null;
  } catch {
    await fetchDbNotifications({ force: true });
    return null;
  }
}

export async function markAllDbNotificationsRead() {
  if (!hasBackendSession()) return;
  memoryCache = {
    ...memoryCache,
    items: memoryCache.items.map((item) => ({
      ...item,
      isRead: true,
      unread: false,
      read: true,
    })),
  };
  emitChange();

  try {
    await apiClient.post('/v1/notifications/read-all', {});
  } finally {
    await fetchDbNotifications({ force: true });
  }
}

export async function dismissDbNotification(notifId) {
  if (!notifId || !hasBackendSession()) return;
  const idStr = String(notifId);
  memoryCache = {
    ...memoryCache,
    items: memoryCache.items.filter((item) => item.id !== idStr),
  };
  emitChange();

  try {
    await apiClient.delete(`/v1/notifications/${encodeURIComponent(idStr)}`);
  } catch {
    await fetchDbNotifications({ force: true });
  }
}

export function resolveNotificationRoute(notification, rawRole) {
  if (!notification) return null;
  const role = normalizeRoleToken(rawRole) || 'EMPLOYEE';
  const cat = String(notification.rawCategory || notification.type || '').toLowerCase();
  const meta = notification.meta || {};
  const title = String(notification.title || '').toLowerCase();

  const isHoliday = Boolean(meta.holidayId) || cat === 'holiday' || title.includes('holiday');
  const isAnnouncement = Boolean(meta.announcementId) || cat === 'announcement';
  const isLeave = Boolean(meta.leaveId) || cat === 'leave' || cat === 'approval';
  const isRestriction = cat === 'restriction';
  const isTask = Boolean(meta.taskId) || cat === 'task' || cat === 'tasks';
  const isTicket = Boolean(meta.ticketId) || cat === 'ticket' || cat === 'support' || cat === 'helpdesk';
  const isPayroll = cat === 'payroll';
  const isAttendance = cat === 'attendance';

  if (role === 'ADMIN') {
    if (isHoliday) return '/admin/calendar';
    if (isAnnouncement) {
      return meta.announcementId
        ? `/admin/announcements/${encodeURIComponent(meta.announcementId)}`
        : '/admin/announcements';
    }
    if (isLeave) return '/admin/leaves';
    if (isRestriction || cat === 'employee') return '/admin/employees';
    if (isAttendance) return '/admin/attendance';
    if (isPayroll) return '/admin/payroll';
    if (cat === 'compliance' || cat === 'audit' || cat === 'security') return '/admin/reports?section=audit';
    if (isTicket) return '/admin/support';
    if (cat === 'organization') return '/admin/organization';
    return '/admin/notifications';
  }

  if (role === 'SUPER_ADMIN') {
    if (isHoliday) return '/super-admin/calendar';
    if (isTicket) return '/super-admin/support';
    if (cat === 'security' || cat === 'compliance') return '/super-admin/audit';
    if (cat === 'organization') return '/super-admin/tenants';
    return '/super-admin/dashboard';
  }

  if (role === 'IT_ADMIN') {
    if (isHoliday) return '/it-admin/calendar';
    if (isTicket) return '/it-admin/desk';
    if (cat === 'security' || cat === 'compliance') return '/it-admin/events';
    if (cat === 'software' || cat === 'license' || cat === 'licence') return '/it-admin/licences';
    if (cat === 'asset' || cat === 'allocation') return '/it-admin/inventory';
    if (cat === 'employee' || isRestriction) return '/it-admin/accounts';
    return '/it-admin/dashboard';
  }

  if (role === 'HR') {
    if (isHoliday) return '/hr/holidays';
    if (isAnnouncement) return '/hr/announcements';
    if (isLeave) return '/hr/leave';
    if (isRestriction || cat === 'employee') return '/hr/employees';
    if (isAttendance) return '/hr/attendance';
    if (isPayroll) return '/hr/payroll';
    if (isTask) return '/hr/tasks';
    if (cat === 'compliance') return '/hr/compliance';
    return '/hr/notifications';
  }

  if (role === 'MANAGER') {
    if (isHoliday) return '/manager/calendar';
    if (isAnnouncement) return '/manager/announcements';
    if (isLeave) return '/manager/leave';
    if (isAttendance || isRestriction) return '/manager/attendance';
    if (isTask) return '/manager/tasks';
    if (cat === 'employee') return '/manager/team';
    return '/manager/notifications';
  }

  if (role === 'TEAM_LEAD') {
    if (isHoliday) return '/team-lead/company-calendar';
    if (isAnnouncement) return '/team-lead/dashboard';
    if (isLeave) return '/team-lead/leave';
    if (isAttendance || isRestriction) return '/team-lead/my-attendance';
    if (isTask) return '/team-lead/tasks';
    if (cat === 'employee') return '/team-lead/team';
    return '/team-lead/dashboard';
  }

  // EMPLOYEE fallback
  if (isHoliday) return '/employee/holidays';
  if (isAnnouncement) return '/employee/notifications';
  if (isLeave) return '/employee/leave';
  if (isAttendance || isRestriction) return '/employee/attendance';
  if (isPayroll) return '/employee/payslips';
  if (isTask) return '/employee/tasks';
  if (isTicket) return '/employee/support';
  return '/employee/notifications';
}

export function getNotificationsPagePath(rawRole) {
  const role = normalizeRoleToken(rawRole) || 'EMPLOYEE';
  if (role === 'ADMIN') return '/admin/notifications';
  if (role === 'HR') return '/hr/notifications';
  if (role === 'MANAGER') return '/manager/notifications';
  if (role === 'EMPLOYEE') return '/employee/notifications';
  return null;
}

export function useDbNotifications() {
  const [state, setState] = useState(() => ({
    notifications: memoryCache.items,
    unreadCount: memoryCache.items.filter((n) => !n.isRead).length,
    loading: memoryCache.loading,
    error: memoryCache.error,
  }));

  useEffect(() => {
    const syncState = (next) => setState(next);
    listeners.add(syncState);

    fetchDbNotifications();

    const unsubLive = subscribeLiveSync(
      ['all', 'notifications', 'announcements', 'holidays', 'leaves', 'tasks', 'employees', 'tickets'],
      () => {
        fetchDbNotifications({ force: true });
      }
    );

    const handleAuthChanged = () => {
      memoryCache = { token: getStoredToken(), items: [], loading: false, error: '' };
      emitChange();
      if (hasBackendSession()) {
        fetchDbNotifications({ force: true });
      }
    };

    window.addEventListener('hrms:auth-changed', handleAuthChanged);
    return () => {
      listeners.delete(syncState);
      unsubLive();
      window.removeEventListener('hrms:auth-changed', handleAuthChanged);
    };
  }, []);

  const refresh = useCallback(() => fetchDbNotifications({ force: true }), []);
  const markRead = useCallback((id) => setDbNotificationRead(id, true), []);
  const markUnread = useCallback((id) => setDbNotificationRead(id, false), []);
  const toggleRead = useCallback((id) => {
    const found = memoryCache.items.find((n) => n.id === String(id));
    return setDbNotificationRead(id, found ? !found.isRead : true);
  }, []);
  const markAllRead = useCallback(() => markAllDbNotificationsRead(), []);
  const dismiss = useCallback((id) => dismissDbNotification(id), []);

  return {
    ...state,
    refresh,
    markRead,
    markUnread,
    toggleRead,
    markAllRead,
    dismiss,
  };
}
