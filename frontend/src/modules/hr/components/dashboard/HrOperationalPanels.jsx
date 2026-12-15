import React, { useState } from 'react';
import {
  UserPlus,
  Briefcase,
  CalendarCheck2,
  BarChart3,
  Users,
  Megaphone,
  Check,
  X,
  Eye,
  Cake,
  Award,
  Calendar,
  Activity,
  ArrowRight,
} from 'lucide-react';
import {
  HrSectionCard,
  HrStatusBadge,
  HrEmptyState,
  HrLoadingSkeleton,
  HrConfirmModal,
} from '../enterprise/HrUi.jsx';
import { approveLeaveRequest, rejectLeaveRequest, canUserApproveLeave } from '../../services/leaveService.js';

function getInitials(name) {
  return (
    String(name || 'HR')
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((p) => p[0])
      .join('')
      .toUpperCase() || 'HR'
  );
}

export function HrOperationalPanels({
  currentUser,
  ops,
  kpis,
  loading,
  onNavigate,
  onRefresh,
  onTriggerToast,
}) {
  const [processingLeaveId, setProcessingLeaveId] = useState(null);
  const [rejectModalLeave, setRejectModalLeave] = useState(null);
  const [rejectCategory, setRejectCategory] = useState('Operational constraints');
  const [rejectReason, setRejectReason] = useState('');
  const [detailModalLeave, setDetailModalLeave] = useState(null);
  const [eventsTab, setEventsTab] = useState('all');

  const quickActions = [
    { label: 'Add Employee', subtitle: 'Create new staff profile', icon: UserPlus, route: 'employee-management?action=new', tone: 'bg-blue-50 text-blue-600' },
    { label: 'Create Job Opening', subtitle: 'Post open requisition', icon: Briefcase, route: 'recruitment?action=new-job', tone: 'bg-indigo-50 text-indigo-600' },
    { label: 'Review Leave Requests', subtitle: `${kpis?.pendingLeaveRequests ?? 0} pending queue`, icon: CalendarCheck2, route: 'leave', tone: 'bg-amber-50 text-amber-600' },
    { label: 'Generate HR Report', subtitle: 'Workforce & compliance CSV', icon: BarChart3, route: 'reports', tone: 'bg-emerald-50 text-emerald-600' },
    { label: 'Employee Directory', subtitle: `${kpis?.totalEmployees ?? 0} employee records`, icon: Users, route: 'employee-management', tone: 'bg-slate-100 text-slate-700' },
    { label: 'Create Announcement', subtitle: 'Publish company notice', icon: Megaphone, route: 'announcements', tone: 'bg-sky-50 text-sky-600' },
  ];

  const handleApproveLeave = async (leave) => {
    setProcessingLeaveId(leave.id);
    try {
      const res = await approveLeaveRequest(leave.id, currentUser, { note: 'Approved by HR' });
      if (res?.ok) {
        onTriggerToast?.(`Approved ${leave.leaveType} for ${leave.employeeName || leave.employeeId}.`);
        await onRefresh?.({ silent: true });
      } else {
        onTriggerToast?.(res?.error || 'Unable to approve leave request.');
      }
    } catch (err) {
      onTriggerToast?.(err?.message || 'Unable to approve leave request.');
    } finally {
      setProcessingLeaveId(null);
    }
  };

  const handleRejectConfirm = async () => {
    if (!rejectModalLeave) return;
    if (rejectReason.trim().length < 10) {
      onTriggerToast?.('Please enter at least 10 characters explaining the rejection.');
      return;
    }
    setProcessingLeaveId(rejectModalLeave.id);
    try {
      const res = await rejectLeaveRequest(rejectModalLeave.id, currentUser, {
        rejectionReason: rejectCategory,
        reasonDetails: rejectReason.trim(),
      });
      if (res?.ok) {
        onTriggerToast?.(`Rejected leave request for ${rejectModalLeave.employeeName || rejectModalLeave.employeeId}.`);
        setRejectModalLeave(null);
        setRejectReason('');
        await onRefresh?.({ silent: true });
      } else {
        onTriggerToast?.(res?.error || 'Unable to reject leave request.');
      }
    } catch (err) {
      onTriggerToast?.(err?.message || 'Unable to reject leave request.');
    } finally {
      setProcessingLeaveId(null);
    }
  };

  const pendingLeaves = ops?.pendingLeaves || [];
  const recentJoiners = ops?.recentJoiners || [];
  const recentActivities = ops?.recentActivities || [];
  const openJobs = ops?.openJobs || [];
  const recentCandidates = ops?.recentCandidates || [];
  const upcomingBirthdays = ops?.upcomingBirthdays || [];
  const upcomingAnniversaries = ops?.upcomingAnniversaries || [];
  const upcomingHolidays = ops?.upcomingHolidays || [];
  const hrAnnouncements = ops?.hrAnnouncements || [];

  const allUpcomingEvents = [
    ...upcomingBirthdays.map((b) => ({
      id: `bday-${b.id}`,
      category: 'Birthday',
      title: `${b.name}'s Birthday`,
      subtitle: `${b.department} · ${b.eventDate}${b.daysUntil === 0 ? ' (Today)' : ` (in ${b.daysUntil}d)`}`,
      icon: Cake,
      tone: 'bg-pink-50 text-pink-600',
    })),
    ...upcomingAnniversaries.map((a) => ({
      id: `anniv-${a.id}`,
      category: 'Anniversary',
      title: `${a.name} — ${a.years} Year${a.years > 1 ? 's' : ''}`,
      subtitle: `${a.department} · ${a.eventDate}${a.daysUntil === 0 ? ' (Today)' : ` (in ${a.daysUntil}d)`}`,
      icon: Award,
      tone: 'bg-blue-50 text-blue-600',
    })),
    ...upcomingHolidays.map((h) => ({
      id: `hol-${h.id}`,
      category: 'Holiday',
      title: h.title || h.name,
      subtitle: `${h.holidayDate} · ${h.category || 'Holiday'} (${h.location || 'All Locations'})`,
      icon: Calendar,
      tone: 'bg-emerald-50 text-emerald-600',
    })),
    ...hrAnnouncements.map((n) => ({
      id: `ann-${n.id}`,
      category: 'HR Event',
      title: n.title,
      subtitle: `${n.category || 'Announcement'} · ${n.audience || 'All Staff'}`,
      icon: Megaphone,
      tone: 'bg-amber-50 text-amber-600',
    })),
  ];

  const displayedEvents =
    eventsTab === 'all'
      ? allUpcomingEvents.slice(0, 7)
      : eventsTab === 'birthdays'
      ? allUpcomingEvents.filter((e) => e.category === 'Birthday')
      : eventsTab === 'anniversaries'
      ? allUpcomingEvents.filter((e) => e.category === 'Anniversary')
      : allUpcomingEvents.filter((e) => e.category === 'Holiday' || e.category === 'HR Event');

  return (
    <div className="space-y-4">
      {/* Quick Actions */}
      <section aria-label="HR Quick Actions" className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm">
        <div className="flex items-center justify-between mb-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900">Quick Actions</h3>
            <p className="text-xs text-slate-500">Direct workflows for daily HR administration</p>
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-2.5">
          {quickActions.map((qa) => {
            const QaIcon = qa.icon;
            return (
              <button
                key={qa.label}
                type="button"
                onClick={() => onNavigate?.(qa.route)}
                className="flex items-center gap-3 p-3 rounded-xl border border-slate-200 bg-slate-50/70 hover:bg-white hover:border-blue-300 hover:shadow-sm transition text-left cursor-pointer group"
              >
                <span className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${qa.tone}`}>
                  <QaIcon className="w-4 h-4" />
                </span>
                <div className="min-w-0">
                  <div className="text-xs font-bold text-slate-900 group-hover:text-blue-700 truncate">
                    {qa.label}
                  </div>
                  <div className="text-[11px] text-slate-500 truncate">{qa.subtitle}</div>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Pending Leave Approvals + Recruitment Summary */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <HrSectionCard
          className="xl:col-span-7"
          title="Pending Leave Approvals"
          subtitle="Live employee leave requests awaiting HR/Manager action"
          count={pendingLeaves.length}
          action={
            <button
              type="button"
              onClick={() => onNavigate?.('leave')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:text-blue-700 cursor-pointer"
            >
              <span>Manage All</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          }
        >
          {loading ? (
            <HrLoadingSkeleton rows={3} heightClass="h-10" />
          ) : pendingLeaves.length === 0 ? (
            <HrEmptyState
              icon={CalendarCheck2}
              title="No pending leave requests"
              description="All submitted leave requests have been reviewed."
            />
          ) : (
            <div className="overflow-x-auto -mx-1">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500 uppercase text-[10px] font-bold tracking-wider">
                    <th className="py-2.5 px-2">Employee</th>
                    <th className="py-2.5 px-2">Leave Type</th>
                    <th className="py-2.5 px-2">Dates</th>
                    <th className="py-2.5 px-2">Days</th>
                    <th className="py-2.5 px-2">Status</th>
                    <th className="py-2.5 px-2 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {pendingLeaves.slice(0, 6).map((leave) => {
                    const canApprove = canUserApproveLeave(currentUser, leave);
                    const busy = processingLeaveId === leave.id;
                    return (
                      <tr key={leave.id} className="hover:bg-slate-50 transition">
                        <td className="py-2.5 px-2">
                          <div className="font-semibold text-slate-900">{leave.employeeName || leave.employeeId}</div>
                          <div className="text-[11px] text-slate-500">
                            {leave.employeeId} · {leave.department || 'General'}
                          </div>
                        </td>
                        <td className="py-2.5 px-2 font-medium text-slate-700">{leave.leaveType}</td>
                        <td className="py-2.5 px-2 text-slate-600 whitespace-nowrap">
                          <div>{leave.startDate} → {leave.endDate || leave.startDate}</div>
                          <div className="text-[10px] text-slate-400">
                            Requested: {leave.submittedDate || String(leave.createdAt || '').slice(0, 10) || '—'}
                          </div>
                        </td>
                        <td className="py-2.5 px-2 font-semibold text-slate-900 tabular-nums">
                          {leave.days || leave.daysCount || 1}
                        </td>
                        <td className="py-2.5 px-2">
                          <HrStatusBadge status={leave.status} />
                        </td>
                        <td className="py-2.5 px-2">
                          <div className="flex items-center justify-end gap-1">
                            <button
                              type="button"
                              title="View leave details"
                              onClick={() => setDetailModalLeave(leave)}
                              className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 cursor-pointer"
                            >
                              <Eye className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={!canApprove || busy}
                              title={canApprove ? 'Approve leave' : 'Cannot approve own leave request'}
                              onClick={() => handleApproveLeave(leave)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-45 text-white text-[11px] font-semibold cursor-pointer disabled:cursor-not-allowed"
                            >
                              <Check className="w-3 h-3" />
                              <span>Approve</span>
                            </button>
                            <button
                              type="button"
                              disabled={!canApprove || busy}
                              title={canApprove ? 'Reject leave' : 'Cannot reject own leave request'}
                              onClick={() => {
                                setRejectModalLeave(leave);
                                setRejectReason('');
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-rose-200 text-rose-600 hover:bg-rose-50 disabled:opacity-45 text-[11px] font-semibold cursor-pointer disabled:cursor-not-allowed"
                            >
                              <X className="w-3 h-3" />
                              <span>Reject</span>
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </HrSectionCard>

        {/* Recruitment Summary */}
        <HrSectionCard
          className="xl:col-span-5"
          title="Recruitment Summary"
          subtitle="Active job openings & live candidate pipeline"
          count={kpis?.openJobPositions ?? 0}
          action={
            <button
              type="button"
              onClick={() => onNavigate?.('recruitment')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:text-blue-700 cursor-pointer"
            >
              <span>Open Pipeline</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          }
        >
          {loading ? (
            <HrLoadingSkeleton rows={3} heightClass="h-10" />
          ) : (
            <div className="space-y-4">
              <div className="grid grid-cols-3 gap-2.5">
                <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-100">
                  <div className="text-[11px] font-medium text-slate-500">Open Roles</div>
                  <div className="text-lg font-bold text-slate-900 tabular-nums">{kpis?.openJobPositions ?? 0}</div>
                </div>
                <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-100">
                  <div className="text-[11px] font-medium text-slate-500">Applicants</div>
                  <div className="text-lg font-bold text-slate-900 tabular-nums">{kpis?.totalApplicants ?? 0}</div>
                </div>
                <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-100">
                  <div className="text-[11px] font-medium text-slate-500">In Pipeline</div>
                  <div className="text-lg font-bold text-blue-700 tabular-nums">{kpis?.candidatesInPipeline ?? 0}</div>
                </div>
              </div>

              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2">
                  Active Openings
                </div>
                {openJobs.length === 0 ? (
                  <p className="text-xs text-slate-500 py-2">No active job postings right now.</p>
                ) : (
                  <div className="space-y-2">
                    {openJobs.map((job) => (
                      <div
                        key={job.id}
                        className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-slate-100 bg-slate-50/60"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-slate-900 truncate">{job.title}</div>
                          <div className="text-[11px] text-slate-500 truncate">
                            {job.department || job.dept} · {job.location}
                          </div>
                        </div>
                        <span className="px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200 text-[11px] font-semibold shrink-0 tabular-nums">
                          {job.openings || 1} {(job.openings || 1) === 1 ? 'opening' : 'openings'}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {recentCandidates.length > 0 && (
                <div>
                  <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2">
                    Recent Candidates
                  </div>
                  <div className="space-y-1.5">
                    {recentCandidates.slice(0, 3).map((cand) => (
                      <div key={cand.id} className="flex items-center justify-between text-xs py-1">
                        <span className="font-medium text-slate-800 truncate">{cand.name || cand.fullName}</span>
                        <HrStatusBadge status={cand.stage || 'Applied'} />
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </HrSectionCard>
      </div>

      {/* Bottom 3-Column Row: Recent New Joiners | Upcoming Events | Recent Employee Activities */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Recent New Joiners */}
        <HrSectionCard
          title="Recent New Joiners"
          subtitle="Latest onboarded workforce members"
          count={recentJoiners.length}
          action={
            <button
              type="button"
              onClick={() => onNavigate?.('employee-management')}
              className="text-xs font-semibold text-blue-600 hover:text-blue-700 cursor-pointer"
            >
              Directory
            </button>
          }
        >
          {loading ? (
            <HrLoadingSkeleton rows={4} heightClass="h-9" />
          ) : recentJoiners.length === 0 ? (
            <HrEmptyState icon={Users} title="No employees found" description="Add employees to see recent joiners here." />
          ) : (
            <div className="space-y-2.5">
              {recentJoiners.map((emp) => (
                <div
                  key={emp.id}
                  onClick={() => onNavigate?.('employee-management')}
                  className="flex items-center justify-between gap-2.5 p-2 rounded-lg hover:bg-slate-50 border border-transparent hover:border-slate-200 transition cursor-pointer"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-9 h-9 rounded-full bg-blue-600 text-white font-bold text-xs flex items-center justify-center shrink-0">
                      {getInitials(emp.name)}
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-slate-900 truncate">{emp.name}</div>
                      <div className="text-[11px] text-slate-500 truncate">
                        {emp.id} · {emp.designation}
                      </div>
                      <div className="text-[10px] text-slate-400 truncate">
                        {emp.department} · Joined {emp.joiningDate || 'N/A'}
                      </div>
                    </div>
                  </div>
                  <HrStatusBadge status={emp.status || 'Active'} />
                </div>
              ))}
            </div>
          )}
        </HrSectionCard>

        {/* Upcoming Events */}
        <HrSectionCard
          title="Upcoming Events"
          subtitle="Birthdays, anniversaries, holidays & HR events"
          count={allUpcomingEvents.length}
        >
          <div className="flex flex-wrap gap-1 mb-3">
            {[
              { id: 'all', label: 'All' },
              { id: 'birthdays', label: `Birthdays (${upcomingBirthdays.length})` },
              { id: 'anniversaries', label: `Anniversaries (${upcomingAnniversaries.length})` },
              { id: 'holidays', label: `Holidays & HR (${upcomingHolidays.length + hrAnnouncements.length})` },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setEventsTab(tab.id)}
                className={`px-2 py-1 rounded-md text-[11px] font-semibold border transition cursor-pointer ${
                  eventsTab === tab.id
                    ? 'bg-blue-50 border-blue-200 text-blue-700'
                    : 'bg-slate-50 border-slate-200 text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {loading ? (
            <HrLoadingSkeleton rows={4} heightClass="h-9" />
          ) : displayedEvents.length === 0 ? (
            <HrEmptyState
              icon={Calendar}
              title="No upcoming events"
              description={
                eventsTab === 'birthdays'
                  ? 'Add employee DOB fields in Employee Management to track birthdays.'
                  : eventsTab === 'anniversaries'
                  ? 'No work anniversaries occur in the next 30 days.'
                  : 'No upcoming company holidays or events scheduled.'
              }
            />
          ) : (
            <div className="space-y-2.5">
              {displayedEvents.map((ev) => {
                const EvIcon = ev.icon;
                return (
                  <div key={ev.id} className="flex items-start gap-2.5 p-2 rounded-lg bg-slate-50/70 border border-slate-100">
                    <span className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${ev.tone}`}>
                      <EvIcon className="w-4 h-4" />
                    </span>
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-slate-900 truncate">{ev.title}</div>
                      <div className="text-[11px] text-slate-500 truncate">{ev.subtitle}</div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </HrSectionCard>

        {/* Recent Employee Activities */}
        <HrSectionCard
          title="Recent Employee Activities"
          subtitle="Audit logs, leave actions & HR changes"
          count={recentActivities.length}
          action={
            <button
              type="button"
              onClick={() => onNavigate?.('audit-logs')}
              className="text-xs font-semibold text-blue-600 hover:text-blue-700 cursor-pointer"
            >
              Audit Trail
            </button>
          }
        >
          {loading ? (
            <HrLoadingSkeleton rows={4} heightClass="h-9" />
          ) : recentActivities.length === 0 ? (
            <HrEmptyState
              icon={Activity}
              title="No recent HR activity"
              description="System actions, onboarding steps, and leave approvals will appear here."
            />
          ) : (
            <div className="space-y-2.5">
              {recentActivities.slice(0, 7).map((act) => (
                <div key={act.id} className="flex items-start gap-2.5 pb-2.5 border-b border-slate-100 last:border-b-0 last:pb-0">
                  <span className="w-2 h-2 rounded-full bg-blue-600 mt-1.5 shrink-0" />
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-medium text-slate-800 leading-snug">{act.title}</div>
                    <div className="text-[11px] text-slate-400 mt-0.5 truncate">
                      {act.actor} · {act.module} {act.timestamp ? `· ${String(act.timestamp).slice(0, 16).replace('T', ' ')}` : ''}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </HrSectionCard>
      </div>

      {/* Reject Reason Modal */}
      <HrConfirmModal
        isOpen={Boolean(rejectModalLeave)}
        title="Reject Leave Request"
        description={
          rejectModalLeave
            ? `Reject ${rejectModalLeave.leaveType} request for ${rejectModalLeave.employeeName || rejectModalLeave.employeeId} (${rejectModalLeave.startDate} to ${rejectModalLeave.endDate})?`
            : ''
        }
        confirmLabel="Reject Request"
        confirmTone="danger"
        loading={Boolean(processingLeaveId)}
        onConfirm={handleRejectConfirm}
        onClose={() => setRejectModalLeave(null)}
      >
        <div className="space-y-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Rejection Category</label>
            <select
              value={rejectCategory}
              onChange={(e) => setRejectCategory(e.target.value)}
              className="w-full h-9 rounded-lg border border-slate-300 px-2.5 text-xs text-slate-900"
            >
              <option value="Operational constraints">Operational constraints</option>
              <option value="Insufficient leave balance">Insufficient leave balance</option>
              <option value="Team overlap / blackout dates">Team overlap / blackout dates</option>
              <option value="Policy non-compliance">Policy non-compliance</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Detailed Reason * (min 10 characters)</label>
            <textarea
              rows={3}
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              placeholder="Provide detailed justification for rejection..."
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
            />
          </div>
        </div>
      </HrConfirmModal>

      {/* Leave Detail Modal */}
      <HrConfirmModal
        isOpen={Boolean(detailModalLeave)}
        title="Leave Request Details"
        confirmLabel="Close"
        confirmTone="primary"
        onConfirm={() => setDetailModalLeave(null)}
        onClose={() => setDetailModalLeave(null)}
      >
        {detailModalLeave && (
          <div className="space-y-2 text-xs">
            <div className="flex justify-between py-1 border-b border-slate-100">
              <span className="text-slate-500">Employee</span>
              <span className="font-semibold text-slate-900">
                {detailModalLeave.employeeName || detailModalLeave.employeeId} ({detailModalLeave.employeeId})
              </span>
            </div>
            <div className="flex justify-between py-1 border-b border-slate-100">
              <span className="text-slate-500">Department</span>
              <span className="font-semibold text-slate-900">{detailModalLeave.department || 'General'}</span>
            </div>
            <div className="flex justify-between py-1 border-b border-slate-100">
              <span className="text-slate-500">Leave Type</span>
              <span className="font-semibold text-slate-900">{detailModalLeave.leaveType}</span>
            </div>
            <div className="flex justify-between py-1 border-b border-slate-100">
              <span className="text-slate-500">Period</span>
              <span className="font-semibold text-slate-900">
                {detailModalLeave.startDate} to {detailModalLeave.endDate || detailModalLeave.startDate} ({detailModalLeave.days || 1} day(s))
              </span>
            </div>
            <div className="pt-1">
              <span className="text-slate-500 block mb-1">Reason</span>
              <p className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-slate-800">
                {detailModalLeave.reason || 'No reason provided.'}
              </p>
            </div>
          </div>
        )}
      </HrConfirmModal>
    </div>
  );
}
