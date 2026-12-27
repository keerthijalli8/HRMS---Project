import React, { useState } from 'react';
import Card from '../Card.jsx';
import { useAttendance } from '../../context/AttendanceContext';
import {
  formatMsToHoursMins,
  formatLiveTimer,
  minutesTo12Hour,
  timeStringToMinutes,
} from '../../utils/attendanceEngine.js';
import {
  Clock,
  LogIn,
  LogOut,
  Coffee,
  CheckCircle2,
} from 'lucide-react';

export default function TodayPanel({
  onTriggerCheckOut,
  onOpenRegularise,
}) {
  const {
    today,
    isCheckedIn,
    isCheckedOut,
    onBreak,
    liveNetMs,
    activeBreakDurationMs,
    evaluatedToday,
    currentTimestamp,
    checkIn,
    startBreak,
    endBreak,
    requestCheckOut,
    preferredWorkMode,
    setPreferredWorkMode,
    isLoading,
  } = useAttendance();

  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState('');

  const now = new Date(currentTimestamp || Date.now());

  const dateLabel = now.toLocaleDateString('en-IN', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'Asia/Kolkata',
  });

  const totalBreakMs = (today?.breaks || []).reduce(
    (sum, item) => sum + Number(item.durationMin || 0) * 60000,
    0
  ) + (activeBreakDurationMs || 0);

  const formatPunch = (value) =>
    value ? minutesTo12Hour(timeStringToMinutes(value)) : '\u2014';

  const status = isLoading
    ? 'Loading attendance'
    : isCheckedOut
    ? 'Checked out'
    : onBreak
    ? 'On break'
    : isCheckedIn
    ? 'Checked in'
    : 'Not checked in';

  const metrics = [
    {
      label: 'Check-in',
      value: formatPunch(today?.checkIn),
      icon: LogIn,
    },
    {
      label: 'Check-out',
      value: formatPunch(today?.checkOut),
      icon: LogOut,
    },
    {
      label: 'Working hours',
      value: formatLiveTimer(liveNetMs || 0, true),
      icon: Clock,
    },
    {
      label: 'Break duration',
      value: formatMsToHoursMins(totalBreakMs),
      icon: Coffee,
    },
  ];

  const runAction = async (action) => {
    if (busy) return;
    setBusy(true);
    setActionError('');

    try {
      await action();
    } catch (error) {
      setActionError(error?.message || 'Attendance action failed.');
    } finally {
      setBusy(false);
    }
  };

  const buttonClass =
    'inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-[13px] font-semibold transition-colors disabled:opacity-50 disabled:cursor-not-allowed';

  return (
    <Card
      id="mytoday"
      title="Today's Attendance"
      subtitle={dateLabel}
      className="col-span-full min-w-0"
      headerAction={
        <span className="inline-flex items-center gap-2 rounded-lg border border-line px-3 py-1.5 text-[12px] font-medium text-ink">
          <span className={`w-2 h-2 rounded-full ${
            isCheckedOut || isCheckedIn
              ? 'bg-accent'
              : 'bg-muted'
          }`} />
          {status}
        </span>
      }
    >
      <div className="flex flex-col gap-4 w-full">

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {metrics.map(({ label, value, icon: Icon }) => (
            <div
              key={label}
              className="min-w-0 rounded-xl border border-line bg-surface2/30 p-3.5"
            >
              <div className="flex items-center justify-between gap-2 mb-2">
                <span className="text-[12px] font-medium text-muted">
                  {label}
                </span>
                <Icon size={16} className="text-muted shrink-0" />
              </div>
              <div className="text-[18px] sm:text-[21px] font-semibold text-ink tabular-nums">
                {isLoading ? '\u2014' : value}
              </div>
            </div>
          ))}
        </div>

        {!isLoading && (
          <div className="flex flex-wrap items-end justify-between gap-3 pt-1">

            {!isCheckedIn ? (
              <div className="flex flex-col gap-1.5 w-full sm:w-56">
                <label
                  htmlFor="managerWorkMode"
                  className="text-[12px] font-medium text-muted"
                >
                  Work mode
                </label>

                <select
                  id="managerWorkMode"
                  value={preferredWorkMode}
                  onChange={(e) => setPreferredWorkMode(e.target.value)}
                  className="w-full bg-surface2 border border-line rounded-lg px-3 py-2.5 text-[13px] text-ink outline-none focus:border-accent"
                >
                  <option value="Office">Office</option>
                  <option value="Work from home">Work from home</option>
                  <option value="Remote/Travel">Remote / Travel</option>
                </select>
              </div>
            ) : (
              <div className="flex flex-col gap-1">
                <span className="text-[12px] text-muted">
                  Work mode
                </span>
                <span className="text-[13px] font-semibold text-ink">
                  {today?.workMode || '\u2014'}
                </span>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2">

              {!isCheckedIn ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => runAction(() => checkIn({}))}
                  className={buttonClass}
                  style={{
                    backgroundColor: 'var(--accent)',
                    color: 'var(--on-accent)',
                  }}
                >
                  <LogIn size={16} />
                  {busy ? 'Please wait...' : 'Check in'}
                </button>
              ) : isCheckedOut ? (
                <div className="flex items-center gap-2 text-[13px] font-medium text-ink">
                  <CheckCircle2 size={17} className="text-good" />
                  Attendance recorded
                </div>
              ) : (
                <>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => runAction(() =>
                      onBreak ? endBreak() : startBreak('Lunch')
                    )}
                    className={`${buttonClass} border border-line bg-surface2 text-ink`}
                  >
                    <Coffee size={15} />
                    {onBreak ? 'End break' : 'Start break'}
                  </button>

                  <button
                    type="button"
                    disabled={busy}
                    onClick={onTriggerCheckOut || requestCheckOut}
                    className={buttonClass}
                    style={{
                      backgroundColor: 'var(--accent)',
                      color: 'var(--on-accent)',
                    }}
                  >
                    <LogOut size={15} />
                    Check out
                  </button>
                </>
              )}

              {isCheckedOut && today?.dateKey && (
                <button
                  type="button"
                  onClick={() =>
                    onOpenRegularise?.(today.date || dateLabel, today.dateKey)
                  }
                  className={`${buttonClass} border border-line text-ink`}
                >
                  Regularise
                </button>
              )}
            </div>
          </div>
        )}

        {evaluatedToday?.lateMin > 0 && (
          <p className="text-[12px] text-muted">
            Late check-in: {evaluatedToday.lateMin} minutes
          </p>
        )}

        {actionError && (
          <p role="alert" className="text-[12px] text-bad">
            {actionError}
          </p>
        )}

      </div>
    </Card>
  );
}