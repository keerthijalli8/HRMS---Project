import React, { useMemo } from 'react';
import Card from '../Card.jsx';
import { useAttendance } from '../../context/AttendanceContext';
import {
  evaluateDay,
  formatMsToHoursMins,
} from '../../utils/attendanceEngine.js';
import {
  UserCheck,
  UserX,
  CalendarDays,
  Clock,
  Timer,
  History,
} from 'lucide-react';

export default function MonthSummary({
  records,
  monthLabel,
  loading = false,
  error = '',
}) {
  const { history, attendanceRules } = useAttendance();
  const source = records ?? history;

  const stats = useMemo(() => {
    let present = 0;
    let absent = 0;
    let leave = 0;
    let late = 0;
    let netMs = 0;
    let workedDays = 0;
    let overtimeMs = 0;

    const todayKey = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());

    source.forEach(day => {
      if (!day.dateKey || day.dateKey > todayKey) return;

      const result = evaluateDay(day, attendanceRules, {
        isPastDay: day.dateKey < todayKey,
      });

      if (['Present', 'Late', 'Work from home'].includes(result.status)) {
        present++;
      }

      if (result.status === 'Absent' && day.dateKey < todayKey) absent++;
      if (result.status === 'On leave' || day.leaveApplied) leave++;
      if (result.lateMin > 0) late++;

      if (result.netMs > 0) {
        netMs += result.netMs;
        workedDays++;
      }

      overtimeMs += Number(result.overtimeMin || 0) * 60000;
    });

    return [
      { label: 'Present days', value: present, icon: UserCheck },
      { label: 'Absent days', value: absent, icon: UserX },
      { label: 'Leave days', value: leave, icon: CalendarDays },
      { label: 'Late arrivals', value: late, icon: Clock },
      {
        label: 'Average working hours',
        value: formatMsToHoursMins(workedDays ? netMs / workedDays : 0),
        icon: Timer,
      },
      {
        label: 'Overtime hours',
        value: formatMsToHoursMins(overtimeMs),
        icon: History,
      },
    ];
  }, [source, attendanceRules]);

  return (
    <Card
      id="mysummary"
      title="Monthly Summary"
      subtitle={monthLabel || new Date().toLocaleDateString('en-IN', {
        month: 'long',
        year: 'numeric',
      })}
      className="w-full min-w-0"
    >
      {error ? (
        <p role="alert" className="text-[13px] text-bad">
          {error}
        </p>
      ) : (
        <div className="grid grid-cols-2 md:grid-cols-3 2xl:grid-cols-6 gap-3">
          {stats.map(({ label, value, icon: Icon }) => (
            <div
              key={label}
              className="rounded-xl border border-line bg-surface2/30 p-3.5 min-w-0"
            >
              <div className="flex items-center justify-between gap-2 mb-2">
                <span className="text-[12px] font-medium text-muted">
                  {label}
                </span>
                <Icon size={16} className="text-muted shrink-0" />
              </div>

              <div className="text-[21px] font-semibold text-ink tabular-nums">
                {loading || !source.length ? '\u2014' : value}
              </div>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}