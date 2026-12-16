import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { ChartCard } from "../EnterpriseKit";
import { useCompanyTheme } from "../../context/CompanyThemeContext";
import { useTheme } from "../../../../context/ThemeContext.jsx";
import {
  buildAttendanceTrendSeries,
  buildDepartmentDistribution,
  buildEmployeeGrowthSeries,
  buildLeaveStatsSeries,
  buildPayrollTrendSeries,
  buildRecruitmentPipeline,
  buildWorkModeDistribution,
} from "../../services/adminDashboardService";

const CHART_COLORS = {
  navy: "#1e3a8a",
  blue: "#2563eb",
  sky: "#60a5fa",
  emerald: "#059669",
  amber: "#d97706",
  rose: "#dc2626",
  slate: "#64748b",
};

const WORK_MODE_COLORS = ["#1e3a8a", "#2563eb", "#059669"];
const formatInrShort = (val) => {
  const num = Number(val || 0);
  if (num >= 100000) return `₹${(num / 100000).toFixed(1)}L`;
  if (num >= 1000) return `₹${(num / 1000).toFixed(0)}k`;
  return `₹${num}`;
};

export default function DashboardCharts({
  data,
  loading,
  timeframe,
  onTimeframeChange,
  selectedDate,
  attendanceSettings,
  onRetry,
}) {
  const { adminTheme = "light" } = useCompanyTheme() || {};
  const { isDark } = useTheme();
  const isClassic = adminTheme === "classic";
  const useDarkChart = isDark || isClassic;
  const gridStroke = useDarkChart ? "rgba(148, 163, 184, 0.18)" : "#e2e8f0";
  const axisTickFill = useDarkChart ? "#cbd5e1" : "#64748b";
  const tooltipStyle = useDarkChart
    ? {
        backgroundColor: "#1e293b",
        border: "1px solid #334155",
        borderRadius: "10px",
        color: "#f8fafc",
        fontSize: "12px",
      }
    : undefined;
  const primaryBarColor = useDarkChart ? "#14b8a6" : CHART_COLORS.navy;
  const secondaryBarColor = useDarkChart ? "#38bdf8" : CHART_COLORS.blue;
  const modeColors = useDarkChart ? ["#14b8a6", "#38bdf8", "#a78bfa"] : WORK_MODE_COLORS;

  const attendanceTrend = buildAttendanceTrendSeries(
    data.attendance.data,
    timeframe,
    selectedDate,
    attendanceSettings
  );
  const growthSeries = buildEmployeeGrowthSeries(data.employees.data, timeframe);
  const deptSeries = buildDepartmentDistribution(data.employees.data, data.departments.data);
  const leaveStats = buildLeaveStatsSeries(data.leaves.data, timeframe, selectedDate);
  const payrollSeries = buildPayrollTrendSeries(data.payrollRuns.data, data.payslips.data);
  const workModeSeries = buildWorkModeDistribution(data.employees.data);
  const recruitmentData = buildRecruitmentPipeline(data.jobs.data, data.applicants.data);

  const timeframeToggle = (
    <div className="ent-segmented" role="group" aria-label="Chart timeframe">
      {[
        ["weekly", "Weekly"],
        ["monthly", "Monthly"],
        ["yearly", "Yearly"],
      ].map(([key, label]) => (
        <button
          key={key}
          type="button"
          className={timeframe === key ? "is-active" : ""}
          onClick={() => onTimeframeChange(key)}
        >
          {label}
        </button>
      ))}
    </div>
  );

  return (
    <section aria-label="Dashboard analytics charts">
      <div className="ent-charts-grid">
        {/* 1. Attendance Trends */}
        <ChartCard
          className="is-wide"
          title="Attendance Trends"
          subtitle={`Check-ins, late arrivals, and check-outs (${timeframe} view)`}
          action={timeframeToggle}
          loading={loading}
          error={data.attendance.error}
          empty={!attendanceTrend.length}
          emptyDescription="No attendance records available for the selected timeframe."
          onRetry={onRetry}
        >
          <ResponsiveContainer width="100%" height={245}>
            <AreaChart data={attendanceTrend} margin={{ top: 8, right: 16, left: -12, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} />
              <XAxis dataKey="label" tick={{ fontSize: 11, fill: axisTickFill }} />
              <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: axisTickFill }} />
              <Tooltip contentStyle={tooltipStyle} />
              <Legend wrapperStyle={{ fontSize: 12, color: axisTickFill }} />
              <Area type="monotone" dataKey="present" name="On Time" stroke={secondaryBarColor} fill={isClassic ? "rgba(155, 140, 255, 0.22)" : "#dbeafe"} strokeWidth={2} />
              <Area type="monotone" dataKey="late" name="Late" stroke={isClassic ? "#fcd34d" : CHART_COLORS.amber} fill={isClassic ? "rgba(252, 211, 77, 0.2)" : "#fef3c7"} strokeWidth={2} />
              <Area type="monotone" dataKey="checkedOut" name="Checked Out" stroke={primaryBarColor} fill={isClassic ? "rgba(110, 231, 208, 0.22)" : "#d1fae5"} strokeWidth={2} />
            </AreaChart>
          </ResponsiveContainer>
        </ChartCard>

        {/* 2. Employee Growth Trends */}
        <ChartCard
          title="Employee Growth Trends"
          subtitle="New joiners and cumulative workforce headcount"
          loading={loading}
          error={data.employees.error}
          empty={!growthSeries.length}
          emptyDescription="No employee joining dates found to plot growth."
          onRetry={onRetry}
        >
          <ResponsiveContainer width="100%" height={235}>
            <LineChart data={growthSeries} margin={{ top: 8, right: 16, left: -12, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} />
              <XAxis dataKey="label" tick={{ fontSize: 11, fill: axisTickFill }} />
              <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: axisTickFill }} />
              <Tooltip contentStyle={tooltipStyle} />
              <Legend wrapperStyle={{ fontSize: 12, color: axisTickFill }} />
              <Line type="monotone" dataKey="headcount" name="Total Headcount" stroke={primaryBarColor} strokeWidth={2.5} dot={{ r: 3 }} />
              <Line type="monotone" dataKey="joined" name="New Joiners" stroke={secondaryBarColor} strokeWidth={2} dot={{ r: 3 }} />
            </LineChart>
          </ResponsiveContainer>
        </ChartCard>

        {/* 3. Department-wise Employee Distribution */}
        <ChartCard
          title="Department-wise Employee Distribution"
          subtitle="Active employees grouped by department"
          loading={loading}
          error={data.employees.error || data.departments.error}
          empty={!deptSeries.length}
          emptyDescription="No departments or active employees recorded."
          onRetry={onRetry}
        >
          <ResponsiveContainer width="100%" height={235}>
            <BarChart data={deptSeries} margin={{ top: 8, right: 16, left: -12, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} />
              <XAxis dataKey="department" tick={{ fontSize: 11, fill: axisTickFill }} interval={0} angle={-12} textAnchor="end" height={44} />
              <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: axisTickFill }} />
              <Tooltip contentStyle={tooltipStyle} />
              <Legend wrapperStyle={{ fontSize: 12, color: axisTickFill }} />
              <Bar dataKey="count" name="Active Employees" fill={primaryBarColor} radius={[6, 6, 0, 0]} maxBarSize={38} />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>

        {/* 4. Leave Statistics */}
        <ChartCard
          title="Leave Statistics"
          subtitle={`Leave requests by type and status (${timeframe})`}
          loading={loading}
          error={data.leaves.error}
          empty={!leaveStats.byType.length}
          emptyDescription="No leave requests recorded for this timeframe."
          onRetry={onRetry}
        >
          <ResponsiveContainer width="100%" height={235}>
            <BarChart data={leaveStats.byType} margin={{ top: 8, right: 16, left: -12, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} />
              <XAxis dataKey="leaveType" tick={{ fontSize: 11, fill: axisTickFill }} />
              <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: axisTickFill }} />
              <Tooltip contentStyle={tooltipStyle} />
              <Legend wrapperStyle={{ fontSize: 12, color: axisTickFill }} />
              <Bar dataKey="approved" name="Approved" stackId="lv" fill={isClassic ? "#5eead4" : CHART_COLORS.emerald} />
              <Bar dataKey="pending" name="Pending" stackId="lv" fill={isClassic ? "#fcd34d" : CHART_COLORS.amber} />
              <Bar dataKey="rejected" name="Rejected" stackId="lv" fill={isClassic ? "#fda4af" : CHART_COLORS.rose} radius={[6, 6, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>

        {/* 5. Payroll Overview */}
        <ChartCard
          title="Payroll Overview"
          subtitle="Gross, deductions, and net payroll by period"
          loading={loading}
          error={data.payrollRuns.error || data.payslips.error}
          empty={!payrollSeries.length}
          emptyDescription="No payroll runs or payslips processed yet."
          onRetry={onRetry}
        >
          <ResponsiveContainer width="100%" height={235}>
            <BarChart data={payrollSeries} margin={{ top: 8, right: 16, left: 4, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} />
              <XAxis dataKey="period" tick={{ fontSize: 11, fill: axisTickFill }} />
              <YAxis tickFormatter={formatInrShort} tick={{ fontSize: 11, fill: axisTickFill }} />
              <Tooltip contentStyle={tooltipStyle} formatter={(v) => `₹${Number(v || 0).toLocaleString("en-IN")}`} />
              <Legend wrapperStyle={{ fontSize: 12, color: axisTickFill }} />
              <Bar dataKey="gross" name="Gross Salary" fill={primaryBarColor} radius={[4, 4, 0, 0]} />
              <Bar dataKey="net" name="Net Payable" fill={secondaryBarColor} radius={[4, 4, 0, 0]} />
              <Bar dataKey="deductions" name="Deductions" fill={isClassic ? "#93c5fd" : CHART_COLORS.slate} radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>

        {/* 6. Employee Work Mode Distribution */}
        <ChartCard
          title="Work Mode Distribution"
          subtitle="Active workforce split across Office, Hybrid, and Remote"
          loading={loading}
          error={data.employees.error}
          empty={!workModeSeries.length}
          emptyDescription="No active employee work mode records available."
          onRetry={onRetry}
        >
          <ResponsiveContainer width="100%" height={235}>
            <PieChart>
              <Pie
                data={workModeSeries}
                dataKey="value"
                nameKey="name"
                cx="50%"
                cy="48%"
                innerRadius={52}
                outerRadius={82}
                paddingAngle={3}
              >
                {workModeSeries.map((entry, index) => (
                  <Cell key={entry.name} fill={modeColors[index % modeColors.length]} />
                ))}
              </Pie>
              <Tooltip contentStyle={tooltipStyle} />
              <Legend wrapperStyle={{ fontSize: 12, color: axisTickFill }} />
            </PieChart>
          </ResponsiveContainer>
        </ChartCard>

        {/* 7. Recruitment Overview */}
        <ChartCard
          title="Recruitment Pipeline"
          subtitle="Candidate counts across hiring stages"
          loading={loading}
          error={data.applicants.error || data.jobs.error}
          empty={!recruitmentData.pipeline.length}
          emptyDescription="No recruitment applicants recorded in the pipeline."
          onRetry={onRetry}
        >
          <ResponsiveContainer width="100%" height={235}>
            <BarChart data={recruitmentData.pipeline} margin={{ top: 8, right: 16, left: -12, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} />
              <XAxis dataKey="stage" tick={{ fontSize: 11, fill: axisTickFill }} />
              <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: axisTickFill }} />
              <Tooltip contentStyle={tooltipStyle} />
              <Legend wrapperStyle={{ fontSize: 12, color: axisTickFill }} />
              <Bar dataKey="count" name="Candidates" fill={primaryBarColor} radius={[6, 6, 0, 0]} maxBarSize={40} />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>
      </div>
    </section>
  );
}
