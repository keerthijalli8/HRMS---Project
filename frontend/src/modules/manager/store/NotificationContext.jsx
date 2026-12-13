import React, { createContext, useContext, useMemo, useState } from 'react';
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
    markAllRead,
    dismiss,
  } = useDbNotifications();

  const [isDrawerOpen, setIsDrawerOpen] = useState(false);

  const notifications = useMemo(
    () =>
      rawNotifications.map((n) => ({
        ...n,
        timestamp: n.group || 'Today',
        actionable: false,
        targetRoute: resolveNotificationRoute(n, 'MANAGER'),
      })),
    [rawNotifications]
  );

  return (
    <NotificationContext.Provider
      value={{
        notifications,
        unreadCount,
        loading,
        error,
        isDrawerOpen,
        setIsDrawerOpen,
        markAsRead: markRead,
        markAsUnread: markUnread,
        markAllAsRead: markAllRead,
        dismissNotification: dismiss,
        refreshNotifications: refresh,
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
