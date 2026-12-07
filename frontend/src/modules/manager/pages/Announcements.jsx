import React, { useState, useEffect, useRef, useCallback } from 'react';
import { apiClient, getStoredToken } from '../../../api/index.js';
import { subscribeLiveSync, publishLiveSync } from '../../../services/liveSync.js';
import Card from '../components/Card';
import Drawer from '../components/Drawer';
import FormField from '../components/FormField';
import Select from '../components/Select';
import Textarea from '../components/Textarea';
import Tag from '../components/Tag';
import Avatar from '../components/Avatar';
import StatusPill from '../components/StatusPill';
import ReadReceipt from '../components/ReadReceipt';
import { initialAnnouncements } from '../data/announcements';
import {
  Megaphone,
  Pin,
  Calendar,
  CheckCircle2,
  Clock,
  Eye,
  Trash2,
  Send,
  Bold,
  Italic,
  List,
  Bell,
  Archive,
  Edit2,
  AlertTriangle,
} from 'lucide-react';

const STORAGE_KEY = 'hrms_mgr_announcements_v1';

function toLocalDateTimeInput(dateObj) {
  const d = new Date(dateObj.getTime() - dateObj.getTimezoneOffset() * 60000);
  return d.toISOString().slice(0, 16);
}

function getDefaultScheduledDateTime() {
  const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000);
  tomorrow.setHours(9, 0, 0, 0);
  return toLocalDateTimeInput(tomorrow);
}

function formatReadableDate(value, includeTime = false) {
  if (!value) return '';
  const dt = new Date(value);
  if (Number.isNaN(dt.getTime())) return String(value);
  return dt.toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    ...(includeTime ? { hour: '2-digit', minute: '2-digit' } : {}),
  });
}

function mapStatusToTab(status) {
  const s = String(status || '').toLowerCase();
  if (s === 'scheduled') return 'Scheduled';
  if (s === 'draft' || s === 'drafts') return 'Drafts';
  if (s === 'archived') return 'Archived';
  return 'Published';
}

export default function Announcements({ employees = [], onTriggerToast }) {
  const [announcements, setAnnouncements] = useState(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length) return parsed;
      }
    } catch {
      // Fallback to seeded initial announcements
    }
    return initialAnnouncements;
  });
  const [activeTab, setActiveTab] = useState('Published'); // 'Published', 'Scheduled', 'Drafts', 'Archived'

  // Composer Card state
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [audience, setAudience] = useState('My team');
  const [selectedRecipients, setSelectedRecipients] = useState([]);
  const [priority, setPriority] = useState('Important'); // 'Normal', 'Important'
  const [isPinned, setIsPinned] = useState(true);
  const [scheduleTime, setScheduleTime] = useState('Now');
  const [scheduledDate, setScheduledDate] = useState('');
  const [expiryDate, setExpiryDate] = useState('');
  const [ackRequired, setAckRequired] = useState(true);
  const [addToHolidayCalendar, setAddToHolidayCalendar] = useState(false);
  const [holidayDate, setHolidayDate] = useState('');
  const [previewOpen, setPreviewOpen] = useState(false);

  const dateInputRef = useRef(null);

  const inferHolidayIsoFromText = (text = '') => {
    const lower = String(text).toLowerCase();
    const offsetDays = lower.includes('tomorrow') ? 1 : 0;
    const d = new Date(Date.now() + offsetDays * 86400000);
    return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  };

  const handleTitleChange = (nextTitle) => {
    setTitle(nextTitle);
    if (/\bholiday\b/i.test(nextTitle)) {
      if (!addToHolidayCalendar) setAddToHolidayCalendar(true);
      setHolidayDate((prev) => prev || inferHolidayIsoFromText(nextTitle));
    }
  };

  // Detail Drawer state
  const [selectedAnnouncement, setSelectedAnnouncement] = useState(null);

  const notify = (msg, undoFn) => {
    if (onTriggerToast) onTriggerToast(msg, undoFn);
  };

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(announcements));
    } catch {
      // Ignore storage quota errors
    }
  }, [announcements]);

  const syncAnnouncementsFromServer = useCallback(() => {
    const token = getStoredToken();
    if (!token || token.startsWith('hrms-test-only:')) {
      try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) setAnnouncements(parsed);
        }
      } catch {
        // Ignore parse error
      }
      return Promise.resolve();
    }
    return apiClient
      .get('/v1/announcements')
      .then((res) => {
        const rows = Array.isArray(res?.data) ? res.data : [];
        if (!rows.length) return;
        const mapped = rows.map((a) => {
          const meta = a.meta && typeof a.meta === 'object' ? a.meta : {};
          const tabStatus = mapStatusToTab(a.status);
          const isSched = tabStatus === 'Scheduled' && a.publishAt;
          return {
            id: a.id,
            title: a.title,
            message: a.message || a.content || '',
            audience: meta.audienceLabel || a.audience || 'My team',
            priority: a.priority || 'Normal',
            isPinned: Boolean(meta.isPinned),
            status: tabStatus,
            publishAtIso: a.publishAt || null,
            publishedDate: isSched
              ? `Scheduled for ${formatReadableDate(a.publishAt, true)}`
              : formatReadableDate(a.publishAt || a.createdAt || new Date().toISOString()),
            expiryDate: a.expiresAt ? formatReadableDate(a.expiresAt) : null,
            ackRequired: Boolean(meta.ackRequired),
            totalAudience: Array.isArray(meta.recipients) && meta.recipients.length
              ? meta.recipients.length
              : Math.max(employees.length || 0, 12),
            readCount: tabStatus === 'Drafts' ? 0 : 1,
            ackCount: tabStatus === 'Drafts' ? 0 : 1,
            readBy: Array.isArray(meta.readBy) ? meta.readBy : [],
            unreadBy: Array.isArray(meta.unreadBy)
              ? meta.unreadBy
              : employees.slice(0, 6),
          };
        });
        setAnnouncements((prev) => {
          const seen = new Set(mapped.map((m) => m.id));
          return [...mapped, ...prev.filter((p) => !String(p.id).startsWith('ANN_') && !seen.has(p.id))];
        });
      })
      .catch(() => {});
  }, [employees]);

  useEffect(() => {
    syncAnnouncementsFromServer();
    return subscribeLiveSync(['announcements', 'employees', 'state'], syncAnnouncementsFromServer);
  }, [syncAnnouncementsFromServer]);

  // Auto-promote scheduled announcements once their picked date/time arrives
  useEffect(() => {
    const checkDue = () => {
      const nowMs = Date.now();
      setAnnouncements((prev) => {
        let changed = false;
        const next = prev.map((a) => {
          if (a.status === 'Scheduled' && a.publishAtIso) {
            const ts = Date.parse(a.publishAtIso);
            if (!Number.isNaN(ts) && ts <= nowMs) {
              changed = true;
              if (String(a.id).startsWith('ANN_')) {
                apiClient.patch(`/v1/announcements/${encodeURIComponent(a.id)}`, {
                  status: 'Published',
                }).catch(() => {});
              }
              return {
                ...a,
                status: 'Published',
                publishedDate: formatReadableDate(a.publishAtIso, true),
              };
            }
          }
          return a;
        });
        return changed ? next : prev;
      });
    };
    checkDue();
    const timer = window.setInterval(checkDue, 15000);
    return () => window.clearInterval(timer);
  }, []);

  const handleSelectSchedule = (mode) => {
    setScheduleTime(mode);
    if (mode === 'Pick date') {
      if (!scheduledDate) {
        setScheduledDate(getDefaultScheduledDateTime());
      }
      window.requestAnimationFrame(() => {
        const el = dateInputRef.current;
        if (!el) return;
        el.focus();
        try {
          if (typeof el.showPicker === 'function') el.showPicker();
        } catch {
          // Native showPicker requires direct gesture on some browsers; focus still highlights the control
        }
      });
    }
  };

  const toggleRecipient = (empId) => {
    setSelectedRecipients((prev) =>
      prev.includes(empId) ? prev.filter((id) => id !== empId) : [...prev, empId]
    );
  };

  // Publish / Save Draft / Schedule announcement
  const handlePublish = async (asDraft = false) => {
    if (!title.trim()) {
      notify('Please enter a broadcast title first.');
      return;
    }
    if (!asDraft && scheduleTime === 'Pick date' && !scheduledDate) {
      notify('Please select a scheduled date and time.');
      handleSelectSchedule('Pick date');
      return;
    }
    if (!asDraft && audience === 'Selected people' && employees.length > 0 && selectedRecipients.length === 0) {
      notify('Please select at least one team member under "Selected people".');
      return;
    }

    const nextStatus = asDraft ? 'Drafts' : scheduleTime === 'Now' ? 'Published' : 'Scheduled';
    const publishIso = scheduleTime === 'Pick date' && scheduledDate
      ? new Date(scheduledDate).toISOString()
      : new Date().toISOString();
    const formattedPubDate =
      nextStatus === 'Scheduled'
        ? `Scheduled for ${formatReadableDate(scheduledDate, true)}`
        : formatReadableDate(new Date(), true);

    const targetMembers =
      audience === 'Selected people' && selectedRecipients.length > 0
        ? employees.filter((e) => selectedRecipients.includes(e.id))
        : employees.filter((e) => e.name !== 'Lokesh Kumar');

    const newAnn = {
      id: `ANN-${Date.now()}`,
      title: title.trim(),
      message: message.trim() || title.trim(),
      audience: audience === 'Selected people' && selectedRecipients.length > 0
        ? `Selected (${selectedRecipients.length})`
        : audience,
      priority,
      isPinned,
      status: nextStatus,
      publishAtIso: nextStatus === 'Scheduled' ? publishIso : null,
      publishedDate: formattedPubDate,
      expiryDate: expiryDate ? formatReadableDate(expiryDate) : null,
      ackRequired,
      totalAudience: targetMembers.length || 24,
      readCount: asDraft || nextStatus === 'Scheduled' ? 0 : 1,
      ackCount: asDraft || nextStatus === 'Scheduled' ? 0 : 1,
      readBy:
        asDraft || nextStatus === 'Scheduled'
          ? []
          : [
              {
                id: 'MGR-01',
                name: 'Lokesh Kumar',
                avatar: 'LK',
                readAt: 'Just now',
                acknowledged: true,
              },
            ],
      unreadBy: targetMembers,
    };

    const token = getStoredToken();
    if (token && !token.startsWith('hrms-test-only:')) {
      try {
        const res = await apiClient.post('/v1/announcements', {
          title: newAnn.title,
          message: newAnn.message,
          audience: audience === 'Selected people' ? 'SELECTED' : 'ALL',
          priority,
          category: 'Team Broadcast',
          status: nextStatus === 'Drafts' ? 'Draft' : nextStatus,
          publishAt: publishIso,
          expiresAt: expiryDate || null,
          meta: {
            isPinned,
            ackRequired,
            audienceLabel: newAnn.audience,
            recipients: selectedRecipients,
            readBy: newAnn.readBy,
            unreadBy: targetMembers.slice(0, 12),
          },
        });
        if (res?.id) newAnn.id = res.id;
      } catch {
        // Keep optimistic local announcement if offline/denied
      }
      if (!asDraft && addToHolidayCalendar && /^\d{4}-\d{2}-\d{2}$/.test(holidayDate)) {
        try {
          await apiClient.post('/v1/holidays', {
            title: newAnn.title,
            holidayDate,
            category: 'Company Holiday',
            location: 'All Locations',
          });
        } catch {
          // Non-fatal if holiday calendar write fails
        }
      }
    }

    // Mirror to shared localStorage feeds so Employee and Team Lead update immediately in demo & same-browser tabs
    if (!asDraft && nextStatus === 'Published') {
      try {
        const empAnnRaw = localStorage.getItem('hrms_emp_announcements');
        const empAnns = empAnnRaw ? JSON.parse(empAnnRaw) : [];
        if (Array.isArray(empAnns)) {
          const empEntry = {
            id: newAnn.id,
            title: newAnn.title,
            message: newAnn.message,
            content: newAnn.message,
            category: addToHolidayCalendar ? 'Holiday Notice' : 'Team Broadcast',
            priority,
            isImportant: priority === 'Important' || isPinned,
            date: formatReadableDate(new Date()),
            createdAt: new Date().toISOString(),
            isRead: false,
            acknowledged: false,
          };
          localStorage.setItem('hrms_emp_announcements', JSON.stringify([empEntry, ...empAnns.filter((x) => x.id !== empEntry.id)]));
        }

        const empNotifRaw = localStorage.getItem('hrms_emp_notifications');
        const empNotifs = empNotifRaw ? JSON.parse(empNotifRaw) : [];
        if (Array.isArray(empNotifs)) {
          const empNotifEntry = {
            id: `NOTIF_${newAnn.id}`,
            category: 'HR announcement',
            group: 'Today',
            title: newAnn.title,
            message: newAnn.message,
            time: 'Just now',
            isRead: false,
            createdAt: new Date().toISOString(),
          };
          localStorage.setItem('hrms_emp_notifications', JSON.stringify([empNotifEntry, ...empNotifs.filter((x) => x.id !== empNotifEntry.id)]));
        }

        const tlAnnRaw = localStorage.getItem('technomold_teamlead_announcements');
        const tlAnns = tlAnnRaw ? JSON.parse(tlAnnRaw) : [];
        if (Array.isArray(tlAnns)) {
          const tlEntry = {
            id: newAnn.id,
            type: 'announcement',
            title: newAnn.title,
            body: newAnn.message,
            priority,
            category: addToHolidayCalendar ? 'Holiday' : 'Announcement',
            postedAt: new Date().toISOString(),
            author: 'Manager',
            department: 'Engineering',
            audience: 'company',
          };
          localStorage.setItem('technomold_teamlead_announcements', JSON.stringify([tlEntry, ...tlAnns.filter((x) => x.id !== tlEntry.id)]));
        }

        if (addToHolidayCalendar && /^\d{4}-\d{2}-\d{2}$/.test(holidayDate)) {
          const tlHolRaw = localStorage.getItem('technomold_teamlead_holidays');
          const tlHols = tlHolRaw ? JSON.parse(tlHolRaw) : [];
          if (Array.isArray(tlHols)) {
            const holEntry = {
              id: `HOL_${newAnn.id}`,
              name: newAnn.title,
              type: 'Company Holiday',
              date: holidayDate,
            };
            localStorage.setItem('technomold_teamlead_holidays', JSON.stringify([holEntry, ...tlHols.filter((x) => x.id !== holEntry.id)]));
          }
        }
      } catch {
        // Ignore storage mirror errors
      }
      publishLiveSync(['announcements', 'holidays', 'notifications', 'state'], { reason: 'manager-announcement' });
    }

    const prev = [...announcements];
    setAnnouncements([newAnn, ...announcements]);
    setActiveTab(nextStatus);
    setPreviewOpen(false);

    // Reset composer
    setTitle('');
    setMessage('');
    setScheduleTime('Now');
    setScheduledDate('');
    setExpiryDate('');
    setAddToHolidayCalendar(false);
    setHolidayDate('');
    setSelectedRecipients([]);

    notify(
      asDraft
        ? 'Announcement saved as draft'
        : nextStatus === 'Scheduled'
        ? `Scheduled broadcast "${newAnn.title}" for ${formatReadableDate(scheduledDate, true)}`
        : `Published announcement: "${newAnn.title}" to ${newAnn.audience}`,
      () => setAnnouncements(prev)
    );
  };

  // Toggle Pin
  const handleTogglePin = (id) => {
    const prev = [...announcements];
    const target = announcements.find((a) => a.id === id);
    const nextPinned = !target?.isPinned;
    setAnnouncements(
      announcements.map((a) => (a.id === id ? { ...a, isPinned: nextPinned } : a))
    );
    const token = getStoredToken();
    if (token && !token.startsWith('hrms-test-only:') && String(id).startsWith('ANN_')) {
      apiClient.patch(`/v1/announcements/${encodeURIComponent(id)}`, {
        meta: { isPinned: nextPinned },
      }).catch(() => {});
    }
    notify('Updated pin status', () => setAnnouncements(prev));
  };

  // Archive announcement
  const handleArchive = (id) => {
    const prev = [...announcements];
    setAnnouncements(
      announcements.map((a) => (a.id === id ? { ...a, status: 'Archived' } : a))
    );
    const token = getStoredToken();
    if (token && !token.startsWith('hrms-test-only:') && String(id).startsWith('ANN_')) {
      apiClient.patch(`/v1/announcements/${encodeURIComponent(id)}`, {
        status: 'Archived',
      }).catch(() => {});
    }
    notify('Archived announcement', () => setAnnouncements(prev));
  };

  // Delete announcement
  const handleDelete = (id) => {
    const prev = [...announcements];
    const target = announcements.find((a) => a.id === id);
    setAnnouncements(announcements.filter((a) => a.id !== id));
    const token = getStoredToken();
    if (token && !token.startsWith('hrms-test-only:') && String(id).startsWith('ANN_')) {
      apiClient.delete(`/v1/announcements/${encodeURIComponent(id)}`).catch(() => {});
    }
    notify(`Deleted: "${target?.title}"`, () => setAnnouncements(prev));
  };

  // Remind unread
  const handleRemindUnread = (ann) => {
    notify(`Slack & email reminder dispatched to unread team members for: "${ann.title}"`);
  };

  const filteredAnnouncements = announcements.filter((a) => a.status === activeTab);

  return (
    <div className="flex flex-col gap-5 w-full">
      {/* Subtitle Strip */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <p className="text-[12.5px] text-muted">
          Team-wide broadcasts, release freezes, holiday notices and acknowledgment tracking
        </p>
      </div>

      {/* Grid: 2 equal columns, widgets announce-new and announce-list */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Widget: announce-new (spans 2) - Composer Card */}
        <Card
          id="announce-new"
          title="Compose Team Broadcast"
          className="col-span-1 md:col-span-2"
        >
          <div className="flex flex-col gap-4">
            <FormField label="Broadcast Title" id="ann-title" required>
              <input
                id="ann-title"
                type="text"
                value={title}
                onChange={(e) => handleTitleChange(e.target.value)}
                placeholder="e.g. Diwali Holiday Schedule & Release Freeze 14–16 Nov 2026"
                className="w-full bg-surface2 text-ink text-[13px] px-3.5 py-2 rounded-xl border border-line focus:border-accent outline-none"
              />
            </FormField>

            {/* Rich text light toolbar & Textarea */}
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between">
                <label className="text-[12.5px] font-semibold text-ink">
                  Broadcast Message
                </label>
                <div className="flex items-center gap-1 bg-surface2 px-1.5 py-0.5 rounded-lg border border-line text-muted">
                  <button
                    type="button"
                    onClick={() => setMessage((prev) => `${prev} **bold text**`)}
                    className="p-1 rounded hover:text-ink hover:bg-surface"
                    title="Bold"
                  >
                    <Bold size={13} />
                  </button>
                  <button
                    type="button"
                    onClick={() => setMessage((prev) => `${prev} *italic text*`)}
                    className="p-1 rounded hover:text-ink hover:bg-surface"
                    title="Italic"
                  >
                    <Italic size={13} />
                  </button>
                  <button
                    type="button"
                    onClick={() => setMessage((prev) => `${prev}\n• Bullet item`)}
                    className="p-1 rounded hover:text-ink hover:bg-surface"
                    title="Bullet list"
                  >
                    <List size={13} />
                  </button>
                </div>
              </div>

              <Textarea
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="Write message details for the engineering team..."
                rows={3}
              />
            </div>

            {/* Config Controls */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <FormField label="Audience" id="ann-aud">
                <Select
                  id="ann-aud"
                  value={audience}
                  onChange={(e) => setAudience(e.target.value)}
                  options={['My team', 'Direct reports only', 'Selected people']}
                />
              </FormField>

              <div className="flex flex-col gap-1.5">
                <label className="text-[12.5px] font-semibold text-ink">Priority</label>
                <div className="flex items-center gap-1.5">
                  {['Normal', 'Important'].map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => setPriority(p)}
                      className={`px-3 py-1.5 rounded-lg text-[12px] font-semibold border transition-all ${
                        priority === p
                          ? p === 'Important'
                            ? 'bg-warn text-[#06141c] border-warn font-bold'
                            : 'bg-accent text-on-accent border-accent font-bold'
                          : 'bg-surface2 text-muted border-line hover:text-ink'
                      }`}
                    >
                      {p}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-[12.5px] font-semibold text-ink">Schedule</label>
                <div className="flex items-center gap-1.5">
                  {['Now', 'Pick date'].map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => handleSelectSchedule(s)}
                      className={`px-3 py-1.5 rounded-lg text-[12px] font-semibold border transition-all flex items-center gap-1.5 ${
                        scheduleTime === s
                          ? 'bg-surface text-ink border-accent font-bold'
                          : 'bg-surface2 text-muted border-line hover:text-ink'
                      }`}
                    >
                      {s === 'Pick date' && <Calendar size={12} />}
                      <span>{s}</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Selected Recipients Picker */}
            {audience === 'Selected people' && employees.length > 0 && (
              <div className="p-3 rounded-xl bg-surface2/50 border border-line flex flex-col gap-2">
                <div className="flex items-center justify-between text-[12px]">
                  <span className="font-semibold text-ink">
                    Select team recipients ({selectedRecipients.length} selected)
                  </span>
                  {selectedRecipients.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setSelectedRecipients([])}
                      className="text-muted hover:text-ink font-semibold"
                    >
                      Clear
                    </button>
                  )}
                </div>
                <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto">
                  {employees.map((emp) => {
                    const checked = selectedRecipients.includes(emp.id);
                    return (
                      <button
                        key={emp.id}
                        type="button"
                        onClick={() => toggleRecipient(emp.id)}
                        className={`px-2.5 py-1 rounded-full text-[11.5px] font-medium border transition-colors ${
                          checked
                            ? 'bg-accent text-on-accent border-accent font-semibold'
                            : 'bg-surface text-muted border-line hover:text-ink'
                        }`}
                      >
                        {emp.name}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Schedule Date & Time Picker */}
            {scheduleTime === 'Pick date' && (
              <div className="p-3 rounded-xl bg-surface2/60 border border-accent/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-[12.5px] font-semibold text-ink">
                  <Calendar size={15} className="text-accent shrink-0" />
                  <span>Schedule Publish Date &amp; Time</span>
                </div>
                <div className="flex flex-wrap items-center gap-2.5">
                  <input
                    ref={dateInputRef}
                    id="ann-schedule-datetime"
                    type="datetime-local"
                    min={toLocalDateTimeInput(new Date())}
                    value={scheduledDate}
                    onChange={(e) => setScheduledDate(e.target.value)}
                    aria-label="Scheduled publish date and time"
                    className="bg-surface text-ink text-[12.5px] font-medium px-3 py-1.5 rounded-lg border border-line focus:border-accent outline-none cursor-pointer"
                  />
                  <div className="flex items-center gap-1.5 text-[11.5px] text-muted">
                    <span>Expiry:</span>
                    <input
                      type="date"
                      value={expiryDate}
                      onChange={(e) => setExpiryDate(e.target.value)}
                      aria-label="Optional expiry date"
                      className="bg-surface text-ink text-[12px] px-2.5 py-1 rounded-lg border border-line focus:border-accent outline-none cursor-pointer"
                    />
                  </div>
                  {scheduledDate && (
                    <span className="text-[11.5px] font-mono text-accent font-semibold">
                      Scheduled: {formatReadableDate(scheduledDate, true)}
                    </span>
                  )}
                </div>
              </div>
            )}

            {/* Checkbox Options */}
            <div className="flex items-center justify-between flex-wrap gap-4 pt-2 border-t border-line/40 text-[12px]">
              <div className="flex items-center gap-4">
                <label className="flex items-center gap-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={isPinned}
                    onChange={(e) => setIsPinned(e.target.checked)}
                    className="rounded bg-surface2 border-line text-accent w-3.5 h-3.5"
                  />
                  <span className="text-ink font-medium">Pin to top of team feeds</span>
                </label>

                <label className="flex items-center gap-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={ackRequired}
                    onChange={(e) => setAckRequired(e.target.checked)}
                    className="rounded bg-surface2 border-line text-accent w-3.5 h-3.5"
                  />
                  <span className="text-ink font-medium">Require formal acknowledgment</span>
                </label>

                <label className="flex items-center gap-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={addToHolidayCalendar}
                    onChange={(e) => {
                      const next = e.target.checked;
                      setAddToHolidayCalendar(next);
                      if (next && !holidayDate) {
                        setHolidayDate(inferHolidayIsoFromText(`${title} ${message}`));
                      }
                    }}
                    className="rounded bg-surface2 border-line text-accent w-3.5 h-3.5"
                  />
                  <span className="text-ink font-medium">Add to Holiday Calendar</span>
                </label>
                {addToHolidayCalendar && (
                  <input
                    type="date"
                    value={holidayDate}
                    onChange={(e) => setHolidayDate(e.target.value)}
                    aria-label="Holiday date"
                    className="bg-surface2 text-ink text-[12px] px-2.5 py-1 rounded-lg border border-accent/50 focus:border-accent outline-none cursor-pointer"
                  />
                )}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPreviewOpen(true)}
                  className="px-3 py-1.5 rounded-xl bg-surface2 text-muted hover:text-ink border border-line text-[12px] font-semibold"
                >
                  Preview
                </button>
                <button
                  type="button"
                  onClick={() => handlePublish(true)}
                  className="px-3 py-1.5 rounded-xl bg-surface2 text-muted hover:text-ink border border-line text-[12px] font-semibold"
                >
                  Save draft
                </button>
                <button
                  type="button"
                  onClick={() => handlePublish(false)}
                  className="px-4 py-1.5 rounded-xl bg-accent text-on-accent text-[12px] font-bold shadow-sm hover:opacity-90 flex items-center gap-1.5"
                >
                  <Send size={13} strokeWidth={2.2} />
                  <span>{scheduleTime === 'Pick date' ? 'Schedule' : 'Publish'}</span>
                </button>
              </div>
            </div>
          </div>
        </Card>

        {/* Widget: announce-list (spans 2) */}
        <Card
          id="announce-list"
          title="Team Broadcast Directory"
          className="col-span-1 md:col-span-2"
          action={
            <div className="flex items-center gap-1 bg-surface2 rounded-lg p-0.5 border border-line text-[11px] font-semibold">
              {['Published', 'Scheduled', 'Drafts', 'Archived'].map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setActiveTab(t)}
                  className={`px-3 py-1 rounded-md transition-colors ${
                    activeTab === t ? 'bg-accent text-on-accent' : 'text-muted'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
          }
        >
          <div className="flex flex-col gap-3">
            {filteredAnnouncements.length === 0 ? (
              <div className="py-8 text-center text-muted text-[13px]">
                No {activeTab.toLowerCase()} announcements found.
              </div>
            ) : (
              filteredAnnouncements.map((ann) => (
                <div
                  key={ann.id}
                  onClick={() => setSelectedAnnouncement(ann)}
                  className="p-4 rounded-xl bg-surface2/40 border border-line hover:border-line/80 transition-all flex flex-col md:flex-row md:items-center justify-between gap-4 cursor-pointer"
                >
                  <div className="flex items-start gap-3 flex-1 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-surface2 border border-line flex items-center justify-center text-accent shrink-0">
                      <Megaphone size={16} />
                    </div>

                    <div className="flex flex-col min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        {ann.isPinned && (
                          <span className="flex items-center gap-1 text-[11px] font-bold text-accent bg-accent/15 px-2 py-0.5 rounded-full border border-accent/30">
                            <Pin size={11} className="rotate-45" />
                            Pinned
                          </span>
                        )}
                        <h4 className="font-bold text-[13.5px] text-ink truncate">
                          {ann.title}
                        </h4>
                        <Tag variant="default">{ann.audience}</Tag>
                        {ann.priority === 'Important' && (
                          <span className="px-2 py-0.5 rounded-full text-[10.5px] font-bold bg-warn/20 text-warn border border-warn/40">
                            Important
                          </span>
                        )}
                      </div>

                      <p className="text-[12px] text-muted line-clamp-1 mt-1">
                        {ann.message}
                      </p>

                      <div className="flex items-center gap-3 mt-1.5 text-[11px] font-mono text-muted">
                        <span>{ann.publishedDate}</span>
                        {ann.expiryDate && <span>Expires: {ann.expiryDate}</span>}
                      </div>
                    </div>
                  </div>

                  {/* Read Receipt Progress Bar & Actions */}
                  <div
                    className="flex items-center gap-4 shrink-0 self-end md:self-center"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <ReadReceipt
                      readCount={ann.readCount}
                      totalCount={ann.totalAudience}
                      ackCount={ann.ackCount}
                      showAck={ann.ackRequired}
                      onClick={() => setSelectedAnnouncement(ann)}
                    />

                    {/* Row Action buttons */}
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => handleTogglePin(ann.id)}
                        className={`p-1.5 rounded-lg border transition-colors ${
                          ann.isPinned
                            ? 'bg-accent/20 border-accent/40 text-accent'
                            : 'bg-surface2 border-line text-muted hover:text-ink'
                        }`}
                        title={ann.isPinned ? 'Unpin' : 'Pin announcement'}
                      >
                        <Pin size={13} />
                      </button>

                      <button
                        type="button"
                        onClick={() => handleArchive(ann.id)}
                        className="p-1.5 rounded-lg bg-surface2 border border-line text-muted hover:text-ink transition-colors"
                        title="Archive"
                      >
                        <Archive size={13} />
                      </button>

                      <button
                        type="button"
                        onClick={() => handleDelete(ann.id)}
                        className="p-1.5 rounded-lg bg-surface2 border border-line text-muted hover:text-bad transition-colors"
                        title="Delete"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </Card>
      </div>

      {/* Announcement Detail & Reader Tracking Drawer */}
      <Drawer
        isOpen={Boolean(selectedAnnouncement)}
        onClose={() => setSelectedAnnouncement(null)}
        title={selectedAnnouncement?.title || 'Announcement Details'}
        width="540px"
      >
        {selectedAnnouncement && (
          <div className="flex flex-col gap-5 text-[13px]">
            <div className="p-4 rounded-xl bg-surface2/60 border border-line flex flex-col gap-2">
              <div className="flex items-center gap-2 flex-wrap">
                <Tag variant="default">{selectedAnnouncement.audience}</Tag>
                {selectedAnnouncement.priority === 'Important' && (
                  <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-warn/20 text-warn border border-warn/40">
                    Important
                  </span>
                )}
                <span className="text-[11.5px] font-mono text-muted">
                  Published: {selectedAnnouncement.publishedDate}
                </span>
              </div>
              <p className="text-ink leading-relaxed mt-2 whitespace-pre-line">
                {selectedAnnouncement.message}
              </p>
            </div>

            {/* Read & Acknowledgment Statistics */}
            <div className="p-3.5 rounded-xl bg-surface border border-line flex items-center justify-between">
              <div>
                <span className="text-[11px] font-mono text-muted uppercase">Read Receipts</span>
                <div className="font-display font-extrabold text-[18px] text-ink">
                  {selectedAnnouncement.readCount} of {selectedAnnouncement.totalAudience}{' '}
                  <span className="text-[13px] text-accent font-mono font-normal">
                    ({Math.round((selectedAnnouncement.readCount / selectedAnnouncement.totalAudience) * 100)}%)
                  </span>
                </div>
              </div>

              {selectedAnnouncement.unreadBy?.length > 0 && (
                <button
                  type="button"
                  onClick={() => handleRemindUnread(selectedAnnouncement)}
                  className="px-3 py-1.5 rounded-xl bg-accent text-on-accent text-[12px] font-bold flex items-center gap-1.5 shadow-sm"
                >
                  <Bell size={13} />
                  <span>Remind {selectedAnnouncement.unreadBy.length} unread</span>
                </button>
              )}
            </div>

            {/* Readers Breakdown */}
            <div className="flex flex-col gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-muted font-mono">
                Team Member Status
              </span>

              {/* Unread Members */}
              {selectedAnnouncement.unreadBy?.length > 0 && (
                <div className="flex flex-col gap-1.5">
                  <span className="text-[11px] font-bold text-warn flex items-center gap-1">
                    <Clock size={12} />
                    Pending Read ({selectedAnnouncement.unreadBy.length})
                  </span>
                  <div className="divide-y divide-line/30 rounded-xl border border-line bg-surface/30">
                    {selectedAnnouncement.unreadBy.map((emp) => (
                      <div key={emp.id} className="p-2.5 flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <Avatar name={emp.name} size={22} />
                          <span className="text-ink font-medium">{emp.name}</span>
                        </div>
                        <span className="text-[11px] font-mono text-muted">Unopened</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Read Members */}
              {selectedAnnouncement.readBy?.length > 0 && (
                <div className="flex flex-col gap-1.5 mt-2">
                  <span className="text-[11px] font-bold text-good flex items-center gap-1">
                    <CheckCircle2 size={12} />
                    Read & Acknowledged ({selectedAnnouncement.readBy.length})
                  </span>
                  <div className="divide-y divide-line/30 rounded-xl border border-line bg-surface/30">
                    {selectedAnnouncement.readBy.map((emp) => (
                      <div key={emp.id} className="p-2.5 flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <Avatar name={emp.name} size={22} />
                          <span className="text-ink font-medium">{emp.name}</span>
                        </div>
                        <span className="text-[11px] font-mono text-muted">
                          Read {emp.readAt}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </Drawer>

      {/* Broadcast Preview Drawer */}
      <Drawer
        isOpen={previewOpen}
        onClose={() => setPreviewOpen(false)}
        title="Broadcast Preview"
        width="480px"
      >
        <div className="flex flex-col gap-4 text-[13px]">
          <div className="p-4 rounded-xl bg-surface2/60 border border-line flex flex-col gap-2.5">
            <div className="flex items-center gap-2 flex-wrap">
              {isPinned && (
                <span className="flex items-center gap-1 text-[11px] font-bold text-accent bg-accent/15 px-2 py-0.5 rounded-full border border-accent/30">
                  <Pin size={11} className="rotate-45" />
                  Pinned
                </span>
              )}
              <Tag variant="default">
                {audience === 'Selected people' && selectedRecipients.length > 0
                  ? `Selected (${selectedRecipients.length})`
                  : audience}
              </Tag>
              {priority === 'Important' && (
                <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-warn/20 text-warn border border-warn/40">
                  Important
                </span>
              )}
            </div>
            <h3 className="text-[16px] font-bold text-ink">
              {title.trim() || 'Untitled Broadcast'}
            </h3>
            <p className="text-ink leading-relaxed whitespace-pre-line">
              {message.trim() || 'No message body entered yet.'}
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-line/40 text-[11.5px] font-mono text-muted">
              <span>
                {scheduleTime === 'Pick date' && scheduledDate
                  ? `Scheduled: ${formatReadableDate(scheduledDate, true)}`
                  : `Publish: Immediately (${formatReadableDate(new Date(), true)})`}
              </span>
              {ackRequired && <span>· Formal acknowledgment required</span>}
            </div>
          </div>

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setPreviewOpen(false)}
              className="px-3.5 py-2 rounded-xl bg-surface2 text-muted hover:text-ink border border-line text-[12px] font-semibold"
            >
              Back to Edit
            </button>
            <button
              type="button"
              onClick={() => handlePublish(false)}
              className="px-4 py-2 rounded-xl bg-accent text-on-accent text-[12px] font-bold shadow-sm hover:opacity-90 flex items-center gap-1.5"
            >
              <Send size={13} />
              <span>{scheduleTime === 'Pick date' ? 'Confirm & Schedule' : 'Confirm & Publish'}</span>
            </button>
          </div>
        </div>
      </Drawer>
    </div>
  );
}

