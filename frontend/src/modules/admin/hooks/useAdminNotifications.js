import { useCallback, useMemo } from "react";
import {
  resolveNotificationRoute,
  useDbNotifications,
} from "../../../services/notificationsService";

export default function useAdminNotifications() {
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

  const notifications = useMemo(
    () =>
      rawNotifications.map((item) => ({
        ...item,
        timestamp: item.createdAt || item.time,
        path: resolveNotificationRoute(item, "ADMIN"),
      })),
    [rawNotifications]
  );

  const setRead = useCallback(
    (notification, isRead) => {
      if (!notification?.id) return false;
      if (isRead) {
        markRead(notification.id);
      } else {
        markUnread(notification.id);
      }
      return true;
    },
    [markRead, markUnread]
  );

  const handleDismiss = useCallback(
    (notification) => {
      if (!notification?.id) return false;
      dismiss(notification.id);
      return true;
    },
    [dismiss]
  );

  return {
    notifications,
    unreadCount,
    loading,
    error,
    refresh,
    setRead,
    markAllRead,
    dismiss: handleDismiss,
  };
}
