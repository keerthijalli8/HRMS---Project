import { useEffect, useMemo, useState } from "react";
import { Building2, ChevronRight, Download, Pencil, Trash2, Users, X } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { deleteDepartmentInApi, fetchDepartmentHierarchy, getFallbackDepartmentHierarchy, saveDepartment } from "../services/departmentHierarchy";
import { downloadCsv } from "../utils/downloadCsv";
import { subscribeLiveSync } from "../../../services/liveSync.js";
import "../style/Department.css";

const PAGE_SIZE = 8;

export default function Departments() {
  const navigate = useNavigate();
  // Render the local department snapshot immediately while the latest data loads in the background.
  const [dataset, setDataset] = useState(() => getFallbackDepartmentHierarchy());
  const [search] = useState("");
  const [status, setStatus] = useState("All");
  const [page, setPage] = useState(1);
  const [editingDepartment, setEditingDepartment] = useState(null);
  const [savingDepartment, setSavingDepartment] = useState(false);

  const reloadDepartments = () =>
    fetchDepartmentHierarchy()
      .then((data) => setDataset(data))
      .catch((requestError) => {
        console.error("Unable to load departments from Supabase.", requestError);
      });

  useEffect(() => {
    let active = true;
    const syncDepts = () =>
      fetchDepartmentHierarchy()
        .then((data) => active && setDataset(data))
        .catch((requestError) => {
          if (!active) return;
          console.error("Unable to load departments from Supabase.", requestError);
        });
    syncDepts();
    const unsub = subscribeLiveSync(["departments", "employees", "state"], syncDepts);
    return () => {
      active = false;
      unsub();
    };
  }, []);

  const managers = useMemo(
    () => (dataset.employees || []).filter((employee) => String(employee.role || "").toLowerCase().includes("manager")),
    [dataset.employees]
  );

  const saveEditedDepartment = async (event) => {
    event.preventDefault();
    if (!editingDepartment?.name?.trim()) return;
    setSavingDepartment(true);
    try {
      await saveDepartment(editingDepartment);
      setEditingDepartment(null);
      await reloadDepartments();
    } finally {
      setSavingDepartment(false);
    }
  };

  const handleDeleteDepartment = async (event, department) => {
    event.stopPropagation();
    if (!window.confirm(`Delete department ${department.name}?`)) return;
    await deleteDepartmentInApi(department.id || department.name);
    setDataset((current) => ({
      ...current,
      departments: current.departments.filter((item) => String(item.id || item.name) !== String(department.id || department.name)),
    }));
  };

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
        <Summary label="Total Departments" value={dataset.departments.length} icon={<Building2 size={18} />} onClick={() => navigate("/admin/departments/records?filter=totalDepartments")} />
        <Summary label="Active Departments" value={activeDepartments} icon={<Building2 size={18} />} onClick={() => navigate("/admin/departments/records?filter=activeDepartments")} />
        <Summary label="Total Employees" value={dataset.employees.length} icon={<Users size={18} />} onClick={() => navigate("/admin/departments/records?filter=totalEmployees")} />
      </div>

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
                className="org-department-list-card"
                key={department.id || department.name}
                onClick={() => navigate(`/admin/departments/records?filter=department&departmentId=${encodeURIComponent(department.id || department.name)}`)}
              >
                <div className="org-department-heading">
                  <span className="org-dept-badge-icon"><Building2 size={17} /></span>
                  <div className="org-dept-title-wrap">
                    <strong>{department.name}</strong>
                    <small>{department.manager?.name || "Manager not assigned"}</small>
                  </div>
                  <ChevronRight size={16} className="org-dept-chevron" />
                </div>
                <div className="org-department-metrics">
                  <div><strong>{department.employeeCount}</strong><small>Employees</small></div>
                  <div><strong>{department.hrCount}</strong><small>HR</small></div>
                  <div><strong>{department.teamLeaderCount}</strong><small>Team Leads</small></div>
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
    </div>
  );
}

function Summary({ label, value, icon, onClick }) {
  return <button type="button" className="department-stat-card department-stat-clickable" onClick={onClick}><div className="department-stat-icon">{icon}</div><div><p>{label}</p><h2>{value}</h2><span>View records</span></div></button>;
}
