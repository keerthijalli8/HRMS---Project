import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { apiClient, getStoredToken } from '../../../api/index.js';
import { subscribeLiveSync } from '../../../services/liveSync.js';
import { initialNotifications } from '../data/notifications';

const NotificationContext = createContext(null);

function normalizeManagerCategory(rawCategory, meta) {
  if (meta?.announcementId) return 'Announcements';
  const c = String(rawCategory || '').trim().toLowerCase();
  if (c === 'announcement' || c === 'announcements' || c === 'holiday') return 'Announcements';
  if (c === 'leave' || c === 'leaves' || c === 'approval' || c === 'approvals' || c === 'regularization') {
    return 'Approvals';
  }
  if (c === 'attendance') return 'Attendance';
  if (c === 'performance') return 'Performance';
  if (c === 'task' || c === 'tasks') return 'Tasks';
  if (c === 'meeting' || c === 'meetings') return 'Meetings';
  return 'System';
}

function deriveTimestampGroup(isoValue) {
  if (!isoValue) return 'Today';
  const dt = new Date(isoValue);
  if (Number.isNaN(dt.getTime())) return 'Today';
  const now = new Date();
  const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startTarget = new Date(dt.getFullYear(), dt.getMonth(), dt.getDate()).getTime();
  const diffDays = Math.floor((startToday - startTarget) / 86400000);
  if (diffDays <= 0) return 'Today';
  if (diffDays === 1) return 'Yesterday';
  if (diffDays <= 7) return 'Earlier this week';
  return 'Earlier';
}

function isAnnouncementVisible(ann, nowMs = Date.now()) {
  const st = String(ann?.status || 'Published').toLowerCase();
  if (st === 'draft' || st === 'drafts' || st === 'archived') return false;
  if (st === 'scheduled' && ann?.publishAt) {
    const ts = Date.parse(ann.publishAt);
    return !Number.isNaN(ts) && ts <= nowMs;
  }
  return true;
}

function readLocalJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

export function NotificationProvider({ children, onTriggerToast, onApproveLeave, onRejectLeave }) {
  const [notifications, setNotifications] = useState(initialNotifications);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const seenIdsRef = useRef(new Set(initialNotifications.map((n) => String(n.id))));

  useEffect(() => {
    let active = true;
    const mergeAndSet = (serverNotifs, anns, includeInitialFallback = false) => {
      if (!active) return;
      setNotifications((prev) => {
        const prevMap = new Map(prev.map((p) => [String(p.id), p]));
        const seen = seenIdsRef.current;

        const baseSource =
          serverNotifs && serverNotifs.length
            ? serverNotifs.map((n) => ({
                id: n.id,
                category: normalizeManagerCategory(n.category, n.meta),
                title: n.title,
                detail: n.message || n.desc || n.detail || '',
                time: (n.createdAt || '').slice(0, 10) || 'Just now',
                timestamp: n.timestamp || deriveTimestampGroup(n.createdAt),
                unread: prevMap.has(String(n.id)) ? prevMap.get(String(n.id)).unread : !n.isRead,
                actionable: false,
                announcementId: n?.meta?.announcementId ? String(n.meta.announcementId) : undefined,
                createdAt: n.createdAt || '',
                meta: n.meta || {},
              }))
            : includeInitialFallback
            ? initialNotifications
            : [];

        const coveredAnnIds = new Set(
          baseSource
            .map((n) => n.announcementId || n?.meta?.announcementId)
            .filter(Boolean)
            .map(String)
        );

        const syntheticAnns = (anns || [])
          .filter((a) => isAnnouncementVisible(a))
          .filter((a) => !coveredAnnIds.has(String(a.id)))
          .map((a) => {
            const synthId = `ANN_NOTIF_${a.id}`;
            const ts = a.publishAt || a.createdAt || '';
            return {
              id: synthId,
              announcementId: String(a.id),
              category: 'Announcements',
              title: a.title || 'Announcement',
              detail: a.message || a.content || '',
              time: (ts || '').slice(0, 10) || 'Just now',
              timestamp: deriveTimestampGroup(ts),
              unread: prevMap.has(synthId) ? prevMap.get(synthId).unread : true,
              actionable: false,
              targetRoute: 'announcements',
              createdAt: ts,
              meta: { ...(a.meta || {}), announcementId: a.id },
            };
          });

        const combined = [...baseSource, ...syntheticAnns]
          .filter((item) => {
            const key = String(item.id);
            if (seen.has(key) && !prevMap.has(key)) {
              return false;
            }
            seen.add(key);
            return true;
          })
          .sort((a, b) => {
            const aMs = Date.parse(a.createdAt || '') || 0;
            const bMs = Date.parse(b.createdAt || '') || 0;
            return bMs - aMs;
          });

        return combined;
      });
    };

    const syncNotifs = () => {
      const token = getStoredToken();
      if (!token || token.startsWith('hrms-test-only:')) {
        const mgrAnns = readLocalJson('hrms_mgr_announcements_v1', []);
        const empAnns = readLocalJson('hrms_emp_announcements', []);
        const byId = new Map();
        [...(Array.isArray(mgrAnns) ? mgrAnns : []), ...(Array.isArray(empAnns) ? empAnns : [])].forEach(
          (a) => {
            if (a && a.id && !byId.has(String(a.id))) {
              byId.set(String(a.id), a);
            }
          }
        );
        mergeAndSet([], Array.from(byId.values()), true);
        return Promise.resolve();
      }
      return Promise.all([
        apiClient.get('/v1/notifications'),
        apiClient.get('/v1/announcements'),
      ])
        .then(([notifRes, annRes]) => {
          if (!active) return;
          const serverNotifs = Array.isArray(notifRes?.data) ? notifRes.data : [];
          const serverAnns = Array.isArray(annRes?.data) ? annRes.data : [];
          mergeAndSet(serverNotifs, serverAnns, serverNotifs.length === 0 && serverAnns.length === 0);
        })
        .catch(() => {});
    };

    syncNotifs();
    const unsub = subscribeLiveSync(
      ['notifications', 'leaves', 'attendance', 'employees', 'tasks', 'announcements', 'holidays', 'state'],
      syncNotifs
    );
    window.addEventListener('storage', syncNotifs);
    return () => {
      active = false;
      unsub();
      window.removeEventListener('storage', syncNotifs);
    };
  }, []);

  const unreadCount = notifications.filter((n) => n.unread).length;

  const markAsRead = (id) => {
    setNotifications((prev) =>
      prev.map((n) => (n.id === id ? { ...n, unread: false } : n))
    );
    const token = getStoredToken();
    if (token && !token.startsWith('hrms-test-only:') && String(id).startsWith('NOTIF_')) {
      apiClient.patch(`/v1/notifications/${encodeURIComponent(id)}/read`, { isRead: true }).catch(() => {});
    }
  };

  const markAsUnread = (id) => {
    setNotifications((prev) =>
      prev.map((n) => (n.id === id ? { ...n, unread: true } : n))
    );
    const token = getStoredToken();
    if (token && !token.startsWith('hrms-test-only:') && String(id).startsWith('NOTIF_')) {
      apiClient.patch(`/v1/notifications/${encodeURIComponent(id)}/read`, { isRead: false }).catch(() => {});
    }
  };

  const markAllAsRead = () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, unread: false })));
    const token = getStoredToken();
    if (token && !token.startsWith('hrms-test-only:')) {
      apiClient.post('/v1/notifications/read-all', {}).catch(() => {});
    }
    if (onTriggerToast) {
      onTriggerToast('Marked all notifications as read');
    }
  };

  const dismissNotification = (id) => {
    const item = notifications.find((n) => n.id === id);
    if (!item) return;
    const prev = [...notifications];
    setNotifications((curr) => curr.filter((n) => n.id !== id));
    if (onTriggerToast) {
      onTriggerToast(`Dismissed: ${item.title}`, () => {
        setNotifications(prev);
      });
    }
  };

  const approveNotification = (id) => {
    const item = notifications.find((n) => n.id === id);
    if (!item) return;
    const prev = [...notifications];

    setNotifications((curr) =>
      curr.map((n) =>
        n.id === id
          ? {
              ...n,
              unread: false,
              actionable: false,
              detail: `${n.detail} — Approved by Lokesh Kumar`,
            }
          : n
      )
    );

    if (item.actionType === 'leave' && onApproveLeave && item.data) {
      onApproveLeave(item.data);
    } else if (onTriggerToast) {
      onTriggerToast(`Approved: ${item.title}`, () => {
        setNotifications(prev);
      });
    }
  };

  const rejectNotification = (id) => {
    const item = notifications.find((n) => n.id === id);
    if (!item) return;
    const prev = [...notifications];

    setNotifications((curr) =>
      curr.map((n) =>
        n.id === id
          ? {
              ...n,
              unread: false,
              actionable: false,
              detail: `${n.detail} — Rejected by Lokesh Kumar`,
            }
          : n
      )
    );

    if (item.actionType === 'leave' && onRejectLeave && item.data) {
      onRejectLeave(item.data);
    } else if (onTriggerToast) {
      onTriggerToast(`Rejected: ${item.title}`, () => {
        setNotifications(prev);
      });
    }
  };

  const addNotification = (notif) => {
    const item = {
      id: `notif-${Date.now()}`,
      category: notif.category || 'System',
      title: notif.title || 'System Notification',
      detail: notif.detail || 'Automated notification',
      time: notif.time || 'Just now',
      unread: true,
      actionable: false,
      ...notif,
    };
    setNotifications((prev) => [item, ...prev]);
  };

  return (
    <NotificationContext.Provider
      value={{
        notifications,
        unreadCount,
        isDrawerOpen,
        setIsDrawerOpen,
        markAsRead,
        markAsUnread,
        markAllAsRead,
        dismissNotification,
        approveNotification,
        rejectNotification,
        addNotification,
      }}
    >
      {children}
    </NotificationContext.Provider>
  );
}

export function useNotifications() {
  const context = useContext(NotificationContext);
  if (!context) {
    throw new Error('useNotifications must be used within a NotificationProvider');
  }
  return context;
}

