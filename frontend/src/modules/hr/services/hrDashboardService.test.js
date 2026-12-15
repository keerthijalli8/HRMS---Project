import { describe, it, expect } from 'vitest';
import {
  resolveDateRange,
  computeHrKpis,
  buildHrAnalytics,
  buildOperationalLists,
} from './hrDashboardService.js';

describe('hrDashboardService', () => {
  const sampleEmployees = [
    {
      id: 'EMP-1',
      name: 'Asha Rao',
      department: 'Engineering',
      designation: 'Software Engineer',
      isActive: true,
      status: 'Active',
      joiningDate: '2024-12-20',
      dob: '1996-12-25',
      gender: 'Female',
    },
    {
      id: 'EMP-2',
      name: 'Vikram Dev',
      department: 'Engineering',
      designation: 'Tech Lead',
      isActive: true,
      status: 'Active',
      joiningDate: '2026-12-05',
      dob: '',
      gender: 'Male',
    },
    {
      id: 'EMP-3',
      name: 'Neha Singh',
      department: 'Human Resources',
      designation: 'HR Lead',
      isActive: false,
      status: 'Inactive',
      joiningDate: '2023-03-10',
      lastWorkingDate: '2026-12-10',
      dob: '',
      gender: 'Female',
    },
  ];

  const range = resolveDateRange('30d', '', '', new Date('2026-12-14T10:00:00Z'));

  it('computes accurate database-backed KPIs without fabrications', () => {
    const kpis = computeHrKpis({
      employees: sampleEmployees,
      attendance: [
        { employeeId: 'EMP-1', workDate: '2026-12-14', checkIn: '09:15 AM', status: 'Present' },
      ],
      leaves: [
        { id: 'L1', employeeId: 'EMP-2', status: 'Approved', startDate: '2026-12-14', endDate: '2026-12-14', leaveType: 'Casual Leave' },
        { id: 'L2', employeeId: 'EMP-1', status: 'Pending', startDate: '2026-12-18', endDate: '2026-12-19', leaveType: 'Sick Leave' },
      ],
      jobs: [{ id: 'J1', title: 'QA Lead', status: 'Active', openings: 2 }],
      applicants: [
        { id: 'A1', stage: 'Interview' },
        { id: 'A2', stage: 'Rejected' },
      ],
      offboarding: [],
      holidays: [],
      range,
    });

    expect(kpis.totalEmployees).toBe(3);
    expect(kpis.activeEmployees).toBe(2);
    expect(kpis.newJoiners).toBe(1);
    expect(kpis.employeesOnLeave).toBe(1);
    expect(kpis.presentToday).toBe(1);
    expect(kpis.absentToday).toBe(0);
    expect(kpis.attendanceRate).toBe(100);
    expect(kpis.pendingLeaveRequests).toBe(1);
    expect(kpis.openJobPositions).toBe(1);
    expect(kpis.candidatesInPipeline).toBe(1);
    expect(kpis.upcomingBirthdays).toBe(1);
    expect(kpis.upcomingAnniversaries).toBe(1);
    expect(kpis.exitCount).toBe(1);
    expect(kpis.attritionRate).toBe(33.3);
  });

  it('builds analytics and operational datasets cleanly', () => {
    const kpis = computeHrKpis({
      employees: sampleEmployees,
      attendance: [],
      leaves: [],
      jobs: [{ id: 'J1', title: 'QA Lead', status: 'Active', openings: 1 }],
      applicants: [{ id: 'A1', stage: 'Screening' }],
      offboarding: [],
      holidays: [{ id: 'H1', title: 'New Year', holidayDate: '2027-01-01' }],
      range,
    });
    const analytics = buildHrAnalytics({
      employees: sampleEmployees,
      departments: [{ id: 'D1', name: 'Engineering' }],
      attendance: [],
      leaves: [],
      jobs: [{ id: 'J1', title: 'QA Lead', status: 'Active', openings: 1 }],
      applicants: [{ id: 'A1', stage: 'Screening' }],
      offboarding: [],
      range,
    });
    const ops = buildOperationalLists({
      employees: sampleEmployees,
      leaves: [],
      jobs: [{ id: 'J1', title: 'QA Lead', status: 'Active' }],
      applicants: [{ id: 'A1', stage: 'Screening' }],
      holidays: [{ id: 'H1', title: 'New Year', holidayDate: '2027-01-01' }],
      auditLogs: [],
      announcements: [],
      onboarding: [],
      offboarding: [],
      kpis,
      todayKey: '2026-12-14',
    });

    expect(analytics.departmentDistribution[0]).toEqual({ name: 'Engineering', count: 2 });
    expect(analytics.genderDistribution.length).toBe(2);
    expect(analytics.recruitmentFunnel.find((x) => x.stage === 'Screening')?.count).toBe(1);
    expect(ops.upcomingHolidays.length).toBe(1);
    expect(ops.upcomingAnniversaries.length).toBe(1);
  });
});
