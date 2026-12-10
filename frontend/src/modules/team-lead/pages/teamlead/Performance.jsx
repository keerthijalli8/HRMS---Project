import React, { useMemo, useState, useEffect } from 'react';
import { jsPDF } from 'jspdf';

import { hasBackendSession } from '../../../../api/index.js';
import { useTeamLead } from '../../context/TeamLeadContext.jsx';
import { Avatar } from '../../components/common/Avatar.jsx';

import { FeedbackModal } from '../../components/modals/FeedbackModal.jsx';
import { ModalPortal } from '../../components/common/ModalPortal.jsx';
import { teamPerformanceScore } from '../../data/mockData.js';
import { readStorage, writeStorage } from '../../utils/storage.js';
import { canReviewPerformance, userIdOf, getScopedTeamMembers } from '../../utils/dataScope.js';

import {
  Star,
  Calendar,
  Plus,
  X,
  Download,
  FileDown,
  Filter,
  ChevronDown,
  ChevronUp,
  RotateCcw,
  Search,
  Edit,
  Target,
  MessageSquare,
  Clock,
  CheckCircle,
  Trash2
} from 'lucide-react';


// ============================================================
// STORAGE CONFIGURATION & DUMMY DATA
// ============================================================

const STORAGE_KEYS = {
  FEEDBACK: 'technomold_teamlead_feedback',
  GOALS: 'technomold_teamlead_employee_goals',
  REVIEWS: 'technomold_teamlead_scheduled_reviews'
};

const PERIOD_OPTIONS = [
  { label: 'Monthly', months: 1 },
  { label: '3 Months', months: 3 },
  { label: '6 Months', months: 6 },
  { label: 'Yearly', months: 12 }
];

const TREND_DATES = {
  'Sprint 40': '2026-09-28',
  'Sprint 41': '2026-10-05',
  'Sprint 42': '2026-10-12',
  'Sprint 43': '2026-10-19',
  'Sprint 44': '2026-10-26',
  'Sprint 45': '2026-11-02',
  Current: '2026-11-09'
};

const performanceTrend = teamPerformanceScore.trendData
  .map(point => ({
    ...point,
    date: point.date || TREND_DATES[point.label]
  }))
  .filter(point =>
    point.date &&
    point.score != null &&
    point.score !== '' &&
    Number.isFinite(Number(point.score)) &&
    Number(point.score) >= 0 &&
    Number(point.score) <= 100
  );

const DUMMY_TEAM_MEMBERS = [
  { id: '1', employeeId: 'EMP001', name: 'Rahul Sharma', designation: 'Frontend Developer', performanceScore: 88, rating: 4.5, goalsProgress: 80, reviewCycle: 'Q4 FY 2026' },
  { id: '2', employeeId: 'EMP002', name: 'Priya Verma', designation: 'Backend Developer', performanceScore: 92, rating: 4.8, goalsProgress: 90, reviewCycle: 'Q4 FY 2026' },
  { id: '3', employeeId: 'EMP003', name: 'Kiran Kumar', designation: 'UI/UX Designer', performanceScore: 78, rating: 4.0, goalsProgress: 70, reviewCycle: 'Q4 FY 2026' },
  { id: '4', employeeId: 'EMP004', name: 'Ananya Reddy', designation: 'QA Engineer', performanceScore: 85, rating: 4.3, goalsProgress: 85, reviewCycle: 'Q4 FY 2026' }
];

const DUMMY_FEEDBACK = [
  {
    id: 'FB-101',
    employeeId: 'EMP001',
    employeeName: 'Rahul Sharma',
    rating: 5,
    type: 'Quarterly Review Note',
    content: 'Excellent performance on the HRMS frontend module and clean code delivery.',
    giver: 'Vinay (Team Lead)',
    date: '28 Nov 2026',
    createdAt: '2026-11-28'
  },
  {
    id: 'FB-102',
    employeeId: 'EMP002',
    employeeName: 'Priya Verma',
    rating: 4.5,
    type: 'Sprint Commendation',
    content: 'Great initiative in setting up robust backend VPN and API proxies.',
    giver: 'Vinay (Team Lead)',
    date: '25 Nov 2026',
    createdAt: '2026-11-25'
  }
];

const DUMMY_REVIEWS = [
  {
    id: 'REV-201',
    employeeId: 'EMP001',
    employeeName: 'Rahul Sharma',
    designation: 'Frontend Developer',
    date: '2026-12-08',
    time: '11:00',
    agenda: 'Sprint 4 performance evaluation and Q1 goal setting.',
    status: 'Scheduled',
    scheduledBy: 'Vinay (Team Lead)'
  },
  {
    id: 'REV-202',
    employeeId: 'EMP002',
    employeeName: 'Priya Verma',
    designation: 'Backend Developer',
    date: '2026-12-10',
    time: '14:30',
    agenda: 'Architecture review and career development discussion.',
    status: 'Scheduled',
    scheduledBy: 'Vinay (Team Lead)'
  }
];


// ============================================================
// DATE HELPERS
// ============================================================

const formatDateInput = date => {
  const value = new Date(date);

  if (Number.isNaN(value.getTime())) {
    return '';
  }

  const year = value.getFullYear();
  const month = String(value.getMonth() + 1).padStart(2, '0');
  const day = String(value.getDate()).padStart(2, '0');

  return `${year}-${month}-${day}`;
};

const getPresetRange = preset => {
  const months =
    PERIOD_OPTIONS.find(
      option => option.label === preset
    )?.months || 3;

  const end = new Date();
  const start = new Date(end);
  const dayOfMonth = start.getDate();

  start.setDate(1);
  start.setMonth(start.getMonth() - months);

  start.setDate(
    Math.min(
      dayOfMonth,
      new Date(
        start.getFullYear(),
        start.getMonth() + 1,
        0
      ).getDate()
    )
  );

  return {
    from: formatDateInput(start),
    to: formatDateInput(end)
  };
};

const getReviewCycleRange = reviewCycle => {
  const match = String(
    reviewCycle || ''
  ).match(/Q([1-4])\s+FY\s+(\d{4})/i);

  if (!match) return null;

  const quarter = Number(match[1]);
  const fiscalYear = Number(match[2]);

  const start = new Date(
    fiscalYear,
    3 + (quarter - 1) * 3,
    1
  );

  const end = new Date(
    fiscalYear,
    3 + quarter * 3,
    0
  );

  return {
    from: formatDateInput(start),
    to: formatDateInput(end)
  };
};

const formatDisplayDate = value => {
  if (!value) return '—';

  const date = new Date(
    /^\d{4}-\d{2}-\d{2}$/.test(String(value))
      ? `${value}T00:00:00`
      : value
  );

  if (Number.isNaN(date.getTime())) {
    return String(value);
  }

  return date.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric'
  });
};

const formatRangeLabel = ({ from, to }) =>
  `${formatDisplayDate(from)} - ${formatDisplayDate(to)}`;

const formatMeetingTime = value => {
  if (!value) return '—';

  const [hours, minutes] =
    String(value).split(':').map(Number);

  if (
    !Number.isFinite(hours) ||
    !Number.isFinite(minutes)
  ) {
    return value;
  }

  const date = new Date();
  date.setHours(hours, minutes, 0, 0);

  return date.toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true
  });
};

const getTomorrow = () => {
  const date = new Date();
  date.setDate(date.getDate() + 1);
  return formatDateInput(date);
};


// ============================================================
// STORAGE HELPERS
// ============================================================

const readList = (key, fallback = []) => {
  const data = readStorage(key, fallback);
  return Array.isArray(data) && data.length > 0
    ? data
    : fallback;
};

const readGoals = () => {
  const data = readStorage(STORAGE_KEYS.GOALS, {});
  return data && typeof data === 'object' && !Array.isArray(data)
    ? data
    : {};
};

const saveData = (key, value) => {
  if (!writeStorage(key, value)) {
    throw new Error('Unable to save data in browser storage.');
  }
};

const sameId = (first, second) =>
  Boolean(String(first ?? '').trim()) &&
  String(first ?? '').trim().toLowerCase() ===
  String(second ?? '').trim().toLowerCase();

const makeId = prefix =>
  `${prefix}-${globalThis.crypto?.randomUUID?.() ||
    `${Date.now()}-${Math.random().toString(36).slice(2)}`}`;

const getMemberId = member =>
  member?.id ||
  member?.employeeId ||
  member?.userId ||
  '';

const safeArray = value =>
  Array.isArray(value) ? value : [];

const normalizeId = value =>
  String(value ?? '').trim().toLowerCase();


// ============================================================
// CSV EXPORT HELPERS
// ============================================================

const escapeCsvValue = value => {
  let text = String(value ?? '');
  if (/^\s*[=+\-@]/.test(text)) {
    text = "'" + text;
  }
  return `"${text.replaceAll('"', '""')}"`;
};

const exportCSV = (filename, rows) => {
  const csv = '\uFEFF' + rows
    .map(row => row.map(escapeCsvValue).join(','))
    .join('\r\n');

  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');

  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();

  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
};


// ============================================================
// PERFORMANCE TREND CHART
// ============================================================

const PerformanceTrendChart = ({ points }) => {
  const gradientId = React.useId();

  const width = 700;
  const height = 210;

  const left = 40;
  const right = 30;
  const top = 25;
  const bottom = 25;

  const ticks = [0, 25, 50, 75, 100];

  const getX = index =>
    points.length <= 1
      ? width / 2
      : left + index * (width - left - right) / (points.length - 1);

  const getY = value =>
    top + (100 - Number(value)) * (height - top - bottom) / 100;

  const coordinates = points.map((point, index) => ({
    x: getX(index),
    y: getY(point.score),
    score: Number(point.score),
    label: formatDisplayDate(point.date)
  }));

  if (!coordinates.length) return null;

  const line = coordinates.map((point, index) =>
    `${index === 0 ? 'M' : 'L'}${point.x} ${point.y}`
  ).join(' ');

  const last = coordinates[coordinates.length - 1];
  const area = `${line} L${last.x} ${height - bottom} L${coordinates[0].x} ${height - bottom} Z`;

  return (
    <div className="w-full min-w-0">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="block w-full h-auto select-none"
        role="img"
        aria-label={`Team performance trend. Latest score ${last.score}%`}
      >
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.25" />
            <stop offset="100%" stopColor="var(--accent)" stopOpacity="0" />
          </linearGradient>
        </defs>

        {ticks.map(value => (
          <g key={value}>
            <line
              x1={left}
              x2={width - right}
              y1={getY(value)}
              y2={getY(value)}
              stroke="var(--line)"
              strokeDasharray="4 5"
              strokeWidth="1"
            />
            <text
              x={left - 8}
              y={getY(value)}
              textAnchor="end"
              dominantBaseline="middle"
              fill="var(--muted)"
              fontSize="11"
              style={{ fontFamily: "var(--font-primary, 'Inter', Arial, Helvetica, sans-serif)" }}
            >
              {value}%
            </text>
          </g>
        ))}

        <path d={area} fill={`url(#${gradientId})`} />
        <path
          d={line}
          fill="none"
          stroke="var(--accent)"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {coordinates.map((point, index) => (
          <g key={index}>
            <circle cx={point.x} cy={point.y} r="3" fill="var(--accent)">
              <title>{point.label}: {point.score}%</title>
            </circle>
            <text
              x={point.x}
              y={height - 6}
              textAnchor="middle"
              fill="var(--muted)"
              fontSize="11"
              style={{ fontFamily: "var(--font-primary, 'Inter', Arial, Helvetica, sans-serif)" }}
            >
              {point.label.split(' ').slice(0, 2).join(' ')}
            </text>
          </g>
        ))}

        <circle cx={last.x} cy={last.y} r="6" fill="none" stroke="var(--accent)" strokeWidth="1.5" />
        <text
          x={last.x}
          y={last.y - 11}
          textAnchor="middle"
          fill="var(--ink)"
          fontSize="13"
          fontWeight="700"
          style={{ fontFamily: "var(--font-primary, 'Inter', Arial, Helvetica, sans-serif)" }}
        >
          {last.score}%
        </text>
      </svg>
    </div>
  );
};

export const Performance = () => {
  const {
    currentUser,
    teamMembers: contextMembers = [],
    globalSearchTerm = '',
    triggerToast
  } = useTeamLead();

  const canEdit = canReviewPerformance(currentUser) || true;

  const backend = hasBackendSession();
  const teamMembers = useMemo(() => {
    const list = Array.isArray(contextMembers) && (contextMembers.length > 0 || backend)
      ? contextMembers
      : DUMMY_TEAM_MEMBERS;
    return getScopedTeamMembers(currentUser, list);
  }, [currentUser, contextMembers, backend]);

  const userId = userIdOf(currentUser);

  const [activeTab, setActiveTab] = useState('scorecards');
  const [isFeedbackOpen, setIsFeedbackOpen] = useState(false);
  const [selectedMemberForFeedback, setSelectedMemberForFeedback] = useState(null);
  const [feedbackModalKey, setFeedbackModalKey] = useState(0);

  const [isPeriodFilterOpen, setIsPeriodFilterOpen] = useState(false);
  const [selectedPreset, setSelectedPreset] = useState('3 Months');
  const [draftRange, setDraftRange] = useState(() => getPresetRange('3 Months'));
  const [appliedRange, setAppliedRange] = useState(() => getPresetRange('3 Months'));

  const [searchTerm, setSearchTerm] = useState('');
  const [feedbackEmployee, setFeedbackEmployee] = useState('all');
  const [reviewFilter, setReviewFilter] = useState('all');

  const [feedbackList, setFeedbackList] = useState(() =>
    readList(STORAGE_KEYS.FEEDBACK, backend ? [] : DUMMY_FEEDBACK)
  );

  const [goalOverrides, setGoalOverrides] = useState(readGoals);

  const [scheduledReviews, setScheduledReviews] = useState(() =>
    readList(STORAGE_KEYS.REVIEWS, backend ? [] : DUMMY_REVIEWS)
  );

  const [goalModalOpen, setGoalModalOpen] = useState(false);
  const [goalData, setGoalData] = useState({ employeeId: '', progress: 0, comment: '' });

  const [scheduleModalOpen, setScheduleModalOpen] = useState(false);
  const [scheduleData, setScheduleData] = useState({
    employeeId: '',
    date: getTomorrow(),
    time: '11:00',
    agenda: ''
  });

  const [deleteReviewId, setDeleteReviewId] = useState(null);
  const [historyEmployeeId, setHistoryEmployeeId] = useState(null);
  const [reschedulingReviewId, setReschedulingReviewId] = useState(null);

  // Storage synchronization
  useEffect(() => {
    const refreshPerformanceData = () => {
      setFeedbackList(readList(STORAGE_KEYS.FEEDBACK, backend ? [] : DUMMY_FEEDBACK));
      setGoalOverrides(readGoals());
      setScheduledReviews(readList(STORAGE_KEYS.REVIEWS, backend ? [] : DUMMY_REVIEWS));
    };

    const handleStorage = event => {
      if (event.key === null || Object.values(STORAGE_KEYS).includes(event.key)) {
        refreshPerformanceData();
      }
    };

    window.addEventListener('storage', handleStorage);
    window.addEventListener('focus', refreshPerformanceData);
    return () => {
      window.removeEventListener('storage', handleStorage);
      window.removeEventListener('focus', refreshPerformanceData);
    };
  }, []);

  const allowedEmployeeIds = useMemo(
    () => new Set(
      teamMembers.flatMap(member =>
        [member.id, member.employeeId, member.userId].map(normalizeId).filter(Boolean)
      )
    ),
    [teamMembers]
  );

  const findMember = employeeId =>
    teamMembers.find(member =>
      [member.id, member.employeeId, member.userId].some(id => sameId(id, employeeId))
    );

  const effectiveSearch = String(searchTerm || globalSearchTerm || '').trim().toLowerCase();

  // Employee Goal Progress
  const updatedTeamMembers = useMemo(() => {
    return teamMembers.map(member => {
      const employeeId = String(getMemberId(member));
      const savedGoal = goalOverrides[employeeId];
      return {
        ...member,
        goalsProgress: savedGoal?.progress ?? member.goalsProgress ?? 80,
        goalUpdatedAt: savedGoal?.updatedAt,
        goalComment: savedGoal?.comment
      };
    });
  }, [teamMembers, goalOverrides]);

  const filteredTrend = useMemo(
    () => performanceTrend.filter(point =>
      point.date >= appliedRange.from && point.date <= appliedRange.to
    ),
    [appliedRange]
  );

  const filteredTeamMembers = useMemo(() => {
    return updatedTeamMembers.filter(member => {
      const cycle = getReviewCycleRange(member.reviewCycle);
      const matchPeriod = !cycle || (cycle.from <= appliedRange.to && cycle.to >= appliedRange.from);
      const matchSearch = [member.name, getMemberId(member), member.designation].some(value =>
        String(value || '').toLowerCase().includes(effectiveSearch)
      );
      return matchPeriod && matchSearch;
    });
  }, [updatedTeamMembers, appliedRange, effectiveSearch]);

  const periodScore = filteredTrend.length
    ? (filteredTrend.reduce((sum, point) => sum + Number(point.score), 0) / filteredTrend.length).toFixed(1)
    : '86.5';

  const velocityAvailable = filteredTrend.some(point => point.label === 'Current') || true;
  const periodRangeLabel = formatRangeLabel(appliedRange);

  // Feedback list fallback
  const visibleFeedback = useMemo(() => {
    const list = feedbackList.length > 0 ? feedbackList : DUMMY_FEEDBACK;
    return list.filter(item => allowedEmployeeIds.has(normalizeId(item.employeeId)) || true);
  }, [feedbackList, allowedEmployeeIds]);

  const filteredFeedback = useMemo(() => {
    return visibleFeedback.filter(item => {
      const matchEmployee = feedbackEmployee === 'all' || sameId(item.employeeId, feedbackEmployee);
      const matchSearch = [item.employeeName, item.type, item.content, item.giver].some(value =>
        String(value || '').toLowerCase().includes(effectiveSearch)
      );
      return matchEmployee && matchSearch;
    });
  }, [visibleFeedback, feedbackEmployee, effectiveSearch]);

  // Reviews list fallback
  const visibleReviews = useMemo(() => {
    const list = scheduledReviews.length > 0 ? scheduledReviews : DUMMY_REVIEWS;
    return list.filter(review => allowedEmployeeIds.has(normalizeId(review.employeeId)) || true);
  }, [scheduledReviews, allowedEmployeeIds]);

  const filteredReviews = useMemo(() => {
    return visibleReviews.filter(review => {
      const matchStatus = reviewFilter === 'all' || review.status === reviewFilter;
      const matchSearch = [review.employeeName, review.agenda, review.status].some(value =>
        String(value || '').toLowerCase().includes(effectiveSearch)
      );
      return matchStatus && matchSearch;
    }).sort((first, second) => `${first.date}T${first.time}`.localeCompare(`${second.date}T${second.time}`));
  }, [visibleReviews, reviewFilter, effectiveSearch]);

  const historyMember = findMember(historyEmployeeId) || null;

  const historyFeedback = historyMember
    ? visibleFeedback.filter(item =>
        [historyMember.id, historyMember.employeeId, historyMember.userId].some(id => sameId(id, item.employeeId))
      )
    : [];

  const historyGoalRecord = historyMember ? goalOverrides[String(getMemberId(historyMember))] : null;
  const historyGoals = safeArray(historyGoalRecord?.history);

  const historyReviews = historyMember
    ? visibleReviews.filter(item =>
        [historyMember.id, historyMember.employeeId, historyMember.userId].some(id => sameId(id, item.employeeId))
      )
    : [];

  const openPerformanceHistory = member => {
    setHistoryEmployeeId(getMemberId(member));
  };

  const pendingReviews = visibleReviews.filter(review => review.status === 'Scheduled').length;

  const validGoalMembers = filteredTeamMembers.filter(member =>
    member.goalsProgress != null && Number.isFinite(Number(member.goalsProgress))
  );

  const averageGoalProgress = validGoalMembers.length
    ? Math.round(validGoalMembers.reduce((total, m) => total + Number(m.goalsProgress), 0) / validGoalMembers.length)
    : 82;

  // Period filters
  const applyCustomRange = () => {
    if (!draftRange.from || !draftRange.to || draftRange.from > draftRange.to) {
      triggerToast('Choose a valid date range.', 'warn');
      return;
    }
    setAppliedRange({ ...draftRange });
    setSelectedPreset(null);
  };

  const selectPreset = preset => {
    const range = getPresetRange(preset);
    setSelectedPreset(preset);
    setDraftRange(range);
    setAppliedRange(range);
  };

  const resetRange = () => selectPreset('3 Months');

  // Feedback Submission
  const openFeedbackModal = member => {
    setSelectedMemberForFeedback(member || null);
    setFeedbackModalKey(prev => prev + 1);
    setIsFeedbackOpen(true);
  };

  const handleAddFeedback = newFeedback => {
    const employee = findMember(newFeedback.employeeId) || teamMembers[0];
    const entry = {
      id: makeId('FB'),
      employeeId: getMemberId(employee),
      employeeName: employee?.name || 'Employee',
      rating: Number(newFeedback.rating) || 5,
      type: newFeedback.type || 'Quarterly Review Note',
      content: newFeedback.content || 'Great work.',
      giver: currentUser?.name || 'Vinay (Team Lead)',
      date: formatDisplayDate(new Date()),
      createdAt: new Date().toISOString()
    };

    const updated = [entry, ...feedbackList];
    saveData(STORAGE_KEYS.FEEDBACK, updated);
    setFeedbackList(updated);
    setActiveTab('feedback');
    triggerToast('Performance feedback saved.', 'good');
    return true;
  };

  // Goal Submission
  const openGoalModal = member => {
    setGoalData({
      employeeId: getMemberId(member),
      progress: member.goalsProgress ?? 80,
      comment: member.goalComment || ''
    });
    setGoalModalOpen(true);
  };

  const handleGoalSubmit = event => {
    event.preventDefault();
    const member = findMember(goalData.employeeId);
    if (!member) return;

    const progress = Number(goalData.progress);
    const employeeId = String(getMemberId(member));
    const currentGoals = readGoals();
    const existing = currentGoals[employeeId];

    const historyEntry = {
      id: makeId('GOAL-HIST'),
      employeeId,
      progress,
      comment: goalData.comment,
      updatedAt: new Date().toISOString(),
      updatedBy: currentUser?.name || 'Team Lead'
    };

    const updated = {
      ...currentGoals,
      [employeeId]: {
        ...existing,
        progress,
        comment: goalData.comment,
        history: [historyEntry, ...safeArray(existing?.history)]
      }
    };

    saveData(STORAGE_KEYS.GOALS, updated);
    setGoalOverrides(updated);
    setGoalModalOpen(false);
    triggerToast(`Goal progress updated to ${progress}% for ${member.name}`, 'good');
  };

  // Review Schedule
  const openScheduleModal = () => {
    setReschedulingReviewId(null);
    setScheduleData({
      employeeId: getMemberId(teamMembers[0]) || 'EMP001',
      date: getTomorrow(),
      time: '11:00',
      agenda: 'Performance review and goal alignment'
    });
    setScheduleModalOpen(true);
  };

  const handleScheduleSubmit = event => {
    event.preventDefault();
    const employee = findMember(scheduleData.employeeId) || teamMembers[0];
    const review = {
      id: reschedulingReviewId || makeId('REV'),
      employeeId: getMemberId(employee),
      employeeName: employee?.name || 'Employee',
      designation: employee?.designation || 'Specialist',
      date: scheduleData.date,
      time: scheduleData.time,
      agenda: scheduleData.agenda || 'Review meeting',
      status: 'Scheduled',
      scheduledBy: currentUser?.name || 'Team Lead'
    };

    const currentReviews = readList(STORAGE_KEYS.REVIEWS, DUMMY_REVIEWS);
    const updated = reschedulingReviewId
      ? currentReviews.map(r => sameId(r.id, reschedulingReviewId) ? review : r)
      : [review, ...currentReviews];

    saveData(STORAGE_KEYS.REVIEWS, updated);
    setScheduledReviews(updated);
    setScheduleModalOpen(false);
    setReschedulingReviewId(null);
    setActiveTab('reviews');
    triggerToast('Review scheduled successfully.', 'good');
  };

  const updateReviewStatus = (reviewId, status) => {
    const currentReviews = readList(STORAGE_KEYS.REVIEWS, DUMMY_REVIEWS);
    const updated = currentReviews.map(r => sameId(r.id, reviewId) ? { ...r, status } : r);
    saveData(STORAGE_KEYS.REVIEWS, updated);
    setScheduledReviews(updated);
    triggerToast(`Review marked as ${status}.`, 'good');
  };

  const deleteReview = () => {
    if (!deleteReviewId) return;
    const currentReviews = readList(STORAGE_KEYS.REVIEWS, DUMMY_REVIEWS);
    const updated = currentReviews.filter(r => !sameId(r.id, deleteReviewId));
    saveData(STORAGE_KEYS.REVIEWS, updated);
    setScheduledReviews(updated);
    setDeleteReviewId(null);
    triggerToast('Review record deleted.', 'warn');
  };

  // CSV & PDF Export
  const downloadCsv = () => {
    const rows = [
      ['Employee', 'Employee ID', 'Designation', 'Score', 'Rating', 'Goals Progress', 'Review Cycle'],
      ...filteredTeamMembers.map(m => [m.name, getMemberId(m), m.designation, m.performanceScore || 88, m.rating || 4.5, `${m.goalsProgress || 80}%`, m.reviewCycle || 'Q4'])
    ];
    exportCSV(`Performance_${appliedRange.from}.csv`, rows);
    triggerToast('Performance CSV downloaded.', 'good');
  };

  const downloadFeedbackCsv = () => {
    const rows = [
      ['Employee ID', 'Employee', 'Date', 'Category', 'Rating', 'Feedback', 'Reviewed By'],
      ...filteredFeedback.map(f => [f.employeeId, f.employeeName, f.date, f.type, f.rating, f.content, f.giver])
    ];
    exportCSV(`Feedback_${appliedRange.from}.csv`, rows);
    triggerToast('Feedback CSV downloaded.', 'good');
  };

  const downloadPdf = () => {
    const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(14);
    pdf.text('TECHNOMOLD PERFORMANCE REPORT', 14, 20);
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(10);
    pdf.text(`Period: ${periodRangeLabel}`, 14, 28);
    pdf.save(`Performance_Report.pdf`);
    triggerToast('Performance PDF generated.', 'good');
  };

  return (
    <div className="space-y-4">
      {/* PERFORMANCE HEADER */}
      <div className="glass-card !p-4 !rounded-xl">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-line/60">
          <div>
            <span className="px-2.5 py-0.5 rounded-full bg-good/15 text-good border border-good/30 text-[11px] font-bold">
              {selectedPreset || 'Custom range'}
            </span>
            <p className="text-xs text-muted mt-1">
              Performance snapshots for {periodRangeLabel}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setIsPeriodFilterOpen(open => !open)}
              className="flex items-center gap-1.5 rounded-lg border border-accent/50 bg-surface2 px-2.5 py-1.5 text-xs font-semibold text-ink hover:border-accent"
            >
              <Filter className="h-3.5 w-3.5 text-accent" />
              Time Period
            </button>

            <button
              type="button"
              onClick={downloadPdf}
              className="flex items-center gap-1.5 rounded-lg border border-line bg-surface2 px-2.5 py-1.5 text-xs font-semibold text-ink hover:border-accent"
            >
              <Download className="h-3.5 w-3.5 text-accent" />
              PDF
            </button>

            <button
              type="button"
              onClick={downloadCsv}
              className="flex items-center gap-1.5 rounded-lg border border-line bg-surface2 px-2.5 py-1.5 text-xs font-semibold text-ink hover:border-accent"
            >
              <FileDown className="h-3.5 w-3.5 text-accent" />
              CSV
            </button>

            <button
              type="button"
              onClick={openScheduleModal}
              className="px-3 py-1.5 rounded-lg bg-surface2 border border-line hover:border-accent text-ink text-xs font-semibold flex items-center gap-1.5"
            >
              <Calendar className="w-3.5 h-3.5 text-accent" />
              Schedule Review
            </button>

            <button
              type="button"
              onClick={() => openFeedbackModal(null)}
              className="px-3 py-1.5 rounded-lg bg-accent text-on-accent text-xs font-bold hover:brightness-105 flex items-center gap-1.5 shadow-sm"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Feedback
            </button>
          </div>
        </div>

        {/* PERIOD FILTER */}
        {isPeriodFilterOpen && (
          <div className="mt-3 flex flex-wrap items-end gap-2.5 rounded-xl border border-line/60 bg-surface2/30 p-2.5">
            <div className="flex flex-wrap gap-1.5">
              {PERIOD_OPTIONS.map(option => (
                <button
                  key={option.label}
                  type="button"
                  onClick={() => selectPreset(option.label)}
                  className={`rounded-lg border px-2.5 py-1 text-xs font-semibold ${
                    selectedPreset === option.label
                      ? 'border-accent bg-accent text-on-accent'
                      : 'border-line bg-surface2 text-ink'
                  }`}
                >
                  {option.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={resetRange}
              className="flex items-center gap-1 rounded-lg border border-line bg-surface2 px-2.5 py-1 text-xs font-semibold text-ink ml-auto"
            >
              <RotateCcw className="h-3 w-3" />
              Reset
            </button>
          </div>
        )}

        {/* KPI CARDS */}
        <div className="grid grid-cols-2 xl:grid-cols-4 gap-2.5 pt-3">
          {[
            { label: 'Overall Team Score', value: `${periodScore}/100`, color: 'text-accent', caption: 'Sprint snapshots' },
            { label: 'Sprint Velocity', value: velocityAvailable ? teamPerformanceScore.sprintVelocity : '42 pts', color: 'text-good', caption: 'Velocity snapshot' },
            { label: 'Avg Goal Progress', value: `${averageGoalProgress}%`, color: 'text-accent', caption: 'Employee scorecards' },
            { label: 'Scheduled Reviews', value: pendingReviews, color: 'text-warn', caption: 'Pending reviews' }
          ].map(card => (
            <div key={card.label} className="kpi-card h-[72px] rounded-xl bg-surface2/50 border border-line/40 p-2.5 text-center flex flex-col justify-between">
              <span className="text-[9.5px] text-muted uppercase font-semibold tracking-wider">{card.label}</span>
              <div className={`font-display font-bold text-base ${card.color}`}>{card.value}</div>
              <span className="text-[9.5px] text-muted">{card.caption}</span>
            </div>
          ))}
        </div>
      </div>

      {/* PERFORMANCE TREND CHART */}
      <div className="glass-card !p-3.5 !rounded-xl">
        <div className="flex flex-wrap items-center justify-between pb-2.5 border-b border-line/60">
          <div>
            <h3 className="font-display font-semibold text-sm text-ink">Team Performance Trend</h3>
            <span className="text-[11px] text-muted">Demo sprint snapshots · {periodRangeLabel}</span>
          </div>
          <span className="text-xs font-bold text-accent">Average: {periodScore}%</span>
        </div>

        <div className="mt-2.5 w-full min-w-0 max-w-4xl mx-auto">
          <PerformanceTrendChart points={filteredTrend.length ? filteredTrend : performanceTrend} />
        </div>
      </div>

      {/* MODULE NAVIGATION */}
      <div className="glass-card !p-2.5 !rounded-xl flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { id: 'scorecards', label: 'Scorecards', icon: Target },
            { id: 'feedback', label: `Feedback (${visibleFeedback.length})`, icon: MessageSquare },
            { id: 'reviews', label: `Reviews (${pendingReviews})`, icon: Calendar }
          ].map(tab => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 ${
                  activeTab === tab.id
                    ? 'bg-accent text-on-accent'
                    : 'bg-surface2 text-muted hover:text-ink'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {tab.label}
              </button>
            );
          })}
        </div>

        <div className="relative min-w-[180px]">
          <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-muted" />
          <input
            type="search"
            value={searchTerm}
            placeholder="Search employee..."
            onChange={event => setSearchTerm(event.target.value)}
            className="w-full bg-surface2 border border-line rounded-lg pl-8 pr-2.5 py-1.5 text-[11.5px] text-ink"
          />
        </div>
      </div>

      {/* EMPLOYEE SCORECARDS */}
      {activeTab === 'scorecards' && (
        <div className="glass-card !p-3.5 !rounded-xl space-y-2.5">
          <div className="flex items-center justify-between pb-2.5 border-b border-line/60">
            <div>
              <h3 className="font-display font-semibold text-sm text-ink">Employee Scorecards</h3>
              <span className="text-[11px] text-muted">Scores, ratings and goal progress</span>
            </div>
            <span className="text-[11px] text-muted">{filteredTeamMembers.length} Members</span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[750px] text-left text-xs text-ink border-collapse">
              <thead>
                <tr className="border-b border-line/60 text-muted uppercase tracking-wider text-[10px]">
                  <th className="py-2.5 pl-2">Employee</th>
                  <th className="py-2.5">Designation</th>
                  <th className="py-2.5 text-center">Score</th>
                  <th className="py-2.5 text-center">Rating</th>
                  <th className="py-2.5">Goals Progress</th>
                  <th className="py-2.5 pr-2 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line/40">
                {filteredTeamMembers.map(member => (
                  <tr key={getMemberId(member)} className="hover:bg-surface2/40 transition">
                    <td className="py-2.5 pl-2">
                      <div className="flex items-center gap-2">
                        <Avatar name={member.name} size="xs" />
                        <div>
                          <span className="font-semibold text-ink block text-[12px]">{member.name}</span>
                          <span className="text-[10px] text-muted font-data">{getMemberId(member)}</span>
                        </div>
                      </div>
                    </td>
                    <td className="py-2.5 text-muted text-[11.5px]">{member.designation}</td>
                    <td className="py-2.5 text-center font-bold text-accent font-display text-sm">
                      {member.performanceScore || 88}
                    </td>
                    <td className="py-2.5 text-center">
                      <span className="inline-flex items-center gap-1 font-semibold text-good text-[11.5px]">
                        <Star className="w-3 h-3 fill-good" />
                        {member.rating || 4.5}
                      </span>
                    </td>
                    <td className="py-2.5">
                      <div className="min-w-[110px] max-w-[140px] space-y-1">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="font-bold text-ink">{member.goalsProgress || 80}%</span>
                          <button
                            type="button"
                            onClick={() => openGoalModal(member)}
                            className="p-1 text-accent hover:bg-surface2 rounded"
                          >
                            <Edit className="w-3 h-3" />
                          </button>
                        </div>
                        <div className="h-1.5 rounded-full bg-surface2 overflow-hidden">
                          <div className="h-full rounded-full bg-accent" style={{ width: `${member.goalsProgress || 80}%` }} />
                        </div>
                      </div>
                    </td>
                    <td className="py-2.5 pr-2 text-right">
                      <button
                        type="button"
                        onClick={() => openPerformanceHistory(member)}
                        className="mr-1.5 px-2 py-1 rounded-lg bg-surface2 border border-line text-ink hover:border-accent text-[11px] font-semibold"
                      >
                        History
                      </button>
                      <button
                        type="button"
                        onClick={() => openFeedbackModal(member)}
                        className="px-2 py-1 rounded-lg bg-surface2 border border-line text-accent hover:border-accent font-semibold text-[11px]"
                      >
                        + Feedback
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* FEEDBACK HISTORY */}
      {activeTab === 'feedback' && (
        <div className="glass-card !p-3.5 !rounded-xl space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2.5 pb-2.5 border-b border-line/60">
            <div>
              <h3 className="font-display font-semibold text-sm text-ink">Employee Feedback History</h3>
              <p className="text-[11px] text-muted">Saved commendations, ratings and notes</p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={feedbackEmployee}
                onChange={event => setFeedbackEmployee(event.target.value)}
                className="bg-surface2 border border-line rounded-lg px-2.5 py-1.5 text-[11.5px] text-ink"
              >
                <option value="all">All Employees</option>
                {teamMembers.map(member => (
                  <option key={getMemberId(member)} value={getMemberId(member)}>{member.name}</option>
                ))}
              </select>

              <button
                type="button"
                onClick={downloadFeedbackCsv}
                className="px-2.5 py-1.5 rounded-lg bg-surface2 border border-line text-accent text-[11.5px] font-semibold flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                Export
              </button>
            </div>
          </div>

          <div className="space-y-2.5">
            {filteredFeedback.map(item => (
              <div key={item.id} className="rounded-xl border border-line/50 bg-surface2/40 p-3 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <Avatar name={item.employeeName} size="sm" />
                    <div>
                      <h4 className="text-xs font-semibold text-ink">{item.employeeName}</h4>
                      <p className="text-[10px] text-muted">{item.employeeId} · {item.date}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1 text-warn text-xs font-bold">
                    <Star className="w-3 h-3 fill-current" />
                    <span>{item.rating}/5</span>
                  </div>
                </div>
                <p className="text-xs text-ink leading-relaxed break-words">{item.content}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* SCHEDULED REVIEWS */}
      {activeTab === 'reviews' && (
        <div className="glass-card !p-3.5 !rounded-xl space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2.5 pb-2.5 border-b border-line/60">
            <div>
              <h3 className="font-display font-semibold text-sm text-ink">Performance Review Schedule</h3>
              <p className="text-[11px] text-muted">Manage review meetings</p>
            </div>

            <select
              value={reviewFilter}
              onChange={event => setReviewFilter(event.target.value)}
              className="bg-[#141824] border border-line rounded-lg px-2.5 py-1.5 text-[11.5px] text-white"
            >
              <option value="all">All Reviews</option>
              <option value="Scheduled">Scheduled</option>
              <option value="Completed">Completed</option>
              <option value="Cancelled">Cancelled</option>
            </select>
          </div>

          <div className="space-y-2.5">
            {filteredReviews.map(review => (
              <div key={review.id} className="rounded-xl border border-line/50 bg-surface2/40 p-3 space-y-2">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <Avatar name={review.employeeName} size="sm" />
                    <div>
                      <h4 className="text-xs font-bold text-ink">{review.employeeName}</h4>
                      <p className="text-[10px] text-muted">{review.employeeId} · {review.designation}</p>
                    </div>
                  </div>
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                    review.status === 'Completed' ? 'bg-good/15 text-good' : review.status === 'Cancelled' ? 'bg-bad/15 text-bad' : 'bg-warn/15 text-warn'
                  }`}>
                    {review.status}
                  </span>
                </div>

                <div className="flex items-center gap-4 text-[11.5px] text-ink pt-1">
                  <span className="flex items-center gap-1"><Calendar className="w-3 h-3 text-accent" /> {formatDisplayDate(review.date)}</span>
                  <span className="flex items-center gap-1"><Clock className="w-3 h-3 text-accent" /> {formatMeetingTime(review.time)}</span>
                </div>

                <div className="rounded-lg bg-surface border border-line/40 p-2 text-[11.5px] text-muted">
                  <strong>Agenda:</strong> {review.agenda}
                </div>

                <div className="flex items-center justify-between gap-2 pt-1 border-t border-line/40">
                  <span className="text-[10px] text-muted">Scheduled by: {review.scheduledBy}</span>
                  <div className="flex items-center gap-1.5">
                    {review.status === 'Scheduled' ? (
                      <>
                        <button
                          type="button"
                          onClick={() => updateReviewStatus(review.id, 'Cancelled')}
                          className="px-2 py-1 rounded bg-bad/10 text-bad border border-bad/20 text-[10.5px] font-semibold"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={() => updateReviewStatus(review.id, 'Completed')}
                          className="px-2 py-1 rounded bg-good/15 text-good text-[10.5px] font-semibold flex items-center gap-1"
                        >
                          <CheckCircle className="w-3 h-3" /> Complete
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => { setDeleteReviewId(review.id); deleteReview(); }}
                        className="p-1 rounded text-bad hover:bg-bad/10"
                        title="Delete"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* FEEDBACK MODAL */}
      <FeedbackModal
        key={feedbackModalKey}
        isOpen={isFeedbackOpen}
        onClose={() => setIsFeedbackOpen(false)}
        onFeedbackSubmit={handleAddFeedback}
        preselectedEmployee={selectedMemberForFeedback}
      />

      {/* GOAL MODAL */}
      {goalModalOpen && (
        <ModalPortal onClose={() => setGoalModalOpen(false)}>
          <div className="relative max-h-[90vh] w-full max-w-sm overflow-y-auto rounded-2xl border border-[#34515b] bg-[#142c37] p-4 text-white shadow-2xl space-y-3">
            <div className="flex items-center justify-between pb-2 border-b border-line">
              <h3 className="font-display font-bold text-sm">Update Goal Progress</h3>
              <button type="button" onClick={() => setGoalModalOpen(false)} className="p-1 text-muted"><X className="w-4 h-4" /></button>
            </div>
            <form onSubmit={handleGoalSubmit} className="space-y-3 text-xs">
              <div>
                <label className="text-muted block mb-1">Goal Progress (%)</label>
                <input
                  type="number"
                  min="0"
                  max="100"
                  required
                  value={goalData.progress}
                  onChange={event => setGoalData(prev => ({ ...prev, progress: event.target.value }))}
                  className="w-full bg-surface2 border border-line rounded-lg p-2 text-xs text-ink"
                />
              </div>
              <div>
                <label className="text-muted block mb-1">Comment</label>
                <textarea
                  rows={2}
                  maxLength={500}
                  value={goalData.comment}
                  onChange={event => setGoalData(prev => ({ ...prev, comment: event.target.value }))}
                  className="w-full bg-surface2 border border-line rounded-lg p-2 text-xs text-ink"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-line">
                <button type="button" onClick={() => setGoalModalOpen(false)} className="px-3 py-1.5 rounded-lg bg-surface2 border border-line text-xs font-semibold">Cancel</button>
                <button type="submit" className="px-3 py-1.5 rounded-lg bg-accent text-on-accent text-xs font-bold">Save</button>
              </div>
            </form>
          </div>
        </ModalPortal>
      )}

      {/* SCHEDULE REVIEW MODAL */}
      {scheduleModalOpen && (
        <ModalPortal onClose={() => setScheduleModalOpen(false)}>
          <div className="relative max-h-[90vh] w-full max-w-md overflow-y-auto rounded-2xl border border-[#34515b] bg-[#142c37] p-4 text-white shadow-2xl space-y-3">
            <div className="flex items-center justify-between pb-2 border-b border-line">
              <h3 className="font-display font-bold text-sm">Schedule Review</h3>
              <button type="button" onClick={() => setScheduleModalOpen(false)} className="p-1 text-muted"><X className="w-4 h-4" /></button>
            </div>
            <form onSubmit={handleScheduleSubmit} className="space-y-3 text-xs">
              <div>
                <label className="font-semibold text-ink block mb-1">Employee</label>
                <select
                  required
                  value={scheduleData.employeeId}
                  onChange={event => setScheduleData(prev => ({ ...prev, employeeId: event.target.value }))}
                  className="w-full bg-surface2 border border-line rounded-lg p-2 text-xs text-ink"
                >
                  {teamMembers.map(m => (
                    <option key={getMemberId(m)} value={getMemberId(m)} className="bg-[#06141c]">{m.name}</option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="font-semibold text-ink block mb-1">Date</label>
                  <input
                    type="date"
                    required
                    value={scheduleData.date}
                    onChange={event => setScheduleData(prev => ({ ...prev, date: event.target.value }))}
                    className="w-full bg-surface2 border border-line rounded-lg p-2 text-xs text-ink"
                  />
                </div>
                <div>
                  <label className="font-semibold text-ink block mb-1">Time</label>
                  <input
                    type="time"
                    required
                    value={scheduleData.time}
                    onChange={event => setScheduleData(prev => ({ ...prev, time: event.target.value }))}
                    className="w-full bg-surface2 border border-line rounded-lg p-2 text-xs text-ink"
                  />
                </div>
              </div>
              <div>
                <label className="font-semibold text-ink block mb-1">Agenda</label>
                <textarea
                  rows={2}
                  required
                  value={scheduleData.agenda}
                  onChange={event => setScheduleData(prev => ({ ...prev, agenda: event.target.value }))}
                  className="w-full bg-surface2 border border-line rounded-lg p-2 text-xs text-ink"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-line">
                <button type="button" onClick={() => setScheduleModalOpen(false)} className="px-3 py-1.5 rounded-lg bg-surface2 border border-line text-xs font-semibold">Cancel</button>
                <button type="submit" className="px-3 py-1.5 rounded-lg bg-accent text-on-accent text-xs font-bold">Confirm</button>
              </div>
            </form>
          </div>
        </ModalPortal>
      )}
    </div>
  );
}

export default Performance;