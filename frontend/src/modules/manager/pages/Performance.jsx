import React, { useState, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { apiClient, hasBackendSession } from '../../../api/index.js';
import { subscribeLiveSync } from '../../../services/liveSync.js';
import Card from '../components/Card';
import Kpi from '../components/Kpi';
import Drawer from '../components/Drawer';
import Avatar from '../components/Avatar';
import StatusPill from '../components/StatusPill';
import Tag from '../components/Tag';
import Progress from '../components/Progress';
import FormField from '../components/FormField';
import Select from '../components/Select';
import Textarea from '../components/Textarea';
import RatingPills from '../components/RatingPills';
import PersonSelect from '../components/PersonSelect';
import SearchEmployeeSelect from '../components/SearchEmployeeSelect';
import {
  companyObjectives,
  initialGoals,
  evaluationCycleInfo,
  competenciesConfig,
  teamEvaluationStatuses,
  feedbackTimeline,
  employeePerformanceHistory,
} from '../data/performance';
import {
  Target,
  BarChart3,
  Award,
  MessageSquare,
  History,
  Plus,
  Check,
  X,
  Edit2,
  Trash2,
  AlertCircle,
  Clock,
  ArrowRight,
  TrendingUp,
  Star,
  Users,
  ShieldCheck,
} from 'lucide-react';

const TABS = [
  { id: 'goals', label: 'Goals', icon: Target },
  { id: 'kpis', label: 'KPIs', icon: BarChart3 },
  { id: 'evaluation', label: 'Evaluation', icon: Award },
  { id: 'feedback', label: 'Feedback', icon: MessageSquare },
  { id: 'history', label: 'History', icon: History },
];

export default function Performance({ employees = [], onTriggerToast }) {
  const [searchParams, setSearchParams] = useSearchParams();
  // Sync tab with URL
  const [activeTab, setActiveTab] = useState(() => searchParams.get('tab') || 'goals');

  const [selectedPerson, setSelectedPerson] = useState('all');
  const [selectedRoleTier, setSelectedRoleTier] = useState('HR');

  useEffect(() => {
    const urlTab = searchParams.get('tab');
    if (urlTab && urlTab !== activeTab) {
      setActiveTab(urlTab);
    }
  }, [searchParams]);

  useEffect(() => {
    if (searchParams.get('tab') !== activeTab) {
      const next = new URLSearchParams(searchParams);
      next.set('tab', activeTab);
      setSearchParams(next, { replace: true });
    }
  }, [activeTab, searchParams, setSearchParams]);

  // Goals State
  const backend = hasBackendSession();
  const [goals, setGoals] = useState(() => (backend ? [] : initialGoals));

  useEffect(() => {
    let active = true;
    const syncPerformance = () => {
      if (!hasBackendSession()) return Promise.resolve();
      return apiClient
        .get('/v1/performance')
        .then((res) => {
          if (!active || !Array.isArray(res?.data)) return;
          const dbGoals = res.data.flatMap((r) =>
            Array.isArray(r.goals)
              ? r.goals.map((g) => ({
                  ...g,
                  employeeId: g.employeeId || r.employeeId,
                  employeeName: g.employeeName || r.employeeName || r.employeeId,
                }))
              : []
          );
          const dbFeedbacks = res.data.flatMap((r) =>
            Array.isArray(r.feedback)
              ? r.feedback.map((f, idx) => ({
                  id: f.id || `${r.id}-fb-${idx}`,
                  recipientId: r.employeeId,
                  recipientName: r.employeeName || r.employeeId,
                  type: f.type || 'Appreciation',
                  message: f.comment || f.message || '',
                  createdAt: f.createdAt || r.createdAt || '',
                }))
              : []
          );
          setGoals(dbGoals);
          setFeedbacks(dbFeedbacks);
          setEvalStatuses(
            res.data.map((r) => ({
              employeeId: r.employeeId,
              name: r.employeeName || r.employeeId,
              status: r.status || 'Completed',
              score: Number(r.overallScore || 0),
              rating: r.rating || '-',
              cycle: r.cycle || '',
            }))
          );
        })
        .catch(() => {});
    };

    syncPerformance();
    const unsub = subscribeLiveSync(['performance', 'state'], syncPerformance);
    return () => {
      active = false;
      unsub();
    };
  }, []);
  const [groupBy, setGroupBy] = useState('person'); // 'person' | 'objective'
  const [isGoalDrawerOpen, setIsGoalDrawerOpen] = useState(false);
  const [editingGoal, setEditingGoal] = useState(null);

  // New Goal Form State
  const [goalForm, setGoalForm] = useState({
    employeeId: employees[0]?.id || 'EMP-001',
    title: '',
    description: '',
    keyResults: [{ text: '', target: '100', unit: '%' }],
    weight: 25,
    startDate: '1 Oct 2026',
    dueDate: '31 Dec 2026',
    priority: 'High',
    alignment: companyObjectives[0]?.id || 'OBJ-1',
  });
  const [goalErrors, setGoalErrors] = useState({});

  // KPIs State
  const [kpiList, setKpiList] = useState([]);
  const [kpiPeriods, setKpiPeriods] = useState([]);
  const [kpiLoading, setKpiLoading] = useState(backend);
  const [kpiError, setKpiError] = useState('');
  const [kpiRefresh, setKpiRefresh] = useState(0);
  const [kpiSearch, setKpiSearch] = useState('');
  const [kpiFilters, setKpiFilters] = useState({
    employeeId: '',
    department: '',
    status: '',
    evaluationPeriod: '',
  });
  const [isKpiEditorOpen, setIsKpiEditorOpen] = useState(false);
  const [editingKpi, setEditingKpi] = useState(null);
  const [kpiForm, setKpiForm] = useState({
    employeeId: '',
    name: '',
    description: '',
    targetValue: '',
    actualValue: '0',
    unit: '',
    evaluationPeriod: '',
    dueDate: '',
  });
  const [kpiEmployees, setKpiEmployees] = useState([]);
  const [kpiEmployeesLoading, setKpiEmployeesLoading] = useState(false);
  const [kpiEmployeesError, setKpiEmployeesError] = useState('');
  const [kpiEmployeesRetry, setKpiEmployeesRetry] = useState(0);
  const [kpiSaving, setKpiSaving] = useState(false);
  const [kpiEditorError, setKpiEditorError] = useState('');

  useEffect(() => {
    let active = true;
    if (!backend) {
      setKpiList([]);
      setKpiPeriods([]);
      setKpiLoading(false);
      setKpiError('');
      return () => {
        active = false;
      };
    }

    const syncKpis = () => {
      const params = new URLSearchParams();
      if (kpiFilters.employeeId) params.set('employeeId', kpiFilters.employeeId);
      if (kpiFilters.department) params.set('department', kpiFilters.department);
      if (kpiFilters.status) params.set('statusFilter', kpiFilters.status);
      if (kpiFilters.evaluationPeriod) params.set('evaluationPeriod', kpiFilters.evaluationPeriod);
      if (kpiSearch.trim()) params.set('search', kpiSearch.trim());
      const query = params.toString();
      setKpiLoading(true);
      setKpiError('');
      return apiClient
        .get(`/v1/performance/kpis${query ? `?${query}` : ''}`)
        .then((res) => {
          if (!active) return;
          if (!Array.isArray(res?.data)) {
            throw new Error('The KPI service returned an invalid response.');
          }
          setKpiList(res.data);
          setKpiPeriods(Array.isArray(res.periods) ? res.periods : []);
        })
        .catch((error) => {
          if (active) setKpiError(error?.message || 'Could not load KPI records.');
        })
        .finally(() => {
          if (active) setKpiLoading(false);
        });
    };

    syncKpis();
    const unsubscribe = subscribeLiveSync(['performance', 'state'], syncKpis);
    return () => {
      active = false;
      unsubscribe();
    };
  }, [backend, kpiFilters, kpiRefresh, kpiSearch]);

  useEffect(() => {
    if (!backend) return undefined;
    let active = true;
    setKpiEmployees([]);
    setKpiEmployeesError('');
    setKpiEmployeesLoading(true);
    apiClient
      .get('/v1/employees?taskAssignees=true')
      .then((res) => {
        if (!active) return;
        if (!Array.isArray(res?.data)) {
          throw new Error('The employee directory returned an invalid response.');
        }
        setKpiEmployees(res.data);
        if (!res.data.length) {
          setKpiEmployeesError('No eligible employees are available in your authorized scope.');
        }
      })
      .catch((error) => {
        if (active) setKpiEmployeesError(error?.message || 'Could not load eligible employees.');
      })
      .finally(() => {
        if (active) setKpiEmployeesLoading(false);
      });
    return () => {
      active = false;
    };
  }, [backend, kpiEmployeesRetry]);

  const openNewKpiEditor = () => {
    setEditingKpi(null);
    setKpiEditorError('');
    setKpiForm({
      employeeId: '',
      name: '',
      description: '',
      targetValue: '',
      actualValue: '0',
      unit: '',
      evaluationPeriod: '',
      dueDate: '',
    });
    setIsKpiEditorOpen(true);
  };

  const openEditKpiEditor = (kpi) => {
    setEditingKpi(kpi);
    setKpiEditorError('');
    setKpiForm({
      employeeId: kpi.employeeId,
      name: kpi.name,
      description: kpi.description || '',
      targetValue: String(kpi.targetValue),
      actualValue: String(kpi.actualValue),
      unit: kpi.unit || '',
      evaluationPeriod: kpi.evaluationPeriod,
      dueDate: kpi.dueDate,
    });
    setIsKpiEditorOpen(true);
  };

  const handleSaveKpi = async (event) => {
    event?.preventDefault();
    if (!backend || kpiSaving) return;
    setKpiEditorError('');
    setKpiSaving(true);
    const payload = {
      ...(editingKpi ? {} : { employeeId: kpiForm.employeeId }),
      name: kpiForm.name.trim(),
      description: kpiForm.description.trim() || null,
      targetValue: Number(kpiForm.targetValue),
      actualValue: Number(kpiForm.actualValue),
      unit: kpiForm.unit.trim(),
      evaluationPeriod: kpiForm.evaluationPeriod.trim(),
      dueDate: kpiForm.dueDate,
    };
    try {
      const response = editingKpi
        ? await apiClient.patch(`/v1/performance/kpis/${encodeURIComponent(editingKpi.id)}`, payload)
        : await apiClient.post('/v1/performance/kpis', payload);
      if (!response?.data?.id) throw new Error('The KPI record was not saved by the backend.');
      setIsKpiEditorOpen(false);
      setKpiRefresh((value) => value + 1);
      notify(editingKpi ? 'KPI updated successfully.' : 'KPI created and assigned successfully.');
    } catch (error) {
      setKpiEditorError(error?.message || 'Could not save the KPI record.');
    } finally {
      setKpiSaving(false);
    }
  };

  // Evaluation State
  const [evalStatuses, setEvalStatuses] = useState(() => (backend ? [] : teamEvaluationStatuses));
  const [evaluatingPerson, setEvaluatingPerson] = useState(null); // active employee for full-width evaluation panel
  const [evalForm, setEvalForm] = useState({
    ratings: {
      delivery: 4,
      quality: 4,
      ownership: 4,
      collaboration: 4,
      communication: 4,
      learning: 4,
    },
    strengths: '',
    improvement: '',
    promotionReadiness: 'In 6 months',
  });

  // Feedback State
  const [feedbacks, setFeedbacks] = useState(() => (backend ? [] : feedbackTimeline));
  const [feedbackType, setFeedbackType] = useState('Appreciation');
  const [feedbackVisibility, setFeedbackVisibility] = useState('Visible to employee');
  const [feedbackMessage, setFeedbackMessage] = useState('');
  const [feedbackRecipient, setFeedbackRecipient] = useState(employees[0]?.id || 'EMP-001');
  const [feedbackTags, setFeedbackTags] = useState(['Delivery']);

  // History State
  const [historyTargetId, setHistoryTargetId] = useState(employees[0]?.id || 'EMP-001');
  const [viewingPastReview, setViewingPastReview] = useState(null);

  // Helper for Toast with Undo
  const notify = (msg, undoFn) => {
    if (onTriggerToast) onTriggerToast(msg, undoFn);
  };

  // ----------------- GOALS LOGIC -----------------
  const filteredGoals = goals.filter((g) => {
    if (selectedPerson !== 'all' && g.employeeId !== selectedPerson) return false;
    return true;
  });
  const goalOnTrackCount = goals.filter((goal) => String(goal.status || '').toLowerCase().includes('track')).length;
  const averageGoalProgress = goals.length
    ? Math.round(goals.reduce((total, goal) => total + Number(goal.progress || 0), 0) / goals.length)
    : 0;
  const kpisOnTrackCount = kpiList.filter((item) => item.status === 'Achieved' || item.status === 'In Progress').length;
  const reviewsPending = evalStatuses.filter(
    (review) => !['completed', 'approved'].includes(String(review.status || '').toLowerCase())
  ).length;

  // Calculate live weight sum for target employee
  const currentWeightSum = goals
    .filter((g) => g.employeeId === goalForm.employeeId)
    .reduce((acc, curr) => acc + (curr.weight || 0), 0);

  const handleSaveGoal = (isDraft = false) => {
    const errs = {};
    if (!goalForm.title.trim()) errs.title = 'Goal title is required';
    if (!goalForm.weight || goalForm.weight <= 0) errs.weight = 'Weight % must be positive';

    const empGoals = goals.filter((g) => g.employeeId === goalForm.employeeId);
    const existingWeight = empGoals.reduce((sum, g) => sum + g.weight, 0);
    const newTotal = existingWeight + Number(goalForm.weight);

    if (!isDraft && newTotal > 100) {
      errs.weight = `Total weight for employee would be ${newTotal}% (must not exceed 100%)`;
    }

    if (Object.keys(errs).length > 0) {
      setGoalErrors(errs);
      return;
    }

    const emp = employees.find((e) => e.id === goalForm.employeeId);
    const obj = companyObjectives.find((o) => o.id === goalForm.alignment);

    const newGoalObj = {
      id: `GOAL-${Date.now()}`,
      employeeId: goalForm.employeeId,
      employeeName: emp ? emp.name : 'Team Member',
      avatar: emp?.avatar || emp?.name?.slice(0, 2).toUpperCase() || 'EM',
      title: goalForm.title,
      description: goalForm.description,
      objectiveId: goalForm.alignment,
      objectiveTitle: obj?.title || 'Company Objective',
      type: 'Individual',
      keyResultsCount: goalForm.keyResults.length,
      weight: Number(goalForm.weight),
      progress: isDraft ? 0 : 10,
      status: 'On track',
      dueDate: goalForm.dueDate,
      startDate: goalForm.startDate,
      priority: goalForm.priority,
      needsApproval: false,
    };

    const prevGoals = [...goals];
    setGoals([newGoalObj, ...goals]);
    setIsGoalDrawerOpen(false);
    setGoalForm({
      employeeId: employees[0]?.id || 'EMP-001',
      title: '',
      description: '',
      keyResults: [{ text: '', target: '100', unit: '%' }],
      weight: 25,
      startDate: '1 Oct 2026',
      dueDate: '31 Dec 2026',
      priority: 'High',
      alignment: companyObjectives[0]?.id || 'OBJ-1',
    });
    setGoalErrors({});

    notify(
      isDraft ? 'Goal saved as draft' : `Goal assigned to ${newGoalObj.employeeName}`,
      () => setGoals(prevGoals)
    );
  };

  const handleDeleteGoal = (goalId) => {
    const prev = [...goals];
    const target = goals.find((g) => g.id === goalId);
    setGoals(goals.filter((g) => g.id !== goalId));
    notify(`Deleted goal: ${target?.title}`, () => setGoals(prev));
  };

  const handleApproveGoal = (goalId) => {
    const prev = [...goals];
    setGoals(
      goals.map((g) =>
        g.id === goalId ? { ...g, needsApproval: false, status: 'On track' } : g
      )
    );
    notify('Employee goal approved', () => setGoals(prev));
  };

  // ----------------- EVALUATION LOGIC -----------------
  const computeOverallRating = () => {
    let totalScore = 0;
    let totalWeight = 0;
    competenciesConfig.forEach((c) => {
      const rating = evalForm.ratings[c.id] || 3;
      totalScore += rating * c.weight;
      totalWeight += c.weight;
    });
    return (totalScore / totalWeight).toFixed(1);
  };

  const getRatingLabel = (score) => {
    const num = parseFloat(score);
    if (num >= 4.5) return 'Outstanding';
    if (num >= 4.0) return 'Exceeds expectations';
    if (num >= 3.0) return 'Meets expectations';
    return 'Needs improvement';
  };

  const handleSubmitEvaluation = () => {
    if (!evaluatingPerson) return;
    const score = computeOverallRating();
    const prev = [...evalStatuses];
    setEvalStatuses(
      evalStatuses.map((s) =>
        s.id === evaluatingPerson.id
          ? { ...s, status: 'Submitted', rating: parseFloat(score) }
          : s
      )
    );
    notify(
      `Evaluation submitted for ${evaluatingPerson.name} (${score} · ${getRatingLabel(score)})`,
      () => setEvalStatuses(prev)
    );
    setEvaluatingPerson(null);
  };

  // ----------------- FEEDBACK LOGIC -----------------
  const handleSendFeedback = () => {
    if (!feedbackMessage.trim()) return;
    const recipient = employees.find((e) => e.id === feedbackRecipient);
    const newFb = {
      id: `FB-${Date.now()}`,
      employeeId: feedbackRecipient,
      employeeName: recipient ? recipient.name : 'Team Member',
      avatar: recipient?.avatar || recipient?.name?.slice(0, 2).toUpperCase() || 'TM',
      type: feedbackType,
      message: feedbackMessage,
      date: '6 Nov 2026',
      visibility: feedbackVisibility,
      tags: feedbackTags,
    };
    const prev = [...feedbacks];
    setFeedbacks([newFb, ...feedbacks]);
    setFeedbackMessage('');
    notify(`Feedback delivered to ${newFb.employeeName}`, () => setFeedbacks(prev));
  };

  return (
    <div className="flex flex-col gap-3 w-full">
      {/* Controls Strip with Subtitle and Person Selector */}
      <div className="flex items-center justify-end flex-wrap gap-3">
        <div className="flex items-center gap-3">
          <PersonSelect
            employees={employees}
            selectedPerson={selectedPerson}
            onChange={setSelectedPerson}
            label="Filter team:"
          />
        </div>
      </div>

      {/* Team-wide Summary Strip (KPI tiles) */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3.5">
        <Kpi
          label="Team Goal Completion"
          value={`${averageGoalProgress}%`}
          change={`${goals.length} goal${goals.length === 1 ? '' : 's'}`}
          sublabel={`${goalOnTrackCount} of ${goals.length} on track`}
          trend={averageGoalProgress >= 75 ? 'up' : 'neutral'}
        />
        <Kpi
          label="KPIs on Track"
          value={`${kpisOnTrackCount} of ${kpiList.length}`}
          change={`${kpiList.filter((item) => item.status === 'Overdue').length} overdue`}
          sublabel={`${kpiList.length} KPI record${kpiList.length === 1 ? '' : 's'}`}
          trend="neutral"
        />
        <Kpi
          label="Reviews Pending"
          value={reviewsPending}
          change={`${evalStatuses.length} review record${evalStatuses.length === 1 ? '' : 's'}`}
          sublabel={`${Math.max(0, evalStatuses.length - reviewsPending)} completed`}
          trend="warn"
        />
        <Kpi
          label="Feedback Given"
          value={feedbacks.length}
          change="Feedback records"
          sublabel={`${feedbacks.length} total`}
          trend="neutral"
        />
      </div>

      {/* Role Tier Performance Overview (HRs · Team Leads · Employees) */}
      <Card
        title="Performance Under Manager · HRs, Team Leads & Employees"
        headerAction={
          <div className="flex items-center gap-1.5 flex-wrap">
            {[
              { id: 'HR', label: 'HRs' },
              { id: 'Team Lead', label: 'Team Leads' },
              { id: 'Employee', label: 'Employees' },
            ].map((t) => {
              const count = employees.filter((e) => e.orgRole === t.id).length;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setSelectedRoleTier(t.id)}
                  className={`px-3 py-1 rounded-full text-[11.5px] font-semibold transition-all border cursor-pointer ${
                    selectedRoleTier === t.id
                      ? 'bg-accent text-on-accent border-accent'
                      : 'bg-surface2 text-muted border-line hover:text-ink'
                  }`}
                >
                  {t.label} ({count})
                </button>
              );
            })}
          </div>
        }
      >
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {employees
            .filter((e) => e.orgRole === selectedRoleTier)
            .map((emp) => {
              const employeeGoals = goals.filter((goal) => goal.employeeId === emp.id);
              const goalProgress = employeeGoals.length
                ? Math.round(employeeGoals.reduce((total, goal) => total + Number(goal.progress || 0), 0) / employeeGoals.length)
                : 0;
              const employeeReview = evalStatuses.find((review) => review.employeeId === emp.id);
              return (
                <div
                  key={emp.id}
                  className="p-3 rounded-xl bg-surface2/40 border border-line hover:border-accent/60 transition-colors flex flex-col gap-2"
                >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Avatar name={emp.name} size={32} />
                    <div className="flex flex-col min-w-0">
                      <span className="font-bold text-[13px] text-ink truncate">
                        {emp.name}
                      </span>
                      <span className="text-[11px] text-muted truncate">
                        {emp.role}
                      </span>
                    </div>
                  </div>
                  <span className="px-2 py-0.5 rounded-full bg-surface border border-line text-[11px] font-mono font-bold text-accent flex items-center gap-1 shrink-0">
                    <Star size={11} className="fill-accent text-accent" />
                    <span>{emp.performanceRating || employeeReview?.rating || '—'}</span>
                  </span>
                </div>

                <div className="flex flex-col gap-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-muted">OKR Progress</span>
                    <span className="font-mono font-bold text-ink">{goalProgress}%</span>
                  </div>
                  <Progress
                    value={goalProgress}
                    max={100}
                    variant={goalProgress < 75 ? 'warn' : 'normal'}
                    height={5}
                  />
                </div>

                <div className="flex items-center justify-between text-[10.5px] text-muted pt-1 border-t border-line/40">
                  <span>Last 1:1: {emp.last1on1 || '—'}</span>
                  <span className="font-mono">{emp.reporting} report</span>
                </div>
                </div>
              );
            })}
        </div>
      </Card>

      {/* Tab bar (pills) */}
      <div
        role="tablist"
        aria-label="Performance sections"
        className="flex items-center gap-2 border-b border-line/40 pb-2 overflow-x-auto"
      >
        {TABS.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              role="tab"
              aria-selected={isActive}
              onClick={() => setActiveTab(tab.id)}
              className={`flex items-center gap-2 px-4 py-2 rounded-xl text-[13px] font-semibold transition-all select-none whitespace-nowrap border ${
                isActive
                  ? 'bg-accent text-on-accent border-accent shadow-sm'
                  : 'bg-surface2 text-muted border-line hover:text-ink hover:border-line/80'
              }`}
            >
              <Icon size={15} strokeWidth={1.8} />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* ======================================================== */}
      {/* 4.1 SUBVIEW: GOALS */}
      {/* ======================================================== */}
      {activeTab === 'goals' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Card
            id="goals"
            title="Team & Employee Goals"
            className="col-span-1 md:col-span-2"
            headerAction={
              <div className="flex items-center gap-2">
                {/* Group by toggle */}
                <div className="flex items-center bg-surface2 rounded-lg p-0.5 border border-line text-[11px] font-semibold">
                  <button
                    type="button"
                    onClick={() => setGroupBy('person')}
                    className={`px-2 py-1 rounded-md transition-colors ${
                      groupBy === 'person' ? 'bg-accent text-on-accent' : 'text-muted'
                    }`}
                  >
                    By Person
                  </button>
                  <button
                    type="button"
                    onClick={() => setGroupBy('objective')}
                    className={`px-2 py-1 rounded-md transition-colors ${
                      groupBy === 'objective' ? 'bg-accent text-on-accent' : 'text-muted'
                    }`}
                  >
                    By Objective
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => setIsGoalDrawerOpen(true)}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-accent text-on-accent text-[12px] font-bold shadow-sm hover:opacity-90 transition-opacity"
                >
                  <Plus size={14} strokeWidth={2.4} />
                  <span>Set new goal</span>
                </button>
              </div>
            }
          >
            <div className="flex flex-col gap-3">
              {filteredGoals.length === 0 ? (
                <div className="py-12 text-center text-muted text-[13px]">
                  No goals match the selected filters.
                </div>
              ) : (
                filteredGoals.map((goal) => (
                  <div
                    key={goal.id}
                    className="p-4 rounded-xl bg-surface2/40 border border-line hover:border-line/80 transition-all flex flex-col md:flex-row md:items-center justify-between gap-4"
                  >
                    <div className="flex items-start gap-3 flex-1 min-w-0">
                      <Avatar name={goal.employeeName} size={34} />
                      <div className="flex flex-col min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h4 className="font-display font-bold text-[13.5px] text-ink leading-tight truncate">
                            {goal.title}
                          </h4>
                          <Tag variant="default">{goal.type}</Tag>
                          <span className="text-[11px] text-muted font-mono">
                            Weight: {goal.weight}%
                          </span>
                          {goal.needsApproval && (
                            <span className="px-2 py-0.5 rounded-full text-[10.5px] font-bold bg-warn/20 text-warn border border-warn/40">
                              Needs your approval
                            </span>
                          )}
                        </div>

                        <p className="text-[11.5px] text-muted mt-1 line-clamp-1">
                          Aligned to:{' '}
                          <span className="text-ink/80 font-medium">{goal.objectiveTitle}</span>
                        </p>

                        <div className="flex items-center gap-4 mt-2 text-[11px] text-muted">
                          <span>
                            {goal.keyResultsCount} key result{goal.keyResultsCount > 1 ? 's' : ''}
                          </span>
                          <span>Due: {goal.dueDate}</span>
                          <span className="font-mono text-ink font-semibold">
                            Progress: {goal.progress}%
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Right side: Progress Bar & Status & Actions */}
                    <div className="flex items-center gap-4 shrink-0">
                      <div className="w-28 flex flex-col gap-1">
                        <div className="w-full h-2 rounded-full bg-surface2 overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all duration-300 ${
                              goal.status === 'Behind'
                                ? 'bg-bad'
                                : goal.status === 'At risk'
                                ? 'bg-warn'
                                : 'bg-accent'
                            }`}
                            style={{ width: `${goal.progress}%` }}
                          />
                        </div>
                        <StatusPill
                          status={
                            goal.status === 'On track'
                              ? 'good'
                              : goal.status === 'At risk'
                              ? 'warn'
                              : goal.status === 'Completed'
                              ? 'good'
                              : 'bad'
                          }
                          label={goal.status}
                          className="self-start text-[10.5px]"
                        />
                      </div>

                      {/* Actions */}
                      <div className="flex items-center gap-1.5">
                        {goal.needsApproval ? (
                          <>
                            <button
                              type="button"
                              onClick={() => handleApproveGoal(goal.id)}
                              className="px-2.5 py-1 text-[11px] font-bold rounded-lg bg-accent text-on-accent flex items-center gap-1"
                              title="Approve employee goal"
                            >
                              <Check size={12} strokeWidth={2.4} />
                              <span>Approve</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => notify('Requested changes from employee')}
                              className="px-2.5 py-1 text-[11px] font-semibold rounded-lg bg-surface2 text-muted border border-line"
                            >
                              Request changes
                            </button>
                          </>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => notify(`Goal marked complete: ${goal.title}`)}
                              className="p-1.5 rounded-lg text-muted hover:text-good hover:bg-surface2 transition-colors"
                              title="Mark complete"
                            >
                              <Check size={14} strokeWidth={2} />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteGoal(goal.id)}
                              className="p-1.5 rounded-lg text-muted hover:text-bad hover:bg-surface2 transition-colors"
                              title="Delete goal"
                            >
                              <Trash2 size={14} strokeWidth={1.8} />
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </Card>
        </div>
      )}

      {/* ======================================================== */}
      {/* 4.2 SUBVIEW: KPIS */}
      {/* ======================================================== */}
      {activeTab === 'kpis' && (
        <div className="flex flex-col gap-3">
          <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-5 gap-3">
            {[
              { label: 'Total KPIs', value: kpiList.length },
              { label: 'Achieved KPIs', value: kpiList.filter((item) => item.status === 'Achieved').length },
              { label: 'In Progress KPIs', value: kpiList.filter((item) => item.status === 'In Progress').length },
              { label: 'Overdue KPIs', value: kpiList.filter((item) => item.status === 'Overdue').length },
              {
                label: 'Overall KPI Achievement',
                value: `${kpiList.length
                  ? Math.round(kpiList.reduce((total, item) => total + Number(item.progressPercentage || 0), 0) / kpiList.length)
                  : 0}%`,
              },
            ].map((metric) => (
              <div key={metric.label} className="min-h-[82px] rounded-xl border border-line bg-surface2/40 px-3 py-2.5">
                <div className="text-[10px] font-mono font-semibold uppercase tracking-wide text-muted">{metric.label}</div>
                <div className="mt-1 text-[20px] font-display font-bold tabular-nums text-ink">{metric.value}</div>
              </div>
            ))}
          </div>

          <Card
            id="kpi"
            title="KPI Register"
            headerAction={
              <button
                type="button"
                onClick={openNewKpiEditor}
                disabled={!backend}
                className="flex items-center gap-1.5 rounded-xl bg-accent px-3 py-1.5 text-[12px] font-bold text-on-accent hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Plus size={14} />
                <span>Create KPI</span>
              </button>
            }
          >
            <div className="flex flex-wrap items-end gap-2">
              <FormField label="Search employee or KPI" id="kpi-search" className="min-w-[220px] flex-1">
                <input
                  id="kpi-search"
                  type="search"
                  value={kpiSearch}
                  onChange={(event) => setKpiSearch(event.target.value)}
                  placeholder="Search by name, employee ID, or KPI"
                  className="w-full rounded-xl border border-line bg-surface2 px-3 py-2 text-[12px] text-ink outline-none focus:border-accent"
                />
              </FormField>
              <FormField label="Employee" id="kpi-employee-filter" className="min-w-[220px] flex-1">
                <SearchEmployeeSelect
                  employees={kpiEmployees}
                  value={kpiFilters.employeeId}
                  onChange={(employeeId) => setKpiFilters((current) => ({ ...current, employeeId }))}
                  clearable
                  showChevron={false}
                  placeholder="Search by Employee Name or ID"
                  emptyMessage="No employees in your authorized scope."
                />
              </FormField>
              <FormField label="Department" id="kpi-department-filter" className="min-w-[150px] flex-1">
                <select
                  id="kpi-department-filter"
                  value={kpiFilters.department}
                  onChange={(event) => setKpiFilters((current) => ({ ...current, department: event.target.value }))}
                  className="w-full rounded-xl border border-line bg-surface2 px-3 py-2 text-[12px] text-ink outline-none focus:border-accent"
                >
                  <option value="">All departments</option>
                  {[...new Set(kpiEmployees.map((employee) => employee.department).filter(Boolean))]
                    .sort()
                    .map((department) => <option key={department} value={department}>{department}</option>)}
                </select>
              </FormField>
              <FormField label="Status" id="kpi-status-filter" className="min-w-[140px] flex-1">
                <select
                  id="kpi-status-filter"
                  value={kpiFilters.status}
                  onChange={(event) => setKpiFilters((current) => ({ ...current, status: event.target.value }))}
                  className="w-full rounded-xl border border-line bg-surface2 px-3 py-2 text-[12px] text-ink outline-none focus:border-accent"
                >
                  <option value="">All statuses</option>
                  <option value="Achieved">Achieved</option>
                  <option value="In Progress">In Progress</option>
                  <option value="Overdue">Overdue</option>
                </select>
              </FormField>
              <FormField label="Evaluation period" id="kpi-period-filter" className="min-w-[150px] flex-1">
                <select
                  id="kpi-period-filter"
                  value={kpiFilters.evaluationPeriod}
                  onChange={(event) => setKpiFilters((current) => ({ ...current, evaluationPeriod: event.target.value }))}
                  className="w-full rounded-xl border border-line bg-surface2 px-3 py-2 text-[12px] text-ink outline-none focus:border-accent"
                >
                  <option value="">All periods</option>
                  {kpiPeriods.map((period) => <option key={period} value={period}>{period}</option>)}
                </select>
              </FormField>
            </div>

            {kpiEmployeesError && (
              <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-bad/30 bg-bad/10 px-3 py-2 text-[12px] text-bad">
                <span>{kpiEmployeesError}</span>
                <button type="button" onClick={() => setKpiEmployeesRetry((value) => value + 1)} className="font-semibold underline">
                  Retry employee search
                </button>
              </div>
            )}

            {kpiError && (
              <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-bad/30 bg-bad/10 px-3 py-2 text-[12px] text-bad">
                <span>{kpiError}</span>
                <button type="button" onClick={() => setKpiRefresh((value) => value + 1)} className="font-semibold underline">
                  Retry
                </button>
              </div>
            )}

            <div className="overflow-x-auto rounded-xl border border-line bg-surface/30">
              <table className="w-full min-w-[1150px] border-collapse text-left">
                <thead>
                  <tr className="border-b border-line bg-surface2/50 text-[10px] font-bold uppercase tracking-wide text-muted">
                    <th className="px-3 py-2.5">Employee</th>
                    <th className="px-3 py-2.5">Employee ID</th>
                    <th className="px-3 py-2.5">Department</th>
                    <th className="px-3 py-2.5">KPI Name</th>
                    <th className="px-3 py-2.5 text-right">Target Value</th>
                    <th className="px-3 py-2.5 text-right">Actual Achievement</th>
                    <th className="px-3 py-2.5">Progress</th>
                    <th className="px-3 py-2.5">Evaluation Period</th>
                    <th className="px-3 py-2.5">Due Date</th>
                    <th className="px-3 py-2.5">Status</th>
                    <th className="px-3 py-2.5">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line/30 text-[12px]">
                  {kpiList.map((kpi) => (
                    <tr key={kpi.id} className="hover:bg-surface2/30">
                      <td className="px-3 py-2.5 font-semibold text-ink">{kpi.employeeName}</td>
                      <td className="px-3 py-2.5 font-mono text-muted">{kpi.employeeId}</td>
                      <td className="px-3 py-2.5 text-muted">{kpi.department}</td>
                      <td className="px-3 py-2.5 font-semibold text-ink">{kpi.name}</td>
                      <td className="px-3 py-2.5 text-right font-mono text-ink">
                        {Number(kpi.targetValue).toLocaleString()} {kpi.unit}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono font-semibold text-accent">
                        {Number(kpi.actualValue).toLocaleString()} {kpi.unit}
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="flex min-w-[100px] flex-col gap-1">
                          <span className="font-mono text-ink">{Number(kpi.progressPercentage || 0)}%</span>
                          <div className="h-1.5 overflow-hidden rounded-full bg-surface2">
                            <div
                              className="h-full rounded-full bg-accent"
                              style={{ width: `${Math.max(0, Math.min(Number(kpi.progressPercentage || 0), 100))}%` }}
                            />
                          </div>
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-muted">{kpi.evaluationPeriod}</td>
                      <td className="px-3 py-2.5 font-mono text-muted">{kpi.dueDate}</td>
                      <td className="px-3 py-2.5">
                        <span className={`inline-flex rounded-full border px-2 py-0.5 text-[10.5px] font-semibold ${
                          kpi.status === 'Achieved'
                            ? 'border-good/30 bg-good/10 text-good'
                            : kpi.status === 'Overdue'
                              ? 'border-bad/30 bg-bad/10 text-bad'
                              : 'border-accent/30 bg-accent/10 text-accent'
                        }`}>
                          {kpi.status}
                        </span>
                      </td>
                      <td className="px-3 py-2.5">
                        <button
                          type="button"
                          onClick={() => openEditKpiEditor(kpi)}
                          aria-label={`Edit KPI ${kpi.name}`}
                          className="rounded-lg border border-line bg-surface2 p-1.5 text-muted hover:text-ink"
                        >
                          <Edit2 size={14} />
                        </button>
                      </td>
                    </tr>
                  ))}
                  {!kpiLoading && !kpiError && !kpiList.length && (
                    <tr>
                      <td colSpan={11} className="px-4 py-8 text-center text-[12px] text-muted">
                        {backend ? 'No KPI records match the selected filters.' : 'Sign in with an authorized account to load KPI records.'}
                      </td>
                    </tr>
                  )}
                  {kpiLoading && (
                    <tr>
                      <td colSpan={11} className="px-4 py-8 text-center text-[12px] text-muted" role="status">
                        Loading KPI records…
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}

      {/* ======================================================== */}
      {/* 4.3 SUBVIEW: EVALUATION */}
      {/* ======================================================== */}
      {activeTab === 'evaluation' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Card
            id="eval"
            title="Quarterly Performance Review Cycle"
            className="col-span-1 md:col-span-2"
            action={
              <span className="text-[11px] font-mono text-muted">
                Manager reviews due: {evaluationCycleInfo.managerDueDate}
              </span>
            }
          >
            <div className="flex flex-col gap-6">
              {/* Review Cycle Stepper */}
              <div className="p-4 rounded-2xl bg-surface2/30 border border-line flex flex-col gap-3">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <h4 className="font-display font-bold text-[14px] text-ink">
                    {evaluationCycleInfo.name} ({evaluationCycleInfo.period})
                  </h4>
                  <span className="text-[12px] font-semibold text-accent">
                    {evaluationCycleInfo.selfReviewsSubmitted} of{' '}
                    {evaluationCycleInfo.totalTeamCount} self-reviews submitted
                  </span>
                </div>

                <div className="w-full h-2 rounded-full bg-surface2 overflow-hidden">
                  <div
                    className="h-full bg-accent rounded-full transition-all"
                    style={{
                      width: `${(evaluationCycleInfo.selfReviewsSubmitted /
                        evaluationCycleInfo.totalTeamCount) *
                        100}%`,
                    }}
                  />
                </div>

                <div className="grid grid-cols-4 gap-2 pt-2 border-t border-line/40 text-[11.5px]">
                  {evaluationCycleInfo.steps.map((step, idx) => {
                    const stepNum = idx + 1;
                    const isDone = stepNum < evaluationCycleInfo.currentStep;
                    const isCurrent = stepNum === evaluationCycleInfo.currentStep;

                    return (
                      <div key={step} className="flex items-center gap-2">
                        <div
                          className={`w-5 h-5 rounded-full flex items-center justify-center font-bold text-[10px] shrink-0 ${
                            isDone
                              ? 'bg-good text-[#06141c]'
                              : isCurrent
                              ? 'bg-accent text-on-accent ring-2 ring-accent/40'
                              : 'bg-surface2 text-muted border border-line'
                          }`}
                        >
                          {isDone ? <Check size={11} strokeWidth={2.4} /> : stepNum}
                        </div>
                        <span
                          className={`truncate font-medium ${
                            isCurrent ? 'text-ink font-bold' : 'text-muted'
                          }`}
                        >
                          {step}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Segmented Bar for Team Rating Distribution */}
              <div className="p-3.5 rounded-xl bg-surface2/20 border border-line flex flex-col gap-2">
                <div className="flex items-center justify-between text-[11.5px]">
                  <span className="font-bold text-ink uppercase tracking-wider font-mono">
                    Team Rating Distribution
                  </span>
                  <span className="text-muted text-[11px]">24 Total Team Members</span>
                </div>
                <div className="w-full h-2.5 rounded-full bg-surface2 overflow-hidden flex">
                  {evaluationCycleInfo.ratingDistribution.map((dist) => (
                    <div
                      key={dist.label}
                      style={{ width: `${dist.pct}%`, backgroundColor: dist.color }}
                      title={`${dist.label}: ${dist.count} (${dist.pct}%)`}
                    />
                  ))}
                </div>
                <div className="flex items-center justify-between flex-wrap gap-2 text-[10.5px] text-muted pt-1">
                  {evaluationCycleInfo.ratingDistribution.map((dist) => (
                    <span key={dist.label} className="flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full" style={{ backgroundColor: dist.color }} />
                      <span>{dist.label}:</span>
                      <strong className="text-ink font-mono">{dist.count}</strong>
                    </span>
                  ))}
                </div>
              </div>

              {/* Full-width Form Panel (Inside Card) when an employee is selected */}
              {evaluatingPerson ? (
                <div className="p-5 rounded-2xl bg-surface2/60 border border-accent/60 flex flex-col gap-5 shadow-lg">
                  <div className="flex items-center justify-between border-b border-line pb-3">
                    <div className="flex items-center gap-3">
                      <Avatar name={evaluatingPerson.name} size={38} />
                      <div>
                        <h3 className="font-display font-extrabold text-[16px] text-ink">
                          Evaluate: {evaluatingPerson.name}
                        </h3>
                        <p className="text-[12px] text-muted">
                          {evaluatingPerson.role} · Q3 FY26–27 Manager Evaluation
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setEvaluatingPerson(null)}
                      className="p-1.5 rounded-lg text-muted hover:text-ink hover:bg-surface2"
                      title="Close evaluation panel"
                    >
                      <X size={18} />
                    </button>
                  </div>

                  <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                    <div className="lg:col-span-2 flex flex-col gap-4">
                      <h4 className="text-[12px] font-bold uppercase tracking-wider text-muted font-mono">
                        Competency Ratings (Scale 1–5)
                      </h4>

                      {competenciesConfig.map((comp) => (
                        <div
                          key={comp.id}
                          className="p-3 rounded-xl bg-surface border border-line/60 flex flex-col gap-2"
                        >
                          <div className="flex items-center justify-between">
                            <span className="text-[13px] font-bold text-ink">
                              {comp.name}
                            </span>
                            <span className="text-[11px] font-mono text-muted">
                              Weight: {comp.weight}%
                            </span>
                          </div>
                          <p className="text-[11px] text-muted">{comp.description}</p>
                          <RatingPills
                            name={comp.name}
                            value={evalForm.ratings[comp.id]}
                            onChange={(val) =>
                              setEvalForm((prev) => ({
                                ...prev,
                                ratings: { ...prev.ratings, [comp.id]: val },
                              }))
                            }
                          />
                        </div>
                      ))}

                      <FormField label="Key Strengths Demonstrated" id="eval-strengths">
                        <Textarea
                          id="eval-strengths"
                          value={evalForm.strengths}
                          onChange={(e) =>
                            setEvalForm((prev) => ({ ...prev, strengths: e.target.value }))
                          }
                          placeholder="Highlight outstanding contributions, technical leadership, and accomplishments..."
                          rows={3}
                        />
                      </FormField>

                      <FormField label="Areas for Growth & Improvement" id="eval-improvement">
                        <Textarea
                          id="eval-improvement"
                          value={evalForm.improvement}
                          onChange={(e) =>
                            setEvalForm((prev) => ({ ...prev, improvement: e.target.value }))
                          }
                          placeholder="Constructive action items, technical depth, or communication goals for next cycle..."
                          rows={3}
                        />
                      </FormField>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <FormField label="Promotion Readiness" id="eval-promo">
                          <Select
                            id="eval-promo"
                            value={evalForm.promotionReadiness}
                            onChange={(e) =>
                              setEvalForm((prev) => ({
                                ...prev,
                                promotionReadiness: e.target.value,
                              }))
                            }
                            options={['Not yet', 'In 6 months', 'Ready']}
                          />
                        </FormField>

                        <div className="p-3 rounded-xl bg-surface border border-line/60 flex flex-col justify-center">
                          <span className="text-[11px] font-semibold text-muted uppercase">
                            Computed Overall Rating
                          </span>
                          <div className="flex items-baseline gap-2 mt-1">
                            <span className="font-display font-extrabold text-[22px] text-accent">
                              {computeOverallRating()} / 5.0
                            </span>
                            <span className="text-[12px] font-bold text-ink">
                              ({getRatingLabel(computeOverallRating())})
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center justify-end gap-3 pt-3 border-t border-line/50">
                        <button
                          type="button"
                          onClick={() => {
                            notify('Evaluation saved as draft');
                            setEvaluatingPerson(null);
                          }}
                          className="px-4 py-2 rounded-xl bg-surface2 text-muted hover:text-ink border border-line text-[12.5px] font-semibold"
                        >
                          Save draft
                        </button>
                        <button
                          type="button"
                          onClick={handleSubmitEvaluation}
                          className="px-4 py-2 rounded-xl bg-accent text-on-accent text-[12.5px] font-bold shadow-sm hover:opacity-90"
                        >
                          Submit evaluation
                        </button>
                      </div>
                    </div>

                    <div className="p-4 rounded-xl bg-surface border border-line flex flex-col gap-3">
                      <div className="flex items-center gap-2 text-muted">
                        <Clock size={15} />
                        <h5 className="text-[12px] font-bold uppercase tracking-wider text-muted font-mono">
                          Employee Self-Review
                        </h5>
                      </div>

                      <div className="text-[11.5px] text-ink/90 leading-relaxed bg-surface2/40 p-3 rounded-lg border border-line/40">
                        <strong className="text-accent block mb-1">Self Assessment:</strong>
                        "Successfully led the Monsoon Glass token architecture rollout across 12 views. Mentored 2 engineers and achieved 92% on-time delivery across Sprint commitments."
                      </div>

                      <div className="text-[11.5px] text-ink/90 leading-relaxed bg-surface2/40 p-3 rounded-lg border border-line/40">
                        <strong className="text-accent block mb-1">Goal Achievement:</strong>
                        Self-reported 88% average key result achievement across Q3 deliverables.
                      </div>

                      <div className="text-[11.5px] text-ink/90 leading-relaxed bg-surface2/40 p-3 rounded-lg border border-line/40">
                        <strong className="text-accent block mb-1">Aspirations:</strong>
                        "Interested in leading frontend architecture reviews and representing our team in guild town halls."
                      </div>
                    </div>
                  </div>
                </div>
              ) : null}

              {/* Team Members List */}
              <div className="flex flex-col gap-2">
                <h4 className="text-[12px] font-bold uppercase tracking-wider text-muted font-mono">
                  Team Members Review Status
                </h4>

                <div className="divide-y divide-line/30 rounded-xl border border-line overflow-hidden bg-surface/30">
                  {evalStatuses.map((member) => (
                    <div
                      key={member.id}
                      className="p-3.5 flex items-center justify-between gap-3 hover:bg-surface2/40 transition-colors"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <Avatar name={member.name} size={32} />
                        <div className="flex flex-col min-w-0">
                          <span className="text-[13px] font-semibold text-ink truncate">
                            {member.name}
                          </span>
                          <span className="text-[11px] text-muted truncate">{member.role}</span>
                        </div>
                      </div>

                      <div className="flex items-center gap-4 shrink-0">
                        {member.rating ? (
                          <span className="text-[12px] font-mono font-bold text-accent">
                            Rating: {member.rating}
                          </span>
                        ) : null}

                        <StatusPill
                          status={
                            member.status === 'Submitted'
                              ? 'good'
                              : member.status === 'Self review done'
                              ? 'info'
                              : member.status === 'In progress'
                              ? 'warn'
                              : 'bad'
                          }
                          label={member.status}
                        />

                        <button
                          type="button"
                          onClick={() => {
                            setEvaluatingPerson(member);
                            window.scrollTo({ top: 300, behavior: 'smooth' });
                          }}
                          className="px-3 py-1.5 rounded-xl bg-accent text-on-accent text-[12px] font-bold hover:opacity-90 shadow-sm"
                        >
                          Evaluate
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </Card>
        </div>
      )}

      {/* ======================================================== */}
      {/* 4.4 SUBVIEW: FEEDBACK */}
      {/* ======================================================== */}
      {activeTab === 'feedback' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Card
            id="feedback"
            title="Continuous Feedback & Mentorship"
            className="col-span-1 md:col-span-2"
            action={
              <button
                type="button"
                onClick={() => notify('Requested peer feedback for team members via Slack')}
                className="px-3 py-1.5 rounded-xl bg-surface2 text-muted hover:text-ink border border-line text-[12px] font-semibold"
              >
                Request feedback from peers
              </button>
            }
          >
            <div className="flex flex-col gap-6">
              <div className="p-4 rounded-2xl bg-surface2/40 border border-line flex flex-col gap-4">
                <h4 className="font-display font-bold text-[14px] text-ink">
                  Give Feedback or Private Coaching Note
                </h4>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <FormField label="Recipient" id="fb-recipient">
                    <Select
                      id="fb-recipient"
                      value={feedbackRecipient}
                      onChange={(e) => setFeedbackRecipient(e.target.value)}
                      options={employees.map((e) => ({ value: e.id, label: e.name }))}
                    />
                  </FormField>

                  <div className="flex flex-col gap-1.5">
                    <label className="text-[12.5px] font-semibold text-ink">Feedback Type</label>
                    <div className="flex items-center gap-1.5">
                      {['Appreciation', 'Constructive', 'Coaching'].map((type) => (
                        <button
                          key={type}
                          type="button"
                          onClick={() => setFeedbackType(type)}
                          className={`px-2.5 py-1.5 rounded-lg text-[11.5px] font-semibold border transition-all ${
                            feedbackType === type
                              ? 'bg-accent text-on-accent border-accent'
                              : 'bg-surface2 text-muted border-line hover:text-ink'
                          }`}
                        >
                          {type}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <label className="text-[12.5px] font-semibold text-ink">Visibility</label>
                    <div className="flex items-center gap-1.5">
                      {['Visible to employee', 'Private note to self'].map((vis) => (
                        <button
                          key={vis}
                          type="button"
                          onClick={() => setFeedbackVisibility(vis)}
                          className={`px-2 py-1.5 rounded-lg text-[11px] font-semibold border transition-all ${
                            feedbackVisibility === vis
                              ? 'bg-surface text-ink border-accent'
                              : 'bg-surface2 text-muted border-line hover:text-ink'
                          }`}
                        >
                          {vis}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <FormField label="Message (max 500 characters)" id="fb-msg">
                  <Textarea
                    id="fb-msg"
                    value={feedbackMessage}
                    onChange={(e) => setFeedbackMessage(e.target.value)}
                    placeholder="Provide actionable praise, coaching observations, or specific performance feedback..."
                    maxLength={500}
                    showCounter
                    rows={3}
                  />
                </FormField>

                <div className="flex items-center justify-between flex-wrap gap-2 pt-2 border-t border-line/40">
                  <div className="flex items-center gap-1.5 text-[11px] text-muted">
                    <span className="font-semibold">Tags:</span>
                    {['Delivery', 'Quality', 'Ownership', 'Teamwork'].map((t) => (
                      <button
                        key={t}
                        type="button"
                        onClick={() =>
                          setFeedbackTags(
                            feedbackTags.includes(t)
                              ? feedbackTags.filter((x) => x !== t)
                              : [...feedbackTags, t]
                          )
                        }
                        className={`px-2 py-0.5 rounded-md text-[10.5px] border ${
                          feedbackTags.includes(t)
                            ? 'bg-accent/20 border-accent/40 text-accent font-bold'
                            : 'bg-surface2 border-line text-muted'
                        }`}
                      >
                        {t}
                      </button>
                    ))}
                  </div>

                  <button
                    type="button"
                    onClick={handleSendFeedback}
                    className="px-4 py-2 rounded-xl bg-accent text-on-accent text-[12.5px] font-bold shadow-sm hover:opacity-90"
                  >
                    Send feedback
                  </button>
                </div>
              </div>

              <div className="flex flex-col gap-3">
                <h4 className="text-[12px] font-bold uppercase tracking-wider text-muted font-mono">
                  Feedback History Timeline
                </h4>

                <div className="flex flex-col divide-y divide-dashed divide-line/60">
                  {feedbacks.map((fb) => (
                    <div key={fb.id} className="py-3.5 flex flex-col gap-2">
                      <div className="flex items-center justify-between flex-wrap gap-2">
                        <div className="flex items-center gap-2.5">
                          <Avatar name={fb.employeeName} size={28} />
                          <span className="text-[13px] font-bold text-ink">
                            {fb.employeeName}
                          </span>
                          <Tag
                            variant={
                              fb.type === 'Appreciation'
                                ? 'accent'
                                : fb.type === 'Coaching'
                                ? 'default'
                                : 'warn'
                            }
                          >
                            {fb.type}
                          </Tag>
                          <span className="text-[10.5px] px-2 py-0.5 rounded-full bg-surface2 text-muted border border-line">
                            {fb.visibility}
                          </span>
                        </div>
                        <span className="text-[11px] font-mono text-muted">{fb.date}</span>
                      </div>

                      <p className="text-[12.5px] text-ink/90 leading-relaxed pl-9">
                        {fb.message}
                      </p>

                      {fb.tags?.length > 0 && (
                        <div className="flex items-center gap-1.5 pl-9">
                          {fb.tags.map((t) => (
                            <span
                              key={t}
                              className="text-[10px] font-mono text-muted bg-surface2 px-1.5 py-0.2 rounded border border-line/30"
                            >
                              #{t}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </Card>
        </div>
      )}

      {/* ======================================================== */}
      {/* 4.5 SUBVIEW: HISTORY */}
      {/* ======================================================== */}
      {activeTab === 'history' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Card
            id="history"
            title="Performance History & Milestones"
            className="col-span-1 md:col-span-2"
            action={
              <PersonSelect
                employees={employees}
                selectedPerson={historyTargetId}
                onChange={setHistoryTargetId}
                showAllOption={false}
                label="Employee:"
              />
            }
          >
            {(() => {
              const hist =
                employeePerformanceHistory[historyTargetId] ||
                employeePerformanceHistory['EMP-001'];

              return (
                <div className="flex flex-col gap-6">
                  <div className="p-4 rounded-2xl bg-surface2/30 border border-line flex items-center justify-between flex-wrap gap-4">
                    <div className="flex items-center gap-3">
                      <Avatar name={hist.name} size={42} />
                      <div>
                        <h3 className="font-display font-extrabold text-[16px] text-ink">
                          {hist.name}
                        </h3>
                        <p className="text-[12px] text-muted">
                          {hist.role} · Tenure: {hist.tenure}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-4">
                      <div className="flex flex-col text-right">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-muted font-mono">
                          Current Rating
                        </span>
                        <span className="font-display font-extrabold text-[20px] text-accent">
                          {hist.currentRating} / 5.0
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="p-4 rounded-2xl bg-surface2/20 border border-line flex flex-col gap-3">
                    <h4 className="font-display font-bold text-[13.5px] text-ink">
                      Cycle Rating Trajectory (Last 6 Review Cycles)
                    </h4>

                    <div
                      role="img"
                      aria-label={`Cycle rating history for ${hist.name}`}
                      className="w-full h-36 relative pt-2"
                    >
                      <svg className="w-full h-full overflow-visible" viewBox="0 0 500 110">
                        <line x1="0" y1="20" x2="500" y2="20" stroke="var(--line)" strokeDasharray="4 4" strokeWidth="0.8" />
                        <line x1="0" y1="55" x2="500" y2="55" stroke="var(--line)" strokeDasharray="4 4" strokeWidth="0.8" />
                        <line x1="0" y1="90" x2="500" y2="90" stroke="var(--line)" strokeDasharray="4 4" strokeWidth="0.8" />

                        {hist.trendRatings.map((pt, idx) => {
                          const x = 30 + (idx / (hist.trendRatings.length - 1)) * 440;
                          const y = 90 - ((pt.rating - 3.5) / 1.5) * 70;
                          const isLast = idx === hist.trendRatings.length - 1;

                          return (
                            <g key={pt.cycle}>
                              {idx > 0 && (
                                <line
                                  x1={30 + ((idx - 1) / (hist.trendRatings.length - 1)) * 440}
                                  y1={
                                    90 -
                                    ((hist.trendRatings[idx - 1].rating - 3.5) / 1.5) * 70
                                  }
                                  x2={x}
                                  y2={y}
                                  stroke="var(--accent)"
                                  strokeWidth="2.4"
                                  strokeLinecap="round"
                                />
                              )}
                              <circle cx={x} cy={y} r={isLast ? '5' : '3.5'} fill="var(--accent)" />
                              <text x={x} y="105" textAnchor="middle" fontSize="10" fill="var(--muted)">
                                {pt.cycle}
                              </text>
                              {isLast && (
                                <text
                                  x={x}
                                  y={y - 8}
                                  textAnchor="middle"
                                  fontSize="11"
                                  fontWeight="bold"
                                  fill="var(--ink)"
                                >
                                  {pt.rating}
                                </text>
                              )}
                            </g>
                          );
                        })}
                      </svg>
                    </div>
                  </div>

                  <div className="flex flex-col gap-2">
                    <h4 className="text-[12px] font-bold uppercase tracking-wider text-muted font-mono">
                      Past Evaluation Cycles
                    </h4>

                    <div className="overflow-x-auto w-full rounded-xl border border-line bg-surface/30">
                      <table className="w-full border-collapse text-left min-w-[650px] text-[12.5px]">
                        <thead>
                          <tr className="border-b border-line bg-surface2/50 text-[11px] font-bold uppercase tracking-wider text-muted font-mono">
                            <th className="py-2.5 px-3">Cycle</th>
                            <th className="py-2.5 px-3">Goals Achieved</th>
                            <th className="py-2.5 px-3">Overall Rating</th>
                            <th className="py-2.5 px-3">Promotion Readiness</th>
                            <th className="py-2.5 px-3">Manager Summary</th>
                            <th className="py-2.5 px-3 text-right">Action</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-line/30">
                          {hist.pastCycles.map((c) => (
                            <tr key={c.cycle} className="hover:bg-surface2/40 transition-colors">
                              <td className="py-2.5 px-3 font-semibold text-ink">{c.cycle}</td>
                              <td className="py-2.5 px-3 font-mono text-accent">
                                {c.goalsAchieved}%
                              </td>
                              <td className="py-2.5 px-3 font-mono font-bold text-ink">
                                {c.overallRating} / 5.0
                              </td>
                              <td className="py-2.5 px-3">
                                <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-surface2 text-muted border border-line">
                                  {c.promotionReadiness}
                                </span>
                              </td>
                              <td className="py-2.5 px-3 text-muted text-[12px] max-w-xs truncate">
                                {c.managerComment}
                              </td>
                              <td className="py-2.5 px-3 text-right">
                                <button
                                  type="button"
                                  onClick={() => setViewingPastReview(c)}
                                  className="text-[12px] text-accent hover:underline font-semibold"
                                >
                                  View full review
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  <div className="flex flex-col gap-2">
                    <h4 className="text-[12px] font-bold uppercase tracking-wider text-muted font-mono">
                      Milestones, Promotions & Awards
                    </h4>

                    <div className="flex flex-col divide-y divide-dashed divide-line/60">
                      {hist.milestones.map((m) => (
                        <div key={m.title} className="py-2.5 flex items-center justify-between gap-3">
                          <div className="flex items-center gap-2.5">
                            <div className="w-7 h-7 rounded-lg bg-surface2 border border-line flex items-center justify-center text-accent shrink-0">
                              <Award size={14} />
                            </div>
                            <div>
                              <span className="text-[13px] font-semibold text-ink">{m.title}</span>
                              <span className="text-[11px] text-muted ml-2">({m.type})</span>
                            </div>
                          </div>
                          <span className="text-[11.5px] font-mono text-muted">{m.date}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              );
            })()}
          </Card>
        </div>
      )}

      {/* DRAWERS: Set Goal Drawer */}
      <Drawer
        isOpen={isGoalDrawerOpen}
        onClose={() => setIsGoalDrawerOpen(false)}
        title="Set New Employee Goal"
        width="540px"
      >
        <div className="flex flex-col gap-4">
          <FormField
            label="Employee"
            id="goal-emp"
            error={goalErrors.employeeId}
            required
          >
            <Select
              id="goal-emp"
              value={goalForm.employeeId}
              onChange={(e) => setGoalForm({ ...goalForm, employeeId: e.target.value })}
              options={employees.map((e) => ({ value: e.id, label: e.name }))}
            />
          </FormField>

          <FormField label="Goal Title" id="goal-title" error={goalErrors.title} required>
            <input
              id="goal-title"
              type="text"
              value={goalForm.title}
              onChange={(e) => setGoalForm({ ...goalForm, title: e.target.value })}
              placeholder="e.g. Optimize Redis Cache Layer for Latency"
              className="w-full bg-surface2 text-ink text-[13px] px-3.5 py-2 rounded-xl border border-line focus:border-accent outline-none"
            />
          </FormField>

          <FormField label="Description" id="goal-desc">
            <Textarea
              id="goal-desc"
              value={goalForm.description}
              onChange={(e) => setGoalForm({ ...goalForm, description: e.target.value })}
              placeholder="Explain the technical scope, success criteria, and deliverables..."
              rows={2}
            />
          </FormField>

          <div className="grid grid-cols-2 gap-3">
            <FormField
              label="Weight %"
              id="goal-weight"
              hint={`Current sum: ${currentWeightSum}%`}
              error={goalErrors.weight}
              required
            >
              <input
                id="goal-weight"
                type="number"
                min="5"
                max="100"
                value={goalForm.weight}
                onChange={(e) => setGoalForm({ ...goalForm, weight: e.target.value })}
                className="w-full bg-surface2 text-ink text-[13px] px-3.5 py-2 rounded-xl border border-line focus:border-accent outline-none font-mono"
              />
            </FormField>

            <FormField label="Priority" id="goal-priority">
              <Select
                id="goal-priority"
                value={goalForm.priority}
                onChange={(e) => setGoalForm({ ...goalForm, priority: e.target.value })}
                options={['Low', 'Medium', 'High']}
              />
            </FormField>
          </div>

          <FormField label="Align to Company Objective" id="goal-align">
            <Select
              id="goal-align"
              value={goalForm.alignment}
              onChange={(e) => setGoalForm({ ...goalForm, alignment: e.target.value })}
              options={companyObjectives.map((o) => ({ value: o.id, label: o.title }))}
            />
          </FormField>

          <div className="grid grid-cols-2 gap-3">
            <FormField label="Start Date" id="goal-start">
              <input
                id="goal-start"
                type="text"
                value={goalForm.startDate}
                onChange={(e) => setGoalForm({ ...goalForm, startDate: e.target.value })}
                className="w-full bg-surface2 text-ink text-[13px] px-3.5 py-2 rounded-xl border border-line font-mono"
              />
            </FormField>
            <FormField label="Due Date" id="goal-due">
              <input
                id="goal-due"
                type="text"
                value={goalForm.dueDate}
                onChange={(e) => setGoalForm({ ...goalForm, dueDate: e.target.value })}
                className="w-full bg-surface2 text-ink text-[13px] px-3.5 py-2 rounded-xl border border-line font-mono"
              />
            </FormField>
          </div>

          <div className="flex items-center justify-end gap-3 pt-4 border-t border-line mt-2">
            <button
              type="button"
              onClick={() => handleSaveGoal(true)}
              className="px-4 py-2 rounded-xl bg-surface2 text-muted hover:text-ink border border-line text-[12.5px] font-semibold"
            >
              Save as draft
            </button>
            <button
              type="button"
              onClick={() => handleSaveGoal(false)}
              className="px-4 py-2 rounded-xl bg-accent text-on-accent text-[12.5px] font-bold shadow-sm hover:opacity-90"
            >
              Assign goal
            </button>
          </div>
        </div>
      </Drawer>

      {/* DRAWERS: Create or edit KPI */}
      <Drawer
        isOpen={isKpiEditorOpen}
        onClose={() => setIsKpiEditorOpen(false)}
        title={editingKpi ? `Edit KPI: ${editingKpi.name}` : 'Create KPI'}
        width="480px"
      >
        <form onSubmit={handleSaveKpi} className="flex flex-col gap-4">
          {!editingKpi ? (
            <FormField label="Employee" id="kpi-employee" required>
              <SearchEmployeeSelect
                employees={kpiEmployees}
                value={kpiForm.employeeId}
                onChange={(employeeId) => setKpiForm((current) => ({ ...current, employeeId }))}
                loading={kpiEmployeesLoading}
                disabled={kpiEmployeesLoading}
                clearable
                showChevron={false}
                placeholder="Search by Employee Name or ID"
                emptyMessage="No eligible employees are available in your authorized scope."
              />
              {kpiEmployeesError && (
                <div role="alert" className="mt-1 flex items-center justify-between gap-2 text-[11.5px] text-bad">
                  <span>{kpiEmployeesError}</span>
                  <button
                    type="button"
                    onClick={() => setKpiEmployeesRetry((value) => value + 1)}
                    className="font-semibold underline"
                  >
                    Retry
                  </button>
                </div>
              )}
            </FormField>
          ) : (
            <div className="rounded-xl border border-line bg-surface2/40 px-3 py-2">
              <div className="text-[11px] text-muted">Assigned employee</div>
              <div className="text-[13px] font-semibold text-ink">
                {editingKpi.employeeName} <span className="font-mono font-normal text-muted">({editingKpi.employeeId})</span>
              </div>
            </div>
          )}

          <FormField label="KPI Name" id="kpi-name" required>
            <input
              id="kpi-name"
              type="text"
              maxLength={200}
              required
              value={kpiForm.name}
              onChange={(event) => setKpiForm((current) => ({ ...current, name: event.target.value }))}
              className="w-full rounded-xl border border-line bg-surface2 px-3.5 py-2 text-[13px] text-ink outline-none focus:border-accent"
            />
          </FormField>
          <FormField label="Description" id="kpi-description">
            <textarea
              id="kpi-description"
              rows={2}
              value={kpiForm.description}
              onChange={(event) => setKpiForm((current) => ({ ...current, description: event.target.value }))}
              className="w-full resize-y rounded-xl border border-line bg-surface2 px-3.5 py-2 text-[13px] text-ink outline-none focus:border-accent"
            />
          </FormField>
          <div className="grid grid-cols-2 gap-3">
            <FormField label="Target Value" id="kpi-target" required>
              <input
                id="kpi-target"
                type="number"
                min="0.000001"
                step="any"
                required
                value={kpiForm.targetValue}
                onChange={(event) => setKpiForm((current) => ({ ...current, targetValue: event.target.value }))}
                className="w-full rounded-xl border border-line bg-surface2 px-3.5 py-2 font-mono text-[13px] text-ink outline-none focus:border-accent"
              />
            </FormField>
            <FormField label="Actual Achievement" id="kpi-actual" required>
              <input
                id="kpi-actual"
                type="number"
                min="0"
                step="any"
                required
                value={kpiForm.actualValue}
                onChange={(event) => setKpiForm((current) => ({ ...current, actualValue: event.target.value }))}
                className="w-full rounded-xl border border-line bg-surface2 px-3.5 py-2 font-mono text-[13px] text-ink outline-none focus:border-accent"
              />
            </FormField>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <FormField label="Unit" id="kpi-unit">
              <input
                id="kpi-unit"
                type="text"
                maxLength={40}
                value={kpiForm.unit}
                onChange={(event) => setKpiForm((current) => ({ ...current, unit: event.target.value }))}
                className="w-full rounded-xl border border-line bg-surface2 px-3.5 py-2 text-[13px] text-ink outline-none focus:border-accent"
              />
            </FormField>
            <FormField label="Evaluation Period" id="kpi-period" required>
              <input
                id="kpi-period"
                type="text"
                maxLength={80}
                required
                value={kpiForm.evaluationPeriod}
                onChange={(event) => setKpiForm((current) => ({ ...current, evaluationPeriod: event.target.value }))}
                placeholder="e.g. Q3 FY2026"
                className="w-full rounded-xl border border-line bg-surface2 px-3.5 py-2 text-[13px] text-ink outline-none focus:border-accent"
              />
            </FormField>
          </div>
          <FormField label="Due Date" id="kpi-due-date" required>
            <input
              id="kpi-due-date"
              type="date"
              required
              value={kpiForm.dueDate}
              onChange={(event) => setKpiForm((current) => ({ ...current, dueDate: event.target.value }))}
              className="w-full rounded-xl border border-line bg-surface2 px-3.5 py-2 font-mono text-[13px] text-ink outline-none focus:border-accent"
            />
          </FormField>
          {kpiEditorError && (
            <div role="alert" className="rounded-xl border border-bad/30 bg-bad/10 px-3 py-2 text-[12px] text-bad">
              {kpiEditorError}
            </div>
          )}
          <div className="flex items-center justify-end gap-2 border-t border-line pt-3">
            <button
              type="button"
              onClick={() => setIsKpiEditorOpen(false)}
              className="rounded-xl border border-line bg-surface2 px-3.5 py-2 text-[12px] font-semibold text-muted hover:text-ink"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={kpiSaving || (!editingKpi && !kpiForm.employeeId)}
              className="rounded-xl bg-accent px-4 py-2 text-[12px] font-bold text-on-accent hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {kpiSaving ? 'Saving…' : editingKpi ? 'Save KPI' : 'Create KPI'}
            </button>
          </div>
        </form>
      </Drawer>

      {/* DRAWERS: View Past Review Detail */}
      <Drawer
        isOpen={Boolean(viewingPastReview)}
        onClose={() => setViewingPastReview(null)}
        title={`Performance Review: ${viewingPastReview?.cycle}`}
        width="460px"
      >
        {viewingPastReview && (
          <div className="flex flex-col gap-4 text-[13px]">
            <div className="p-3.5 rounded-xl bg-surface2 border border-line flex items-center justify-between">
              <div>
                <span className="text-[11px] text-muted uppercase font-mono">Overall Rating</span>
                <div className="font-display font-extrabold text-[20px] text-accent">
                  {viewingPastReview.overallRating} / 5.0
                </div>
              </div>
              <div>
                <span className="text-[11px] text-muted uppercase font-mono">Goals Achieved</span>
                <div className="font-mono font-bold text-[18px] text-ink">
                  {viewingPastReview.goalsAchieved}%
                </div>
              </div>
            </div>

            <div>
              <h5 className="font-bold text-ink text-[12px] uppercase tracking-wider font-mono text-muted mb-1">
                Manager Assessment
              </h5>
              <p className="text-ink/90 leading-relaxed bg-surface2/30 p-3 rounded-xl border border-line/40">
                {viewingPastReview.managerComment}
              </p>
            </div>

            <div>
              <h5 className="font-bold text-ink text-[12px] uppercase tracking-wider font-mono text-muted mb-1">
                Promotion Readiness
              </h5>
              <span className="inline-block px-3 py-1 rounded-full text-[12px] font-bold bg-accent/20 text-accent border border-accent/40">
                {viewingPastReview.promotionReadiness}
              </span>
            </div>
          </div>
        )}
      </Drawer>
    </div>
  );
}
