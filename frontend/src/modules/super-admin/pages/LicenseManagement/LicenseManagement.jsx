import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Ban,
  Check,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  UserCheck,
  X,
} from "lucide-react";
import { apiClient } from "../../../../api/index.js";

const DEFAULT_MODULES = [
  "Employees",
  "Departments",
  "Attendance",
  "Leaves",
  "Payroll",
  "Performance",
  "Recruitment",
  "Reports",
  "Helpdesk",
  "IT Assets",
];

const INITIAL_FORM = {
  organizationId: "",
  tenantId: "",
  company: "",
  assignedAdminId: "",
  assignedAdminEmail: "",
  assignedAdminName: "",
  planName: "Starter",
  licenseType: "Standard",
  allowedEmployeeCount: 50,
  allowedModules: ["Employees", "Departments", "Attendance", "Leaves"],
  validityDays: 365,
  status: "Active",
};

export default function LicenseManagement() {
  const [licenses, setLicenses] = useState([]);
  const [organizations, setOrganizations] = useState([]);
  const [tenants, setTenants] = useState([]);
  const [admins, setAdmins] = useState([]);
  const [plans, setPlans] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");
  const [revealedIds, setRevealedIds] = useState({});
  const [copiedId, setCopiedId] = useState("");

  // Modal state
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [editingLicense, setEditingLicense] = useState(null);
  const [assigningLicense, setAssigningLicense] = useState(null);
  const [form, setForm] = useState(INITIAL_FORM);
  const [submitting, setSubmitting] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [licRes, admRes, planRes] = await Promise.all([
        apiClient.get("/v1/super-admin/licenses"),
        apiClient.get("/v1/super-admin/admins"),
        apiClient.get("/v1/super-admin/subscription-plans"),
      ]);
      setLicenses(Array.isArray(licRes?.data) ? licRes.data : []);
      setOrganizations(Array.isArray(admRes?.organizations) ? admRes.organizations : []);
      setTenants(Array.isArray(admRes?.tenants) ? admRes.tenants : []);
      setAdmins(Array.isArray(admRes?.admins) ? admRes.admins : []);
      setPlans(Array.isArray(planRes?.data) ? planRes.data : []);
    } catch (err) {
      setError(err?.message || "Failed to load license management data.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const filteredLicenses = useMemo(() => {
    const q = search.trim().toLowerCase();
    return licenses.filter((lic) => {
      if (statusFilter !== "All" && lic.status !== statusFilter && lic.assignmentStatus !== statusFilter) {
        return false;
      }
      if (!q) return true;
      return [
        lic.id,
        lic.company,
        lic.assignedAdminName,
        lic.assignedAdminEmail,
        lic.licenseType,
        lic.planName,
        lic.maskedKey,
      ]
        .filter(Boolean)
        .some((val) => String(val).toLowerCase().includes(q));
    });
  }, [licenses, search, statusFilter]);

  const kpis = useMemo(() => {
    const total = licenses.length;
    const active = licenses.filter((l) => l.status === "Active").length;
    const assigned = licenses.filter((l) => l.assignmentStatus === "Assigned" || l.assignmentStatus === "Consumed").length;
    const consumed = licenses.filter((l) => l.assignmentStatus === "Consumed").length;
    const revoked = licenses.filter((l) => l.status === "Revoked").length;
    return { total, active, assigned, consumed, revoked };
  }, [licenses]);

  const handleToggleModule = (mod) => {
    setForm((prev) => {
      const exists = prev.allowedModules.includes(mod);
      return {
        ...prev,
        allowedModules: exists
          ? prev.allowedModules.filter((m) => m !== mod)
          : [...prev.allowedModules, mod],
      };
    });
  };

  const handleSelectOrg = (orgId) => {
    const org = organizations.find((o) => o.id === orgId);
    const matchingAdmin = admins.find((a) => a.organizationId === orgId);
    setForm((prev) => ({
      ...prev,
      organizationId: orgId,
      tenantId: org?.tenantId || "",
      company: org?.name || prev.company,
      assignedAdminId: matchingAdmin?.id || prev.assignedAdminId,
      assignedAdminEmail: matchingAdmin?.email || prev.assignedAdminEmail,
      assignedAdminName: matchingAdmin?.name || prev.assignedAdminName,
    }));
  };

  const handleSelectAdmin = (adminId) => {
    const adm = admins.find((a) => a.id === adminId);
    setForm((prev) => ({
      ...prev,
      assignedAdminId: adminId,
      assignedAdminEmail: adm?.email || "",
      assignedAdminName: adm?.name || "",
    }));
  };

  const openCreateModal = () => {
    const firstOrg = organizations[0];
    const firstAdmin = admins.find((a) => a.organizationId === firstOrg?.id) || admins[0];
    setForm({
      ...INITIAL_FORM,
      organizationId: firstOrg?.id || "",
      tenantId: firstOrg?.tenantId || tenants[0]?.id || "",
      company: firstOrg?.name || tenants[0]?.name || "",
      assignedAdminId: firstAdmin?.id || "",
      assignedAdminEmail: firstAdmin?.email || "",
      assignedAdminName: firstAdmin?.name || "",
      planName: plans[0]?.name || "Starter",
    });
    setShowCreateModal(true);
    setError("");
    setNotice("");
  };

  const handleCreateLicense = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setError("");
    setNotice("");
    try {
      const res = await apiClient.post("/v1/super-admin/licenses", {
        organizationId: form.organizationId || null,
        tenantId: form.tenantId || null,
        company: form.company,
        assignedAdminId: form.assignedAdminId || null,
        assignedAdminEmail: form.assignedAdminEmail || null,
        assignedAdminName: form.assignedAdminName || null,
        planName: form.planName,
        licenseType: form.licenseType,
        allowedEmployeeCount: Number(form.allowedEmployeeCount) || 50,
        allowedModules: form.allowedModules,
        validityDays: Number(form.validityDays) || 365,
        status: form.status,
      });
      setShowCreateModal(false);
      setNotice(`License ${res?.data?.id || ""} generated successfully.`);
      await loadData();
    } catch (err) {
      setError(err?.message || "Failed to generate license.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleUpdateLicense = async (e) => {
    e.preventDefault();
    if (!editingLicense) return;
    setSubmitting(true);
    setError("");
    try {
      await apiClient.patch(`/v1/super-admin/licenses/${editingLicense.id}`, {
        licenseType: form.licenseType,
        allowedEmployeeCount: Number(form.allowedEmployeeCount),
        allowedModules: form.allowedModules,
        validityDays: Number(form.validityDays),
        status: form.status,
        planName: form.planName,
      });
      setEditingLicense(null);
      setNotice(`License ${editingLicense.id} updated.`);
      await loadData();
    } catch (err) {
      setError(err?.message || "Failed to update license.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleAssignLicense = async (e) => {
    e.preventDefault();
    if (!assigningLicense) return;
    setSubmitting(true);
    setError("");
    try {
      await apiClient.post(`/v1/super-admin/licenses/${assigningLicense.id}/assign`, {
        organizationId: form.organizationId || null,
        tenantId: form.tenantId || null,
        company: form.company || null,
        assignedAdminId: form.assignedAdminId || null,
        assignedAdminEmail: form.assignedAdminEmail || null,
        assignedAdminName: form.assignedAdminName || null,
        allowedEmployeeCount: Number(form.allowedEmployeeCount) || undefined,
        allowedModules: form.allowedModules,
        validityDays: Number(form.validityDays) || undefined,
      });
      setAssigningLicense(null);
      setNotice(`License ${assigningLicense.id} assigned to ${form.company || form.assignedAdminName}.`);
      await loadData();
    } catch (err) {
      setError(err?.message || "Failed to assign license.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleStatus = async (lic) => {
    const nextStatus = lic.status === "Active" ? "Inactive" : "Active";
    try {
      await apiClient.patch(`/v1/super-admin/licenses/${lic.id}`, { status: nextStatus });
      setNotice(`License ${lic.id} marked ${nextStatus}.`);
      await loadData();
    } catch (err) {
      setError(err?.message || "Failed to update license status.");
    }
  };

  const handleRevoke = async (lic) => {
    const reason = window.prompt(`Enter revocation reason for ${lic.id}:`, "Revoked by Super Admin");
    if (reason === null) return;
    try {
      await apiClient.post(`/v1/super-admin/licenses/${lic.id}/revoke`, { reason });
      setNotice(`License ${lic.id} revoked.`);
      await loadData();
    } catch (err) {
      setError(err?.message || "Failed to revoke license.");
    }
  };

  const handleCopyKey = (lic) => {
    if (!lic.licenseKey) return;
    navigator.clipboard?.writeText(lic.licenseKey);
    setCopiedId(lic.id);
    setTimeout(() => setCopiedId(""), 2000);
  };

  return (
    <div className="space-y-5 p-1">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold m-0" style={{ color: "var(--text-primary)" }}>
            License Management
          </h1>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={loadData}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold border cursor-pointer"
            style={{
              backgroundColor: "var(--card-bg)",
              borderColor: "var(--border-color)",
              color: "var(--text-primary)",
            }}
          >
            <RefreshCw size={14} />
            Refresh
          </button>
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer"
            style={{
              backgroundColor: "var(--accent-color)",
              color: "#ffffff",
              border: "1px solid var(--accent-color)",
            }}
          >
            <Plus size={14} />
            Generate License
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
        {[
          { label: "Total Licenses", value: kpis.total },
          { label: "Active", value: kpis.active },
          { label: "Assigned", value: kpis.assigned },
          { label: "Consumed", value: kpis.consumed },
          { label: "Revoked", value: kpis.revoked },
        ].map((item) => (
          <div
            key={item.label}
            className="rounded-xl border p-4"
            style={{
              backgroundColor: "var(--card-bg)",
              borderColor: "var(--border-color)",
            }}
          >
            <div className="text-xs font-medium" style={{ color: "var(--text-secondary)" }}>
              {item.label}
            </div>
            <div className="text-2xl font-bold mt-1" style={{ color: "var(--text-primary)" }}>
              {item.value}
            </div>
          </div>
        ))}
      </div>

      {notice && (
        <div
          className="px-4 py-2.5 rounded-lg border text-xs font-medium flex items-center gap-2"
          style={{
            backgroundColor: "var(--accent-soft)",
            borderColor: "var(--accent-color)",
            color: "var(--accent-color)",
          }}
        >
          <Check size={14} />
          <span>{notice}</span>
        </div>
      )}

      {error && (
        <div
          className="px-4 py-2.5 rounded-lg border text-xs font-medium"
          style={{
            backgroundColor: "rgba(220, 38, 38, 0.1)",
            borderColor: "var(--bad, #dc2626)",
            color: "var(--bad, #dc2626)",
          }}
        >
          {error}
        </div>
      )}

      {/* Search & Filter Bar */}
      <div
        className="rounded-xl border p-3.5 flex flex-wrap items-center justify-between gap-3"
        style={{ backgroundColor: "var(--card-bg)", borderColor: "var(--border-color)" }}
      >
        <div className="relative flex-1 min-w-[220px]">
          <Search
            size={15}
            className="absolute left-3 top-1/2 -translate-y-1/2"
            style={{ color: "var(--text-secondary)" }}
          />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by license ID, company, admin, or type..."
            className="w-full pl-9 pr-3 py-2 rounded-lg border text-xs"
            style={{
              backgroundColor: "var(--input-bg)",
              borderColor: "var(--border-color)",
              color: "var(--text-primary)",
            }}
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-3 py-2 rounded-lg border text-xs"
          style={{
            backgroundColor: "var(--input-bg)",
            borderColor: "var(--border-color)",
            color: "var(--text-primary)",
          }}
        >
          <option value="All">All Statuses</option>
          <option value="Active">Active</option>
          <option value="Inactive">Inactive</option>
          <option value="Assigned">Assigned</option>
          <option value="Consumed">Consumed</option>
          <option value="Revoked">Revoked</option>
          <option value="Expired">Expired</option>
        </select>
      </div>

      {/* License Table */}
      <div
        className="rounded-xl border overflow-x-auto"
        style={{ backgroundColor: "var(--card-bg)", borderColor: "var(--border-color)" }}
      >
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="border-b" style={{ borderColor: "var(--border-color)", backgroundColor: "var(--surface-bg)" }}>
              <th className="p-3 font-semibold">License ID & Key</th>
              <th className="p-3 font-semibold">Company / Admin</th>
              <th className="p-3 font-semibold">Type & Limits</th>
              <th className="p-3 font-semibold">Validity</th>
              <th className="p-3 font-semibold">Status</th>
              <th className="p-3 font-semibold">Subscription</th>
              <th className="p-3 font-semibold text-right">Actions</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={7} className="p-6 text-center" style={{ color: "var(--text-secondary)" }}>
                  Loading licenses...
                </td>
              </tr>
            ) : filteredLicenses.length === 0 ? (
              <tr>
                <td colSpan={7} className="p-6 text-center" style={{ color: "var(--text-secondary)" }}>
                  No licenses found. Click &ldquo;Generate License&rdquo; to create one.
                </td>
              </tr>
            ) : (
              filteredLicenses.map((lic) => {
                const isRevealed = Boolean(revealedIds[lic.id]);
                return (
                  <tr key={lic.id} className="border-b" style={{ borderColor: "var(--border-color)" }}>
                    <td className="p-3 align-top">
                      <div className="font-semibold" style={{ color: "var(--text-primary)" }}>
                        {lic.id}
                      </div>
                      <div className="flex items-center gap-1.5 mt-1 font-mono text-[11px]" style={{ color: "var(--text-secondary)" }}>
                        <span>{isRevealed ? lic.licenseKey : lic.maskedKey}</span>
                        <button
                          type="button"
                          title={isRevealed ? "Hide key" : "Show key"}
                          onClick={() => setRevealedIds((p) => ({ ...p, [lic.id]: !p[lic.id] }))}
                          className="p-1 rounded hover:opacity-80 cursor-pointer"
                        >
                          {isRevealed ? <EyeOff size={12} /> : <Eye size={12} />}
                        </button>
                        <button
                          type="button"
                          title="Copy key"
                          onClick={() => handleCopyKey(lic)}
                          className="p-1 rounded hover:opacity-80 cursor-pointer"
                        >
                          {copiedId === lic.id ? <Check size={12} style={{ color: "var(--accent-color)" }} /> : <Copy size={12} />}
                        </button>
                      </div>
                    </td>
                    <td className="p-3 align-top">
                      <div className="font-semibold" style={{ color: "var(--text-primary)" }}>
                        {lic.company}
                      </div>
                      <div className="text-[11px] mt-0.5" style={{ color: "var(--text-secondary)" }}>
                        {lic.assignedAdminName || lic.assignedAdminEmail || "Unassigned Admin"}
                      </div>
                    </td>
                    <td className="p-3 align-top">
                      <div className="font-medium" style={{ color: "var(--text-primary)" }}>
                        {lic.licenseType} · {lic.allowedEmployeeCount} Employees
                      </div>
                      <div className="text-[11px] mt-0.5" style={{ color: "var(--text-secondary)" }}>
                        {(lic.allowedModules || []).length} modules
                      </div>
                    </td>
                    <td className="p-3 align-top">
                      <div style={{ color: "var(--text-primary)" }}>
                        {lic.issuedAt} → {lic.expiresAt || "No expiry"}
                      </div>
                      {lic.remainingDays !== null && (
                        <div className="text-[11px] mt-0.5" style={{ color: "var(--text-secondary)" }}>
                          {lic.remainingDays} days remaining
                        </div>
                      )}
                    </td>
                    <td className="p-3 align-top">
                      <span
                        className="inline-flex px-2 py-0.5 rounded-full text-[11px] font-semibold"
                        style={{
                          backgroundColor: lic.status === "Active" ? "var(--accent-soft)" : "var(--surface-bg)",
                          color: lic.status === "Active" ? "var(--accent-color)" : "var(--text-secondary)",
                          border: "1px solid var(--border-color)",
                        }}
                      >
                        {lic.status} · {lic.assignmentStatus}
                      </span>
                    </td>
                    <td className="p-3 align-top">
                      <div style={{ color: "var(--text-primary)" }}>{lic.subscriptionStatus}</div>
                      <div className="text-[11px]" style={{ color: "var(--text-secondary)" }}>
                        Payment: {lic.paymentStatus}
                      </div>
                    </td>
                    <td className="p-3 align-top text-right">
                      <div className="inline-flex items-center gap-1.5">
                        {lic.status !== "Revoked" && lic.assignmentStatus !== "Consumed" && (
                          <button
                            type="button"
                            title="Assign to Organization / Admin"
                            onClick={() => {
                              setForm({
                                ...INITIAL_FORM,
                                organizationId: lic.organizationId || organizations[0]?.id || "",
                                tenantId: lic.tenantId || "",
                                company: lic.company || "",
                                assignedAdminId: lic.assignedAdminId || "",
                                assignedAdminEmail: lic.assignedAdminEmail || "",
                                assignedAdminName: lic.assignedAdminName || "",
                                allowedEmployeeCount: lic.allowedEmployeeCount || 50,
                                allowedModules: lic.allowedModules || [],
                                validityDays: lic.validityDays || 365,
                              });
                              setAssigningLicense(lic);
                            }}
                            className="p-1.5 rounded-lg border cursor-pointer"
                            style={{ borderColor: "var(--border-color)", color: "var(--text-primary)" }}
                          >
                            <UserCheck size={13} />
                          </button>
                        )}
                        {lic.status !== "Revoked" && (
                          <>
                            <button
                              type="button"
                              title="Edit License"
                              onClick={() => {
                                setForm({
                                  ...INITIAL_FORM,
                                  planName: lic.planName,
                                  licenseType: lic.licenseType,
                                  allowedEmployeeCount: lic.allowedEmployeeCount,
                                  allowedModules: lic.allowedModules || [],
                                  validityDays: lic.validityDays || 365,
                                  status: lic.status === "Expired" ? "Active" : lic.status,
                                });
                                setEditingLicense(lic);
                              }}
                              className="p-1.5 rounded-lg border cursor-pointer"
                              style={{ borderColor: "var(--border-color)", color: "var(--text-primary)" }}
                            >
                              <Pencil size={13} />
                            </button>
                            <button
                              type="button"
                              title={lic.status === "Active" ? "Deactivate" : "Activate"}
                              onClick={() => handleToggleStatus(lic)}
                              className="p-1.5 rounded-lg border cursor-pointer"
                              style={{ borderColor: "var(--border-color)", color: "var(--accent-color)" }}
                            >
                              <ShieldCheck size={13} />
                            </button>
                            <button
                              type="button"
                              title="Revoke License"
                              onClick={() => handleRevoke(lic)}
                              className="p-1.5 rounded-lg border cursor-pointer"
                              style={{ borderColor: "var(--border-color)", color: "#dc2626" }}
                            >
                              <Ban size={13} />
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Create / Edit / Assign Modal */}
      {(showCreateModal || editingLicense || assigningLicense) && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div
            className="w-full max-w-xl rounded-2xl border p-5 max-h-[90vh] overflow-y-auto"
            style={{
              backgroundColor: "var(--card-bg)",
              borderColor: "var(--border-color)",
              color: "var(--text-primary)",
            }}
          >
            <div className="flex items-center justify-between pb-3 mb-4 border-b" style={{ borderColor: "var(--border-color)" }}>
              <div className="flex items-center gap-2">
                <KeyRound size={16} style={{ color: "var(--accent-color)" }} />
                <h2 className="text-base font-bold m-0">
                  {showCreateModal
                    ? "Generate New License"
                    : assigningLicense
                      ? `Assign License ${assigningLicense.id}`
                      : `Edit License ${editingLicense.id}`}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => {
                  setShowCreateModal(false);
                  setEditingLicense(null);
                  setAssigningLicense(null);
                }}
                className="p-1 rounded-lg cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <form
              onSubmit={
                showCreateModal
                  ? handleCreateLicense
                  : assigningLicense
                    ? handleAssignLicense
                    : handleUpdateLicense
              }
              className="space-y-3.5 text-xs"
            >
              {(showCreateModal || assigningLicense) && (
                <>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div>
                      <label className="block font-semibold mb-1">Organization</label>
                      <select
                        value={form.organizationId}
                        onChange={(e) => handleSelectOrg(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg border"
                        style={{
                          backgroundColor: "var(--input-bg)",
                          borderColor: "var(--border-color)",
                          color: "var(--text-primary)",
                        }}
                      >
                        <option value="">Select Organization</option>
                        {organizations.map((org) => (
                          <option key={org.id} value={org.id}>
                            {org.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block font-semibold mb-1">Company Name</label>
                      <input
                        type="text"
                        required
                        value={form.company}
                        onChange={(e) => setForm((p) => ({ ...p, company: e.target.value }))}
                        className="w-full px-3 py-2 rounded-lg border"
                        style={{
                          backgroundColor: "var(--input-bg)",
                          borderColor: "var(--border-color)",
                          color: "var(--text-primary)",
                        }}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div>
                      <label className="block font-semibold mb-1">Assigned Company Admin</label>
                      <select
                        value={form.assignedAdminId}
                        onChange={(e) => handleSelectAdmin(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg border"
                        style={{
                          backgroundColor: "var(--input-bg)",
                          borderColor: "var(--border-color)",
                          color: "var(--text-primary)",
                        }}
                      >
                        <option value="">Select Admin User</option>
                        {admins.map((adm) => (
                          <option key={adm.id} value={adm.id}>
                            {adm.name} ({adm.email})
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block font-semibold mb-1">Admin Email</label>
                      <input
                        type="email"
                        value={form.assignedAdminEmail}
                        onChange={(e) => setForm((p) => ({ ...p, assignedAdminEmail: e.target.value }))}
                        placeholder="admin@company.com"
                        className="w-full px-3 py-2 rounded-lg border"
                        style={{
                          backgroundColor: "var(--input-bg)",
                          borderColor: "var(--border-color)",
                          color: "var(--text-primary)",
                        }}
                      />
                    </div>
                  </div>
                </>
              )}

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold mb-1">License Type</label>
                  <select
                    value={form.licenseType}
                    onChange={(e) => setForm((p) => ({ ...p, licenseType: e.target.value }))}
                    className="w-full px-3 py-2 rounded-lg border"
                    style={{
                      backgroundColor: "var(--input-bg)",
                      borderColor: "var(--border-color)",
                      color: "var(--text-primary)",
                    }}
                  >
                    <option value="Trial">Trial</option>
                    <option value="Standard">Standard</option>
                    <option value="Enterprise">Enterprise</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">Employee Limit</label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={form.allowedEmployeeCount}
                    onChange={(e) => setForm((p) => ({ ...p, allowedEmployeeCount: e.target.value }))}
                    className="w-full px-3 py-2 rounded-lg border"
                    style={{
                      backgroundColor: "var(--input-bg)",
                      borderColor: "var(--border-color)",
                      color: "var(--text-primary)",
                    }}
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Validity (Days)</label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={form.validityDays}
                    onChange={(e) => setForm((p) => ({ ...p, validityDays: e.target.value }))}
                    className="w-full px-3 py-2 rounded-lg border"
                    style={{
                      backgroundColor: "var(--input-bg)",
                      borderColor: "var(--border-color)",
                      color: "var(--text-primary)",
                    }}
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold mb-1.5">Allowed Modules</label>
                <div className="flex flex-wrap gap-2">
                  {DEFAULT_MODULES.map((mod) => {
                    const checked = form.allowedModules.includes(mod);
                    return (
                      <button
                        key={mod}
                        type="button"
                        onClick={() => handleToggleModule(mod)}
                        className="px-2.5 py-1 rounded-full border text-[11px] font-medium cursor-pointer"
                        style={{
                          backgroundColor: checked ? "var(--accent-soft)" : "var(--surface-bg)",
                          borderColor: checked ? "var(--accent-color)" : "var(--border-color)",
                          color: checked ? "var(--accent-color)" : "var(--text-secondary)",
                        }}
                      >
                        {checked ? "✓ " : ""}{mod}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t" style={{ borderColor: "var(--border-color)" }}>
                <button
                  type="button"
                  onClick={() => {
                    setShowCreateModal(false);
                    setEditingLicense(null);
                    setAssigningLicense(null);
                  }}
                  className="px-3.5 py-2 rounded-lg border font-semibold cursor-pointer"
                  style={{ borderColor: "var(--border-color)", color: "var(--text-primary)" }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 rounded-lg font-semibold cursor-pointer"
                  style={{ backgroundColor: "var(--accent-color)", color: "#ffffff" }}
                >
                  {submitting
                    ? "Saving..."
                    : showCreateModal
                      ? "Generate License"
                      : assigningLicense
                        ? "Confirm Assignment"
                        : "Save Changes"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
