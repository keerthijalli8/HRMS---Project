import React, { useEffect, useState } from 'react';
import { apiClient, hasBackendSession } from '../../../api/index.js';
import { subscribeLiveSync } from '../../../services/liveSync.js';
import Card from '../components/Card';
import Tag from '../components/Tag';
import Avatar from '../components/Avatar';
import Drawer from '../components/Drawer';
import FormField from '../components/FormField';
import Textarea from '../components/Textarea';
import SearchEmployeeSelect from '../components/SearchEmployeeSelect';
import {
  FolderKanban,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Plus,
  Users,
  Target,
  ShieldAlert,
  Calendar,
  Layers,
  ChevronRight,
  TrendingUp,
  X,
  Check,
  Send,
  Flag,
} from 'lucide-react';

export default function Projects({ onTriggerToast }) {
  const [projects, setProjects] = useState([]);
  const [statusFilter, setStatusFilter] = useState('all'); // 'all' | 'on-track' | 'at-risk' | 'behind'
  const [selectedProject, setSelectedProject] = useState(null);

  const [taskProject, setTaskProject] = useState(null);
  const [taskEmployees, setTaskEmployees] = useState([]);
  const [taskCategory, setTaskCategory] = useState('all');
  const [taskLoading, setTaskLoading] = useState(false);
  const [taskSaving, setTaskSaving] = useState(false);
  const [taskError, setTaskError] = useState('');
  const [taskForm, setTaskForm] = useState({
    title: '',
    description: '',
    assigneeId: '',
    priority: 'High',
    dueDate: '',
  });

  const eligibleTaskEmployees = taskEmployees.filter(employee => {
    const role = String(employee.role || '').toUpperCase();

    if (taskCategory === 'lead') {
      return role === 'TEAM_LEAD';
    }

    if (taskCategory === 'employee') {
      return role === 'EMPLOYEE';
    }

    if (taskCategory === 'new') {
      const joined = Date.parse(employee.joining_date || '');
      const age = Date.now() - joined;
      return Number.isFinite(joined) &&
        age >= 0 &&
        age <= 30 * 86400000;
    }

    return true;
  });

  const openProjectTask = (project) => {
    setTaskProject(project);
    setTaskCategory('all');
    setTaskEmployees([]);
    setTaskError('');
    setTaskForm({
      title: '',
      description: '',
      assigneeId: '',
      priority: 'High',
      dueDate: '',
    });
  };

  useEffect(() => {
    if (!taskProject) return;

    let active = true;

    if (!hasBackendSession()) {
      setTaskError('Please sign in with your manager account.');
      return;
    }

    setTaskLoading(true);

    apiClient.get('/v1/employees?taskAssignees=true')
      .then(response => {
        if (!active) return;

        if (!Array.isArray(response?.data)) {
          throw new Error('Invalid employee directory response.');
        }

        setTaskEmployees(response.data);
      })
      .catch(error => {
        if (active) {
          setTaskError(error?.message || 'Unable to load employees.');
        }
      })
      .finally(() => {
        if (active) setTaskLoading(false);
      });

    return () => {
      active = false;
    };
  }, [taskProject]);

  const handleProjectTaskSubmit = async (event) => {
    event.preventDefault();
    if (taskSaving) return;
    setTaskError('');

    if (!taskProject?.id || !taskForm.title.trim()) {
      setTaskError('Enter a valid task title.');
      return;
    }

    if (!hasBackendSession()) {
      setTaskError('An authenticated session is required.');
      return;
    }

    const assignee = eligibleTaskEmployees.find(
      employee => employee.id === taskForm.assigneeId
    );

    if (!assignee) {
      setTaskError('Select an eligible employee.');
      return;
    }

    if (!taskForm.dueDate) {
      setTaskError('Select a due date.');
      return;
    }

    setTaskSaving(true);

    try {
      const response = await apiClient.post('/v1/tasks', {
        title: taskForm.title.trim(),
        description: taskForm.description.trim(),
        assigneeId: assignee.id,
        priority: taskForm.priority,
        status: 'To do',
        dueDate: taskForm.dueDate,
        checklist: [],
        meta: {
          projectId: taskProject.id,
          projectCode: taskProject.code,
          projectTitle: taskProject.title,
        },
      });

      if (!response?.data?.id) {
        throw new Error('Task creation was not confirmed.');
      }

      setTaskProject(null);
      onTriggerToast?.(`Task assigned to ${assignee.name}`);
    } catch (error) {
      setTaskError(error?.message || 'Unable to assign task.');
    } finally {
      setTaskSaving(false);
    }
  };


  // Report Blocker Drawer State
  const [blockerTargetProject, setBlockerTargetProject] = useState(null);
  const [blockerForm, setBlockerForm] = useState({
    title: '',
    severity: 'High',
    impact: '',
    owner: '',
  });

  // Create Project Drawer State
  const [isNewProjectOpen, setIsNewProjectOpen] = useState(false);
  const [newProjectForm, setNewProjectForm] = useState({
    title: '',
    code: '',
    pod: 'Frontend Guild',
    leadId: '',
    priority: 'High',
    targetDate: '',
    description: '',
  });
  const [leadEmployees, setLeadEmployees] = useState([]);
  const [isLoadingLeads, setIsLoadingLeads] = useState(false);
  const [leadLoadError, setLeadLoadError] = useState('');
  const [isCreatingProject, setIsCreatingProject] = useState(false);

  useEffect(() => {
    if (!isNewProjectOpen) return undefined;
    let active = true;
    setLeadEmployees([]);
    setLeadLoadError('');

    if (!hasBackendSession()) {
      setLeadLoadError('Sign in with your manager account to search eligible employees.');
      return () => {
        active = false;
      };
    }

    setIsLoadingLeads(true);
    apiClient.get('/v1/employees?taskAssignees=true')
      .then((res) => {
        if (!active) return;
        if (!Array.isArray(res?.data)) {
          throw new Error('The employee directory returned an invalid response.');
        }
        setLeadEmployees(res.data);
        if (!res.data.length) setLeadLoadError('No eligible employees are available in your authorized scope.');
      })
      .catch((error) => {
        if (active) setLeadLoadError(error?.message || 'Could not load eligible employees.');
      })
      .finally(() => {
        if (active) setIsLoadingLeads(false);
      });

    return () => {
      active = false;
    };
  }, [isNewProjectOpen]);

  useEffect(() => {
    let active = true;
    const syncProjects = () => {
      if (!hasBackendSession()) return Promise.resolve();
      return apiClient
        .get('/v1/projects')
        .then((res) => {
          if (!active || !Array.isArray(res?.data)) return;
          setProjects(
            res.data.map((p) => ({
              ...(p.meta || {}),
              id: p.id,
              code: p.code,
              title: p.title || p.name,
              pod: p.department || 'Engineering',
              lead: p.leadName || 'Manager',
              leadId: p.leadId || '',
              leadRole: 'Lead Engineer',
              priority: p.priority || 'Medium',
              status: p.status || 'On Track',
              health: p.health || 'on-track',
              progress: Number(p.progress ?? 0),
              startDate: p.startDate || '',
              targetDate: p.targetDate || '',
              description: p.description || '',
              teamMembers: Array.isArray(p.teamMembers) ? p.teamMembers : [],
              milestones: Array.isArray(p.milestones) ? p.milestones : [],
              blockers: Array.isArray(p.blockers) ? p.blockers : [],
            }))
          );
        })
        .catch(() => {});
    };

    syncProjects();
    const unsub = subscribeLiveSync(['all', 'state'], syncProjects);
    return () => {
      active = false;
      unsub();
    };
  }, []);

  const notify = (msg, undoFn) => {
    if (onTriggerToast) onTriggerToast(msg, undoFn);
  };

  // Filter projects
  const filteredProjects = projects.filter((p) => {
    if (statusFilter === 'all') return true;
    return p.health === statusFilter;
  });

  // Calculate metrics
  const totalProjects = projects.length;
  const onTrackCount = projects.filter((p) => p.health === 'on-track').length;
  const atRiskCount = projects.filter((p) => p.health === 'at-risk' || p.health === 'behind').length;
  const totalBlockers = projects.reduce((acc, p) => acc + (p.blockers?.length || 0), 0);

  // Add Blocker handler
  const handleAddBlocker = (e) => {
    e?.preventDefault();
    if (!blockerTargetProject || !blockerForm.title) return;

    const newBlocker = {
      id: `blk-${Date.now()}`,
      title: blockerForm.title,
      severity: blockerForm.severity,
      reportedBy: 'Vinay (Team Lead)',
      reportedAt: 'Today',
      impact: blockerForm.impact || 'Delays critical path milestone delivery.',
      owner: blockerForm.owner || 'Assigned Eng Lead',
      status: 'Open',
    };

    const prev = [...projects];
    const targetObj = projects.find((p) => p.id === blockerTargetProject.id);
    const updatedBlockers = [newBlocker, ...(targetObj?.blockers || [])];
    setProjects(
      projects.map((p) =>
        p.id === blockerTargetProject.id
          ? {
              ...p,
              status: 'At Risk',
              health: 'at-risk',
              blockers: updatedBlockers,
            }
          : p
      )
    );
    const token = getStoredToken();
    if (token && !token.startsWith('hrms-test-only:') && targetObj && String(targetObj.id).startsWith('PRJ_')) {
      apiClient.patch(`/v1/projects/${encodeURIComponent(targetObj.id)}`, {
        code: targetObj.code,
        name: targetObj.title,
        department: targetObj.pod,
        description: targetObj.description,
        priority: targetObj.priority,
        status: 'At Risk',
        health: 'at-risk',
        progress: Number(targetObj.progress || 0),
        milestones: targetObj.milestones || [],
        blockers: updatedBlockers,
      }).catch(() => {});
    }

    setBlockerTargetProject(null);
    setBlockerForm({ title: '', severity: 'High', impact: '', owner: '' });
    notify(`Reported blocker on ${blockerTargetProject.title}`, () => setProjects(prev));
  };

  // Resolve Blocker handler
  const handleResolveBlocker = (projectId, blockerId) => {
    const prev = [...projects];
    const targetObj = projects.find((p) => p.id === projectId);
    const remaining = (targetObj?.blockers || []).filter((b) => b.id !== blockerId);
    setProjects(
      projects.map((p) => {
        if (p.id !== projectId) return p;
        return {
          ...p,
          status: remaining.length === 0 ? 'On Track' : p.status,
          health: remaining.length === 0 ? 'on-track' : p.health,
          blockers: remaining,
        };
      })
    );
    const token = getStoredToken();
    if (token && !token.startsWith('hrms-test-only:') && targetObj && String(projectId).startsWith('PRJ_')) {
      apiClient.patch(`/v1/projects/${encodeURIComponent(projectId)}`, {
        code: targetObj.code,
        name: targetObj.title,
        department: targetObj.pod,
        description: targetObj.description,
        priority: targetObj.priority,
        status: remaining.length === 0 ? 'On Track' : targetObj.status,
        health: remaining.length === 0 ? 'on-track' : targetObj.health,
        progress: Number(targetObj.progress || 0),
        milestones: targetObj.milestones || [],
        blockers: remaining,
      }).catch(() => {});
    }
    notify('Blocker resolved and cleared from project.', () => setProjects(prev));
  };

  // Create Project handler
  const handleCreateProject = async (e) => {
    e?.preventDefault();
    if (!newProjectForm.title.trim()) {
      notify('Project title is required.');
      return;
    }
    if (!hasBackendSession()) {
      notify('Sign in with an authenticated manager account to create a project.');
      return;
    }
    const lead = leadEmployees.find((employee) => employee.id === newProjectForm.leadId);
    if (!lead) {
      notify('Select an eligible lead engineer from the search results.');
      return;
    }

    setIsCreatingProject(true);
    try {
      const code = newProjectForm.code.trim()
        || newProjectForm.title.trim().slice(0, 4).toUpperCase();
      const res = await apiClient.post('/v1/projects', {
        code,
        name: newProjectForm.title.trim(),
        department: newProjectForm.pod,
        description: newProjectForm.description.trim(),
        leadId: lead.id,
        leadName: lead.name,
        priority: newProjectForm.priority,
        status: 'On Track',
        health: 'on-track',
        progress: 0,
        startDate: new Date().toISOString().slice(0, 10),
        targetDate: newProjectForm.targetDate || null,
        members: [{ id: lead.id, name: lead.name, role: 'Lead Engineer' }],
        milestones: [],
        blockers: [],
      });
      const project = res?.data;
      if (!res?.id || project?.leadId !== lead.id) {
        throw new Error('The project and selected lead were not confirmed by the server.');
      }

      const created = {
        id: project.id,
        code: project.code,
        title: project.title || project.name,
        pod: project.department,
        lead: project.leadName,
        leadId: project.leadId,
        leadRole: 'Lead Engineer',
        priority: project.priority,
        status: project.status,
        health: project.health,
        progress: Number(project.progress ?? 0),
        startDate: project.startDate || '',
        targetDate: project.targetDate || '',
        description: project.description || '',
        teamMembers: Array.isArray(project.teamMembers) ? project.teamMembers : [],
        milestones: Array.isArray(project.milestones) ? project.milestones : [],
        blockers: Array.isArray(project.blockers) ? project.blockers : [],
      };
      setProjects((current) => [created, ...current]);
      setIsNewProjectOpen(false);
      setNewProjectForm({
        title: '',
        code: '',
        pod: 'Frontend Guild',
        leadId: '',
        priority: 'High',
        targetDate: '',
        description: '',
      });
      notify(`Created project: "${created.title}"`);
    } catch (err) {
      notify(err?.message || 'Could not create the project.');
    } finally {
      setIsCreatingProject(false);
    }
  };

  return (
    <div className="flex flex-col gap-3 w-full">
      <div className="flex justify-end">
        <button
          type="button"
          onClick={() => setIsNewProjectOpen(true)}
          className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl font-bold text-xs shadow-sm hover:brightness-110 active:scale-95 transition-all cursor-pointer self-start sm:self-auto"
          style={{
            backgroundColor: 'var(--accent)',
            color: 'var(--on-accent)',
          }}
        >
          <Plus size={15} strokeWidth={2.5} />
          <span>New Project Initiative</span>
        </button>
      </div>

      {/* 2. Project Health KPI Metrics (Compact) */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5">
        <div className="p-3 rounded-xl bg-surface2/50 border border-line flex flex-col justify-between">
          <span className="text-[10px] font-mono uppercase text-muted tracking-wider">Active Initiatives</span>
          <div className="flex items-baseline gap-2 mt-1">
            <span className="text-xl font-bold font-mono text-ink">{totalProjects}</span>
            <span className="text-[10.5px] text-muted font-mono">across pods</span>
          </div>
        </div>

        <div className="p-3 rounded-xl bg-surface2/50 border border-good/30 flex flex-col justify-between">
          <span className="text-[10px] font-mono uppercase text-muted tracking-wider">On Track</span>
          <div className="flex items-baseline gap-2 mt-1">
            <span className="text-xl font-bold font-mono text-good">{onTrackCount}</span>
            <span className="text-[10.5px] text-good font-mono">
              {totalProjects > 0 ? Math.round((onTrackCount / totalProjects) * 100) : 0}% healthy
            </span>
          </div>
        </div>

        <div className="p-3 rounded-xl bg-surface2/50 border border-warn/30 flex flex-col justify-between">
          <span className="text-[10px] font-mono uppercase text-muted tracking-wider">At Risk / Delayed</span>
          <div className="flex items-baseline gap-2 mt-1">
            <span className="text-xl font-bold font-mono text-warn">{atRiskCount}</span>
            <span className="text-[10.5px] text-muted font-mono">need unblocking</span>
          </div>
        </div>

        <div className="p-3 rounded-xl bg-surface2/50 border border-bad/30 flex flex-col justify-between">
          <span className="text-[10px] font-mono uppercase text-muted tracking-wider">Active Blockers</span>
          <div className="flex items-baseline gap-2 mt-1">
            <span className="text-xl font-bold font-mono text-bad">{totalBlockers}</span>
            <span className="text-[10.5px] text-bad font-mono">critical hurdles</span>
          </div>
        </div>
      </div>

      {/* 3. Filter Navigation & Projects Grid */}
      <Card
        title="Engineering Initiatives & Deliverables"
        action={
          <div className="flex items-center gap-1 bg-surface2 rounded-lg p-0.5 border border-line text-[11px] font-semibold">
            {[
              { id: 'all', label: 'All Projects' },
              { id: 'on-track', label: 'On Track' },
              { id: 'at-risk', label: 'At Risk' },
              { id: 'behind', label: 'Delayed' },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setStatusFilter(t.id)}
                className={`px-2.5 py-1 rounded-md transition-colors cursor-pointer ${
                  statusFilter === t.id ? 'bg-accent text-on-accent' : 'text-muted hover:text-ink'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        }
      >
        <div className="grid grid-cols-1 gap-3.5">
          {filteredProjects.map((project) => {
            const hasBlockers = project.blockers && project.blockers.length > 0;
            const completedMilestones = project.milestones.filter((m) => m.status === 'Completed').length;

            return (
              <div
                key={project.id}
                className={`p-3.5 rounded-xl border transition-all flex flex-col gap-3.5 ${
                  hasBlockers
                    ? 'bg-surface2/50 border-warn/50 hover:border-warn'
                    : 'bg-surface2/30 border-line hover:border-line/80'
                }`}
              >
                {/* Project Header */}
                <div className="flex flex-col md:flex-row md:items-start justify-between gap-2.5">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-surface2 border border-line flex items-center justify-center font-mono font-bold text-xs text-accent shrink-0">
                      {project.code.slice(0, 4)}
                    </div>

                    <div className="flex flex-col min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-bold text-sm text-ink">{project.title}</span>
                        <Tag variant="default">{project.pod}</Tag>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                            project.health === 'on-track'
                              ? 'bg-good/15 text-good border-good/40'
                              : project.health === 'at-risk'
                              ? 'bg-warn/15 text-warn border-warn/40'
                              : 'bg-bad/15 text-bad border-bad/40'
                          }`}
                        >
                          {project.status}
                        </span>
                      </div>

                      <p className="text-xs text-muted mt-1 leading-relaxed">{project.description}</p>
                    </div>
                  </div>

                  {/* Report Blocker Button */}
                  <div className="flex items-center gap-2 shrink-0 self-end md:self-start">
                    <button
                      type="button"
                      onClick={() => openProjectTask(project)}
                      className="px-3 py-1.5 rounded-lg bg-accent text-on-accent text-[11px] font-semibold flex items-center gap-1 cursor-pointer hover:brightness-110"
                    >
                      <Plus size={13} />
                      Assign Task
                    </button>

                    <button
                      type="button"
                      onClick={() => setBlockerTargetProject(project)}
                      className="px-2.5 py-1 rounded-lg bg-surface2 border border-line hover:border-warn text-muted hover:text-warn text-[11px] font-semibold flex items-center gap-1 transition-colors cursor-pointer"
                    >
                      <Flag size={12} />
                      <span>Report Blocker</span>
                    </button>
                  </div>
                </div>

                {/* Progress Bar & Key Stats */}
                <div className="flex flex-col gap-1.5 p-2.5 rounded-lg bg-surface/50 border border-line/40">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-muted font-mono flex items-center gap-1.5">
                      <TrendingUp size={12} className="text-accent" />
                      <span>Delivery Progress</span>
                    </span>
                    <span className="font-mono font-bold text-ink">{project.progress}% Complete</span>
                  </div>

                  <div className="w-full h-1.5 rounded-full bg-surface2 overflow-hidden border border-line/30">
                    <div
                      className={`h-full rounded-full transition-all ${
                        project.health === 'on-track' ? 'bg-good' : project.health === 'at-risk' ? 'bg-warn' : 'bg-bad'
                      }`}
                      style={{ width: `${project.progress}%` }}
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-[10.5px] text-muted pt-1 mt-0.5 border-t border-line/20">
                    <span>Target: <strong className="text-ink font-mono">{project.targetDate}</strong></span>
                    <span>Lead: <strong className="text-ink">{project.lead}</strong> ({project.leadRole})</span>
                    <span>Milestones: <strong className="text-ink font-mono">{completedMilestones}/{project.milestones.length}</strong></span>
                  </div>
                </div>

                {/* Milestones Horizontal Row */}
                <div className="flex flex-col gap-1.5">
                  <span className="text-[10.5px] font-mono uppercase text-muted tracking-wider font-semibold">
                    Key Milestones:
                  </span>
                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-2">
                    {project.milestones.map((ms) => {
                      const isDone = ms.status === 'Completed';
                      const isBlocked = ms.status === 'Blocked';
                      const isInProgress = ms.status === 'In Progress';

                      return (
                        <div
                          key={ms.id}
                          className={`p-2 rounded-lg border text-[11px] flex flex-col justify-between gap-1 ${
                            isDone
                              ? 'bg-good/10 border-good/30'
                              : isBlocked
                              ? 'bg-bad/10 border-bad/30'
                              : isInProgress
                              ? 'bg-accent/10 border-accent/30'
                              : 'bg-surface2/40 border-line/50'
                          }`}
                        >
                          <span className="font-medium text-ink leading-tight">{ms.title}</span>
                          <div className="flex items-center justify-between text-[9.5px] font-mono pt-1 border-t border-line/30">
                            <span className="text-muted">{ms.dueDate}</span>
                            <span
                              className={`font-bold ${
                                isDone
                                  ? 'text-good'
                                  : isBlocked
                                  ? 'text-bad'
                                  : isInProgress
                                  ? 'text-accent'
                                  : 'text-muted'
                              }`}
                            >
                              {ms.status}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Blockers Callout if present */}
                {hasBlockers && (
                  <div className="flex flex-col gap-2 p-2.5 rounded-xl bg-warn/15 border border-warn/40 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-warn flex items-center gap-1.5 text-[11.5px]">
                        <AlertTriangle size={13} className="shrink-0" />
                        <span>Active Blocker ({project.blockers.length}):</span>
                      </span>
                      <span className="text-[9.5px] px-2 py-0.5 rounded-full bg-warn text-black font-bold uppercase">
                        Requires Action
                      </span>
                    </div>

                    {project.blockers.map((blk) => (
                      <div
                        key={blk.id}
                        className="p-2 rounded-lg bg-surface/80 border border-warn/30 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                      >
                        <div className="flex flex-col gap-0.5">
                          <span className="font-bold text-ink text-xs">{blk.title}</span>
                          <span className="text-[11px] text-muted">{blk.impact}</span>
                          <span className="text-[10px] text-muted/80 font-mono">
                            Reported by {blk.reportedBy} · Owner: {blk.owner}
                          </span>
                        </div>

                        <button
                          type="button"
                          onClick={() => handleResolveBlocker(project.id, blk.id)}
                          className="px-2.5 py-1 rounded-lg bg-good/20 border border-good text-good hover:bg-good/30 text-[10.5px] font-bold flex items-center gap-1 self-start sm:self-center transition-colors cursor-pointer shrink-0"
                        >
                          <Check size={12} strokeWidth={2.5} />
                          <span>Resolve</span>
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </Card>

      
      <Drawer
        isOpen={Boolean(taskProject)}
        onClose={() => {
          if (!taskSaving) setTaskProject(null);
        }}
        title="Assign Project Task"
        subtitle={taskProject?.title || ''}
        width="460px"
      >
        <form
          onSubmit={handleProjectTaskSubmit}
          className="flex flex-col gap-4 text-xs"
        >
          <FormField label="Task Title" id="pt-title" required>
            <input
              id="pt-title"
              required
              value={taskForm.title}
              onChange={e => setTaskForm(prev => ({
                ...prev, title: e.target.value
              }))}
              placeholder="Enter task title"
              className="w-full rounded-lg border border-line bg-surface2 px-3 py-2.5 text-ink outline-none focus:border-accent"
            />
          </FormField>

          <FormField label="Employee Category" id="pt-category">
            <select
              id="pt-category"
              value={taskCategory}
              onChange={e => {
                setTaskCategory(e.target.value);
                setTaskForm(prev => ({
                  ...prev, assigneeId: ''
                }));
              }}
              className="w-full rounded-lg border border-line bg-surface2 px-3 py-2.5 text-ink"
            >
              <option value="all">All Eligible Employees</option>
              <option value="lead">Team Leads</option>
              <option value="employee">Employees</option>
              <option value="new">New Joiners (Last 30 Days)</option>
            </select>
          </FormField>

          <FormField label="Assign To" id="pt-assignee" required>
            <SearchEmployeeSelect
              employees={eligibleTaskEmployees}
              value={taskForm.assigneeId}
              loading={taskLoading}
              disabled={taskLoading || taskSaving}
              clearable
              placeholder="Search employee name or ID"
              emptyMessage="No eligible employees in this category."
              onChange={assigneeId => setTaskForm(prev => ({
                ...prev, assigneeId
              }))}
            />
          </FormField>

          <FormField label="Description" id="pt-description">
            <textarea
              id="pt-description"
              rows={4}
              value={taskForm.description}
              onChange={e => setTaskForm(prev => ({
                ...prev, description: e.target.value
              }))}
              placeholder="Enter task requirements"
              className="w-full rounded-lg border border-line bg-surface2 px-3 py-2.5 text-ink outline-none focus:border-accent resize-y"
            />
          </FormField>

          <div className="grid grid-cols-2 gap-3">
            <FormField label="Priority" id="pt-priority">
              <select
                id="pt-priority"
                value={taskForm.priority}
                onChange={e => setTaskForm(prev => ({
                  ...prev, priority: e.target.value
                }))}
                className="w-full rounded-lg border border-line bg-surface2 px-3 py-2.5 text-ink"
              >
                <option>High</option>
                <option>Medium</option>
                <option>Low</option>
              </select>
            </FormField>

            <FormField label="Due Date" id="pt-due" required>
              <input
                id="pt-due"
                type="date"
                required
                value={taskForm.dueDate}
                onChange={e => setTaskForm(prev => ({
                  ...prev, dueDate: e.target.value
                }))}
                className="w-full rounded-lg border border-line bg-surface2 px-3 py-2.5 text-ink"
              />
            </FormField>
          </div>

          {taskError && (
            <p role="alert" className="text-bad text-xs">
              {taskError}
            </p>
          )}

          <div className="flex justify-end gap-2 pt-4 border-t border-line">
            <button
              type="button"
              disabled={taskSaving}
              onClick={() => setTaskProject(null)}
              className="px-4 py-2 rounded-lg border border-line text-muted"
            >
              Cancel
            </button>

            <button
              type="submit"
              disabled={taskSaving || taskLoading || !taskForm.assigneeId}
              className="px-4 py-2 rounded-lg bg-accent text-on-accent font-semibold disabled:opacity-50"
            >
              {taskSaving ? 'Assigning...' : 'Assign Task'}
            </button>
          </div>
        </form>
      </Drawer>

{/* 4. Report Blocker Drawer */}
      <Drawer
        isOpen={Boolean(blockerTargetProject)}
        onClose={() => setBlockerTargetProject(null)}
        title="Report Project Blocker"
        subtitle={blockerTargetProject?.title || 'Engineering Initiative'}
        width="460px"
      >
        <form onSubmit={handleAddBlocker} className="flex flex-col gap-3.5 text-xs">
          <FormField label="Blocker Title / Issue" id="blk-title" required>
            <input
              id="blk-title"
              type="text"
              value={blockerForm.title}
              onChange={(e) => setBlockerForm({ ...blockerForm, title: e.target.value })}
              placeholder="e.g. AWS DirectConnect VPC peering latency timeout"
              className="w-full bg-surface2 text-ink text-xs px-3 py-2 rounded-xl border border-line focus:border-accent outline-none"
              required
            />
          </FormField>

          <FormField label="Severity Level" id="blk-sev" required>
            <select
              id="blk-sev"
              value={blockerForm.severity}
              onChange={(e) => setBlockerForm({ ...blockerForm, severity: e.target.value })}
              className="w-full bg-surface2 text-ink text-xs px-3 py-2 rounded-xl border border-line focus:border-accent outline-none font-sans"
            >
              <option value="Critical">Critical — Blocks deployment / releases</option>
              <option value="High">High — Impacts secondary milestones</option>
              <option value="Medium">Medium — Minor technical impediment</option>
            </select>
          </FormField>

          <FormField label="Business & Delivery Impact" id="blk-impact" required>
            <Textarea
              id="blk-impact"
              rows={2}
              value={blockerForm.impact}
              onChange={(e) => setBlockerForm({ ...blockerForm, impact: e.target.value })}
              placeholder="e.g. Halts multi-region failover tests in Hyderabad DR site..."
              required
            />
          </FormField>

          <FormField label="Assigned Resolution Owner / Team" id="blk-owner" required>
            <input
              id="blk-owner"
              type="text"
              value={blockerForm.owner}
              onChange={(e) => setBlockerForm({ ...blockerForm, owner: e.target.value })}
              placeholder="e.g. Network Infrastructure Team / DevOps"
              className="w-full bg-surface2 text-ink text-xs px-3 py-2 rounded-xl border border-line focus:border-accent outline-none"
              required
            />
          </FormField>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-line mt-1">
            <button
              type="button"
              onClick={() => setBlockerTargetProject(null)}
              className="px-3.5 py-2 rounded-xl bg-surface2 text-muted hover:text-ink text-xs font-semibold transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-3.5 py-2 rounded-xl font-bold text-xs shadow-sm hover:brightness-110 active:scale-95 transition-all flex items-center gap-1.5 cursor-pointer"
              style={{
                backgroundColor: 'var(--accent)',
                color: 'var(--on-accent)',
              }}
            >
              <Flag size={13} />
              <span>Submit Blocker</span>
            </button>
          </div>
        </form>
      </Drawer>

      {/* 5. Create Project Drawer */}
      <Drawer
        isOpen={isNewProjectOpen}
        onClose={() => setIsNewProjectOpen(false)}
        title="Create New Project Initiative"
        width="460px"
      >
        <form onSubmit={handleCreateProject} className="flex flex-col gap-3.5 text-xs">
          <FormField label="Project Title" id="np-title" required>
            <input
              id="np-title"
              type="text"
              value={newProjectForm.title}
              onChange={(e) => setNewProjectForm({ ...newProjectForm, title: e.target.value })}
              placeholder="e.g. Graph Database Recommendation Engine"
              className="w-full bg-surface2 text-ink text-xs px-3 py-2 rounded-xl border border-line focus:border-accent outline-none"
              required
            />
          </FormField>

          <div className="grid grid-cols-2 gap-3">
            <FormField label="Project Code" id="np-code" required>
              <input
                id="np-code"
                type="text"
                value={newProjectForm.code}
                onChange={(e) => setNewProjectForm({ ...newProjectForm, code: e.target.value.toUpperCase() })}
                placeholder="e.g. GRAPH"
                className="w-full bg-surface2 text-ink text-xs px-3 py-2 rounded-xl border border-line focus:border-accent outline-none font-mono"
              />
            </FormField>

            <FormField label="Target Delivery Date" id="np-date" required>
              <input
                id="np-date"
                type="date"
                required
                value={newProjectForm.targetDate}
                onChange={(e) => setNewProjectForm({ ...newProjectForm, targetDate: e.target.value })}
                className="w-full bg-surface2 text-ink text-xs px-3 py-2 rounded-xl border border-line focus:border-accent outline-none font-mono"
              />
            </FormField>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <FormField label="Pod / Guild" id="np-pod" required>
              <select
                id="np-pod"
                value={newProjectForm.pod}
                onChange={(e) => setNewProjectForm({ ...newProjectForm, pod: e.target.value })}
                className="w-full bg-surface2 text-ink text-xs px-3 py-2 rounded-xl border border-line focus:border-accent outline-none font-sans"
              >
                <option value="Frontend Guild">Frontend Guild</option>
                <option value="Platform Pod">Platform Pod</option>
                <option value="Core Backend Pod">Core Backend Pod</option>
                <option value="Quality Pod">Quality Pod</option>
              </select>
            </FormField>

            <FormField label="Lead Engineer" id="np-lead" required>
              <SearchEmployeeSelect
                value={newProjectForm.leadId}
                employees={leadEmployees}
                loading={isLoadingLeads}
                disabled={isLoadingLeads || Boolean(leadLoadError)}
                error={Boolean(leadLoadError)}
                clearable
                showChevron={false}
                placeholder="Search by Employee Name or ID"
                emptyMessage={leadLoadError || 'No matching eligible employees.'}
                onChange={(leadId) => setNewProjectForm((current) => ({ ...current, leadId }))}
              />
              {leadLoadError && (
                <p role="alert" className="mt-1 text-[11px] text-bad">
                  {leadLoadError}
                </p>
              )}
            </FormField>
          </div>

          <FormField label="Project Scope & Architecture Overview" id="np-desc" required>
            <Textarea
              id="np-desc"
              rows={3}
              value={newProjectForm.description}
              onChange={(e) => setNewProjectForm({ ...newProjectForm, description: e.target.value })}
              placeholder="Technical objectives, expected latency reduction, service dependencies..."
            />
          </FormField>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-line mt-1">
            <button
              type="button"
              onClick={() => setIsNewProjectOpen(false)}
              className="px-3.5 py-2 rounded-xl bg-surface2 text-muted hover:text-ink text-xs font-semibold transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-3.5 py-2 rounded-xl font-bold text-xs shadow-sm hover:brightness-110 active:scale-95 transition-all flex items-center gap-1.5 cursor-pointer"
              style={{
                backgroundColor: 'var(--accent)',
                color: 'var(--on-accent)',
              }}
            >
              <Send size={13} />
              <span>Create Project</span>
            </button>
          </div>
        </form>
      </Drawer>
    </div>
  );
}