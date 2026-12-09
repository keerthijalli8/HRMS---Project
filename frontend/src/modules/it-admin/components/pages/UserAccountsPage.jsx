import React, {
  useState,
  useMemo,
  useEffect,
} from 'react';

import { useStore } from '../../context/StoreContext';
import { Card } from '../shared/Card';
import { Button } from '../shared/Button';
import { StatusPill } from '../shared/StatusPill';
import { Avatar } from '../shared/Avatar';
import { EmptyState } from '../shared/EmptyState';
import { ConfirmDialog } from '../shared/ConfirmDialog';
import { EmployeeDetailDrawer } from '../shared/EmployeeDetailDrawer';
import { PageHeader } from '../shared/PageHeader';
import { MetricStrip } from '../shared/MetricStrip';
import { Pagination } from '../shared/Pagination';

import {
  IconSearch,
  IconPlus,
  IconUsers,
  IconCheck,
  IconShield,
  IconClock,
  IconX,
} from '../shared/Icons';

// ============================================================
// CONFIGURATION
// ============================================================

const STATUS_OPTIONS = [
  { value: 'active', label: 'Active' },
  { value: 'provisioning', label: 'Provisioning' },
  { value: 'suspended', label: 'Suspended' },
  { value: 'deactivated', label: 'Deactivated' },
];

const INPUT_CLASS = 'it-input';

const FILTER_CLASS = 'it-select';

const CELL_CLASS =
  'px-3 py-2.5 align-middle text-[13px]';

const HEADER_CLASS =
  'px-3 py-2.5 whitespace-nowrap text-left';

const KPI_TONES = {
  All: 'accent',
  active: 'good',
  provisioning: 'info',
  suspended: 'warn',
  deactivated: 'bad',
};

// ============================================================
// UTILITIES
// ============================================================

function normalize(value) {
  return String(value ?? '')
    .trim()
    .toLowerCase();
}

function isValidEmail(value) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(
    String(value || '').trim()
  );
}

function actionSucceeded(result) {
  return (
    result !== false &&
    result !== undefined &&
    result !== null
  );
}

function uniqueValues(values) {
  return [...new Set(
    values.filter(value =>
      String(value ?? '').trim()
    )
  )].sort((a, b) =>
    String(a).localeCompare(String(b))
  );
}

function getStatusLabel(status) {
  return STATUS_OPTIONS.find(
    item => item.value === status
  )?.label || status;
}

function compareValues(a, b, field) {
  if (field === 'employeeId') {
    return String(a.employeeId || '').localeCompare(
      String(b.employeeId || ''),
      undefined,
      {
        numeric: true,
        sensitivity: 'base',
      }
    );
  }

  if (field === 'deviceCount') {
    return (
      Number(a.deviceCount || 0) -
      Number(b.deviceCount || 0)
    );
  }

  return String(a[field] || '').localeCompare(
    String(b[field] || ''),
    undefined,
    {
      numeric: true,
      sensitivity: 'base',
    }
  );
}

// ============================================================
// REUSABLE COMPONENTS
// ============================================================

function EditField({
  label,
  value,
  onChange,
  type = 'text',
  options,
  required = false,
  disabled = false,
  readOnly = false,
}) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-[11px] uppercase font-semibold text-muted">
        {label}

        {required && (
          <span className="text-accent ml-1">*</span>
        )}
      </span>

      {options ? (
        <select
          value={value ?? ''}
          onChange={event =>
            onChange?.(event.target.value)
          }
          disabled={disabled}
          required={required}
          className={INPUT_CLASS}
        >
          {options.map(option => {
            const item =
              typeof option === 'string'
                ? {
                    value: option,
                    label: option,
                  }
                : option;

            return (
              <option
                key={item.value}
                value={item.value}
              >
                {item.label}
              </option>
            );
          })}
        </select>
      ) : (
        <input
          type={type}
          value={value ?? ''}
          onChange={event =>
            onChange?.(event.target.value)
          }
          required={required}
          disabled={disabled}
          readOnly={readOnly}
          className={`${INPUT_CLASS} ${
            readOnly ? 'opacity-70 cursor-default' : ''
          }`}
        />
      )}
    </label>
  );
}

// ============================================================
// USER ACCOUNTS PAGE
// ============================================================

export function UserAccountsPage() {
  const {
    users = [],
    roleProfiles = [],
    currentUser,

    setUserStatus,
    updateUser,
    deleteUser,

    setActiveDrawer,
    setDrawerPayload,

    hasPermission,
    showToast,
  } = useStore();

  // ==========================================================
  // PERMISSIONS
  // ==========================================================

  const canReadUsers =
    hasPermission('User Profiles', 'read');

  const canCreateUsers =
    hasPermission('User Profiles', 'write');

  const canUpdateUsers =
    hasPermission('User Profiles', 'update');

  const canDeleteUsers =
    hasPermission('User Profiles', 'delete');

  const canManageRoles =
    hasPermission('Role Administration', 'update');

  // ==========================================================
  // PAGE STATE
  // ==========================================================

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [deptFilter, setDeptFilter] = useState('All');
  const [locFilter, setLocFilter] = useState('All');
  const [roleFilter, setRoleFilter] = useState('All');
  const [sortField, setSortField] = useState('employeeId');
  const [sortAsc, setSortAsc] = useState(true);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const [editingUser, setEditingUser] = useState(null);
  const [editError, setEditError] = useState('');
  const [selectedEmployeeId, setSelectedEmployeeId] = useState(null);
  const [confirmation, setConfirmation] = useState(null);

  // ==========================================================
  // CURRENT ADMINISTRATOR PROTECTION
  // ==========================================================

  const isCurrentAdministrator = user => {
    if (!user || !currentUser) return false;

    return (
      user.id === currentUser.id ||
      Boolean(
        user.email &&
        currentUser.email &&
        normalize(user.email) ===
          normalize(currentUser.email)
      )
    );
  };

  // ==========================================================
  // DYNAMIC KPI COUNTS
  // ==========================================================

  const summary = useMemo(() => {
    return {
      All: users.length,
      active: users.filter(
        user => normalize(user.status) === 'active'
      ).length,
      provisioning: users.filter(
        user => normalize(user.status) === 'provisioning'
      ).length,
      suspended: users.filter(
        user => normalize(user.status) === 'suspended'
      ).length,
      deactivated: users.filter(
        user => normalize(user.status) === 'deactivated'
      ).length,
    };
  }, [users]);

  const kpiItems = [
    { status: 'All', label: 'Total Users', icon: IconUsers },
    { status: 'active', label: 'Active Accounts', icon: IconCheck },
    { status: 'provisioning', label: 'Provisioning', icon: IconClock },
    { status: 'suspended', label: 'Suspended', icon: IconShield },
    { status: 'deactivated', label: 'Deactivated', icon: IconX },
  ];

  // ==========================================================
  // DYNAMIC FILTER OPTIONS
  // ==========================================================

  const departments = useMemo(
    () => uniqueValues(users.map(user => user.department)),
    [users]
  );

  const locations = useMemo(
    () => uniqueValues(users.map(user => user.location)),
    [users]
  );

  const editDepartments = uniqueValues([
    ...departments,
    'Engineering',
    'Finance',
    'HR',
    'Sales',
    'Operations',
    'IT',
    'Administration',
  ]);

  const editLocations = uniqueValues([
    ...locations,
    'Bengaluru',
    'Mumbai',
    'Pune',
    'Hyderabad',
    'Gurugram',
    'Chennai',
    'Remote',
  ]);

  const roleNameMap = useMemo(
    () => Object.fromEntries(
      roleProfiles.map(profile => [profile.id, profile.name])
    ),
    [roleProfiles]
  );

  // ==========================================================
  // SEARCH, FILTERING & SORTING
  // ==========================================================

  const filteredUsers = useMemo(() => {
    const query = normalize(search);
    const searchWords = query.split(/\s+/).filter(Boolean);

    return users
      .filter(user => {
        const roleId = user.adminRoleId || 'ROLE-006';

        const searchableText = [
          user.id,
          user.employeeId,
          user.name,
          user.email,
          user.department,
          user.role,
          user.location,
          user.contactNumber,
          user.status,
          user.createdDate,
          user.joiningDate,
          roleNameMap[roleId],
        ]
          .map(normalize)
          .join(' ');

        const matchesSearch = searchWords.every(word =>
          searchableText.includes(word)
        );

        const matchesStatus =
          statusFilter === 'All' ||
          normalize(user.status) === statusFilter;

        const matchesDepartment =
          deptFilter === 'All' ||
          user.department === deptFilter;

        const matchesLocation =
          locFilter === 'All' ||
          user.location === locFilter;

        const matchesRole =
          roleFilter === 'All' ||
          roleId === roleFilter;

        return (
          matchesSearch &&
          matchesStatus &&
          matchesDepartment &&
          matchesLocation &&
          matchesRole
        );
      })
      .sort((a, b) => {
        const result = compareValues(a, b, sortField);
        return sortAsc ? result : -result;
      });
  }, [
    users,
    roleNameMap,
    search,
    statusFilter,
    deptFilter,
    locFilter,
    roleFilter,
    sortField,
    sortAsc,
  ]);

  // ==========================================================
  // PAGINATION
  // ==========================================================

  const totalPages = Math.max(
    1,
    Math.ceil(filteredUsers.length / pageSize)
  );

  const currentPage = Math.min(page, totalPages);
  const startIndex = (currentPage - 1) * pageSize;

  const paginatedUsers = filteredUsers.slice(
    startIndex,
    startIndex + pageSize
  );

  const firstVisible = filteredUsers.length ? startIndex + 1 : 0;
  const lastVisible = Math.min(startIndex + pageSize, filteredUsers.length);

  const pageNumbers = useMemo(() => {
    const start = Math.max(
      1,
      Math.min(currentPage - 2, totalPages - 4)
    );
    const end = Math.min(totalPages, start + 4);

    return Array.from(
      { length: end - start + 1 },
      (_, index) => start + index
    );
  }, [currentPage, totalPages]);

  useEffect(() => {
    setPage(1);
  }, [search, statusFilter, deptFilter, locFilter, roleFilter]);

  useEffect(() => {
    setPage(previous => Math.min(previous, totalPages));
  }, [totalPages]);

  // ==========================================================
  // FILTER ACTIONS
  // ==========================================================

  const handleStatusBadgeClick = status => {
    setStatusFilter(previous => (previous === status ? 'All' : status));
  };

  const resetFilters = () => {
    setSearch('');
    setStatusFilter('All');
    setDeptFilter('All');
    setLocFilter('All');
    setRoleFilter('All');
    setSortField('employeeId');
    setSortAsc(true);
    setPage(1);
  };

  const filtersApplied =
    Boolean(search.trim()) ||
    statusFilter !== 'All' ||
    deptFilter !== 'All' ||
    locFilter !== 'All' ||
    roleFilter !== 'All';

  const handleSort = field => {
    if (sortField === field) {
      setSortAsc(previous => !previous);
    } else {
      setSortField(field);
      setSortAsc(true);
    }
    setPage(1);
  };

  // ==========================================================
  // CREATE USER
  // ==========================================================

  const openProvisionDrawer = () => {
    if (!canCreateUsers) return;
    setDrawerPayload(null);
    setActiveDrawer('new_user');
  };

  // ==========================================================
  // EMPLOYEE PROFILE
  // ==========================================================

  const selectedEmployee = useMemo(
    () => users.find(user => user.id === selectedEmployeeId) || null,
    [users, selectedEmployeeId]
  );

  const openEmployeeProfile = user => {
    if (!canReadUsers || !user) return;
    setSelectedEmployeeId(user.id);
  };

  const closeEmployeeProfile = () => {
    setSelectedEmployeeId(null);
  };

  // ==========================================================
  // EDIT USER
  // ==========================================================

  const openEditUser = user => {
    if (!canUpdateUsers || !user) return;

    closeEmployeeProfile();
    setEditError('');

    setEditingUser({
      ...user,
      adminRoleId: user.adminRoleId || 'ROLE-006',
      contactNumber: user.contactNumber || '',
      createdDate: user.joiningDate || user.createdDate || '',
    });
  };

  const closeEditUser = () => {
    setEditingUser(null);
    setEditError('');
  };

  useEffect(() => {
    if (!editingUser || confirmation) return;

    const handleEscape = event => {
      if (event.key === 'Escape') {
        setEditingUser(null);
        setEditError('');
      }
    };

    window.addEventListener('keydown', handleEscape);
    return () => window.removeEventListener('keydown', handleEscape);
  }, [editingUser, confirmation]);

  const updateEditField = (field, value) => {
    setEditingUser(previous => ({
      ...previous,
      [field]: value,
    }));
    setEditError('');
  };

  const saveEditedUser = event => {
    event.preventDefault();
    if (!canUpdateUsers || !editingUser) return;

    const original = users.find(user => user.id === editingUser.id);
    if (!original) {
      setEditError('Employee account no longer exists.');
      return;
    }

    const name = String(editingUser.name || '').trim();
    const email = normalize(editingUser.email);
    const designation = String(editingUser.role || '').trim();
    const phone = String(editingUser.contactNumber || '').trim();

    if (!name) {
      setEditError('Full name is required.');
      return;
    }

    if (!isValidEmail(email)) {
      setEditError('Enter a valid work email address.');
      return;
    }

    if (
      users.some(user =>
        user.id !== editingUser.id &&
        normalize(user.email) === email
      )
    ) {
      setEditError('Another employee already uses this email address.');
      return;
    }

    if (!designation) {
      setEditError('Designation is required.');
      return;
    }

    if (phone && !/^[+\d][\d\s()-]{6,19}$/.test(phone)) {
      setEditError('Enter a valid contact number.');
      return;
    }

    const joiningDate = String(editingUser.createdDate || '').trim();
    if (joiningDate && Number.isNaN(Date.parse(joiningDate))) {
      setEditError('Enter a valid joining date.');
      return;
    }

    const updates = {
      name,
      email,
      department: editingUser.department,
      role: designation,
      location: editingUser.location,
      contactNumber: phone,
      createdDate: joiningDate,
      joiningDate,
    };

    if (
      canManageRoles &&
      !isCurrentAdministrator(original) &&
      editingUser.adminRoleId !== original.adminRoleId
    ) {
      if (!roleProfiles.some(role => role.id === editingUser.adminRoleId)) {
        setEditError('Select a valid assigned access role.');
        return;
      }
      updates.adminRoleId = editingUser.adminRoleId;
    }

    const result = updateUser(original.id, updates);

    if (!actionSucceeded(result)) {
      setEditError('Unable to save changes. Review the employee details.');
      return;
    }

    closeEditUser();
  };

  // ==========================================================
  // ACCOUNT STATUS MANAGEMENT (DEACTIVATE / REACTIVATE)
  // ==========================================================

  const requestStatusChange = (user, newStatus) => {
    if (!canUpdateUsers || !user) return;

    if (isCurrentAdministrator(user)) {
      showToast('You cannot change your active administrator account status.');
      return;
    }

    if (normalize(user.status) === normalize(newStatus)) {
      return;
    }

    const targetUserId = user.id;
    const targetUserName = user.name;

    const actionLabels = {
      active: 'Reactivate',
      suspended: 'Suspend',
      deactivated: 'Deactivate',
    };

    const actionLabel = actionLabels[newStatus] || 'Update';

    let message =
      `Change ${targetUserName}'s account status to ${getStatusLabel(newStatus)}?`;

    if (['suspended', 'deactivated'].includes(newStatus)) {
      message +=
        ' Recorded application access will be revoked, local session records removed, and assigned assets marked for return.';
    }

    if (newStatus === 'active') {
      message +=
        ' Previously revoked application access must be granted again through Access Management.';
    }

    setConfirmation({
      title: `${actionLabel} Account`,
      message,
      confirmLabel: `${actionLabel} Account`,
      onConfirm: () => {
        const res = setUserStatus(targetUserId, newStatus);
        if (actionSucceeded(res)) {
          closeEmployeeProfile();
        }
      },
    });
  };

  // ==========================================================
  // DELETE USER
  // ==========================================================

  const requestDeleteUser = user => {
    if (!canDeleteUsers || !user) return;

    if (isCurrentAdministrator(user)) {
      showToast('You cannot delete your active administrator account.');
      return;
    }

    if (Number(user.deviceCount || 0) > 0) {
      showToast('Return all assigned assets before deleting this employee account.');
      return;
    }

    const targetUserId = user.id;
    const targetUserName = user.name;

    setConfirmation({
      title: `Delete User: ${targetUserName}`,
      message:
        `Remove ${targetUserName}'s account and recorded application access? Historical operational records may remain.`,
      confirmLabel: 'Delete User',
      onConfirm: () => {
        const res = deleteUser(targetUserId);
        if (actionSucceeded(res)) {
          closeEmployeeProfile();
        }
      },
    });
  };

  // ==========================================================
  // CONFIRMATION HANDLER
  // ==========================================================

  const confirmAction = () => {
    const action = confirmation?.onConfirm;
    setConfirmation(null);

    if (typeof action !== 'function') return;

    try {
      action();
    } catch (error) {
      console.error('Account action failed:', error);
      showToast('Unable to complete the requested account action.');
    }
  };

  // ==========================================================
  // SORTABLE TABLE HEADER
  // ==========================================================

  const sortableHeader = (label, field) => (
    <th
      scope="col"
      className={HEADER_CLASS}
      aria-sort={
        sortField === field
          ? sortAsc
            ? 'ascending'
            : 'descending'
          : 'none'
      }
    >
      <button
        type="button"
        onClick={() => handleSort(field)}
        className="inline-flex items-center gap-1 hover:text-ink transition-colors cursor-pointer"
      >
        {label}
        <span className={sortField === field ? 'text-accent' : 'text-muted/50'}>
          {sortField === field ? (sortAsc ? '↑' : '↓') : '↕'}
        </span>
      </button>
    </th>
  );

  // ==========================================================
  // RESTRICTED ACCESS
  // ==========================================================

  if (!canReadUsers) {
    return (
      <Card title="User Accounts Restricted">
        <div className="py-8 flex flex-col items-center text-center gap-3">
          <IconShield className="w-8 h-8 text-muted" />
          <p className="text-[13px] text-muted">
            Your active role does not have permission
            to view employee accounts.
          </p>
        </div>
      </Card>
    );
  }

  // ==========================================================
  // MAIN PAGE RENDER
  // ==========================================================

  return (
    <div
      id="user-management-dashboard"
      className="flex flex-col gap-5 w-full min-w-0"
    >

      {/* PAGE HEADER */}

      <PageHeader
        description="Provision, manage and monitor employee platform accounts and lifecycle status."
        actions={
          canCreateUsers && (
            <Button
              variant="primary"
              icon={IconPlus}
              onClick={openProvisionDrawer}
              ariaLabel="Provision new user"
            >
              Provision User
            </Button>
          )
        }
      />

      {/* ACCOUNT SUMMARY STRIP */}

      <MetricStrip
        items={kpiItems.map(item => ({
          id: `status-filter-badge-${item.status.toLowerCase()}`,
          label: item.label,
          value: summary[item.status],
          icon: item.icon,
          tone: KPI_TONES[item.status] || 'default',
          selected: statusFilter === item.status,
          detail: statusFilter === item.status ? 'Filter active' : 'Click to filter',
          ariaLabel: `${item.label}: ${summary[item.status]}. Filter employee accounts`,
          title: `Filter ${item.label.toLowerCase()} accounts`,
          onClick: () => handleStatusBadgeClick(item.status),
        }))}
      />

      {/* EMPLOYEE DIRECTORY */}

      <Card
        id="widget-accounts"
        data-w="accounts"
        noPadding
        title="Employee Directory"
        subText={`${filteredUsers.length} of ${users.length} employee accounts`}
      >

        {/* SEARCH AND FILTER TOOLBAR */}

        <div className="flex flex-wrap items-center justify-between gap-2.5 px-4 py-3 border-b border-line bg-surface2/40">
          <div className="flex flex-wrap items-center gap-2 flex-1 min-w-0">

            <div className="relative w-full sm:w-64">
              <IconSearch className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={event => setSearch(event.target.value)}
                placeholder="Search name, email, ID..."
                aria-label="Search employee accounts"
                className="it-input !pl-8 !pr-8"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  aria-label="Clear search"
                  title="Clear search"
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 rounded text-muted hover:text-ink cursor-pointer"
                >
                  <IconX className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <select
              value={deptFilter}
              onChange={event => setDeptFilter(event.target.value)}
              aria-label="Filter by department"
              className={FILTER_CLASS}
            >
              <option value="All">All Departments</option>
              {departments.map(department => (
                <option key={department} value={department}>
                  {department}
                </option>
              ))}
            </select>

            <select
              value={locFilter}
              onChange={event => setLocFilter(event.target.value)}
              aria-label="Filter by location"
              className={FILTER_CLASS}
            >
              <option value="All">All Locations</option>
              {locations.map(location => (
                <option key={location} value={location}>
                  {location}
                </option>
              ))}
            </select>

            <select
              value={roleFilter}
              onChange={event => setRoleFilter(event.target.value)}
              aria-label="Filter by access role"
              className={FILTER_CLASS}
            >
              <option value="All">All Roles</option>
              {roleProfiles.map(role => (
                <option key={role.id} value={role.id}>
                  {role.name}
                </option>
              ))}
            </select>

            <select
              value={statusFilter}
              onChange={event => setStatusFilter(event.target.value)}
              aria-label="Filter by account status"
              className={FILTER_CLASS}
            >
              <option value="All">All Statuses</option>
              {STATUS_OPTIONS.map(status => (
                <option key={status.value} value={status.value}>
                  {status.label}
                </option>
              ))}
            </select>

          </div>

          {filtersApplied && (
            <Button
              variant="secondary"
              size="sm"
              onClick={resetFilters}
              icon={IconX}
            >
              Reset
            </Button>
          )}
        </div>

        {/* EMPLOYEE TABLE */}

        {filteredUsers.length === 0 ? (
          <div className="p-4">
            <EmptyState
              icon={IconUsers}
              message="No employee accounts match the selected search or filters."
              actionLabel={
                filtersApplied
                  ? 'Reset Filters'
                  : canCreateUsers
                    ? 'Provision User'
                    : undefined
              }
              onAction={
                filtersApplied
                  ? resetFilters
                  : canCreateUsers
                    ? openProvisionDrawer
                    : undefined
              }
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="user-accounts-table w-full text-left">
              <thead>
                <tr>
                  <th scope="col" className={HEADER_CLASS}>User ID</th>
                  {sortableHeader('Employee ID', 'employeeId')}
                  {sortableHeader('Name', 'name')}
                  <th scope="col" className={HEADER_CLASS}>Email</th>
                  {sortableHeader('Department', 'department')}
                  {sortableHeader('Designation', 'role')}
                  {sortableHeader('Location', 'location')}
                  {sortableHeader('Status', 'status')}
                  <th scope="col" className={HEADER_CLASS}>Role</th>
                  {sortableHeader('Devices', 'deviceCount')}
                  <th scope="col" className={`${HEADER_CLASS} text-right`}>Actions</th>
                </tr>
              </thead>

              <tbody>
                {paginatedUsers.map(user => {
                  const ownAccount = isCurrentAdministrator(user);
                  const roleId = user.adminRoleId || 'ROLE-006';
                  const assignedRoleName =
                    roleNameMap[roleId] || 'Unassigned Role';

                  return (
                    <tr
                      key={user.id}
                      onClick={() => openEmployeeProfile(user)}
                      className="cursor-pointer group"
                    >
                      <td className={`${CELL_CLASS} text-muted font-data`}>
                        <span
                          title={user.id}
                          className="block max-w-[100px] truncate"
                        >
                          {user.id}
                        </span>
                      </td>

                      <td className={`${CELL_CLASS} text-muted font-data whitespace-nowrap`}>
                        {user.employeeId || '—'}
                      </td>

                      <td className={CELL_CLASS}>
                        <button
                          type="button"
                          onClick={event => {
                            event.stopPropagation();
                            openEmployeeProfile(user);
                          }}
                          className="flex items-center gap-2.5 text-left cursor-pointer"
                        >
                          <Avatar
                            name={user.name}
                            src={user.avatarUrl}
                            size={28}
                          />
                          <div className="flex flex-col min-w-0">
                            <span className="font-semibold text-ink group-hover:text-accent transition-colors whitespace-nowrap">
                              {user.name}
                            </span>
                            {ownAccount && (
                              <span className="text-[10.5px] text-accent">
                                Current Admin
                              </span>
                            )}
                          </div>
                        </button>
                      </td>

                      <td className={`${CELL_CLASS} text-muted font-data`}>
                        <span
                          className="block max-w-[200px] truncate"
                          title={user.email}
                        >
                          {user.email}
                        </span>
                      </td>

                      <td className={`${CELL_CLASS} text-ink whitespace-nowrap`}>
                        {user.department}
                      </td>

                      <td className={`${CELL_CLASS} text-ink whitespace-nowrap`}>
                        {user.role || '—'}
                      </td>

                      <td className={`${CELL_CLASS} text-muted whitespace-nowrap`}>
                        {user.location || '—'}
                      </td>

                      <td className={CELL_CLASS}>
                        <StatusPill status={user.status} />
                      </td>

                      <td className={`${CELL_CLASS} text-ink whitespace-nowrap`}>
                        {assignedRoleName}
                      </td>

                      <td className={`${CELL_CLASS} font-data text-accent font-semibold text-center tabular-nums`}>
                        {Number(user.deviceCount || 0)}
                      </td>

                      <td
                        className={`${CELL_CLASS} text-right`}
                        onClick={event => event.stopPropagation()}
                      >
                        <div className="inline-flex items-center justify-end gap-1.5 whitespace-nowrap">
                          <Button
                            variant="secondary"
                            size="sm"
                            className="!h-7 !px-2.5 !text-[11.5px]"
                            onClick={() => openEmployeeProfile(user)}
                          >
                            View
                          </Button>

                          {canUpdateUsers && (
                            <Button
                              variant="secondary"
                              size="sm"
                              className="!h-7 !px-2.5 !text-[11.5px]"
                              onClick={() => openEditUser(user)}
                            >
                              Edit
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* PAGINATION */}

        <div className="px-4 pb-3">
          <Pagination
            page={currentPage}
            pageSize={pageSize}
            total={filteredUsers.length}
            label="accounts"
            showFirstLast
            onPageChange={setPage}
            onPageSizeChange={size => {
              setPageSize(size);
              setPage(1);
            }}
          />
        </div>
      </Card>

      {/* EMPLOYEE EDIT MODAL */}

      {editingUser && canUpdateUsers && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-user-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55 backdrop-blur-[2px]"
          onClick={event => {
            if (event.target === event.currentTarget) {
              closeEditUser();
            }
          }}
        >
          <div
            style={{
              width: '100%',
              maxWidth: '620px',
              backgroundColor: 'var(--panel-bg)',
              border: '1px solid var(--line)',
              borderRadius: 'var(--radius-lg)',
              boxShadow: 'var(--panel-shadow)',
            }}
            className="flex flex-col gap-4 p-5 text-left max-h-[90vh] overflow-y-auto"
          >
            <div className="flex justify-between items-center gap-3 border-b border-line pb-3">
              <div className="flex items-center gap-3">
                <Avatar
                  name={editingUser.name}
                  src={editingUser.avatarUrl}
                  size={36}
                />
                <div className="min-w-0">
                  <h3
                    id="edit-user-title"
                    className="font-display font-semibold text-[15px] text-ink"
                  >
                    Update Employee Account
                  </h3>
                  <p className="text-[12px] text-muted">
                    {editingUser.name}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={closeEditUser}
                aria-label="Close edit modal"
                className="p-1.5 rounded-[var(--radius-sm)] text-muted hover:text-ink hover:bg-surface2 cursor-pointer"
              >
                <IconX className="w-4 h-4" />
              </button>
            </div>

            <form className="flex flex-col gap-3" onSubmit={saveEditedUser}>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <EditField label="User ID" value={editingUser.id} readOnly />
                <EditField label="Employee ID" value={editingUser.employeeId} readOnly />
              </div>

              <EditField
                label="Full Name"
                required
                value={editingUser.name}
                onChange={value => updateEditField('name', value)}
              />

              <EditField
                label="Work Email"
                type="email"
                required
                value={editingUser.email}
                onChange={value => updateEditField('email', value)}
              />

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <EditField
                  label="Department"
                  value={editingUser.department}
                  options={editDepartments}
                  onChange={value => updateEditField('department', value)}
                />

                <EditField
                  label="Location"
                  value={editingUser.location}
                  options={editLocations}
                  onChange={value => updateEditField('location', value)}
                />
              </div>

              <EditField
                label="Designation"
                required
                value={editingUser.role}
                onChange={value => updateEditField('role', value)}
              />

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <EditField
                  label="Contact Number"
                  type="tel"
                  value={editingUser.contactNumber}
                  onChange={value => updateEditField('contactNumber', value)}
                />

                <EditField
                  label="Assigned Access Role"
                  value={editingUser.adminRoleId}
                  disabled={!canManageRoles || isCurrentAdministrator(editingUser)}
                  options={[
                    ...(roleProfiles.some(
                      role => role.id === editingUser.adminRoleId
                    )
                      ? []
                      : [{
                          value: editingUser.adminRoleId,
                          label: 'Unassigned Role',
                        }]),
                    ...roleProfiles.map(role => ({
                      value: role.id,
                      label: role.name,
                    })),
                  ]}
                  onChange={value => updateEditField('adminRoleId', value)}
                />

                <EditField
                  label="Joining Date"
                  value={editingUser.createdDate}
                  onChange={value => updateEditField('createdDate', value)}
                />

                <div className="flex flex-col gap-1.5">
                  <span className="text-[11px] uppercase font-semibold text-muted">
                    Account Status
                  </span>
                  <div className="h-[34px] px-3 flex items-center rounded-[var(--radius-sm)] bg-surface2 border border-line">
                    <StatusPill status={editingUser.status} />
                  </div>
                </div>
              </div>

              {editError && (
                <div
                  role="alert"
                  className="p-3 rounded-[var(--radius-sm)] bg-bad/10 border border-bad/30 text-bad text-[12px]"
                >
                  {editError}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-3 border-t border-line">
                <Button variant="secondary" size="sm" onClick={closeEditUser}>
                  Cancel
                </Button>
                <Button type="submit" variant="primary" size="sm">
                  Save Changes
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* EMPLOYEE DETAILS DRAWER (VIEW) */}

      <EmployeeDetailDrawer
        employee={selectedEmployee}
        isOpen={Boolean(selectedEmployee)}
        onClose={closeEmployeeProfile}
        onEdit={
          canUpdateUsers && selectedEmployee
            ? () => openEditUser(selectedEmployee)
            : undefined
        }
        onDeactivate={
          canUpdateUsers &&
          selectedEmployee &&
          !isCurrentAdministrator(selectedEmployee) &&
          normalize(selectedEmployee.status) !== 'deactivated'
            ? () =>
                requestStatusChange(
                  selectedEmployee,
                  'deactivated'
                )
            : undefined
        }
        onDelete={
          canDeleteUsers &&
          selectedEmployee &&
          !isCurrentAdministrator(selectedEmployee)
            ? () =>
                requestDeleteUser(selectedEmployee)
            : undefined
        }
      />

      {/* ACCOUNT CONFIRMATION DIALOG (RENDERED ABOVE DRAWER) */}

      {confirmation && (
        <div className="relative z-[60]">
          <ConfirmDialog
            isOpen={true}
            title={confirmation.title}
            message={confirmation.message}
            confirmLabel={confirmation.confirmLabel}
            onConfirm={confirmAction}
            onCancel={() => setConfirmation(null)}
          />
        </div>
      )}

    </div>
  );
}