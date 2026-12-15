import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  FileText,
  Clock,
  CheckCircle2,
  XCircle,
  CalendarOff,
  CalendarPlus,
  Search,
  Download,
  RefreshCw,
  Eye,
  History,
  Check,
  X,
  Plus,
  ShieldAlert,
} from 'lucide-react';
import { apiClient, hasBackendSession } from '../../../../api/index.js';
import { subscribeLiveSync } from '../../../../services/liveSync.js';
import { useStore } from '../../context/StoreContext';
import {
  fetchItAdminOperationalData,
  buildItLeaveWorkspace,
  getItIstDateKey,
} from '../../services/itAdminDataService.js';
import {
  ItPageHeader,
  ItStatCard,
  ItSectionCard,
  ItStatusBadge,
  ItEmptyState,
  ItErrorState,
  ItLoadingSkeleton,
  ItConfirmModal,
} from '../shared/ItUi';

function csvCell(val) {
  return `"${String(val ?? '').replace(/"/g, '""')}"`;
}

const LEAVE_TABS = [
  { id: 'all', label: 'All Requests' },
  { id: 'pending', label: 'Pending Requests' },
  { id: 'approved', label: 'Approved Requests' },
  { id: 'rejected', label: 'Rejected Requests' },
  { id: 'current', label: 'Currently on Leave' },
  { id: 'upcoming', label: 'Upcoming Leaves' },
];

export function LeaveManagementPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { currentUser, showToast } = useStore();

  const [activeTab, setActiveTab] = useState(() => searchParams.get('tab') || 'all');
  const [searchQuery, setSearchQuery] = useState('');
  const [deptFilter, setDeptFilter] = useState('All');
  const [typeFilter, setTypeFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState('All');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  const [rawData, setRawData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  // Modals
  const [detailLeave, setDetailLeave] = useState(null);
  const [historyEmployee, setHistoryEmployee] = useState(null);
  const [reviewAction, setReviewAction] = useState(null); // { leave, status: 'Approved' | 'Rejected' }
  const [reviewComment, setReviewComment] = useState('');
  const [submittingReview, setSubmittingReview] = useState(false);

  const [applyModalOpen, setApplyModalOpen] = useState(false);
  const [applyForm, setApplyForm] = useState({
    leaveType: 'Casual Leave',
    startDate: getItIstDateKey(new Date()),
    endDate: getItIstDateKey(new Date()),
    reason: '',
  });
  const [submittingApply, setSubmittingApply] = useState(false);

  useEffect(() => {
    const tabParam = searchParams.get('tab');
    if (tabParam && LEAVE_TABS.some((t) => t.id === tabParam)) {
      setActiveTab(tabParam);
    }
  }, [searchParams]);

  const handleTabChange = (tabId) => {
    setActiveTab(tabId);
    const next = new URLSearchParams(searchParams);
    if (tabId === 'all') next.delete('tab');
    else next.set('tab', tabId);
    setSearchParams(next, { replace: true });
  };

  const loadLeaves = useCallback(async ({ silent = false } = {}) => {
    if (!silent) setLoading(true);
    else setRefreshing(true);
    setError('');
    try {
      const next = await fetchItAdminOperationalData();
      setRawData(next);
      if (next.leaves?.status === 'error') {
        setError(next.leaves.error);
      }
    } catch (err) {
      setError(err?.message || 'Unable to load leave records.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadLeaves();
    const unsub = subscribeLiveSync(
      ['leaves', 'employees'],
      () => loadLeaves({ silent: true }),
      { pollIntervalMs: 0, triggerOnFocus: false, debounceMs: 500 }
    );
    return unsub;
  }, [loadLeaves]);

  const todayKey = useMemo(() => getItIstDateKey(new Date()), []);

  const workspace = useMemo(
    () =>
      buildItLeaveWorkspace({
        employees: rawData?.employees?.data || [],
        leaves: rawData?.leaves?.data || [],
        permissions: rawData?.permissions || null,
        currentUser,
        todayKey,
      }),
    [rawData, currentUser, todayKey]
  );

  const deptOptions = useMemo(() => {
    const set = new Set();
    (rawData?.departments?.data || []).forEach((d) => d?.name && set.add(d.name));
    workspace.leaves.forEach((l) => l.department && set.add(l.department));
    return ['All', ...Array.from(set).sort()];
  }, [rawData, workspace.leaves]);

  const typeOptions = useMemo(() => {
    const set = new Set(['Casual Leave', 'Sick Leave', 'Earned Leave']);
    workspace.leaves.forEach((l) => l.leaveType && set.add(l.leaveType));
    return ['All', ...Array.from(set).sort()];
  }, [workspace.leaves]);

  const filteredLeaves = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return workspace.leaves.filter((l) => {
      const stLow = String(l.status || '').toLowerCase();
      if (activeTab === 'pending' && stLow !== 'pending') return false;
      if (activeTab === 'approved' && stLow !== 'approved') return false;
      if (activeTab === 'rejected' && stLow !== 'rejected') return false;
      if (activeTab === 'current') {
        if (stLow !== 'approved' || !l.startDate || !l.endDate || l.startDate > todayKey || todayKey > l.endDate) {
          return false;
        }
      }
      if (activeTab === 'upcoming') {
        if (!['approved', 'pending'].includes(stLow) || !l.startDate || l.startDate <= todayKey) {
          return false;
        }
      }

      if (deptFilter !== 'All' && l.department !== deptFilter) return false;
      if (typeFilter !== 'All' && l.leaveType !== typeFilter) return false;
      if (statusFilter !== 'All' && stLow !== statusFilter.toLowerCase()) return false;
      if (dateFrom && l.endDate && l.endDate < dateFrom) return false;
      if (dateTo && l.startDate && l.startDate > dateTo) return false;

      if (q) {
        const hay = `${l.id} ${l.employeeId} ${l.employeeName} ${l.department} ${l.leaveType} ${l.reason}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [workspace.leaves, activeTab, deptFilter, typeFilter, statusFilter, dateFrom, dateTo, searchQuery, todayKey]);

  const employeeHistoryRows = useMemo(() => {
    if (!historyEmployee) return [];
    return workspace.leaves.filter((l) => l.employeeId === historyEmployee.employeeId);
  }, [historyEmployee, workspace.leaves]);

  const handleConfirmReview = async () => {
    if (!reviewAction?.leave) return;
    setSubmittingReview(true);
    try {
      await apiClient.patch(`/v1/leaves/${encodeURIComponent(reviewAction.leave.id)}/review`, {
        status: reviewAction.status,
        comment: reviewComment.trim() || undefined,
      });
      showToast(`Leave ${reviewAction.leave.id} marked as ${reviewAction.status}.`);
      setReviewAction(null);
      setReviewComment('');
      await loadLeaves({ silent: true });
    } catch (err) {
      showToast(err?.message || 'Unable to update leave status.');
    } finally {
      setSubmittingReview(false);
    }
  };

  const handleApplyLeaveSubmit = async (e) => {
    e.preventDefault();
    if (!hasBackendSession()) {
      showToast('Backend authentication session required to submit leave.');
      return;
    }
    if (!applyForm.startDate || !applyForm.endDate || applyForm.endDate < applyForm.startDate) {
      showToast('Please choose valid From and To dates.');
      return;
    }
    if (applyForm.reason.trim().length < 2) {
      showToast('Please enter a leave reason.');
      return;
    }
    setSubmittingApply(true);
    try {
      await apiClient.post('/v1/leaves', {
        leaveType: applyForm.leaveType,
        startDate: applyForm.startDate,
        endDate: applyForm.endDate,
        reason: applyForm.reason.trim(),
      });
      showToast('Leave request submitted to PostgreSQL.');
      setApplyModalOpen(false);
      setApplyForm({
        leaveType: 'Casual Leave',
        startDate: todayKey,
        endDate: todayKey,
        reason: '',
      });
      await loadLeaves({ silent: true });
    } catch (err) {
      showToast(err?.message || 'Unable to submit leave request.');
    } finally {
      setSubmittingApply(false);
    }
  };

  const handleExportCsv = () => {
    if (!filteredLeaves.length) {
      showToast('No leave records match the current filter.');
      return;
    }
    const headers = [
      'Leave ID',
      'Employee Name',
      'Employee ID',
      'Department',
      'Leave Type',
      'From Date',
      'To Date',
      'Days',
      'Request Date',
      'Reason',
      'Status',
    ];
    const rows = filteredLeaves.map((l) =>
      [
        csvCell(l.id),
        csvCell(l.employeeName),
        csvCell(l.employeeId),
        csvCell(l.department),
        csvCell(l.leaveType),
        csvCell(l.startDate),
        csvCell(l.endDate),
        csvCell(l.daysCount),
        csvCell(l.requestDate),
        csvCell(l.reason),
        csvCell(l.status),
      ].join(',')
    );
    const csv = [headers.map(csvCell).join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `it_leaves_${activeTab}_${todayKey}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    showToast(`Exported ${filteredLeaves.length} leave requests to CSV.`);
  };

  const s = workspace.summary;
  const kpiCards = [
    {
      title: 'Total Leave Requests',
      value: s.totalRequests,
      subtitle: 'All accessible requests',
      icon: FileText,
      tone: 'blue',
      onClick: () => handleTabChange('all'),
    },
    {
      title: 'Pending Requests',
      value: s.pendingRequests,
      subtitle: 'Awaiting decision',
      icon: Clock,
      tone: s.pendingRequests > 0 ? 'amber' : 'slate',
      onClick: () => handleTabChange('pending'),
    },
    {
      title: 'Approved Requests',
      value: s.approvedRequests,
      subtitle: 'Confirmed leave requests',
      icon: CheckCircle2,
      tone: 'emerald',
      onClick: () => handleTabChange('approved'),
    },
    {
      title: 'Rejected Requests',
      value: s.rejectedRequests,
      subtitle: 'Declined requests',
      icon: XCircle,
      tone: s.rejectedRequests > 0 ? 'rose' : 'slate',
      onClick: () => handleTabChange('rejected'),
    },
    {
      title: 'Currently on Leave',
      value: s.currentlyOnLeave,
      subtitle: `Approved covering ${todayKey}`,
      icon: CalendarOff,
      tone: s.currentlyOnLeave > 0 ? 'amber' : 'slate',
      onClick: () => handleTabChange('current'),
    },
    {
      title: 'Upcoming Leaves',
      value: s.upcomingLeaves,
      subtitle: 'Scheduled after today',
      icon: CalendarPlus,
      tone: 'indigo',
      onClick: () => handleTabChange('upcoming'),
    },
  ];

  const balances = rawData?.leaveBalances;

  return (
    <div className="flex flex-col gap-5 w-full min-w-0">
      <ItPageHeader
        eyebrow="Time Off & Leave Operations"
        title="Leave Management"
        subtitle="Track leave requests, balances, scheduled absences, and role-authorized approvals"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={refreshing}
              onClick={() => loadLeaves({ silent: true })}
              className="h-9 px-3 rounded-lg bg-white border border-slate-300 text-slate-700 hover:bg-slate-50 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
            <button
              type="button"
              onClick={handleExportCsv}
              className="h-9 px-3 rounded-lg bg-white border border-slate-300 text-slate-700 hover:bg-slate-50 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-slate-500" />
              <span>Export CSV</span>
            </button>
            {workspace.canApplyLeave && (
              <button
                type="button"
                onClick={() => setApplyModalOpen(true)}
                className="h-9 px-4 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shadow-sm"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Apply for Leave</span>
              </button>
            )}
          </div>
        }
      />

      {!workspace.canApproveLeave && !workspace.canRejectLeave && (
        <div className="flex items-start gap-2.5 rounded-xl bg-amber-50 border border-amber-200 px-4 py-3 text-xs text-amber-900">
          <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          <div>
            <strong>RBAC Approval Scope:</strong> Your current role (<code className="font-mono">{currentUser?.role || 'IT_ADMIN'}</code>) is authorized to view accessible leave requests and submit leaves, while leave approval/rejection remains restricted to HR/Managers per backend permissions.
          </div>
        </div>
      )}

      {error && <ItErrorState message={error} onRetry={loadLeaves} />}

      {/* 6 Leave KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3">
        {kpiCards.map((c) => (
          <ItStatCard
            key={c.title}
            title={c.title}
            value={c.value}
            subtitle={c.subtitle}
            icon={c.icon}
            tone={c.tone}
            loading={loading}
            onClick={c.onClick}
          />
        ))}
      </div>

      {/* Personal Leave Balance Strip from /v1/leaves/balances */}
      {balances && (
        <div className="bg-white border border-slate-200 rounded-xl px-5 py-3 shadow-sm flex flex-wrap items-center justify-between gap-4 text-xs">
          <span className="font-bold text-slate-700">
            Your Leave Balance ({currentUser?.employeeId || 'Self'})
          </span>
          <div className="flex flex-wrap items-center gap-4 tabular-nums">
            <span>Casual: <strong className="text-blue-700">{balances.cl ?? balances.casual?.available ?? 0}</strong> / {balances.casual?.total ?? 12}</span>
            <span>Sick: <strong className="text-emerald-700">{balances.sl ?? balances.sick?.available ?? 0}</strong> / {balances.sick?.total ?? 10}</span>
            <span>Earned: <strong className="text-indigo-700">{balances.el ?? balances.earned?.available ?? 0}</strong> / {balances.earned?.total ?? 15}</span>
            <span className="px-2.5 py-0.5 rounded-full bg-slate-100 font-bold text-slate-800">
              Total Available: {balances.totalAvailable ?? 0}d
            </span>
          </div>
        </div>
      )}

      {/* 6 Leave Tabs + Search & Filter Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-sm space-y-3">
        <div className="flex flex-wrap gap-1.5 border-b border-slate-100 pb-3">
          {LEAVE_TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => handleTabChange(tab.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                activeTab === tab.id
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search employee name, ID, leave ID, or reason..."
              className="w-full h-9 pl-9 pr-3 rounded-lg border border-slate-300 bg-white text-xs text-slate-900"
            />
          </div>

          <select
            aria-label="Filter by Department"
            value={deptFilter}
            onChange={(e) => setDeptFilter(e.target.value)}
            className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-800"
          >
            {deptOptions.map((d) => (
              <option key={d} value={d}>{d === 'All' ? 'All Departments' : d}</option>
            ))}
          </select>

          <select
            aria-label="Filter by Leave Type"
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-800"
          >
            {typeOptions.map((t) => (
              <option key={t} value={t}>{t === 'All' ? 'All Leave Types' : t}</option>
            ))}
          </select>

          <select
            aria-label="Filter by Status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-800"
          >
            <option value="All">All Statuses</option>
            <option value="Pending">Pending</option>
            <option value="Approved">Approved</option>
            <option value="Rejected">Rejected</option>
            <option value="Withdrawn">Withdrawn</option>
          </select>

          <input
            type="date"
            aria-label="Filter from date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            className="h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-xs text-slate-800"
          />
          <input
            type="date"
            aria-label="Filter to date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            className="h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-xs text-slate-800"
          />
        </div>
      </div>

      {/* Leave Management Table */}
      <ItSectionCard
        title="Leave Requests"
        subtitle="Real-time PostgreSQL leave ledger"
        count={filteredLeaves.length}
      >
        {loading ? (
          <ItLoadingSkeleton rows={5} heightClass="h-10" />
        ) : filteredLeaves.length === 0 ? (
          <ItEmptyState
            icon={CalendarOff}
            title="No leave requests found"
            description="No leave records match the active tab and filter criteria."
          />
        ) : (
          <div className="overflow-x-auto -mx-1">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase text-[10px] font-bold tracking-wider">
                  <th className="py-2.5 px-3">Leave ID</th>
                  <th className="py-2.5 px-3">Employee</th>
                  <th className="py-2.5 px-3">Department</th>
                  <th className="py-2.5 px-3">Leave Type</th>
                  <th className="py-2.5 px-3">From</th>
                  <th className="py-2.5 px-3">To</th>
                  <th className="py-2.5 px-3">Days</th>
                  <th className="py-2.5 px-3">Requested</th>
                  <th className="py-2.5 px-3">Reason</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredLeaves.map((leave) => {
                  const isPending = String(leave.status).toLowerCase() === 'pending';
                  const isSelf = String(leave.employeeId).toLowerCase() === String(currentUser?.employeeId || '').toLowerCase();
                  const canActOnRow = isPending && !isSelf && (workspace.canApproveLeave || workspace.canRejectLeave);

                  return (
                    <tr key={leave.id} className="hover:bg-slate-50 transition">
                      <td className="py-2.5 px-3 font-mono font-semibold text-blue-700 whitespace-nowrap">{leave.id}</td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <div className="font-semibold text-slate-900">{leave.employeeName}</div>
                        <div className="text-[11px] text-slate-500">{leave.employeeId}</div>
                      </td>
                      <td className="py-2.5 px-3 text-slate-700 whitespace-nowrap">{leave.department}</td>
                      <td className="py-2.5 px-3 font-medium text-slate-800 whitespace-nowrap">{leave.leaveType}</td>
                      <td className="py-2.5 px-3 text-slate-700 tabular-nums whitespace-nowrap">{leave.startDate}</td>
                      <td className="py-2.5 px-3 text-slate-700 tabular-nums whitespace-nowrap">{leave.endDate}</td>
                      <td className="py-2.5 px-3 font-bold text-slate-900 tabular-nums">{leave.daysCount}</td>
                      <td className="py-2.5 px-3 text-slate-500 tabular-nums whitespace-nowrap">{leave.requestDate}</td>
                      <td className="py-2.5 px-3 text-slate-600 max-w-[180px] truncate" title={leave.reason}>{leave.reason}</td>
                      <td className="py-2.5 px-3 whitespace-nowrap"><ItStatusBadge status={leave.status} /></td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            type="button"
                            title="View leave details"
                            onClick={() => setDetailLeave(leave)}
                            className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            title="Employee leave history"
                            onClick={() => setHistoryEmployee(leave)}
                            className="p-1.5 rounded-lg border border-slate-200 text-blue-600 hover:bg-blue-50 cursor-pointer"
                          >
                            <History className="w-3.5 h-3.5" />
                          </button>
                          {canActOnRow && workspace.canApproveLeave && (
                            <button
                              type="button"
                              onClick={() => {
                                setReviewAction({ leave, status: 'Approved' });
                                setReviewComment('');
                              }}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold cursor-pointer"
                            >
                              <Check className="w-3 h-3" />
                              <span>Approve</span>
                            </button>
                          )}
                          {canActOnRow && workspace.canRejectLeave && (
                            <button
                              type="button"
                              onClick={() => {
                                setReviewAction({ leave, status: 'Rejected' });
                                setReviewComment('');
                              }}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white border border-rose-200 text-rose-600 hover:bg-rose-50 text-[11px] font-semibold cursor-pointer"
                            >
                              <X className="w-3 h-3" />
                              <span>Reject</span>
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </ItSectionCard>

      {/* Details Modal */}
      <ItConfirmModal
        isOpen={Boolean(detailLeave)}
        title={detailLeave ? `Leave Request ${detailLeave.id}` : 'Leave Details'}
        hideConfirm
        onClose={() => setDetailLeave(null)}
      >
        {detailLeave && (
          <div className="space-y-2 text-xs">
            {[
              ['Employee', `${detailLeave.employeeName} (${detailLeave.employeeId})`],
              ['Department', detailLeave.department],
              ['Leave Type', detailLeave.leaveType],
              ['Period', `${detailLeave.startDate} to ${detailLeave.endDate} (${detailLeave.daysCount} day(s))`],
              ['Request Date', detailLeave.requestDate],
              ['Status', detailLeave.status],
              ['Reviewed By', detailLeave.reviewedBy || '—'],
              ['Review Comment', detailLeave.reviewComment || '—'],
            ].map(([k, v]) => (
              <div key={k} className="flex justify-between gap-4 py-1.5 border-b border-slate-100">
                <span className="text-slate-500">{k}</span>
                <span className="font-semibold text-slate-900 text-right">{v}</span>
              </div>
            ))}
            <div className="pt-1">
              <span className="text-slate-500 block mb-1">Leave Reason</span>
              <p className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-slate-800">{detailLeave.reason}</p>
            </div>
          </div>
        )}
      </ItConfirmModal>

      {/* Employee Leave History Modal */}
      <ItConfirmModal
        isOpen={Boolean(historyEmployee)}
        title={historyEmployee ? `Leave History — ${historyEmployee.employeeName} (${historyEmployee.employeeId})` : 'Leave History'}
        hideConfirm
        onClose={() => setHistoryEmployee(null)}
      >
        {employeeHistoryRows.length === 0 ? (
          <ItEmptyState title="No leave history" description="No prior leave requests recorded." />
        ) : (
          <div className="space-y-2 text-xs">
            {employeeHistoryRows.map((h) => (
              <div key={h.id} className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                <div>
                  <div className="font-semibold text-slate-900">{h.leaveType} · {h.daysCount}d</div>
                  <div className="text-[11px] text-slate-500">{h.startDate} to {h.endDate}</div>
                </div>
                <ItStatusBadge status={h.status} />
              </div>
            ))}
          </div>
        )}
      </ItConfirmModal>

      {/* Approve / Reject Confirmation Modal (Authorized roles only) */}
      <ItConfirmModal
        isOpen={Boolean(reviewAction)}
        title={reviewAction ? `${reviewAction.status === 'Approved' ? 'Approve' : 'Reject'} Leave Request` : ''}
        description={
          reviewAction
            ? `Confirm setting leave ${reviewAction.leave.id} (${reviewAction.leave.employeeName}, ${reviewAction.leave.startDate} to ${reviewAction.leave.endDate}) to ${reviewAction.status}?`
            : ''
        }
        confirmLabel={reviewAction?.status === 'Approved' ? 'Confirm Approval' : 'Confirm Rejection'}
        confirmTone={reviewAction?.status === 'Approved' ? 'primary' : 'danger'}
        loading={submittingReview}
        onConfirm={handleConfirmReview}
        onClose={() => setReviewAction(null)}
      >
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">Optional Review Comment</label>
          <textarea
            rows={3}
            value={reviewComment}
            onChange={(e) => setReviewComment(e.target.value)}
            placeholder="Add an optional decision note..."
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900"
          />
        </div>
      </ItConfirmModal>

      {/* Apply for Leave Modal */}
      {applyModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4" role="dialog" aria-modal="true">
          <div className="bg-white border border-slate-200 rounded-xl shadow-xl w-full max-w-md overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">Apply for Leave</h3>
              <button
                type="button"
                onClick={() => setApplyModalOpen(false)}
                className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleApplyLeaveSubmit} className="p-5 space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Leave Type</label>
                <select
                  value={applyForm.leaveType}
                  onChange={(e) => setApplyForm({ ...applyForm, leaveType: e.target.value })}
                  className="w-full h-9 rounded-lg border border-slate-300 px-2.5 text-slate-900"
                >
                  <option value="Casual Leave">Casual Leave</option>
                  <option value="Sick Leave">Sick Leave</option>
                  <option value="Earned Leave">Earned Leave</option>
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">From Date *</label>
                  <input
                    type="date"
                    required
                    value={applyForm.startDate}
                    onChange={(e) => setApplyForm({ ...applyForm, startDate: e.target.value })}
                    className="w-full h-9 rounded-lg border border-slate-300 px-2.5 text-slate-900"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">To Date *</label>
                  <input
                    type="date"
                    required
                    value={applyForm.endDate}
                    onChange={(e) => setApplyForm({ ...applyForm, endDate: e.target.value })}
                    className="w-full h-9 rounded-lg border border-slate-300 px-2.5 text-slate-900"
                  />
                </div>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Reason *</label>
                <textarea
                  rows={3}
                  required
                  value={applyForm.reason}
                  onChange={(e) => setApplyForm({ ...applyForm, reason: e.target.value })}
                  placeholder="Provide reason for leave..."
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-slate-900"
                />
              </div>
              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setApplyModalOpen(false)}
                  className="h-9 px-4 rounded-lg border border-slate-300 bg-white text-slate-700 font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingApply}
                  className="h-9 px-4 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold cursor-pointer disabled:opacity-60"
                >
                  {submittingApply ? 'Submitting…' : 'Submit Leave'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
