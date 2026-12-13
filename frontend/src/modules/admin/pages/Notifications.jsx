import { useMemo, useState } from "react";
import { Bell, CheckCheck, CircleAlert } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { NotificationItems } from "../components/TopNavigation";
import useAdminNotifications from "../hooks/useAdminNotifications";
import "../style/Notifications.css";

export default function Notifications() {
  const navigate = useNavigate();
  const [filter, setFilter] = useState("All");
  const notifications = useAdminNotifications();
  const readCount = useMemo(
    () => notifications.notifications.filter((n) => n.isRead).length,
    [notifications.notifications]
  );
  const items = useMemo(() => notifications.notifications.filter((notification) => (
    filter === "All" || (filter === "Read" ? notification.isRead : !notification.isRead)
  )), [filter, notifications.notifications]);

  const openNotification = (notification) => {
    notifications.setRead(notification, true);
    navigate(notification.path);
  };

  return <main className="notifications-page">
    <header className="notifications-page-header">
      <div>
        <p>Live database notifications synced to your account.</p>
      </div>
    </header>
    <section className="notifications-panel">
      <div className="notifications-panel-heading">
        <div><h2><Bell size={18} /> Notification center</h2><p>{notifications.unreadCount} unread · {readCount} read · {notifications.notifications.length} total</p></div>
        <button type="button" className="notifications-mark-all" disabled={!notifications.unreadCount} onClick={notifications.markAllRead}><CheckCheck size={16} /> Mark All as Read</button>
      </div>
      {notifications.error && <p className="notifications-error" role="alert"><CircleAlert size={16} />{notifications.error}</p>}
      <div className="notifications-page-filters" role="tablist" aria-label="Filter notifications">
        {[
          ["All", `All (${notifications.notifications.length})`],
          ["Unread", `Unread (${notifications.unreadCount})`],
          ["Read", `Read (${readCount})`],
        ].map(([key, label]) => <button type="button" role="tab" aria-selected={filter === key} className={filter === key ? "active" : ""} key={key} onClick={() => setFilter(key)}>{label}</button>)}
      </div>
      <NotificationItems
        items={items}
        onOpen={openNotification}
        onRead={notifications.setRead}
        onDismiss={notifications.dismiss}
      />
      <p className="notifications-data-note">Notifications and read states are stored directly in the PostgreSQL database.</p>
    </section>
  </main>;
}
