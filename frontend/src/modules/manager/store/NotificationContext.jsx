import React, { createContext, useContext, useEffect, useState } from 'react';
import { apiClient, getStoredToken } from '../../../api/index.js';
import { initialNotifications } from '../data/notifications';

const NotificationContext = createContext(null);

export function NotificationProvider({ children, onTriggerToast, onApproveLeave, onRejectLeave }) {
  const [notifications, setNotifications] = useState(initialNotifications);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);

  useEffect(() => {
    const token = getStoredToken();
    if (!token || token.startsWith('hrms-test-only:')) return;
    let active = true;
    apiClient
      .get('/v1/notifications')
      .then((res) => {
        if (!active || !Array.isArray(res?.data) || !res.data.length) return;
        setNotifications(
          res.data.map((n) => ({
            id: n.id,
            category: n.category || 'System',
            title: n.title,
            detail: n.message || n.desc || '',
            time: (n.createdAt || '').slice(0, 10) || 'Just now',
            unread: !n.isRead,
            actionable: false,
          }))
        );
      })
      .catch(() => {});
    return () => { active = false; };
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

