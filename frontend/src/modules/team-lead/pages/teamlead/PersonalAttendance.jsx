import React from 'react';
import { ToastProvider } from '../../../employee/context/ToastContext.jsx';
import { AttendanceProvider as EmployeeAttendanceProvider } from '../../../employee/context/AttendanceContext.jsx';
import { Attendance as EmployeeAttendance } from '../../../employee/pages/Attendance.jsx';
import '../../../employee/styles/employee.css';

export const PersonalAttendance = () => (
  <ToastProvider>
    <EmployeeAttendanceProvider>
      <div className="mod-employee">
        <EmployeeAttendance compact />
      </div>
    </EmployeeAttendanceProvider>
  </ToastProvider>
);

export const MyAttendance = PersonalAttendance;

export default PersonalAttendance;
