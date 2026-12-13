/**
 * HR Notifications Store backed strictly by PostgreSQL (/api/v1/notifications).
 */

import { apiClient, hasBackendSession } from '../../../api/index.js';
import {
  dismissDbNotification,
  fetchDbNotifications,
  markAllDbNotificationsRead,
  setDbNotificationRead,
} from '../../../services/notificationsService.js';

let cachedHrNotifications = [];

if (typeof window !== 'undefined') {
  window.addEventListener('hrms:notifications-updated', (evt) => {
    const items = evt?.detail?.notifications;
    if (Array.isArray(items)) {
      cachedHrNotifications = items;
    }
  });
  window.addEventListener('hrms:auth-changed', () => {
    cachedHrNotifications = [];
  });
}

export async function syncNotificationsFromApi() {
  if (!hasBackendSession()) {
    cachedHrNotifications = [];
    return [];
  }
  const items = await fetchDbNotifications({ force: true });
  cachedHrNotifications = Array.isArray(items) ? items : [];
  return cachedHrNotifications;
}

export function loadAllNotifications() {
  return cachedHrNotifications;
}

export function loadNotificationsForUser() {
  return cachedHrNotifications;
}

export async function addNotification({ title, desc, icon = 'bell', type = 'task', targetEmployeeId = 'all', taskId }) {
  if (!hasBackendSession()) return null;
  const res = await apiClient.post('/v1/notifications', {
    employeeId: targetEmployeeId || 'all',
    category: type || 'system',
    icon: icon || 'bell',
    title,
    message: desc || title,
    meta: taskId ? { taskId } : {},
  });
  await fetchDbNotifications({ force: true });
  return res?.data || null;
}

export function markAsRead(notificationId) {
  return setDbNotificationRead(notificationId, true);
}

export function markAllAsReadForUser() {
  return markAllDbNotificationsRead();
}

export function dismissNotification(notificationId) {
  return dismissDbNotification(notificationId);
}

export function getUnreadCountForUser() {
  return cachedHrNotifications.filter((n) => !n.isRead).length;
}

export function subscribeNotifications(callback) {
  const handler = () => callback();
  window.addEventListener('hrms:notifications-updated', handler);
  return () => {
    window.removeEventListener('hrms:notifications-updated', handler);
  };
}
