  /**
   * Central Notifications Store for HRMS India
   * Supports real-time task alerts, due-date reminders, completions, and general HR alerts.
   * Persisted in localStorage (hrms_notifications_v1).
   */

<<<<<<< HEAD
import { apiClient, hasBackendSession } from '../../../api/index.js';
=======
  import { apiClient, getStoredToken } from '../../../api/index.js';
>>>>>>> fa47073 (chnages leaves front end and backend)

  const STORAGE_KEY = "hrms_notifications_v1";
  const EVENT_NAME = "hrms_notifications_updated";

<<<<<<< HEAD
export async function syncNotificationsFromApi() {
  if (!hasBackendSession()) return loadAllNotifications();
  try {
    const res = await apiClient.get("/v1/notifications");
    const rows = Array.isArray(res?.data) ? res.data : [];
    const mapped = rows.map((n) => ({
      id: n.id,
      icon: n.icon || "bell",
      title: n.title,
      desc: n.message || n.desc || "",
      time: (n.createdAt || "").slice(0, 10) || "Just now",
      timestamp: Date.parse(n.createdAt) || Date.now(),
      unread: !n.isRead,
      targetEmployeeId: n.employeeId || "all",
      type: n.category || "system",
      taskId: n.meta?.taskId,
    }));
    saveAllNotifications(mapped);
    return mapped;
  } catch (e) {
    console.warn("Unable to sync HR notifications from PostgreSQL:", e);
    return loadAllNotifications();
=======
  function hasBackendSession() {
    const token = getStoredToken();
    return Boolean(token && !token.startsWith("hrms-test-only:"));
>>>>>>> fa47073 (chnages leaves front end and backend)
  }

  export async function syncNotificationsFromApi() {
    if (!hasBackendSession()) return loadAllNotifications();
    try {
      const res = await apiClient.get("/v1/notifications");
      const rows = Array.isArray(res?.data) ? res.data : [];
      if (!rows.length) return loadAllNotifications();
      const mapped = rows.map((n) => ({
        id: n.id,
        icon: n.icon || "bell",
        title: n.title,
        desc: n.message || n.desc || "",
        time: (n.createdAt || "").slice(0, 10) || "Just now",
        timestamp: Date.parse(n.createdAt) || Date.now(),
        unread: !n.isRead,
        targetEmployeeId: n.employeeId || "all",
        type: n.category || "system",
        taskId: n.meta?.taskId,
      }));
      saveAllNotifications(mapped);
      return mapped;
    } catch (e) {
      console.warn("Unable to sync HR notifications from PostgreSQL:", e);
      return loadAllNotifications();
    }
  }

<<<<<<< HEAD
export function loadAllNotifications() {
  const backend = hasBackendSession();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      if (backend) return [];
      localStorage.setItem(STORAGE_KEY, JSON.stringify(INITIAL_NOTIFICATIONS));
      return INITIAL_NOTIFICATIONS;
    }
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) return parsed;
    return backend ? [] : INITIAL_NOTIFICATIONS;
  } catch (e) {
    console.warn("Failed to load notifications from storage", e);
    return backend ? [] : INITIAL_NOTIFICATIONS;
=======
  const INITIAL_NOTIFICATIONS = [
    {
      id: "NOTIF-101",
      icon: "alert-triangle",
      title: "Passport Expiring Soon: EMP-1102 (Rohan Varma)",
      desc: "Expires in 28 days. Prompt employee for renewal submission.",
      time: "1 hr ago",
      timestamp: Date.now() - 3600000,
      unread: true,
      targetEmployeeId: "all",
      type: "system"
    },
    {
      id: "NOTIF-102",
      icon: "dollar-sign",
      title: "October TDS Reconciliation Ready for Review",
      desc: "Finance has finalized tax deductions for 12 employees.",
      time: "3 hrs ago",
      timestamp: Date.now() - 3 * 3600000,
      unread: true,
      targetEmployeeId: "all",
      type: "payroll"
    },
    {
      id: "NOTIF-103",
      icon: "calendar",
      title: "Medical Leave Submitted by Anita Desai",
      desc: "Requires HR approval before biometric cycle closes.",
      time: "4 hrs ago",
      timestamp: Date.now() - 4 * 3600000,
      unread: true,
      targetEmployeeId: "all",
      type: "leave"
    },
    {
      id: "NOTIF-104",
      icon: "check-square",
      title: "New Task: Q3 Indian Payroll Compliance Audit",
      desc: "Assigned by Meera Reddy (HR Manager). Due on 12 Nov 2026.",
      time: "5 hrs ago",
      timestamp: Date.now() - 5 * 3600000,
      unread: true,
      targetEmployeeId: "EMP-1088",
      taskId: "TSK-1001",
      type: "task"
    },
    {
      id: "NOTIF-105",
      icon: "alert-triangle",
      title: "Overdue Task Alert: Gratuity Valuation Report",
      desc: "Task was due on 08 Nov 2026. Action required immediately.",
      time: "1 day ago",
      timestamp: Date.now() - 86400000,
      unread: true,
      targetEmployeeId: "EMP-1088",
      taskId: "TSK-1004",
      type: "task"
    },
    {
      id: "NOTIF-106",
      icon: "check-square",
      title: "New Task: Kubernetes Cluster Node Migration",
      desc: "Assigned by Aarav Sharma (Engineering Manager). Due on 14 Nov 2026.",
      time: "1 day ago",
      timestamp: Date.now() - 90000000,
      unread: true,
      targetEmployeeId: "EMP-1145",
      taskId: "TSK-1002",
      type: "task"
    }
  ];

  export function loadAllNotifications() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(INITIAL_NOTIFICATIONS));
        return INITIAL_NOTIFICATIONS;
      }
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
      return INITIAL_NOTIFICATIONS;
    } catch (e) {
      console.warn("Failed to load notifications from storage", e);
      return INITIAL_NOTIFICATIONS;
    }
>>>>>>> fa47073 (chnages leaves front end and backend)
  }

  export function saveAllNotifications(notifications) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(notifications));
      window.dispatchEvent(new CustomEvent(EVENT_NAME, { detail: notifications }));
    } catch (e) {
      console.error("Failed to save notifications", e);
    }
  }

  const READ_ANN_NOTIFS_KEY = "hrms_hr_read_ann_notifs_v1";

  function readStorageJson(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  }

  function isHrAnnouncementVisible(a, nowMs = Date.now()) {
    if (!a) return false;
    const st = String(a.status || "Published").toLowerCase();
    if (st === "draft" || st === "drafts" || st === "archived") return false;
    if (st === "scheduled") {
      const rawTs = a.publishAt || (a.publishDate ? `${a.publishDate}T${a.publishTime || "00:00"}` : "");
      if (rawTs) {
        const ts = Date.parse(rawTs);
        return !Number.isNaN(ts) && ts <= nowMs;
      }
    }
    return true;
  }

  function loadMergedAnnouncementList() {
    const hrAnns = readStorageJson("hrms_announcements_v1", []);
    const byId = new Map();
    if (Array.isArray(hrAnns)) {
      hrAnns.forEach((a) => {
        if (a && a.id) byId.set(String(a.id), a);
      });
    }
    if (!hasBackendSession()) {
      const mgrAnns = readStorageJson("hrms_mgr_announcements_v1", []);
      const empAnns = readStorageJson("hrms_emp_announcements", []);
      [...(Array.isArray(mgrAnns) ? mgrAnns : []), ...(Array.isArray(empAnns) ? empAnns : [])].forEach((a) => {
        if (a && a.id && !byId.has(String(a.id))) {
          byId.set(String(a.id), a);
        }
      });
    }
    return Array.from(byId.values());
  }

  export function loadNotificationsForUser(user) {
    const all = loadAllNotifications();
    const userEmpId = user?.employeeId || "";
    const userRole = (user?.systemRole || user?.role || "").toLowerCase();
    const isSuper = userRole.includes("hr") || userRole.includes("admin") || userRole.includes("manager");

    const filteredBase = !user
      ? all
      : all.filter(n => {
          if (!n.targetEmployeeId || n.targetEmployeeId === "all") return true;
          if (n.targetEmployeeId === userEmpId) return true;
          if (isSuper && n.targetRole === "supervisor") return true;
          return false;
        });

    const coveredAnnIds = new Set(
      filteredBase
        .map((n) => n.announcementId || n?.meta?.announcementId)
        .filter(Boolean)
        .map(String)
    );
    const coveredSignatures = new Set(
      filteredBase
        .filter((n) => ["announcement", "announcements", "holiday"].includes(String(n.type || "").toLowerCase()))
        .map((n) => `${String(n.title || "").trim().toLowerCase()}::${String(n.desc || n.message || "").trim().toLowerCase()}`)
    );

    const readAnnSet = new Set(
      (Array.isArray(readStorageJson(READ_ANN_NOTIFS_KEY, [])) ? readStorageJson(READ_ANN_NOTIFS_KEY, []) : []).map(String)
    );

    const syntheticAnns = loadMergedAnnouncementList()
      .filter((a) => isHrAnnouncementVisible(a))
      .filter((a) => {
        const idStr = String(a.id);
        if (coveredAnnIds.has(idStr)) return false;
        const body = String(a.description || a.message || a.content || "").trim().toLowerCase();
        const sig = `${String(a.title || "").trim().toLowerCase()}::${body}`;
        return !coveredSignatures.has(sig);
      })
      .map((a) => {
        const notifId = `ANN_NOTIF_${a.id}`;
        const desc = a.description || a.message || a.content || "";
        const ts =
          typeof a.createdAt === "number"
            ? a.createdAt
            : Date.parse(a.publishAt || a.createdAt || "") || 0;
        const timeLabel =
          a.publishDate ||
          a.date ||
          (typeof a.createdAt === "string" ? a.createdAt.slice(0, 10) : "") ||
          "Announcement";
        return {
          id: notifId,
          announcementId: String(a.id),
          icon: "megaphone",
          title: a.title || "Announcement",
          desc,
          time: timeLabel,
          timestamp: ts,
          unread: !readAnnSet.has(notifId),
          targetEmployeeId: "all",
          type: "announcement",
        };
      });

    return [...filteredBase, ...syntheticAnns].sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
  }

  export function addNotification({ title, desc, icon = "bell", type = "task", targetEmployeeId = "all", targetRole, taskId }) {
    if (hasBackendSession() && String(type).toLowerCase() === "leave") {
      throw new Error("Leave notifications are routed by the backend leave API.");
    }
    const all = loadAllNotifications();
    const newNotif = {
      id: `NOTIF-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      title,
      desc,
      icon,
      time: "Just now",
      timestamp: Date.now(),
      unread: true,
      targetEmployeeId,
      targetRole,
      taskId,
      type
    };
    const updated = [newNotif, ...all];
    saveAllNotifications(updated);
    if (hasBackendSession()) {
      apiClient
        .post("/v1/notifications", {
          employeeId: targetEmployeeId || "all",
          category: type || "system",
          icon: icon || "bell",
          title,
          message: desc || title,
          meta: taskId ? { taskId } : {},
        })
        .catch(() => {});
    }
    return newNotif;
  }

  export function markAsRead(notificationId) {
    if (String(notificationId).startsWith("ANN_NOTIF_")) {
      const existing = readStorageJson(READ_ANN_NOTIFS_KEY, []);
      const next = Array.from(new Set([...(Array.isArray(existing) ? existing.map(String) : []), String(notificationId)]));
      try {
        localStorage.setItem(READ_ANN_NOTIFS_KEY, JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
      saveAllNotifications(loadAllNotifications());
      return;
    }
    const all = loadAllNotifications();
    const updated = all.map(n => n.id === notificationId ? { ...n, unread: false } : n);
    saveAllNotifications(updated);
    if (hasBackendSession() && String(notificationId).startsWith("NOTIF_")) {
      apiClient.patch(`/v1/notifications/${encodeURIComponent(notificationId)}/read`, { isRead: true }).catch(() => {});
    }
  }

  export function markAllAsReadForUser(user) {
    const userNotifs = loadNotificationsForUser(user);
    const annIds = userNotifs
      .filter((n) => String(n.id).startsWith("ANN_NOTIF_"))
      .map((n) => String(n.id));
    if (annIds.length) {
      const existing = readStorageJson(READ_ANN_NOTIFS_KEY, []);
      const next = Array.from(new Set([...(Array.isArray(existing) ? existing.map(String) : []), ...annIds]));
      try {
        localStorage.setItem(READ_ANN_NOTIFS_KEY, JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
    }
    const all = loadAllNotifications();
    const userEmpId = user?.employeeId || "";
    const updated = all.map(n => {
      if (!n.targetEmployeeId || n.targetEmployeeId === "all" || n.targetEmployeeId === userEmpId) {
        return { ...n, unread: false };
      }
      return n;
    });
    saveAllNotifications(updated);
    if (hasBackendSession()) {
      apiClient.post("/v1/notifications/read-all", {}).catch(() => {});
    }
  }

  export function getUnreadCountForUser(user) {
    const userNotifs = loadNotificationsForUser(user);
    return userNotifs.filter(n => n.unread).length;
  }

  export function subscribeNotifications(callback) {
    const handler = () => {
      callback();
    };
    window.addEventListener(EVENT_NAME, handler);
    window.addEventListener("hrms_announcements_updated", handler);
    window.addEventListener("storage", handler);
    return () => {
      window.removeEventListener(EVENT_NAME, handler);
      window.removeEventListener("hrms_announcements_updated", handler);
      window.removeEventListener("storage", handler);
    };
  }
