import React, { useState, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { Check, EyeOff, X } from 'lucide-react';
import { Icon } from '../components/Icon.jsx';
import {
  resolveNotificationRoute,
  useDbNotifications,
} from '../../../services/notificationsService.js';

export const NotificationsView = ({
  onTriggerToast,
  setCurrentRoute
}) => {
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

  const readCount = useMemo(
    () => notifications.filter((n) => n.isRead).length,
    [notifications]
  );

  const filtered = useMemo(
    () =>
      notifications.filter((n) => {
        if (filter === 'unread') return !n.isRead;
        if (filter === 'read') return n.isRead;
        return true;
      }),
    [filter, notifications]
  );

  const handleMarkAll = () => {
    markAllRead();
    onTriggerToast?.("Marked all alerts as read");
  };

  const handleItemClick = (notif) => {
    if (!notif.isRead) {
      markRead(notif.id);
    }

    const resolvedPath = resolveNotificationRoute(notif, 'HR');
    if (resolvedPath) {
      navigate(resolvedPath);
      return;
    }

    if (notif.taskId && setCurrentRoute) {
      setCurrentRoute("tasks");
    } else if (notif.type === "leave" && setCurrentRoute) {
      setCurrentRoute("leave");
    } else if (notif.type === "approval" && setCurrentRoute) {
      setCurrentRoute("approvals");
    } else if ((notif.type === "announcement" || notif.type === "meeting") && setCurrentRoute) {
      setCurrentRoute("announcements");
    }
  };

  return (

    <section className="hr-notifications-v2">

      <style>{`

        .hr-notifications-v2 {
          width: 100%;
          min-width: 0;
          display: flex;
          flex-direction: column;
          gap: 14px;
        }

        .hr-notifications-v2 .hn-toolbar {
          display: flex !important;
          flex-direction: row !important;
          align-items: center !important;
          justify-content: space-between !important;
          flex-wrap: wrap;
          gap: 12px;
          padding: 4px 0 6px !important;
          margin: 0 !important;
          background: transparent !important;
          border: none !important;
          box-shadow: none !important;
          border-radius: 0 !important;
          min-height: 0 !important;
          height: auto !important;
          text-align: left !important;
        }

        .hr-notifications-v2 .hn-heading {
          display: flex;
          flex-direction: column;
          align-items: flex-start;
          justify-content: center;
          gap: 4px;
          min-width: 0;
        }

        .hr-notifications-v2 .hn-title {
          font-size: 16px;
          font-weight: 650;
          line-height: 1.4;
          color: var(--ink, #e5eff0);
          margin: 0;
          padding: 0;
          text-align: left;
        }

        .hr-notifications-v2 .hn-subtitle {
          display: flex;
          align-items: center;
          gap: 7px;
          font-size: 12px;
          line-height: 1.4;
          color: var(--muted, #9fb2ba);
        }

        .hr-notifications-v2 .hn-dot {
          width: 7px;
          height: 7px;
          flex-shrink: 0;
          border-radius: 50%;
          background: var(--accent, #61d8c4);
        }

        .hr-notifications-v2 .hn-mark-all {
          display: inline-flex !important;
          flex-direction: row !important;
          align-items: center !important;
          justify-content: center !important;
          gap: 7px;
          width: auto !important;
          min-width: 0 !important;
          min-height: 34px !important;
          height: 34px !important;
          padding: 0 12px !important;
          margin: 0 !important;
          border: 1px solid var(--line, #34515b);
          border-radius: 8px;
          background: var(--surface2, #193440);
          color: var(--accent, #61d8c4);
          font-size: 12px;
          font-weight: 600;
          white-space: nowrap;
          cursor: pointer;
          box-shadow: none;
          transition: background 150ms ease;
        }

        .hr-notifications-v2 .hn-mark-all:hover {
          background: var(--surface, #23434e);
          border-color: var(--accent, #61d8c4);
        }

        .hr-notifications-v2 .hn-mark-all:disabled {
          opacity: 0.45;
          cursor: not-allowed;
        }

        .hr-notifications-v2 .hn-tabs {
          display: flex;
          align-items: center;
          flex-wrap: wrap;
          gap: 8px;
        }

        .hr-notifications-v2 .hn-tab {
          display: inline-flex;
          align-items: center;
          padding: 6px 12px;
          border-radius: 999px;
          border: 1px solid var(--line, #34515b);
          background: var(--surface2, #193440);
          color: var(--muted, #9fb2ba);
          font-size: 12px;
          font-weight: 600;
          cursor: pointer;
          transition: all 150ms ease;
        }

        .hr-notifications-v2 .hn-tab:hover {
          color: var(--ink, #e5eff0);
          border-color: var(--accent, #61d8c4);
        }

        .hr-notifications-v2 .hn-tab.is-active {
          background: var(--accent, #61d8c4);
          color: var(--on-accent, #071b26);
          border-color: var(--accent, #61d8c4);
        }

        .hr-notifications-v2 .hn-row-actions {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          flex-shrink: 0;
        }

        .hr-notifications-v2 .hn-icon-btn {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          width: 28px;
          height: 28px;
          border-radius: 8px;
          border: 1px solid var(--line, #34515b);
          background: var(--surface2, #193440);
          color: var(--muted, #9fb2ba);
          cursor: pointer;
          transition: all 150ms ease;
        }

        .hr-notifications-v2 .hn-icon-btn:hover {
          color: var(--ink, #e5eff0);
          border-color: var(--accent, #61d8c4);
        }

        .hr-notifications-v2 .hn-list {
          display: flex;
          flex-direction: column;
          overflow: hidden;
          padding: 0 !important;
          margin: 0;
          background: var(--surface, #142c37);
          background-image: none !important;
          border: 1px solid var(--line, #34515b);
          border-radius: 12px;
          box-shadow: none;
        }

        .hr-notifications-v2 .hn-row {
          position: relative;
          display: flex !important;
          flex-direction: row !important;
          align-items: center !important;
          justify-content: flex-start !important;
          width: 100%;
          min-width: 0;
          min-height: 64px;
          height: auto !important;
          padding: 12px 15px !important;
          gap: 12px;
          border: 0;
          border-bottom: 1px solid var(--line, #34515b);
          border-radius: 0;
          background: transparent;
          text-align: left !important;
          cursor: pointer;
          box-shadow: none;
          transition: background 150ms ease;
        }

        .hr-notifications-v2 .hn-row:last-child {
          border-bottom: none;
        }

        .hr-notifications-v2 .hn-row:hover {
          background: var(--surface2, #193440);
        }

        .hr-notifications-v2 .hn-row-unread {
          background: rgba(97, 216, 196, 0.035);
        }

        .hr-notifications-v2 .hn-row-unread::before {
          content: "";
          position: absolute;
          left: 0;
          top: 12px;
          bottom: 12px;
          width: 3px;
          border-radius: 0 3px 3px 0;
          background: var(--accent, #61d8c4);
        }

        .hr-notifications-v2 .hn-icon {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          width: 34px;
          height: 34px;
          flex: 0 0 34px;
          border: 1px solid var(--line, #34515b);
          border-radius: 8px;
          background: var(--surface2, #193440);
          color: var(--accent, #61d8c4);
        }

        .hr-notifications-v2 .hn-content {
          flex: 1;
          min-width: 0;
          display: flex;
          flex-direction: column;
          align-items: flex-start;
          gap: 4px;
        }

        .hr-notifications-v2 .hn-item-title {
          display: flex;
          align-items: center;
          gap: 8px;
          max-width: 100%;
          color: var(--ink, #e5eff0);
          font-size: 13px;
          font-weight: 600;
          line-height: 1.4;
        }

        .hr-notifications-v2 .hn-item-title-text {
          min-width: 0;
          overflow-wrap: anywhere;
        }

        .hr-notifications-v2 .hn-description {
          width: 100%;
          color: var(--muted, #9fb2ba);
          font-size: 12px;
          line-height: 1.5;
          white-space: pre-wrap;
          overflow-wrap: anywhere;
        }

        .hr-notifications-v2 .hn-meta {
          display: flex;
          flex-direction: column;
          align-items: flex-end;
          justify-content: center;
          flex-shrink: 0;
          gap: 6px;
          margin-left: auto;
        }

        .hr-notifications-v2 .hn-time {
          color: var(--muted, #9fb2ba);
          font-size: 11px;
          white-space: nowrap;
        }

        .hr-notifications-v2 .hn-action {
          display: inline-flex;
          align-items: center;
          gap: 4px;
          color: var(--accent, #61d8c4);
          font-size: 11px;
          font-weight: 600;
          line-height: 1.4;
          white-space: nowrap;
        }

        .hr-notifications-v2 .hn-empty {
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          gap: 8px;
          padding: 36px 16px;
          text-align: center;
          color: var(--muted, #9fb2ba);
        }

        .hr-notifications-v2 .hn-row:focus-visible,
        .hr-notifications-v2 .hn-mark-all:focus-visible {
          outline: 2px solid var(--accent, #61d8c4);
          outline-offset: -2px;
        }

        @media (max-width: 640px) {

          .hr-notifications-v2 .hn-toolbar {
            gap: 10px;
          }

          .hr-notifications-v2 .hn-title {
            font-size: 14px;
          }

          .hr-notifications-v2 .hn-row {
            align-items: flex-start !important;
            padding: 11px !important;
            gap: 9px;
            flex-wrap: wrap;
          }

          .hr-notifications-v2 .hn-content {
            flex: 1 1 calc(100% - 45px);
          }

          .hr-notifications-v2 .hn-meta {
            flex-direction: row;
            align-items: center;
            justify-content: space-between;
            width: calc(100% - 43px);
            margin-left: 43px;
          }

          .hr-notifications-v2 .hn-description {
            font-size: 11px;
          }

        }

      `}</style>

      {/* Compact notification toolbar */}

      <div className="hn-toolbar">

        <div className="hn-heading">

          <h2 className="hn-title">
            Notifications &amp; Action Alerts
          </h2>

          <div className="hn-subtitle">

            {unreadCount > 0 && (
              <span className="hn-dot" />
            )}

            <span>
              {unreadCount} unread &middot; {readCount} read &middot; {notifications.length} total
            </span>

          </div>

        </div>

        <button
          type="button"
          className="hn-mark-all"
          onClick={handleMarkAll}
          disabled={unreadCount === 0}
        >

          <Icon
            name="check"
            className="w-4 h-4"
          />

          Mark All as Read

        </button>

      </div>

      <div className="hn-tabs" role="tablist" aria-label="Filter notifications">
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
            className={`hn-tab${filter === key ? ' is-active' : ''}`}
            onClick={() => setFilter(key)}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Notifications list */}

      <div className="hn-list">

        {loading && filtered.length === 0 ? (
          <div className="hn-empty">
            <span className="text-xs text-muted">Loading notifications...</span>
          </div>
        ) : filtered.length === 0 ? (

          <div className="hn-empty">

            <Icon
              name="bell"
              className="w-6 h-6"
            />

            <span className="text-sm font-semibold text-ink">
              {filter === 'unread' ? "You're all caught up" : 'No notifications found'}
            </span>

            <span className="text-xs text-muted">
              You will see task assignments,
              updates and reminders here.
            </span>

          </div>

        ) : (

          filtered.map(notif => (

            <div
              key={notif.id}
              className={
                `hn-row ${
                  !notif.isRead ? "hn-row-unread" : ""
                }`
              }
            >

              <button
                type="button"
                onClick={() => handleItemClick(notif)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '12px',
                  flex: 1,
                  minWidth: 0,
                  background: 'transparent',
                  border: 'none',
                  padding: 0,
                  textAlign: 'left',
                  cursor: 'pointer',
                }}
              >

                <span className="hn-icon">

                  <Icon
                    name={notif.icon || "bell"}
                    className="w-4 h-4"
                  />

                </span>

                <div className="hn-content">

                  <div className="hn-item-title">

                    <span className="hn-item-title-text">
                      {notif.title}
                    </span>

                    {!notif.isRead && (
                      <span className="hn-dot" />
                    )}

                  </div>

                  <div className="hn-description">
                    {notif.message || notif.desc}
                  </div>

                </div>

                <div className="hn-meta">

                  <span className="hn-time">
                    {notif.time}
                  </span>

                  {notif.meta?.taskId && (

                    <span className="hn-action">
                      View Task
                      <span>&rarr;</span>
                    </span>

                  )}

                  {notif.type === "leave" && (

                    <span className="hn-action">
                      View Leave
                      <span>&rarr;</span>
                    </span>

                  )}

                  {notif.type === "approval" && (

                    <span className="hn-action">
                      Review Approval
                      <span>&rarr;</span>
                    </span>

                  )}

                  {notif.type === "announcement" && (

                    <span className="hn-action">
                      View Announcement
                      <span>&rarr;</span>
                    </span>

                  )}

                </div>

              </button>

              <div className="hn-row-actions">
                <button
                  type="button"
                  className="hn-icon-btn"
                  title={notif.isRead ? 'Mark as unread' : 'Mark as read'}
                  aria-label={notif.isRead ? 'Mark as unread' : 'Mark as read'}
                  onClick={() => (notif.isRead ? markUnread(notif.id) : markRead(notif.id))}
                >
                  {notif.isRead ? <EyeOff size={13} /> : <Check size={13} />}
                </button>
                <button
                  type="button"
                  className="hn-icon-btn"
                  title="Dismiss notification"
                  aria-label="Dismiss notification"
                  onClick={() => dismiss(notif.id)}
                >
                  <X size={13} />
                </button>
              </div>

            </div>

          ))

        )}

      </div>

    </section>

  );

};