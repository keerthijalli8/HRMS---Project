import { apiClient, getStoredToken, hasBackendSession } from "../../../api/index.js";

const AUDIT_LOG_KEY = "hrms-admin-audit-log";

function isSuperAdminToken() {
  try {
    const token = getStoredToken();
    if (!token || token.split(".").length < 2) return false;
    const payload = JSON.parse(atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
    return String(payload?.role || "").trim().toUpperCase() === "SUPER_ADMIN";
  } catch {
    return false;
  }
}

export async function syncAuditLogFromApi() {
  if (!hasBackendSession() || !isSuperAdminToken()) return readAuditLog();
  try {
    const res = await apiClient.get("/v1/tenant/audit-logs");
    const rows = Array.isArray(res?.data) ? res.data : [];
    localStorage.setItem(AUDIT_LOG_KEY, JSON.stringify(rows.slice(0, 500)));
    window.dispatchEvent(new Event("hrms-audit-log-updated"));
    return rows;
  } catch (error) {
    console.warn("Unable to sync audit history from backend:", error);
    return readAuditLog();
  }
}

export function readAuditLog() {
  try {
    const savedLog = localStorage.getItem(AUDIT_LOG_KEY);
    if (!savedLog) return [];

    const parsedLog = JSON.parse(savedLog);
    if (!Array.isArray(parsedLog)) {
      throw new TypeError("Saved audit history must be an array.");
    }

    return parsedLog;
  } catch (error) {
    console.error("Unable to load administrative audit history.", error);
    return [];
  }
}

export function recordAuditEvent(event) {
  const auditLog = readAuditLog();
  const nextEvent = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    timestamp: new Date().toISOString(),
    ...event,
  };

  localStorage.setItem(
    AUDIT_LOG_KEY,
    JSON.stringify([nextEvent, ...auditLog].slice(0, 500))
  );
  window.dispatchEvent(new Event("hrms-audit-log-updated"));
  if (hasBackendSession()) {
    apiClient
      .post("/v1/audit-logs", {
        category: event.category || "Admin",
        action: event.action || "activity",
        module: event.module || event.entityType || "Admin",
        entityType: event.entityType || undefined,
        entityId: event.entityId || undefined,
        summary: event.summary || event.action || "Admin action recorded",
        details: event.details || {}
      })
      .catch(() => {});
  }
  return nextEvent;
}
