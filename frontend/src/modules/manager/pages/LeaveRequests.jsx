import React, { useCallback, useEffect, useState } from 'react';
import Card from '../components/Card';
import Tabs from '../components/Tabs';
import Calendar from '../components/Calendar';
import Tag from '../components/Tag';
import Avatar from '../components/Avatar';
import Drawer from '../components/Drawer';
import FormField from '../components/FormField';
import Select from '../components/Select';
import Textarea from '../components/Textarea';
import { apiClient } from '../../../api/index.js';
import { subscribeLiveSync } from '../../../services/liveSync.js';
import {
  hasBackendSession,
  leaveService,
  notifyLeaveUpdated,
} from '../../employee/services/leaveService.js';
import {
  mapManagerQueueLeave,
  toManagerLeaveBalances,
  toManagerLeaveRequest,
} from '../utils/leaveAdapter.js';
import {
  Check,
  X,
  AlertTriangle,
  Calendar as CalendarIcon,
  Info,
  Plus,
  ShieldCheck,
  Clock,
  UserCheck,
  Send,
  User,
  Users,
  CheckCircle2,
  XCircle,
  HelpCircle,
  Undo2,
} from 'lucide-react';

export default function LeaveRequests({
  pendingLeaves = [],
  approvedLeaves = [],
  rejectedLeaves = [],
  onApproveLeave,
  onRejectLeave,
  calendarDays,
  onSelectEmployee,
  employees = [],
  onTriggerToast,
}) {
  // Primary view: 'team' (Approvals queue) or 'manager' (Manager's own leave & Admin approval)
  const [activeView, setActiveView] = useState('team');

  // Team Queue State
  const [queueTab, setQueueTab] = useState('pending');
  const [roleFilter, setRoleFilter] = useState('all');
  const [confirmDecision, setConfirmDecision] = useState(null); // { action: 'approve' | 'reject', req }
  const [rejectionReason, setRejectionReason] = useState('');
  const [queueLoading, setQueueLoading] = useState(false);
  const [queueError, setQueueError] = useState('');
  const [processingId, setProcessingId] = useState(null);
  const [teamPending, setTeamPending] = useState([]);
  const [teamApproved, setTeamApproved] = useState([]);
  const [teamRejected, setTeamRejected] = useState([]);
  const [teamCounts, setTeamCounts] = useState(null);

  // Manager Personal Leave State
  const backend = hasBackendSession();
  const [managerLeaves, setManagerLeaves] = useState(() => backend ? [] : [
    {
      id: 'MGR-LV-101',
      type: 'Privilege Leave',
      startDate: '2026-11-18',
      endDate: '2026-11-20',
      datesFormatted: '18 Nov 2026 – 20 Nov 2026',
      duration: '3 days',
      dayMode: 'Full Day',
      reason: 'Annual family vacation & technical conference attendance',
      interimLead: 'Sneha Reddy (Lead Engineer)',
      interimLeadRole: 'Lead Engineer',
      status: 'Pending Admin Approval', // 'Pending Admin Approval' | 'Approved by Admin' | 'Rejected by Admin'
      appliedAt: '06 Nov 2026, 10:30 AM',
      routedTo: 'Vikram Malhotra (VP of Engineering & HR Admin)',
      adminNote: '',
      adminReviewedAt: null,
    },
    {
      id: 'MGR-LV-092',
      type: 'Casual Leave',
      startDate: '2026-10-24',
      endDate: '2026-10-24',
      datesFormatted: '24 Oct 2026',
      duration: '1 day',
      dayMode: 'Full Day',
      reason: 'Personal paperwork & domestic errands',
      interimLead: 'Aarav Mehta (Senior Architect)',
      interimLeadRole: 'Senior Architect',
      status: 'Approved by Admin',
      appliedAt: '20 Oct 2026, 04:15 PM',
      routedTo: 'Vikram Malhotra (VP of Engineering & HR Admin)',
      adminNote: 'Approved. Sprint 43 release coverage confirmed with Aarav.',
      adminReviewedAt: '21 Oct 2026, 11:00 AM',
    },
    {
      id: 'MGR-LV-084',
      type: 'Sick Leave',
      startDate: '2026-09-15',
      endDate: '2026-09-15',
      datesFormatted: '15 Sep 2026',
      duration: '1 day',
      dayMode: 'Full Day',
      reason: 'Viral fever recovery',
      interimLead: 'Rahul Verma (QA Lead)',
      interimLeadRole: 'QA Lead',
      status: 'Approved by Admin',
      appliedAt: '15 Sep 2026, 08:30 AM',
      routedTo: 'Pooja Sharma (Head of HR)',
      adminNote: 'Get well soon. Standups delegated to Rahul.',
      adminReviewedAt: '15 Sep 2026, 09:15 AM',
    },
  ]);
  const [managerBalances, setManagerBalances] = useState(() =>
    backend
      ? null
      : {
          earned: { remaining: 14, total: 18, used: 4 },
          casual: { remaining: 6, total: 12, used: 6 },
          sick: { remaining: 8, total: 10, used: 2 },
        }
  );

  useEffect(() => {
    if (!backend) return undefined;
    let active = true;
    const syncMyLeaves = () =>
      Promise.all([
        leaveService.getRequests(),
        leaveService.getBalances(),
      ])
        .then(([requests, balances]) => {
          if (active) {
            setManagerLeaves(requests.map(toManagerLeaveRequest));
            setManagerBalances(toManagerLeaveBalances(balances));
          }
        })
        .catch((error) => {
          if (active) notify(error.message || 'Unable to load leave requests.');
        });
    syncMyLeaves();
    const unsub = subscribeLiveSync(['leaves', 'employees', 'state'], syncMyLeaves);
    return () => {
      active = false;
      unsub();
    };
  }, [backend]);

  const [managerFilterTab, setManagerFilterTab] = useState('all'); // 'all' | 'pending' | 'approved' | 'rejected'

  // Apply Leave Drawer State
  const [isApplyDrawerOpen, setIsApplyDrawerOpen] = useState(false);
  const [applyForm, setApplyForm] = useState({
    type: 'Privilege Leave',
    startDate: '2026-11-23',
    endDate: '2026-11-25',
    dayMode: 'Full Day',
    interimLead: 'Sneha Reddy',
    reason: '',
    emergencyContact: '+91 98450 12345',
  });

  const notify = (msg, undoFn) => {
    if (onTriggerToast) onTriggerToast(msg, undoFn);
  };

  const getMemberRole = (reqOrName) => {
    const targetId = typeof reqOrName === 'object' ? reqOrName?.employeeId : null;
    const targetName = typeof reqOrName === 'object' ? reqOrName?.name : reqOrName;
    const emp = employees.find(
      (e) => (targetId && e.id === targetId) || (targetName && e.name === targetName)
    );
    return emp?.orgRole || 'Employee';
  };

  const roleFilterTabs = [
    { id: 'all', label: 'All Roles' },
    { id: 'HR', label: 'HRs' },
    { id: 'Team Lead', label: 'Team Leads' },
    { id: 'Employee', label: 'Employees' },
  ];

  const filterByRole = (list) =>
    roleFilter === 'all' ? list : list.filter((req) => getMemberRole(req) === roleFilter);

  const mapBackendTeamLeave = useCallback((item) => mapManagerQueueLeave(item), []);

  const loadManagerQueue = useCallback(async () => {
    if (!backend) return;
    setQueueLoading(true);
    setQueueError('');
    try {
      const [pendingRes, historyRes] = await Promise.all([
        apiClient.get('/v1/leaves/manager/pending'),
        apiClient.get('/v1/leaves/manager/history'),
      ]);
      const pendingRows = Array.isArray(pendingRes?.data) ? pendingRes.data : [];
      const historyRows = Array.isArray(historyRes?.data) ? historyRes.data : [];
      setTeamPending(pendingRows.map(mapBackendTeamLeave));
      setTeamApproved(
        historyRows
          .filter((item) => String(item.status || '').toLowerCase() === 'approved')
          .map(mapBackendTeamLeave)
      );
      setTeamRejected(
        historyRows
          .filter((item) => String(item.status || '').toLowerCase() === 'rejected')
          .map(mapBackendTeamLeave)
      );
      if (pendingRes?.counts || historyRes?.counts) {
        setTeamCounts(pendingRes?.counts || historyRes?.counts);
      }
    } catch (error) {
      setQueueError(error?.message || 'Unable to load manager leave queue.');
    } finally {
      setQueueLoading(false);
    }
  }, [backend, mapBackendTeamLeave]);

  useEffect(() => {
    if (!backend) return undefined;
    loadManagerQueue();
    return subscribeLiveSync(['leaves', 'employees', 'state'], loadManagerQueue);
  }, [backend, loadManagerQueue]);

  const effectivePending = backend ? teamPending : pendingLeaves;
  const effectiveApproved = backend ? teamApproved : approvedLeaves;
  const effectiveRejected = backend ? teamRejected : rejectedLeaves;

  const visiblePending = filterByRole(effectivePending);
  const visibleApproved = filterByRole(effectiveApproved);
  const visibleRejected = filterByRole(effectiveRejected);

  const queueTabs = [
    { id: 'pending', label: 'Pending', count: roleFilter === 'all' && teamCounts ? teamCounts.pending : visiblePending.length },
    { id: 'approved', label: 'Approved', count: roleFilter === 'all' && teamCounts ? teamCounts.approved : visibleApproved.length },
    { id: 'rejected', label: 'Rejected', count: roleFilter === 'all' && teamCounts ? teamCounts.rejected : visibleRejected.length },
  ];

  const handleOpenConfirm = (action, req) => {
    setQueueError('');
    setRejectionReason('');
    setConfirmDecision({ action, req });
  };

  const handleConfirmDecision = async () => {
    if (!confirmDecision) return;
    const { action, req } = confirmDecision;
    setProcessingId(req.id);
    setQueueError('');

    if (backend) {
      try {
        if (action === 'approve') {
          await apiClient.post(`/v1/leaves/${encodeURIComponent(req.id)}/approve`, {
            comment: 'Approved by Manager',
          });
          notifyLeaveUpdated({ id: req.id, status: 'Approved' });
          notify(`Approved ${req.type || 'leave'} for ${req.name}.`);
        } else {
          await apiClient.post(`/v1/leaves/${encodeURIComponent(req.id)}/reject`, {
            reason: rejectionReason.trim() || 'Rejected by Manager',
          });
          notifyLeaveUpdated({ id: req.id, status: 'Rejected' });
          notify(`Rejected ${req.type || 'leave'} for ${req.name}.`);
        }
        setConfirmDecision(null);
        setRejectionReason('');
        await loadManagerQueue();
      } catch (error) {
        const msg = error?.message || `Unable to ${action} leave request.`;
        setQueueError(msg);
        notify(msg);
      } finally {
        setProcessingId(null);
      }
      return;
    }

    if (action === 'approve') {
      onApproveLeave?.(req);
    } else {
      onRejectLeave?.({ ...req, customReason: rejectionReason.trim() || 'Operational constraints' });
    }
    setConfirmDecision(null);
    setRejectionReason('');
    setProcessingId(null);
  };

  // ----------------------------------------------------
  // MANAGER LEAVE HANDLERS (ADMIN APPROVAL WORKFLOW)
  // ----------------------------------------------------
  const handleApplySubmit = async (e) => {
    e?.preventDefault();
    if (!applyForm.startDate || !applyForm.endDate) {
      notify('Please select start and end dates.');
      return;
    }

    const start = new Date(applyForm.startDate);
    const end = new Date(applyForm.endDate);
    if (end < start) {
      notify('End date cannot be earlier than start date.');
      return;
    }

    // Calculate days count
    const diffTime = Math.abs(end - start);
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24)) + 1;

    try {
      const result = await leaveService.applyLeave({
        leaveType: applyForm.type,
        fromDate: applyForm.startDate,
        toDate: applyForm.endDate,
        days: diffDays,
        reason: applyForm.reason || 'Personal leave request',
      });
      const requests = hasBackendSession()
        ? result.requests
        : [result.newRequest, ...managerLeaves];
      setManagerLeaves(requests.map(toManagerLeaveRequest));
      setIsApplyDrawerOpen(false);
      setActiveView('manager');
      notify('Leave request submitted for approval.');
    } catch (error) {
      notify(error.message || 'Unable to submit leave request.');
    }
  };

  // Manager withdraws their pending leave request
  const handleWithdrawRequest = async (reqId) => {
    const target = managerLeaves.find((r) => r.id === reqId);
    if (!target) return;
    try {
      const result = await leaveService.cancelLeave(reqId);
      const requests = hasBackendSession()
        ? result.requests
        : managerLeaves.filter((r) => r.id !== reqId);
      setManagerLeaves(requests.map(toManagerLeaveRequest));
      notify(`Withdrawn leave request (${target.datesFormatted})`);
    } catch (error) {
      notify(error.message || 'Unable to withdraw leave request.');
    }
  };

  // Manager leave filter
  const filteredManagerLeaves = managerLeaves.filter((r) => {
    if (managerFilterTab === 'pending') return r.status === 'Pending Admin Approval';
    if (managerFilterTab === 'approved') return r.status === 'Approved by Admin';
    if (managerFilterTab === 'rejected') return r.status === 'Rejected by Admin';
    return true;
  });

  const pendingManagerCount = managerLeaves.filter((r) => r.status === 'Pending Admin Approval').length;
  const leaveBalanceCards = [
    {
      title: 'Privilege Leave (PL)',
      remaining: managerBalances?.earned.remaining ?? '—',
      total: managerBalances?.earned.total ?? '—',
      used: managerBalances?.earned.used ?? '—',
      color: 'text-accent',
      border: 'border-accent/30',
      desc: 'Annual paid leave',
    },
    {
      title: 'Casual Leave (CL)',
      remaining: managerBalances?.casual.remaining ?? '—',
      total: managerBalances?.casual.total ?? '—',
      used: managerBalances?.casual.used ?? '—',
      color: 'text-accent2',
      border: 'border-accent2/30',
      desc: 'Urgent personal work',
    },
    {
      title: 'Sick Leave (SL)',
      remaining: managerBalances?.sick.remaining ?? '—',
      total: managerBalances?.sick.total ?? '—',
      used: managerBalances?.sick.used ?? '—',
      color: 'text-good',
      border: 'border-good/30',
      desc: 'Medical & health recovery',
    },
    {
      title: 'Comp-Off Balance',
      remaining: 2,
      total: 3,
      used: 1,
      color: 'text-ink',
      border: 'border-line',
      desc: 'Weekend release credit',
    },
  ];

  return (
    <div className="flex flex-col gap-[var(--gap)] w-full">
      {/* ============================================================== */}
      {/* TOP NAVIGATION & SWITCHER STRIP                               */}
      {/* ============================================================== */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-1 border-b border-line/40">
        <div className="flex items-center gap-1.5 p-1 bg-surface2/70 border border-line rounded-xl">
          <button
            type="button"
            onClick={() => setActiveView('team')}
            className={`flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-[12.5px] font-bold transition-all cursor-pointer ${
              activeView === 'team'
                ? 'bg-accent text-on-accent shadow-sm'
                : 'text-muted hover:text-ink hover:bg-surface2'
            }`}
          >
            <Users size={14} />
            <span>Team Approvals</span>
            <span
              className={`px-1.5 py-0.2 rounded-full text-[10px] font-mono font-bold ${
                activeView === 'team'
                  ? 'bg-accent/25 text-ink'
                  : 'bg-warn/15 text-warn border border-warn/30'
              }`}
            >
              {visiblePending.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveView('manager')}
            className={`flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-[12.5px] font-bold transition-all cursor-pointer ${
              activeView === 'manager'
                ? 'bg-accent text-on-accent shadow-sm'
                : 'text-muted hover:text-ink hover:bg-surface2'
            }`}
          >
            <User size={14} />
            <span>My Leave (Manager Portal)</span>
            {pendingManagerCount > 0 ? (
              <span
                className={`px-1.5 py-0.2 rounded-full text-[10px] font-mono font-bold ${
                  activeView === 'manager'
                    ? 'bg-accent/25 text-ink'
                    : 'bg-warn text-black'
                }`}
              >
                {pendingManagerCount} Pending
              </span>
            ) : (
              <span className="text-[10.5px] opacity-75 font-mono">Admin Approves</span>
            )}
          </button>
        </div>

        {/* Global Action: Manager Apply for Leave */}
        <button
          type="button"
          onClick={() => setIsApplyDrawerOpen(true)}
          className="flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl font-bold text-[12.5px] shadow-sm hover:brightness-110 active:scale-95 transition-all cursor-pointer self-start sm:self-auto"
          style={{
            backgroundColor: 'var(--accent)',
            color: 'var(--on-accent)',
          }}
        >
          <Plus size={15} strokeWidth={2.5} />
          <span>Apply for Leave (Manager)</span>
        </button>
      </div>

      {/* ============================================================== */}
      {/* VIEW A: TEAM LEAVE APPROVALS QUEUE (MANAGER APPROVES EMPLOYEES) */}
      {/* ============================================================== */}
      {activeView === 'team' && (
        <div className="flex flex-col gap-[var(--gap)] w-full">
          {/* Quick Notice Banner */}
          <div className="p-3 rounded-xl bg-surface2/50 border border-line/60 flex items-center justify-between flex-wrap gap-2 text-[12px]">
            <div className="flex items-center gap-2 text-muted">
              <ShieldCheck size={16} className="text-accent shrink-0" />
              <span>
                You are reviewing leave requests for your team of <strong>{employees.length} members</strong>.
              </span>
            </div>
            <button
              type="button"
              onClick={() => setActiveView('manager')}
              className="text-accent hover:underline font-semibold text-[11.5px] flex items-center gap-1 cursor-pointer"
            >
              <span>Need time off yourself? View Manager Leave Portal</span>
              <span>→</span>
            </button>
          </div>

          <Card
            dataW="leaveq"
            title="Leave requests queue"
            headerAction={
              <Tabs
                tabs={queueTabs}
                activeId={queueTab}
                onChange={setQueueTab}
                size="sm"
              />
            }
          >
            {queueError && (
              <div role="alert" className="rounded-xl border border-bad/40 bg-bad/10 px-3 py-2 text-[12.5px] text-bad font-medium">
                {queueError}
              </div>
            )}
            {queueLoading && (
              <div className="py-3 text-[12.5px] text-muted">
                Loading leave requests...
              </div>
            )}
            {/* Role Tier Filter Tabs */}
            <div className="pb-2 border-b border-line/40">
              <Tabs
                tabs={roleFilterTabs}
                activeId={roleFilter}
                onChange={setRoleFilter}
                size="sm"
              />
            </div>

            <div className="flex flex-col divide-y divide-dashed divide-line">
              {/* PENDING LIST */}
              {queueTab === 'pending' &&
                visiblePending.map((req) => {
                  const orgRole = getMemberRole(req);
                  return (
                    <div
                      key={req.id}
                      className="py-3 flex flex-col gap-2.5 group hover:bg-surface2/30 px-2 rounded-lg transition-colors"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <Avatar name={req.name} size={32} customBg={req.avatarBg} />
                          <div className="flex flex-col min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="font-bold text-[14px] text-ink hover:text-accent transition-colors">
                                {req.name}
                              </span>
                              <span
                                className={`px-1.5 py-0.5 rounded-full text-[9.5px] font-mono font-bold border ${
                                  orgRole === 'HR'
                                    ? 'bg-accent2/15 text-accent2 border-accent2/40'
                                    : orgRole === 'Team Lead'
                                    ? 'bg-accent/15 text-accent border-accent/40'
                                    : 'bg-surface2 text-muted border-line'
                                }`}
                              >
                                {orgRole}
                              </span>
                            </div>
                            <span className="text-[11px] text-muted truncate">
                              {req.role}{req.department ? ` · ${req.department}` : ''}
                            </span>
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0 flex-wrap justify-end">
                          <Tag>{req.type || 'Leave'}</Tag>
                          <span className="px-2 py-0.5 rounded-full text-[10.5px] font-semibold bg-warn/15 text-warn border border-warn/30">
                            {req.status || 'Pending'}
                          </span>
                        </div>
                      </div>

                      {/* Leave details & overlap warning */}
                      <div className="flex flex-col gap-1 text-[12px] bg-surface2/40 p-2.5 rounded-lg border border-line/40">
                        <div className="flex items-center justify-between flex-wrap gap-2">
                          <span className="text-ink font-semibold">{req.dates}</span>
                          <strong className="text-ink font-bold font-mono">{req.days}</strong>
                        </div>

                        {req.subDetails && (
                          <span className="text-muted text-[11.5px]">{req.subDetails}</span>
                        )}

                        {req.overlapWarning && (
                          <div className="flex items-center gap-1.5 text-warn font-semibold text-[11px] mt-1 pt-1 border-t border-warn/20">
                            <AlertTriangle size={13} />
                            <span>Team overlap: 2+ engineers requested off on 12 Nov</span>
                          </div>
                        )}

                        <div className="text-muted/90 italic text-[11.5px] mt-0.5">
                          "{req.reason}"
                        </div>
                      </div>

                      <div className="flex items-center justify-end gap-2 pt-0.5 flex-wrap">
                        <button
                          type="button"
                          disabled={processingId === req.id}
                          onClick={() => handleOpenConfirm('approve', req)}
                          aria-label={`Approve leave for ${req.name}`}
                          className="py-1.5 px-3 rounded-xl text-[12px] font-bold flex items-center gap-1.5 hover:brightness-110 active:scale-95 transition-all shadow-sm cursor-pointer disabled:opacity-50"
                          style={{
                            backgroundColor: 'var(--accent)',
                            color: 'var(--on-accent)',
                          }}
                        >
                          <Check size={14} strokeWidth={2.5} />
                          <span>{processingId === req.id ? 'Processing...' : 'Approve Leave'}</span>
                        </button>

                        <button
                          type="button"
                          disabled={processingId === req.id}
                          onClick={() => handleOpenConfirm('reject', req)}
                          aria-label={`Reject leave for ${req.name}`}
                          className="py-1.5 px-3 rounded-xl text-[12px] font-semibold bg-surface2 border border-line hover:border-bad/60 hover:text-bad text-muted flex items-center gap-1.5 transition-all active:scale-95 cursor-pointer disabled:opacity-50"
                        >
                          <X size={14} />
                          <span>Reject</span>
                        </button>
                      </div>
                    </div>
                  );
                })}

              {/* APPROVED LIST */}
              {queueTab === 'approved' &&
                visibleApproved.map((req) => {
                  const orgRole = getMemberRole(req);
                  return (
                    <div key={req.id} className="py-3 flex items-center justify-between gap-2 px-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Avatar name={req.name} size={30} />
                        <div className="flex flex-col min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-[13px] font-bold text-ink">{req.name}</span>
                            <Tag>{orgRole}</Tag>
                            {req.type && <Tag>{req.type}</Tag>}
                          </div>
                          <span className="text-[11.5px] text-muted">
                            {req.dates}{req.days ? ` · ${req.days}` : ''}
                          </span>
                          {req.reason && (
                            <span className="text-[11px] text-muted italic truncate">
                              "{req.reason}"
                            </span>
                          )}
                        </div>
                      </div>
                      <span className="text-[11px] text-accent font-semibold flex items-center gap-1 shrink-0">
                        <Check size={13} />
                        Approved
                      </span>
                    </div>
                  );
                })}

              {/* REJECTED LIST */}
              {queueTab === 'rejected' &&
                visibleRejected.map((req) => {
                  const orgRole = getMemberRole(req);
                  return (
                    <div key={req.id} className="py-3 flex items-center justify-between gap-2 px-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Avatar name={req.name} size={30} />
                        <div className="flex flex-col min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-[13px] font-bold text-ink">{req.name}</span>
                            <Tag>{orgRole}</Tag>
                            {req.type && <Tag>{req.type}</Tag>}
                          </div>
                          <span className="text-[11.5px] text-muted">
                            {req.dates}{req.days ? ` · ${req.days}` : ''} · Reason: {req.reason}
                          </span>
                        </div>
                      </div>
                      <span className="text-[11px] text-bad font-semibold flex items-center gap-1 shrink-0">
                        <X size={13} />
                        Rejected
                      </span>
                    </div>
                  );
                })}

              {/* Empty states */}
              {queueTab === 'pending' && visiblePending.length === 0 && (
                <div className="py-10 text-center text-muted italic text-[13px]">
                  No pending leave requests matching the selected role filter.
                </div>
              )}
              {queueTab === 'approved' && visibleApproved.length === 0 && (
                <div className="py-10 text-center text-muted italic text-[13px]">
                  No approved leave requests matching the selected role filter.
                </div>
              )}
              {queueTab === 'rejected' && visibleRejected.length === 0 && (
                <div className="py-10 text-center text-muted italic text-[13px]">
                  No rejected leave requests matching the selected role filter.
                </div>
              )}
            </div>
          </Card>
        </div>
      )}

      {/* ============================================================== */}
      {/* VIEW B: MANAGER PERSONAL LEAVE (ADMIN APPROVAL WORKFLOW)       */}
      {/* ============================================================== */}
      {activeView === 'manager' && (
        <div className="flex flex-col gap-3 w-full">
          {/* Manager & Admin Hierarchy Info Header */}
          <div className="p-4 rounded-xl bg-surface2/60 border border-line flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-xl bg-accent/15 border border-accent/30 flex items-center justify-center text-accent font-bold text-sm shrink-0">
                LK
              </div>
              <div className="flex flex-col">
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="font-bold text-[15px] text-ink">Lokesh Kumar</h3>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-accent/15 text-accent border border-accent/30">
                    Engineering Manager
                  </span>
                </div>
                <p className="text-[12px] text-muted mt-0.5">
                  Reporting To:{' '}
                  <strong className="text-ink font-semibold">
                    Vikram Malhotra
                  </strong>{' '}
                  (VP of Engineering & HR Admin)
                </p>
              </div>
            </div>
          </div>

          {/* Manager Leave Balances Grid (4 Types) */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            {leaveBalanceCards.map((bal) => (
              <div
                key={bal.title}
                className={`p-3.5 rounded-xl bg-surface2/50 border ${bal.border} flex flex-col justify-between`}
              >
                <div>
                  <span className="text-[11px] font-mono text-muted uppercase tracking-wider block">
                    {bal.title}
                  </span>
                  <div className="flex items-baseline gap-1 mt-1">
                    <span className={`text-[22px] font-bold font-mono ${bal.color}`}>
                      {bal.remaining}
                    </span>
                    <span className="text-[12px] text-muted font-mono">
                      / {bal.total} days
                    </span>
                  </div>
                </div>
                <div className="mt-2 pt-2 border-t border-line/40 flex items-center justify-between text-[10.5px] text-muted">
                  <span>{bal.desc}</span>
                  <span className="font-mono">{bal.used} used</span>
                </div>
              </div>
            ))}
          </div>

          {/* Manager Leave Applications Queue */}
          <Card
            title="My Leave Requests (Admin Approval Status)"
            action={
              <div className="flex items-center gap-1 bg-surface2 rounded-lg p-0.5 border border-line text-[11px] font-semibold">
                {[
                  { id: 'all', label: 'All' },
                  { id: 'pending', label: 'Pending Admin' },
                  { id: 'approved', label: 'Approved' },
                  { id: 'rejected', label: 'Rejected' },
                ].map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setManagerFilterTab(t.id)}
                    className={`px-3 py-1 rounded-md transition-colors cursor-pointer ${
                      managerFilterTab === t.id
                        ? 'bg-accent text-on-accent'
                        : 'text-muted hover:text-ink'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            }
          >
            <div className="flex flex-col gap-3">
              {filteredManagerLeaves.length === 0 ? (
                <div className="py-10 text-center text-muted italic text-[13px]">
                  No leave requests found in this filter tab.
                </div>
              ) : (
                filteredManagerLeaves.map((req) => {
                  const isPending = req.status === 'Pending Admin Approval';
                  const isApproved = req.status === 'Approved by Admin';
                  const isRejected = req.status === 'Rejected by Admin';

                  return (
                    <div
                      key={req.id}
                      className={`p-4 rounded-xl border transition-all flex flex-col gap-3.5 ${
                        isPending
                          ? 'bg-surface2/50 border-warn/40 hover:border-warn'
                          : isApproved
                          ? 'bg-surface2/30 border-line hover:border-accent/50'
                          : 'bg-surface2/20 border-bad/30'
                      }`}
                    >
                      {/* Request Header */}
                      <div className="flex items-start justify-between gap-3 flex-wrap">
                        <div className="flex items-center gap-2.5">
                          <div
                            className={`w-9 h-9 rounded-xl flex items-center justify-center font-mono font-bold text-[12px] border ${
                              isPending
                                ? 'bg-warn/15 text-warn border-warn/40'
                                : isApproved
                                ? 'bg-accent/15 text-accent border-accent/40'
                                : 'bg-bad/15 text-bad border-bad/40'
                            }`}
                          >
                            {req.type.slice(0, 2).toUpperCase()}
                          </div>
                          <div>
                            <div className="flex items-center gap-2">
                              <h4 className="font-bold text-[14px] text-ink">
                                {req.type}
                              </h4>
                              <Tag variant="default">{req.duration}</Tag>
                              <span className="text-[11px] text-muted font-mono">
                                ({req.dayMode})
                              </span>
                            </div>
                            <span className="text-[12px] text-muted flex items-center gap-1.5 mt-0.5">
                              <CalendarIcon size={12} className="text-accent" />
                              <span className="font-semibold text-ink font-mono">
                                {req.datesFormatted}
                              </span>
                              <span>· Applied {req.appliedAt}</span>
                            </span>
                          </div>
                        </div>

                        {/* Status Badge */}
                        <div className="flex items-center gap-2">
                          <span
                            className={`px-3 py-1 rounded-full text-[11.5px] font-bold flex items-center gap-1.5 border ${
                              isPending
                                ? 'bg-warn/15 text-warn border-warn/50'
                                : isApproved
                                ? 'bg-good/15 text-good border-good/50'
                                : 'bg-bad/15 text-bad border-bad/50'
                            }`}
                          >
                            {isPending && <Clock size={13} className="animate-pulse" />}
                            {isApproved && <CheckCircle2 size={13} />}
                            {isRejected && <XCircle size={13} />}
                            <span>{req.status}</span>
                          </span>

                          {isPending && (
                            <button
                              type="button"
                              onClick={() => handleWithdrawRequest(req.id)}
                              className="px-2.5 py-1 rounded-lg bg-surface text-muted hover:text-bad border border-line text-[11px] font-semibold transition-colors cursor-pointer"
                            >
                              Withdraw
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Request Details & Interim Lead */}
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-[12px] p-3 rounded-lg bg-surface/60 border border-line/50">
                        <div className="flex flex-col gap-1">
                          <span className="text-[10.5px] font-mono uppercase text-muted tracking-wider">
                            Reason for Absence:
                          </span>
                          <span className="text-ink italic">"{req.reason}"</span>
                        </div>

                        <div className="flex flex-col gap-1 md:border-l md:border-line/40 md:pl-3">
                          <span className="text-[10.5px] font-mono uppercase text-muted tracking-wider flex items-center gap-1">
                            <UserCheck size={12} className="text-accent" />
                            <span>Interim Acting Lead:</span>
                          </span>
                          <span className="text-ink font-semibold">
                            {req.interimLead}
                          </span>
                          <span className="text-[11px] text-muted">
                            Authorized to unblock team PRs and daily standups
                          </span>
                        </div>
                      </div>

                      {/* Approver Status Section */}
                      <div className="p-3 rounded-xl bg-surface2/40 border border-line/60 flex flex-col gap-2">
                        <div className="flex items-center justify-between text-[11.5px] flex-wrap gap-2">
                          <div className="flex items-center gap-2 text-muted">
                            <ShieldCheck size={14} className="text-accent" />
                            <span>
                              Approving Authority:{' '}
                              <strong className="text-ink font-semibold">
                                {req.routedTo}
                              </strong>
                            </span>
                          </div>
                          {req.adminReviewedAt && (
                            <span className="text-[11px] text-muted font-mono">
                              Reviewed: {req.adminReviewedAt}
                            </span>
                          )}
                        </div>

                        {req.adminNote && (
                          <div
                            className={`p-2.5 rounded-lg text-[12px] flex items-start gap-2 border ${
                              isApproved
                                ? 'bg-good/10 text-good border-good/30'
                                : 'bg-bad/10 text-bad border-bad/30'
                            }`}
                          >
                            <Info size={14} className="shrink-0 mt-0.5" />
                            <div>
                              <strong>Admin Remark:</strong> {req.adminNote}
                            </div>
                          </div>
                        )}

                        {/* Awaiting Admin Decision Notice */}
                        {isPending && (
                          <div className="mt-1 pt-2 border-t border-line/40 flex items-center justify-between gap-2 flex-wrap text-[11.5px]">
                            <span className="flex items-center gap-1.5 text-warn/90">
                              <Clock size={12} className="shrink-0 text-warn" />
                              <span>Awaiting review and approval from Admin (Vikram Malhotra).</span>
                            </span>
                            <span className="text-[10px] px-2 py-0.5 rounded bg-surface border border-line text-muted font-mono">
                              Admin Authorization Only
                            </span>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </Card>
        </div>
      )}

      {/* ============================================================== */}
      {/* 2. TEAM MASTER CALENDAR (EVENTS, LEAVES & SCHEDULES)           */}
      {/* ============================================================== */}
      <div className="w-full">
        <Card
          dataW="leavecal"
          title="Team Calendar: Department Events, Leaves & Schedules"
        >
          <Calendar days={calendarDays} selectedDay={6} />

          {/* All leave this month summary */}
          <div className="flex flex-col gap-2 pt-3 border-t border-line/40">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-muted">
                Active approved leaves this month
              </span>
              <span className="text-[11px] text-accent font-mono font-semibold">
                November 2026
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
              <div className="p-2.5 rounded-lg bg-surface2/60 border border-line/50">
                <span className="text-[12.5px] font-bold text-ink block">Rahul Verma</span>
                <span className="text-[10.5px] text-muted font-mono block">QA Lead</span>
                <span className="text-[11px] text-accent2">4–6 Nov (3 days)</span>
              </div>
              <div className="p-2.5 rounded-lg bg-surface2/60 border border-line/50">
                <span className="text-[12.5px] font-bold text-ink block">Divya Menon</span>
                <span className="text-[10.5px] text-muted font-mono block">Design Lead</span>
                <span className="text-[11px] text-accent2">5–6 Nov (2 days)</span>
              </div>
              <div className="p-2.5 rounded-lg bg-surface2/60 border border-line/50">
                <span className="text-[12.5px] font-bold text-ink block">Sunita Rao</span>
                <span className="text-[10.5px] text-muted font-mono block">HR Partner</span>
                <span className="text-[11px] text-accent2">6 Nov (1 day)</span>
              </div>
              <div className="p-2.5 rounded-lg bg-surface2/60 border border-accent/40 bg-accent/5">
                <span className="text-[12.5px] font-bold text-ink block flex items-center justify-between">
                  <span>Lokesh Kumar</span>
                  <span className="text-[9.5px] px-1.5 py-0.2 rounded bg-accent text-on-accent font-bold">Manager</span>
                </span>
                <span className="text-[10.5px] text-muted font-mono block">Engineering Mgr</span>
                <span className="text-[11px] text-accent font-semibold">18–20 Nov (Pending Admin)</span>
              </div>
            </div>
          </div>
        </Card>
      </div>

      {/* ============================================================== */}
      {/* 3. APPLY LEAVE DRAWER (FOR MANAGER)                           */}
      {/* ============================================================== */}
      <Drawer
        isOpen={isApplyDrawerOpen}
        onClose={() => setIsApplyDrawerOpen(false)}
        title="Apply for Personal Leave"
        subtitle="Manager Leave Portal · Routed to Admin for Approval"
        width="500px"
      >
        <form onSubmit={handleApplySubmit} className="flex flex-col gap-4 text-[13px]">
          {/* Leave Type Select */}
          <FormField label="Leave Type" id="mgr-leave-type" required>
            <select
              id="mgr-leave-type"
              value={applyForm.type}
              onChange={(e) => setApplyForm({ ...applyForm, type: e.target.value })}
              className="w-full bg-surface2 text-ink text-[13px] px-3.5 py-2.5 rounded-xl border border-line focus:border-accent outline-none font-sans"
            >
              <option value="Privilege Leave">Privilege Leave (PL) — 14 days remaining</option>
              <option value="Casual Leave">Casual Leave (CL) — 6 days remaining</option>
              <option value="Sick Leave">Sick Leave (SL) — 8 days remaining</option>
              <option value="Comp-Off">Comp-Off — 2 days available</option>
              <option value="Paternity / Family Leave">Paternity / Family Leave</option>
            </select>
          </FormField>

          {/* Day Mode Toggle */}
          <div className="flex flex-col gap-1.5">
            <span className="text-[11px] font-mono uppercase text-muted tracking-wider font-semibold">
              Duration Mode:
            </span>
            <div className="grid grid-cols-3 gap-2">
              {['Full Day', 'First Half', 'Second Half'].map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setApplyForm({ ...applyForm, dayMode: mode })}
                  className={`py-2 px-3 rounded-xl text-[12px] font-semibold border transition-all cursor-pointer ${
                    applyForm.dayMode === mode
                      ? 'bg-accent text-on-accent border-accent shadow-sm'
                      : 'bg-surface2 text-muted border-line hover:text-ink'
                  }`}
                >
                  {mode}
                </button>
              ))}
            </div>
          </div>

          {/* Date Range Inputs */}
          <div className="grid grid-cols-2 gap-3">
            <FormField label="Start Date" id="mgr-start-date" required>
              <input
                id="mgr-start-date"
                type="date"
                value={applyForm.startDate}
                min="2026-11-01"
                max="2026-12-31"
                onChange={(e) => setApplyForm({ ...applyForm, startDate: e.target.value })}
                className="w-full bg-surface2 text-ink text-[12.5px] px-3 py-2 rounded-xl border border-line font-mono focus:border-accent outline-none"
              />
            </FormField>

            <FormField label="End Date" id="mgr-end-date" required>
              <input
                id="mgr-end-date"
                type="date"
                value={applyForm.endDate}
                min={applyForm.startDate || '2026-11-01'}
                max="2026-12-31"
                onChange={(e) => setApplyForm({ ...applyForm, endDate: e.target.value })}
                className="w-full bg-surface2 text-ink text-[12.5px] px-3 py-2 rounded-xl border border-line font-mono focus:border-accent outline-none"
              />
            </FormField>
          </div>

          {/* Interim Acting Lead */}
          <FormField label="Interim Acting Lead (Delegation during absence)" id="mgr-interim-lead" required>
            <select
              id="mgr-interim-lead"
              value={applyForm.interimLead}
              onChange={(e) => setApplyForm({ ...applyForm, interimLead: e.target.value })}
              className="w-full bg-surface2 text-ink text-[13px] px-3.5 py-2.5 rounded-xl border border-line focus:border-accent outline-none font-sans"
            >
              <option value="Sneha Reddy">Sneha Reddy (Lead Engineer — Frontend Guild)</option>
              <option value="Aarav Mehta">Aarav Mehta (Senior Architect — Platform)</option>
              <option value="Rahul Verma">Rahul Verma (QA Lead — Quality Engineering)</option>
              <option value="Divya Menon">Divya Menon (Design Lead — Design System)</option>
            </select>
            <p className="text-[11px] text-muted mt-1">
              The assigned lead will receive delegate permissions to review sprint blockers and standup notes.
            </p>
          </FormField>

          {/* Reason Textarea */}
          <FormField label="Reason for Leave" id="mgr-leave-reason" required>
            <Textarea
              id="mgr-leave-reason"
              rows={3}
              value={applyForm.reason}
              onChange={(e) => setApplyForm({ ...applyForm, reason: e.target.value })}
              placeholder="e.g. Attending annual architecture conference and scheduled family vacation..."
              required
            />
          </FormField>

          {/* Emergency Contact */}
          <FormField label="Emergency Contact Phone" id="mgr-contact">
            <input
              id="mgr-contact"
              type="text"
              value={applyForm.emergencyContact}
              onChange={(e) => setApplyForm({ ...applyForm, emergencyContact: e.target.value })}
              className="w-full bg-surface2 text-ink text-[12.5px] px-3 py-2 rounded-xl border border-line font-mono focus:border-accent outline-none"
            />
          </FormField>

          {/* Drawer Actions */}
          <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-line mt-2">
            <button
              type="button"
              onClick={() => setIsApplyDrawerOpen(false)}
              className="px-4 py-2 rounded-xl bg-surface2 text-muted hover:text-ink text-[12.5px] font-semibold transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-xl font-bold text-[12.5px] shadow-sm hover:brightness-110 active:scale-95 transition-all flex items-center gap-1.5 cursor-pointer"
              style={{
                backgroundColor: 'var(--accent)',
                color: 'var(--on-accent)',
              }}
            >
              <Send size={14} />
              <span>Submit for Admin Approval</span>
            </button>
          </div>
        </form>
      </Drawer>

      {/* Confirmation Dialog for Approve / Reject Leave */}
      {confirmDecision && (
        <div className="fixed inset-0 z-[100] bg-black/50 flex items-center justify-center p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="mgr-leave-confirm-title"
            className="w-full max-w-md rounded-2xl bg-surface border border-line shadow-2xl p-5 flex flex-col gap-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 id="mgr-leave-confirm-title" className="text-[15px] font-display font-bold text-ink">
                  {confirmDecision.action === 'approve' ? 'Approve Leave Request?' : 'Reject Leave Request?'}
                </h3>
                <p className="text-[12px] text-muted mt-1">
                  {confirmDecision.req.name} · {confirmDecision.req.type} ({confirmDecision.req.days})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setConfirmDecision(null)}
                aria-label="Close confirmation dialog"
                className="p-1.5 rounded-lg text-muted hover:text-ink hover:bg-surface2 cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <div className="rounded-xl bg-surface2/60 border border-line/60 p-3 text-[12px] flex flex-col gap-1">
              <div className="flex justify-between gap-2">
                <span className="text-muted">Dates</span>
                <span className="font-semibold text-ink">{confirmDecision.req.dates}</span>
              </div>
              {confirmDecision.req.department && (
                <div className="flex justify-between gap-2">
                  <span className="text-muted">Department</span>
                  <span className="text-ink">{confirmDecision.req.department}</span>
                </div>
              )}
              <div className="flex justify-between gap-2">
                <span className="text-muted">Reason</span>
                <span className="text-ink text-right">{confirmDecision.req.reason}</span>
              </div>
            </div>

            {confirmDecision.action === 'reject' && (
              <div className="flex flex-col gap-1.5">
                <label htmlFor="mgr-reject-reason" className="text-[12px] font-semibold text-ink">
                  Rejection reason
                </label>
                <input
                  id="mgr-reject-reason"
                  type="text"
                  value={rejectionReason}
                  onChange={(e) => setRejectionReason(e.target.value)}
                  placeholder="e.g., Sprint release window coverage needed"
                  className="w-full bg-surface2 border border-line rounded-xl px-3 py-2 text-[12.5px] text-ink focus:outline-none focus:border-bad"
                />
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={Boolean(processingId)}
                onClick={() => setConfirmDecision(null)}
                className="px-3.5 py-2 rounded-xl border border-line bg-surface2 text-[12.5px] font-semibold text-muted hover:text-ink cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={Boolean(processingId)}
                onClick={handleConfirmDecision}
                className={`px-4 py-2 rounded-xl text-[12.5px] font-bold cursor-pointer disabled:opacity-50 ${
                  confirmDecision.action === 'approve'
                    ? 'bg-accent text-on-accent'
                    : 'bg-bad text-white'
                }`}
              >
                {processingId
                  ? 'Processing...'
                  : confirmDecision.action === 'approve'
                  ? 'Confirm Approval'
                  : 'Confirm Rejection'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
