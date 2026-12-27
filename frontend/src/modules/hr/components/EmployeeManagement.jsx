import React, { useState, useEffect } from 'react';
import { Icon } from './Icon.jsx';
import { apiClient, getStoredToken } from '../../../api/index.js';
import { usePermissions } from '../../../auth/AuthContext.jsx';
import { subscribeLiveSync } from '../../../services/liveSync.js';
import { syncEmployeesFromApi } from '../services/employeeStore.js';

const INITIAL_EMPLOYEES = [
  {
    id: "NEX-101",
    name: "Aarav Sharma",
    email: "aarav@nexora.com",
    phone: "+91 98765 43210",
    role: "Frontend Lead",
    department: "Engineering",
    employmentType: "Full-Time",
    joinDate: "2024-03-15",
    status: "Active",
    manager: "Rohan Verma"
  },
  {
    id: "NEX-102",
    name: "Pooja Patel",
    email: "pooja@nexora.com",
    phone: "+91 98765 43211",
    role: "Full Stack Dev",
    department: "Engineering",
    employmentType: "Full-Time",
    joinDate: "2024-06-01",
    status: "Active",
    manager: "Aarav Sharma"
  },
  {
    id: "NEX-201",
    name: "Ananya Nair",
    email: "ananya@nexora.com",
    phone: "+91 98765 43212",
    role: "Product Manager",
    department: "Product & Design",
    employmentType: "Full-Time",
    joinDate: "2023-11-10",
    status: "Active",
    manager: "Vikram Rao"
  }
];

export function EmployeeManagement({ onTriggerToast }) {
  const [employees, setEmployees] = useState(() => {
    const token = getStoredToken();
    if (token && !token.startsWith('hrms-test-only:')) {
      return [];
    }
    try {
      const saved = localStorage.getItem('nexora_employees');
      return saved ? JSON.parse(saved) : INITIAL_EMPLOYEES;
    } catch {
      return INITIAL_EMPLOYEES;
    }
  });

  const { canPerformAction } = usePermissions();
  const canAddEmployee = canPerformAction('Employees', 'Add Employee');
  const canEditEmployee = canPerformAction('Employees', 'Edit Employee');
  const [filterDept, setFilterDept] = useState("All");
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [createdCredentials, setCreatedCredentials] = useState(null);

  const [formData, setFormData] = useState({
    id: "",
    name: "",
    email: "",
    phone: "",
    role: "",
    department: "Engineering",
    employmentType: "Full-Time",
    joinDate: "",
    status: "Active",
    manager: "",
    password: "Employee@123"
  });

  useEffect(() => {
    const token = getStoredToken();
    if (!token || token.startsWith('hrms-test-only:')) {
      localStorage.setItem('nexora_employees', JSON.stringify(employees));
    }
  }, [employees]);

  useEffect(() => {
    let active = true;
    const syncEmployees = () => {
      const token = getStoredToken();
      if (!token || token.startsWith('hrms-test-only:')) {
        try {
          const saved = localStorage.getItem('nexora_employees');
          if (active && saved) setEmployees(JSON.parse(saved));
        } catch {}
        return Promise.resolve();
      }
      return apiClient
        .get('/v1/employees')
        .then((res) => {
          if (!active || !Array.isArray(res?.data)) return;
          const mapped = res.data.map((e) => ({
            id: e.id,
            name: e.name,
            email: e.work_email || e.email || '',
            phone: e.phone || e.profile?.mobile || '',
            role: e.designation || e.role || 'Employee',
            department: e.department || 'Engineering',
            employmentType: e.profile?.type || 'Full-Time',
            joinDate: e.joining_date || '',
            status: e.is_active === 0 ? 'Inactive' : (e.profile?.status || 'Active'),
            manager: e.profile?.mgr || '',
          }));
          setEmployees(mapped);
          localStorage.setItem('nexora_employees', JSON.stringify(mapped));
        })
        .catch(() => {});
    };

    syncEmployees();
    const unsub = subscribeLiveSync(['employees', 'departments', 'state'], syncEmployees);
    return () => {
      active = false;
      unsub();
    };
  }, []);

  const handleOpenAdd = () => {
    setEditingId(null);
    setFormData({
      id: `NEX-${Math.floor(100 + Math.random() * 900)}`,
      name: "",
      email: "",
      phone: "",
      role: "",
      department: "Engineering",
      employmentType: "Full-Time",
      joinDate: new Date().toISOString().split('T')[0],
      status: "Active",
      manager: "",
      password: "Employee@123"
    });
    setIsModalOpen(true);
  };

  const handleOpenEdit = (emp) => {
    setEditingId(emp.id);
    setFormData(emp);
    setIsModalOpen(true);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!formData.name.trim() || !formData.email.trim()) return;
    const token = getStoredToken();
    if (token && !token.startsWith('hrms-test-only:')) {
      try {
        if (editingId) {
          await apiClient.patch(`/v1/employees/${encodeURIComponent(editingId)}`, {
            name: formData.name.trim(),
            department: formData.department,
            designation: formData.role.trim(),
            phone: formData.phone || undefined,
            joiningDate: formData.joinDate || undefined,
            isActive: formData.status === 'Inactive' ? 0 : 1,
            profile: {
              type: formData.employmentType,
              mgr: formData.manager,
              status: formData.status,
            },
          });
        } else {
          const initialPassword = (formData.password || "").trim() || "Employee@123";
          const cleanEmail = formData.email.trim().toLowerCase();
          const createRes = await apiClient.post('/v1/employees', {
            id: formData.id.trim().toUpperCase(),
            name: formData.name.trim(),
            workEmail: cleanEmail,
            department: formData.department,
            designation: formData.role.trim(),
            role: 'EMPLOYEE',
            phone: formData.phone || undefined,
            joiningDate: formData.joinDate || undefined,
            password: initialPassword,
            sendCredentialsEmail: true,
            loginUrl: `${window.location.origin}/login`,
            profile: {
              type: formData.employmentType,
              mgr: formData.manager,
              status: formData.status,
            },
          });
          syncEmployeesFromApi().catch(() => { });
          setCreatedCredentials({
            id: formData.id.trim().toUpperCase(),
            name: formData.name.trim(),
            email: cleanEmail,
            password: initialPassword,
            emailSent: Boolean(createRes?.emailSent),
            mailtoUrl: createRes?.mailtoUrl || "",
            emailMessage: createRes?.emailMessage || "",
          });
          onTriggerToast?.(
            createRes?.emailSent
              ? `Created ${formData.name} & emailed login credentials to ${cleanEmail}.`
              : `Created ${formData.name} in PostgreSQL.`
          );
        }
        if (editingId) {
          syncEmployeesFromApi().catch(() => { });
          onTriggerToast?.(`Updated ${formData.name} in PostgreSQL.`);
        }
      } catch (err) {
        onTriggerToast?.(err?.message || 'Unable to save employee to PostgreSQL.');
        return;
      }
    }

    if (editingId) {
      setEmployees(prev => prev.map(emp => emp.id === editingId ? formData : emp));
    } else {
      setEmployees(prev => [formData, ...prev]);
    }
    setIsModalOpen(false);
  };

  const filteredEmployees = employees.filter(emp => {
    const matchesDept = filterDept === "All" || emp.department === filterDept;
    return matchesDept;
  });

  return (
    <div className="hr-admin-page flex flex-col gap-4 w-full min-w-0">
      <div className="hr-admin-toolbar">
        {canAddEmployee && (
          <button
            type="button"
            onClick={handleOpenAdd}
            className="bg-accent text-on-accent px-4 py-2.5 rounded-xl text-xs font-semibold shadow-sm hover:brightness-105 transition cursor-pointer flex items-center gap-2 whitespace-nowrap"
          >
            <Icon name="plus" className="w-4 h-4" />
            <span>Add New Employee</span>
          </button>
        )}
        <select
          value={filterDept}
          onChange={(e) => setFilterDept(e.target.value)}
          className="order-first w-full sm:w-52 bg-surface border border-line/60 rounded-xl px-3.5 py-2.5 text-xs font-medium text-ink focus:outline-none focus:border-accent shadow-xs cursor-pointer"
        >
          <option value="All">All Departments</option>
          <option value="Engineering">Engineering</option>
          <option value="Product & Design">Product & Design</option>
          <option value="HR & Operations">HR & Operations</option>
          <option value="Sales & Marketing">Sales & Marketing</option>
        </select>
      </div>

      {createdCredentials && (
        <div className="p-3.5 rounded-xl border border-emerald-500/40 bg-emerald-500/10 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div>
            <strong className="text-good block">
              Employee Account Created —{" "}
              {createdCredentials.emailSent
                ? `Credentials Emailed to ${createdCredentials.email}`
                : "Ready to Login"}
            </strong>
            <span className="text-ink">
              {createdCredentials.name} · ID: <strong>{createdCredentials.id}</strong> · Email: <strong>{createdCredentials.email}</strong> · Password: <strong>{createdCredentials.password}</strong>
            </span>
            {!createdCredentials.emailSent && createdCredentials.emailMessage && (
              <span className="block text-[11px] text-muted mt-0.5">{createdCredentials.emailMessage}</span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {!createdCredentials.emailSent && createdCredentials.mailtoUrl && (
              <a
                href={createdCredentials.mailtoUrl}
                className="px-3 py-1 rounded-lg bg-accent text-on-accent font-semibold cursor-pointer"
              >
                Send Credentials via Mail App ↗
              </a>
            )}
            <button type="button" onClick={() => setCreatedCredentials(null)} className="px-2.5 py-1 rounded-lg bg-surface2 border border-line text-muted hover:text-ink cursor-pointer">Dismiss</button>
          </div>
        </div>
      )}

      {/* Employee Records Table (Minimalist Elevation Card) */}
      <div className="glass-card !p-0 rounded-2xl overflow-x-auto w-full">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="text-muted uppercase text-[11px] tracking-wider bg-surface2/60">
              <th className="px-5 py-3.5 font-semibold">Employee Info</th>
              <th className="px-5 py-3.5 font-semibold">Employment Details</th>
              <th className="px-5 py-3.5 font-semibold">Reporting Manager</th>
              <th className="px-5 py-3.5 font-semibold">Status</th>
              <th className="px-5 py-3.5 font-semibold text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="text-xs">
            {filteredEmployees.length > 0 ? (
              filteredEmployees.map((emp) => (
                <tr key={emp.id} className="hover:bg-surface2/45 transition-colors">
                  <td className="px-5 py-4">
                    <span className="font-semibold text-[13px] text-ink block">{emp.name}</span>
                    <span className="text-xs text-muted mt-0.5 block">{emp.id} · {emp.email}</span>
                  </td>
                  <td className="px-5 py-4">
                    <span className="font-medium text-ink block">{emp.role} ({emp.department})</span>
                    <span className="text-xs text-muted mt-0.5 block">{emp.employmentType} · Joined {emp.joinDate || 'N/A'}</span>
                  </td>
                  <td className="px-5 py-4 font-medium text-ink/90">
                    {emp.manager || <span className="text-muted/60 italic">Not Assigned</span>}
                  </td>
                  <td className="px-5 py-4">
                    <span className={`inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-semibold leading-none ${emp.status === 'Active' ? 'bg-good/10 text-good' : 'bg-warn/12 text-warn'
                      }`}>
                      {emp.status}
                    </span>
                  </td>
                  <td className="px-5 py-4 text-right">
                    {canEditEmployee ? (
                      <button
                        type="button"
                        onClick={() => handleOpenEdit(emp)}
                        className="bg-surface2/80 hover:bg-accent hover:text-on-accent text-ink px-3.5 py-1.5 rounded-xl text-xs font-medium transition cursor-pointer"
                      >
                        Edit Record
                      </button>
                    ) : (
                      <span className="text-xs text-muted">View only</span>
                    )}
                  </td>
                </tr>
              ))
            ) : (
              <tr>
                <td colSpan="5" className="p-10 text-center text-muted text-xs">
                  No employee records in this department.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Create / Update Employee Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 bg-slate-950/45 backdrop-blur-[2px] z-[9999] flex items-center justify-center p-4">
          <div className="glass-card hr-admin-modal !p-0 rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden animate-in zoom-in-95 duration-150">
            <div className="bg-surface border-b border-line/45 px-6 py-4 flex justify-between items-center">
              <h3 className="font-semibold text-base text-ink font-display tracking-tight">
                {editingId ? `Update Employee Record (${editingId})` : "Create New Employee Record"}
              </h3>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="w-8 h-8 rounded-xl bg-surface2/80 text-muted hover:text-ink text-lg font-medium cursor-pointer flex items-center justify-center"
              >
                ×
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-5 space-y-4 max-h-[75vh] overflow-y-auto">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-muted mb-1">Employee ID</label>
                  <input
                    type="text"
                    disabled={!!editingId}
                    value={formData.id}
                    onChange={(e) => setFormData({ ...formData, id: e.target.value })}
                    className="w-full bg-surface2/80 border border-line rounded-xl px-3 py-2 text-xs text-ink opacity-70"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-muted mb-1">Full Name *</label>
                  <input
                    type="text"
                    required
                    value={formData.name}
                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                    placeholder="e.g. Kiran Kumar"
                    className="w-full bg-surface2 border border-line rounded-xl px-3 py-2 text-xs text-ink focus:outline-none focus:border-accent"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-muted mb-1">Work Email *</label>
                  <input
                    type="email"
                    required
                    value={formData.email}
                    onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                    placeholder="kiran@nexora.com"
                    className="w-full bg-surface2 border border-line rounded-xl px-3 py-2 text-xs text-ink focus:outline-none focus:border-accent"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-muted mb-1">Phone Number</label>
                  <input
                    type="text"
                    value={formData.phone}
                    onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                    placeholder="+91 98765 00000"
                    className="w-full bg-surface2 border border-line rounded-xl px-3 py-2 text-xs text-ink focus:outline-none focus:border-accent"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-muted mb-1">Role / Designation *</label>
                  <input
                    type="text"
                    required
                    value={formData.role}
                    onChange={(e) => setFormData({ ...formData, role: e.target.value })}
                    placeholder="e.g. Software Engineer"
                    className="w-full bg-surface2 border border-line rounded-xl px-3 py-2 text-xs text-ink focus:outline-none focus:border-accent"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-muted mb-1">Department</label>
                  <select
                    value={formData.department}
                    onChange={(e) => setFormData({ ...formData, department: e.target.value })}
                    className="w-full bg-surface2 border border-line rounded-xl px-3 py-2 text-xs text-ink focus:outline-none focus:border-accent cursor-pointer"
                  >
                    <option value="Engineering">Engineering</option>
                    <option value="Product & Design">Product & Design</option>
                    <option value="HR & Operations">HR & Operations</option>
                    <option value="Sales & Marketing">Sales & Marketing</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-muted mb-1">Employment Type</label>
                  <select
                    value={formData.employmentType}
                    onChange={(e) => setFormData({ ...formData, employmentType: e.target.value })}
                    className="w-full bg-surface2 border border-line rounded-xl px-3 py-2 text-xs text-ink focus:outline-none focus:border-accent cursor-pointer"
                  >
                    <option value="Full-Time">Full-Time</option>
                    <option value="Contract">Contract</option>
                    <option value="Intern">Intern</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-muted mb-1">Joining Date</label>
                  <input
                    type="date"
                    value={formData.joinDate}
                    onChange={(e) => setFormData({ ...formData, joinDate: e.target.value })}
                    className="w-full bg-surface2 border border-line rounded-xl px-3 py-2 text-xs text-ink focus:outline-none focus:border-accent"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-muted mb-1">Reporting Manager</label>
                  <select
                    value={formData.manager}
                    onChange={(e) => setFormData({ ...formData, manager: e.target.value })}
                    className="w-full bg-surface2 border border-line rounded-xl px-3 py-2 text-xs text-ink focus:outline-none focus:border-accent cursor-pointer"
                  >
                    <option value="">-- Select Manager --</option>
                    {employees
                      .filter(e => e.id !== formData.id)
                      .map(e => (
                        <option key={e.id} value={e.name}>
                          {e.name} ({e.role})
                        </option>
                      ))}
                    <option value="Rohan Verma">Rohan Verma (Engineering Head)</option>
                    <option value="Vikram Rao">Vikram Rao (Design Head)</option>
                    <option value="Kavita Desai">Kavita Desai (HR Manager)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-muted mb-1">Employment Status</label>
                  <select
                    value={formData.status}
                    onChange={(e) => setFormData({ ...formData, status: e.target.value })}
                    className="w-full bg-surface2 border border-line rounded-xl px-3 py-2 text-xs text-ink focus:outline-none focus:border-accent cursor-pointer"
                  >
                    <option value="Active">Active</option>
                    <option value="On Probation">On Probation</option>
                    <option value="Inactive">Inactive</option>
                  </select>
                </div>
              </div>

              {!editingId && (
                <div>
                  <label className="block text-[11px] font-semibold text-muted mb-1">Initial Login Password *</label>
                  <input
                    type="text"
                    required
                    value={formData.password ?? "Employee@123"}
                    onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                    className="w-full bg-surface2 border border-line rounded-xl px-3 py-2 text-xs text-ink focus:outline-none focus:border-accent"
                  />
                  <span className="block text-[10.5px] text-muted mt-1">
                    Credentials are automatically sent to the employee&apos;s email when the record is created.
                  </span>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-4 border-t border-line">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="bg-surface2 text-ink px-4 py-2 rounded-xl text-xs font-semibold hover:bg-surface2/80 transition border border-line cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="bg-accent text-on-accent px-4 py-2 rounded-xl text-xs font-semibold hover:brightness-105 transition shadow-md cursor-pointer"
                >
                  {editingId ? "Save Changes" : "Create Record"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}