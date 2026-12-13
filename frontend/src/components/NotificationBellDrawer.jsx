// src/components/NotificationBellDrawer.jsx
// Unified notification bell trigger + slide-over drawer layout shared across all role dashboards.

import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import {
  Bell,
  Calendar,
  Check,
  CheckCheck,
  Clock,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  Megaphone,
  ShieldAlert,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../auth/AuthContext.jsx';
import {
  getNotificationsPagePath,
  resolveNotificationRoute,
  useDbNotifications,
} from '../services/notificationsService.js';
import './NotificationBellDrawer.css';

function getCategoryIcon(category) {
  const c = String(category || '').toLowerCase();
  if (c === 'announcement') return Megaphone;
  if (c === 'holiday' || c === 'leave') return Calendar;
  if (c === 'attendance') return Clock;
  if (c === 'security' || c === 'restriction' || c === 'access & compliance' || c === 'compliance') {
    return ShieldAlert;
  }
  if (c === 'employee' || c === 'organization') return Users;
  if (c === 'tasks' || c === 'payroll') return FileText;
  return Bell;
}

export function UnifiedNotificationDrawer({
  isOpen,
  onClose,
  onOpenNotification = null,
  onViewAll = null,
}) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const {
    notifications,
    unreadCount,
    loading,
    markRead,
    markUnread,
    markAllRead,
    dismiss,
  } = useDbNotifications();

  const [filter, setFilter] = useState('all');

  useEffect(() => {
    if (!isOpen) return undefined;
    const handleKey = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose]);

  if (!isOpen || typeof document === 'undefined') return null;

  const filtered = notifications.filter((item) => {
    if (filter === 'unread') return !item.isRead;
    if (filter === 'read') return item.isRead;
    return true;
  });

  const shown = filtered;
  const readCount = notifications.filter((n) => n.isRead).length;
  const viewAllPath = getNotificationsPagePath(user?.role || user?.primaryRole);

  const handleItemOpen = (item) => {
    if (!item.isRead) {
      markRead(item.id);
    }
    onClose?.();
    if (typeof onOpenNotification === 'function') {
      onOpenNotification(item);
      return;
    }
    const targetPath = resolveNotificationRoute(item, user?.role || user?.primaryRole);
    if (targetPath) {
      navigate(targetPath);
    }
  };

  const handleViewAllClick = () => {
    onClose?.();
    if (typeof onViewAll === 'function') {
      onViewAll();
      return;
    }
    if (viewAllPath) {
      navigate(viewAllPath);
    }
  };

  return createPortal(
    <div className="hrms-notif-portal" role="dialog" aria-modal="true" aria-labelledby="hrms-notif-drawer-title">
      <div className="hrms-notif-backdrop" onClick={onClose} aria-hidden="true" />
      <aside className="hrms-notif-drawer">
        <header className="hrms-notif-drawer-header">
          <div className="hrms-notif-title-row">
            <div className="hrms-notif-title-group">
              <span className="hrms-notif-title-icon">
                <Bell size={16} />
              </span>
              <h2 id="hrms-notif-drawer-title">Notifications</h2>
              {unreadCount > 0 && (
                <span className="hrms-notif-unread-pill" title={`${unreadCount} unread`}>
                  {unreadCount}
                </span>
              )}
            </div>
            <button
              type="button"
              className="hrms-notif-close"
              onClick={onClose}
              aria-label="Close notifications"
            >
              <X size={18} />
            </button>
          </div>

          <div className="hrms-notif-controls-row">
            <div className="hrms-notif-tabs" role="tablist" aria-label="Notification filter">
              {[
                ['all', `All (${notifications.length})`],
                ['unread', `Unread (${unreadCount})`],
                ['read', `Read (${readCount})`],
              ].map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={filter === key}
                  className={`hrms-notif-tab${filter === key ? ' is-active' : ''}`}
                  onClick={() => setFilter(key)}
                >
                  {label}
                </button>
              ))}
            </div>

            <button
              type="button"
              className="hrms-notif-mark-all"
              onClick={markAllRead}
              disabled={unreadCount === 0}
            >
              <CheckCheck size={14} />
              <span>Mark all read</span>
            </button>
          </div>
        </header>

        <div className="hrms-notif-list">
          {loading && shown.length === 0 ? (
            <div className="hrms-notif-empty">Loading notifications...</div>
          ) : shown.length === 0 ? (
            <div className="hrms-notif-empty">
              {filter === 'unread' ? "You're all caught up." : 'No notifications found.'}
            </div>
          ) : (
            shown.map((item) => {
              const IconComp = getCategoryIcon(item.rawCategory || item.category);
              return (
                <div
                  key={item.id}
                  className={`hrms-notif-card${!item.isRead ? ' is-unread' : ''}`}
                >
                  <button
                    type="button"
                    className="hrms-notif-card-main"
                    onClick={() => handleItemOpen(item)}
                  >
                    <span className="hrms-notif-card-icon">
                      <IconComp size={16} />
                      {!item.isRead && <span className="hrms-notif-dot" aria-hidden="true" />}
                    </span>

                    <div className="hrms-notif-card-body">
                      <div className="hrms-notif-card-top">
                        <span className="hrms-notif-card-title">{item.title}</span>
                        <span className="hrms-notif-category">{item.category}</span>
                      </div>
                      {item.message && (
                        <p className="hrms-notif-card-desc">{item.message}</p>
                      )}
                      <span className="hrms-notif-card-time">{item.time}</span>
                    </div>
                  </button>

                  <div className="hrms-notif-card-actions">
                    <button
                      type="button"
                      className="hrms-notif-action-btn"
                      title={item.isRead ? 'Mark as unread' : 'Mark as read'}
                      aria-label={item.isRead ? 'Mark as unread' : 'Mark as read'}
                      onClick={() => (item.isRead ? markUnread(item.id) : markRead(item.id))}
                    >
                      {item.isRead ? <EyeOff size={13} /> : <Check size={13} />}
                    </button>
                    <button
                      type="button"
                      className="hrms-notif-action-btn"
                      title="Dismiss notification"
                      aria-label="Dismiss notification"
                      onClick={() => dismiss(item.id)}
                    >
                      <X size={13} />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>

        <footer className="hrms-notif-footer">
          <span className="hrms-notif-footer-meta">
            {unreadCount} unread · {notifications.length} total
          </span>
          {(onViewAll || viewAllPath) && (
            <button
              type="button"
              className="hrms-notif-view-all"
              onClick={handleViewAllClick}
            >
              <span>View all notifications</span>
              <ExternalLink size={13} />
            </button>
          )}
        </footer>
      </aside>
    </div>,
    document.body
  );
}

export function NotificationBellButton({
  className = '',
  iconSize = 17,
  onOpenNotification = null,
  onViewAll = null,
  onBeforeOpen = null,
}) {
  const [open, setOpen] = useState(false);
  const { unreadCount } = useDbNotifications();

  return (
    <>
      <button
        type="button"
        data-touch="compact"
        className={`hrms-notif-trigger${open ? ' is-open' : ''}${className ? ` ${className}` : ''}`}
        aria-label={`Notifications, ${unreadCount} unread`}
        aria-expanded={open}
        title={`Notifications (${unreadCount} unread)`}
        onClick={() => {
          onBeforeOpen?.();
          setOpen((v) => !v);
        }}
      >
        <Bell size={iconSize} />
        {unreadCount > 0 && (
          <span className="hrms-notif-badge">
            {unreadCount}
          </span>
        )}
      </button>

      <UnifiedNotificationDrawer
        isOpen={open}
        onClose={() => setOpen(false)}
        onOpenNotification={onOpenNotification}
        onViewAll={onViewAll}
      />
    </>
  );
}

export default NotificationBellButton;
