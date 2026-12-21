// src/auth/permissions.js
// Single source of truth for Admin-managed role & per-user module/action permissions.

export const PERMISSION_MODULES = [
  ['Dashboard', ['View Dashboard']],
  ['Employees', ['View Employees', 'Add Employee', 'Edit Employee', 'Delete Employee', 'Export Employee Data']],
  ['Departments', ['View Departments', 'Create Department', 'Edit Department', 'Delete Department', 'Add Employees', 'Assign Department Manager']],
  ['Attendance', ['View Attendance', 'Edit Attendance', 'Approve Attendance', 'Export Attendance Reports']],
  ['Leaves', ['View Leave Requests', 'Apply for Leave', 'Approve Leave', 'Reject Leave', 'Manage Leave Policies']],
  ['Payroll', ['View Payroll', 'Edit Salary Details', 'Process Payroll', 'Approve Payroll', 'Generate Payslips', 'Export Payroll Reports', 'View Experience', 'Edit Experience', 'Configure Experience Slabs', 'Edit Salary Components', 'Manage Salary Structures', 'Approve Salary Revisions']],
  ['Performance', ['View Performance', 'Create Review', 'Edit Review', 'Approve Review', 'Export Performance Reports']],
  ['Notifications', ['View Notifications', 'Send Notifications', 'Manage Preferences']],
  ['Announcements', ['View Announcements', 'Create Announcement', 'Edit Announcement', 'Publish Announcement', 'Delete Announcement']],
  ['Reports & Audits', ['View Reports', 'Export Reports', 'View Audit History']],
  ['Settings', ['View Settings', 'Edit Organization Settings']],
  ['Company Branding', ['View Company Branding', 'Apply Theme Across Company', 'Edit Company Branding', 'Change Theme Colours', 'Upload Company Logo', 'Manage Theme Presets', 'Reset Theme to Default']],
  ['Organization Profile', ['View Organization Profile', 'Edit Organization Profile']],
  ['HR Configuration', ['View HR Configuration', 'Edit HR Configuration']],
  ['Workflow Management', ['View Workflow Dashboard', 'View Approval Workflows', 'Create Approval Workflows', 'Edit Approval Workflows', 'Manage Approvers', 'Manage Escalation Rules', 'View Approval History', 'Export Workflow Reports']],
  ['Integrations', ['View Integrations', 'Manage Integrations']],
];

export const DATA_SCOPES = [
  'All Organization Data',
  'Assigned Department Only',
  'Assigned Team Only',
  'Own Records Only',
  'Custom Scope',
  'All Organization Workflows',
  'Assigned Department Workflows',
  'Assigned Team Workflows',
  'Only Assigned Approval Requests',
  'Custom Department Scope',
];

export const DEFAULT_ROLE_MODULES = {
  'Organization Admin': 'all',
  'IT Admin': ['Dashboard', 'Employees', 'Attendance', 'Leaves', 'Notifications', 'Reports & Audits', 'Settings', 'Integrations'],
  'HR Manager': [
    'Dashboard', 'Employees', 'Departments', 'Attendance', 'Leaves', 'Payroll',
    'Performance', 'Notifications', 'Announcements', 'Reports & Audits',
    'Organization Profile', 'HR Configuration', 'Settings',
  ],
  'Department Manager': [
    'Dashboard', 'Employees', 'Departments', 'Attendance', 'Leaves',
    'Payroll', 'Performance', 'Notifications', 'Announcements', 'Reports & Audits', 'Settings',
  ],
  Manager: [
    'Dashboard', 'Employees', 'Departments', 'Attendance', 'Leaves',
    'Payroll', 'Performance', 'Notifications', 'Announcements', 'Reports & Audits', 'Settings',
  ],
  'Team Leader': [
    'Dashboard', 'Employees', 'Attendance', 'Leaves',
    'Performance', 'Notifications', 'Announcements', 'Reports & Audits', 'Settings',
  ],
  'Payroll Admin': ['Dashboard', 'Employees', 'Payroll', 'Notifications', 'Reports & Audits', 'Settings'],
  Employee: ['Dashboard', 'Attendance', 'Leaves', 'Payroll', 'Performance', 'Notifications', 'Announcements', 'Settings'],
};

export const DEFAULT_ROLE_ACTIONS = {
  'HR Manager': {
    Dashboard: ['View Dashboard'],
    Employees: ['View Employees', 'Add Employee', 'Edit Employee', 'Delete Employee', 'Export Employee Data'],
    Departments: ['View Departments', 'Create Department', 'Edit Department', 'Delete Department', 'Add Employees', 'Assign Department Manager'],
    Attendance: ['View Attendance', 'Edit Attendance', 'Approve Attendance', 'Export Attendance Reports'],
    Leaves: ['View Leave Requests', 'Apply for Leave', 'Approve Leave', 'Reject Leave', 'Manage Leave Policies'],
    Payroll: ['View Payroll', 'Edit Salary Details', 'Process Payroll', 'Approve Payroll', 'Generate Payslips', 'Export Payroll Reports', 'View Experience', 'Edit Experience', 'Configure Experience Slabs', 'Edit Salary Components', 'Manage Salary Structures', 'Approve Salary Revisions'],
    Performance: ['View Performance', 'Create Review', 'Edit Review', 'Approve Review', 'Export Performance Reports'],
    Notifications: ['View Notifications', 'Send Notifications', 'Manage Preferences'],
    Announcements: ['View Announcements', 'Create Announcement', 'Edit Announcement', 'Publish Announcement', 'Delete Announcement'],
    'Reports & Audits': ['View Reports', 'Export Reports', 'View Audit History'],
    'Organization Profile': ['View Organization Profile'],
    'HR Configuration': ['View HR Configuration', 'Edit HR Configuration'],
    Settings: ['View Settings'],
  },
  'Department Manager': {
    Dashboard: ['View Dashboard'],
    Employees: ['View Employees', 'Export Employee Data'],
    Departments: ['View Departments'],
    Attendance: ['View Attendance', 'Approve Attendance', 'Export Attendance Reports'],
    Leaves: ['View Leave Requests', 'Apply for Leave', 'Approve Leave', 'Reject Leave'],
    Payroll: ['View Payroll'],
    Performance: ['View Performance', 'Create Review', 'Edit Review', 'Approve Review', 'Export Performance Reports'],
    Notifications: ['View Notifications', 'Manage Preferences'],
    Announcements: ['View Announcements'],
    'Reports & Audits': ['View Reports', 'Export Reports'],
    Settings: ['View Settings'],
  },
  Manager: {
    Dashboard: ['View Dashboard'],
    Employees: ['View Employees', 'Export Employee Data'],
    Departments: ['View Departments'],
    Attendance: ['View Attendance', 'Approve Attendance', 'Export Attendance Reports'],
    Leaves: ['View Leave Requests', 'Apply for Leave', 'Approve Leave', 'Reject Leave'],
    Payroll: ['View Payroll'],
    Performance: ['View Performance', 'Create Review', 'Edit Review', 'Approve Review', 'Export Performance Reports'],
    Notifications: ['View Notifications', 'Manage Preferences'],
    Announcements: ['View Announcements'],
    'Reports & Audits': ['View Reports', 'Export Reports'],
    Settings: ['View Settings'],
  },
  'Team Leader': {
    Dashboard: ['View Dashboard'],
    Employees: ['View Employees'],
    Attendance: ['View Attendance', 'Approve Attendance'],
    Leaves: ['View Leave Requests', 'Apply for Leave', 'Approve Leave', 'Reject Leave'],
    Performance: ['View Performance', 'Create Review', 'Edit Review'],
    Notifications: ['View Notifications', 'Manage Preferences'],
    Announcements: ['View Announcements'],
    'Reports & Audits': ['View Reports'],
    Settings: ['View Settings'],
  },
  'Payroll Admin': {
    Dashboard: ['View Dashboard'],
    Employees: ['View Employees', 'Export Employee Data'],
    Payroll: ['View Payroll', 'Edit Salary Details', 'Process Payroll', 'Approve Payroll', 'Generate Payslips', 'Export Payroll Reports', 'View Experience', 'Edit Experience', 'Configure Experience Slabs', 'Edit Salary Components', 'Manage Salary Structures', 'Approve Salary Revisions'],
    Notifications: ['View Notifications'],
    'Reports & Audits': ['View Reports', 'Export Reports'],
    Settings: ['View Settings'],
  },
  'IT Admin': {
    Dashboard: ['View Dashboard'],
    Employees: ['View Employees', 'Add Employee', 'Edit Employee', 'Delete Employee', 'Export Employee Data'],
    Attendance: ['View Attendance'],
    Leaves: ['View Leave Requests', 'Apply for Leave'],
    Notifications: ['View Notifications', 'Send Notifications', 'Manage Preferences'],
    'Reports & Audits': ['View Reports', 'Export Reports', 'View Audit History'],
    Settings: ['View Settings', 'Edit Organization Settings'],
    Integrations: ['View Integrations', 'Manage Integrations'],
  },
  Employee: {
    Dashboard: ['View Dashboard'],
    Attendance: ['View Attendance'],
    Leaves: ['View Leave Requests', 'Apply for Leave'],
    Payroll: ['View Payroll'],
    Performance: ['View Performance'],
    Notifications: ['View Notifications', 'Manage Preferences'],
    Announcements: ['View Announcements'],
    Settings: ['View Settings'],
  },
};

export const VIEW_FALLBACK_ACTIONS = new Set([
  'View Dashboard',
  'View Employees',
  'View Departments',
  'View Attendance',
  'View Leave Requests',
  'Apply for Leave',
  'View Payroll',
  'View Performance',
  'View Notifications',
  'View Announcements',
  'View Reports',
  'View Settings',
  'View Organization Profile',
  'View HR Configuration',
  'View Workflow Dashboard',
  'View Approval Workflows',
  'View Approval History',
  'View Integrations',
]);

export function normalizeDisplayRole(rawRole) {
  const raw = String(rawRole || '').trim();
  const upper = raw.toUpperCase().replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim();
  if ([
    'SUPER ADMIN', 'ADMIN', 'ADMINISTRATOR', 'ORG ADMIN', 'TENANT ADMIN', 'HEAD ADMIN',
    'ORGANIZATION ADMIN', 'ADMINISTRATION', 'SYSTEM ADMINISTRATOR', 'COMPANY ADMIN',
  ].includes(upper)) {
    return 'Organization Admin';
  }
  if (['IT ADMIN', 'IT ADMINISTRATOR', 'IT ADMINISTRATION'].includes(upper)) {
    return 'IT Admin';
  }
  if (['HR', 'HR ADMIN', 'HR MANAGER', 'HRBP'].includes(upper)) {
    return 'HR Manager';
  }
  if (['MANAGER', 'MGR'].includes(upper)) {
    return 'Manager';
  }
  if (['DEPARTMENT MANAGER', 'DEPT MANAGER'].includes(upper)) {
    return 'Department Manager';
  }
  if (['TEAM LEAD', 'TEAM LEADER', 'TL'].includes(upper)) {
    return 'Team Leader';
  }
  if (upper === 'PAYROLL ADMIN') {
    return 'Payroll Admin';
  }
  if (['EMPLOYEE', 'STAFF', 'USER'].includes(upper)) {
    return 'Employee';
  }
  return raw || 'Employee';
}

export function makeDefaultPermissions(role) {
  const roleName = normalizeDisplayRole(role);
  const access = DEFAULT_ROLE_MODULES[roleName] || DEFAULT_ROLE_MODULES.Employee;
  const actionMap = DEFAULT_ROLE_ACTIONS[roleName] || {};

  const modulesState = Object.fromEntries(
    PERMISSION_MODULES.map(([name]) => [
      name,
      access === 'all' || (Array.isArray(access) && access.includes(name)),
    ])
  );

  const actionsState = Object.fromEntries(
    PERMISSION_MODULES.map(([name, actions]) => {
      if (!modulesState[name]) {
        return [name, Object.fromEntries(actions.map((act) => [act, false]))];
      }
      if (access === 'all') {
        return [name, Object.fromEntries(actions.map((act) => [act, true]))];
      }
      if (actionMap[name]) {
        const allowed = new Set(actionMap[name]);
        return [name, Object.fromEntries(actions.map((act) => [act, allowed.has(act)]))];
      }
      return [name, Object.fromEntries(actions.map((act) => [act, VIEW_FALLBACK_ACTIONS.has(act)]))];
    })
  );

  return {
    modules: modulesState,
    actions: actionsState,
    scope:
      roleName === 'Employee'
        ? 'Only Assigned Approval Requests'
        : roleName === 'Team Leader'
          ? 'Assigned Team Workflows'
          : roleName === 'Department Manager' || roleName === 'Manager'
            ? 'Assigned Department Workflows'
            : 'All Organization Workflows',
    customDepartments: [],
  };
}

export function normalizePermissionState(raw, role) {
  const fallback = makeDefaultPermissions(role);
  const source = raw && typeof raw === 'object' ? raw : {};

  return {
    modules: Object.fromEntries(
      PERMISSION_MODULES.map(([name]) => [
        name,
        typeof source.modules?.[name] === 'boolean'
          ? source.modules[name]
          : fallback.modules[name],
      ])
    ),
    actions: Object.fromEntries(
      PERMISSION_MODULES.map(([name, actions]) => [
        name,
        Object.fromEntries(
          actions.map((action) => [
            action,
            typeof source.actions?.[name]?.[action] === 'boolean'
              ? source.actions[name][action]
              : fallback.actions[name][action],
          ])
        ),
      ])
    ),
    scope: DATA_SCOPES.includes(source.scope) ? source.scope : fallback.scope,
    customDepartments: Array.isArray(source.customDepartments)
      ? source.customDepartments
      : [],
  };
}

function getCandidateRoleKeys(role, designation) {
  const keys = [];
  const push = (val) => {
    const clean = String(val || '').trim();
    if (!clean) return;
    [clean, clean.toUpperCase(), clean.replace(/_/g, ' '), clean.replace(/\s+/g, '_')].forEach((v) => {
      if (v && !keys.includes(v)) keys.push(v);
    });
  };
  push(designation);
  const normDes = designation ? normalizeDisplayRole(designation) : '';
  if (normDes && normDes !== 'Employee') push(normDes);
  push(role);
  const normRole = normalizeDisplayRole(role);
  push(normRole);
  if (normRole === 'HR Manager') ['HR Manager', 'HR MANAGER', 'HR'].forEach(push);
  if (normRole === 'Manager' || normRole === 'Department Manager') ['Department Manager', 'DEPARTMENT MANAGER', 'Manager', 'MANAGER'].forEach(push);
  if (normRole === 'Team Leader') ['Team Leader', 'TEAM LEADER', 'TEAM_LEAD'].forEach(push);
  if (normRole === 'Organization Admin') ['Organization Admin', 'ORGANIZATION ADMIN', 'ADMIN', 'TENANT_ADMIN', 'Administration'].forEach(push);
  if (normRole === 'Employee') ['Employee', 'EMPLOYEE'].forEach(push);
  return keys;
}

export function resolveLocalPermissions(user) {
  if (!user) return makeDefaultPermissions('Employee');
  const employeeId = user.employeeId || user.employee_id || user.id || '';
  const role = user.role || user.primaryRole || 'EMPLOYEE';
  const designation = user.designation || '';

  if (String(role).trim().toUpperCase() === 'SUPER_ADMIN') {
    return makeDefaultPermissions('Organization Admin');
  }

  try {
    if (employeeId) {
      const userRaw = localStorage.getItem(`hrms-permissions-user-${employeeId}`);
      if (userRaw) {
        return normalizePermissionState(JSON.parse(userRaw), role);
      }
    }
    for (const candidate of getCandidateRoleKeys(role, designation)) {
      const roleRaw = localStorage.getItem(`hrms-permissions-role-${candidate}`);
      if (roleRaw) {
        return normalizePermissionState(JSON.parse(roleRaw), role);
      }
    }
  } catch {
    // ignore storage errors
  }

  return makeDefaultPermissions(role);
}

export function hasModuleAccess(permissions, moduleName) {
  if (!moduleName) return true;
  if (!permissions || !permissions.modules) return true;
  if (typeof permissions.modules[moduleName] === 'boolean') {
    return permissions.modules[moduleName];
  }
  return true;
}

export function hasActionAccess(permissions, moduleName, actionName) {
  if (!hasModuleAccess(permissions, moduleName)) return false;
  if (!actionName) return true;
  if (!permissions?.actions?.[moduleName]) return true;
  if (typeof permissions.actions[moduleName][actionName] === 'boolean') {
    return permissions.actions[moduleName][actionName];
  }
  return true;
}

export function notifyPermissionsUpdated(detail = {}) {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent('hrms:permissions-updated', { detail }));
}
