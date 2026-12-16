import React from "react";
import { Routes, Route, Navigate } from "react-router-dom";
import { ModuleAccessGuard } from "../../auth/ModuleAccessGuard.jsx";

import { CompanyThemeProvider } from "./context/CompanyThemeContext";
import AdminLayout from "./layouts/AdminLayout";
import CompanyHolidayCalendar from "./components/CompanyHolidayCalendar";
import Dashboard from "./pages/Dashboard";
import Employees from "./pages/Employees";
import Departments from "./pages/Departments";
import AddDepartment from "./pages/AddDepartment";
import Attendance, { AttendanceRecords } from "./pages/Attendance";
import Leaves from "./pages/Leaves";
import Payroll from "./pages/Payroll";
import Settings from "./pages/Settings";
import Performance from "./pages/Performance";
import KpiRecordsRoute from "./components/KpiRecordsRoute";
import ReportsAudit from "./pages/ReportsAudit";
import DepartmentHierarchy from "./pages/DepartmentHierarchy";
import AnnouncementManagement from "./pages/AnnouncementManagement";
import AnnouncementKpiRecords from "./pages/AnnouncementKpiRecords";
import Notifications from "./pages/Notifications";
import AdminDirectory from "./pages/AdminDirectory";
import OrganizationAdmin from "./pages/OrganizationAdmin";
import HrConfiguration from "./pages/HrConfiguration";
import HrConfigurationKpiRecords from "./pages/HrConfigurationKpiRecords";
import Permissions from "./pages/Permissions";
import Integrations from "./pages/Integrations";
import CompanyBranding from "./pages/CompanyBranding";
import WorkflowManagement from "./pages/WorkflowManagement";
import SubscriptionPlans from "./pages/SubscriptionPlans";
import SubscriptionCheckout from "./pages/SubscriptionCheckout";
import CompanyLicense from "./pages/CompanyLicense";
import SubscriptionRegistration from "./pages/SubscriptionRegistration";
import HelpSupport from "./pages/HelpSupport";

import "./style/bootstrap-scoped.css";
import "./index.css";
import "./style/AdminDashboardTheme.css";
import "./style/design-system.css";
import "./style/EnterpriseAdmin.css";

function Guarded({ module, children }) {
  if (!module) return children;
  return (
    <ModuleAccessGuard module={module} fallbackPath="/admin/dashboard">
      {children}
    </ModuleAccessGuard>
  );
}

export function AdminModuleRoutes() {
  return (
    <CompanyThemeProvider>
      <Routes>
        <Route element={<AdminLayout />}>
          <Route index element={<Navigate to="/admin/dashboard" replace />} />
          <Route path="dashboard" element={<Dashboard />} />
          <Route path="employees" element={<Guarded module="Employees"><Employees /></Guarded>} />
          <Route
            path="employees/records"
            element={
              <Guarded module="Employees">
                <KpiRecordsRoute module="employees">
                  <Employees />
                </KpiRecordsRoute>
              </Guarded>
            }
          />
          <Route path="departments" element={<Guarded module="Departments"><Departments /></Guarded>} />
          <Route path="departments/add" element={<Guarded module="Departments"><AddDepartment /></Guarded>} />
          <Route path="departments/records" element={<Guarded module="Departments"><DepartmentHierarchy /></Guarded>} />
          <Route path="attendance" element={<Guarded module="Attendance"><Attendance /></Guarded>} />
          <Route
            path="attendance/daily-report"
            element={<Guarded module="Attendance"><Attendance view="report" /></Guarded>}
          />
          <Route
            path="attendance/daily"
            element={<Guarded module="Attendance"><Attendance view="daily" /></Guarded>}
          />
          <Route
            path="attendance/history"
            element={<Guarded module="Attendance"><Attendance view="history" /></Guarded>}
          />
          <Route path="attendance/records" element={<Guarded module="Attendance"><AttendanceRecords /></Guarded>} />
          <Route path="calendar" element={<Guarded module="Attendance"><CompanyHolidayCalendar /></Guarded>} />
          <Route path="leave" element={<Guarded module="Leaves"><Leaves /></Guarded>} />
          <Route path="leaves" element={<Guarded module="Leaves"><Leaves /></Guarded>} />
          <Route
            path="leaves/records"
            element={
              <Guarded module="Leaves">
                <KpiRecordsRoute module="leaves">
                  <Leaves />
                </KpiRecordsRoute>
              </Guarded>
            }
          />
          <Route path="payroll" element={<Guarded module="Payroll"><Payroll /></Guarded>} />
          <Route
            path="payroll/records"
            element={
              <Guarded module="Payroll">
                <KpiRecordsRoute module="payroll">
                  <Payroll />
                </KpiRecordsRoute>
              </Guarded>
            }
          />
          <Route path="settings" element={<Guarded module="Settings"><Settings /></Guarded>} />
          <Route path="settings/branding" element={<Guarded module="Company Branding"><CompanyBranding /></Guarded>} />
          <Route path="performance" element={<Guarded module="Performance"><Performance /></Guarded>} />
          <Route path="reports" element={<Guarded module="Reports & Audits"><ReportsAudit /></Guarded>} />
          <Route path="notifications" element={<Guarded module="Notifications"><Notifications /></Guarded>} />
          <Route path="announcements" element={<Guarded module="Announcements"><AnnouncementManagement /></Guarded>} />
          <Route path="announcements/new" element={<Guarded module="Announcements"><AnnouncementManagement /></Guarded>} />
          <Route path="announcements/inbox" element={<Guarded module="Announcements"><AnnouncementManagement /></Guarded>} />
          <Route
            path="announcements/total"
            element={<Guarded module="Announcements"><AnnouncementKpiRecords type="total" /></Guarded>}
          />
          <Route
            path="announcements/published"
            element={<Guarded module="Announcements"><AnnouncementKpiRecords type="published" /></Guarded>}
          />
          <Route
            path="announcements/scheduled"
            element={<Guarded module="Announcements"><AnnouncementKpiRecords type="scheduled" /></Guarded>}
          />
          <Route
            path="announcements/drafts"
            element={<Guarded module="Announcements"><AnnouncementKpiRecords type="drafts" /></Guarded>}
          />
          <Route
            path="announcements/expired"
            element={<Guarded module="Announcements"><AnnouncementKpiRecords type="expired" /></Guarded>}
          />
          <Route
            path="announcements/archived"
            element={<Guarded module="Announcements"><AnnouncementKpiRecords type="archived" /></Guarded>}
          />
          <Route
            path="announcements/:announcementId/edit"
            element={<Guarded module="Announcements"><AnnouncementManagement /></Guarded>}
          />
          <Route
            path="announcements/:announcementId/report"
            element={<Guarded module="Announcements"><AnnouncementManagement /></Guarded>}
          />
          <Route
            path="announcements/:announcementId"
            element={<Guarded module="Announcements"><AnnouncementManagement /></Guarded>}
          />
          <Route
            path="performance/records"
            element={
              <Guarded module="Performance">
                <KpiRecordsRoute module="performance">
                  <Performance />
                </KpiRecordsRoute>
              </Guarded>
            }
          />
          <Route path="roles" element={<AdminDirectory type="roles" />} />
          <Route
            path="organization"
            element={<Guarded module="Organization Profile"><OrganizationAdmin section="profile" /></Guarded>}
          />
          <Route path="organization/subscription-plans" element={<SubscriptionPlans />} />
          <Route path="subscription-plans" element={<SubscriptionPlans />} />
          <Route path="subscription/checkout/:planId" element={<SubscriptionCheckout />} />
          <Route path="organization/company-license" element={<CompanyLicense />} />
          <Route path="organization/subscription-registration" element={<SubscriptionRegistration />} />
          <Route
            path="users"
            element={<OrganizationAdmin section="users" />}
          />
          <Route path="permissions" element={<Permissions />} />
          <Route path="workflows" element={<Guarded module="Workflow Management"><WorkflowManagement /></Guarded>} />
          <Route path="integrations" element={<Guarded module="Integrations"><Integrations /></Guarded>} />
          <Route path="help-support" element={<HelpSupport />} />
          <Route path="support" element={<Navigate to="/admin/help-support" replace />} />
          <Route path="support/records" element={<Navigate to="/admin/help-support" replace />} />
          <Route path="hr-configuration" element={<Guarded module="HR Configuration"><HrConfiguration /></Guarded>} />
          <Route
            path="hr-configuration/records"
            element={<Guarded module="HR Configuration"><HrConfigurationKpiRecords /></Guarded>}
          />
          <Route path="profile" element={<Guarded module="Settings"><Settings /></Guarded>} />
          <Route path="*" element={<Navigate to="/admin/dashboard" replace />} />
        </Route>
      </Routes>
    </CompanyThemeProvider>
  );
}

export default AdminModuleRoutes;
