// src/pages/Shifts.jsx
// Shift management module: current shift overview, weekly roster, and shift swap requests.

import React, { useState, useEffect, useCallback } from 'react';
import { apiClient, hasBackendSession } from '../../../api/index.js';
import { useAuth } from '../../../auth/AuthContext.jsx';
import { subscribeLiveSync } from '../../../services/liveSync.js';
import {
  Clock,
  Calendar,
  Repeat,
  MapPin,
  Coffee,
  ShieldCheck,
  AlertCircle,
} from 'lucide-react';
import { useToast } from '../context/ToastContext.jsx';
import { useAttendance } from '../context/AttendanceContext.jsx';
import { Card } from '../components/Card.jsx';
import { PrimaryButton, SecondaryButton } from '../components/Buttons.jsx';
import { StatusPill } from '../components/StatusPill.jsx';
import { Tag } from '../components/Tag.jsx';
import { Drawer } from '../components/Drawer.jsx';
import { Table } from '../components/Table.jsx';
import { INITIAL_SHIFTS } from '../data/employee.js';
import { formatDate, formatTime12, formatDurationWithSeconds } from '../utils/format.js';

const DEFAULT_SHIFT_OPTIONS = [
  'Morning Shift (8:00 AM – 5:00 PM)',
  'General Shift (9:30 AM – 6:30 PM)',
  'Evening Shift (1:00 PM – 10:00 PM)',
  'Night Shift (9:00 PM – 6:00 AM)',
];

const DEMO_COLLEAGUES = [
  { id: 'demo-col-1', label: 'Rahul Verma (QA Lead)' },
  { id: 'demo-col-2', label: 'Karthik Reddy (Backend Engineer)' },
  { id: 'demo-col-3', label: 'Divya Menon (UI Designer)' },
];

function getTodayIsoDate() {
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

function formatShiftTitle(name) {
  const raw = String(name || '').trim();
  if (!raw) return 'Shift';
  return /shift$/i.test(raw) ? raw : `${raw} Shift`;
}

function buildDynamicWeekRoster(assignedShift) {
  const now = new Date();
  const day = now.getDay();
  const diffToMon = (day + 6) % 7;
  const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - diffToMon);
  const sunday = new Date(monday);
  sunday.setDate(monday.getDate() + 6);

  const fmtShort = (d) => d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' });
  const fmtFull = (d) => d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
  const dayNames = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const todayLabel = fmtShort(now);

  const shiftTitle = assignedShift ? formatShiftTitle(assignedShift.name) : 'Not Assigned';
  const shiftHours = assignedShift ? `${assignedShift.startTime} – ${assignedShift.endTime}` : '--';

  const roster = dayNames.map((name, idx) => {
    const dt = new Date(monday);
    dt.setDate(monday.getDate() + idx);
    const dateStr = fmtShort(dt);
    const isWeekend = idx >= 5;
    return {
      day: name,
      date: dateStr,
      isToday: dateStr === todayLabel,
      shift: isWeekend ? 'Weekly Off' : shiftTitle,
      hours: isWeekend ? 'Off' : shiftHours,
      status: isWeekend ? 'Rest Day' : (assignedShift ? 'Assigned' : 'Pending'),
    };
  });

  return {
    roster,
    weekLabel: `Week of ${fmtShort(monday)} – ${fmtFull(sunday)}`,
  };
}

export function Shifts() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const { todayData, evaluation, nowDate } = useAttendance();
  const backendMode = hasBackendSession();

  const [shiftsData, setShiftsData] = useState(() =>
    backendMode
      ? {
          current: {
            name: 'Not Assigned',
            code: '-',
            timings: '-',
            breakWindow: '60 mins (Mandatory lunch)',
            gracePeriod: '-',
            workLocation: '-',
            weeklyOff: 'Sat & Sun',
            nextShiftChange: 'No upcoming shift changes',
          },
          roster: [],
          weekLabel: 'Current Weekly Roster',
          swapRequests: [],
        }
      : {
          ...INITIAL_SHIFTS,
          weekLabel: 'Week of 02 Nov – 08 Nov 2026 (Read-only view matching manager roster)',
        }
  );
  const [shiftOptions, setShiftOptions] = useState(DEFAULT_SHIFT_OPTIONS);
  const [colleagueOptions, setColleagueOptions] = useState(() => (backendMode ? [] : DEMO_COLLEAGUES));
  const [swapDrawerOpen, setSwapDrawerOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [swapError, setSwapError] = useState('');

  // Swap form state
  const [swapDate, setSwapDate] = useState(() => getTodayIsoDate());
  const [swapShift, setSwapShift] = useState(DEFAULT_SHIFT_OPTIONS[0]);
  const [swapColleagueId, setSwapColleagueId] = useState(() => (backendMode ? '' : DEMO_COLLEAGUES[0].id));
  const [swapReason, setSwapReason] = useState('');

  const syncShifts = useCallback(() => {
    if (!hasBackendSession()) return Promise.resolve();
    return Promise.all([
      apiClient.get('/v1/shifts/assignments').catch(() => ({ data: [] })),
      apiClient.get('/v1/shifts').catch(() => ({ data: [] })),
      apiClient.get('/v1/shifts/swaps?mine=true').catch(() => ({ data: [] })),
      apiClient.get('/v1/employees').catch(() => ({ data: [] })),
    ])
      .then(([assignRes, shiftsRes, swapsRes, empRes]) => {
        const shiftsList = Array.isArray(shiftsRes?.data) ? shiftsRes.data : [];
        const assigned = assignRes?.data?.[0]?.shift || shiftsList[0] || null;
        const swaps = Array.isArray(swapsRes?.data) ? swapsRes.data : [];
        const employees = Array.isArray(empRes?.data) ? empRes.data : [];

        if (shiftsList.length > 0) {
          const dynamicOpts = shiftsList.map((s) => `${formatShiftTitle(s.name)} (${s.startTime} – ${s.endTime})`);
          setShiftOptions(dynamicOpts);
          setSwapShift((prev) => (dynamicOpts.includes(prev) ? prev : dynamicOpts[0]));
        }

        const selfId = String(user?.employeeId || user?.employee_id || '').trim().toLowerCase();
        const colleagues = employees
          .filter((emp) => emp && emp.is_active !== 0 && String(emp.id || '').trim().toLowerCase() !== selfId)
          .map((emp) => ({
            id: emp.id,
            label: `${emp.name}${emp.designation ? ` (${emp.designation})` : ''}`,
          }));
        setColleagueOptions(colleagues);

        const { roster, weekLabel } = buildDynamicWeekRoster(assigned);

        setShiftsData({
          current: assigned
            ? {
                name: formatShiftTitle(assigned.name),
                code: assigned.code,
                timings: `${assigned.startTime} – ${assigned.endTime}`,
                breakWindow: '60 mins (Mandatory lunch)',
                gracePeriod: `${assigned.graceMinutes} mins`,
                workLocation: `${assigned.workMode} (Assigned)`,
                weeklyOff: 'Sat & Sun',
                nextShiftChange: 'No upcoming shift changes',
              }
            : {
                name: 'Not Assigned',
                code: '-',
                timings: '-',
                breakWindow: '60 mins (Mandatory lunch)',
                gracePeriod: '-',
                workLocation: '-',
                weeklyOff: 'Sat & Sun',
                nextShiftChange: 'Contact HR / Manager for shift assignment',
              },
          roster,
          weekLabel,
          swapRequests: swaps,
        });
      })
      .catch(() => {});
  }, [user?.employeeId, user?.employee_id]);

  useEffect(() => {
    syncShifts();
    const unsub = subscribeLiveSync(['shifts', 'employees', 'attendance', 'state'], syncShifts);
    return () => {
      unsub();
    };
  }, [syncShifts]);

  const openSwapDrawer = () => {
    setSwapError('');
    setSwapDrawerOpen(true);
  };

  const closeSwapDrawer = () => {
    if (isSubmitting) return;
    setSwapError('');
    setSwapDrawerOpen(false);
  };

  const handleWithdraw = async (id) => {
    const target = shiftsData.swapRequests.find((r) => r.id === id);
    if (!target) return;

    if (hasBackendSession() && String(id).startsWith('SHSW_')) {
      try {
        const res = await apiClient.post(`/v1/shifts/swaps/${encodeURIComponent(id)}/withdraw`, {});
        const updatedRow = res?.data;
        setShiftsData((prev) => ({
          ...prev,
          swapRequests: prev.swapRequests.map((r) =>
            r.id === id ? (updatedRow || { ...r, status: 'Withdrawn' }) : r
          ),
        }));
        showToast(`Shift change request ${id} withdrawn.`, {
          undoLabel: 'Undo',
          onUndo: async () => {
            try {
              const restoreRes = await apiClient.post(`/v1/shifts/swaps/${encodeURIComponent(id)}/restore`, {});
              const restored = restoreRes?.data;
              setShiftsData((prev) => ({
                ...prev,
                swapRequests: prev.swapRequests.map((r) =>
                  r.id === id ? (restored || { ...r, status: 'Pending' }) : r
                ),
              }));
              showToast(`Restored request ${id}.`);
            } catch (err) {
              showToast(err?.message || 'Unable to restore request.');
            }
          },
        });
      } catch (err) {
        showToast(err?.message || 'Unable to withdraw shift request.');
      }
      return;
    }

    setShiftsData((prev) => ({
      ...prev,
      swapRequests: prev.swapRequests.filter((r) => r.id !== id),
    }));
    showToast(`Shift change request ${id} withdrawn.`, {
      undoLabel: 'Undo',
      onUndo: () => {
        setShiftsData((prev) => ({
          ...prev,
          swapRequests: [target, ...prev.swapRequests.filter((r) => r.id !== target.id)],
        }));
      },
    });
  };

  const handleSwapSubmit = async (e) => {
    e?.preventDefault?.();
    if (isSubmitting) return;
    setSwapError('');

    if (!swapDate) {
      const msg = 'Please select a target date.';
      setSwapError(msg);
      showToast(msg);
      return;
    }
    if (!swapShift) {
      const msg = 'Please select a requested shift timing.';
      setSwapError(msg);
      showToast(msg);
      return;
    }
    if (swapReason.trim().length < 3) {
      const msg = 'Please provide a reason for the shift change (minimum 3 characters).';
      setSwapError(msg);
      showToast(msg);
      return;
    }

    const selectedColleague = colleagueOptions.find((c) => c.id === swapColleagueId) || null;

    if (hasBackendSession()) {
      setIsSubmitting(true);
      try {
        const res = await apiClient.post('/v1/shifts/swaps', {
          targetDate: swapDate,
          requestedShift: swapShift,
          currentShift: `${shiftsData.current.name} (${shiftsData.current.timings})`,
          swapWithId: selectedColleague ? selectedColleague.id : null,
          swapWithName: selectedColleague ? selectedColleague.label : null,
          reason: swapReason.trim(),
        });
        const created = res?.data;
        if (created) {
          setShiftsData((prev) => ({
            ...prev,
            swapRequests: [created, ...prev.swapRequests.filter((r) => r.id !== created.id)],
          }));
        }
        setSwapDrawerOpen(false);
        setSwapReason('');
        setSwapError('');
        showToast(`Shift swap request ${created?.id || ''} submitted for review.`.trim(), {
          undoLabel: 'Withdraw',
          onUndo: () => {
            if (created?.id) handleWithdraw(created.id);
          },
        });
      } catch (err) {
        const msg = err?.message || 'Unable to submit shift swap request.';
        setSwapError(msg);
        showToast(msg);
      } finally {
        setIsSubmitting(false);
      }
      return;
    }

    const newReq = {
      id: `SWP-2026-${String(shiftsData.swapRequests.length + 13).padStart(3, '0')}`,
      date: swapDate,
      requestedShift: swapShift,
      swapWith: selectedColleague?.label || 'None (Schedule change)',
      reason: swapReason.trim(),
      status: 'Pending',
      appliedOn: getTodayIsoDate(),
    };

    setShiftsData((prev) => ({
      ...prev,
      swapRequests: [newReq, ...prev.swapRequests],
    }));

    setSwapDrawerOpen(false);
    setSwapReason('');
    setSwapError('');

    showToast(`Shift swap request ${newReq.id} submitted for review.`, {
      undoLabel: 'Withdraw',
      onUndo: () => {
        setShiftsData((prev) => ({
          ...prev,
          swapRequests: prev.swapRequests.filter((r) => r.id !== newReq.id),
        }));
        showToast(`Withdrew request ${newReq.id}`);
      },
    });
  };

  const current = shiftsData.current;

  return (
    <div className="space-y-6">
      {/* 1. SHIFTNOW CARD (Section 18) */}
      <Card
        title="Current Shift Overview"
        subtext="Assigned recurring shift schedule"
        action={
          <PrimaryButton size="sm" onClick={openSwapDrawer}>
            <Repeat className="w-3.5 h-3.5" /> Request Swap / Change
          </PrimaryButton>
        }
      >
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="p-4 rounded-tpl bg-surface2/40 border border-line space-y-1.5">
            <span className="text-xs text-muted flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-accent" /> Assigned Timing
            </span>
            <div className="font-display font-bold text-lg text-ink">
              {current.timings}
            </div>
            <Tag color="accent">{current.name} ({current.code})</Tag>
          </div>

          <div className="p-4 rounded-tpl bg-surface2/40 border border-line space-y-1.5">
            <span className="text-xs text-muted flex items-center gap-1.5">
              <Coffee className="w-3.5 h-3.5 text-warn" /> Break Window
            </span>
            <div className="font-display font-bold text-lg text-ink">
              {current.breakWindow}
            </div>
            <span className="text-[11px] text-muted block">Mandatory 60 min lunch</span>
          </div>

          <div className="p-4 rounded-tpl bg-surface2/40 border border-line space-y-1.5">
            <span className="text-xs text-muted flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-good" /> Grace Period
            </span>
            <div className="font-display font-bold text-lg text-ink">
              {current.gracePeriod}
            </div>
            <span className="text-[11px] text-muted block">3 free late marks/month</span>
          </div>

          <div className="p-4 rounded-tpl bg-surface2/40 border border-line space-y-1.5">
            <span className="text-xs text-muted flex items-center gap-1.5">
              <MapPin className="w-3.5 h-3.5 text-info" /> Base Location
            </span>
            <div className="font-semibold text-sm text-ink truncate">
              {current.workLocation}
            </div>
            <span className="text-[11px] text-muted block">Weekly Off: {current.weeklyOff}</span>
          </div>
        </div>

        <div className="p-3.5 rounded-tpl bg-surface2/25 border border-line/60 flex items-center justify-between gap-3 flex-wrap text-xs text-muted">
          <div className="flex items-center gap-3 flex-wrap font-mono tabular-nums">
            <span className="flex items-center gap-1.5 text-ink font-semibold">
              <span className="w-2 h-2 rounded-full bg-accent animate-pulse" />
              Live IST: {formatTime12(nowDate)}
            </span>
            <span>·</span>
            <span>
              In: <strong className="text-ink">{todayData?.checkIn ? formatTime12(todayData.checkIn) : '--:--:--'}</strong>
            </span>
            <span>·</span>
            <span>
              Net: <strong className="text-accent">{formatDurationWithSeconds(evaluation.netSeconds)}</strong>
            </span>
            <span>·</span>
            <span>
              Break: <strong className="text-ink">{formatDurationWithSeconds(evaluation.recordedBreakSeconds ?? evaluation.breakSeconds)}</strong>
            </span>
          </div>
          <span className="text-ink font-medium">{current.nextShiftChange}</span>
        </div>
      </Card>

      {/* 2. WEEKLY ROSTER (Section 18) */}
      <Card
        title="Weekly Shift Roster"
        subtext={shiftsData.weekLabel || 'Current Weekly Shift Roster'}
      >
        <div className="grid grid-cols-1 min-[360px]:grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
          {shiftsData.roster.map((r, idx) => {
            const isToday = r.isToday ?? r.date === '06 Nov';
            const isWeekend = r.shift === 'Weekly Off';

            return (
              <div
                key={idx}
                className={`p-3.5 rounded-tpl border text-center space-y-2 transition-all ${
                  isToday
                    ? 'border-accent bg-accent/10 shadow-md ring-1 ring-accent'
                    : isWeekend
                    ? 'border-line/40 bg-surface2/20 opacity-60'
                    : 'border-line bg-surface2/40'
                }`}
              >
                <div className="text-[11px] uppercase font-bold text-muted font-mono">
                  {r.day} · {r.date}
                </div>
                <div className="font-display font-bold text-sm text-ink">
                  {r.shift}
                </div>
                <div className="text-[11px] font-mono text-muted">
                  {r.hours}
                </div>
                <div className="pt-1">
                  <Tag color={isToday ? 'accent' : isWeekend ? 'default' : 'good'}>
                    {r.status}
                  </Tag>
                </div>
              </div>
            );
          })}
        </div>
      </Card>

      {/* 3. SWAP REQUESTS LIST */}
      <Card
        title="My Shift Change & Swap Requests"
        subtext="Tracking history of requested schedule swaps"
      >
        <Table
          keyField="id"
          columns={[
            {
              header: 'Request ID',
              key: 'id',
              render: (id) => <span className="font-mono font-semibold text-accent">{id}</span>
            },
            {
              header: 'Target Date',
              key: 'date',
              render: (d) => <span className="font-mono text-ink">{formatDate(d)}</span>
            },
            {
              header: 'Requested Shift',
              key: 'requestedShift',
              render: (shift) => <span className="text-ink font-medium">{shift}</span>
            },
            {
              header: 'Swap Colleague',
              key: 'swapWith',
              render: (name) => <span className="text-muted">{name}</span>
            },
            {
              header: 'Reason',
              key: 'reason',
              render: (r) => <span className="text-muted text-xs line-clamp-1">{r}</span>
            },
            {
              header: 'Status',
              key: 'status',
              render: (status) => <StatusPill status={status} label={status} />
            },
            {
              header: 'Actions',
              key: 'actions',
              render: (_, row) => (
                row.status === 'Pending' ? (
                  <button
                    type="button"
                    onClick={() => handleWithdraw(row.id)}
                    className="text-bad hover:underline text-xs font-medium cursor-pointer"
                  >
                    Withdraw
                  </button>
                ) : (
                  <span className="text-muted text-xs">--</span>
                )
              )
            }
          ]}
          data={shiftsData.swapRequests}
        />
      </Card>

      {/* Request Shift Swap Drawer */}
      <Drawer
        isOpen={swapDrawerOpen}
        onClose={closeSwapDrawer}
        title="Request Shift Swap or Change"
        footer={
          <div className="flex gap-2">
            <SecondaryButton type="button" onClick={closeSwapDrawer} disabled={isSubmitting}>
              Cancel
            </SecondaryButton>
            <PrimaryButton type="submit" form="shift-swap-form" disabled={isSubmitting}>
              {isSubmitting ? 'Submitting...' : 'Submit Request'}
            </PrimaryButton>
          </div>
        }
      >
        <form id="shift-swap-form" noValidate onSubmit={handleSwapSubmit} className="space-y-4 text-[13px]">
          <p className="text-muted leading-relaxed">
            Request an alternate shift timing or propose a mutual swap with a team colleague.
          </p>

          {swapError && (
            <div
              role="alert"
              className="p-3 rounded-tpl bg-bad/10 border border-bad/40 text-bad text-xs flex items-center gap-2"
            >
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{swapError}</span>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-muted mb-1">Target Date *</label>
            <input
              type="date"
              required
              value={swapDate}
              onChange={(e) => {
                setSwapDate(e.target.value);
                if (swapError) setSwapError('');
              }}
              className="w-full bg-surface2 border border-line rounded-tpl px-3 py-2 text-ink text-sm focus:border-accent focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-muted mb-1">Requested Timing *</label>
            <select
              value={swapShift}
              onChange={(e) => {
                setSwapShift(e.target.value);
                if (swapError) setSwapError('');
              }}
              className="w-full bg-surface2 border border-line rounded-tpl px-3 py-2 text-ink text-sm focus:border-accent focus:outline-none"
            >
              {shiftOptions.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-muted mb-1">
              Swap With Colleague (Optional)
            </label>
            <select
              value={swapColleagueId}
              onChange={(e) => setSwapColleagueId(e.target.value)}
              className="w-full bg-surface2 border border-line rounded-tpl px-3 py-2 text-ink text-sm focus:border-accent focus:outline-none"
            >
              <option value="">None (Individual schedule change)</option>
              {colleagueOptions.map((col) => (
                <option key={col.id} value={col.id}>
                  {col.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-muted mb-1">
              Reason for Shift Change *
            </label>
            <textarea
              required
              rows={3}
              value={swapReason}
              onChange={(e) => {
                setSwapReason(e.target.value);
                if (swapError) setSwapError('');
              }}
              placeholder="State reason for shifting schedule..."
              className="w-full bg-surface2 border border-line rounded-tpl px-3 py-2 text-ink text-sm focus:border-accent focus:outline-none"
            />
          </div>

          <div className="p-3 rounded-tpl bg-surface2/40 border border-line text-xs text-muted">
            {hasBackendSession()
              ? 'ℹ️ Requires confirmation by colleague (if selected) and approval from your Reporting Manager / HR.'
              : 'ℹ️ Requires confirmation by colleague and final authorization from Priya Nair.'}
          </div>
        </form>
      </Drawer>
    </div>
  );
}

export default Shifts;

