import { describe, expect, it } from "vitest";
import {
  buildAttendanceTrendSeries,
  buildDepartmentDistribution,
  buildEmployeeGrowthSeries,
  buildLeaveStatsSeries,
  buildPayrollTrendSeries,
  buildRecruitmentPipeline,
  buildWorkModeDistribution,
  computeAdminKpis,
} from "./adminDashboardService";

describe("adminDashboardService", () => {
  it("returns zeros for empty backend responses", () => {
    const kpis = computeAdminKpis({
      employees: [],
      departments: [],
      attendance: [],
      leaves: [],
      payrollRuns: [],
      payslips: [],
      jobs: [],
      holidays: [],
      selectedDate: "2026-12-14",
    });

    expect(kpis.totalEmployees).toBe(0);
    expect(kpis.activeEmployees).toBe(0);
    expect(kpis.inactiveEmployees).toBe(0);
    expect(kpis.presentToday).toBe(0);
    expect(kpis.absentToday).toBe(0);
    expect(kpis.onLeaveToday).toBe(0);
    expect(kpis.pendingLeaveRequests).toBe(0);
    expect(kpis.totalDepartments).toBe(0);
    expect(kpis.openPositions).toBe(0);
    expect(kpis.totalPayrollAmount).toBe(0);
    expect(kpis.pendingPayrollCount).toBe(0);
    expect(kpis.attendanceRate).toBe(0);
  });

  it("computes all 12 KPIs accurately excluding inactive and on-leave employees from absent/rate denominator", () => {
    const employees = [
      { id: "E1", name: "Alice", department: "Engineering", is_active: 1, status: "Active", workMode: "Office", joiningDate: "2026-10-01" },
      { id: "E2", name: "Bob", department: "Engineering", is_active: 1, status: "Active", workMode: "Hybrid", joiningDate: "2026-11-05" },
      { id: "E3", name: "Carol", department: "HR", is_active: 1, status: "Active", workMode: "Office", joiningDate: "2026-11-20" },
      { id: "E4", name: "Dave", department: "HR", is_active: 1, status: "Active", workMode: "Remote", joiningDate: "2026-12-01" },
      { id: "E5", name: "Eve", department: "Sales", is_active: 0, status: "Inactive", workMode: "Office", joiningDate: "2025-01-10" },
    ];
    const departments = [
      { id: "D1", name: "Engineering" },
      { id: "D2", name: "HR" },
      { id: "D3", name: "Sales" },
    ];
    const attendance = [
      { id: "A1", employeeId: "E1", workDate: "2026-12-14", checkIn: "09:05 AM", checkOut: "06:00 PM", status: "Present" },
      { id: "A2", employeeId: "E2", workDate: "2026-12-14", checkIn: "09:40 AM", checkOut: "", status: "Late" },
    ];
    const leaves = [
      { id: "L1", employeeId: "E3", leaveType: "Casual Leave", startDate: "2026-12-14", endDate: "2026-12-15", status: "Approved" },
      { id: "L2", employeeId: "E4", leaveType: "Sick Leave", startDate: "2026-12-16", endDate: "2026-12-16", status: "Pending" },
    ];
    const payrollRuns = [
      { id: "R1", payPeriod: "2026-12-01", status: "draft", totalGross: 200000, totalDeductions: 20000, totalNet: 180000 },
    ];
    const jobs = [
      { id: "J1", title: "React Dev", department: "Engineering", openings: 3, status: "Active" },
      { id: "J2", title: "Closed Role", department: "Sales", openings: 2, status: "Closed" },
    ];

    const kpis = computeAdminKpis({
      employees,
      departments,
      attendance,
      leaves,
      payrollRuns,
      payslips: [],
      jobs,
      holidays: [],
      selectedDate: "2026-12-14",
    });

    expect(kpis.totalEmployees).toBe(5);
    expect(kpis.activeEmployees).toBe(4);
    expect(kpis.inactiveEmployees).toBe(1);
    expect(kpis.presentToday).toBe(2);
    expect(kpis.lateToday).toBe(1);
    expect(kpis.onLeaveToday).toBe(1);
    expect(kpis.absentToday).toBe(1); // E4 is neither present nor on approved leave
    expect(kpis.pendingLeaveRequests).toBe(1);
    expect(kpis.totalDepartments).toBe(3);
    expect(kpis.openPositions).toBe(3);
    expect(kpis.totalPayrollAmount).toBe(180000);
    expect(kpis.pendingPayrollCount).toBe(1);
    expect(kpis.eligibleToday).toBe(3); // 4 active - 1 on leave
    expect(kpis.attendanceRate).toBe(66.7);
  });

  it("builds chart datasets cleanly from backend arrays", () => {
    const employees = [
      { id: "E1", department: "Engineering", is_active: 1, workMode: "Office", joiningDate: "2026-11-01" },
      { id: "E2", department: "Engineering", is_active: 1, workMode: "Hybrid", joiningDate: "2026-12-01" },
    ];
    const departments = [{ id: "D1", name: "Engineering" }];
    const attendance = [
      { employeeId: "E1", workDate: "2026-12-14", checkIn: "09:00 AM", checkOut: "06:00 PM", status: "Present" },
    ];
    const leaves = [{ leaveType: "Casual Leave", startDate: "2026-12-14", status: "Approved" }];
    const runs = [{ payPeriod: "2026-12-01", totalGross: 100000, totalDeductions: 10000, totalNet: 90000 }];
    const jobs = [{ department: "Engineering", openings: 2, status: "Active" }];
    const applicants = [{ stage: "Interview" }, { stage: "Applied" }];

    expect(buildAttendanceTrendSeries(attendance, "monthly", "2026-12-14").length).toBeGreaterThan(0);
    expect(buildEmployeeGrowthSeries(employees, "monthly")).toHaveLength(2);
    expect(buildDepartmentDistribution(employees, departments)).toEqual([{ department: "Engineering", count: 2 }]);
    expect(buildLeaveStatsSeries(leaves, "monthly", "2026-12-14").byType[0].approved).toBe(1);
    expect(buildPayrollTrendSeries(runs, [])[0].net).toBe(90000);
    expect(buildWorkModeDistribution(employees)).toEqual([
      { name: "Office", value: 1 },
      { name: "Hybrid", value: 1 },
    ]);
    expect(buildRecruitmentPipeline(jobs, applicants).pipeline.find((p) => p.stage === "Interview").count).toBe(1);
  });
});
