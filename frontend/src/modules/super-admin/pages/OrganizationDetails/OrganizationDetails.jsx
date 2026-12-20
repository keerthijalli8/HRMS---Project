import { useEffect, useMemo, useState } from "react";
import {
  Building2,
  CircleAlert,
  CircleCheck,
  CircleX,
  Clock3,
  Download,
  Eye,
  Filter,
  GitBranch,
  Layers3,
  MapPin,
  MoreVertical,
  Pencil,
  Plus,
  Search,
  Users,
  X,
} from "lucide-react";
import { useSearchParams } from "react-router-dom";
import { apiClient, getStoredToken } from "../../../../api/index.js";
import { subscribeLiveSync } from "../../../../services/liveSync.js";
import { downloadPdf } from "../../utils/pdfDownload";
import { notifySaveSuccess } from "../../utils/saveNavigation";
import {
  readTenantRecords,
  resolveTenantId,
  saveTenantRecords,
  TENANT_RECORDS_UPDATED_EVENT,
  TENANT_STORAGE_KEY,
} from "../../utils/licenseKeys";
import {
  readSubscriptionRecords,
  SUBSCRIPTION_RECORDS_UPDATED_EVENT,
  SUBSCRIPTION_STORAGE_KEY,
} from "../../utils/subscriptionRecords";
import { PLAN_DASHBOARDS } from "../../utils/planModuleInventory";
import "./OrganizationDetails.css";

const organizationStatuses = ["Active", "Suspended", "Pending", "Rejected"];

const makeId = (prefix, records) => {
  const max = records.reduce((highest, record) => {
    const number = Number(record.id.replace(`${prefix}-`, ""));
    return Number.isFinite(number) ? Math.max(highest, number) : highest;
  }, 0);
  return `${prefix}-${String(max + 1).padStart(3, "0")}`;
};

const formatDate = (date) => new Date(`${date}T00:00:00`).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });

const downloadOrganizationReport = (organization, branches, departments) => {
  const relatedBranches = branches.filter((branch) => branch.orgId === organization.id);
  const relatedDepartments = departments.filter((department) => department.orgId === organization.id);
  downloadPdf(`${organization.id}-organization-report.pdf`, `${organization.name} Organization Report`, [
    { heading: "Organization profile", rows: Object.entries({ "Organization ID": organization.id, Industry: organization.industry, "Contact person": organization.contact, Email: organization.email, Phone: organization.phone, Website: organization.website, Address: organization.address, "Subscription plan": organization.plan, "Subscription status": organization.subscriptionStatus, "Selected dashboards": organization.dashboards.join(", ") || "None", Status: organization.status, Employees: organization.employees === "" ? "Not available" : organization.employees, "Registration date": organization.date ? formatDate(organization.date) : "Not available" }).map(([label, value]) => ({ label, value })) },
    { heading: "Branches", rows: relatedBranches.length ? relatedBranches.map((branch) => `${branch.name} (${branch.id}) · ${branch.city} · ${branch.status} · ${branch.employees} employees`) : ["No branches assigned."] },
    { heading: "Departments", rows: relatedDepartments.length ? relatedDepartments.map((department) => `${department.name} (${department.id}) · ${department.code} · ${department.status} · ${department.employees} employees`) : ["No departments assigned."] },
  ], { reportTitle: "ORGANIZATION REPORT", subtitle: `${organization.name} | Organization ID: ${organization.id}` });
};
const readStoredRecords = (key) => {
  try {
    const value = localStorage.getItem(key);
    if (!value) return [];
    const records = JSON.parse(value);
    if (!Array.isArray(records)) throw new Error(`Stored records for ${key} must be an array.`);
    return records;
  } catch (error) {
    console.error(`Unable to read organization structure records from ${key}.`, error);
    return [];
  }
};

const migrateOrganizationReferences = (records, tenants) => {
  let changed = false;
  const normalized = records.map((record) => {
    const reference = record.tenantId || record.orgId || record.organizationId || record.organization;
    const tenantId = resolveTenantId(reference, tenants);
    if (!tenantId || (record.orgId === tenantId && record.tenantId === tenantId)) return record;
    changed = true;
    return { ...record, orgId: tenantId, tenantId };
  });
  return { records: normalized, changed };
};

const getOrganizationRecords = (tenants, subscriptions) =>
  tenants.map((tenant) => {
    const related = subscriptions.filter((record) => record.tenantId === tenant.id);
    const subscription = related.find((record) => record.status === "Active") ||
      related.find((record) => record.status === "Pending");
    const employeeCount = subscription?.employeeCount ??
      tenant.employeeCount ??
      tenant.employees ??
      tenant.users;
    const selectedDashboards = Array.isArray(subscription?.selectedDashboardIds)
      ? subscription.selectedDashboardIds
        .map((id) => PLAN_DASHBOARDS.find((dashboard) => dashboard.id === id)?.label)
        .filter(Boolean)
      : [];
    return {
      id: tenant.id,
      name: tenant.name,
      industry: tenant.industry || "",
      contact: tenant.contact || tenant.contactPerson || "",
      email: tenant.email || "",
      phone: tenant.phone || tenant.phoneNumber || "",
      website: tenant.website || "",
      location: tenant.location || "",
      address: tenant.companyAddress || tenant.address || "",
      employees: employeeCount ?? "",
      activeUsers: tenant.activeUsers ?? "",
      plan: subscription?.plan || "Not Subscribed",
      dashboards: selectedDashboards,
      billing: subscription?.billing || "",
      subscriptionStatus: subscription?.status === "Active"
        ? "Active Subscription"
        : subscription
          ? "Pending Subscription"
          : tenant.subscriptionStatus || "Pending Subscription",
      status: tenant.status || "Pending",
      modules: subscription?.status === "Active" && Array.isArray(subscription.entitlements)
        ? subscription.entitlements
        : [],
      date: tenant.date || tenant.createdAt || "",
    };
  });

const organizationForm = (organization) => ({
  name: organization.name,
  industry: organization.industry,
  contact: organization.contact,
  email: organization.email,
  phone: organization.phone,
  website: organization.website,
  location: organization.location,
  address: organization.address,
});

function OrganizationOverview({ organizations, branches, departments, onView, onEdit, onRelated, search, setSearch, statusFilter, setStatusFilter }) {
  const [openMenu, setOpenMenu] = useState(null);
  const visible = useMemo(() => organizations.filter((org) => {
    const query = search.toLowerCase();
    const matchesSearch = [org.name, org.id, org.industry, org.contact, org.email].join(" ").toLowerCase().includes(query);
    return matchesSearch && (statusFilter === "All" || org.status === statusFilter);
  }), [organizations, search, statusFilter]);
  const countFor = (status) => organizations.filter((org) => status === "Total" ? true : org.status === status).length;
  const orgBranches = (orgId) => branches.filter((branch) => branch.orgId === orgId).length;
  const orgDepartments = (orgId) => departments.filter((department) => department.orgId === orgId).length;
  const focusOrganizations = (filter) => {
    setStatusFilter(filter);
    requestAnimationFrame(() => document.getElementById("organization-records")?.scrollIntoView({ behavior: "smooth", block: "start" }));
  };
  return <>
    <div className="org-kpi-grid sa-main-kpi-grid">
      <button type="button" className={`org-kpi sa-main-kpi-card ${statusFilter === "All" ? "selected" : ""}`} onClick={() => focusOrganizations("All")}><span className="org-kpi-heading"><span>Total Organizations</span><span className="org-kpi-icon"><Building2 size={17} aria-hidden="true" /></span></span><strong>{countFor("Total")}</strong><small>Registered companies</small></button>
      <button type="button" className={`org-kpi positive sa-main-kpi-card ${statusFilter === "Active" ? "selected" : ""}`} onClick={() => focusOrganizations("Active")}><span className="org-kpi-heading"><span>Active Organizations</span><span className="org-kpi-icon"><CircleCheck size={17} aria-hidden="true" /></span></span><strong>{countFor("Active")}</strong><small>Operating normally</small></button>
      <button type="button" className={`org-kpi warning sa-main-kpi-card ${statusFilter === "Suspended" ? "selected" : ""}`} onClick={() => focusOrganizations("Suspended")}><span className="org-kpi-heading"><span>Suspended Organizations</span><span className="org-kpi-icon"><CircleAlert size={17} aria-hidden="true" /></span></span><strong>{countFor("Suspended")}</strong><small>Require attention</small></button>
      <button type="button" className={`org-kpi pending sa-main-kpi-card ${statusFilter === "Pending" ? "selected" : ""}`} onClick={() => focusOrganizations("Pending")}><span className="org-kpi-heading"><span>Pending Organizations</span><span className="org-kpi-icon"><Clock3 size={17} aria-hidden="true" /></span></span><strong>{countFor("Pending")}</strong><small>Awaiting approval</small></button>
    </div>
    <section className="org-panel" id="organization-records">
      <div className="org-panel-heading"><div><h2>Registered Organizations</h2><p>Manage company profiles, subscriptions and organization structure.</p></div><span className="org-count">{visible.length} Records</span></div>
      <div className="org-toolbar"><label className="org-search"><Search size={17} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search organization, ID, industry, contact..." /></label><label className="org-filter"><Filter size={16} /><select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}><option value="All">All Status</option>{organizationStatuses.map((status) => <option key={status}>{status}</option>)}</select></label></div>
      <div className="org-table-wrapper"><table className="org-table"><thead><tr><th>Organization Name</th><th>Organization ID</th><th>Industry</th><th>Contact Person</th><th>Email</th><th>Employees</th><th>Branches</th><th>Departments</th><th>Plan</th><th>Selected Dashboards</th><th>Status</th><th>Actions</th></tr></thead><tbody>
        {visible.map((org) => <tr key={org.id}><td><strong className="org-primary">{org.name}</strong><small>{org.website}</small></td><td className="org-code">{org.id}</td><td>{org.industry}</td><td>{org.contact}</td><td>{org.email}</td><td>{org.employees || "Not available"}</td><td>{orgBranches(org.id)}</td><td>{orgDepartments(org.id)}</td><td><span className="org-plan">{org.plan}</span></td><td>{org.dashboards.length ? org.dashboards.join(", ") : "None"}</td><td><span className={`org-status ${org.status.toLowerCase()}`}>{org.status}</span></td><td><div className="org-row-actions"><button className="org-icon-btn" aria-label={`Actions for ${org.name}`} onClick={() => setOpenMenu(openMenu === org.id ? null : org.id)}><MoreVertical size={17} /></button>{openMenu === org.id && <div className="org-action-menu"><button onClick={() => onView(org)}><Eye size={14} /> View details</button><button onClick={() => onEdit(org)}><Pencil size={14} /> Edit organization</button><button onClick={() => downloadOrganizationReport(org)}><Download size={14} /> Download report</button><button onClick={() => onRelated(org, "branches")}>View branches ({orgBranches(org.id)})</button><button onClick={() => onRelated(org, "departments")}>View departments ({orgDepartments(org.id)})</button></div>}</div></td></tr>)}
        {!visible.length && <tr><td colSpan="12" className="org-empty">No organizations match the current search and filters.</td></tr>}
      </tbody></table></div>
    </section>
  </>;
}

function OrganizationModal({ organization, onClose, onEdit, branches, departments }) {
  if (!organization) return null;
  const orgBranches = branches.filter((branch) => branch.orgId === organization.id);
  const orgDepartments = departments.filter((department) => department.orgId === organization.id);
  const employees = organization.employees === "" ? "Not available" : organization.employees;
  return (
    <div className="org-modal-overlay" onClick={onClose}>
      <div className="org-modal org-details-modal" onClick={(event) => event.stopPropagation()}>
        <div className="org-modal-header">
          <div>
            <span className="org-eyebrow">ORGANIZATION PROFILE</span>
            <h2>{organization.name}</h2>
            <p>{organization.id}{organization.date ? ` · Registered ${formatDate(organization.date)}` : ""}</p>
          </div>
          <button className="org-modal-close" onClick={onClose}>×</button>
        </div>
        <div className="org-detail-section">
          <h3>Contact and registration</h3>
          <div className="org-detail-grid">
            <div><span>Contact Person</span><strong>{organization.contact || "Not provided"}</strong></div>
            <div><span>Email</span><strong>{organization.email || "Not provided"}</strong></div>
            <div><span>Phone</span><strong>{organization.phone || "Not provided"}</strong></div>
            <div><span>Location</span><strong>{organization.location || "Not provided"}</strong></div>
            <div><span>Website</span><strong>{organization.website || "Not provided"}</strong></div>
            <div className="org-detail-full"><span>Company Address</span><strong>{organization.address || "Not provided"}</strong></div>
            <div><span>Organization Status</span><strong>{organization.status}</strong></div>
          </div>
        </div>
        <div className="org-detail-section">
          <h3>Subscription and structure</h3>
          <div className="org-usage-grid">
            <div><span>Subscription Plan</span><strong>{organization.plan}</strong></div>
            <div><span>Billing Cycle</span><strong>{organization.billing || "—"}</strong></div>
            <div><span>Subscription Status</span><strong>{organization.subscriptionStatus}</strong></div>
            <div><span>Employees</span><strong>{employees}</strong></div>
            <div><span>Selected Dashboards</span><strong>{organization.dashboards.join(", ") || "None"}</strong></div>
            <div><span>Branches</span><strong>{orgBranches.length}</strong></div>
            <div><span>Departments</span><strong>{orgDepartments.length}</strong></div>
          </div>
          <p className="org-related-summary">{orgBranches.length} locations and {orgDepartments.length} departments are linked to this company.</p>
        </div>
        <div className="org-detail-section">
          <h3>Enabled HRMS modules</h3>
          <div className="org-module-list">
            {organization.modules.length
              ? organization.modules.map((module) => <span key={module}>{module}</span>)
              : <span>No active subscription entitlements.</span>}
          </div>
        </div>
        <div className="org-modal-footer">
          <button className="org-primary-btn" onClick={() => downloadOrganizationReport(organization, branches, departments)}><Download size={16} /> Download report</button>
          <button className="org-primary-btn" onClick={() => onEdit(organization)}>Edit profile</button>
        </div>
      </div>
    </div>
  );
}

function BranchManagement({ organizations, branches, departments, organizationFilterId, onClearOrganizationFilter, onSave, onDelete, onNotify }) {
  const [search, setSearch] = useState("");
  const [orgFilter, setOrgFilter] = useState("All");
  const [statusFilter, setStatusFilter] = useState("All");
  const [cityFilter, setCityFilter] = useState("All");
  const [form, setForm] = useState({ orgId: "", name: "", code: "", city: "", address: "", manager: "", phone: "", email: "", employees: 0, status: "Active" });
  const [editing, setEditing] = useState(null);
  const [viewing, setViewing] = useState(null);
  const [openMenu, setOpenMenu] = useState(null);
  const [showForm, setShowForm] = useState(false);

  useEffect(() => { if (organizationFilterId) setOrgFilter(organizationFilterId); }, [organizationFilterId]);
  const cities = [...new Set(branches.map((branch) => branch.city))];
  const orgName = (orgId) => organizations.find((org) => org.id === orgId)?.name || "Unknown organization";
  const scopedBranches = organizationFilterId ? branches.filter((branch) => branch.orgId === organizationFilterId) : branches;
  const visible = useMemo(() => scopedBranches.filter((branch) => [branch.name, branch.id, branch.code, branch.city, branch.manager, branch.email, orgName(branch.orgId)].join(" ").toLowerCase().includes(search.toLowerCase()) && (orgFilter === "All" || branch.orgId === orgFilter) && (cityFilter === "All" || branch.city === cityFilter) && (statusFilter === "All" || branch.status === statusFilter)), [scopedBranches, search, orgFilter, cityFilter, statusFilter, organizations]);
  const focusBranches = (filter) => { setSearch(""); setOrgFilter(organizationFilterId || "All"); setCityFilter("All"); setStatusFilter(filter); requestAnimationFrame(() => document.getElementById("branch-records")?.scrollIntoView({ behavior: "smooth", block: "start" })); };
  const openEditor = (branch = null) => { setEditing(branch); setForm(branch ? { ...branch } : { orgId: organizations[0]?.id || "", name: "", code: "", city: "", address: "", manager: "", phone: "", email: "", employees: 0, status: "Active" }); setShowForm(true); setViewing(null); };
  const save = (event) => { event.preventDefault(); const record = { ...form, id: editing?.id || makeId("BR", branches), employees: Number(form.employees) }; onSave(record); setShowForm(false); onNotify(editing ? "Branch updated successfully." : "Branch added successfully."); };
  const remove = (branch) => { if (window.confirm(`Delete ${branch.name}? This cannot be undone.`)) { onDelete(branch.id); onNotify("Branch deleted successfully."); } };
  const toggle = (branch) => { onSave({ ...branch, status: branch.status === "Active" ? "Inactive" : "Active" }); onNotify(`Branch ${branch.status === "Active" ? "deactivated" : "activated"}.`); };
  const branchDepartments = (branchId) => departments.filter((department) => department.branchId === branchId);
  const downloadBranchReport = (branch) => downloadPdf(`${branch.id}-branch-report.pdf`, `${branch.name} Branch Report`, [
    { heading: "Branch details", rows: Object.entries({ "Branch ID": branch.id, "Branch code": branch.code, Organization: orgName(branch.orgId), Location: branch.city, Address: branch.address, Manager: branch.manager, "Contact number": branch.phone, Email: branch.email, Employees: branch.employees, Status: branch.status }).map(([label, value]) => ({ label, value })) },
    { heading: "Departments in branch", rows: branchDepartments(branch.id).length ? branchDepartments(branch.id).map((department) => `${department.name} (${department.id}) · ${department.head} · ${department.employees} employees · ${department.status}`) : ["No departments assigned."] },
  ], { reportTitle: "BRANCH REPORT", subtitle: `${branch.name} | Branch ID: ${branch.id}` });

  return <>
    <div className="org-kpi-grid"><button type="button" className={`org-kpi ${statusFilter === "All" ? "selected" : ""}`} onClick={() => focusBranches("All")}><span className="org-kpi-heading"><span>Total Branches</span><span className="org-kpi-icon"><Building2 size={17} aria-hidden="true" /></span></span><strong>{scopedBranches.length}</strong><small>{organizationFilterId ? "Selected organization" : "Across all organizations"}</small></button><button type="button" className={`org-kpi positive ${statusFilter === "Active" ? "selected" : ""}`} onClick={() => focusBranches("Active")}><span className="org-kpi-heading"><span>Active Branches</span><span className="org-kpi-icon"><CircleCheck size={17} aria-hidden="true" /></span></span><strong>{scopedBranches.filter((branch) => branch.status === "Active").length}</strong><small>Operating locations</small></button><button type="button" className={`org-kpi warning ${statusFilter === "Inactive" ? "selected" : ""}`} onClick={() => focusBranches("Inactive")}><span className="org-kpi-heading"><span>Inactive Branches</span><span className="org-kpi-icon"><CircleX size={17} aria-hidden="true" /></span></span><strong>{scopedBranches.filter((branch) => branch.status === "Inactive").length}</strong><small>Temporarily unavailable</small></button><button type="button" className={`org-kpi pending ${statusFilter === "Pending" ? "selected" : ""}`} onClick={() => focusBranches("Pending")}><span className="org-kpi-heading"><span>Pending Approvals</span><span className="org-kpi-icon"><Clock3 size={17} aria-hidden="true" /></span></span><strong>{scopedBranches.filter((branch) => branch.status === "Pending").length}</strong><small>Awaiting review</small></button></div>
    <section className="org-panel" id="branch-records"><div className="org-panel-heading"><div><h2>Branch Directory</h2><p>{organizationFilterId ? "Showing branches for the selected organization." : "Manage locations, branch contacts, employees and local departments."}</p></div><div className="org-panel-actions"><span className="org-count">{visible.length} Records</span>{organizationFilterId && <button className="org-secondary-btn" onClick={onClearOrganizationFilter}>Show all organizations</button>}<button className="org-primary-btn" onClick={() => openEditor()}><Plus size={16} /> Add New Branch</button></div></div><div className="org-toolbar"><label className="org-search"><Search size={17} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search branch, ID, code, manager..." /></label><div className="org-filter-group"><label className="org-filter"><Filter size={16} /><select value={orgFilter} onChange={(event) => setOrgFilter(event.target.value)}><option value="All">All Organizations</option>{organizations.map((org) => <option key={org.id} value={org.id}>{org.name}</option>)}</select></label><label className="org-filter"><MapPin size={16} /><select value={cityFilter} onChange={(event) => setCityFilter(event.target.value)}><option value="All">All Cities</option>{cities.map((city) => <option key={city}>{city}</option>)}</select></label><label className="org-filter"><select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}><option value="All">All Status</option><option>Active</option><option>Inactive</option><option>Pending</option></select></label></div></div><div className="org-table-wrapper"><table className="org-table branch-table"><thead><tr><th>Branch Name</th><th>Branch ID / Code</th><th>Organization</th><th>Location</th><th>Complete Address</th><th>Branch Manager</th><th>Contact</th><th>Employees</th><th>Departments</th><th>Status</th><th>Actions</th></tr></thead><tbody>{visible.map((branch) => <tr key={branch.id}><td><strong className="org-primary">{branch.name}</strong></td><td><span className="org-code">{branch.id}</span><small>{branch.code}</small></td><td>{orgName(branch.orgId)}</td><td>{branch.city}</td><td className="org-address-cell">{branch.address}</td><td>{branch.manager}</td><td><small>{branch.phone}</small><small>{branch.email}</small></td><td>{branch.employees}</td><td>{branchDepartments(branch.id).length}</td><td><span className={`org-status ${branch.status.toLowerCase()}`}>{branch.status}</span></td><td><div className="org-row-actions"><button className="org-icon-btn" onClick={() => setOpenMenu(openMenu === branch.id ? null : branch.id)} aria-label={`Actions for ${branch.name}`}><MoreVertical size={17} /></button>{openMenu === branch.id && <div className="org-action-menu"><button onClick={() => setViewing(branch)}><Eye size={14} /> View details</button><button onClick={() => openEditor(branch)}><Pencil size={14} /> Edit branch</button><button onClick={() => downloadBranchReport(branch)}><Download size={14} /> Download report</button><button onClick={() => toggle(branch)}>{branch.status === "Active" ? "Deactivate" : "Activate"}</button><button onClick={() => onNotify(`${branchDepartments(branch.id).length} departments and ${branch.employees} employees are associated with this branch.`)}><Users size={14} /> View employees</button><button onClick={() => setViewing({ ...branch, showDepartments: true })}>View departments</button><button className="danger-text" onClick={() => remove(branch)}>Delete branch</button></div>}</div></td></tr>)}{!visible.length && <tr><td colSpan="11" className="org-empty">No branches match the current search and filters.</td></tr>}</tbody></table></div></section>
    {showForm && <BranchForm form={form} setForm={setForm} editing={editing} organizations={organizations} onSave={save} onClose={() => setShowForm(false)} />}
    {viewing && <div className="org-modal-overlay" onClick={() => setViewing(null)}><div className="org-modal org-details-modal" onClick={(event) => event.stopPropagation()}><div className="org-modal-header"><div><span className="org-eyebrow">BRANCH PROFILE</span><h2>{viewing.name}</h2><p>{viewing.id} · {viewing.code}</p></div><button className="org-modal-close" onClick={() => setViewing(null)}><X size={18} /></button></div><div className="org-detail-section"><h3>Branch relationship</h3><div className="org-detail-grid"><div><span>Organization</span><strong>{orgName(viewing.orgId)}</strong></div><div><span>Status</span><strong>{viewing.status}</strong></div><div><span>Location</span><strong>{viewing.city}</strong></div><div><span>Branch Manager</span><strong>{viewing.manager}</strong></div><div className="org-detail-full"><span>Complete Address</span><strong>{viewing.address}</strong></div><div><span>Contact</span><strong>{viewing.phone}</strong></div><div><span>Email</span><strong>{viewing.email}</strong></div><div><span>Employees</span><strong>{viewing.employees}</strong></div></div></div><div className="org-detail-section"><h3>Departments in branch</h3><div className="org-module-list">{branchDepartments(viewing.id).map((department) => <span key={department.id}>{department.name} · {department.employees} employees</span>)}{!branchDepartments(viewing.id).length && <small>No departments assigned.</small>}</div></div><div className="org-modal-footer"><button className="org-primary-btn" onClick={() => downloadBranchReport(viewing)}><Download size={16} /> Download report</button><button className="org-primary-btn" onClick={() => openEditor(viewing)}>Edit branch</button></div></div></div>}
  </>;
}

function BranchForm({ form, setForm, editing, organizations, onSave, onClose }) {
  const update = (key, value) => setForm((current) => ({ ...current, [key]: value }));
  return <div className="org-modal-overlay" onClick={onClose}><form className="org-modal org-edit-modal" onSubmit={onSave} onClick={(event) => event.stopPropagation()}><div className="org-modal-header"><div><span className="org-eyebrow">BRANCH MANAGEMENT</span><h2>{editing ? "Edit Branch" : "Add New Branch"}</h2><p>Maintain the branch location and contact details.</p></div><button type="button" className="org-modal-close" onClick={onClose}><X size={18} /></button></div><div className="org-form-grid"><label>Select Organization<select value={form.orgId} onChange={(event) => update("orgId", event.target.value)} required>{organizations.map((org) => <option key={org.id} value={org.id}>{org.name}</option>)}</select></label><label>Branch Name<input value={form.name} onChange={(event) => update("name", event.target.value)} required /></label><label>Branch Code<input value={form.code} onChange={(event) => update("code", event.target.value)} required /></label><label>Location / City<input value={form.city} onChange={(event) => update("city", event.target.value)} required /></label><label className="org-form-full">Complete Address<textarea value={form.address} onChange={(event) => update("address", event.target.value)} required rows="3" /></label><label>Branch Manager<input value={form.manager} onChange={(event) => update("manager", event.target.value)} required /></label><label>Contact Number<input value={form.phone} onChange={(event) => update("phone", event.target.value)} required /></label><label>Email<input type="email" value={form.email} onChange={(event) => update("email", event.target.value)} required /></label><label>Number of Employees<input type="number" min="0" value={form.employees} onChange={(event) => update("employees", event.target.value)} required /></label><label>Branch Status<select value={form.status} onChange={(event) => update("status", event.target.value)}><option>Active</option><option>Inactive</option><option>Pending</option></select></label></div><div className="org-modal-footer"><button type="button" className="org-cancel-btn" onClick={onClose}>Cancel</button><button className="org-primary-btn" type="submit">{editing ? "Save Changes" : "Create Branch"}</button></div></form></div>;
}

function DepartmentManagement({ organizations, branches, departments, organizationFilterId, onClearOrganizationFilter, onSave, onDelete, onNotify }) {
  const [search, setSearch] = useState("");
  const [orgFilter, setOrgFilter] = useState("All");
  const [branchFilter, setBranchFilter] = useState("All");
  const [statusFilter, setStatusFilter] = useState("All");
  const [employeeFilter, setEmployeeFilter] = useState("All");
  const [form, setForm] = useState({ orgId: "", branchId: "", name: "", code: "", head: "", email: "", parentId: "", employees: 0, status: "Active" });
  const [editing, setEditing] = useState(null);
  const [viewing, setViewing] = useState(null);
  const [openMenu, setOpenMenu] = useState(null);
  const [showForm, setShowForm] = useState(false);

  useEffect(() => { if (organizationFilterId) setOrgFilter(organizationFilterId); }, [organizationFilterId]);
  const orgName = (id) => organizations.find((org) => org.id === id)?.name || "Unknown organization";
  const branchName = (id) => branches.find((branch) => branch.id === id)?.name || "Unassigned";
  const scopedDepartments = organizationFilterId ? departments.filter((department) => department.orgId === organizationFilterId) : departments;
  const scopedBranches = organizationFilterId ? branches.filter((branch) => branch.orgId === organizationFilterId) : branches;
  const branchOptions = scopedBranches.filter((branch) => orgFilter === "All" || branch.orgId === orgFilter);
  const visible = useMemo(() => scopedDepartments.filter((department) => [department.name, department.id, department.code, department.head, department.email, orgName(department.orgId), branchName(department.branchId)].join(" ").toLowerCase().includes(search.toLowerCase()) && (orgFilter === "All" || department.orgId === orgFilter) && (branchFilter === "All" || department.branchId === branchFilter) && (statusFilter === "All" || department.status === statusFilter) && (employeeFilter === "All" || (employeeFilter === "Assigned" ? Number(department.employees || 0) > 0 : Number(department.employees || 0) === 0))), [scopedDepartments, search, orgFilter, branchFilter, statusFilter, employeeFilter, organizations, branches]);
  const focusDepartments = (filter, nextEmployeeFilter = "All") => { setSearch(""); setOrgFilter(organizationFilterId || "All"); setBranchFilter("All"); setStatusFilter(filter); setEmployeeFilter(nextEmployeeFilter); requestAnimationFrame(() => document.getElementById("department-records")?.scrollIntoView({ behavior: "smooth", block: "start" })); };
  const openEditor = (department = null) => { const firstOrg = organizationFilterId || organizations[0]?.id || ""; const firstBranch = branches.find((branch) => branch.orgId === firstOrg)?.id || ""; setEditing(department); setForm(department ? { ...department } : { orgId: firstOrg, branchId: firstBranch, name: "", code: "", head: "", email: "", parentId: "", employees: 0, status: "Active" }); setShowForm(true); setViewing(null); };
  const save = (event) => { event.preventDefault(); const record = { ...form, id: editing?.id || makeId("DEP", departments), employees: Number(form.employees), parentId: form.parentId === "none" ? "" : form.parentId }; onSave(record); setShowForm(false); onNotify(editing ? "Department updated successfully." : "Department added successfully."); };
  const remove = (department) => { if (window.confirm(`Delete ${department.name}? This cannot be undone.`)) { onDelete(department.id); onNotify("Department deleted successfully."); } };
  const toggle = (department) => { onSave({ ...department, status: department.status === "Active" ? "Inactive" : "Active" }); onNotify(`Department ${department.status === "Active" ? "deactivated" : "activated"}.`); };
  const parentName = (id) => departments.find((department) => department.id === id)?.name || "None";
  const downloadDepartmentReport = (department) => {
    const organization = organizations.find((org) => org.id === department.orgId);
    const branch = branches.find((item) => item.id === department.branchId);
    const branchDepartments = departments.filter((item) => item.branchId === department.branchId);
    downloadPdf(`${department.id}-department-report.pdf`, `${department.name} Department Report`, [
      { heading: "Department details", rows: Object.entries({ "Department ID": department.id, "Department code": department.code, Organization: organization?.name || "Unknown organization", Branch: branch?.name || "Unassigned", "Department head": department.head, "Contact email": department.email, Employees: department.employees, "Parent department": parentName(department.parentId), Status: department.status }).map(([label, value]) => ({ label, value })) },
      { heading: "Departments in associated branch", rows: branchDepartments.length ? branchDepartments.map((item) => `${item.name} (${item.id}) · ${item.employees} employees · ${item.status}`) : ["No departments assigned."] },
    ], { reportTitle: "DEPARTMENT REPORT", subtitle: `${department.name} | Department ID: ${department.id}` });
  };

  return <>
    <div className="org-kpi-grid">
      <button type="button" className={`org-kpi ${statusFilter === "All" && employeeFilter === "All" ? "selected" : ""}`} onClick={() => focusDepartments("All")}><span className="org-kpi-heading"><span>Total Departments</span><span className="org-kpi-icon"><Layers3 size={17} aria-hidden="true" /></span></span><strong>{scopedDepartments.length}</strong><small>{organizationFilterId ? "Selected organization" : "Across the organization tree"}</small></button>
      <button type="button" className={`org-kpi positive ${statusFilter === "Active" ? "selected" : ""}`} onClick={() => focusDepartments("Active")}><span className="org-kpi-heading"><span>Active Departments</span><span className="org-kpi-icon"><CircleCheck size={17} aria-hidden="true" /></span></span><strong>{scopedDepartments.filter((department) => department.status === "Active").length}</strong><small>Available for assignment</small></button>
      <button type="button" className={`org-kpi warning ${statusFilter === "Inactive" ? "selected" : ""}`} onClick={() => focusDepartments("Inactive")}><span className="org-kpi-heading"><span>Inactive Departments</span><span className="org-kpi-icon"><CircleX size={17} aria-hidden="true" /></span></span><strong>{scopedDepartments.filter((department) => department.status === "Inactive").length}</strong><small>Not currently operating</small></button>
      <button type="button" className={`org-kpi pending ${employeeFilter === "Assigned" ? "selected" : ""}`} onClick={() => focusDepartments("All", "Assigned")}><span className="org-kpi-heading"><span>Employees Assigned</span><span className="org-kpi-icon"><Users size={17} aria-hidden="true" /></span></span><strong>{scopedDepartments.reduce((total, department) => total + Number(department.employees || 0), 0)}</strong><small>Across all departments</small></button>
    </div>
    <section className="org-panel" id="department-records">
      <div className="org-panel-heading"><div><h2>Department Directory</h2><p>{organizationFilterId ? "Showing departments for the selected organization." : "Maintain department hierarchy and branch-level ownership."}</p></div><div className="org-panel-actions"><span className="org-count">{visible.length} Records</span>{organizationFilterId && <button className="org-secondary-btn" onClick={onClearOrganizationFilter}>Show all organizations</button>}<button className="org-primary-btn" onClick={() => openEditor()}><Plus size={16} /> Add New Department</button></div></div>
      <div className="org-toolbar"><label className="org-search"><Search size={17} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search department, code, head..." /></label><div className="org-filter-group"><label className="org-filter"><Filter size={16} /><select value={orgFilter} onChange={(event) => { setOrgFilter(event.target.value); setBranchFilter("All"); }}><option value="All">All Organizations</option>{organizations.map((org) => <option key={org.id} value={org.id}>{org.name}</option>)}</select></label><label className="org-filter"><select value={branchFilter} onChange={(event) => setBranchFilter(event.target.value)}><option value="All">All Branches</option>{branchOptions.map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}</select></label><label className="org-filter"><select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}><option value="All">All Status</option><option>Active</option><option>Inactive</option><option>Pending</option></select></label><label className="org-filter"><select value={employeeFilter} onChange={(event) => setEmployeeFilter(event.target.value)}><option value="All">All Employee Counts</option><option value="Assigned">With Employees</option><option value="Unassigned">No Employees</option></select></label></div></div>
      <div className="org-table-wrapper"><table className="org-table"><thead><tr><th>Department Name</th><th>Department ID / Code</th><th>Organization</th><th>Associated Branch</th><th>Department Head</th><th>Contact Email</th><th>Employees</th><th>Parent Department</th><th>Status</th><th>Actions</th></tr></thead><tbody>{visible.map((department) => <tr key={department.id}><td><strong className="org-primary">{department.name}</strong></td><td><span className="org-code">{department.id}</span><small>{department.code}</small></td><td>{orgName(department.orgId)}</td><td>{branchName(department.branchId)}</td><td>{department.head}</td><td>{department.email}</td><td>{department.employees}</td><td>{parentName(department.parentId)}</td><td><span className={`org-status ${department.status.toLowerCase()}`}>{department.status}</span></td><td><div className="org-row-actions"><button className="org-icon-btn" onClick={() => setOpenMenu(openMenu === department.id ? null : department.id)} aria-label={`Actions for ${department.name}`}><MoreVertical size={17} /></button>{openMenu === department.id && <div className="org-action-menu"><button onClick={() => setViewing(department)}><Eye size={14} /> View details</button><button onClick={() => openEditor(department)}><Pencil size={14} /> Edit department</button><button onClick={() => downloadDepartmentReport(department)}><Download size={14} /> Download report</button><button onClick={() => toggle(department)}>{department.status === "Active" ? "Deactivate" : "Activate"}</button><button onClick={() => onNotify(`${department.employees} employees are assigned to ${department.name}.`)}><Users size={14} /> View employees</button><button className="danger-text" onClick={() => remove(department)}>Delete department</button></div>}</div></td></tr>)}{!visible.length && <tr><td colSpan="10" className="org-empty">No departments match the current search and filters.</td></tr>}</tbody></table></div>
    </section>
    {showForm && <DepartmentForm form={form} setForm={setForm} editing={editing} organizations={organizations} branches={branches} departments={departments} onSave={save} onClose={() => setShowForm(false)} />}
    {viewing && <div className="org-modal-overlay" onClick={() => setViewing(null)}><div className="org-modal org-details-modal" onClick={(event) => event.stopPropagation()}><div className="org-modal-header"><div><span className="org-eyebrow">DEPARTMENT PROFILE</span><h2>{viewing.name}</h2><p>{viewing.id} · {viewing.code}</p></div><button className="org-modal-close" onClick={() => setViewing(null)}><X size={18} /></button></div><div className="org-detail-section"><h3>Department relationship</h3><div className="org-detail-grid"><div><span>Organization</span><strong>{orgName(viewing.orgId)}</strong></div><div><span>Associated Branch</span><strong>{branchName(viewing.branchId)}</strong></div><div><span>Department Head</span><strong>{viewing.head}</strong></div><div><span>Status</span><strong>{viewing.status}</strong></div><div><span>Contact Email</span><strong>{viewing.email}</strong></div><div><span>Employees</span><strong>{viewing.employees}</strong></div><div><span>Parent Department</span><strong>{parentName(viewing.parentId)}</strong></div></div></div><div className="org-detail-section"><h3>Organization structure</h3><p className="org-related-summary">{viewing.parentId ? `${viewing.name} is a sub-department of ${parentName(viewing.parentId)}.` : `${viewing.name} is a top-level department.`}</p></div><div className="org-modal-footer"><button className="org-primary-btn" onClick={() => downloadDepartmentReport(viewing)}><Download size={16} /> Download report</button><button className="org-primary-btn" onClick={() => openEditor(viewing)}>Edit department</button></div></div></div>}
  </>;
}

function DepartmentForm({ form, setForm, editing, organizations, branches, departments, onSave, onClose }) {
  const update = (key, value) => setForm((current) => ({ ...current, [key]: value }));
  const availableBranches = branches.filter((branch) => branch.orgId === form.orgId);
  const availableParents = departments.filter((department) => department.orgId === form.orgId && department.id !== editing?.id);
  const changeOrg = (value) => { const nextBranch = branches.find((branch) => branch.orgId === value)?.id || ""; setForm((current) => ({ ...current, orgId: value, branchId: nextBranch, parentId: "" })); };
  return <div className="org-modal-overlay" onClick={onClose}><form className="org-modal org-edit-modal" onSubmit={onSave} onClick={(event) => event.stopPropagation()}><div className="org-modal-header"><div><span className="org-eyebrow">DEPARTMENT MANAGEMENT</span><h2>{editing ? "Edit Department" : "Add New Department"}</h2><p>Assign each department to the correct company and branch.</p></div><button type="button" className="org-modal-close" onClick={onClose}><X size={18} /></button></div><div className="org-form-grid"><label>Select Organization<select value={form.orgId} onChange={(event) => changeOrg(event.target.value)} required>{organizations.map((org) => <option key={org.id} value={org.id}>{org.name}</option>)}</select></label><label>Select Branch<select value={form.branchId} onChange={(event) => update("branchId", event.target.value)} required>{availableBranches.map((branch) => <option key={branch.id} value={branch.id}>{branch.name} · {branch.city}</option>)}</select></label><label>Department Name<input value={form.name} onChange={(event) => update("name", event.target.value)} required /></label><label>Department Code<input value={form.code} onChange={(event) => update("code", event.target.value)} required /></label><label>Department Head<input value={form.head} onChange={(event) => update("head", event.target.value)} required /></label><label>Contact Email<input type="email" value={form.email} onChange={(event) => update("email", event.target.value)} required /></label><label>Parent Department<select value={form.parentId || "none"} onChange={(event) => update("parentId", event.target.value)}><option value="none">None — top-level department</option>{availableParents.map((department) => <option key={department.id} value={department.id}>{department.name}</option>)}</select></label><label>Employee Count<input type="number" min="0" value={form.employees} onChange={(event) => update("employees", event.target.value)} required /></label><label>Department Status<select value={form.status} onChange={(event) => update("status", event.target.value)}><option>Active</option><option>Inactive</option><option>Pending</option></select></label></div><div className="org-modal-footer"><button type="button" className="org-cancel-btn" onClick={onClose}>Cancel</button><button className="org-primary-btn" type="submit">{editing ? "Save Changes" : "Create Department"}</button></div></form></div>;
}

export default function OrganizationDetails() {
  const [searchParams] = useSearchParams();
  const requestedStatus = searchParams.get("status");
  const [tenantRecords, setTenantRecords] = useState(readTenantRecords);
  const [subscriptionRecords, setSubscriptionRecords] = useState(() => {
    try {
      return readSubscriptionRecords();
    } catch (error) {
      console.error("Unable to read subscriptions for organization details.", error);
      return [];
    }
  });
  const [branches, setBranches] = useState(() =>
    migrateOrganizationReferences(readStoredRecords("hrms-branches"), readTenantRecords()).records
  );
  const [departments, setDepartments] = useState(() =>
    migrateOrganizationReferences(readStoredRecords("hrms-departments"), readTenantRecords()).records
  );
  const organizations = useMemo(
    () => getOrganizationRecords(tenantRecords, subscriptionRecords),
    [tenantRecords, subscriptionRecords]
  );
  const [activeTab, setActiveTab] = useState("Overview"); const [search, setSearch] = useState(() => searchParams.get("search") || ""); const [statusFilter, setStatusFilter] = useState(() => { const status = requestedStatus?.toLowerCase(); return ["active", "pending", "suspended"].includes(status) ? status[0].toUpperCase() + status.slice(1) : "All"; });
  const [selectedOrganization, setSelectedOrganization] = useState(null); const [editingOrganization, setEditingOrganization] = useState(null); const [organizationFormState, setOrganizationFormState] = useState({}); const [relatedOrganizationId, setRelatedOrganizationId] = useState(null); const [toast, setToast] = useState("");
  useEffect(() => localStorage.setItem("hrms-branches", JSON.stringify(branches)), [branches]); useEffect(() => localStorage.setItem("hrms-departments", JSON.stringify(departments)), [departments]);
  useEffect(() => {
    let active = true;
    const syncOrgDetails = () => {
      const token = getStoredToken();
      if (!token || token.startsWith("hrms-test-only:")) return Promise.resolve();
      return Promise.all([
        apiClient.get("/v1/organization").catch(() => null),
        apiClient.get("/v1/tenants").catch(() => null),
        apiClient.get("/v1/departments").catch(() => null),
      ]).then(([orgRes, tenRes, deptRes]) => {
        if (!active) return;
        const orgData = orgRes?.data;
        const tenantsList = Array.isArray(tenRes?.data) ? tenRes.data : [];
        if (tenantsList.length) {
          setTenantRecords(tenantsList.map((t) => ({
            id: t.id,
            name: t.name,
            industry: "Technology / HRMS",
            contact: orgData?.config?.legalName || "Administrator",
            contactPerson: orgData?.config?.legalName || "Administrator",
            email: orgData?.config?.email || `admin@${t.domain || "technomold.com"}`,
            phone: orgData?.config?.phone || "+91 80 4000 0000",
            website: t.domain || orgData?.domain || "",
            location: orgData?.config?.locations?.[0] || "Hyderabad, India",
            address: orgData?.config?.locations?.[0] || "Hyderabad, India",
            plan: t.planName || "Enterprise",
            status: t.status || "Active",
          })));
        }
        const dbDepts = Array.isArray(deptRes?.data) ? deptRes.data : [];
        if (dbDepts.length) {
          setDepartments(dbDepts.map((d) => ({
            id: d.id,
            tenantId: tenantsList[0]?.id || orgData?.id || "TEN-001",
            orgId: tenantsList[0]?.id || orgData?.id || "TEN-001",
            name: d.name,
            code: d.code,
            head: d.headName || "Unassigned",
            employees: 0,
            status: d.status || "Active",
            description: d.description || "",
          })));
        }
      });
    };

    syncOrgDetails();
    const unsub = subscribeLiveSync(["tenants", "organization", "departments", "state"], syncOrgDetails);
    return () => {
      active = false;
      unsub();
    };
  }, []);
  useEffect(() => {
    const refreshTenants = () => {
      const tenants = readTenantRecords();
      setTenantRecords(tenants);
      setBranches((current) => migrateOrganizationReferences(current, tenants).records);
      setDepartments((current) => migrateOrganizationReferences(current, tenants).records);
    };
    const refreshSubscriptions = () => {
      try {
        setSubscriptionRecords(readSubscriptionRecords());
      } catch (error) {
        console.error("Unable to refresh subscriptions for organization details.", error);
      }
    };
    const handleStorage = (event) => {
      if (event.key === TENANT_STORAGE_KEY) refreshTenants();
      if (event.key === SUBSCRIPTION_STORAGE_KEY) refreshSubscriptions();
    };
    window.addEventListener(TENANT_RECORDS_UPDATED_EVENT, refreshTenants);
    window.addEventListener(SUBSCRIPTION_RECORDS_UPDATED_EVENT, refreshSubscriptions);
    window.addEventListener("storage", handleStorage);
    return () => {
      window.removeEventListener(TENANT_RECORDS_UPDATED_EVENT, refreshTenants);
      window.removeEventListener(SUBSCRIPTION_RECORDS_UPDATED_EVENT, refreshSubscriptions);
      window.removeEventListener("storage", handleStorage);
    };
  }, []);
  useEffect(() => { if (toast) { const timer = window.setTimeout(() => setToast(""), 3200); return () => window.clearTimeout(timer); } }, [toast]);
  useEffect(() => { const status = searchParams.get("status")?.toLowerCase(); setSearch(searchParams.get("search") || ""); if (["active", "pending", "suspended"].includes(status)) setStatusFilter(status[0].toUpperCase() + status.slice(1)); }, [searchParams]);
  const branchCount = branches.length; const departmentCount = departments.length;
  const selectTab = (tab) => { setActiveTab(tab); setSearch(""); setStatusFilter("All"); if (tab === "Overview") setRelatedOrganizationId(null); };
  const viewOrganization = (organization) => setSelectedOrganization(organization);
  const editOrganization = (organization) => { setSelectedOrganization(null); setEditingOrganization(organization); setOrganizationFormState(organizationForm(organization)); };
  const saveOrganization = (event) => {
    event.preventDefault();
    const nextTenants = tenantRecords.map((tenant) =>
      tenant.id === editingOrganization.id
        ? {
            ...tenant,
            name: organizationFormState.name.trim(),
            industry: organizationFormState.industry.trim(),
            contact: organizationFormState.contact.trim(),
            contactPerson: organizationFormState.contact.trim(),
            email: organizationFormState.email.trim(),
            phone: organizationFormState.phone.trim(),
            website: organizationFormState.website.trim(),
            location: organizationFormState.location.trim(),
            address: organizationFormState.address.trim(),
            companyAddress: organizationFormState.address.trim(),
          }
        : tenant
    );
    try {
      saveTenantRecords(nextTenants);
      setTenantRecords(nextTenants);
      setEditingOrganization(null);
      setToast("Organization profile updated successfully.");
      notifySaveSuccess("Organization profile updated successfully.");
    } catch (error) {
      console.error("Unable to save organization profile to the tenant store.", error);
      setToast("Organization profile could not be saved.");
    }
  };
  const updateRecord = (record, type) => {
    const setter = type === "branch" ? setBranches : setDepartments;
    const normalized = { ...record, tenantId: record.orgId };
    setter((current) => current.some((item) => item.id === normalized.id)
      ? current.map((item) => item.id === normalized.id ? normalized : item)
      : [...current, normalized]);
  };
  const notify = (message) => { setToast(message); notifySaveSuccess(message); };
  const related = (organization, type) => { setActiveTab(type === "branches" ? "Total Branches" : "Total Departments"); setRelatedOrganizationId(organization.id); setSearch(""); setStatusFilter("All"); setSelectedOrganization(null); };
  const clearRelatedOrganization = () => { setRelatedOrganizationId(null); setSearch(""); setStatusFilter("All"); };
  const removeRecord = (id, type) => { (type === "branch" ? setBranches : setDepartments)((current) => current.filter((record) => record.id !== id)); };
  const view = useMemo(() => activeTab === "Overview" ? <OrganizationOverview organizations={organizations} branches={branches} departments={departments} onView={viewOrganization} onEdit={editOrganization} onRelated={related} search={search} setSearch={setSearch} statusFilter={statusFilter} setStatusFilter={setStatusFilter} /> : activeTab === "Total Branches" ? <BranchManagement organizations={organizations} branches={branches} departments={departments} organizationFilterId={relatedOrganizationId} onClearOrganizationFilter={clearRelatedOrganization} onSave={(record) => updateRecord(record, "branch")} onDelete={(id) => removeRecord(id, "branch")} onNotify={notify} /> : <DepartmentManagement organizations={organizations} branches={branches} departments={departments} organizationFilterId={relatedOrganizationId} onClearOrganizationFilter={clearRelatedOrganization} onSave={(record) => updateRecord(record, "department")} onDelete={(id) => removeRecord(id, "department")} onNotify={notify} />, [activeTab, organizations, branches, departments, search, statusFilter, relatedOrganizationId]);
  return <div className="org-page"><div className="org-heading"><div><p>Manage companies, locations and the department structure of your HRMS platform.</p></div></div><div className="org-pill-nav"><button type="button" className={`org-pill sa-pill-kpi ${activeTab === "Overview" ? "active" : ""}`} onClick={() => selectTab("Overview")}><Building2 size={15} /> Overview</button><button type="button" className={`org-pill sa-pill-kpi ${activeTab === "Total Branches" ? "active" : ""}`} onClick={() => selectTab("Total Branches")}><GitBranch size={15} /> Total Branches <small>{branchCount}</small></button><button type="button" className={`org-pill sa-pill-kpi ${activeTab === "Total Departments" ? "active" : ""}`} onClick={() => selectTab("Total Departments")}><Layers3 size={15} /> Total Departments <small>{departmentCount}</small></button></div>{view}{selectedOrganization && <OrganizationModal organization={selectedOrganization} branches={branches} departments={departments} onClose={() => setSelectedOrganization(null)} onEdit={editOrganization} />}{editingOrganization && <OrganizationEditModal organization={editingOrganization} form={organizationFormState} setForm={setOrganizationFormState} onSave={saveOrganization} onClose={() => setEditingOrganization(null)} />}{toast && <div className="org-toast" role="status">{toast}</div>}</div>;
}

function OrganizationEditModal({ organization, form, setForm, onSave, onClose }) {
  const update = (key, value) => setForm((current) => ({ ...current, [key]: value }));
  return (
    <div className="org-modal-overlay" onClick={onClose}>
      <form className="org-modal org-edit-modal" onSubmit={onSave} onClick={(event) => event.stopPropagation()}>
        <div className="org-modal-header">
          <div>
            <span className="org-eyebrow">ORGANIZATION MANAGEMENT</span>
            <h2>Edit Organization</h2>
            <p>{organization.id} · Update company profile and contact information.</p>
          </div>
          <button type="button" className="org-modal-close" onClick={onClose}>×</button>
        </div>
        <div className="org-form-grid">
          <label>Organization Name<input value={form.name} onChange={(event) => update("name", event.target.value)} required /></label>
          <label>Industry<input value={form.industry} onChange={(event) => update("industry", event.target.value)} /></label>
          <label>Contact Person<input value={form.contact} onChange={(event) => update("contact", event.target.value)} /></label>
          <label>Email<input type="email" value={form.email} onChange={(event) => update("email", event.target.value)} /></label>
          <label>Phone<input value={form.phone} onChange={(event) => update("phone", event.target.value)} /></label>
          <label>Location<input value={form.location} onChange={(event) => update("location", event.target.value)} /></label>
          <label>Website<input value={form.website} onChange={(event) => update("website", event.target.value)} /></label>
          <label className="org-form-full">Company Address<textarea value={form.address} onChange={(event) => update("address", event.target.value)} rows="3" /></label>
        </div>
        <p className="org-related-summary">Subscription plans and organization status are managed by Subscription Details and Tenant Management.</p>
        <div className="org-modal-footer">
          <button type="button" className="org-cancel-btn" onClick={onClose}>Cancel</button>
          <button className="org-primary-btn" type="submit">Save Changes</button>
        </div>
      </form>
    </div>
  );
}
