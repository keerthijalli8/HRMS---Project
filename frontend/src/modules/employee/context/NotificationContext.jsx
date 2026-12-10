// src/context/NotificationContext.jsx
// Central notification state keeping rail badges, bell count, and notifications page synchronized.

import React, { createContext, useContext, useState, useEffect, useCallback, useMemo } from 'react';
import { apiClient, hasBackendSession } from '../../../api/index.js';
import { subscribeLiveSync } from '../../../services/liveSync.js';
import { LEAVE_SYNC_STORAGE_KEY } from '../services/leaveService.js';
import { INITIAL_NOTIFICATIONS, INITIAL_ANNOUNCEMENTS } from '../data/employee.js';

const NotificationContext = createContext(null);
const STORAGE_NOTIFS_KEY = 'hrms_emp_notifications';
const STORAGE_ANNS_KEY = 'hrms_emp_announcements';
const STORAGE_DISMISSED_KEY = 'hrms_emp_dismissed_notifs';

function isAnnouncementVisible(ann, nowMs = Date.now()) {
  const st = String(ann?.status || 'Published').toLowerCase();
  if (st === 'draft' || st === 'drafts' || st === 'archived') return false;
  if (st === 'scheduled' && ann?.publishAt) {
    const ts = Date.parse(ann.publishAt);
    return !Number.isNaN(ts) && ts <= nowMs;
  }
  return true;
}

function mergeAnnouncementsIntoNotifications(baseNotifs, anns, prevNotifs = [], dismissedIds = []) {
  const dismissedSet = new Set((dismissedIds || []).map(String));
  const prevMap = new Map((prevNotifs || []).map((p) => [String(p.id), p]));
  const annById = new Map((anns || []).map((a) => [String(a.id), a]));

  const normalizedBase = (baseNotifs || [])
    .filter((n) => !dismissedSet.has(String(n.id)))
    .map((n) => {
      const annId = n?.meta?.announcementId ? String(n.meta.announcementId) : n?.announcementId ? String(n.announcementId) : '';
      const matchedAnn = annId ? annById.get(annId) : null;
      const prevItem = prevMap.get(String(n.id));
      const requiresAck = Boolean(
        n.requiresAck ?? n.meta?.requireAck ?? matchedAnn?.meta?.requireAck ?? matchedAnn?.requiresAck
      );
      return {
        ...n,
        detail: n.detail || n.message || n.desc || '',
        announcementId: annId || undefined,
        requiresAck,
        acknowledged: Boolean(n.acknowledged ?? prevItem?.acknowledged ?? matchedAnn?.acknowledged ?? false),
        category: mapNotificationCategory(n.category),
        group: n.group || deriveNotificationGroup(n.createdAt),
        time: n.time || formatShortDate(n.createdAt),
      };
    });

  const coveredAnnIds = new Set(
    normalizedBase
      .map((n) => n.announcementId || n?.meta?.announcementId)
      .filter(Boolean)
      .map(String)
  );

  const syntheticAnns = (anns || [])
    .filter((a) => isAnnouncementVisible(a))
    .filter((a) => !coveredAnnIds.has(String(a.id)))
    .map((a) => {
      const notifId = `ANN_NOTIF_${a.id}`;
      if (dismissedSet.has(notifId)) return null;
      const prevItem = prevMap.get(notifId);
      const body = a.message || a.content || '';
      const ts = a.publishAt || a.createdAt || '';
      return {
        id: notifId,
        announcementId: String(a.id),
        category: 'HR announcement',
        group: deriveNotificationGroup(ts),
        time: a.date || formatShortDate(ts),
        title: a.title || 'Announcement',
        detail: body,
        message: body,
        requiresAck: Boolean(a.meta?.requireAck || a.requiresAck),
        acknowledged: Boolean(prevItem?.acknowledged ?? a.acknowledged ?? false),
        isRead: Boolean(prevItem?.isRead ?? a.isRead ?? false),
        createdAt: ts,
        meta: {
          ...(a.meta || {}),
          announcementId: a.id,
          priority: a.priority || (a.isImportant ? 'Important' : 'Normal'),
        },
      };
    })
    .filter(Boolean);

  return [...normalizedBase, ...syntheticAnns].sort((a, b) => {
    const aMs = Date.parse(a.createdAt || '') || 0;
    const bMs = Date.parse(b.createdAt || '') || 0;
    return bMs - aMs;
  });
}

function load(key, defaultVal) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : defaultVal;
  } catch {
    return defaultVal;
  }
}

function mapNotificationCategory(rawCategory) {
  const c = String(rawCategory || '').trim().toLowerCase();
  if (c === 'announcement' || c === 'announcements' || c === 'hr announcement' || c === 'holiday') {
    return 'HR announcement';
  }
  if (c === 'leave' || c === 'approval' || c === 'approval update') {
    return 'Approval update';
  }
  if (c === 'payroll') return 'Payroll';
  if (c === 'documents' || c === 'document') return 'Documents';
  if (c === 'help & support' || c === 'support' || c === 'ticket') return 'Help & Support';
  if (c === 'attendance' || c === 'task' || c === 'reminders' || c === 'reminder') {
    return 'Reminders';
  }
  return rawCategory || 'HR announcement';
}

function deriveNotificationGroup(createdAt) {
  if (!createdAt) return 'Today';
  const dt = new Date(createdAt);
  if (Number.isNaN(dt.getTime())) return 'Today';
  const now = new Date();
  const toIstDay = (d) =>
    new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(d);
  const itemDay = toIstDay(dt);
  const todayDay = toIstDay(now);
  if (itemDay === todayDay) return 'Today';
  const yestDay = toIstDay(new Date(now.getTime() - 86400000));
  if (itemDay === yestDay) return 'Yesterday';
  return 'Earlier this week';
}

function formatShortDate(value) {
  if (!value) {
    return new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
  }
  const dt = new Date(value);
  if (Number.isNaN(dt.getTime())) return String(value);
  return dt.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

export function NotificationProvider({ children }) {
  const backend = hasBackendSession();
  const [notifications, setNotifications] = useState(() => (backend ? [] : load(STORAGE_NOTIFS_KEY, INITIAL_NOTIFICATIONS)));
  const [announcements, setAnnouncements] = useState(() => (backend ? [] : load(STORAGE_ANNS_KEY, INITIAL_ANNOUNCEMENTS)));

  const fetchNotifications = useCallback(() => {
    const dismissedIds = load(STORAGE_DISMISSED_KEY, []);
    if (!hasBackendSession()) {
      const localAnns = load(STORAGE_ANNS_KEY, INITIAL_ANNOUNCEMENTS);
      const localNotifs = load(STORAGE_NOTIFS_KEY, INITIAL_NOTIFICATIONS);
      setAnnouncements(localAnns);
      setNotifications((prev) =>
        mergeAnnouncementsIntoNotifications(localNotifs, localAnns, prev, dismissedIds)
      );
      return Promise.resolve();
    }
    return Promise.all([
      apiClient.get('/v1/notifications'),
      apiClient.get('/v1/announcements')
    ])
      .then(([notifRes, annRes]) => {
        const hasServerNotifs = Array.isArray(notifRes?.data);
        const hasServerAnns = Array.isArray(annRes?.data);
        const published = hasServerAnns
          ? annRes.data.filter((a) => isAnnouncementVisible(a))
          : [];

        if (hasServerAnns) {
          setAnnouncements((prev) => {
            const prevMap = new Map(prev.map((p) => [p.id, p]));
            return published.map((a) => ({
              id: a.id,
              title: a.title,
              message: a.message || a.content || '',
              content: a.message || a.content || '',
              category: a.category || 'Announcement',
              priority: a.priority || 'Normal',
              isImportant:
                String(a.priority || '').toLowerCase() === 'important' ||
                Boolean(a.meta?.isPinned),
              date: formatShortDate(a.publishAt || a.createdAt),
              createdAt: a.createdAt,
              isRead: prevMap.get(a.id)?.isRead ?? false,
              acknowledged: prevMap.get(a.id)?.acknowledged ?? false
            }));
          });
        }

        if (hasServerNotifs || hasServerAnns) {
          const serverNotifs = hasServerNotifs ? notifRes.data : [];
          setNotifications((prev) =>
            mergeAnnouncementsIntoNotifications(
              serverNotifs,
              hasServerAnns ? published : [],
              prev,
              dismissedIds
            )
          );
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    let active = true;
    const safeFetch = () => {
      if (!active) return;
      fetchNotifications();
    };

    safeFetch();

    const handleStorage = (e) => {
      if (
        !e.key ||
        e.key === STORAGE_NOTIFS_KEY ||
        e.key === STORAGE_ANNS_KEY ||
        e.key === LEAVE_SYNC_STORAGE_KEY ||
        e.key === 'hrms_leave_updated'
      ) {
        safeFetch();
      }
    };

    const unsubLive = subscribeLiveSync(
      ['notifications', 'announcements', 'holidays', 'leaves', 'attendance', 'tasks', 'state'],
      safeFetch
    );

    window.addEventListener('storage', handleStorage);
    window.addEventListener('hrms:leaves-updated', safeFetch);
    window.addEventListener('hrms_leave_updated', safeFetch);

    return () => {
      active = false;
      unsubLive();
      window.removeEventListener('storage', handleStorage);
      window.removeEventListener('hrms:leaves-updated', safeFetch);
      window.removeEventListener('hrms_leave_updated', safeFetch);
    };
  }, [fetchNotifications]);

  useEffect(() => {
    localStorage.setItem(STORAGE_NOTIFS_KEY, JSON.stringify(notifications));
  }, [notifications]);

  useEffect(() => {
    localStorage.setItem(STORAGE_ANNS_KEY, JSON.stringify(announcements));
  }, [announcements]);

  const unreadCount = useMemo(() => {
    return notifications.filter(n => !n.isRead).length;
  }, [notifications]);

  const markAsRead = useCallback((id) => {
    setNotifications(prev => prev.map(n => n.id === id ? { ...n, isRead: true } : n));
    const token = getStoredToken();
    if (token && !token.startsWith('hrms-test-only:') && String(id).startsWith('NOTIF_')) {
      apiClient.patch(`/v1/notifications/${encodeURIComponent(id)}/read`, { isRead: true }).catch(() => {});
    }
  }, []);

  const toggleReadStatus = useCallback((id) => {
    setNotifications(prev => prev.map(n => {
      if (n.id !== id) return n;
      const nextRead = !n.isRead;
      const token = getStoredToken();
      if (token && !token.startsWith('hrms-test-only:') && String(id).startsWith('NOTIF_')) {
        apiClient.patch(`/v1/notifications/${encodeURIComponent(id)}/read`, { isRead: nextRead }).catch(() => {});
      }
      return { ...n, isRead: nextRead };
    }));
  }, []);

  const markAllAsRead = useCallback(() => {
    setNotifications(prev => prev.map(n => ({ ...n, isRead: true })));
    const token = getStoredToken();
    if (token && !token.startsWith('hrms-test-only:')) {
      apiClient.post('/v1/notifications/read-all', {}).catch(() => {});
    }
  }, []);

  const dismissNotification = useCallback((id) => {
    const target = notifications.find(n => n.id === id);
    const dismissed = load(STORAGE_DISMISSED_KEY, []);
    const nextDismissed = Array.from(new Set([...dismissed.map(String), String(id)]));
    try {
      localStorage.setItem(STORAGE_DISMISSED_KEY, JSON.stringify(nextDismissed));
    } catch {
      // ignore storage errors
    }
    setNotifications(prev => prev.filter(n => n.id !== id));
    return target; // For undo restore
  }, [notifications]);

  const restoreNotification = useCallback((item) => {
    if (!item) return;
    const dismissed = load(STORAGE_DISMISSED_KEY, []);
    const nextDismissed = dismissed.filter((d) => String(d) !== String(item.id));
    try {
      localStorage.setItem(STORAGE_DISMISSED_KEY, JSON.stringify(nextDismissed));
    } catch {
      // ignore storage errors
    }
    setNotifications(prev => [item, ...prev]);
  }, []);

  const acknowledgeAnnouncement = useCallback((id) => {
    const annId = String(id).replace(/^ANN_NOTIF_/, '');
    setAnnouncements(prev =>
      prev.map(a => (a.id === id || String(a.id) === annId) ? { ...a, acknowledged: true, isRead: true } : a)
    );
    setNotifications(prev =>
      prev.map(n =>
        (n.id === id || String(n.announcementId || n?.meta?.announcementId || '') === annId)
          ? { ...n, acknowledged: true, isRead: true }
          : n
      )
    );
    const token = getStoredToken();
    if (token && !token.startsWith('hrms-test-only:')) {
      const targetNotif = notifications.find(
        (n) => n.id === id || String(n.announcementId || n?.meta?.announcementId || '') === annId
      );
      if (targetNotif && String(targetNotif.id).startsWith('NOTIF_')) {
        apiClient.patch(`/v1/notifications/${encodeURIComponent(targetNotif.id)}/read`, { isRead: true }).catch(() => {});
      }
    }
  }, [notifications]);

  const markAnnouncementRead = useCallback((id) => {
    setAnnouncements(prev => prev.map(a => a.id === id ? { ...a, isRead: true } : a));
  }, []);

  return (
    <NotificationContext.Provider
      value={{
        notifications,
        announcements,
        unreadCount,
        markAsRead,
        toggleReadStatus,
        markAllAsRead,
        dismissNotification,
        restoreNotification,
        acknowledgeAnnouncement,
        markAnnouncementRead
      }}
    >
      {children}
    </NotificationContext.Provider>
  );
}

export function useNotifications() {
  const ctx = useContext(NotificationContext);
  if (!ctx) throw new Error('useNotifications must be used within NotificationProvider');
  return ctx;
}

export default NotificationContext;

