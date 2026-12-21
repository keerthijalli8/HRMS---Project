import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowLeft, Building2, ChevronRight, Download, Eye, Pencil, RefreshCw, Search, Trash2, UserCheck, Users, X } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { apiClient, hasBackendSession } from "../../../api/index.js";
import { deleteDepartmentInApi, fetchDepartmentHierarchy, getFallbackDepartmentHierarchy, saveDepartment } from "../services/departmentHierarchy";
import { downloadCsv } from "../utils/downloadCsv";
import { subscribeLiveSync } from "../../../services/liveSync.js";
import "../style/Department.css";

const PAGE_SIZE = 8;

const ROLE_OPTIONS = [
  { value: "MANAGER", label: "Manager" },
  { value: "TEAM_LEAD", label: "Team Lead (TL)" },
  { value: "HR", label: "HR" },
  { value: "HR_ADMIN", label: "HR Admin" },
  { value: "EMPLOYEE", label: "Employee" },
  { value: "ADMIN", label: "Admin" },
  { value: "IT_ADMIN", label: "IT Admin" },
];

function classifyRoleBucket(role) {
  const normalized = String(role || "EMPLOYEE").trim().toUpperCase();
  if (normalized === "MANAGER") return "managers";
  if (normalized === "TEAM_LEAD") return "teamLeads";
  if (normalized === "HR" || normalized === "HR_ADMIN") return "hr";
  if (normalized === "EMPLOYEE") return "employees";
  return "other";
}

function formatRoleLabel(role) {
  const normalized = String(role || "EMPLOYEE").trim().toUpperCase();
  const found = ROLE_OPTIONS.find((item) => item.value === normalized);
  return found ? found.label : normalized || "Employee";
}

export default function Departments() {
  const navigate = useNavigate();
  const [dataset, setDataset] = useState(() => getFallbackDepartmentHierarchy());
  const [search] = useState("");
  const [status, setStatus] = useState("All");
  const [page, setPage] = useState(1);
  const [editingDepartment, setEditingDepartment] = useState(null);
  const [savingDepartment, setSavingDepartment] = useState(false);

  // Selected department details & employees state
  const [selectedDeptKey, setSelectedDeptKey] = useState(null);
  const [deptDetail, setDeptDetail] = useState(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [detailError, setDetailError] = useState("");
  const [empSearch, setEmpSearch] = useState("");
  const [empRoleFilter, setEmpRoleFilter] = useState("All");
  const [officeLocations, setOfficeLocations] = useState([]);
  const [viewingEmployee, setViewingEmployee] = useState(null);
  const [editingEmployee, setEditingEmployee] = useState(null);
  const [savingEmployee, setSavingEmployee] = useState(false);
  const [employeeSaveError, setEmployeeSaveError] = useState("");
  const [employeeSaveNotice, setEmployeeSaveNotice] = useState("");

  const reloadDepartments = useCallback(
    () =>
      fetchDepartmentHierarchy()
        .then((data) => setDataset(data))
        .catch((requestError) => {
          console.error("Unable to load departments from backend.", requestError);
        }),
    []
  );

  const loadDepartmentDetail = useCallback(async (deptKey) => {
    if (!deptKey) return;
    setLoadingDetail(true);
    setDetailError("");
    try {
      const res = await apiClient.get(`/v1/departments/${encodeURIComponent(deptKey)}`);
      setDeptDetail(res?.data || null);
    } catch (err) {
      setDetailError(err?.message || "Unable to load department employees from database.");
      setDeptDetail(null);
    } finally {
      setLoadingDetail(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const syncDepts = () =>
      fetchDepartmentHierarchy()
        .then((data) => active && setDataset(data))
        .catch((requestError) => {
          if (!active) return;
          console.error("Unable to load departments from backend.", requestError);
        });
    syncDepts();
    if (hasBackendSession()) {
      apiClient
        .get("/v1/organization/locations")
        .then((res) => {
          if (active && Array.isArray(res?.data)) setOfficeLocations(res.data);
        })
        .catch(() => {});
    }
    const unsub = subscribeLiveSync(["departments", "employees", "state"], () => {
      syncDepts();
      if (selectedDeptKey) loadDepartmentDetail(selectedDeptKey);
    });
    return () => {
      active = false;
      unsub();
    };
  }, [selectedDeptKey, loadDepartmentDetail]);

  const managers = useMemo(
    () => (dataset.employees || []).filter((employee) => /manager|lead/i.test(String(employee.role || ""))),
    [dataset.employees]
  );

  const openDepartmentDetails = (department) => {
    const key = department.id || department.name;
    setSelectedDeptKey(key);
    setEmpSearch("");
    setEmpRoleFilter("All");
    setEmployeeSaveNotice("");
    loadDepartmentDetail(key);
  };

  const saveEditedDepartment = async (event) => {
    event.preventDefault();
    if (!editingDepartment?.name?.trim()) return;
    setSavingDepartment(true);
    try {
      await saveDepartment(editingDepartment);
      setEditingDepartment(null);
      await reloadDepartments();
      if (selectedDeptKey) await loadDepartmentDetail(selectedDeptKey);
    } finally {
      setSavingDepartment(false);
    }
  };

  const handleDeleteDepartment = async (event, department) => {
    event.stopPropagation();
    if (!window.confirm(`Delete department ${department.name}?`)) return;
    await deleteDepartmentInApi(department.id || department.name);
    if (String(selectedDeptKey) === String(department.id || department.name)) {
      setSelectedDeptKey(null);
      setDeptDetail(null);
    }
    setDataset((current) => ({
      ...current,
      departments: current.departments.filter((item) => String(item.id || item.name) !== String(department.id || department.name)),
    }));
  };

  const startEditEmployee = (emp) => {
    setEmployeeSaveError("");
    setEditingEmployee({
      id: emp.id,
      name: emp.name || "",
      designation: emp.designation || "",
      role: String(emp.role || "EMPLOYEE").toUpperCase(),
      department: emp.department || deptDetail?.name || "",
      location: emp.location || "",
      reportingManager: emp.reportingManager || "",
      workEmail: emp.workEmail || "",
      phone: emp.phone || "",
      status: emp.status || (emp.isActive === false ? "Inactive" : "Active"),
    });
  };

  const saveEditedEmployee = async (event) => {
    event.preventDefault();
    if (!editingEmployee?.id) return;
    setSavingEmployee(true);
    setEmployeeSaveError("");
    try {
      await apiClient.patch(`/v1/employees/${encodeURIComponent(editingEmployee.id)}`, {
        name: editingEmployee.name.trim(),
        workEmail: editingEmployee.workEmail.trim(),
        department: editingEmployee.department.trim(),
        designation: editingEmployee.designation.trim(),
        role: editingEmployee.role,
        phone: editingEmployee.phone.trim(),
        isActive: editingEmployee.status === "Active" ? 1 : 0,
        profile: {
          location: editingEmployee.location.trim(),
          reportingManager: editingEmployee.reportingManager.trim(),
        },
      });
      setEditingEmployee(null);
      setEmployeeSaveNotice("Employee record updated in database.");
      await Promise.all([reloadDepartments(), loadDepartmentDetail(selectedDeptKey)]);
      window.setTimeout(() => setEmployeeSaveNotice(""), 3000);
    } catch (err) {
      setEmployeeSaveError(err?.message || "Unable to save employee changes.");
    } finally {
      setSavingEmployee(false);
    }
  };

  const deptEmployees = useMemo(
    () => (Array.isArray(deptDetail?.employees) ? deptDetail.employees : []),
    [deptDetail]
  );

  const roleCounts = useMemo(() => {
    if (deptDetail?.roleCounts) return deptDetail.roleCounts;
    const counts = { managers: 0, teamLeads: 0, hr: 0, employees: 0, other: 0 };
    for (const emp of deptEmployees) {
      counts[classifyRoleBucket(emp.role)] += 1;
    }
    return counts;
  }, [deptDetail, deptEmployees]);

  const filteredDeptEmployees = useMemo(() => {
    const q = empSearch.trim().toLowerCase();
    return deptEmployees.filter((emp) => {
      const bucket = classifyRoleBucket(emp.role);
      const matchesRole = empRoleFilter === "All" || bucket === empRoleFilter;
      const matchesQuery =
        !q ||
        `${emp.id} ${emp.name} ${emp.designation} ${emp.role} ${emp.workEmail} ${emp.phone} ${emp.location} ${emp.reportingManager}`
          .toLowerCase()
          .includes(q);
      return matchesRole && matchesQuery;
    });
  }, [deptEmployees, empSearch, empRoleFilter]);

  const filteredDepartments = useMemo(() => dataset.departments.filter((department) => {
    const query = search.trim().toLowerCase();
    const matchesSearch = !query || `${department.name} ${department.manager?.name || ""}`.toLowerCase().includes(query);
    const matchesStatus = status === "All" || String(department.status).toLowerCase() === status.toLowerCase();
    return matchesSearch && matchesStatus;
  }), [dataset.departments, search, status]);

  const pages = Math.max(1, Math.ceil(filteredDepartments.length / PAGE_SIZE));
  const visibleDepartments = filteredDepartments.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const activeDepartments = dataset.departments.filter((department) => String(department.status).toLowerCase() === "active").length;

  const exportDepartments = () => downloadCsv(
    "department-records.csv",
    ["Department ID", "Department", "Manager", "Status", "Employees", "HR Members", "Team Leaders"],
    filteredDepartments.map((department) => [
      department.id || "",
      department.name,
      department.manager?.name || "Not assigned",
      department.status,
      department.employeeCount,
      department.hrCount,
      department.teamLeaderCount,
    ])
  );

  return (
    <div className="departments-page">
      <header className="departments-header">
        <div>
          <p>Organize teams, department managers, and workforce distribution.</p>
        </div>
        <div className="departments-header-actions">
          <button type="button" className="department-add-btn secondary" onClick={exportDepartments}>
            <Download size={14} /> Export CSV
          </button>
          <button type="button" className="department-add-btn" onClick={() => navigate("/admin/departments/add")}>
            <Building2 size={14} /> Add Department
          </button>
        </div>
      </header>

      <div className="department-stats">
        <Summary label="Total Departments" value={dataset.departments.length} icon={<Building2 size={18} />} />
        <Summary label="Active Departments" value={activeDepartments} icon={<Building2 size={18} />} />
      </div>

      {selectedDeptKey ? (
        <section className="department-content department-detail-panel">
          <div className="department-detail-topbar">
            <button
              type="button"
              className="department-add-btn secondary"
              onClick={() => {
                setSelectedDeptKey(null);
                setDeptDetail(null);
              }}
            >
              <ArrowLeft size={14} /> Back to Departments
            </button>
            <button
              type="button"
              className="department-add-btn secondary"
              onClick={() => loadDepartmentDetail(selectedDeptKey)}
              disabled={loadingDetail}
            >
              <RefreshCw size={14} /> Refresh
            </button>
          </div>

          {loadingDetail && !deptDetail ? (
            <div className="department-empty">Loading department employees from database...</div>
          ) : detailError ? (
            <div className="department-empty" role="alert">{detailError}</div>
          ) : deptDetail ? (
            <>
              <div className="department-detail-header">
                <div>
                  <h2>{deptDetail.name}</h2>
                  <p>
                    {deptDetail.code ? `Code: ${deptDetail.code} · ` : ""}
                    {deptDetail.description || "Department workforce and role breakdown"}
                  </p>
                </div>
                <span className={`department-status ${String(deptDetail.status).toLowerCase() === "active" ? "status-active" : "status-inactive"}`}>
                  {deptDetail.status}
                </span>
              </div>

              {employeeSaveNotice && <div className="department-save-notice">{employeeSaveNotice}</div>}

              <div className="department-role-summary-grid">
                {[
                  { key: "managers", label: "Managers", value: roleCounts.managers || 0 },
                  { key: "teamLeads", label: "Team Leads (TLs)", value: roleCounts.teamLeads || 0 },
                  { key: "hr", label: "HR", value: roleCounts.hr || 0 },
                  { key: "employees", label: "Employees", value: roleCounts.employees || 0 },
                  { key: "other", label: "Other Assigned Roles", value: roleCounts.other || 0 },
                ].map((item) => (
                  <button
                    type="button"
                    key={item.key}
                    className={`department-role-summary-card${empRoleFilter === item.key ? " is-active" : ""}`}
                    onClick={() => setEmpRoleFilter((curr) => (curr === item.key ? "All" : item.key))}
                  >
                    <span className="department-role-summary-icon"><UserCheck size={16} /></span>
                    <div>
                      <small>{item.label}</small>
                      <strong>{item.value}</strong>
                    </div>
                  </button>
                ))}
              </div>

              <div className="department-toolbar department-emp-toolbar">
                <div className="department-emp-search">
                  <Search size={15} />
                  <input
                    type="text"
                    placeholder="Search by ID, name, email, phone, location, manager..."
                    value={empSearch}
                    onChange={(event) => setEmpSearch(event.target.value)}
                    aria-label="Search department employees"
                  />
                </div>
                <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                  <select
                    className="department-filter-select"
                    value={empRoleFilter}
                    onChange={(event) => setEmpRoleFilter(event.target.value)}
                    aria-label="Filter employees by role"
                  >
                    <option value="All">All Roles ({deptEmployees.length})</option>
                    <option value="managers">Managers ({roleCounts.managers || 0})</option>
                    <option value="teamLeads">Team Leads ({roleCounts.teamLeads || 0})</option>
                    <option value="hr">HR ({roleCounts.hr || 0})</option>
                    <option value="employees">Employees ({roleCounts.employees || 0})</option>
                    <option value="other">Other Roles ({roleCounts.other || 0})</option>
                  </select>
                </div>
              </div>

              {filteredDeptEmployees.length ? (
                <div className="department-emp-table-wrap">
                  <table className="department-emp-table">
                    <thead>
                      <tr>
                        <th>Employee ID</th>
                        <th>Employee Name</th>
                        <th>Designation / Role</th>
                        <th>Email</th>
                        <th>Phone Number</th>
                        <th>Location</th>
                        <th>Employment Status</th>
                        <th>Reporting Manager</th>
                        <th>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredDeptEmployees.map((emp) => (
                        <tr key={emp.id}>
                          <td><span className="department-emp-id">{emp.id}</span></td>
                          <td><strong>{emp.name}</strong></td>
                          <td>
                            <div>{emp.designation || "Not assigned"}</div>
                            <small className="department-emp-role-tag">{formatRoleLabel(emp.role)}</small>
                          </td>
                          <td>{emp.workEmail || "—"}</td>
                          <td>{emp.phone || "—"}</td>
                          <td>{emp.location || "—"}</td>
                          <td>
                            <span className={`department-status ${emp.status === "Active" ? "status-active" : "status-inactive"}`}>
                              {emp.status}
                            </span>
                          </td>
                          <td>{emp.reportingManager || "Not assigned"}</td>
                          <td>
                            <div className="department-actions">
                              <button
                                type="button"
                                title="View employee"
                                aria-label={`View ${emp.name}`}
                                onClick={() => setViewingEmployee(emp)}
                              >
                                <Eye size={14} />
                              </button>
                              <button
                                type="button"
                                title="Edit employee"
                                aria-label={`Edit ${emp.name}`}
                                onClick={() => startEditEmployee(emp)}
                              >
                                <Pencil size={14} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="department-empty">No employees found in this department for the selected filter.</div>
              )}
            </>
          ) : null}
        </section>
      ) : (
        <section className="department-content">
          <div className="department-toolbar">
            <div><h3>Company Departments</h3></div>
            <select className="department-filter-select" value={status} onChange={(event) => { setStatus(event.target.value); setPage(1); }} aria-label="Filter department status">
              <option value="All">All statuses</option><option value="Active">Active</option><option value="Inactive">Inactive</option>
            </select>
          </div>

          {visibleDepartments.length ? (
            <div className="org-department-grid">
              {visibleDepartments.map((department) => (
                <article
                  className="org-department-list-card is-clickable"
                  key={department.id || department.name}
                  onClick={() => openDepartmentDetails(department)}
                >
                  <div className="org-department-heading">
                    <span className="org-dept-badge-icon"><Building2 size={17} /></span>
                    <div className="org-dept-title-wrap">
                      <strong>{department.name}</strong>
                      <small>{department.manager?.name || "Manager not assigned"}</small>
                    </div>
                    <ChevronRight size={16} className="org-dept-chevron" />
                  </div>
                  <div className="org-department-card-footer">
                    <span className={`department-status ${String(department.status).toLowerCase() === "active" ? "status-active" : "status-inactive"}`}>{department.status}</span>
                    <div className="department-actions" onClick={(event) => event.stopPropagation()}>
                      <button
                        type="button"
                        title="Edit department"
                        aria-label={`Edit ${department.name}`}
                        onClick={() => setEditingDepartment({
                          id: department.id,
                          name: department.name || "",
                          code: department.code || "",
                          description: department.description || "",
                          status: department.status || "Active",
                          managerId: department.managerId || department.manager?.id || "",
                        })}
                      >
                        <Pencil size={13} />
                      </button>
                      <button
                        type="button"
                        className="delete-action"
                        title="Delete department"
                        aria-label={`Delete ${department.name}`}
                        onClick={(event) => handleDeleteDepartment(event, department)}
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          ) : <div className="department-empty">No departments match the current filters.</div>}

          {pages > 1 && <div className="department-pagination"><button type="button" disabled={page === 1} onClick={() => setPage((current) => current - 1)}>Previous</button><span>Page {page} of {pages}</span><button type="button" disabled={page === pages} onClick={() => setPage((current) => current + 1)}>Next</button></div>}
        </section>
      )}

      {editingDepartment && (
        <div className="department-modal-overlay" onClick={() => setEditingDepartment(null)}>
          <div className="department-modal" role="dialog" aria-modal="true" onClick={(event) => event.stopPropagation()}>
            <div className="department-modal-header">
              <h2>Edit Department</h2>
              <button type="button" onClick={() => setEditingDepartment(null)} aria-label="Close modal">
                <X size={18} />
              </button>
            </div>
            <form onSubmit={saveEditedDepartment}>
              <label>Department Name</label>
              <input
                required
                value={editingDepartment.name}
                onChange={(event) => setEditingDepartment((current) => ({ ...current, name: event.target.value }))}
              />
              <label>Department Code</label>
              <input
                value={editingDepartment.code}
                onChange={(event) => setEditingDepartment((current) => ({ ...current, code: event.target.value }))}
              />
              <label>Department Manager</label>
              <select
                value={editingDepartment.managerId}
                onChange={(event) => setEditingDepartment((current) => ({ ...current, managerId: event.target.value }))}
              >
                <option value="">No manager assigned</option>
                {managers.map((manager) => (
                  <option key={manager.id} value={manager.id}>{manager.name} ({manager.id})</option>
                ))}
              </select>
              <label>Status</label>
              <select
                value={editingDepartment.status}
                onChange={(event) => setEditingDepartment((current) => ({ ...current, status: event.target.value }))}
              >
                <option value="Active">Active</option>
                <option value="Inactive">Inactive</option>
              </select>
              <label>Description</label>
              <input
                value={editingDepartment.description}
                onChange={(event) => setEditingDepartment((current) => ({ ...current, description: event.target.value }))}
              />
              <div className="department-form-actions">
                <button type="button" className="department-cancel-btn" onClick={() => setEditingDepartment(null)}>Cancel</button>
                <button type="submit" className="department-save-btn" disabled={savingDepartment}>
                  {savingDepartment ? "Saving..." : "Save Changes"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {viewingEmployee && (
        <div className="department-modal-overlay" onClick={() => setViewingEmployee(null)}>
          <div className="department-modal department-emp-modal" role="dialog" aria-modal="true" onClick={(event) => event.stopPropagation()}>
            <div className="department-modal-header">
              <h2>Employee Details</h2>
              <button type="button" onClick={() => setViewingEmployee(null)} aria-label="Close modal">
                <X size={18} />
              </button>
            </div>
            <div className="department-emp-view-grid">
              <div><small>Employee ID</small><strong>{viewingEmployee.id}</strong></div>
              <div><small>Employee Name</small><strong>{viewingEmployee.name}</strong></div>
              <div><small>Designation</small><strong>{viewingEmployee.designation || "—"}</strong></div>
              <div><small>Role</small><strong>{formatRoleLabel(viewingEmployee.role)}</strong></div>
              <div><small>Department</small><strong>{viewingEmployee.department || deptDetail?.name || "—"}</strong></div>
              <div><small>Email</small><strong>{viewingEmployee.workEmail || "—"}</strong></div>
              <div><small>Phone Number</small><strong>{viewingEmployee.phone || "—"}</strong></div>
              <div><small>Location</small><strong>{viewingEmployee.location || "—"}</strong></div>
              <div><small>Reporting Manager</small><strong>{viewingEmployee.reportingManager || "Not assigned"}</strong></div>
              <div><small>Employment Status</small><strong>{viewingEmployee.status}</strong></div>
            </div>
            <div className="department-form-actions">
              <button type="button" className="department-cancel-btn" onClick={() => setViewingEmployee(null)}>Close</button>
              <button
                type="button"
                className="department-save-btn"
                onClick={() => {
                  const target = viewingEmployee;
                  setViewingEmployee(null);
                  startEditEmployee(target);
                }}
              >
                Edit Employee
              </button>
            </div>
          </div>
        </div>
      )}

      {editingEmployee && (
        <div className="department-modal-overlay" onClick={() => setEditingEmployee(null)}>
          <div className="department-modal department-emp-modal" role="dialog" aria-modal="true" onClick={(event) => event.stopPropagation()}>
            <div className="department-modal-header">
              <h2>Edit Employee ({editingEmployee.id})</h2>
              <button type="button" onClick={() => setEditingEmployee(null)} aria-label="Close modal">
                <X size={18} />
              </button>
            </div>
            {employeeSaveError && <div className="department-error-banner" role="alert">{employeeSaveError}</div>}
            <form onSubmit={saveEditedEmployee}>
              <div className="department-emp-form-grid">
                <div>
                  <label>Employee Name</label>
                  <input
                    required
                    value={editingEmployee.name}
                    onChange={(event) => setEditingEmployee((curr) => ({ ...curr, name: event.target.value }))}
                  />
                </div>
                <div>
                  <label>Designation</label>
                  <input
                    required
                    value={editingEmployee.designation}
                    onChange={(event) => setEditingEmployee((curr) => ({ ...curr, designation: event.target.value }))}
                  />
                </div>
                <div>
                  <label>Role</label>
                  <select
                    value={editingEmployee.role}
                    onChange={(event) => setEditingEmployee((curr) => ({ ...curr, role: event.target.value }))}
                  >
                    {ROLE_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>{opt.label}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label>Department</label>
                  <select
                    value={editingEmployee.department}
                    onChange={(event) => setEditingEmployee((curr) => ({ ...curr, department: event.target.value }))}
                  >
                    {(dataset.departments || []).map((dept) => (
                      <option key={dept.id || dept.name} value={dept.name}>{dept.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label>Location</label>
                  <input
                    list="dept-office-locations"
                    value={editingEmployee.location}
                    onChange={(event) => setEditingEmployee((curr) => ({ ...curr, location: event.target.value }))}
                    placeholder="Enter or select location"
                  />
                  <datalist id="dept-office-locations">
                    {officeLocations.map((loc) => (
                      <option key={loc.id || loc.name} value={loc.name} />
                    ))}
                  </datalist>
                </div>
                <div>
                  <label>Reporting Manager</label>
                  <input
                    list="dept-reporting-managers"
                    value={editingEmployee.reportingManager}
                    onChange={(event) => setEditingEmployee((curr) => ({ ...curr, reportingManager: event.target.value }))}
                    placeholder="Enter or select reporting manager"
                  />
                  <datalist id="dept-reporting-managers">
                    {managers.map((mgr) => (
                      <option key={mgr.id} value={mgr.name} />
                    ))}
                  </datalist>
                </div>
                <div>
                  <label>Email</label>
                  <input
                    type="email"
                    required
                    value={editingEmployee.workEmail}
                    onChange={(event) => setEditingEmployee((curr) => ({ ...curr, workEmail: event.target.value }))}
                  />
                </div>
                <div>
                  <label>Phone Number</label>
                  <input
                    value={editingEmployee.phone}
                    onChange={(event) => setEditingEmployee((curr) => ({ ...curr, phone: event.target.value }))}
                  />
                </div>
                <div>
                  <label>Employment Status</label>
                  <select
                    value={editingEmployee.status}
                    onChange={(event) => setEditingEmployee((curr) => ({ ...curr, status: event.target.value }))}
                  >
                    <option value="Active">Active</option>
                    <option value="Inactive">Inactive</option>
                  </select>
                </div>
              </div>
              <div className="department-form-actions">
                <button type="button" className="department-cancel-btn" onClick={() => setEditingEmployee(null)}>Cancel</button>
                <button type="submit" className="department-save-btn" disabled={savingEmployee}>
                  {savingEmployee ? "Saving..." : "Save Employee"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

function Summary({ label, value, icon, onClick }) {
  return <button type="button" className="department-stat-card department-stat-clickable" onClick={onClick}><div className="department-stat-icon">{icon}</div><div><p>{label}</p><h2>{value}</h2><span>View records</span></div></button>;
}
