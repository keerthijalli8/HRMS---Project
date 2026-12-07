import React, { useState, useEffect } from 'react';
import { Icon } from '../components/Icon.jsx';

import {
  loadNotificationsForUser,
  markAsRead,
  markAllAsReadForUser,
  subscribeNotifications,
  syncNotificationsFromApi
} from '../services/notificationStore.js';

export const NotificationsView = ({
  currentUser,
  onTriggerToast,
  setCurrentRoute
}) => {

  const [notifications, setNotifications] = useState(
    () => loadNotificationsForUser(currentUser)
  );

  useEffect(() => {

    setNotifications(loadNotificationsForUser(currentUser));

    const unsub = subscribeNotifications(() => {
      setNotifications(
        loadNotificationsForUser(currentUser)
      );
    });
    syncNotificationsFromApi().catch(() => {});
    return unsub;

  }, [currentUser]);

  const unreadCount = notifications.filter(
    n => n.unread
  ).length;

  const handleMarkAll = () => {

    markAllAsReadForUser(currentUser);

    setNotifications(
      loadNotificationsForUser(currentUser)
    );

    onTriggerToast?.("Marked all alerts as read");

  };

  const handleItemClick = (notif) => {

    if (notif.unread) {

      markAsRead(notif.id);

      setNotifications(
        loadNotificationsForUser(currentUser)
      );

    }

    if (notif.taskId && setCurrentRoute) {

      setCurrentRoute("tasks");

    } else if (
      notif.type === "leave" && setCurrentRoute
    ) {

      setCurrentRoute("leave");

    } else if (
      notif.type === "approval" && setCurrentRoute
    ) {

      setCurrentRoute("approvals");

    } else if (
      (notif.type === "announcement" ||
       notif.type === "meeting") &&
      setCurrentRoute
    ) {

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

              {unreadCount > 0
                ? `${unreadCount} unread notification${unreadCount > 1 ? "s" : ""}`
                : "All caught up! No unread notifications."}

            </span>

          </div>

        </div>

        {unreadCount > 0 && (

          <button
            type="button"
            className="hn-mark-all"
            onClick={handleMarkAll}
          >

            <Icon
              name="check"
              className="w-4 h-4"
            />

            Mark All as Read

          </button>

        )}

      </div>

      {/* Notifications list */}

      <div className="hn-list">

        {notifications.length === 0 ? (

          <div className="hn-empty">

            <Icon
              name="bell"
              className="w-6 h-6"
            />

            <span className="text-sm font-semibold text-ink">
              No notifications
            </span>

            <span className="text-xs text-muted">
              You will see task assignments,
              updates and reminders here.
            </span>

          </div>

        ) : (

          notifications.map(notif => (

            <button
              type="button"
              key={notif.id}
              onClick={() => handleItemClick(notif)}
              className={
                `hn-row ${
                  notif.unread ? "hn-row-unread" : ""
                }`
              }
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

                  {notif.unread && (
                    <span className="hn-dot" />
                  )}

                </div>

                <div className="hn-description">
                  {notif.desc}
                </div>

              </div>

              <div className="hn-meta">

                <span className="hn-time">
                  {notif.time}
                </span>

                {notif.taskId && (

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

          ))

        )}

      </div>

    </section>

  );

};