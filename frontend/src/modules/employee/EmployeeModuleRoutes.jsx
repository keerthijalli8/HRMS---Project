// src/modules/employee/EmployeeModuleRoutes.jsx
import React from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { AttendanceProvider } from './context/AttendanceContext.jsx';
import { NotificationProvider } from './context/NotificationContext.jsx';
import { ToastProvider } from './context/ToastContext.jsx';
import { ModuleAccessGuard } from '../../auth/ModuleAccessGuard.jsx';
import { Layout } from './components/Layout.jsx';

import { Overview } from './pages/Overview.jsx';
import { Attendance } from './pages/Attendance.jsx';
import { Leave } from './pages/Leave.jsx';
import { Tasks } from './pages/Tasks.jsx';
import { Shifts } from './pages/Shifts.jsx';
import { Holidays } from './pages/Holidays.jsx';
import { Performance } from './pages/Performance.jsx';
import { Documents } from './pages/Documents.jsx';
import { Notifications } from './pages/Notifications.jsx';
import { Profile } from './pages/Profile.jsx';
import { Settings } from './pages/Settings.jsx';
import { Support } from './pages/Support.jsx';
import { PayrollPage } from './pages/PayrollPage.jsx';
import Workspace from './pages/Workspace.jsx';

export function EmployeeModuleRoutes() {
  return (
    <ToastProvider>
      <NotificationProvider>
        <AttendanceProvider>
          <Routes>
            <Route index element={<Navigate to="/employee/dashboard" replace />} />
            <Route path="dashboard" element={<Layout title="Overview"><Overview /></Layout>} />
            <Route path="notifications" element={<Layout title="Notifications"><ModuleAccessGuard module="Notifications" fallbackPath="/employee/dashboard"><Notifications /></ModuleAccessGuard></Layout>} />
            <Route path="attendance" element={<Layout title="My attendance"><ModuleAccessGuard module="Attendance" fallbackPath="/employee/dashboard"><Attendance /></ModuleAccessGuard></Layout>} />
            <Route path="leave" element={<Layout title="Leave"><ModuleAccessGuard module="Leaves" fallbackPath="/employee/dashboard"><Leave /></ModuleAccessGuard></Layout>} />
            <Route path="tasks" element={<Layout title="My tasks"><Tasks /></Layout>} />
            <Route path="projects" element={<Layout title="Projects"><Workspace mode="projects" /></Layout>} />
            <Route path="meetings" element={<Layout title="Meetings"><Workspace mode="meetings" /></Layout>} />
            <Route path="timesheets" element={<Layout title="Timesheets"><Workspace mode="timesheets" /></Layout>} />
            <Route path="shifts" element={<Layout title="My shift"><Shifts /></Layout>} />
            <Route path="holidays" element={<Layout title="Holiday calendar"><Holidays /></Layout>} />
            <Route path="finance/payroll" element={<Layout title="Payroll"><ModuleAccessGuard module="Payroll" fallbackPath="/employee/dashboard"><PayrollPage /></ModuleAccessGuard></Layout>} />
            <Route path="payroll" element={<Navigate to="/employee/finance/payroll" replace />} />
            <Route path="finance/automation" element={<Navigate to="/employee/finance/payroll" replace />} />
            <Route path="payments" element={<Navigate to="/employee/finance/payroll" replace />} />
            <Route path="automation-payroll" element={<Navigate to="/employee/finance/payroll" replace />} />
            <Route path="performance" element={<Layout title="Performance"><ModuleAccessGuard module="Performance" fallbackPath="/employee/dashboard"><Performance /></ModuleAccessGuard></Layout>} />
            <Route path="documents" element={<Layout title="Documents"><Documents /></Layout>} />
            <Route path="profile" element={<Layout title="My profile"><Profile /></Layout>} />
            <Route path="settings" element={<Layout title="Settings"><ModuleAccessGuard module="Settings" fallbackPath="/employee/dashboard"><Settings /></ModuleAccessGuard></Layout>} />
            <Route path="support" element={<Layout title="Help & Support"><Support /></Layout>} />
            <Route path="*" element={<Navigate to="/employee/dashboard" replace />} />
          </Routes>
        </AttendanceProvider>
      </NotificationProvider>
    </ToastProvider>
  );
}

export default EmployeeModuleRoutes;
