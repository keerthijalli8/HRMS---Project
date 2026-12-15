import { describe, it, expect } from 'vitest';
import {
  normalizeAssetStatus,
  isSuperAdminRole,
  isOrganizationalEmployee,
  computeItDashboardKpis,
  buildItAttendanceWorkspace,
  buildItLeaveWorkspace,
  resolveItDateRange,
} from './itAdminDataService.js';

describe('itAdminDataService', () => {
  const sampleEmployees = [
    { id: 'IT-1001', name: 'IT Admin', department: 'IT Infrastructure', designation: 'IT Lead', role: 'IT_ADMIN', is_active: 1 },
    { id: 'EMP-1002', name: 'Dev One', department: 'Engineering', designation: 'Software Engineer', role: 'EMPLOYEE', is_active: 1 },
  ];

  const sampleAssets = [
    { id: 'AST-1', status: 'assigned' },
    { id: 'AST-2', status: 'available' },
    { id: 'AST-3', status: 'in repair' },
  ];

  const sampleTickets = [
    { id: 'TKT-1', status: 'open', createdAt: '2026-12-14' },
    { id: 'TKT-2', status: 'resolved', createdAt: '2026-12-01' },
  ];

  it('normalizes PostgreSQL asset statuses accurately', () => {
    expect(normalizeAssetStatus('available')).toBe('available');
    expect(normalizeAssetStatus('in stock')).toBe('available');
    expect(normalizeAssetStatus('in repair')).toBe('maintenance');
    expect(normalizeAssetStatus('assigned')).toBe('assigned');
  });

  it('computes all 12 IT Admin KPIs from database arrays cleanly', () => {
    const kpis = computeItDashboardKpis({
      assets: sampleAssets,
      tickets: sampleTickets,
      pendingAccessRequests: [{ id: 'REQ-1', status: 'pending' }],
      employees: sampleEmployees,
      attendance: [{ employeeId: 'IT-1001', workDate: '2026-12-14', checkIn: '09:15 AM', status: 'Present' }],
      leaves: [{ id: 'LV-1', employeeId: 'IT-1001', status: 'Pending', startDate: '2026-12-20', endDate: '2026-12-21' }],
      holidays: [],
      currentUser: { employeeId: 'IT-1001', role: 'IT_ADMIN' },
      todayKey: '2026-12-14',
    });

    expect(kpis.totalAssets).toBe(3);
    expect(kpis.assignedAssets).toBe(1);
    expect(kpis.availableAssets).toBe(1);
    expect(kpis.maintenanceAssets).toBe(1);
    expect(kpis.activeSupportTickets).toBe(1);
    expect(kpis.pendingItRequests).toBe(2);
    expect(kpis.resolvedSupportTickets).toBe(1);
    expect(kpis.totalItEmployees).toBe(1);
    expect(kpis.presentToday).toBe(1);
    expect(kpis.absentToday).toBe(0);
    expect(kpis.pendingLeaveRequests).toBe(1);
  });

  it('computes attendance summary and working hours accurately', () => {
    const range = resolveItDateRange('today', '', '', new Date('2026-12-14T10:00:00Z'));
    const ws = buildItAttendanceWorkspace({
      employees: sampleEmployees,
      attendance: [
        { id: 'ATT-1', employeeId: 'IT-1001', workDate: '2026-12-14', checkIn: '09:00 AM', checkOut: '06:00 PM', breakMinutes: 60, status: 'Present' },
      ],
      leaves: [],
      holidays: [],
      range,
      currentUser: { employeeId: 'IT-1001', role: 'IT_ADMIN' },
    });

    expect(ws.summary.presentToday).toBe(1);
    expect(ws.summary.attendancePercentage).toBe(100);
    expect(ws.records[0].workingHours).toBe('8h 00m');
  });

  it('respects RBAC for IT_ADMIN vs SUPER_ADMIN on leave approval flags', () => {
    const itLeaves = buildItLeaveWorkspace({
      employees: sampleEmployees,
      leaves: [{ id: 'LV-1', employeeId: 'EMP-1002', status: 'Pending', startDate: '2026-12-20', endDate: '2026-12-20' }],
      permissions: { actions: { Leaves: { 'View Leave Requests': true, 'Apply for Leave': true, 'Approve Leave': false, 'Reject Leave': false } } },
      currentUser: { employeeId: 'IT-1001', role: 'IT_ADMIN' },
      todayKey: '2026-12-14',
    });
    expect(itLeaves.canApproveLeave).toBe(false);
    expect(itLeaves.canRejectLeave).toBe(false);

    const saLeaves = buildItLeaveWorkspace({
      employees: sampleEmployees,
      leaves: [{ id: 'LV-1', employeeId: 'EMP-1002', status: 'Pending', startDate: '2026-12-20', endDate: '2026-12-20' }],
      permissions: { actions: { Leaves: { 'Approve Leave': true, 'Reject Leave': true } } },
      currentUser: { employeeId: 'SA-9001', role: 'SUPER_ADMIN' },
      todayKey: '2026-12-14',
    });
    expect(saLeaves.canApproveLeave).toBe(true);
    expect(saLeaves.canRejectLeave).toBe(true);
  });

  it('excludes Super Admin from normal employee counts and attendance/leave rosters while preserving Super Admin privileges', () => {
    const withSuperAdmin = [
      ...sampleEmployees,
      { id: 'SA-9001', name: 'Super Admin', department: 'IT Infrastructure', designation: 'Super Administrator', role: 'SUPER_ADMIN', is_active: 1 },
      { id: 'ADM-1003', name: 'Org Admin', department: 'Administration', designation: 'Admin', role: 'ADMIN', is_active: 1 },
    ];

    expect(isSuperAdminRole(withSuperAdmin[2])).toBe(true);
    expect(isOrganizationalEmployee(withSuperAdmin[2])).toBe(false);
    expect(isOrganizationalEmployee(withSuperAdmin[3])).toBe(true);

    const kpis = computeItDashboardKpis({
      assets: sampleAssets,
      tickets: sampleTickets,
      employees: withSuperAdmin,
      attendance: [],
      leaves: [{ id: 'LV-SA', employeeId: 'SA-9001', status: 'Pending', startDate: '2026-12-20', endDate: '2026-12-20' }],
      holidays: [],
      currentUser: { employeeId: 'SA-9001', role: 'SUPER_ADMIN' },
      todayKey: '2026-12-14',
    });

    expect(kpis.totalItEmployees).toBe(1);
    expect(kpis.totalOrgEmployees).toBe(3);
    expect(kpis.absentToday).toBe(3);
    expect(kpis.pendingLeaveRequests).toBe(0);
    expect(kpis.hasOrgAttendanceScope).toBe(true);

    const range = resolveItDateRange('today', '', '', new Date('2026-12-14T10:00:00Z'));
    const attWs = buildItAttendanceWorkspace({
      employees: withSuperAdmin,
      attendance: [],
      leaves: [],
      holidays: [],
      range,
      currentUser: { employeeId: 'SA-9001', role: 'SUPER_ADMIN' },
    });

    expect(attWs.summary.totalEmployees).toBe(3);
    expect(attWs.records.some((r) => r.employeeId === 'SA-9001')).toBe(false);
    expect(attWs.records.some((r) => r.employeeId === 'ADM-1003')).toBe(true);
    expect(attWs.summary.hasOrgScope).toBe(true);
  });
});
