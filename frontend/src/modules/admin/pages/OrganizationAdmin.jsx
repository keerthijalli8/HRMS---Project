/* eslint-disable no-unused-vars */
import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Building2, Check, ChevronRight, CircleAlert, Clock3, CreditCard, Download, Edit3, KeyRound, Link2, Mail, Plus, Save, ShieldCheck, Trash2, Upload, Users, Workflow } from "lucide-react";
import { apiClient, getStoredToken } from "../../../api/index.js";
import { subscribeLiveSync } from "../../../services/liveSync.js";
import "../style/Modules.css";
import "../style/OrganizationAdmin.css";
import { downloadCsv } from "../utils/downloadCsv";
import { readTenantRecords, TENANT_STORAGE_KEY } from "../utils/licenseKeys.js";
import { OrganizationLicenseCard } from "../components/OrganizationLicenseCard.jsx";
import { LocationsManager } from "../components/LocationsManager.jsx";

const STORAGE_KEY = "hrms-organization-admin";
const configs = {
  profile: ["Organization management", "Organization Profile", "Manage company identity, locations, calendar and brand settings.", Building2],
  users: ["Organization management", "User Management", "Manage memberships and control account access.", Users],
  permissions: ["Organization management", "Permissions", "Configure module access, actions and data-scope restrictions.", ShieldCheck],
  integrations: ["Administration", "Integrations", "Connect third-party services and monitor synchronization health.", Link2],
  hrConfig: ["HR operations", "HR Configuration", "Configure shifts, holidays, attendance and leave rules.", Clock3],
};
const defaults = {
  profile: { companyName: "Technomold IT Solutions Pvt Ltd", legalName: "Technomold IT Solutions Pvt Ltd", description: "", logoUrl: "", address: "", email: "admin@technomold.com", phone: "+91 80 4000 0000", timezone: "Asia/Kolkata", locations: ["Bengaluru Office", "Remote / India"], branding: "Default teal theme" },
  users: [{ id: 1, name: "Aarav Mehta", email: "aarav@technomold.com", role: "Organization Admin", status: "Active", lastLogin: "Today, 09:42" }, { id: 2, name: "Nisha Rao", email: "nisha@technomold.com", role: "HR Manager", status: "Active", lastLogin: "Yesterday, 18:10" }, { id: 3, name: "Vikram Singh", email: "vikram@technomold.com", role: "Payroll Manager", status: "Inactive", lastLogin: "12 Nov 2026" }],
  permissions: [{ id: 1, role: "Organization Admin", module: "All modules", actions: "View · Create · Edit · Delete · Approve", scope: "Organization-wide" }, { id: 2, role: "HR Manager", module: "Employees, Leave, Attendance", actions: "View · Create · Edit · Approve", scope: "All departments" }, { id: 3, role: "Payroll Manager", module: "Payroll", actions: "View · Edit · Approve", scope: "Finance department" }],
  integrations: [{ id: 1, name: "Supabase", category: "Database", status: "Connected", lastSync: "Just now", detail: "Organization data and audit records" }, { id: 2, name: "Google Workspace", category: "Identity", status: "Not connected", lastSync: "—", detail: "SSO and directory synchronization" }, { id: 3, name: "Slack", category: "Notifications", status: "Not connected", lastSync: "—", detail: "Leave and approval notifications" }],
  hrConfig: { shifts: ["Standard shift: 09:00 – 18:00 (15 minutes grace)"], holidays: ["Republic Day · 26 Jan", "Independence Day · 15 Aug", "Christmas · 25 Dec"], attendanceMode: "Biometric + web", leaveApproval: "Reporting manager first" },
};
function getStore() { try { return { ...defaults, ...JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}") }; } catch { return defaults; } }
export function getOrganizationAdminTenant(tenants = readTenantRecords(), profile = getStore().profile) {
  const activeTenantId = localStorage.getItem("hrms-active-tenant-id");
  if (activeTenantId) {
    return tenants.find((tenant) => tenant.id === activeTenantId) || null;
  }

  const companyName = String(profile.companyName || "").trim().toLowerCase();
  return tenants.find(
    (tenant) => String(tenant.name || "").trim().toLowerCase() === companyName
  ) || null;
}
export default function OrganizationAdmin({ section = "profile" }) {
  const [, , description] = configs[section] || configs.profile;
  const [store, setStore] = useState(getStore);
  const [query, setQuery] = useState("");
  const [notice, setNotice] = useState("");
  const [showForm, setShowForm] = useState(false);

  useEffect(() => {
    let active = true;
    const syncOrgAdmin = () => {
      const token = getStoredToken();
      if (!token || token.startsWith("hrms-test-only:")) {
        if (active) setStore(getStore());
        return Promise.resolve();
      }
      return Promise.all([
        apiClient.get("/v1/organization").catch(() => null),
        apiClient.get("/v1/employees?includeInactive=true").catch(() => null),
        apiClient.get("/v1/permissions").catch(() => null),
      ]).then(([orgRes, empRes, permRes]) => {
        if (!active) return;
        setStore((prev) => {
          const next = { ...prev };
          if (orgRes?.data) {
            const d = orgRes.data;
            const cfg = d.config || {};
            next.profile = {
              ...prev.profile,
              companyName: d.name || prev.profile.companyName,
              legalName: cfg.legalName || d.name || prev.profile.legalName,
              description: cfg.description ?? prev.profile.description ?? "",
              logoUrl: cfg.logoUrl ?? prev.profile.logoUrl ?? "",
              address: cfg.address ?? prev.profile.address ?? "",
              email: cfg.email || prev.profile.email,
              phone: cfg.phone || prev.profile.phone,
              timezone: cfg.timezone || prev.profile.timezone,
              locations: Array.isArray(d.locations) ? d.locations : Array.isArray(cfg.locations) ? cfg.locations : prev.profile.locations,
              branding: d.tagline || prev.profile.branding,
            };
            if (cfg.hrConfig) {
              next.hrConfig = { ...prev.hrConfig, ...cfg.hrConfig };
            }
          }
          if (Array.isArray(empRes?.data) && empRes.data.length) {
            next.users = empRes.data.map((e) => ({
              id: e.id,
              name: e.name,
              email: e.work_email,
              department: e.department || "Administration",
              designation: e.designation || "Employee",
              role: e.role || e.designation,
              isActive: e.is_active !== 0,
              status: e.is_active ? "Active" : "Inactive",
              lastLogin: (e.created_at || "").slice(0, 10) || "Active",
            }));
          }
          if (permRes?.data && typeof permRes.data === "object") {
            const entries = Object.entries(permRes.data);
            if (entries.length) {
              next.permissions = entries.map(([roleKey, perms], idx) => ({
                id: roleKey || idx + 1,
                role: roleKey,
                module: perms.module || "All modules",
                actions: Array.isArray(perms.actions) ? perms.actions.join(" · ") : (perms.actions || "View"),
                scope: perms.scope || "Organization-wide",
              }));
            }
          }
          localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
          return next;
        });
      });
    };

    syncOrgAdmin();
    const unsub = subscribeLiveSync(["organization", "employees", "settings", "admin", "state"], syncOrgAdmin);
    return () => {
      active = false;
      unsub();
    };
  }, []);

  const persist = async (next) => {
    setStore(next);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    const token = getStoredToken();
    if (token && !token.startsWith("hrms-test-only:")) {
      try {
        await apiClient.put("/v1/organization", {
          name: next.profile.companyName,
          tagline: next.profile.branding,
          config: {
            legalName: next.profile.legalName,
            description: next.profile.description || "",
            logoUrl: next.profile.logoUrl || "",
            address: next.profile.address || "",
            email: next.profile.email,
            phone: next.profile.phone,
            timezone: next.profile.timezone,
            hrConfig: next.hrConfig,
          },
        });
        setNotice("Saved to PostgreSQL database.");
      } catch (err) {
        setNotice(err?.message || "Saved locally; backend update failed.");
      }
    } else {
      setNotice("Saved locally.");
    }
    window.setTimeout(() => setNotice(""), 3500);
  };
  const rows = useMemo(() => Array.isArray(store[section]) ? store[section].filter((row) => Object.values(row).join(" ").toLowerCase().includes(query.toLowerCase())) : [], [store, section, query]);
  return <div className="module-page"><header className="module-page-header"><div><p>{description}</p></div></header>{notice && <div className="module-notice"><Check size={16} />{notice}</div>}{section === "profile" && <Profile store={store} persist={persist} />}{section === "hrConfig" && <HrConfig store={store} persist={persist} />}{section === "integrations" && <Integrations rows={rows} store={store} persist={persist} />}{["users", "permissions"].includes(section) && <Collection section={section} rows={rows} query={query} setQuery={setQuery} store={store} persist={persist} showForm={showForm} setShowForm={setShowForm} />}</div>;
}
function normalizeLocationsList(value) {
  if (Array.isArray(value)) {
    return value.map((item) => String(item || "").trim()).filter(Boolean);
  }
  return String(value || "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

function formatLocationsInput(value) {
  if (Array.isArray(value)) return value.join(", ");
  return String(value ?? "");
}

function Profile({ store, persist }) {
  const navigate = useNavigate();
  const [form, setForm] = useState(() => ({
    ...store.profile,
    locations: formatLocationsInput(store.profile.locations),
  }));
  const [selected, setSelected] = useState("");
  const [tenants, setTenants] = useState(readTenantRecords);

  useEffect(() => {
    setForm({
      ...store.profile,
      locations: formatLocationsInput(store.profile.locations),
    });
  }, [store.profile]);

  useEffect(() => {
    const refreshTenants = (event) => {
      if (event.type === "storage" && event.key !== TENANT_STORAGE_KEY) return;
      setTenants(readTenantRecords());
    };

    window.addEventListener("hrms:tenant-updated", refreshTenants);
    window.addEventListener("storage", refreshTenants);
    return () => {
      window.removeEventListener("hrms:tenant-updated", refreshTenants);
      window.removeEventListener("storage", refreshTenants);
    };
  }, []);

  const assignedTenant = useMemo(
    () => getOrganizationAdminTenant(tenants, store.profile),
    [store.profile, tenants]
  );
  const assignedPlan =
    typeof assignedTenant?.plan === "string" ? assignedTenant.plan.trim() : "";
  const update = (event) =>
    setForm({ ...form, [event.target.name]: event.target.value });
  const metrics = [
    {
      label: "Subscription Plans",
      value: assignedPlan || "Unassigned",
      icon: CreditCard,
      key: "subscription",
      detail: assignedPlan ? "View assigned plan" : "No plan assigned",
    },
    {
      label: "Locations",
      value: store.profile.locations.length,
      icon: Building2,
      key: "locations",
      detail: "View locations",
    },
    {
      label: "Business calendar",
      value: "2026",
      icon: Clock3,
      tone: "violet",
      key: "calendar",
      detail: "View calendar",
    },
    {
      label: "Brand status",
      value: "Ready",
      icon: Check,
      tone: "amber",
      key: "branding",
      detail: "Review branding",
    },
    {
      label: "Data scope",
      value: "Isolated",
      icon: ShieldCheck,
      tone: "rose",
      key: "scope",
      detail: "Review data scope",
    },
  ];

  return (
    <>
      <div className="module-metrics organization-profile-metrics">
        {metrics.map(({ key, ...metric }) => (
          <Metric
            key={key}
            {...metric}
            onClick={() => key === "subscription"
              ? navigate("/admin/organization/subscription-plans")
              : setSelected(key)}
            active={selected === key}
          />
        ))}
      </div>
      {selected && (
        <div className="module-card module-kpi-detail">
          <Heading
            title={`${metrics.find((metric) => metric.key === selected)?.label} details`}
            description="Selected KPI detail for this organization."
            action={
              <button
                className="module-button secondary"
                onClick={() => setSelected("")}
              >
                Close
              </button>
            }
          />
          {selected === "subscription" &&
            (assignedPlan ? (
              <ul className="module-detail-list">
                <li>
                  <CreditCard size={15} />
                  {assignedPlan}
                  <span>Assigned plan</span>
                </li>
              </ul>
            ) : (
              <div className="module-empty">
                <CircleAlert size={18} />
                No subscription plan is assigned to this organization.
              </div>
            ))}
          {selected === "locations" && (
            <ul className="module-detail-list">
              {(store.profile.locations || []).map((location, idx) => {
                const label = typeof location === "string" ? location : location?.name || `Location ${idx + 1}`;
                const key = typeof location === "string" ? location : location?.id || idx;
                return (
                  <li key={key}>
                    <Building2 size={15} />
                    {label}
                    <span>{typeof location === "object" && location?.status ? location.status : "Active location"}</span>
                  </li>
                );
              })}
            </ul>
          )}
          {selected === "calendar" && (
            <ul className="module-detail-list">
              <li>
                <Clock3 size={15} />
                2026 business calendar
                <span>Configured</span>
              </li>
              <li>
                <Check size={15} />
                3 company holidays
                <span>Included</span>
              </li>
            </ul>
          )}
          {selected === "branding" && (
            <ul className="module-detail-list">
              <li>
                <Check size={15} />
                {store.profile.branding}
                <span>Active theme</span>
              </li>
            </ul>
          )}
          {selected === "scope" && (
            <ul className="module-detail-list">
              <li>
                <ShieldCheck size={15} />
                Organization-wide isolation
                <span>RLS required for production</span>
              </li>
            </ul>
          )}
        </div>
      )}
      <div className="module-card">
        <Heading
          title="Company information"
          description="These details are shown across organization communications."
          action={
            <button
              className="module-button"
              onClick={() =>
                persist({
                  ...store,
                  profile: {
                    ...form,
                    locations: normalizeLocationsList(form.locations),
                  },
                })
              }
            >
              <Save size={15} />
              Save profile
            </button>
          }
        />
        <div className="module-form-grid">
          {[
            ["companyName", "Company name"],
            ["legalName", "Legal name"],
            ["email", "Company email"],
            ["phone", "Company phone"],
            ["timezone", "Timezone"],
            ["branding", "Branding"],
          ].map(([name, label]) => (
            <Field
              key={name}
              name={name}
              label={label}
              value={form[name]}
              onChange={update}
            />
          ))}
          <Field
            name="address"
            label="Organization address"
            value={form.address || ""}
            onChange={update}
            full
          />
          <div className="module-form-field full-width">
            <label>Organization description</label>
            <textarea
              className="module-textarea"
              name="description"
              value={form.description || ""}
              onChange={update}
            />
          </div>
          <div className="module-form-field full-width">
            <label>Company logo</label>
            <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
              {form.logoUrl && (
                <img src={form.logoUrl} alt="Company logo" style={{ height: 40, borderRadius: 6, border: "1px solid var(--line)" }} />
              )}
              <label className="module-button secondary" style={{ cursor: "pointer" }}>
                <Upload size={14} />
                Upload Logo
                <input
                  type="file"
                  accept="image/*"
                  hidden
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    const reader = new FileReader();
                    reader.onload = () => setForm((prev) => ({ ...prev, logoUrl: String(reader.result || "") }));
                    reader.readAsDataURL(file);
                  }}
                />
              </label>
            </div>
          </div>
        </div>
      </div>
      <LocationsManager />
      <OrganizationLicenseCard />
    </>
  );
}
function HrConfig({ store, persist }) { const [form, setForm] = useState(store.hrConfig); return <div className="module-card"><Heading title="Rules and defaults" description="Centralize attendance, shift, holiday and leave behavior." action={<button className="module-button" onClick={() => persist({ ...store, hrConfig: form })}><Save size={15} />Save configuration</button>} /><div className="module-form-grid"><SelectField label="Attendance mode" value={form.attendanceMode} options={["Biometric + web", "Web only", "Biometric only"]} onChange={(e) => setForm({ ...form, attendanceMode: e.target.value })} /><SelectField label="Leave approval" value={form.leaveApproval} options={["Reporting manager first", "HR manager only", "Two-level approval"]} onChange={(e) => setForm({ ...form, leaveApproval: e.target.value })} /><TextField label="Active shift rules" value={form.shifts.join("\n")} onChange={(e) => setForm({ ...form, shifts: e.target.value.split("\n") })} /><TextField label="Holiday calendar" value={form.holidays.join("\n")} onChange={(e) => setForm({ ...form, holidays: e.target.value.split("\n") })} /></div></div>; }
function Integrations({ rows, store, persist }) { const navigate = useNavigate(); const toggle = (row) => persist({ ...store, integrations: store.integrations.map((item) => item.id === row.id ? { ...item, status: item.status === "Connected" ? "Not connected" : "Connected", lastSync: item.status === "Connected" ? "—" : "Just now" } : item) }); return <div className="module-card"><Heading title="Connected services" description="Credentials are configured in the Integrations workspace." action={<button type="button" className="module-button secondary" onClick={() => navigate("/admin/integrations")}><KeyRound size={15} />Manage credentials</button>} /><div className="module-list">{rows.map((row) => <div className="module-list-row" key={row.id}><div className="module-row-icon"><Link2 size={17} /></div><div className="module-row-main"><strong>{row.name}</strong><span>{row.category} · {row.detail}</span></div><span className={`module-status ${row.status === "Connected" ? "success" : "muted"}`}>{row.status}</span><small>Last sync: {row.lastSync}</small><button className="module-button secondary" onClick={() => toggle(row)}>{row.status === "Connected" ? "Disconnect" : "Connect"}</button></div>)}</div></div>; }
function Collection({ section, rows, query, setQuery, store, persist, showForm, setShowForm }) {
  const [roleFilter, setRoleFilter] = useState("All");
  const [statusFilter, setStatusFilter] = useState("All");
  const [editingUser, setEditingUser] = useState(null);
  const [savingUser, setSavingUser] = useState(false);

  const labels = {
    users: ["Organization members", "Add / Invite User", Mail, ["name", "email", "role", "status", "lastLogin"]],
    permissions: ["Role permission policies", "Add policy", ShieldCheck, ["role", "module", "actions", "scope"]],
    workflows: ["Approval workflows", "Create workflow", Workflow, ["name", "type", "approvers", "escalation", "status"]],
  };
  const [title, addLabel, , columns] = labels[section];
  const [draft, setDraft] = useState({ name: "", email: "", role: "EMPLOYEE", department: "Administration", designation: "Employee" });

  const filteredRows = useMemo(() => {
    if (section !== "users") return rows;
    return rows.filter((r) => {
      const matchRole = roleFilter === "All" || String(r.role || "").toUpperCase() === roleFilter;
      const matchStatus = statusFilter === "All" || String(r.status || "").toLowerCase() === statusFilter.toLowerCase();
      return matchRole && matchStatus;
    });
  }, [rows, section, roleFilter, statusFilter]);

  const add = async () => {
    if (section === "users") {
      if (!draft.name?.trim() || !draft.email?.trim()) return;
      setSavingUser(true);
      try {
        const res = await apiClient.post("/v1/employees", {
          name: draft.name.trim(),
          workEmail: draft.email.trim(),
          department: draft.department || "Administration",
          designation: draft.designation || "Employee",
          role: draft.role || "EMPLOYEE",
          workMode: "office",
        });
        const created = res?.data;
        const newRow = {
          id: created?.id || Date.now(),
          name: created?.name || draft.name.trim(),
          email: created?.work_email || draft.email.trim(),
          role: created?.role || draft.role || "EMPLOYEE",
          department: created?.department || draft.department || "Administration",
          designation: created?.designation || draft.designation || "Employee",
          isActive: true,
          status: "Active",
          lastLogin: (created?.created_at || "").slice(0, 10) || "Just now",
        };
        persist({ ...store, users: [newRow, ...(store.users || [])] });
        setDraft({ name: "", email: "", role: "EMPLOYEE", department: "Administration", designation: "Employee" });
        setShowForm(false);
      } catch (err) {
        window.alert(err?.message || "Failed to create employee account.");
      } finally {
        setSavingUser(false);
      }
      return;
    }
    if (!Object.values(draft).some(Boolean)) return;
    const extra = section === "workflows" ? { status: "Draft" } : {};
    persist({ ...store, [section]: [...store[section], { ...draft, ...extra, id: Date.now() }] });
    setDraft({});
    setShowForm(false);
  };

  const saveEditUser = async () => {
    if (!editingUser?.id) return;
    setSavingUser(true);
    try {
      await apiClient.patch(`/v1/employees/${encodeURIComponent(editingUser.id)}`, {
        name: editingUser.name,
        role: editingUser.role,
        department: editingUser.department,
        designation: editingUser.designation,
        isActive: editingUser.status === "Active" ? 1 : 0,
      });
      persist({
        ...store,
        users: (store.users || []).map((u) => (u.id === editingUser.id ? { ...u, ...editingUser } : u)),
      });
      setEditingUser(null);
    } catch (err) {
      window.alert(err?.message || "Failed to update employee details.");
    } finally {
      setSavingUser(false);
    }
  };

  const toggleUserStatus = async (row) => {
    const nextActive = row.status !== "Active";
    try {
      await apiClient.patch(`/v1/employees/${encodeURIComponent(row.id)}`, {
        isActive: nextActive ? 1 : 0,
      });
      persist({
        ...store,
        users: (store.users || []).map((u) =>
          u.id === row.id ? { ...u, isActive: nextActive, status: nextActive ? "Active" : "Inactive" } : u
        ),
      });
    } catch (err) {
      window.alert(err?.message || "Failed to update user status.");
    }
  };

  const remove = async (id) => {
    if (section === "users") {
      if (!window.confirm("Delete this user account?")) return;
      await apiClient.delete(`/v1/employees/${encodeURIComponent(id)}`).catch(() => {});
    }
    persist({ ...store, [section]: store[section].filter((row) => row.id !== id) });
  };

  const exportRows = () =>
    downloadCsv(
      `${section}-records.csv`,
      columns.map((column) => column.replace(/([A-Z])/g, " $1")),
      filteredRows.map((row) => columns.map((column) => row[column]))
    );

  return (
    <>
      <div className="module-card">
        <Heading
          title={title}
          description={`${filteredRows.length} records configured for this organization.`}
          action={
            <div className="module-header-actions">
              <button className="module-button secondary" onClick={exportRows}>
                <Download size={15} />
                Export CSV
              </button>
              {section !== "users" && (
                <button className="module-button" onClick={() => setShowForm(!showForm)}>
                  <Plus size={15} />
                  {addLabel}
                </button>
              )}
            </div>
          }
        />
        {section === "users" && (
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginTop: 12 }}>
            <input
              className="module-input"
              style={{ maxWidth: 260 }}
              placeholder="Search users by name, email, role..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <select className="module-select" style={{ maxWidth: 180 }} value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)}>
              <option value="All">All Roles</option>
              {["ADMIN", "HR", "IT_ADMIN", "MANAGER", "TEAM_LEAD", "EMPLOYEE"].map((r) => (
                <option key={r} value={r}>{r}</option>
              ))}
            </select>
            <select className="module-select" style={{ maxWidth: 160 }} value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
              <option value="All">All Statuses</option>
              <option value="Active">Active</option>
              <option value="Inactive">Inactive</option>
            </select>
          </div>
        )}
        {showForm && section !== "users" && (
          <div className="module-inline-form">
            <div className="module-form-grid">
              {section === "users" ? (
                <>
                  <Field name="name" label="Full Name *" value={draft.name || ""} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
                  <Field name="email" label="Work Email *" value={draft.email || ""} onChange={(e) => setDraft({ ...draft, email: e.target.value })} />
                  <SelectField
                    label="Role"
                    value={draft.role || "EMPLOYEE"}
                    options={["ADMIN", "HR", "IT_ADMIN", "MANAGER", "TEAM_LEAD", "EMPLOYEE"]}
                    onChange={(e) => setDraft({ ...draft, role: e.target.value })}
                  />
                  <Field name="department" label="Department" value={draft.department || ""} onChange={(e) => setDraft({ ...draft, department: e.target.value })} />
                  <Field name="designation" label="Designation" value={draft.designation || ""} onChange={(e) => setDraft({ ...draft, designation: e.target.value })} />
                </>
              ) : (
                columns
                  .filter((x) => x !== "status" && x !== "lastLogin")
                  .map((name) => (
                    <Field
                      key={name}
                      name={name}
                      label={name.replace(/([A-Z])/g, " $1")}
                      value={draft[name] || ""}
                      onChange={(e) => setDraft({ ...draft, [name]: e.target.value })}
                    />
                  ))
              )}
              <button className="module-button" disabled={savingUser} onClick={add}>
                <Save size={15} />
                {savingUser ? "Saving..." : "Save User"}
              </button>
            </div>
          </div>
        )}
        {editingUser && section === "users" && (
          <div className="module-inline-form" style={{ marginTop: 12 }}>
            <div className="module-form-grid">
              <Field name="name" label="Full Name" value={editingUser.name} onChange={(e) => setEditingUser({ ...editingUser, name: e.target.value })} />
              <SelectField
                label="Role"
                value={editingUser.role || "EMPLOYEE"}
                options={["ADMIN", "HR", "IT_ADMIN", "MANAGER", "TEAM_LEAD", "EMPLOYEE"]}
                onChange={(e) => setEditingUser({ ...editingUser, role: e.target.value })}
              />
              <SelectField
                label="Status"
                value={editingUser.status || "Active"}
                options={["Active", "Inactive"]}
                onChange={(e) => setEditingUser({ ...editingUser, status: e.target.value })}
              />
              <Field name="department" label="Department" value={editingUser.department || ""} onChange={(e) => setEditingUser({ ...editingUser, department: e.target.value })} />
              <button className="module-button" disabled={savingUser} onClick={saveEditUser}>
                <Save size={15} />
                Update User
              </button>
              <button className="module-button secondary" onClick={() => setEditingUser(null)}>
                Cancel
              </button>
            </div>
          </div>
        )}
      </div>
      <div className="module-card module-table-wrap">
        <table className="module-table">
          <thead>
            <tr>
              {columns.map((column) => (
                <th key={column}>{column.replace(/([A-Z])/g, " $1")}</th>
              ))}
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {filteredRows.map((row) => (
              <tr key={row.id}>
                {columns.map((column) => (
                  <td key={column}>
                    {column === "status" ? (
                      <span className={`module-status ${row[column] === "Active" ? "success" : row[column] === "Draft" || row[column] === "Invited" ? "warning" : "muted"}`}>
                        {row[column]}
                      </span>
                    ) : (
                      row[column]
                    )}
                  </td>
                ))}
                <td>
                  <div style={{ display: "flex", gap: 6 }}>
                    {section === "users" && (
                      <>
                        <button type="button" className="module-icon-button" title="Edit user" onClick={() => setEditingUser({ ...row })}>
                          <Edit3 size={15} />
                        </button>
                        <button
                          type="button"
                          className="module-button secondary"
                          style={{ padding: "4px 8px", fontSize: 12 }}
                          onClick={() => toggleUserStatus(row)}
                        >
                          {row.status === "Active" ? "Deactivate" : "Activate"}
                        </button>
                      </>
                    )}
                    <button className="module-icon-button danger" title="Delete" onClick={() => remove(row.id)}>
                      <Trash2 size={16} />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!filteredRows.length && (
          <div className="module-empty">
            <CircleAlert size={18} />
            No matching records found.
          </div>
        )}
      </div>
    </>
  );
}
function Heading({ title, description, action }) { return <div className="module-card-heading"><div><h2>{title}</h2><p>{description}</p></div>{action}</div>; }
function Field({ name, label, value, onChange, full }) { return <div className={`module-form-field${full ? " full-width" : ""}`}><label>{label}</label><input className="module-input" name={name} value={value || ""} onChange={onChange} /></div>; }
function TextField({ label, value, onChange }) { return <div className="module-form-field"><label>{label}</label><textarea className="module-textarea" value={value} onChange={onChange} /></div>; }
function SelectField({ label, value, options, onChange }) { return <div className="module-form-field"><label>{label}</label><select className="module-select" value={value} onChange={onChange}>{options.map((option) => <option key={option}>{option}</option>)}</select></div>; }
function Metric({ label, value, icon: Icon, tone = "", detail = "Configured", onClick, active }) { const Element = onClick ? "button" : "div"; return <Element type={onClick ? "button" : undefined} className={`module-metric-card tone-${tone}${onClick ? " module-metric-card-clickable" : ""}${active ? " module-metric-card-active" : ""}`} onClick={onClick}><div className="module-metric-heading"><span>{label}</span><span className="module-metric-icon"><Icon size={17} /></span></div><strong>{value}</strong><small><ChevronRight size={12} />{detail}</small></Element>; }
