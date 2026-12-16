import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  BriefcaseBusiness,
  Building2,
  CalendarClock,
  CalendarDays,
  Clock,
  Percent,
  RefreshCw,
  UserCheck,
  UserMinus,
  Users,
  UserX,
  Wallet,
} from "lucide-react";
import { useAuth } from "../../../auth/AuthContext.jsx";
import { subscribeLiveSync } from "../../../services/liveSync.js";
import { getDateKeyInTimezone, readAttendanceSettings } from "../services/attendanceSettings";
import { computeAdminKpis, fetchAdminDashboardData } from "../services/adminDashboardService";
import StatCard from "../components/StatCard";
import { ErrorState, PageHeader, useAdminToast } from "../components/EnterpriseKit";
import DashboardCharts from "../components/dashboard/DashboardCharts";
import DashboardSections from "../components/dashboard/DashboardSections";
import "../style/Dashboard.css";

const EMPTY_DATASET = { status: "ok", error: "", data: [] };

const INITIAL_STATE = {
  isBackend: false,
  fetchedAt: "",
  employees: EMPTY_DATASET,
  departments: EMPTY_DATASET,
  attendance: EMPTY_DATASET,
  leaves: EMPTY_DATASET,
  payrollRuns: EMPTY_DATASET,
  payslips: EMPTY_DATASET,
  jobs: EMPTY_DATASET,
  applicants: EMPTY_DATASET,
  performance: EMPTY_DATASET,
  auditLogs: EMPTY_DATASET,
  notifications: EMPTY_DATASET,
  holidays: EMPTY_DATASET,
};

const formatCurrencyInr = (val) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(Number(val || 0));

export default function Dashboard() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { showToast } = useAdminToast();
  const [attendanceSettings, setAttendanceSettings] = useState(readAttendanceSettings);
  const timezone = attendanceSettings?.timezone || "Asia/Kolkata";

  const [selectedDate, setSelectedDate] = useState(() => getDateKeyInTimezone(new Date(), timezone));
  const [timeframe, setTimeframe] = useState("monthly");
  const [data, setData] = useState(INITIAL_STATE);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [recruitmentModalOpen, setRecruitmentModalOpen] = useState(false);

  const loadDashboard = useCallback(async ({ silent = false } = {}) => {
    if (!silent) setLoading(true);
    else setRefreshing(true);

    try {
      const next = await fetchAdminDashboardData();
      setData(next);
    } catch (err) {
      showToast(err?.message || "Unable to refresh dashboard data.", "error");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadDashboard();
    const unsub = subscribeLiveSync(
      ["employees", "departments", "attendance", "leaves", "payroll", "recruitment", "performance", "audit", "notifications", "holidays", "settings"],
      () => loadDashboard({ silent: true }),
      { pollIntervalMs: 0, triggerOnFocus: false, debounceMs: 500 }
    );
    const onSettingsUpdate = () => setAttendanceSettings(readAttendanceSettings());
    window.addEventListener("hrms-attendance-settings-updated", onSettingsUpdate);
    return () => {
      unsub();
      window.removeEventListener("hrms-attendance-settings-updated", onSettingsUpdate);
    };
  }, [loadDashboard]);

  const kpis = useMemo(
    () =>
      computeAdminKpis({
        employees: data.employees.data,
        departments: data.departments.data,
        attendance: data.attendance.data,
        leaves: data.leaves.data,
        payrollRuns: data.payrollRuns.data,
        payslips: data.payslips.data,
        jobs: data.jobs.data,
        holidays: data.holidays.data,
        selectedDate,
        attendanceSettings,
      }),
    [data, selectedDate, attendanceSettings]
  );

  const failedEndpoints = useMemo(() => {
    const entries = [
      ["Employees", data.employees],
      ["Departments", data.departments],
      ["Attendance", data.attendance],
      ["Leaves", data.leaves],
      ["Payroll Runs", data.payrollRuns],
      ["Recruitment", data.jobs],
    ];
    return entries.filter(([, ds]) => ds.status !== "ok");
  }, [data]);

  const currentHour = new Date().getHours();
  const greeting = currentHour < 12 ? "Good morning" : currentHour < 17 ? "Good afternoon" : "Good evening";
  const firstName = String(user?.name || "Admin").trim().split(/\s+/)[0] || "Admin";

  const kpiCards = [
    {
      key: "total-employees",
      label: "Total Employees",
      value: kpis.totalEmployees,
      subtitle: "All registered staff records",
      icon: Users,
      tone: "teal",
      error: data.employees.error,
      onClick: () => navigate("/admin/employees/records?filter=all"),
    },
    {
      key: "active-employees",
      label: "Active Employees",
      value: kpis.activeEmployees,
      subtitle: "Currently active workforce",
      icon: UserCheck,
      tone: "emerald",
      error: data.employees.error,
      onClick: () => navigate("/admin/employees/records?filter=status:Active"),
    },
    {
      key: "inactive-employees",
      label: "Inactive Employees",
      value: kpis.inactiveEmployees,
      subtitle: "Deactivated or separated staff",
      icon: UserMinus,
      tone: "slate",
      error: data.employees.error,
      onClick: () => navigate("/admin/employees/records?filter=status:Inactive"),
    },
    {
      key: "present-today",
      label: "Employees Present Today",
      value: kpis.presentToday,
      subtitle: kpis.lateToday > 0 ? `${kpis.lateToday} late check-in(s)` : `Checked in on ${kpis.dateKey}`,
      icon: Clock,
      tone: "teal",
      error: data.attendance.error,
      onClick: () => navigate(`/admin/attendance/records?filter=Present&date=${encodeURIComponent(kpis.dateKey)}`),
    },
    {
      key: "absent-today",
      label: "Employees Absent Today",
      value: kpis.absentToday,
      subtitle: kpis.isHoliday ? "Company holiday — 0 marked absent" : "No punch or approved leave",
      icon: UserX,
      tone: "rose",
      error: data.attendance.error || data.employees.error,
      onClick: () => navigate(`/admin/attendance/records?filter=Absent&date=${encodeURIComponent(kpis.dateKey)}`),
    },
    {
      key: "on-leave",
      label: "Employees on Leave",
      value: kpis.onLeaveToday,
      subtitle: `Approved leave on ${kpis.dateKey}`,
      icon: CalendarDays,
      tone: "teal",
      error: data.leaves.error,
      onClick: () => navigate("/admin/leaves/records?filter=Approved"),
    },
    {
      key: "pending-leaves",
      label: "Pending Leave Requests",
      value: kpis.pendingLeaveRequests,
      subtitle: "Awaiting manager/admin approval",
      icon: CalendarClock,
      tone: "amber",
      error: data.leaves.error,
      onClick: () => navigate("/admin/leaves/records?filter=Pending"),
    },
    {
      key: "total-departments",
      label: "Total Departments",
      value: kpis.totalDepartments,
      subtitle: "Configured organization units",
      icon: Building2,
      tone: "teal",
      error: data.departments.error,
      onClick: () => navigate("/admin/departments"),
    },
    {
      key: "open-positions",
      label: "Open Positions",
      value: kpis.openPositions,
      subtitle: `${kpis.activeJobCount} active job posting(s)`,
      icon: BriefcaseBusiness,
      tone: "teal",
      error: data.jobs.error,
      onClick: () => setRecruitmentModalOpen(true),
    },
    {
      key: "total-payroll",
      label: "Total Payroll",
      value: formatCurrencyInr(kpis.totalPayrollAmount),
      subtitle: `Net for ${kpis.payrollPeriodLabel}`,
      icon: Wallet,
      tone: "teal",
      error: data.payrollRuns.error,
      onClick: () => navigate("/admin/payroll"),
    },
    {
      key: "pending-payroll",
      label: "Pending Payroll",
      value: kpis.pendingPayrollCount,
      subtitle: kpis.pendingPayrollAmount > 0 ? `${formatCurrencyInr(kpis.pendingPayrollAmount)} awaiting processing` : "Pending runs / payslips",
      icon: Wallet,
      tone: "amber",
      error: data.payrollRuns.error,
      onClick: () => navigate("/admin/payroll/records?filter=Pending"),
    },
    {
      key: "attendance-rate",
      label: "Employee Attendance Rate",
      value: `${kpis.attendanceRate}%`,
      subtitle: kpis.eligibleToday > 0 ? `${kpis.presentToday} of ${kpis.eligibleToday} eligible active` : "No eligible active employees",
      icon: Percent,
      tone: "emerald",
      error: data.attendance.error || data.employees.error,
      onClick: () => navigate("/admin/attendance"),
    },
  ];

  return (
    <div className="dashboard-page">
      <PageHeader
        eyebrow="ADMINISTRATION · EXECUTIVE OVERVIEW"
        title={`${greeting}, ${firstName}`}
        description="Real-time workforce, attendance, leave, payroll, and recruitment metrics from PostgreSQL."
        actions={
          <>
            <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12.5, fontWeight: 600, color: "var(--muted, #475569)" }}>
              <span>Date:</span>
              <input
                type="date"
                aria-label="Filter dashboard statistics by date"
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value || getDateKeyInTimezone(new Date(), timezone))}
                style={{ padding: "5px 10px", borderRadius: 8, border: "1px solid var(--line, #cbd5e1)", backgroundColor: "var(--input-bg, #ffffff)", color: "var(--ink, #0f172a)", fontSize: 13 }}
              />
            </label>
            <button
              type="button"
              className="ent-btn ent-btn-secondary"
              onClick={() => loadDashboard({ silent: true })}
              disabled={refreshing || loading}
            >
              <RefreshCw size={14} className={refreshing ? "animate-spin" : ""} />
              {refreshing ? "Refreshing..." : "Refresh"}
            </button>
          </>
        }
      />

      {failedEndpoints.length > 0 && (
        <ErrorState
          title="Some dashboard data sources could not be loaded"
          message={`Failed modules: ${failedEndpoints.map(([name, ds]) => `${name} (${ds.error})`).join(" · ")}`}
          onRetry={() => loadDashboard()}
        />
      )}

      {!data.isBackend && !loading && (
        <ErrorState
          title="No active backend session"
          message="Sign in with a backend account to view live PostgreSQL metrics. All statistics currently reflect an empty backend state (0)."
        />
      )}

      <section className="ent-kpi-grid" aria-label="Executive KPIs">
        {kpiCards.map((card) => (
          <StatCard
            key={card.key}
            label={card.label}
            value={card.value}
            subtitle={card.subtitle}
            icon={card.icon}
            tone={card.tone}
            loading={loading}
            error={card.error}
            onClick={card.onClick}
          />
        ))}
      </section>

      <DashboardCharts
        data={data}
        loading={loading}
        timeframe={timeframe}
        onTimeframeChange={setTimeframe}
        selectedDate={selectedDate}
        attendanceSettings={attendanceSettings}
        onRetry={() => loadDashboard()}
      />

      <DashboardSections
        data={data}
        kpis={kpis}
        loading={loading}
        selectedDate={selectedDate}
        attendanceSettings={attendanceSettings}
        onRefresh={() => loadDashboard({ silent: true })}
        recruitmentModalOpen={recruitmentModalOpen}
        onSetRecruitmentModalOpen={setRecruitmentModalOpen}
      />
    </div>
  );
}
