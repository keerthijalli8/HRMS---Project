// src/context/NotificationContext.jsx
// Central notification state keeping rail badges, bell count, and notifications page synchronized.

import React, { createContext, useContext, useState, useEffect, useCallback, useMemo } from 'react';
import { apiClient, getStoredToken } from '../../../api/index.js';
import { INITIAL_NOTIFICATIONS, INITIAL_ANNOUNCEMENTS } from '../data/employee.js';

const NotificationContext = createContext(null);
const STORAGE_NOTIFS_KEY = 'hrms_emp_notifications';
const STORAGE_ANNS_KEY = 'hrms_emp_announcements';

function load(key, defaultVal) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : defaultVal;
  } catch {
    return defaultVal;
  }
}

export function NotificationProvider({ children }) {
  const [notifications, setNotifications] = useState(() => load(STORAGE_NOTIFS_KEY, INITIAL_NOTIFICATIONS));
  const [announcements, setAnnouncements] = useState(() => load(STORAGE_ANNS_KEY, INITIAL_ANNOUNCEMENTS));

  useEffect(() => {
    const token = getStoredToken();
    if (!token || token.startsWith('hrms-test-only:')) return;
    let active = true;
    Promise.all([
      apiClient.get('/v1/notifications'),
      apiClient.get('/v1/announcements')
    ])
      .then(([notifRes, annRes]) => {
        if (!active) return;
        if (Array.isArray(notifRes?.data) && notifRes.data.length) {
          setNotifications(notifRes.data);
        }
        if (Array.isArray(annRes?.data) && annRes.data.length) {
          setAnnouncements(
            annRes.data.map(a => ({
              id: a.id,
              title: a.title,
              message: a.message || a.content,
              category: a.category,
              priority: a.priority,
              createdAt: a.createdAt,
              isRead: false,
              acknowledged: false
            }))
          );
        }
      })
      .catch(() => {});
    return () => { active = false; };
  }, []);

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
    setNotifications(prev => prev.filter(n => n.id !== id));
    return target; // For undo restore
  }, [notifications]);

  const restoreNotification = useCallback((item) => {
    if (!item) return;
    setNotifications(prev => [item, ...prev]);
  }, []);

  const acknowledgeAnnouncement = useCallback((id) => {
    setAnnouncements(prev => prev.map(a => a.id === id ? { ...a, acknowledged: true } : a));
    setNotifications(prev => prev.map(n => n.id === id ? { ...n, acknowledged: true, isRead: true } : n));
  }, []);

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

