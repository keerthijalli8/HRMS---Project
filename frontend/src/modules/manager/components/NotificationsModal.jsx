import React from 'react';
import { UnifiedNotificationDrawer } from '../../../components/NotificationBellDrawer.jsx';

export default function NotificationsModal({
  isOpen,
  onClose,
  onNavigate,
}) {
  return (
    <UnifiedNotificationDrawer
      isOpen={isOpen}
      onClose={onClose}
      onViewAll={() => onNavigate?.('/manager/notifications')}
    />
  );
}
