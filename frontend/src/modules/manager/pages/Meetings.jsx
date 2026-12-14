import React, { useCallback, useEffect, useRef, useState } from 'react';
import { apiClient, hasBackendSession } from '../../../api/index.js';
import { subscribeLiveSync } from '../../../services/liveSync.js';
import Card from '../components/Card';
import Drawer from '../components/Drawer';
import FormField from '../components/FormField';
import Select from '../components/Select';
import Textarea from '../components/Textarea';
import Tag from '../components/Tag';
import Avatar from '../components/Avatar';
import AvatarStack from '../components/AvatarStack';
import { meetingTypes } from '../data/meetings';
import {
  Calendar as CalendarIcon,
  Clock,
  MapPin,
  Video,
  Plus,
  Check,
  X,
  AlertTriangle,
  ExternalLink,
  ListTodo,
} from 'lucide-react';

function formatMeetingDate(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value || ''));
  if (!match) return value || '';
  return new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'Asia/Kolkata',
  }).format(new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]))));
}

function getTodayInIst() {
  const dateParts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const parts = Object.fromEntries(dateParts.map(({ type, value }) => [type, value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}

function createScheduleForm() {
  return {
    title: '',
    type: 'Team sync',
    date: getTodayInIst(),
    startTime: '11:00',
    endTime: '12:00',
    attendeeIds: [],
    location: '',
    link: '',
    agenda: '',
    recurrence: 'None',
    reminder: '10 min before',
  };
}

function mapServerMeeting(meeting) {
  const meta = meeting.meta && typeof meeting.meta === 'object' ? meeting.meta : {};
  return {
    ...meta,
    id: meeting.id,
    title: meeting.title || '',
    type: meeting.type || 'Team sync',
    date: meeting.date || '',
    dateFormatted: formatMeetingDate(meeting.date),
    startTime: meeting.startTime || '',
    endTime: meeting.endTime || '',
    location: meeting.location || '',
    link: meeting.link || '',
    agenda: meeting.agenda || '',
    notes: meeting.notes || '',
    status: meeting.status || 'Upcoming',
    organizerId: meeting.organizerId || '',
    organizerName: meeting.organizerName || 'Manager',
    recurrence: meeting.recurrence || meta.recurrence || 'None',
    timeZone: meeting.timeZone || meta.timeZone || 'Asia/Kolkata',
    attendees: Array.isArray(meeting.attendees) ? meeting.attendees : [],
    actionItems: Array.isArray(meta.actionItems) ? meta.actionItems : [],
  };
}

function timeToMinutes(value) {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(String(value || ''));
  if (match) return Number(match[1]) * 60 + Number(match[2]);
  const twelveHourMatch = /^(0?[1-9]|1[0-2]):([0-5]\d)\s*(AM|PM)$/i.exec(String(value || '').trim());
  if (!twelveHourMatch) return null;
  const hour = Number(twelveHourMatch[1]) % 12 + (twelveHourMatch[3].toUpperCase() === 'PM' ? 12 : 0);
  return hour * 60 + Number(twelveHourMatch[2]);
}

export default function Meetings({ onTriggerToast, onNavigate }) {
  const [meetings, setMeetings] = useState([]);
  const [meetingLoadError, setMeetingLoadError] = useState('');
  const [calView, setCalView] = useState('month'); // 'month' | 'week'
  const [selectedDay, setSelectedDay] = useState(getTodayInIst);
  const [activeListTab, setActiveListTab] = useState('Upcoming'); // 'Upcoming' | 'Past' | 'Cancelled'

  // Schedule Meeting Drawer State
  const [isScheduleOpen, setIsScheduleOpen] = useState(false);
  const [scheduleForm, setScheduleForm] = useState(createScheduleForm);
  const [meetingEmployees, setMeetingEmployees] = useState([]);
  const [isLoadingEmployees, setIsLoadingEmployees] = useState(false);
  const [employeeLoadError, setEmployeeLoadError] = useState('');
  const [scheduleError, setScheduleError] = useState('');
  const [isScheduling, setIsScheduling] = useState(false);
  const schedulingRef = useRef(false);
  const [scheduleConflict, setScheduleConflict] = useState(null);

  // Meeting Detail Drawer State
  const [selectedMeeting, setSelectedMeeting] = useState(null);
  const [meetingNotes, setMeetingNotes] = useState('');

  // Reschedule Meeting Drawer State
  const [rescheduleTarget, setRescheduleTarget] = useState(null);
  const [rescheduleForm, setRescheduleForm] = useState({
    date: getTodayInIst(),
    startTime: '10:00',
    endTime: '11:00',
    reason: '',
  });
  const [rescheduleConflict, setRescheduleConflict] = useState(null);

  const refreshMeetings = useCallback(async () => {
    if (!hasBackendSession()) return [];
    const res = await apiClient.get('/v1/meetings');
    if (!Array.isArray(res?.data)) {
      throw new Error('The meetings API returned an invalid response.');
    }
    const rows = res.data.map(mapServerMeeting);
    setMeetings(rows);
    setMeetingLoadError('');
    return rows;
  }, []);

  useEffect(() => {
    let active = true;
    const syncMeetings = () => {
      refreshMeetings().catch((error) => {
        if (active) setMeetingLoadError(error?.message || 'Could not load scheduled meetings.');
      });
    };

    syncMeetings();
    const unsub = subscribeLiveSync(['meetings', 'all', 'state'], syncMeetings);
    return () => {
      active = false;
      unsub();
    };
  }, [refreshMeetings]);

  useEffect(() => {
    if (!isScheduleOpen) return undefined;
    let active = true;
    setMeetingEmployees([]);
    setEmployeeLoadError('');

    if (!hasBackendSession()) {
      setEmployeeLoadError('Sign in with your manager account to load eligible employees.');
      return () => {
        active = false;
      };
    }

    setIsLoadingEmployees(true);
    apiClient.get('/v1/employees?taskAssignees=true')
      .then((res) => {
        if (!active) return;
        if (!Array.isArray(res?.data)) {
          throw new Error('The employee directory returned an invalid response.');
        }
        const employeesById = new Map(res.data.map((employee) => [employee.id, employee]));
        setMeetingEmployees([...employeesById.values()]);
        if (!employeesById.size) {
          setEmployeeLoadError('No active employees are available in your authorized scope.');
        }
      })
      .catch((error) => {
        if (active) setEmployeeLoadError(error?.message || 'Could not load eligible employees.');
      })
      .finally(() => {
        if (active) setIsLoadingEmployees(false);
      });

    return () => {
      active = false;
    };
  }, [isScheduleOpen]);

  const notify = (msg, undoFn) => {
    if (onTriggerToast) onTriggerToast(msg, undoFn);
  };

  const handleOpenReschedule = (m) => {
    if (!m) return;
    setSelectedMeeting(null); // Close detail drawer if open so drawers don't overlap
    setRescheduleTarget(m);
    setRescheduleForm({
      date: m.date || getTodayInIst(),
      startTime: m.startTime || '10:00',
      endTime: m.endTime || '11:00',
      reason: m.rescheduleNote || '',
    });
    setRescheduleConflict(null);
  };

  const handleConfirmReschedule = async () => {
    if (!rescheduleTarget) return;

    if (!rescheduleForm.date || !rescheduleForm.startTime || !rescheduleForm.endTime) {
      notify('Please specify both date and time for rescheduling.');
      return;
    }
    if (rescheduleForm.date < getTodayInIst()) {
      notify('Meeting date cannot be in the past (IST).');
      return;
    }
    const startMinutes = timeToMinutes(rescheduleForm.startTime);
    const endMinutes = timeToMinutes(rescheduleForm.endTime);
    if (startMinutes === null || endMinutes === null || endMinutes <= startMinutes) {
      notify('End time must be later than start time (IST).');
      return;
    }

    // Convert the ISO date to a readable date for the confirmation message.
    const dateObj = new Date(rescheduleForm.date + 'T00:00:00');
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const formattedDate = !isNaN(dateObj.getTime())
      ? `${dateObj.getDate()} ${months[dateObj.getMonth()]} ${dateObj.getFullYear()}`
      : rescheduleForm.date;

    try {
      const response = await apiClient.patch(`/v1/meetings/${encodeURIComponent(rescheduleTarget.id)}`, {
        title: rescheduleTarget.title,
        type: rescheduleTarget.type,
        date: rescheduleForm.date,
        startTime: rescheduleForm.startTime,
        endTime: rescheduleForm.endTime,
        location: rescheduleTarget.location,
        link: rescheduleTarget.link,
        agenda: rescheduleTarget.agenda,
        notes: rescheduleForm.reason || rescheduleTarget.notes || '',
        status: rescheduleTarget.status,
        attendees: rescheduleTarget.attendees || [],
        recurrence: rescheduleTarget.recurrence || 'None',
      });
      if (!response?.data?.id) throw new Error('The rescheduled meeting was not confirmed by the server.');
      const updated = mapServerMeeting(response.data);
      setMeetings((current) => current.map((meeting) => meeting.id === updated.id ? updated : meeting));
      setSelectedDay(rescheduleForm.date);
      setRescheduleTarget(null);
      setRescheduleConflict(null);
      notify(`Rescheduled "${updated.title}" to ${formattedDate} (${updated.startTime} – ${updated.endTime})`);
    } catch (error) {
      notify(error?.message || 'Could not reschedule the meeting.');
    }
  };

  // Submit Schedule Meeting
  const handleScheduleSubmit = async () => {
    if (schedulingRef.current) return;
    setScheduleError('');
    if (!hasBackendSession()) {
      setScheduleError('Sign in with an authenticated manager account to schedule meetings.');
      return;
    }
    if (!scheduleForm.title.trim() || !scheduleForm.type.trim() || !scheduleForm.date) {
      setScheduleError('Meeting title, type, and date are required.');
      return;
    }
    if (scheduleForm.date < getTodayInIst()) {
      setScheduleError('Meeting date cannot be in the past (IST).');
      return;
    }
    const startMinutes = timeToMinutes(scheduleForm.startTime);
    const endMinutes = timeToMinutes(scheduleForm.endTime);
    if (startMinutes === null || endMinutes === null || endMinutes <= startMinutes) {
      setScheduleError('End time must be later than start time (IST).');
      return;
    }
    if (!scheduleForm.location.trim() && !scheduleForm.link.trim()) {
      setScheduleError('Enter a meeting location or video link.');
      return;
    }
    if (isLoadingEmployees || employeeLoadError || !meetingEmployees.length) {
      setScheduleError(employeeLoadError || 'Wait for eligible employees to load before scheduling.');
      return;
    }

    const fieldValue = scheduleForm.location.trim();
    const link = scheduleForm.link.trim() || (/^https?:\/\//i.test(fieldValue) ? fieldValue : '');
    const location = link === fieldValue ? '' : fieldValue;
    schedulingRef.current = true;
    setIsScheduling(true);
    try {
      const response = await apiClient.post('/v1/meetings', {
        title: scheduleForm.title.trim(),
        type: scheduleForm.type,
        date: scheduleForm.date,
        startTime: scheduleForm.startTime,
        endTime: scheduleForm.endTime,
        location,
        link,
        agenda: scheduleForm.agenda.trim(),
        status: 'Upcoming',
        recurrence: scheduleForm.recurrence,
        meta: { timeZone: 'Asia/Kolkata' },
      });
      const saved = response?.data;
      if (!response?.id || saved?.id !== response.id) {
        throw new Error('The meeting was not confirmed as saved by the server.');
      }

      const newMeeting = mapServerMeeting(saved);
      setMeetings((current) => [newMeeting, ...current.filter((meeting) => meeting.id !== newMeeting.id)]);
      setSelectedDay(newMeeting.date);
      setIsScheduleOpen(false);
      setScheduleConflict(null);
      setScheduleForm(createScheduleForm());
      notify('Meeting scheduled successfully');
      try {
        await refreshMeetings();
      } catch (error) {
        setMeetingLoadError(error?.message || 'Meeting was saved, but the meeting list could not be refreshed.');
      }
    } catch (error) {
      const message = error?.message || 'Could not schedule the meeting.';
      setScheduleError(message);
      notify(message);
    } finally {
      schedulingRef.current = false;
      setIsScheduling(false);
    }
  };

  // Cancel Meeting
  const handleCancelMeeting = async (meetId) => {
    const target = meetings.find((m) => m.id === meetId);
    if (!target) return;
    try {
      const response = await apiClient.patch(`/v1/meetings/${encodeURIComponent(meetId)}`, {
        title: target.title,
        type: target.type,
        date: target.date,
        startTime: target.startTime,
        endTime: target.endTime,
        location: target.location || '',
        link: target.link || '',
        agenda: target.agenda || '',
        notes: target.notes || '',
        status: 'Cancelled',
        attendees: target.attendees || [],
        recurrence: target.recurrence || 'None',
        meta: target.meta || {},
      });
      if (!response?.data?.id) throw new Error('The cancelled meeting was not confirmed by the server.');
      const updated = mapServerMeeting(response.data);
      setMeetings((current) => current.map((meeting) => meeting.id === updated.id ? updated : meeting));
      notify(`Cancelled meeting: ${target.title}`);
    } catch (error) {
      notify(error?.message || 'Could not cancel the meeting.');
    }
  };

  // Filter meetings for selected day
  const dayMeetings = meetings.filter((m) => m.date === selectedDay);

  // Filter list tab
  const listMeetings = meetings.filter((m) => m.status === activeListTab);

  const [calendarYear, calendarMonth] = selectedDay.split('-').map(Number);
  const monthDate = new Date(calendarYear, calendarMonth - 1, 1);
  const calendarDaysCount = new Date(calendarYear, calendarMonth, 0).getDate();
  const calendarOffset = monthDate.getDay();
  const monthLabel = monthDate.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
  const calendarDays = Array.from({ length: calendarOffset + calendarDaysCount }, (_, index) => {
    if (index < calendarOffset) return null;
    const dayNum = index - calendarOffset + 1;
    const dateStr = `${calendarYear}-${String(calendarMonth).padStart(2, '0')}-${String(dayNum).padStart(2, '0')}`;
    const dayMeetingsCount = meetings.filter((m) => m.date === dateStr).length;
    return {
      dayNum,
      dateStr,
      isToday: dateStr === getTodayInIst(),
      meetingsCount: dayMeetingsCount,
    };
  });

  return (
    <div className="flex flex-col gap-3 w-full">
      <div className="flex items-center justify-end flex-wrap gap-3">
        <button
          type="button"
          onClick={() => {
            setScheduleConflict(null);
            setIsScheduleOpen(true);
          }}
          className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-accent text-on-accent text-[12.5px] font-bold shadow-sm hover:opacity-90 ml-auto"
        >
          <Plus size={14} strokeWidth={2.4} />
          <span>Schedule meeting</span>
        </button>
      </div>
      {meetingLoadError && (
        <div className="p-3 rounded-xl bg-bad/10 border border-bad/30 text-bad text-[12px] flex items-center justify-between gap-3">
          <span>{meetingLoadError}</span>
          <button
            type="button"
            onClick={() => refreshMeetings().catch((error) => setMeetingLoadError(error?.message || 'Could not load scheduled meetings.'))}
            className="font-bold underline"
          >
            Retry
          </button>
        </div>
      )}

      {/* Grid: 2 equal columns, widgets meetcal and meetlist */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Widget: meetcal (spans 2) */}
        <Card
          id="meetcal"
          title={`Team Calendar (${monthLabel})`}
          className="col-span-1 md:col-span-2"
          action={
            <div className="flex items-center gap-2">
              <div className="flex items-center bg-surface2 rounded-xl border border-line p-0.5 text-[11.5px] font-semibold">
                <button
                  type="button"
                  onClick={() => setCalView('month')}
                  className={`px-3 py-1 rounded-lg transition-colors ${
                    calView === 'month' ? 'bg-accent text-on-accent' : 'text-muted'
                  }`}
                >
                  Month
                </button>
                <button
                  type="button"
                  onClick={() => setCalView('week')}
                  className={`px-3 py-1 rounded-lg transition-colors ${
                    calView === 'week' ? 'bg-accent text-on-accent' : 'text-muted'
                  }`}
                >
                  Week
                </button>
              </div>
            </div>
          }
        >
          <div className="flex flex-col gap-4">
            {/* 7-column calendar grid */}
            <div className="grid grid-cols-7 gap-1 text-center">
              {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
                <div
                  key={d}
                  className="py-1 text-[11px] font-bold uppercase tracking-wider text-muted font-mono"
                >
                  {d}
                </div>
              ))}

              {calendarDays.map((d, index) => {
                if (!d) return <div key={`calendar-spacer-${index}`} aria-hidden="true" />;
                const isSelected = selectedDay === d.dateStr;

                return (
                  <button
                    key={d.dateStr}
                    type="button"
                    onClick={() => setSelectedDay(d.dateStr)}
                    className={`h-14 p-1 rounded-xl flex flex-col items-center justify-between transition-all select-none border ${
                      isSelected
                        ? 'border-accent ring-2 ring-accent/30 bg-surface2'
                        : d.isToday
                        ? 'border-accent bg-accent/10'
                        : 'border-line/40 bg-surface2/30 hover:border-line hover:bg-surface2/60'
                    }`}
                  >
                    <span
                      className={`text-[11.5px] font-mono leading-none ${
                        d.isToday ? 'text-accent font-bold' : 'text-ink'
                      }`}
                    >
                      {d.dayNum}
                    </span>

                    {/* Meeting dots */}
                    {d.meetingsCount > 0 && (
                      <div className="flex items-center gap-1">
                        <span className="w-1.5 h-1.5 rounded-full bg-accent" />
                        {d.meetingsCount > 1 && (
                          <span className="w-1.5 h-1.5 rounded-full bg-accent2" />
                        )}
                      </div>
                    )}
                  </button>
                );
              })}
            </div>

            <div className="p-3.5 rounded-xl border border-dashed border-line bg-surface/50 flex flex-col gap-3">
              <div className="flex items-center justify-between text-[12px] pb-2 border-b border-line/40">
                <span className="font-bold text-ink">
                  Schedule for: <span className="text-accent font-mono">{selectedDay}</span>
                </span>
                <span className="text-muted font-mono">
                  {dayMeetings.length} meeting{dayMeetings.length !== 1 ? 's' : ''}
                </span>
              </div>
              {dayMeetings.length === 0 ? (
                <p className="text-[12px] text-muted italic">No team meetings scheduled on this day.</p>
              ) : (
                <div className="flex flex-col gap-2">
                  {dayMeetings.map((meeting) => (
                    <div
                      key={meeting.id}
                      onClick={() => setSelectedMeeting(meeting)}
                      className="p-2.5 rounded-lg bg-surface2/60 border border-line hover:border-accent cursor-pointer transition-all flex items-center justify-between gap-3 text-[12px]"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-2 h-2 rounded-full bg-accent shrink-0" />
                        <span className="font-semibold text-ink truncate">{meeting.title}</span>
                        <Tag>{meeting.type}</Tag>
                      </div>
                      <span className="font-mono text-muted shrink-0">
                        {meeting.startTime} – {meeting.endTime} IST
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </Card>

        {/* Widget: meetlist (spans 2) */}
        <Card
          id="meetlist"
          title="Meeting Directory"
          className="col-span-1 md:col-span-2"
          action={
            <div className="flex items-center gap-1 bg-surface2 rounded-lg p-0.5 border border-line text-[11px] font-semibold">
              {['Upcoming', 'Past', 'Cancelled'].map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setActiveListTab(t)}
                  className={`px-3 py-1 rounded-md transition-colors ${
                    activeListTab === t ? 'bg-accent text-on-accent' : 'text-muted'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
          }
        >
          <div className="flex flex-col gap-3">
            {listMeetings.length === 0 ? (
              <div className="py-8 text-center text-muted text-[13px]">
                No {activeListTab.toLowerCase()} meetings found.
              </div>
            ) : (
              listMeetings.map((m) => (
                <div
                  key={m.id}
                  onClick={() => setSelectedMeeting(m)}
                  className="p-4 rounded-xl bg-surface2/40 border border-line hover:border-line/80 transition-all flex flex-col md:flex-row md:items-center justify-between gap-4 cursor-pointer"
                >
                  <div className="flex items-start gap-3 flex-1 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-surface2 border border-line flex items-center justify-center text-accent shrink-0">
                      <CalendarIcon size={16} />
                    </div>

                    <div className="flex flex-col min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h4 className="font-bold text-[13.5px] text-ink truncate">
                          {m.title}
                        </h4>
                        <Tag>{m.type}</Tag>
                      </div>

                      <div className="flex items-center gap-3 mt-1 text-[11.5px] text-muted">
                        <span className="flex items-center gap-1 font-mono">
                          <Clock size={12} />
                          {m.dateFormatted} · {m.startTime} – {m.endTime} IST
                        </span>
                        <span className="flex items-center gap-1 truncate">
                          <MapPin size={12} />
                          {m.location}
                        </span>
                      </div>

                      <div className="flex items-center gap-3 mt-2">
                        <AvatarStack attendees={m.attendees} max={4} size={24} />
                        <span className="text-[11px] text-muted">
                          {m.attendees.filter((a) => a.rsvp === 'Accepted').length} Accepted ·{' '}
                          {m.attendees.filter((a) => a.rsvp === 'Pending').length} Pending
                        </span>
                      </div>
                      <div className="mt-2 text-[11px] text-muted truncate">
                        Scheduled by {m.organizerName} · Recurrence: {m.recurrence} · Status: {m.status}
                      </div>
                      {m.agenda && (
                        <p className="mt-1 text-[11.5px] text-ink/80 line-clamp-2">{m.agenda}</p>
                      )}
                    </div>
                  </div>

                  {/* Actions */}
                  <div
                    className="flex items-center gap-2 shrink-0 self-end md:self-center"
                    onClick={(e) => e.stopPropagation()}
                  >
                    {m.link && (
                      <a
                        href={m.link}
                        target="_blank"
                        rel="noreferrer"
                        className="px-3 py-1.5 rounded-xl bg-accent text-on-accent text-[12px] font-bold flex items-center gap-1 shadow-sm hover:opacity-90"
                      >
                        <Video size={13} />
                        <span>Join</span>
                      </a>
                    )}

                    {m.status === 'Upcoming' && (
                      <>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleOpenReschedule(m);
                          }}
                          className="px-2.5 py-1.5 rounded-xl bg-surface2 text-muted hover:text-ink hover:border-accent border border-line text-[11.5px] font-semibold transition-colors cursor-pointer"
                        >
                          Reschedule
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleCancelMeeting(m.id);
                          }}
                          className="px-2.5 py-1.5 rounded-xl bg-surface2 text-muted hover:text-bad border border-line text-[11.5px] font-semibold"
                        >
                          Cancel
                        </button>
                      </>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </Card>
      </div>

      {/* Schedule Meeting Drawer */}
      <Drawer
        isOpen={isScheduleOpen}
        onClose={() => setIsScheduleOpen(false)}
        title="Schedule Engineering Meeting"
        width="520px"
      >
        <div className="flex flex-col gap-4">
          {scheduleConflict && (
            <div className="p-3 rounded-xl bg-warn/15 border border-warn/50 flex items-start gap-2 text-warn text-[12px]">
              <AlertTriangle size={16} className="shrink-0 mt-0.5" />
              <div>
                <strong className="font-bold">Schedule Conflict Warning:</strong>
                <p className="mt-0.5">{scheduleConflict}</p>
              </div>
            </div>
          )}

          <FormField label="Meeting Title" id="meet-title" required>
            <input
              id="meet-title"
              type="text"
              value={scheduleForm.title}
              onChange={(e) => {
                setScheduleForm({ ...scheduleForm, title: e.target.value });
                setScheduleError('');
              }}
              placeholder="e.g. Sprint 44 Architecture Sync"
              className="w-full bg-surface2 text-ink text-[13px] px-3.5 py-2 rounded-xl border border-line focus:border-accent outline-none"
            />
          </FormField>

          <div className="grid grid-cols-2 gap-3">
            <FormField label="Meeting Type" id="meet-type">
              <Select
                id="meet-type"
                value={scheduleForm.type}
                onChange={(e) => {
                  setScheduleForm({ ...scheduleForm, type: e.target.value });
                  setScheduleError('');
                }}
                options={meetingTypes}
              />
            </FormField>
            <FormField label="Recurrence" id="meet-rec">
              <Select
                id="meet-rec"
                value={scheduleForm.recurrence}
                onChange={(e) => {
                  setScheduleForm({ ...scheduleForm, recurrence: e.target.value });
                  setScheduleError('');
                }}
                options={['None', 'Weekly', 'Fortnightly', 'Monthly']}
              />
            </FormField>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <FormField label="Date (IST)" id="meet-date" required>
              <input
                id="meet-date"
                type="date"
                value={scheduleForm.date}
                onChange={(e) => {
                  setScheduleForm({ ...scheduleForm, date: e.target.value });
                  setScheduleConflict(null);
                  setScheduleError('');
                }}
                min={getTodayInIst()}
                required
                style={{ colorScheme: 'dark' }}
                className="w-full bg-surface2 text-ink text-[12.5px] px-3 py-2 rounded-xl border border-line font-mono"
              />
            </FormField>
            <FormField label="Start Time (IST)" id="meet-start" required>
              <input
                id="meet-start"
                type="time"
                value={scheduleForm.startTime}
                onChange={(e) => {
                  setScheduleForm({ ...scheduleForm, startTime: e.target.value });
                  setScheduleError('');
                }}
                required
                style={{ colorScheme: 'dark' }}
                className="w-full bg-surface2 text-ink text-[12.5px] px-3 py-2 rounded-xl border border-line font-mono"
              />
            </FormField>
            <FormField label="End Time (IST)" id="meet-end" required>
              <input
                id="meet-end"
                type="time"
                value={scheduleForm.endTime}
                onChange={(e) => {
                  setScheduleForm({ ...scheduleForm, endTime: e.target.value });
                  setScheduleError('');
                }}
                required
                style={{ colorScheme: 'dark' }}
                className="w-full bg-surface2 text-ink text-[12.5px] px-3 py-2 rounded-xl border border-line font-mono"
              />
            </FormField>
          </div>

          <div className="p-3 rounded-xl bg-surface2/50 border border-line text-[12px] text-muted">
            {isLoadingEmployees
              ? 'Loading active employees in your authorized scope...'
              : employeeLoadError || `${meetingEmployees.length} active employees in your authorized scope will be invited.`}
          </div>
          {scheduleError && (
            <div role="alert" className="p-3 rounded-xl bg-bad/10 border border-bad/30 text-bad text-[12px]">
              {scheduleError}
            </div>
          )}

          <FormField label="Location or Video Link" id="meet-loc" required>
            <input
              id="meet-loc"
              type="text"
              value={scheduleForm.location}
              onChange={(e) => {
                setScheduleForm({ ...scheduleForm, location: e.target.value });
                setScheduleError('');
              }}
              className="w-full bg-surface2 text-ink text-[13px] px-3.5 py-2 rounded-xl border border-line"
            />
          </FormField>

          <FormField label="Agenda & Goals" id="meet-agenda">
            <Textarea
              id="meet-agenda"
              value={scheduleForm.agenda}
              onChange={(e) => setScheduleForm({ ...scheduleForm, agenda: e.target.value })}
              placeholder="Outline objectives, review topics, and expected decisions..."
              rows={2}
            />
          </FormField>

          <div className="flex items-center justify-end gap-3 pt-3 border-t border-line mt-2">
            <button
              type="button"
              onClick={() => setIsScheduleOpen(false)}
              disabled={isScheduling}
              className="px-3.5 py-2 rounded-xl bg-surface2 text-muted border border-line text-[12.5px] font-semibold"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleScheduleSubmit}
              disabled={isScheduling || isLoadingEmployees || Boolean(employeeLoadError) || !meetingEmployees.length}
              className="px-4 py-2 rounded-xl bg-accent text-on-accent text-[12.5px] font-bold shadow-sm hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isScheduling ? 'Scheduling...' : 'Confirm Schedule'}
            </button>
          </div>
        </div>
      </Drawer>

      {/* Meeting Detail Drawer */}
      <Drawer
        isOpen={Boolean(selectedMeeting)}
        onClose={() => setSelectedMeeting(null)}
        title={selectedMeeting?.title || 'Meeting Details'}
        width="520px"
      >
        {selectedMeeting && (
          <div className="flex flex-col gap-4 text-[13px]">
            <div className="p-3.5 rounded-xl bg-surface2/60 border border-line flex flex-col gap-2">
              <div className="flex items-center gap-2 flex-wrap">
                <Tag>{selectedMeeting.type}</Tag>
                <Tag color={selectedMeeting.status === 'Cancelled' ? 'bad' : 'default'}>
                  {selectedMeeting.status}
                </Tag>
                <span className="font-mono text-accent font-bold">
                  {selectedMeeting.dateFormatted} · {selectedMeeting.startTime} – {selectedMeeting.endTime} IST
                </span>
              </div>
              <p className="text-[12px] text-muted">
                Scheduled by {selectedMeeting.organizerName} · Recurrence: {selectedMeeting.recurrence}
              </p>
              {(selectedMeeting.location || selectedMeeting.link) && (
                <p className="text-[12px] text-muted break-all">
                  {selectedMeeting.location || selectedMeeting.link}
                </p>
              )}
              <p className="text-ink/90 leading-relaxed mt-1">
                {selectedMeeting.agenda || 'Regular team engineering sync.'}
              </p>
            </div>

            {/* Attendees with RSVP status */}
            <div className="flex flex-col gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-muted font-mono">
                Attendees & Responses ({selectedMeeting.attendees.length})
              </span>
              <div className="divide-y divide-line/30 rounded-xl border border-line bg-surface/30">
                {selectedMeeting.attendees.map((att) => (
                  <div key={att.id} className="p-2.5 flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Avatar name={att.name} size={24} />
                      <span className="font-semibold text-ink">{att.name}</span>
                    </div>
                    <span
                      className={`text-[11px] font-bold px-2 py-0.5 rounded-md ${
                        att.rsvp === 'Accepted'
                          ? 'bg-good/20 text-good'
                          : att.rsvp === 'Declined'
                          ? 'bg-bad/20 text-bad'
                          : 'bg-warn/20 text-warn'
                      }`}
                    >
                      {att.rsvp}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* Action items checklist */}
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-muted font-mono">
                  Action Items Checklist
                </span>
                <button
                  type="button"
                  onClick={() => {
                    notify('Redirecting action item to Tasks board');
                    if (onNavigate) onNavigate('/manager/tasks');
                  }}
                  className="text-[11.5px] text-accent font-bold hover:underline flex items-center gap-1"
                >
                  <ListTodo size={13} />
                  <span>Create task</span>
                </button>
              </div>

              {selectedMeeting.actionItems?.length === 0 ? (
                <p className="text-[12px] text-muted italic">No action items recorded yet.</p>
              ) : (
                <div className="flex flex-col gap-1.5">
                  {selectedMeeting.actionItems.map((ai) => (
                    <label key={ai.id} className="flex items-center gap-2 cursor-pointer text-[12px]">
                      <input
                        type="checkbox"
                        checked={ai.done}
                        onChange={() => {
                          const updated = {
                            ...selectedMeeting,
                            actionItems: selectedMeeting.actionItems.map((x) =>
                              x.id === ai.id ? { ...x, done: !x.done } : x
                            ),
                          };
                          setSelectedMeeting(updated);
                          setMeetings(meetings.map((m) => (m.id === updated.id ? updated : m)));
                        }}
                        className="rounded bg-surface2 border-line text-accent w-3.5 h-3.5"
                      />
                      <span className={ai.done ? 'line-through text-muted' : 'text-ink'}>
                        {ai.text}
                      </span>
                    </label>
                  ))}
                </div>
              )}
            </div>

            {/* Notes textarea */}
            <FormField label="Meeting Notes" id="meet-notes">
              <Textarea
                id="meet-notes"
                value={meetingNotes || selectedMeeting.notes}
                onChange={(e) => setMeetingNotes(e.target.value)}
                placeholder="Key meeting takeaways, technical decisions..."
                rows={3}
              />
            </FormField>

            <div className="flex items-center justify-between pt-2 border-t border-line">
              <button
                type="button"
                onClick={() => handleOpenReschedule(selectedMeeting)}
                className="px-3 py-2 rounded-xl bg-surface2 text-muted hover:text-ink border border-line text-[12px] font-semibold hover:border-accent transition-colors cursor-pointer"
              >
                Reschedule meeting
              </button>
              <button
                type="button"
                onClick={() => {
                  notify('Meeting notes saved');
                  setSelectedMeeting(null);
                }}
                className="px-4 py-2 bg-accent text-on-accent text-[12.5px] font-bold rounded-xl"
              >
                Save Notes
              </button>
            </div>
          </div>
        )}
      </Drawer>

      {/* Reschedule Meeting Drawer */}
      <Drawer
        isOpen={Boolean(rescheduleTarget)}
        onClose={() => setRescheduleTarget(null)}
        title="Reschedule Meeting"
        width="480px"
      >
        {rescheduleTarget && (
          <div className="flex flex-col gap-4 text-[13px]">
            {/* Current Meeting Overview Card */}
            <div className="p-3.5 rounded-xl bg-surface2/60 border border-line flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <span className="font-bold text-ink text-[13px]">{rescheduleTarget.title}</span>
                <Tag>{rescheduleTarget.type}</Tag>
              </div>
              <div className="flex items-center gap-2 text-[11.5px] text-muted font-mono">
                <CalendarIcon size={12} className="text-accent" />
                <span>
                  Current: {rescheduleTarget.dateFormatted || rescheduleTarget.date} · {rescheduleTarget.startTime} – {rescheduleTarget.endTime}
                </span>
              </div>
            </div>

            {/* Conflict Alert if any */}
            {rescheduleConflict && (
              <div className="p-3 rounded-xl bg-warn/15 border border-warn/50 flex items-start gap-2 text-warn text-[12px]">
                <AlertTriangle size={16} className="shrink-0 mt-0.5" />
                <div>
                  <strong className="font-bold">Schedule Conflict Detected:</strong>
                  <p className="mt-0.5">{rescheduleConflict}</p>
                </div>
              </div>
            )}

            {/* New Date & Time Form */}
            <div className="flex flex-col gap-3">
              <FormField label="New Date" id="resched-date" required>
                <input
                  id="resched-date"
                  type="date"
                  value={rescheduleForm.date}
                  onChange={(e) => {
                    setRescheduleForm({ ...rescheduleForm, date: e.target.value });
                    setRescheduleConflict(null);
                  }}
                  min={getTodayInIst()}
                  className="w-full bg-surface2 text-ink text-[13px] px-3.5 py-2 rounded-xl border border-line focus:border-accent outline-none font-mono"
                />
              </FormField>

              <div className="grid grid-cols-2 gap-3">
                <FormField label="New Start Time (IST)" id="resched-start" required>
                  <input
                    id="resched-start"
                    type="text"
                    value={rescheduleForm.startTime}
                    onChange={(e) => setRescheduleForm({ ...rescheduleForm, startTime: e.target.value })}
                    placeholder="e.g. 02:30 PM"
                    className="w-full bg-surface2 text-ink text-[12.5px] px-3 py-2 rounded-xl border border-line font-mono focus:border-accent outline-none"
                  />
                </FormField>

                <FormField label="New End Time (IST)" id="resched-end" required>
                  <input
                    id="resched-end"
                    type="text"
                    value={rescheduleForm.endTime}
                    onChange={(e) => setRescheduleForm({ ...rescheduleForm, endTime: e.target.value })}
                    placeholder="e.g. 03:30 PM"
                    className="w-full bg-surface2 text-ink text-[12.5px] px-3 py-2 rounded-xl border border-line font-mono focus:border-accent outline-none"
                  />
                </FormField>
              </div>

              {/* Quick Time Slots suggestions */}
              <div className="flex flex-col gap-1.5">
                <span className="text-[11px] font-mono uppercase text-muted tracking-wider font-semibold">
                  Quick Time Presets:
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    { label: 'Morning (10:00 – 10:30 AM)', start: '10:00 AM', end: '10:30 AM' },
                    { label: 'Midday (11:30 AM – 12:30 PM)', start: '11:30 AM', end: '12:30 PM' },
                    { label: 'Afternoon (02:30 – 03:30 PM)', start: '02:30 PM', end: '03:30 PM' },
                    { label: 'Late (04:30 – 05:00 PM)', start: '04:30 PM', end: '05:00 PM' },
                  ].map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() =>
                        setRescheduleForm((prev) => ({
                          ...prev,
                          startTime: preset.start,
                          endTime: preset.end,
                        }))
                      }
                      className="px-2.5 py-1 rounded-full text-[11px] bg-surface2 hover:bg-surface border border-line text-muted hover:text-ink transition-colors cursor-pointer"
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>

              <FormField label="Reason for Rescheduling (Sent to attendees)" id="resched-reason">
                <Textarea
                  id="resched-reason"
                  rows={2}
                  value={rescheduleForm.reason}
                  onChange={(e) => setRescheduleForm({ ...rescheduleForm, reason: e.target.value })}
                  placeholder="e.g. Conflict with sprint demo / Client architecture sync..."
                />
              </FormField>
            </div>

            {/* Attendee Notification notice */}
            <div className="p-3 rounded-xl bg-surface2/40 border border-line/60 flex items-center justify-between text-[11px] text-muted">
              <span>{rescheduleTarget.attendees?.length || 0} participants will be emailed new calendar invites.</span>
              <span className="text-good font-mono font-semibold">Auto-Sync</span>
            </div>

            {/* Buttons */}
            <div className="flex items-center justify-between gap-2.5 pt-3 border-t border-line mt-1">
              <button
                type="button"
                onClick={() => setRescheduleTarget(null)}
                className="px-4 py-2 rounded-xl bg-surface2 text-muted hover:text-ink text-[12.5px] font-semibold transition-colors cursor-pointer"
              >
                Cancel
              </button>

              <div className="flex items-center gap-2">
                {rescheduleConflict ? (
                  <>
                    <button
                      type="button"
                      onClick={() => setRescheduleConflict(null)}
                      className="px-3 py-2 rounded-xl bg-surface2 text-muted hover:text-ink text-[12px] font-semibold transition-all cursor-pointer"
                    >
                      Change Date
                    </button>
                    <button
                      type="button"
                      onClick={() => handleConfirmReschedule(true)}
                      className="px-3.5 py-2 rounded-xl bg-warn/25 border border-warn text-warn hover:bg-warn/35 text-[12px] font-bold transition-all cursor-pointer"
                    >
                      Proceed Anyway
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => handleConfirmReschedule(false)}
                    className="px-4 py-2 rounded-xl font-bold text-[12.5px] shadow-sm hover:brightness-110 active:scale-95 transition-all cursor-pointer"
                    style={{
                      backgroundColor: 'var(--accent)',
                      color: 'var(--on-accent)',
                    }}
                  >
                    Confirm Reschedule
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </Drawer>
    </div>
  );
}

