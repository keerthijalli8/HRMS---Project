// src/context/NotificationContext.jsx
// Central notification state backed strictly by PostgreSQL (/api/v1/notifications).

import React, { createContext, useContext, useMemo, useCallback } from 'react';
import {
  resolveNotificationRoute,
  useDbNotifications,
} from '../../../services/notificationsService.js';

const NotificationContext = createContext(null);

export function NotificationProvider({ children }) {
  const {
    notifications: rawNotifications,
    unreadCount,
    loading,
    error,
    refresh,
    markRead,
    markUnread,
    toggleRead,
    markAllRead,
    dismiss,
  } = useDbNotifications();

  const notifications = useMemo(
    () =>
      rawNotifications.map((n) => ({
        ...n,
        link: resolveNotificationRoute(n, 'EMPLOYEE'),
      })),
    [rawNotifications]
  );

  const announcements = useMemo(
    () =>
      notifications
        .filter((n) => n.rawCategory === 'announcement')
        .map((n) => ({
          ...n,
          content: n.message || n.detail || '',
          date: n.time || '',
          isImportant: ['high', 'critical', 'urgent'].includes(
            String(n.meta?.priority || '').toLowerCase()
          ),
        })),
    [notifications]
  );

  const dismissNotification = useCallback(
    (id) => {
      const target = notifications.find((n) => n.id === id) || null;
      dismiss(id);
      return target;
    },
    [dismiss, notifications]
  );

  return (
    <NotificationContext.Provider
      value={{
        notifications,
        announcements,
        unreadCount,
        loading,
        error,
        markAsRead: markRead,
        markAsUnread: markUnread,
        toggleReadStatus: toggleRead,
        markAllAsRead: markAllRead,
        markAnnouncementRead: markRead,
        dismissNotification,
        restoreNotification: refresh,
        refreshNotifications: refresh,
        acknowledgeAnnouncement: markRead,
      }}
    >
      {children}
    </NotificationContext.Provider>
  );
}

export function useNotifications() {
  const ctx = useContext(NotificationContext);
  if (!ctx) {
    throw new Error('useNotifications must be used within a NotificationProvider');
  }
  return ctx;
}
