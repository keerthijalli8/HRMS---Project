import React, { useEffect, useState } from 'react';
import { apiClient, getStoredToken } from '../../../api/index.js';
import { subscribeLiveSync } from '../../../services/liveSync.js';
import Card from '../components/Card';
import Tag from '../components/Tag';
import Avatar from '../components/Avatar';
import Drawer from '../components/Drawer';
import FormField from '../components/FormField';
import Textarea from '../components/Textarea';
import { initialProjects } from '../data/projects';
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

// ============================================================
// DUMMY FALLBACK DATA
// ============================================================

const DUMMY_PROJECTS = [
  {
    id: 'PRJ-01',
    code: 'HRMS',
    title: 'HRMS SuperAdmin & Team Lead Portal',
    pod: 'Frontend Guild',
    lead: 'Vinay Rayapudi',
    leadRole: 'Team Lead',
    priority: 'High',
    status: 'On Track',
    health: 'on-track',
    progress: 78,
    startDate: '01 Oct 2026',
    targetDate: '2026-12-30',
    description: 'End-to-end workforce management system featuring attendance tracking, leave workflows, timesheets, and performance analytics.',
    teamMembers: [
      { id: 'EMP001', name: 'Rahul Sharma', avatar: 'RS', role: 'Frontend' },
      { id: 'EMP002', name: 'Priya Verma', avatar: 'PV', role: 'Backend' }
    ],
    milestones: [
      { id: 'm-1', title: 'Attendance & Biometric Sync', dueDate: '15 Nov 2026', status: 'Completed' },
      { id: 'm-2', title: '3-Step Leave Approval SLA', dueDate: '28 Nov 2026', status: 'Completed' },
      { id: 'm-3', title: 'Payroll & Payslip Generation', dueDate: '15 Dec 2026', status: 'In Progress' },
      { id: 'm-4', title: 'Production Rollout', dueDate: '30 Dec 2026', status: 'Upcoming' }
    ],
    blockers: []
  },
  {
    id: 'PRJ-02',
    code: 'KRE',
    title: 'Kanakadurga Real Estate Web Platform',
    pod: 'Platform Pod',
    lead: 'Priya Verma',
    leadRole: 'Backend Lead',
    priority: 'Critical',
    status: 'At Risk',
    health: 'at-risk',
    progress: 55,
    startDate: '15 Oct 2026',
    targetDate: '2027-01-15',
    description: 'Interactive property showcase portal for Amaravati developments with virtual tours, plot availability maps, and lead capture.',
    teamMembers: [
      { id: 'EMP002', name: 'Priya Verma', avatar: 'PV', role: 'Lead' },
      { id: 'EMP003', name: 'Kiran Kumar', avatar: 'KK', role: 'UI/UX' }
    ],
    milestones: [
      { id: 'm-5', title: 'UI/UX Wireframes & Branding', dueDate: '01 Nov 2026', status: 'Completed' },
      { id: 'm-6', title: 'Interactive Map Pin Integration', dueDate: '05 Dec 2026', status: 'Blocked' },
      { id: 'm-7', title: 'CRM Lead Webhook Sync', dueDate: '22 Dec 2026', status: 'In Progress' },
      { id: 'm-8', title: 'Public Beta Launch', dueDate: '15 Jan 2027', status: 'Upcoming' }
    ],
    blockers: [
      {
        id: 'blk-101',
        title: 'GIS Parcel Boundary API Rate Limiting',
        severity: 'High',
        reportedBy: 'Priya Verma',
        reportedAt: 'Yesterday',
        impact: 'Delays interactive plot selection rendering on mobile viewports.',
        owner: 'Platform Infra Team',
        status: 'Open'
      }
    ]
  },
  {
    id: 'PRJ-03',
    code: 'GATE',
    title: 'Zero-Trust VPN & Network Telemetry',
    pod: 'Core Backend Pod',
    lead: 'Ananya Reddy',
    leadRole: 'QA & SecOps Lead',
    priority: 'Medium',
    status: 'On Track',
    health: 'on-track',
    progress: 92,
    startDate: '10 Sep 2026',
    targetDate: '2026-12-10',
    description: 'Enterprise WireGuard tunnel monitoring and automated SNMP switch health alerting across Hyderabad and Vijayawada offices.',
    teamMembers: [
      { id: 'EMP004', name: 'Ananya Reddy', avatar: 'AR', role: 'Lead' }
    ],
    milestones: [
      { id: 'm-9', title: 'FortiGate & Cisco SNMP Polling', dueDate: '20 Oct 2026', status: 'Completed' },
      { id: 'm-10', title: 'Prometheus Alertmanager Rules', dueDate: '25 Nov 2026', status: 'Completed' },
      { id: 'm-11', title: 'Final Failover Drill', dueDate: '10 Dec 2026', status: 'In Progress' }
    ],
    blockers: []
  }
];

export default function Projects({ employees = [], onTriggerToast }) {
  const [projects, setProjects] = useState(() =>
    Array.isArray(initialProjects) && initialProjects.length > 0
      ? initialProjects
      : DUMMY_PROJECTS
  );
  const [statusFilter, setStatusFilter] = useState('all'); // 'all' | 'on-track' | 'at-risk' | 'behind'
  const [selectedProject, setSelectedProject] = useState(null);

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
    lead: 'Rahul Sharma',
    priority: 'High',
    targetDate: '2026-12-30',
    description: '',
  });

  useEffect(() => {
    let active = true;
    const syncProjects = () => {
      const token = getStoredToken();
      if (!token || token.startsWith('hrms-test-only:')) return Promise.resolve();
      return apiClient
        .get('/v1/projects')
        .then((res) => {
          if (!active || !Array.isArray(res?.data) || !res.data.length) return;
          setProjects(
            res.data.map((p) => ({
              ...(p.meta || {}),
              id: p.id,
              code: p.code,
              title: p.title || p.name,
              pod: p.department || 'Engineering',
              lead: p.leadName || 'Manager',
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
    if (!newProjectForm.title.trim()) return;

    const created = {
      id: `PRJ-${Date.now().toString().slice(-2)}`,
      code: newProjectForm.code || newProjectForm.title.slice(0, 4).toUpperCase(),
      title: newProjectForm.title,
      pod: newProjectForm.pod,
      lead: newProjectForm.lead,
      leadRole: 'Lead Engineer',
      priority: newProjectForm.priority,
      status: 'On Track',
      health: 'on-track',
      progress: 0,
      startDate: new Date().toISOString().slice(0, 10),
      targetDate: newProjectForm.targetDate,
      description: newProjectForm.description || 'Sprint initiative in progress.',
      teamMembers: [
        { id: 'EMP001', name: newProjectForm.lead, avatar: newProjectForm.lead.slice(0, 2).toUpperCase(), role: 'Lead' },
      ],
      milestones: [
        { id: `m-${Date.now()}-1`, title: 'Technical Architecture & Scope RFC', dueDate: '12 Dec 2026', status: 'In Progress' },
        { id: `m-${Date.now()}-2`, title: 'Staging Alpha Milestone', dueDate: newProjectForm.targetDate, status: 'Upcoming' },
      ],
      blockers: [],
    };

    const token = getStoredToken();
    if (token && !token.startsWith('hrms-test-only:')) {
      try {
        const res = await apiClient.post('/v1/projects', {
          code: created.code,
          name: created.title,
          department: created.pod,
          description: created.description,
          leadName: created.lead,
          priority: created.priority,
          status: created.status,
          health: created.health,
          progress: created.progress,
          startDate: created.startDate,
          targetDate: created.targetDate,
          members: created.teamMembers,
          milestones: created.milestones,
          blockers: created.blockers,
        });
        if (res?.id) created.id = res.id;
      } catch (err) {
        notify(err?.message || 'Saved locally; project API unavailable.');
      }
    }

    setProjects([created, ...projects]);
    setIsNewProjectOpen(false);
    setNewProjectForm({
      title: '',
      code: '',
      pod: 'Frontend Guild',
      lead: 'Rahul Sharma',
      priority: 'High',
      targetDate: '2026-12-30',
      description: '',
    });
    notify(`Created project: "${created.title}"`);
  };

  return (
    <div className="flex flex-col gap-4 w-full">
      {/* 1. Top Strip: Description & Quick Action */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-2 border-b border-line/40">
        <div>
          <p className="text-[12.5px] text-muted">
            Track milestone delivery, sprint deadlines, technical dependencies, and active blockers.
          </p>
        </div>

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
        subtitle="Sprint roadmap milestones and blocker management"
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
        subtitle="Sprint Engineering Deliverables"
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
              <select
                id="np-lead"
                value={newProjectForm.lead}
                onChange={(e) => setNewProjectForm({ ...newProjectForm, lead: e.target.value })}
                className="w-full bg-surface2 text-ink text-xs px-3 py-2 rounded-xl border border-line focus:border-accent outline-none font-sans"
              >
                <option value="Rahul Sharma">Rahul Sharma (Frontend Lead)</option>
                <option value="Priya Verma">Priya Verma (Backend Lead)</option>
                <option value="Kiran Kumar">Kiran Kumar (Design Lead)</option>
                <option value="Ananya Reddy">Ananya Reddy (QA Lead)</option>
              </select>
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