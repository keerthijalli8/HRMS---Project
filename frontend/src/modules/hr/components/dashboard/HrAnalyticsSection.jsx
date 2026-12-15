import React, { useState } from 'react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  ComposedChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import { HrChartCard } from '../enterprise/HrUi.jsx';

const PALETTE = ['#2563eb', '#0f172a', '#059669', '#d97706', '#0284c7', '#dc2626', '#64748b'];

function SegmentedSwitch({ options, value, onChange }) {
  return (
    <div className="inline-flex items-center p-0.5 rounded-lg bg-slate-100 border border-slate-200">
      {options.map((opt) => (
        <button
          key={opt.key}
          type="button"
          onClick={() => onChange(opt.key)}
          className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition cursor-pointer ${
            value === opt.key
              ? 'bg-white text-teal-700 shadow-sm'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          {opt.label}
        </button>
      ))}
    </div>
  );
}

export function HrAnalyticsSection({
  analytics,
  data,
  loading,
  rangeLabel,
  onRetry,
}) {
  const [workforceView, setWorkforceView] = useState('department');
  const [leaveView, setLeaveView] = useState('status');

  const statusData = analytics?.employeeStatusSeries || [];
  const deptData = analytics?.departmentDistribution || [];
  const desigData = analytics?.designationDistribution || [];
  const genderData = analytics?.genderDistribution || [];
  const attendanceTrend = analytics?.attendanceTrend || [];
  const leaveByStatus = analytics?.leaveByStatus || [];
  const leaveByType = analytics?.leaveByType || [];
  const leaveMonthly = analytics?.leaveMonthlyTrend || [];
  const recruitmentFunnel = analytics?.recruitmentFunnel || [];
  const growthTrend = analytics?.growthTrend || [];

  const activeWorkforceData =
    workforceView === 'department'
      ? deptData
      : workforceView === 'designation'
      ? desigData
      : genderData;

  return (
    <section aria-label="HR Analytics and Charts" className="space-y-4">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* A. Employee Overview */}
        <HrChartCard
          className="lg:col-span-5"
          title="Employee Overview"
          subtitle="Total workforce breakdown by employment status"
          loading={loading}
          error={data?.employees?.error}
          empty={statusData.length === 0}
          emptyDescription="No employee records found in the database."
          onRetry={onRetry}
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
            <div className="h-[220px]">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={statusData}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={52}
                    outerRadius={80}
                    paddingAngle={3}
                  >
                    {statusData.map((_, idx) => (
                      <Cell key={idx} fill={PALETTE[idx % PALETTE.length]} />
                    ))}
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
            </div>
            <div className="space-y-2">
              {statusData.map((row, idx) => (
                <div
                  key={row.name}
                  className="flex items-center justify-between px-3 py-2 rounded-lg bg-slate-50 border border-slate-100"
                >
                  <span className="flex items-center gap-2 text-xs font-medium text-slate-700">
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: PALETTE[idx % PALETTE.length] }}
                    />
                    <span>{row.name}</span>
                  </span>
                  <span className="text-xs font-bold text-slate-900 tabular-nums">{row.value}</span>
                </div>
              ))}
            </div>
          </div>
        </HrChartCard>

        {/* B. Workforce Distribution */}
        <HrChartCard
          className="lg:col-span-7"
          title="Workforce Distribution"
          subtitle="Active headcount across organizational units"
          action={
            <SegmentedSwitch
              value={workforceView}
              onChange={setWorkforceView}
              options={[
                { key: 'department', label: 'Department' },
                { key: 'designation', label: 'Designation' },
                { key: 'gender', label: 'Gender' },
              ]}
            />
          }
          loading={loading}
          error={data?.employees?.error || data?.departments?.error}
          empty={activeWorkforceData.length === 0}
          emptyTitle={workforceView === 'gender' ? 'Gender data not recorded' : 'No workforce breakdown available'}
          emptyDescription={
            workforceView === 'gender'
              ? 'Gender distribution appears automatically when employees record gender on their profile.'
              : 'Add employees or departments to view workforce distribution.'
          }
          onRetry={onRetry}
        >
          <div className="h-[220px]">
            {workforceView === 'gender' ? (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={genderData}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={48}
                    outerRadius={82}
                    paddingAngle={4}
                  >
                    {genderData.map((_, idx) => (
                      <Cell key={idx} fill={PALETTE[idx % PALETTE.length]} />
                    ))}
                  </Pie>
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                </PieChart>
              </ResponsiveContainer>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={activeWorkforceData} margin={{ top: 8, right: 16, left: -12, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#475569' }} interval={0} angle={-12} textAnchor="end" height={46} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#475569' }} />
                  <Tooltip />
                  <Bar dataKey="count" name="Employees" fill="#2563eb" radius={[6, 6, 0, 0]} maxBarSize={42} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </HrChartCard>

        {/* C. Attendance Analytics */}
        <HrChartCard
          className="lg:col-span-7"
          title="Attendance Analytics"
          subtitle={`Daily present, late arrivals, and absent counts (${rangeLabel})`}
          loading={loading}
          error={data?.attendance?.error}
          empty={attendanceTrend.length === 0}
          emptyTitle="No attendance records in period"
          emptyDescription="Employees have not punched in yet for the selected date range."
          onRetry={onRetry}
        >
          <div className="h-[240px]">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={attendanceTrend} margin={{ top: 8, right: 16, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#475569' }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#475569' }} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Area type="monotone" dataKey="present" name="Present" stroke="#2563eb" fill="#dbeafe" strokeWidth={2} />
                <Area type="monotone" dataKey="late" name="Late Arrivals" stroke="#d97706" fill="#fef3c7" strokeWidth={2} />
                <Area type="monotone" dataKey="absent" name="Absent" stroke="#dc2626" fill="#fee2e2" strokeWidth={2} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </HrChartCard>

        {/* D. Leave Analytics */}
        <HrChartCard
          className="lg:col-span-5"
          title="Leave Analytics"
          subtitle={`Leave requests overview (${rangeLabel})`}
          action={
            <SegmentedSwitch
              value={leaveView}
              onChange={setLeaveView}
              options={[
                { key: 'status', label: 'Status' },
                { key: 'type', label: 'Type' },
                { key: 'monthly', label: 'Monthly' },
              ]}
            />
          }
          loading={loading}
          error={data?.leaves?.error}
          empty={
            leaveView === 'status'
              ? leaveByStatus.length === 0
              : leaveView === 'type'
              ? leaveByType.length === 0
              : leaveMonthly.length === 0
          }
          emptyTitle="No leave requests in period"
          emptyDescription="Approved, pending, and rejected leaves will chart here once submitted."
          onRetry={onRetry}
        >
          <div className="h-[240px]">
            {leaveView === 'status' ? (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={leaveByStatus}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={50}
                    outerRadius={82}
                    paddingAngle={4}
                  >
                    {leaveByStatus.map((_, idx) => (
                      <Cell key={idx} fill={PALETTE[idx % PALETTE.length]} />
                    ))}
                  </Pie>
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                </PieChart>
              </ResponsiveContainer>
            ) : leaveView === 'type' ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={leaveByType} margin={{ top: 8, right: 16, left: -12, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#475569' }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#475569' }} />
                  <Tooltip />
                  <Bar dataKey="count" name="Requests" fill="#0284c7" radius={[6, 6, 0, 0]} maxBarSize={44} />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={leaveMonthly} margin={{ top: 8, right: 16, left: -12, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#475569' }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#475569' }} />
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Bar dataKey="requests" name="Requests" fill="#2563eb" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="approved" name="Approved" fill="#059669" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </HrChartCard>

        {/* E. Recruitment Analytics */}
        <HrChartCard
          className="lg:col-span-6"
          title="Recruitment Analytics"
          subtitle="Open positions and candidate hiring pipeline"
          loading={loading}
          error={data?.jobs?.error || data?.applicants?.error}
          empty={recruitmentFunnel.every((item) => item.count === 0)}
          emptyTitle="No active recruitment data"
          emptyDescription="Create job postings and track candidates in Recruitment to populate funnel metrics."
          onRetry={onRetry}
        >
          <div className="h-[240px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={recruitmentFunnel} margin={{ top: 8, right: 16, left: -12, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="stage" tick={{ fontSize: 11, fill: '#475569' }} interval={0} angle={-10} textAnchor="end" height={42} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#475569' }} />
                <Tooltip />
                <Bar dataKey="count" name="Count" fill="#0f172a" radius={[6, 6, 0, 0]} maxBarSize={40} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </HrChartCard>

        {/* F. Employee Growth */}
        <HrChartCard
          className="lg:col-span-6"
          title="Employee Growth & Turnover"
          subtitle={`Monthly new joiners, exits, and workforce trend (${rangeLabel})`}
          loading={loading}
          error={data?.employees?.error || data?.offboarding?.error}
          empty={growthTrend.length === 0}
          emptyTitle="No growth trend points"
          emptyDescription="Select a wider date range or add joining dates to visualize workforce growth."
          onRetry={onRetry}
        >
          <div className="h-[240px]">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={growthTrend} margin={{ top: 8, right: 16, left: -12, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#475569' }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#475569' }} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="joiners" name="New Joiners" fill="#059669" radius={[4, 4, 0, 0]} maxBarSize={32} />
                <Bar dataKey="exits" name="Exits" fill="#dc2626" radius={[4, 4, 0, 0]} maxBarSize={32} />
                <Line type="monotone" dataKey="headcount" name="Workforce Headcount" stroke="#2563eb" strokeWidth={2.5} dot={{ r: 3 }} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </HrChartCard>
      </div>
    </section>
  );
}
