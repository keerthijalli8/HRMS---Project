const uniqueEntries = (entries) => {
  const normalized = entries.map((entry, index) => {
    const label = typeof entry.label === "string" ? entry.label.trim() : "";
    const route = typeof entry.route === "string" ? entry.route.trim() : "";

    const missingMetadata = [
      ...(!label ? ["label"] : []),
      ...(!route ? ["route"] : []),
    ];

    return {
      label: label || `Missing module label (${index + 1})`,
      route,
      missingMetadata,
    };
  });

  return normalized.filter(
    (entry, index) =>
      entry.missingMetadata.length === 2 ||
      normalized.findIndex(
        (candidate) =>
          candidate.label === entry.label &&
          candidate.route === entry.route
      ) === index
  );
};

const adminNavigation = [
  { label: "Dashboard", route: "/admin/dashboard" },
  { label: "Organization Profile", route: "/admin/organization" },
  { label: "User Management", route: "/admin/users" },
  { label: "Role Management", route: "/admin/roles" },
  { label: "Permissions", route: "/admin/permissions" },
  { label: "Employees", route: "/admin/employees" },
  { label: "Departments", route: "/admin/departments" },
  { label: "Payroll", route: "/admin/payroll" },
  { label: "HR Configuration", route: "/admin/hr-configuration" },
  { label: "Workflow Management", route: "/admin/workflows" },
  { label: "Performance Management", route: "/admin/performance" },
  { label: "Announcements", route: "/admin/announcements" },
  { label: "Reports & Audits", route: "/admin/reports" },
  { label: "Integrations", route: "/admin/integrations" },
  { label: "Settings", route: "/admin/settings" },
];

const managerNavigation = [
  { label: "Overview", route: "/manager/dashboard" },
  { label: "Notifications", route: "/manager/notifications" },
  { label: "Attendance", route: "/manager/attendance" },
  { label: "Leave Requests", route: "/manager/leave" },
  { label: "Teams", route: "/manager/team" },
  { label: "Shifts", route: "/manager/shifts" },
  { label: "Projects", route: "/manager/projects" },
  { label: "Tasks & Workload", route: "/manager/tasks" },
  { label: "Performance", route: "/manager/performance" },
  { label: "Meetings", route: "/manager/meetings" },
  { label: "Announcements", route: "/manager/announcements" },
  { label: "My Tasks", route: "/manager/mytasks" },
  { label: "My Payslips", route: "/manager/payslips" },
  { label: "My Leave & Attendance", route: "/manager/myleave" },
  { label: "Reports", route: "/manager/reports" },
  { label: "Profile", route: "/manager/profile" },
  { label: "Settings", route: "/manager/settings" },
];

const hrNavigation = [
  { label: "Dashboard", route: "/hr/dashboard" },
  { label: "My Tasks", route: "/hr/my-tasks" },
  { label: "Teams", route: "/hr/teams" },
  { label: "Attendance", route: "/hr/attendance" },
  { label: "Shifts & Roster", route: "/hr/shifts-roster" },
  { label: "Leave Management", route: "/hr/leave" },
  { label: "LOP Management", route: "/hr/lop" },
  { label: "Payroll", route: "/hr/payroll" },
  { label: "Benefits & Allowances", route: "/hr/benefits-allowances" },
  { label: "Onboarding", route: "/hr/onboarding" },
  { label: "Performance", route: "/hr/performance" },
  { label: "Documents", route: "/hr/documents" },
  { label: "Reports & Analytics", route: "/hr/reports" },
  { label: "Audit Logs", route: "/hr/audit-logs" },
  { label: "Announcements", route: "/hr/announcements" },
  { label: "Notifications", route: "/hr/notifications" },
  { label: "HR Settings", route: "/hr/hr-settings" },
];

const itAdminNavigation = [
  { label: "Dashboard", route: "/it-admin/dashboard" },
  { label: "User Accounts", route: "/it-admin/accounts" },
  { label: "Access Management", route: "/it-admin/access" },
  { label: "Asset Management", route: "/it-admin/inventory" },
  { label: "Asset Allocation", route: "/it-admin/allocate" },
  { label: "Helpdesk", route: "/it-admin/desk" },
  { label: "Software Management", route: "/it-admin/licences" },
  { label: "Security & Activity", route: "/it-admin/events" },
  { label: "IT Reports", route: "/it-admin/reports" },
  { label: "Help & Support", route: "/it-admin/help" },
  { label: "Settings", route: "/it-admin/settings" },
];

const teamLeadNavigation = [
  { label: "Dashboard", route: "/team-lead/dashboard" },
  { label: "My Team", route: "/team-lead/team" },
  { label: "Attendance", route: "/team-lead/attendance" },
  { label: "Leave Approvals", route: "/team-lead/leave" },
  { label: "Task Management", route: "/team-lead/tasks" },
  { label: "Timesheet Approval", route: "/team-lead/timesheet-approval" },
  { label: "Team Performance", route: "/team-lead/performance" },
  { label: "Calendar", route: "/team-lead/team-calendar" },
  { label: "Team Reports", route: "/team-lead/team-reports" },
  { label: "Projects", route: "/team-lead/projects" },
  { label: "Approvals", route: "/team-lead/approvals" },
  { label: "Settings", route: "/team-lead/settings" },
];

const employeeNavigation = [
  { label: "Overview", route: "/employee/dashboard" },
  { label: "Notifications", route: "/employee/notifications" },
  { label: "Attendance", route: "/employee/attendance" },
  { label: "Leave", route: "/employee/leave" },
  { label: "My Tasks", route: "/employee/tasks" },
  { label: "Shifts", route: "/employee/shifts" },
  { label: "Holiday Calendar", route: "/employee/holidays" },
  { label: "Payroll", route: "/employee/finance/payroll" },
  { label: "Performance", route: "/employee/performance" },
  { label: "Documents", route: "/employee/documents" },
  { label: "My Profile", route: "/employee/profile" },
  { label: "Settings", route: "/employee/settings" },
  { label: "Help & Support", route: "/employee/support" },
];

export const PLAN_DASHBOARDS = [
  {
    id: "Admin",
    label: "Admin",
    modules: uniqueEntries(adminNavigation),
  },
  {
    id: "Manager",
    label: "Manager",
    modules: uniqueEntries(managerNavigation),
  },
  {
    id: "HR",
    label: "HR",
    modules: uniqueEntries(hrNavigation),
  },
  {
    id: "IT Admin",
    label: "IT Admin",
    modules: uniqueEntries(itAdminNavigation),
  },
  {
    id: "Team Lead",
    label: "Team Lead (TL)",
    modules: uniqueEntries(teamLeadNavigation),
  },
  {
    id: "Employee",
    label: "Employee",
    modules: uniqueEntries(employeeNavigation),
  },
];

export const PLAN_MODULES = PLAN_DASHBOARDS.flatMap((dashboard) =>
  dashboard.modules.map((module) => ({
    ...module,
    dashboard: dashboard.id,
  }))
);