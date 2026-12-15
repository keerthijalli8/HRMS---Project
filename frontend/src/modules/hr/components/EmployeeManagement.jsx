import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Users,
  UserCheck,
  UserX,
  UserPlus,
  Search,
  Download,
  Eye,
  Pencil,
  Power,
  RotateCcw,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  X,
} from 'lucide-react';
import { apiClient, hasBackendSession } from '../../../api/index.js';
import { usePermissions } from '../../../auth/AuthContext.jsx';
import { subscribeLiveSync } from '../../../services/liveSync.js';
import { syncEmployeesFromApi } from '../services/employeeStore.js';
import { normalizeHrEmployee, isEmployeeActiveRecord } from '../services/hrDashboardService.js';
import {
  HrPageHeader,
  HrStatusBadge,
  HrEmptyState,
  HrErrorState,
  HrLoadingSkeleton,
  HrConfirmModal,
} from './enterprise/HrUi.jsx';

const SYSTEM_ROLES = [
  { value: 'EMPLOYEE', label: 'Employee' },
  { value: 'TEAM_LEAD', label: 'Team Lead' },
  { value: 'MANAGER', label: 'Manager' },
  { value: 'HR', label: 'HR' },
  { value: 'HR_ADMIN', label: 'HR Admin' },
];

function csvCell(val) {
  return `"${String(val ?? '').replace(/"/g, '""')}"`;
}

export function EmployeeManagement({ currentUser, onTriggerToast }) {
  const [searchParams, setSearchParams] = useSearchParams();
  const { canPerformAction } = usePermissions();

  const canAddEmployee = canPerformAction('Employees', 'Add Employee');
  const canEditEmployee = canPerformAction('Employees', 'Edit Employee');
  const canDeleteEmployee = canPerformAction('Employees', 'Delete Employee');
  const canExportEmployee = canPerformAction('Employees', 'Export Employee Data');

  const [employees, setEmployees] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Filters, search, sort & pagination
  const [searchQuery, setSearchQuery] = useState('');
  const [filterDept, setFilterDept] = useState('All');
  const [filterDesignation, setFilterDesignation] = useState('All');
  const [filterStatus, setFilterStatus] = useState(() => searchParams.get('status') || 'All');
  const [sortField, setSortField] = useState('name');
  const [sortDir, setSortDir] = useState('asc');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  // Modals
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingEmployee, setEditingEmployee] = useState(null);
  const [viewingEmployee, setViewingEmployee] = useState(null);
  const [toggleTarget, setToggleTarget] = useState(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  const [formData, setFormData] = useState({
    id: '',
    name: '',
    email: '',
    phone: '',
    designation: '',
    department: 'Engineering',
    role: 'EMPLOYEE',
    employmentType: 'Full-Time',
    workMode: 'office',
    joiningDate: new Date().toISOString().slice(0, 10),
    dob: '',
    gender: '',
    status: 'Active',
    manager: '',
    location: 'Hyderabad',
  });

  const hasLoadedRef = useRef(false);
  const requestSeqRef = useRef(0);
  const lastSnapshotRef = useRef('');

  const loadDirectory = useCallback(async ({ silent = false } = {}) => {
    const seq = ++requestSeqRef.current;
    if (!hasBackendSession()) {
      if (lastSnapshotRef.current !== 'empty') {
        lastSnapshotRef.current = 'empty';
        setEmployees([]);
        setDepartments([]);
      }
      hasLoadedRef.current = true;
      setLoading(false);
      return;
    }
    if (!silent && !hasLoadedRef.current) {
      setLoading(true);
    }
    setError('');
    try {
      const [empRes, deptRes] = await Promise.all([
        apiClient.get('/v1/employees?includeInactive=true'),
        apiClient.get('/v1/departments').catch(() => ({ data: [] })),
      ]);
      if (seq !== requestSeqRef.current) return;
      const rawEmps = Array.isArray(empRes?.data) ? empRes.data : [];
      const nextEmployees = rawEmps.map(normalizeHrEmployee);
      const nextDepartments = Array.isArray(deptRes?.data) ? deptRes.data : [];
      const snapshot = JSON.stringify({ employees: nextEmployees, departments: nextDepartments });
      if (snapshot !== lastSnapshotRef.current) {
        lastSnapshotRef.current = snapshot;
        setEmployees(nextEmployees);
        setDepartments(nextDepartments);
      }
      hasLoadedRef.current = true;
    } catch (err) {
      if (seq !== requestSeqRef.current) return;
      if (!silent || !hasLoadedRef.current) {
        setError(err?.message || 'Failed to load employee directory from PostgreSQL.');
      }
    } finally {
      if (seq === requestSeqRef.current) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    loadDirectory();
    const unsub = subscribeLiveSync(
      ['employees', 'departments'],
      () => loadDirectory({ silent: true }),
      { pollIntervalMs: 0, triggerOnFocus: false, debounceMs: 400 }
    );
    return unsub;
  }, [loadDirectory]);

  useEffect(() => {
    const wantsNew = searchParams.get('action') === 'new' && canAddEmployee;
    const statusParam = searchParams.get('status');
    if (wantsNew) {
      handleOpenAdd();
      const next = new URLSearchParams(searchParams);
      next.delete('action');
      setSearchParams(next, { replace: true });
    }
    if (statusParam) {
      setFilterStatus((prev) => (prev === statusParam ? prev : statusParam));
    }
  }, [searchParams, canAddEmployee]);

  const deptOptions = useMemo(() => {
    const names = new Set(departments.map((d) => d.name).filter(Boolean));
    employees.forEach((e) => {
      if (e.department) names.add(e.department);
    });
    return ['All', ...Array.from(names).sort()];
  }, [departments, employees]);

  const designationOptions = useMemo(() => {
    const set = new Set(employees.map((e) => e.designation).filter(Boolean));
    return ['All', ...Array.from(set).sort()];
  }, [employees]);

  const summary = useMemo(() => {
    const total = employees.length;
    const active = employees.filter(isEmployeeActiveRecord).length;
    const inactive = Math.max(total - active, 0);
    return { total, active, inactive };
  }, [employees]);

  const filteredAndSorted = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = employees.filter((emp) => {
      if (filterDept !== 'All' && emp.department !== filterDept) return false;
      if (filterDesignation !== 'All' && emp.designation !== filterDesignation) return false;
      if (filterStatus !== 'All') {
        if (filterStatus === 'Active' && !isEmployeeActiveRecord(emp)) return false;
        else if (filterStatus === 'Inactive' && isEmployeeActiveRecord(emp)) return false;
        else if (
          filterStatus !== 'Active' &&
          filterStatus !== 'Inactive' &&
          String(emp.status || '').toLowerCase() !== filterStatus.toLowerCase()
        ) {
          return false;
        }
      }
      if (q) {
        const hay = `${emp.id} ${emp.name} ${emp.email} ${emp.department} ${emp.designation} ${emp.manager}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    list.sort((a, b) => {
      const va = String(a[sortField] || '').toLowerCase();
      const vb = String(b[sortField] || '').toLowerCase();
      const cmp = va.localeCompare(vb);
      return sortDir === 'asc' ? cmp : -cmp;
    });
    return list;
  }, [employees, searchQuery, filterDept, filterDesignation, filterStatus, sortField, sortDir]);

  const totalPages = Math.max(1, Math.ceil(filteredAndSorted.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paginatedRows = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return filteredAndSorted.slice(start, start + pageSize);
  }, [filteredAndSorted, safePage, pageSize]);

  useEffect(() => {
    setPage(1);
  }, [searchQuery, filterDept, filterDesignation, filterStatus, pageSize]);

  const toggleSort = (field) => {
    if (sortField === field) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDir('asc');
    }
  };

  function handleOpenAdd() {
    setEditingEmployee(null);
    setFormError('');
    setFormData({
      id: '',
      name: '',
      email: '',
      phone: '',
      designation: '',
      department: deptOptions.find((d) => d !== 'All') || 'Engineering',
      role: 'EMPLOYEE',
      employmentType: 'Full-Time',
      workMode: 'office',
      joiningDate: new Date().toISOString().slice(0, 10),
      dob: '',
      gender: '',
      status: 'Active',
      manager: '',
      location: 'Hyderabad',
    });
    setIsFormOpen(true);
  }

  function handleOpenEdit(emp) {
    setEditingEmployee(emp);
    setFormError('');
    setFormData({
      id: emp.id,
      name: emp.name || '',
      email: emp.email || '',
      phone: emp.profile?.mobile || emp.phone || '',
      designation: emp.designation || '',
      department: emp.department || 'Engineering',
      role: emp.role || 'EMPLOYEE',
      employmentType: emp.employmentType || 'Full-Time',
      workMode: emp.workMode || 'office',
      joiningDate: emp.joiningDate || '',
      dob: emp.dob || '',
      gender: emp.gender || '',
      status: emp.isActive ? emp.status || 'Active' : 'Inactive',
      manager: emp.manager || '',
      location: emp.location || 'Hyderabad',
    });
    setIsFormOpen(true);
  }

  async function handleFormSubmit(e) {
    e.preventDefault();
    setFormError('');

    const cleanName = formData.name.trim();
    const cleanEmail = formData.email.trim().toLowerCase();
    const cleanDesignation = formData.designation.trim();

    if (cleanName.length < 2) {
      setFormError('Full name must be at least 2 characters.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setFormError('Please enter a valid work email address.');
      return;
    }
    if (!cleanDesignation) {
      setFormError('Designation is required.');
      return;
    }

    setSaving(true);
    try {
      const profilePayload = {
        type: formData.employmentType,
        mgr: formData.manager.trim(),
        status: formData.status,
        location: formData.location.trim(),
        dob: formData.dob || undefined,
        gender: formData.gender || undefined,
        mobile: formData.phone.trim() || undefined,
      };

      if (editingEmployee) {
        await apiClient.patch(`/v1/employees/${encodeURIComponent(editingEmployee.id)}`, {
          name: cleanName,
          department: formData.department,
          designation: cleanDesignation,
          role: formData.role,
          phone: formData.phone.trim() || undefined,
          workMode: formData.workMode,
          joiningDate: formData.joiningDate || undefined,
          isActive: formData.status === 'Inactive' ? 0 : 1,
          profile: profilePayload,
        });
        onTriggerToast?.(`Updated ${cleanName} (${editingEmployee.id}).`);
      } else {
        await apiClient.post('/v1/employees', {
          id: formData.id.trim() ? formData.id.trim().toUpperCase() : undefined,
          name: cleanName,
          workEmail: cleanEmail,
          department: formData.department,
          designation: cleanDesignation,
          role: formData.role,
          phone: formData.phone.trim() || undefined,
          workMode: formData.workMode,
          joiningDate: formData.joiningDate || undefined,
          profile: profilePayload,
        });
        onTriggerToast?.(`Created employee ${cleanName}.`);
      }

      setIsFormOpen(false);
      await loadDirectory({ silent: true });
      syncEmployeesFromApi().catch(() => {});
    } catch (err) {
      setFormError(err?.message || 'Unable to save employee record.');
    } finally {
      setSaving(false);
    }
  }

  async function handleConfirmToggleStatus() {
    if (!toggleTarget) return;
    const isCurrentlyActive = isEmployeeActiveRecord(toggleTarget);
    setSaving(true);
    try {
      if (isCurrentlyActive) {
        await apiClient.delete(`/v1/employees/${encodeURIComponent(toggleTarget.id)}`);
        onTriggerToast?.(`Deactivated ${toggleTarget.name} (${toggleTarget.id}).`);
      } else {
        await apiClient.patch(`/v1/employees/${encodeURIComponent(toggleTarget.id)}`, {
          isActive: 1,
          profile: { status: 'Active' },
        });
        onTriggerToast?.(`Reactivated ${toggleTarget.name} (${toggleTarget.id}).`);
      }
      setToggleTarget(null);
      await loadDirectory();
      syncEmployeesFromApi().catch(() => {});
    } catch (err) {
      onTriggerToast?.(err?.message || 'Unable to update employee status.');
    } finally {
      setSaving(false);
    }
  }

  function handleExportCsv() {
    if (!filteredAndSorted.length) {
      onTriggerToast?.('No matching employees to export.');
      return;
    }
    const headers = [
      'Employee ID',
      'Name',
      'Work Email',
      'Department',
      'Designation',
      'Role',
      'Employment Type',
      'Work Mode',
      'Manager',
      'Joining Date',
      'Status',
    ];
    const rows = filteredAndSorted.map((e) =>
      [
        csvCell(e.id),
        csvCell(e.name),
        csvCell(e.email),
        csvCell(e.department),
        csvCell(e.designation),
        csvCell(e.role),
        csvCell(e.employmentType),
        csvCell(e.workMode),
        csvCell(e.manager),
        csvCell(e.joiningDate),
        csvCell(isEmployeeActiveRecord(e) ? e.status || 'Active' : 'Inactive'),
      ].join(',')
    );
    const csv = [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `hr_employees_${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    onTriggerToast?.(`Exported ${filteredAndSorted.length} employee records to CSV.`);
  }

  return (
    <div className="w-full min-w-0 flex flex-col gap-4 text-left">
      <HrPageHeader
        eyebrow="People Management"
        title="Employee Directory"
        subtitle="Manage organizational staff profiles, employment status, and reporting structure"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {canExportEmployee && (
              <button
                type="button"
                onClick={handleExportCsv}
                className="h-9 px-3.5 rounded-lg bg-white border border-slate-300 text-slate-700 hover:bg-slate-50 text-xs font-semibold inline-flex items-center gap-1.5 transition cursor-pointer"
              >
                <Download className="w-3.5 h-3.5 text-slate-500" />
                <span>Export CSV</span>
              </button>
            )}
            {canAddEmployee && (
              <button
                type="button"
                onClick={handleOpenAdd}
                className="h-9 px-4 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition cursor-pointer shadow-sm"
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span>Add Employee</span>
              </button>
            )}
          </div>
        }
      />

      {/* Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="bg-white border border-slate-200 rounded-xl p-3.5 flex items-center justify-between shadow-sm">
          <div>
            <div className="text-[11px] font-semibold text-slate-500">Total Directory</div>
            <div className="text-xl font-bold text-slate-900 tabular-nums">{summary.total}</div>
          </div>
          <span className="w-9 h-9 rounded-lg bg-teal-50 text-teal-700 flex items-center justify-center">
            <Users className="w-4 h-4" />
          </span>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-3.5 flex items-center justify-between shadow-sm">
          <div>
            <div className="text-[11px] font-semibold text-slate-500">Active Employees</div>
            <div className="text-xl font-bold text-emerald-700 tabular-nums">{summary.active}</div>
          </div>
          <span className="w-9 h-9 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center">
            <UserCheck className="w-4 h-4" />
          </span>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-3.5 flex items-center justify-between shadow-sm">
          <div>
            <div className="text-[11px] font-semibold text-slate-500">Inactive / Exited</div>
            <div className="text-xl font-bold text-slate-700 tabular-nums">{summary.inactive}</div>
          </div>
          <span className="w-9 h-9 rounded-lg bg-slate-100 text-slate-600 flex items-center justify-center">
            <UserX className="w-4 h-4" />
          </span>
        </div>
      </div>

      {/* Filters Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-sm flex flex-wrap items-center gap-2.5">
        <div className="relative flex-1 min-w-[210px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by name, ID, email, or designation..."
            className="w-full h-9 pl-9 pr-3 rounded-lg border border-slate-300 bg-white text-xs text-slate-900 focus:border-teal-700 focus:outline-none"
          />
        </div>

        <select
          aria-label="Filter by Department"
          value={filterDept}
          onChange={(e) => setFilterDept(e.target.value)}
          className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-800 cursor-pointer"
        >
          {deptOptions.map((d) => (
            <option key={d} value={d}>
              {d === 'All' ? 'All Departments' : d}
            </option>
          ))}
        </select>

        <select
          aria-label="Filter by Designation"
          value={filterDesignation}
          onChange={(e) => setFilterDesignation(e.target.value)}
          className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-800 cursor-pointer"
        >
          {designationOptions.map((d) => (
            <option key={d} value={d}>
              {d === 'All' ? 'All Designations' : d}
            </option>
          ))}
        </select>

        <select
          aria-label="Filter by Employment Status"
          value={filterStatus}
          onChange={(e) => setFilterStatus(e.target.value)}
          className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-800 cursor-pointer"
        >
          <option value="All">All Statuses</option>
          <option value="Active">Active</option>
          <option value="On Probation">On Probation</option>
          <option value="Inactive">Inactive</option>
        </select>

        {(searchQuery || filterDept !== 'All' || filterDesignation !== 'All' || filterStatus !== 'All') && (
          <button
            type="button"
            onClick={() => {
              setSearchQuery('');
              setFilterDept('All');
              setFilterDesignation('All');
              setFilterStatus('All');
            }}
            className="h-9 px-3 rounded-lg border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
          >
            Reset
          </button>
        )}
      </div>

      {error && <HrErrorState message={error} onRetry={loadDirectory} />}

      {/* Directory Table */}
      <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
        {loading ? (
          <div className="p-5">
            <HrLoadingSkeleton rows={6} heightClass="h-10" />
          </div>
        ) : filteredAndSorted.length === 0 ? (
          <HrEmptyState
            icon={Users}
            title="No matching employees"
            description="Adjust your search or department/status filters, or add a new employee."
          />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase text-[10px] font-bold tracking-wider">
                    <th className="py-3 px-4">
                      <button type="button" onClick={() => toggleSort('name')} className="inline-flex items-center gap-1 hover:text-slate-900 cursor-pointer">
                        <span>Employee</span>
                        <ArrowUpDown className="w-3 h-3" />
                      </button>
                    </th>
                    <th className="py-3 px-4">
                      <button type="button" onClick={() => toggleSort('department')} className="inline-flex items-center gap-1 hover:text-slate-900 cursor-pointer">
                        <span>Department & Role</span>
                        <ArrowUpDown className="w-3 h-3" />
                      </button>
                    </th>
                    <th className="py-3 px-4">Manager & Work Mode</th>
                    <th className="py-3 px-4">
                      <button type="button" onClick={() => toggleSort('joiningDate')} className="inline-flex items-center gap-1 hover:text-slate-900 cursor-pointer">
                        <span>Joining Date</span>
                        <ArrowUpDown className="w-3 h-3" />
                      </button>
                    </th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {paginatedRows.map((emp) => {
                    const active = isEmployeeActiveRecord(emp);
                    const isSelf =
                      String(emp.id).toLowerCase() === String(currentUser?.employeeId || '').toLowerCase();
                    return (
                      <tr key={emp.id} className="hover:bg-slate-50/80 transition">
                        <td className="py-3 px-4">
                          <div className="font-semibold text-slate-900">{emp.name}</div>
                          <div className="text-[11px] text-slate-500">
                            {emp.id} · {emp.email}
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-medium text-slate-800">{emp.designation}</div>
                          <div className="text-[11px] text-slate-500">
                            {emp.department} · {emp.employmentType}
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          <div className="text-slate-800">{emp.manager || 'Not Assigned'}</div>
                          <div className="text-[11px] text-slate-400 capitalize">{emp.workMode || 'office'}</div>
                        </td>
                        <td className="py-3 px-4 text-slate-700 tabular-nums whitespace-nowrap">
                          {emp.joiningDate || '—'}
                        </td>
                        <td className="py-3 px-4">
                          <HrStatusBadge status={active ? emp.status || 'Active' : 'Inactive'} />
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              title="View profile"
                              onClick={() => setViewingEmployee(emp)}
                              className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 cursor-pointer"
                            >
                              <Eye className="w-3.5 h-3.5" />
                            </button>
                            {canEditEmployee && (
                              <button
                                type="button"
                                title="Edit employee"
                                onClick={() => handleOpenEdit(emp)}
                                className="p-1.5 rounded-lg border border-slate-200 text-teal-700 hover:bg-teal-50 cursor-pointer"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                            )}
                            {((active && canDeleteEmployee) || (!active && canEditEmployee)) && !isSelf && (
                              <button
                                type="button"
                                title={active ? 'Deactivate employee' : 'Reactivate employee'}
                                onClick={() => setToggleTarget(emp)}
                                className={`p-1.5 rounded-lg border cursor-pointer ${
                                  active
                                    ? 'border-rose-200 text-rose-600 hover:bg-rose-50'
                                    : 'border-emerald-200 text-emerald-600 hover:bg-emerald-50'
                                }`}
                              >
                                {active ? <Power className="w-3.5 h-3.5" /> : <RotateCcw className="w-3.5 h-3.5" />}
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Pagination Footer */}
            <div className="px-4 py-3 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600">
              <div>
                Showing{' '}
                <strong className="text-slate-900 tabular-nums">
                  {(safePage - 1) * pageSize + 1}–{Math.min(safePage * pageSize, filteredAndSorted.length)}
                </strong>{' '}
                of <strong className="text-slate-900 tabular-nums">{filteredAndSorted.length}</strong> employees
              </div>
              <div className="flex items-center gap-2">
                <select
                  aria-label="Rows per page"
                  value={pageSize}
                  onChange={(e) => setPageSize(Number(e.target.value))}
                  className="h-8 rounded-lg border border-slate-300 bg-white px-2 text-xs text-slate-700 cursor-pointer"
                >
                  <option value={10}>10 / page</option>
                  <option value={25}>25 / page</option>
                  <option value={50}>50 / page</option>
                </select>
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="h-8 px-2.5 rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-45 inline-flex items-center gap-1 cursor-pointer disabled:cursor-not-allowed"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  <span>Prev</span>
                </button>
                <span className="tabular-nums font-medium">
                  Page {safePage} / {totalPages}
                </span>
                <button
                  type="button"
                  disabled={safePage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="h-8 px-2.5 rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-45 inline-flex items-center gap-1 cursor-pointer disabled:cursor-not-allowed"
                >
                  <span>Next</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </>
        )}
      </div>

      {/* Add / Edit Employee Modal */}
      {isFormOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4" role="dialog" aria-modal="true">
          <div className="bg-white border border-slate-200 rounded-xl shadow-2xl w-full max-w-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  {editingEmployee ? `Edit Employee (${editingEmployee.id})` : 'Add New Employee'}
                </h3>
                <p className="text-xs text-slate-500">
                  Saves directly to PostgreSQL employee and user account tables
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsFormOpen(false)}
                className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleFormSubmit} className="p-5 space-y-4 max-h-[76vh] overflow-y-auto text-xs">
              {formError && (
                <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 font-medium">
                  {formError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Employee ID {editingEmployee ? '(Locked)' : '(Optional auto-ID)'}
                  </label>
                  <input
                    type="text"
                    disabled={Boolean(editingEmployee)}
                    value={formData.id}
                    onChange={(e) => setFormData({ ...formData, id: e.target.value })}
                    placeholder="EMP-2045"
                    className="w-full h-9 rounded-lg border border-slate-300 px-3 text-slate-900 disabled:bg-slate-100"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Full Name *</label>
                  <input
                    type="text"
                    required
                    value={formData.name}
                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                    placeholder="e.g. Ananya Sharma"
                    className="w-full h-9 rounded-lg border border-slate-300 px-3 text-slate-900"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Work Email *</label>
                  <input
                    type="email"
                    required
                    disabled={Boolean(editingEmployee)}
                    value={formData.email}
                    onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                    placeholder="name@company.in"
                    className="w-full h-9 rounded-lg border border-slate-300 px-3 text-slate-900 disabled:bg-slate-100"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Phone Number</label>
                  <input
                    type="text"
                    value={formData.phone}
                    onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                    placeholder="+91 98765 43210"
                    className="w-full h-9 rounded-lg border border-slate-300 px-3 text-slate-900"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Department *</label>
                  <select
                    value={formData.department}
                    onChange={(e) => setFormData({ ...formData, department: e.target.value })}
                    className="w-full h-9 rounded-lg border border-slate-300 px-2.5 text-slate-900"
                  >
                    {deptOptions
                      .filter((d) => d !== 'All')
                      .concat(['Product & Design', 'Sales & Marketing'])
                      .filter((v, idx, arr) => arr.indexOf(v) === idx)
                      .map((d) => (
                        <option key={d} value={d}>
                          {d}
                        </option>
                      ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Designation *</label>
                  <input
                    type="text"
                    required
                    value={formData.designation}
                    onChange={(e) => setFormData({ ...formData, designation: e.target.value })}
                    placeholder="Software Engineer"
                    className="w-full h-9 rounded-lg border border-slate-300 px-3 text-slate-900"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">System Role</label>
                  <select
                    value={formData.role}
                    onChange={(e) => setFormData({ ...formData, role: e.target.value })}
                    className="w-full h-9 rounded-lg border border-slate-300 px-2.5 text-slate-900"
                  >
                    {SYSTEM_ROLES.map((r) => (
                      <option key={r.value} value={r.value}>
                        {r.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Employment Type</label>
                  <select
                    value={formData.employmentType}
                    onChange={(e) => setFormData({ ...formData, employmentType: e.target.value })}
                    className="w-full h-9 rounded-lg border border-slate-300 px-2.5 text-slate-900"
                  >
                    <option value="Full-Time">Full-Time</option>
                    <option value="Part-Time">Part-Time</option>
                    <option value="Contract">Contract</option>
                    <option value="Intern">Intern</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Work Mode</label>
                  <select
                    value={formData.workMode}
                    onChange={(e) => setFormData({ ...formData, workMode: e.target.value })}
                    className="w-full h-9 rounded-lg border border-slate-300 px-2.5 text-slate-900"
                  >
                    <option value="office">Office</option>
                    <option value="hybrid">Hybrid</option>
                    <option value="remote">Remote</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Status</label>
                  <select
                    value={formData.status}
                    onChange={(e) => setFormData({ ...formData, status: e.target.value })}
                    className="w-full h-9 rounded-lg border border-slate-300 px-2.5 text-slate-900"
                  >
                    <option value="Active">Active</option>
                    <option value="On Probation">On Probation</option>
                    <option value="Inactive">Inactive</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Joining Date</label>
                  <input
                    type="date"
                    value={formData.joiningDate}
                    onChange={(e) => setFormData({ ...formData, joiningDate: e.target.value })}
                    className="w-full h-9 rounded-lg border border-slate-300 px-2.5 text-slate-900"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Date of Birth</label>
                  <input
                    type="date"
                    value={formData.dob}
                    onChange={(e) => setFormData({ ...formData, dob: e.target.value })}
                    className="w-full h-9 rounded-lg border border-slate-300 px-2.5 text-slate-900"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Gender</label>
                  <select
                    value={formData.gender}
                    onChange={(e) => setFormData({ ...formData, gender: e.target.value })}
                    className="w-full h-9 rounded-lg border border-slate-300 px-2.5 text-slate-900"
                  >
                    <option value="">Not specified</option>
                    <option value="Female">Female</option>
                    <option value="Male">Male</option>
                    <option value="Other">Other</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Location</label>
                  <input
                    type="text"
                    value={formData.location}
                    onChange={(e) => setFormData({ ...formData, location: e.target.value })}
                    className="w-full h-9 rounded-lg border border-slate-300 px-2.5 text-slate-900"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Reporting Manager</label>
                <input
                  type="text"
                  list="hr-manager-suggestions"
                  value={formData.manager}
                  onChange={(e) => setFormData({ ...formData, manager: e.target.value })}
                  placeholder="Select or type reporting manager name"
                  className="w-full h-9 rounded-lg border border-slate-300 px-3 text-slate-900"
                />
                <datalist id="hr-manager-suggestions">
                  {employees
                    .filter((e) => e.id !== formData.id && isEmployeeActiveRecord(e))
                    .map((e) => (
                      <option key={e.id} value={e.name} />
                    ))}
                </datalist>
              </div>

              <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => setIsFormOpen(false)}
                  className="h-9 px-4 rounded-lg bg-white border border-slate-300 text-slate-700 font-semibold hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="h-9 px-4 rounded-lg bg-teal-700 hover:bg-teal-800 text-white font-semibold disabled:opacity-60 cursor-pointer"
                >
                  {saving ? 'Saving…' : editingEmployee ? 'Save Changes' : 'Create Employee'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* View Details Modal */}
      {viewingEmployee && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4" role="dialog" aria-modal="true">
          <div className="bg-white border border-slate-200 rounded-xl shadow-2xl w-full max-w-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-slate-900">{viewingEmployee.name}</h3>
                <p className="text-xs text-slate-500">
                  {viewingEmployee.id} · {viewingEmployee.designation}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setViewingEmployee(null)}
                className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 grid grid-cols-2 gap-3 text-xs">
              {[
                ['Work Email', viewingEmployee.email],
                ['Department', viewingEmployee.department],
                ['Role', viewingEmployee.role],
                ['Employment Type', viewingEmployee.employmentType],
                ['Work Mode', viewingEmployee.workMode],
                ['Reporting Manager', viewingEmployee.manager || 'Not Assigned'],
                ['Joining Date', viewingEmployee.joiningDate || '—'],
                ['Date of Birth', viewingEmployee.dob || 'Not recorded'],
                ['Gender', viewingEmployee.gender || 'Not recorded'],
                ['Location', viewingEmployee.location || '—'],
              ].map(([k, v]) => (
                <div key={k} className="p-2.5 rounded-lg bg-slate-50 border border-slate-100">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">{k}</div>
                  <div className="font-semibold text-slate-900 mt-0.5 break-all">{v}</div>
                </div>
              ))}
            </div>
            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-100 flex justify-end gap-2">
              {canEditEmployee && (
                <button
                  type="button"
                  onClick={() => {
                    const target = viewingEmployee;
                    setViewingEmployee(null);
                    handleOpenEdit(target);
                  }}
                  className="h-9 px-4 rounded-lg bg-teal-700 text-white text-xs font-semibold hover:bg-teal-800 cursor-pointer"
                >
                  Edit Profile
                </button>
              )}
              <button
                type="button"
                onClick={() => setViewingEmployee(null)}
                className="h-9 px-4 rounded-lg bg-white border border-slate-300 text-slate-700 text-xs font-semibold hover:bg-slate-50 cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Activate / Deactivate Confirmation */}
      <HrConfirmModal
        isOpen={Boolean(toggleTarget)}
        title={isEmployeeActiveRecord(toggleTarget) ? 'Deactivate Employee' : 'Reactivate Employee'}
        description={
          toggleTarget
            ? isEmployeeActiveRecord(toggleTarget)
              ? `Deactivating ${toggleTarget.name} (${toggleTarget.id}) will mark the employee inactive and lock sign-in access.`
              : `Reactivating ${toggleTarget.name} (${toggleTarget.id}) will restore Active employee status.`
            : ''
        }
        confirmLabel={isEmployeeActiveRecord(toggleTarget) ? 'Deactivate' : 'Reactivate'}
        confirmTone={isEmployeeActiveRecord(toggleTarget) ? 'danger' : 'primary'}
        loading={saving}
        onConfirm={handleConfirmToggleStatus}
        onClose={() => setToggleTarget(null)}
      />
    </div>
  );
}
