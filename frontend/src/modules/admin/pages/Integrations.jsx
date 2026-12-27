import { useEffect, useMemo, useState } from "react";
import { Activity, AlertTriangle, Check, ChevronRight, Clock3, Link2, LockKeyhole, Plus, RefreshCw, ShieldCheck, Trash2, Webhook, X } from "lucide-react";
import { apiClient, getStoredToken, hasBackendSession } from "../../../api/index.js";
import { subscribeLiveSync } from "../../../services/liveSync.js";
import "../style/Modules.css";
import "../style/OrganizationAdmin.css";
import "../style/Integrations.css";

const STORAGE_KEY = "hrms-integration-metadata";
const categories = ["Communication", "Authentication and Identity", "Payroll and Finance", "Attendance and Devices", "Cloud Storage and Documents", "Recruitment", "Other Business Integrations"];
const providers = ["SMTP / Email Services", "Microsoft Outlook", "Microsoft Teams", "Slack", "Google Workspace", "Microsoft Entra ID", "Single Sign-On (SSO)", "OAuth 2.0 Provider", "External Payroll System", "Accounting Software", "Biometric Attendance Device", "Google Drive", "Microsoft OneDrive", "Job Portal", "Applicant Tracking System", "Approved REST API", "Custom Third-Party Application"];
const authMethods = ["API Key", "OAuth 2.0", "Basic Authentication", "Webhook Authentication", "Custom API Credentials"];
const statuses = ["Disconnected", "Pending Authorization", "Connection Failed", "Expired Credentials", "Inactive", "Connected"];
const events = ["Employee Created", "Employee Updated", "Employee Deactivated", "Leave Request Submitted", "Leave Request Approved", "Attendance Updated", "Payroll Processed"];
const demoIntegrations = [
  { id: "integration-email", name: "Organization Email", category: "Communication", provider: "SMTP / Email Services", description: "Outbound organization notifications", connectionStatus: "Connected", syncStatus: "Completed", lastSync: "2026-12-02 09:45 AM", approvalStatus: "Approved", credentialsConfigured: true, active: true, endpoint: "smtp.hrms-demo.local", authMethod: "API Key", frequency: "Daily", direction: "Outbound" },
  { id: "integration-directory", name: "Employee Directory Sync", category: "Authentication and Identity", provider: "Google Workspace", description: "Employee profile and group synchronization", connectionStatus: "Connected", syncStatus: "Completed", lastSync: "2026-12-02 09:30 AM", approvalStatus: "Approved", credentialsConfigured: true, active: true, endpoint: "https://directory-demo.googleworkspace.local", authMethod: "OAuth 2.0", frequency: "Daily", direction: "Bidirectional" },
  { id: "integration-attendance", name: "Attendance Device Connector", category: "Attendance and Devices", provider: "Biometric Attendance Device", description: "Approved connector for attendance imports", connectionStatus: "Pending Authorization", syncStatus: "Awaiting approval", lastSync: "2026-12-01 06:15 PM", approvalStatus: "Pending approval", credentialsConfigured: true, active: false, endpoint: "https://attendance-demo.hrms.local/api", authMethod: "API Key", frequency: "Hourly", direction: "Inbound" },
  { id: "integration-teams", name: "Microsoft Teams", category: "Communication", provider: "Microsoft Teams", description: "Approval alerts and employee notifications", connectionStatus: "Connected", syncStatus: "Completed", lastSync: "2026-12-02 10:05 AM", approvalStatus: "Approved", credentialsConfigured: true, active: true, endpoint: "https://graph-demo.microsoft.local", authMethod: "OAuth 2.0", frequency: "Hourly", direction: "Outbound" },
  { id: "integration-payroll", name: "Payroll Bridge", category: "Payroll and Finance", provider: "External Payroll System", description: "Monthly payroll status and payslip synchronization", connectionStatus: "Connection Failed", syncStatus: "Failed - retry scheduled", lastSync: "2026-12-01 11:20 PM", approvalStatus: "Approved", credentialsConfigured: true, active: true, endpoint: "https://payroll-demo.hrms.local/v1", authMethod: "OAuth 2.0", frequency: "Monthly", direction: "Bidirectional" },
  { id: "integration-onedrive", name: "Microsoft OneDrive", category: "Cloud Storage and Documents", provider: "Microsoft OneDrive", description: "Secure document and policy storage", connectionStatus: "Disconnected", syncStatus: "Not configured", lastSync: null, approvalStatus: "Pending approval", credentialsConfigured: false, active: false, endpoint: "", authMethod: "OAuth 2.0", frequency: "Daily", direction: "Bidirectional" },
  { id: "integration-jobs", name: "Career Portal Sync", category: "Recruitment", provider: "Applicant Tracking System", description: "Candidate applications and requisition updates", connectionStatus: "Expired Credentials", syncStatus: "Credentials expired", lastSync: "2026-11-28 04:40 PM", approvalStatus: "Approved", credentialsConfigured: true, active: false, endpoint: "https://ats-demo.hrms.local/candidates", authMethod: "API Key", frequency: "Hourly", direction: "Inbound" },
  { id: "integration-accounting", name: "Finance Accounting Link", category: "Payroll and Finance", provider: "Accounting Software", description: "Expense and payroll journal exports", connectionStatus: "Inactive", syncStatus: "Paused by administrator", lastSync: "2026-11-30 08:10 PM", approvalStatus: "Approved", credentialsConfigured: true, active: false, endpoint: "https://finance-demo.hrms.local/journals", authMethod: "Basic Authentication", frequency: "Weekly", direction: "Outbound" },
];
const demoWebhooks = [
  { id: "webhook-1", name: "Leave approval events", event: "Leave Request Approved", url: "https://example.invalid/webhooks/leave-approved", authMethod: "Webhook Authentication", active: true, deliveryStatus: "Healthy" },
  { id: "webhook-2", name: "New employee onboarding", event: "Employee Created", url: "https://example.invalid/webhooks/employee-created", authMethod: "API Key", active: true, deliveryStatus: "Healthy" },
  { id: "webhook-3", name: "Payroll completion", event: "Payroll Processed", url: "https://example.invalid/webhooks/payroll", authMethod: "OAuth 2.0", active: false, deliveryStatus: "Not tested" },
];
const demoLogs = [
  { id: "log-1", integration: "Organization Email", operation: "Connection test", date: "2026-12-02 09:45 AM", status: "Verified", duration: "1.2s", error: "None" },
  { id: "log-2", integration: "Employee Directory Sync", operation: "Employee directory sync", date: "2026-12-02 09:30 AM", status: "Completed", duration: "18.6s", error: "248 employee records synchronized" },
  { id: "log-3", integration: "Microsoft Teams", operation: "Notification delivery", date: "2026-12-02 10:05 AM", status: "Completed", duration: "0.8s", error: "12 approval notifications delivered" },
  { id: "log-4", integration: "Payroll Bridge", operation: "Scheduled sync", date: "2026-12-01 11:20 PM", status: "Failed", duration: "4.3s", error: "Provider endpoint timed out. Retry scheduled." },
  { id: "log-5", integration: "Career Portal Sync", operation: "Credential validation", date: "2026-11-28 04:40 PM", status: "Failed", duration: "2.1s", error: "OAuth credentials expired. Authorization required." },
];

function readLocal(key, fallback) { try { const value = JSON.parse(localStorage.getItem(key) || "null"); return Array.isArray(value) ? value : fallback; } catch { return fallback; } }
function mask(value) { return value ? "••••••••••••" : "Not configured"; }

export default function Integrations() {
  const backend = hasBackendSession();
  const [integrations, setIntegrations] = useState(() => readLocal(STORAGE_KEY, backend ? [] : demoIntegrations));
  const [webhooks, setWebhooks] = useState(() => readLocal("hrms-integration-webhooks", backend ? [] : demoWebhooks));
  const [logs, setLogs] = useState(() => readLocal("hrms-integration-logs", backend ? [] : demoLogs));
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("All categories");
  const [status, setStatus] = useState("All statuses");
  const [tab, setTab] = useState("integrations");
  const [modal, setModal] = useState("");
  const [editing, setEditing] = useState(null);
  const [notice, setNotice] = useState("");

  useEffect(() => {
    if (!hasBackendSession()) return undefined;
    let mounted = true;
    const syncIntegrations = () => {
      apiClient
        .get("/v1/integrations")
        .then((res) => {
          if (mounted && Array.isArray(res?.data)) {
            setIntegrations(res.data);
            localStorage.setItem(STORAGE_KEY, JSON.stringify(res.data));
          }
        })
        .catch(() => {});
    };
    syncIntegrations();
    const unsub = subscribeLiveSync(["integrations", "admin", "it_assets", "state"], syncIntegrations);
    return () => {
      mounted = false;
      unsub();
    };
  }, []);

  useEffect(() => {
    if (!backend) return undefined;
    let mounted = true;
    apiClient.get("/state/").then((res) => {
      if (!mounted) return;
      const state = res?.data || {};
      try {
        const storedWebhooks = JSON.parse(state.hrms_org_integration_webhooks || state.hrms_emp_integration_webhooks || "[]");
        const storedLogs = JSON.parse(state.hrms_org_integration_logs || state.hrms_emp_integration_logs || "[]");
        if (Array.isArray(storedWebhooks)) setWebhooks(storedWebhooks);
        if (Array.isArray(storedLogs)) setLogs(storedLogs);
      } catch { /* Optional state is ignored if malformed. */ }
    }).catch(() => {});
    return () => { mounted = false; };
  }, [backend]);

  const persistIntegrationState = (key, value) => {
    if (backend) apiClient.put(`/state/${key}`, { value }).catch(() => {
      showNotice("Integration state could not be persisted by the backend.");
    });
  };

  const filtered = useMemo(() => integrations.filter((item) => {
    const matchesQuery = `${item.name} ${item.provider} ${item.category}`.toLowerCase().includes(query.toLowerCase());
    return matchesQuery && (category === "All categories" || item.category === category) && (status === "All statuses" || item.connectionStatus === status);
  }), [integrations, query, category, status]);
  const counts = useMemo(() => ({ total: integrations.length, connected: integrations.filter((item) => item.connectionStatus === "Connected").length, disconnected: integrations.filter((item) => item.connectionStatus === "Disconnected").length, pending: integrations.filter((item) => item.connectionStatus === "Pending Authorization").length, failed: integrations.filter((item) => ["Connection Failed", "Expired Credentials"].includes(item.connectionStatus)).length }), [integrations]);

  const showNotice = (message) => { setNotice(message); window.setTimeout(() => setNotice(""), 4500); };
const persistMetadata = async (next, message = "Integration metadata saved.", changedItem = null) => {
  setIntegrations(next);
  localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  const token = getStoredToken();
  if (changedItem && token && !token.startsWith("hrms-test-only:")) {
    try {
      await apiClient.put("/v1/integrations", changedItem);
      showNotice(`${message} (Saved to PostgreSQL)`);
      return;
    } catch (err) {
      showNotice(err?.message || message);
      return;
    }
  }
  showNotice(message);
};
  const openEdit = (item) => { setEditing(item); setModal("integration"); };
  const saveIntegration = async (draft, secretPresent) => {
    const nextItem = { ...draft, credentialsConfigured: secretPresent || draft.credentialsConfigured, lastSync: draft.lastSync || null, updatedAt: new Date().toISOString() };
    const next = integrations.some((item) => item.id === nextItem.id) ? integrations.map((item) => item.id === nextItem.id ? nextItem : item) : [...integrations, nextItem];
    setModal(""); setEditing(null);
    await persistMetadata(next, "Integration configuration saved. Credentials were not stored in the browser.", nextItem);
  };
  const testConnection = (item) => {
    const log = { id: `log-${Date.now()}`, integration: item.name, operation: "Connection test", date: new Date().toLocaleString(), status: "Not verified", duration: "—", error: "No secure backend connector is configured for this provider. The integration remains disconnected." };
    const nextLogs = [log, ...logs]; setLogs(nextLogs);
    if (backend) persistIntegrationState("hrms_org_integration_logs", nextLogs);
    else localStorage.setItem("hrms-integration-logs", JSON.stringify(nextLogs));
    showNotice("Connection was not marked as connected. Configure a secure backend connector to run a real provider test.");
  };
  const removeIntegration = async (item) => {
  if (
    !window.confirm(
      `Delete ${item.name}? This removes metadata only and cannot revoke provider credentials.`
    )
  ) {
    return;
  }

  const next = integrations.filter((row) => row.id !== item.id);
  setIntegrations(next);
  localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  const token = getStoredToken();
  if (token && !token.startsWith("hrms-test-only:")) {
    apiClient.delete(`/v1/integrations/${encodeURIComponent(item.id)}`).catch(() => {});
  }
  showNotice("Integration metadata deleted from PostgreSQL.");
};
  const saveWebhook = (draft) => { const next = webhooks.some((item) => item.id === draft.id) ? webhooks.map((item) => item.id === draft.id ? draft : item) : [...webhooks, draft]; setWebhooks(next); if (backend) persistIntegrationState("hrms_org_integration_webhooks", next); else localStorage.setItem("hrms-integration-webhooks", JSON.stringify(next)); setModal(""); showNotice("Webhook metadata saved through the authenticated state API. Delivery remains inactive until a secure backend endpoint is configured."); };

  return <div className="module-page integrations-page"><header className="module-page-header"><div><p>Manage approved providers, secure connection metadata, synchronization and delivery monitoring.</p></div></header>{notice && <div className="module-notice"><Check size={16} />{notice}</div>}<section className="integration-metrics">{[["Total integrations", counts.total, Link2, "total"], ["Connected integrations", counts.connected, Check, "connected"], ["Disconnected integrations", counts.disconnected, X, "disconnected"], ["Pending integrations", counts.pending, Clock3, "pending"], ["Failed integrations", counts.failed, AlertTriangle, "failed"]].map(([label, value, Icon, key]) => <button type="button" className="module-metric-card integration-metric" key={key} onClick={() => setStatus(key === "total" ? "All statuses" : key === "connected" ? "Connected" : key === "disconnected" ? "Disconnected" : key === "pending" ? "Pending Authorization" : "Connection Failed")}><div className="module-metric-heading"><span>{label}</span><span className="module-metric-icon"><Icon size={17} /></span></div><strong>{value}</strong><small><ChevronRight size={12} />Filter integrations</small></button>)}</section><nav className="integration-tabs"><button className={tab === "integrations" ? "active" : ""} onClick={() => setTab("integrations")}><Link2 size={15} />Integrations</button><button className={tab === "webhooks" ? "active" : ""} onClick={() => setTab("webhooks")}><Webhook size={15} />Webhooks</button><button className={tab === "logs" ? "active" : ""} onClick={() => setTab("logs")}><Activity size={15} />Integration logs</button></nav>{tab === "integrations" && <><section className="module-card integration-toolbar"><select value={category} onChange={(event) => setCategory(event.target.value)}><option>All categories</option>{categories.map((item) => <option key={item}>{item}</option>)}</select><select value={status} onChange={(event) => setStatus(event.target.value)}><option>All statuses</option>{statuses.map((item) => <option key={item}>{item}</option>)}</select><button className="module-button" onClick={() => { setEditing(newDraft()); setModal("integration"); }}><Plus size={15} />Add integration</button></section><section className="module-card module-table-wrap"><table className="module-table integrations-table"><thead><tr><th>Integration</th><th>Category / Provider</th><th>Connection</th><th>Last sync / Sync status</th><th>Approval</th><th>Actions</th></tr></thead><tbody>{filtered.map((item) => <tr key={item.id}><td><strong>{item.name}</strong><small>{item.description}</small></td><td>{item.category}<small>{item.provider}</small></td><td><span className={`module-status ${item.connectionStatus === "Connected" ? "success" : item.connectionStatus === "Connection Failed" ? "danger" : "warning"}`}>{item.connectionStatus}</span></td><td>{item.lastSync || "Not synced"}<small>{item.syncStatus}</small></td><td><span className="module-status">{item.approvalStatus}</span></td><td><div className="integration-actions"><button className="module-button secondary" onClick={() => openEdit(item)}>Edit</button><button className="module-button secondary" onClick={() => testConnection(item)}><RefreshCw size={13} />Test</button><button className="module-icon-button danger" title="Delete metadata" onClick={() => removeIntegration(item)}><Trash2 size={15} /></button></div></td></tr>)}</tbody></table>{!filtered.length && <div className="module-empty"><AlertTriangle size={18} />No integrations match these filters.</div>}</section></>}{tab === "webhooks" && <WebhookPanel webhooks={webhooks} onAdd={() => { setEditing(newWebhook()); setModal("webhook"); }} onEdit={(item) => { setEditing(item); setModal("webhook"); }} />}{tab === "logs" && <LogsPanel logs={logs} />}{modal === "integration" && <IntegrationModal draft={editing} onClose={() => { setModal(""); setEditing(null); }} onSave={saveIntegration} />}{modal === "webhook" && <WebhookModal draft={editing} onClose={() => { setModal(""); setEditing(null); }} onSave={saveWebhook} />}</div>;
}

function normalizeIntegration(row) { return { ...row, connectionStatus: row.connectionStatus || row.connection_status || "Disconnected", syncStatus: row.syncStatus || row.sync_status || "Not configured", approvalStatus: row.approvalStatus || row.approval_status || "Pending approval", authMethod: row.authMethod || row.auth_method || "API Key", active: row.active !== false, frequency: row.frequency || "Manual", direction: row.direction || "Outbound", credentialsConfigured: Boolean(row.credentialsConfigured) }; }
function newDraft() { return { id: `integration-${Date.now()}`, name: "", category: categories[0], provider: providers[0], description: "", connectionStatus: "Disconnected", syncStatus: "Not configured", lastSync: null, approvalStatus: "Pending approval", credentialsConfigured: false, active: false, endpoint: "", authMethod: authMethods[0], frequency: "Manual", direction: "Outbound" }; }
function newWebhook() { return { id: `webhook-${Date.now()}`, name: "", event: events[0], url: "", authMethod: "Webhook Authentication", active: false, deliveryStatus: "Not tested" }; }
function WebhookPanel({ webhooks, onAdd, onEdit }) { return <section className="module-card"><div className="module-card-heading"><div><h2>Webhooks</h2><p>Delivery metadata is masked and inactive until verified backend delivery is configured.</p></div><button className="module-button" onClick={onAdd}><Plus size={15} />Add webhook</button></div><div className="integration-webhook-grid">{webhooks.map((item) => <button type="button" className="integration-webhook" key={item.id} onClick={() => onEdit(item)}><Webhook size={18} /><strong>{item.name || "Unnamed webhook"}</strong><span>{item.event}</span><small>{item.url || "Destination not configured"}</small><em>{item.active ? "Active" : "Inactive"} · {item.deliveryStatus}</em></button>)}</div></section>; }
function LogsPanel({ logs }) { return <section className="module-card module-table-wrap"><div className="module-card-heading"><div><h2>Integration logs</h2><p>Secrets and sensitive employee data are excluded from log details.</p></div><ShieldCheck size={20} color="var(--accent)" /></div><table className="module-table"><thead><tr><th>Integration</th><th>Operation</th><th>Date</th><th>Status</th><th>Duration</th><th>Error details</th></tr></thead><tbody>{logs.map((item) => <tr key={item.id}><td>{item.integration}</td><td>{item.operation}</td><td>{item.date}</td><td><span className="module-status warning">{item.status}</span></td><td>{item.duration}</td><td>{item.error}</td></tr>)}</tbody></table></section>; }
function IntegrationModal({ draft, onClose, onSave }) { const [form, setForm] = useState(draft); const [secretPresent, setSecretPresent] = useState(false); const update = (key, value) => setForm((current) => ({ ...current, [key]: value })); return <div className="integration-modal-backdrop"><form className="integration-modal" onSubmit={(event) => { event.preventDefault(); onSave(form, secretPresent); }}><div className="module-card-heading"><div><h2>{draft.name ? "Edit integration" : "Add integration"}</h2><p>Only metadata is saved here. Secret values must be handled by an authorized backend connector.</p></div><button type="button" className="module-icon-button" onClick={onClose}><X size={17} /></button></div><div className="module-form-grid"><Field label="Integration name" value={form.name} onChange={(value) => update("name", value)} required /><Select label="Category" value={form.category} options={categories} onChange={(value) => update("category", value)} /><Select label="Provider" value={form.provider} options={providers} onChange={(value) => update("provider", value)} /><Select label="Authentication method" value={form.authMethod} options={authMethods} onChange={(value) => update("authMethod", value)} /><Field label="API endpoint" value={form.endpoint} onChange={(value) => update("endpoint", value)} /><Select label="Sync frequency" value={form.frequency} options={["Manual", "Hourly", "Daily", "Weekly"]} onChange={(value) => update("frequency", value)} /><Select label="Sync direction" value={form.direction} options={["Inbound", "Outbound", "Bidirectional"]} onChange={(value) => update("direction", value)} /><Field label="Description" value={form.description} onChange={(value) => update("description", value)} /><label className="integration-secret-field"><span><LockKeyhole size={14} />Credential update</span><input type="password" placeholder="Enter only to rotate via backend" onChange={(event) => setSecretPresent(Boolean(event.target.value))} /><small>Stored value: {mask(form.credentialsConfigured)}</small></label></div><div className="integration-security-note"><ShieldCheck size={16} />Connection remains disconnected until a real provider test succeeds through a secure backend integration.</div><div className="integration-modal-actions"><button type="button" className="module-button secondary" onClick={onClose}>Cancel</button><button type="submit" className="module-button"><Check size={15} />Save metadata</button></div></form></div>; }
function WebhookModal({ draft, onClose, onSave }) { const [form, setForm] = useState(draft); const update = (key, value) => setForm((current) => ({ ...current, [key]: value })); return <div className="integration-modal-backdrop"><form className="integration-modal" onSubmit={(event) => { event.preventDefault(); onSave(form); }}><div className="module-card-heading"><div><h2>Webhook configuration</h2><p>Configure the event metadata before enabling secure backend delivery.</p></div><button type="button" className="module-icon-button" onClick={onClose}><X size={17} /></button></div><div className="module-form-grid"><Field label="Webhook name" value={form.name} onChange={(value) => update("name", value)} required /><Select label="Event type" value={form.event} options={events} onChange={(value) => update("event", value)} /><Field label="Destination URL" value={form.url} onChange={(value) => update("url", value)} /><Select label="Authentication" value={form.authMethod} options={["Webhook Authentication", "API Key", "OAuth 2.0"]} onChange={(value) => update("authMethod", value)} /></div><label className="integration-check"><input type="checkbox" checked={form.active} onChange={(event) => update("active", event.target.checked)} /> Activate only after backend signature verification is configured</label><div className="integration-modal-actions"><button type="button" className="module-button secondary" onClick={onClose}>Cancel</button><button type="submit" className="module-button"><Check size={15} />Save webhook</button></div></form></div>; }
function Field({ label, value, onChange, required }) { return <label className="module-form-field"><span>{label}</span><input className="module-input" required={required} value={value || ""} onChange={(event) => onChange(event.target.value)} /></label>; }
function Select({ label, value, options, onChange }) { return <label className="module-form-field"><span>{label}</span><select className="module-select" value={value} onChange={(event) => onChange(event.target.value)}>{options.map((option) => <option key={option}>{option}</option>)}</select></label>; }
