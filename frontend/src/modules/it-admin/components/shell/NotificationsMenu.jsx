import React from 'react';
import { NotificationBellButton } from '../../../../components/NotificationBellDrawer.jsx';
import { useStore } from '../../context/StoreContext';
import { resolveNotificationRoute } from '../../../../services/notificationsService.js';

export function NotificationsMenu() {
  const { navigate, hasPermission, isAuthenticated } = useStore();

  const handleOpenNotification = (notification) => {
    if (!isAuthenticated) return;
    const path = resolveNotificationRoute(notification, 'IT_ADMIN');
    const pageId = path.replace(/^\/it-admin\/?/, '') || 'dashboard';
    const permByPage = {
      accounts: 'User Profiles',
      access: 'Security',
      inventory: 'Assets',
      allocate: 'Assets',
      desk: 'Helpdesk',
      licences: 'Software',
      events: 'Security',
      reports: 'Reports',
    };
    const requiredPerm = permByPage[pageId];
    if (!requiredPerm || hasPermission(requiredPerm, 'read')) {
      navigate(pageId);
    } else {
      navigate('dashboard');
    }
  };

  return (
    <NotificationBellButton
      iconSize={16}
      onOpenNotification={handleOpenNotification}
    />
  );
}

export default NotificationsMenu;
