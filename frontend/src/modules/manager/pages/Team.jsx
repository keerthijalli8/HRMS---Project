import React, { useState, useEffect, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import Card from '../components/Card';
import Tabs from '../components/Tabs';
import StatusPill from '../components/StatusPill';
import Tag from '../components/Tag';
import Avatar from '../components/Avatar';
import Progress from '../components/Progress';
import TeamCard from '../components/team/TeamCard';
import TeamDetailView from '../components/team/TeamDetailView';
import OrgHierarchyPanel from '../components/OrgHierarchyPanel';
import { getAllTeamsWithStats, getTeamWithMembers } from '../data/teams';
import { hasBackendSession } from '../../../api/index.js';
import {
  Search,
  Cake,
  Award,
  AlertTriangle,
  UserPlus,
  GraduationCap,
  Briefcase,
  ChevronRight,
  ShieldAlert,
  ShieldCheck,
  Users,
  Layers,
  Sparkles,
  X,
} from 'lucide-react';

function TeamMilestonesCard({
  teamLife,
  employees,
  onSelectEmployee,
  onTriggerToast,
  showTeamsExtras = false,
}) {
  const birthdays = teamLife?.birthdays || [];
  const anniversaries = teamLife?.anniversaries || [];
  const probations = teamLife?.probationsDue || [];
  const openHiring = teamLife?.openHiring || [];
  const attritionRisks = teamLife?.attritionRisks || [];

  return (
    <Card dataW="life" title="Team Life & Milestones">
      {/* Birthdays & Work Anniversaries */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="p-3.5 rounded-xl bg-[var(--card-bg)] border border-line flex flex-col gap-2.5 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-7 h-7 rounded-lg bg-accent/10 border border-accent/25 text-accent flex items-center justify-center shrink-0">
                <Cake size={14} />
              </span>
              <span className="text-[12.5px] font-semibold text-ink truncate">
                Upcoming Birthdays
              </span>
            </div>
            <span className="text-[11px] font-semibold tabular-nums text-muted shrink-0">
              {birthdays.length}
            </span>
          </div>

          {birthdays.length === 0 ? (
            <span className="text-[12px] text-muted py-1">No upcoming birthdays</span>
          ) : (
            <div className="flex flex-col divide-y divide-line/60">
              {birthdays.map((b, idx) => (
                <div key={idx} className="flex items-center justify-between gap-2 text-[12px] py-2 first:pt-0 last:pb-0">
                  <div className="flex flex-col min-w-0">
                    <span className="font-semibold text-ink truncate">{b.name}</span>
                    <span className="text-muted text-[11px] tabular-nums">{b.date}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => onTriggerToast && onTriggerToast(`Birthday greeting sent to ${b.name}! 🎉`)}
                    className="px-2.5 py-1 rounded-lg bg-accent/10 hover:bg-accent hover:text-on-accent text-accent text-[11px] font-semibold border border-accent/25 transition-all shrink-0 cursor-pointer"
                  >
                    Wish
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="p-3.5 rounded-xl bg-[var(--card-bg)] border border-line flex flex-col gap-2.5 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-7 h-7 rounded-lg bg-accent/10 border border-accent/25 text-accent flex items-center justify-center shrink-0">
                <Award size={14} />
              </span>
              <span className="text-[12.5px] font-semibold text-ink truncate">
                Work Anniversaries
              </span>
            </div>
            <span className="text-[11px] font-semibold tabular-nums text-muted shrink-0">
              {anniversaries.length}
            </span>
          </div>

          {anniversaries.length === 0 ? (
            <span className="text-[12px] text-muted py-1">No upcoming anniversaries</span>
          ) : (
            <div className="flex flex-col divide-y divide-line/60">
              {anniversaries.map((a, idx) => (
                <div key={idx} className="flex items-center justify-between gap-2 text-[12px] py-2 first:pt-0 last:pb-0">
                  <div className="flex flex-col min-w-0">
                    <span className="font-semibold text-ink truncate">{a.name}</span>
                    <span className="text-muted text-[11px] tabular-nums">
                      {a.date} ({a.years})
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => onTriggerToast && onTriggerToast(`Congratulated ${a.name} on ${a.years}! 🏆`)}
                    className="px-2.5 py-1 rounded-lg bg-accent/10 hover:bg-accent hover:text-on-accent text-accent text-[11px] font-semibold border border-accent/25 transition-all shrink-0 cursor-pointer"
                  >
                    Congratulate
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Probation Confirmation Due */}
      <div className="p-3.5 rounded-xl bg-[var(--card-bg)] border border-line flex flex-col gap-2 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-7 h-7 rounded-lg bg-warn/15 border border-warn/30 text-warn flex items-center justify-center shrink-0">
              <AlertTriangle size={14} />
            </span>
            <span className="text-[12.5px] font-semibold text-ink">
              Probation Confirmation Due
            </span>
          </div>
          <span className="px-2 py-0.5 rounded-full bg-warn/15 text-warn border border-warn/30 text-[11px] font-semibold tabular-nums shrink-0">
            {probations.length} due
          </span>
        </div>

        {probations.length === 0 ? (
          <span className="text-[12px] text-muted">No probation confirmations due.</span>
        ) : (
          <div className="flex flex-col divide-y divide-line/60">
            {probations.map((p, idx) => (
              <div key={idx} className="flex flex-wrap items-center justify-between gap-2 text-[12px] py-2 first:pt-0 last:pb-0">
                <div className="flex flex-col min-w-0">
                  <span className="font-semibold text-ink">
                    {p.name} <span className="text-muted font-normal">({p.role})</span>
                  </span>
                  <span className="text-muted text-[11px] tabular-nums">Due {p.dueDate}</span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const emp = employees.find((e) => e.name === p.name);
                    if (emp) onSelectEmployee(emp);
                  }}
                  className="px-2.5 py-1 rounded-lg bg-warn text-on-accent text-[11px] font-semibold hover:brightness-105 transition-all cursor-pointer shrink-0"
                >
                  Open Review
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {showTeamsExtras ? (
        <>
          {/* Open Hiring Requests */}
          <div className="flex flex-col gap-2.5 pt-3 border-t border-line/70">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11.5px] font-semibold uppercase tracking-wider text-muted flex items-center gap-1.5">
                <Briefcase size={13} className="text-accent" />
                <span>Open Hiring Requisitions</span>
              </span>
              <span className="text-[11.5px] text-accent font-semibold tabular-nums">
                {openHiring.length} Active
              </span>
            </div>

            {openHiring.length === 0 ? (
              <span className="text-[12px] text-muted">No open hiring requisitions.</span>
            ) : (
              <div className="flex flex-col gap-2">
                {openHiring.map((h, idx) => (
                  <div
                    key={idx}
                    className="p-3 rounded-lg bg-surface2/60 border border-line flex items-center justify-between gap-2 text-[12px]"
                  >
                    <div className="flex flex-col min-w-0">
                      <span className="font-semibold text-ink">{h.role}</span>
                      <span className="text-muted text-[11px]">{h.stage}</span>
                    </div>
                    <Tag>{h.applicants} candidates</Tag>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Mandatory Compliance Training */}
          <div className="flex flex-col gap-2 pt-3 border-t border-line/70">
            <div className="flex items-center justify-between gap-2 text-[12px]">
              <span className="text-muted flex items-center gap-1.5 font-medium">
                <GraduationCap size={14} className="text-accent" />
                <span>{teamLife?.trainingProgress?.title || 'Compliance Training'}</span>
              </span>
              <span className="font-semibold tabular-nums text-ink">
                {teamLife?.trainingProgress?.completed ?? 0} / {teamLife?.trainingProgress?.total ?? employees.length} ({teamLife?.trainingProgress?.percentage ?? 0}%)
              </span>
            </div>
            <Progress value={teamLife?.trainingProgress?.percentage ?? 0} max={100} height={7} />
          </div>
        </>
      ) : (
        <div className="flex flex-col gap-2 pt-3 border-t border-line/70">
          <span className="text-[11.5px] font-semibold uppercase tracking-wider text-muted flex items-center gap-1.5">
            <ShieldAlert size={13} className="text-warn" />
            <span>Attrition Risk &amp; Retention Flags</span>
          </span>

          {attritionRisks.length === 0 ? (
            <span className="text-[12px] text-muted">No retention flags currently recorded.</span>
          ) : (
            <div className="flex flex-col gap-2">
              {attritionRisks.map((risk, idx) => (
                <div
                  key={idx}
                  className="p-2.5 rounded-lg bg-surface2/60 border border-line flex items-start gap-2.5"
                >
                  <StatusPill status={risk.level === 'bad' ? 'behind' : 'at-risk'} />
                  <div className="flex flex-col min-w-0">
                    <span className="text-[12.5px] font-semibold text-ink">{risk.name}</span>
                    <span className="text-[11.5px] text-muted leading-snug">{risk.reason}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </Card>
  );
}

export default function Team({
  employees,
  onSelectEmployee,
  teamLife,
  searchQuery,
  onSearchChange,
  onTriggerToast,
  pendingRequests = [],
  approvedRequests = [],
  onApprove,
  onReject,
  onNavigate,
}) {
  const [searchParams, setSearchParams] = useSearchParams();
  // View mode: 'teams' | 'hierarchy' | 'directory'
  const [viewMode, setViewMode] = useState('teams');
  const [roleFilter, setRoleFilter] = useState('All');

  // Selected team ID for deep dive into team details
  const [selectedTeamId, setSelectedTeamId] = useState(() => searchParams.get('team') || null);

  // Department filter for teams grid
  const [deptFilter, setDeptFilter] = useState('All');

  // State filter for flat directory
  const [selectedState, setSelectedState] = useState('All');
  const [internalSearch, setInternalSearch] = useState('');

  // Synchronize URL query param
  useEffect(() => {
    setSelectedTeamId(searchParams.get('team') || null);
  }, [searchParams]);

  // Compute all teams with live stats
  const allTeams = useMemo(() => {
    return getAllTeamsWithStats(employees);
  }, [employees]);

  // Selected team object if a team is clicked
  const selectedTeam = useMemo(() => {
    if (!selectedTeamId) return null;
    return getTeamWithMembers(selectedTeamId, employees);
  }, [selectedTeamId, employees]);

  // Handler to select a team and update URL query
  const handleSelectTeam = (team) => {
    const id = team ? team.id : null;
    setSelectedTeamId(id);
    const next = new URLSearchParams(searchParams);
    if (id) {
      next.set('team', id);
    } else {
      next.delete('team');
    }
    setSearchParams(next);
  };

  const backend = hasBackendSession();
  const stateTabs = useMemo(() => {
    if (!backend) {
      return [
        { id: 'All', label: 'All States' },
        { id: 'Karnataka', label: 'Karnataka' },
        { id: 'Telangana', label: 'Telangana' },
        { id: 'Maharashtra', label: 'Maharashtra' },
      ];
    }
    const states = Array.from(new Set(employees.map((e) => e.state).filter(Boolean)));
    return [{ id: 'All', label: 'All States' }, ...states.map((s) => ({ id: s, label: s }))];
  }, [backend, employees]);

  const deptTabs = useMemo(() => {
    if (!backend) {
      return [
        { id: 'All', label: 'All Pods', count: allTeams.length },
        { id: 'Human Resources', label: 'HR' },
        { id: 'Engineering', label: 'Engineering' },
        { id: 'Platform', label: 'Platform' },
        { id: 'Quality Assurance', label: 'QA' },
        { id: 'Product Design', label: 'Design' },
        { id: 'Data & BI', label: 'Data' },
      ];
    }
    return [
      { id: 'All', label: 'All Pods', count: allTeams.length },
      ...allTeams.map((t) => ({ id: t.department, label: t.shortName, count: t.stats.total })),
    ];
  }, [backend, allTeams]);

  const roleTabs = [
    { id: 'All', label: 'All Roles' },
    { id: 'HR', label: 'HRs' },
    { id: 'Team Lead', label: 'Team Leads' },
    { id: 'Employee', label: 'Employees' },
  ];

  // Combined search (from header or local card search)
  const activeSearch = (internalSearch || searchQuery || '').trim();

  // Filtered teams list
  const filteredTeams = allTeams.filter((t) => {
    if (deptFilter !== 'All' && t.department !== deptFilter) return false;
    if (activeSearch) {
      const q = activeSearch.toLowerCase();
      const matchName = t.name.toLowerCase().includes(q);
      const matchLead = t.leadName.toLowerCase().includes(q);
      const matchShort = t.shortName.toLowerCase().includes(q);
      const matchDept = t.department.toLowerCase().includes(q);
      const matchProj = t.activeProjects.some((p) => p.toLowerCase().includes(q));
      return matchName || matchLead || matchShort || matchDept || matchProj;
    }
    return true;
  });

  const filteredEmployees = employees.filter((emp) => {
    // Role Tier filter
    if (roleFilter !== 'All' && emp.orgRole !== roleFilter) {
      return false;
    }
    // State filter
    if (selectedState !== 'All' && emp.state !== selectedState) {
      return false;
    }
    // Search query
    if (activeSearch.trim()) {
      const q = activeSearch.toLowerCase();
      const matchName = emp.name.toLowerCase().includes(q);
      const matchRole = emp.role.toLowerCase().includes(q);
      const matchLoc = emp.location.toLowerCase().includes(q);
      const matchDept = emp.department.toLowerCase().includes(q);
      return matchName || matchRole || matchLoc || matchDept;
    }
    return true;
  });

  // IF A TEAM IS SELECTED -> Render Full Team Detail View!
  if (selectedTeam) {
    return (
      <TeamDetailView
        team={selectedTeam}
        allTeams={allTeams}
        onBack={() => handleSelectTeam(null)}
        onSelectTeam={handleSelectTeam}
        onSelectEmployee={onSelectEmployee}
        onTriggerToast={onTriggerToast}
        teamLife={teamLife}
      />
    );
  }

  const viewTabs = [
    { id: 'teams', label: 'Teams View', count: `${allTeams.length} Pods`, icon: Layers },
    { id: 'hierarchy', label: 'Role Hierarchy', sub: 'HRs · Leads · Employees', icon: ShieldCheck },
    { id: 'directory', label: 'All Directory', count: employees.length, icon: Users },
    { id: 'changes', label: 'Vacancies & Workforce Changes', icon: UserPlus },
  ];

  return (
    <div className="flex flex-col gap-4 w-full min-w-0">
      {/* Top View Mode Switcher Tabs */}
      <div className="w-full">
        <div
          role="tablist"
          aria-label="Teams sections"
          className="inline-flex items-center gap-1.5 p-1.5 rounded-xl bg-[var(--card-bg)] border border-line shadow-[0_1px_2px_rgba(15,23,42,0.03)] overflow-x-auto scrollbar-none max-w-full"
        >
          {viewTabs.map((tab) => {
            const TabIcon = tab.icon;
            const isActive = viewMode === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => setViewMode(tab.id)}
                className={`min-h-[36px] px-3.5 py-1.5 rounded-lg text-[13px] transition-all border inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                  isActive
                    ? 'mgr-tab-active bg-accent/10 text-accent border-accent/30 font-semibold'
                    : 'text-muted border-transparent hover:text-ink hover:bg-surface2/70 font-medium'
                }`}
              >
                <TabIcon size={14} className={isActive ? 'text-accent shrink-0' : 'text-muted shrink-0'} />
                <span>{tab.label}</span>
                {tab.count !== undefined && (
                  <span
                    className={`px-2 py-0.5 rounded-full text-[11px] font-semibold tabular-nums leading-none ${
                      isActive
                        ? 'mgr-tab-badge-active bg-accent/15 text-accent'
                        : 'bg-surface2 text-muted'
                    }`}
                  >
                    {tab.count}
                  </span>
                )}
                {tab.sub && (
                  <span className="hidden xl:inline text-[11px] opacity-80 font-normal">
                    ({tab.sub})
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* VIEW MODE 2: ROLE HIERARCHY VIEW (HRs · TEAM LEADS · EMPLOYEES) */}
      {viewMode === 'hierarchy' ? (
        <div className="standard-grid-2col w-full">
          <div className="grid-col-span-2">
            <OrgHierarchyPanel
              dataW="roles-team"
              employees={employees}
              pendingRequests={pendingRequests}
              approvedRequests={approvedRequests}
              onApprove={onApprove}
              onReject={onReject}
              onSelectEmployee={onSelectEmployee}
              onNavigate={onNavigate}
            />
          </div>
        </div>
      ) : viewMode === 'changes' ? (
        backend ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 w-full">
            <Card
              title="Open Vacancies & Headcount Requisitions"
            >
              <div className="py-10 text-center text-[13px] text-muted">
                No open requisitions recorded in database.
              </div>
            </Card>
            <Card
              title="Workforce Changes & Promotions"
            >
              <div className="py-10 text-center text-[13px] text-muted">
                No workforce changes recorded in database.
              </div>
            </Card>
          </div>
        ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 w-full">
          {/* Card 1: Open Headcount Requisitions */}
          <Card
            title="Open Engineering Vacancies & Headcount Requisitions"
            action={
              <button
                type="button"
                onClick={() => onTriggerToast && onTriggerToast('Opened requisition request modal')}
                className="px-3 py-1.5 rounded-xl bg-accent text-on-accent text-[12px] font-bold shadow-sm hover:opacity-90 transition-opacity cursor-pointer"
              >
                + New Requisition
              </button>
            }
          >
            <div className="flex flex-col gap-3">
              {[
                {
                  title: 'Senior Staff Distributed Systems Engineer',
                  pod: 'Platform Pod',
                  openings: 2,
                  hiringManager: 'Lokesh Kumar',
                  recruiter: 'Sunita Rao (People Ops)',
                  stage: 'Final Round Interviewing',
                  priority: 'Critical',
                  postedDate: '15 Oct 2026',
                  skills: ['Go', 'Kubernetes', 'gRPC', 'Distributed Storage'],
                },
                {
                  title: 'Senior React / Micro-frontends Engineer',
                  pod: 'Frontend Guild',
                  openings: 1,
                  hiringManager: 'Sneha Reddy',
                  recruiter: 'Sunita Rao (People Ops)',
                  stage: 'Technical Evaluation',
                  priority: 'High',
                  postedDate: '22 Oct 2026',
                  skills: ['React 18', 'TypeScript', 'Turborepo', 'Tailwind'],
                },
                {
                  title: 'Lead QA Automation Architect',
                  pod: 'Quality Pod',
                  openings: 1,
                  hiringManager: 'Rahul Verma',
                  recruiter: 'Sunita Rao (People Ops)',
                  stage: 'Profile Screening',
                  priority: 'Medium',
                  postedDate: '01 Nov 2026',
                  skills: ['Playwright', 'K6 Load Testing', 'CI/CD Pipelines'],
                },
              ].map((vac, idx) => (
                <div key={idx} className="p-3.5 rounded-xl bg-surface2/50 border border-line flex flex-col gap-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h4 className="font-bold text-[13.5px] text-ink">{vac.title}</h4>
                      <span className="text-[11.5px] text-muted">{vac.pod} · Hiring Mgr: {vac.hiringManager}</span>
                    </div>
                    <span className="px-2 py-0.5 rounded-full text-[10.5px] font-bold bg-accent/15 text-accent border border-accent/30 font-mono">
                      {vac.openings} Openings
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5 flex-wrap mt-1">
                    {vac.skills.map((s, sIdx) => (
                      <span key={sIdx} className="px-2 py-0.5 rounded text-[10.5px] bg-surface text-ink border border-line/60">
                        {s}
                      </span>
                    ))}
                  </div>

                  <div className="pt-2 border-t border-line/40 flex items-center justify-between text-[11px] text-muted">
                    <span className="text-good font-semibold">Stage: {vac.stage}</span>
                    <span>Posted {vac.postedDate}</span>
                  </div>
                </div>
              ))}
            </div>
          </Card>

          {/* Card 2: Workforce Changes & Growth */}
          <Card
            title="Workforce Changes & Promotions"
          >
            <div className="flex flex-col gap-3">
              {[
                {
                  name: 'Sneha Reddy',
                  avatar: 'SR',
                  type: 'Internal Promotion',
                  detail: 'Promoted from Senior Engineer to Lead Engineer (Frontend Guild)',
                  effectiveDate: '01 Dec 2026',
                  approvedBy: 'Vikram Malhotra (VP Eng)',
                  badge: 'Promotion',
                  badgeColor: 'bg-good/15 text-good border-good/40',
                },
                {
                  name: 'Fatima Shaikh',
                  avatar: 'FS',
                  type: 'Probation Confirmed',
                  detail: 'Successfully completed 6-month probation review with Exceeds Expectations rating',
                  effectiveDate: '01 Nov 2026',
                  approvedBy: 'Lokesh Kumar (Manager)',
                  badge: 'Confirmed',
                  badgeColor: 'bg-accent/15 text-accent border-accent/40',
                },
                {
                  name: 'Arjun Das',
                  avatar: 'AD',
                  type: 'Pod Transfer',
                  detail: 'Internal transfer from Quality Pod to Core Backend Pod (Microservices)',
                  effectiveDate: '15 Nov 2026',
                  approvedBy: 'Lokesh Kumar (Manager)',
                  badge: 'Transfer',
                  badgeColor: 'bg-info/15 text-info border-info/40',
                },
              ].map((wc, idx) => (
                <div key={idx} className="p-3.5 rounded-xl bg-surface2/50 border border-line flex items-start gap-3">
                  <Avatar name={wc.name} size={36} />
                  <div className="flex flex-col flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-[13.5px] text-ink">{wc.name}</span>
                      <span className={`px-2 py-0.5 rounded-full text-[10.5px] font-bold border ${wc.badgeColor}`}>
                        {wc.badge}
                      </span>
                    </div>
                    <p className="text-[12px] text-muted mt-0.5">{wc.detail}</p>
                    <div className="flex items-center justify-between text-[11px] text-muted/80 pt-2 mt-1 border-t border-line/30 font-mono">
                      <span>Effective: {wc.effectiveDate}</span>
                      <span>Auth: {wc.approvedBy}</span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </Card>
        </div>
        )
      ) : viewMode === 'teams' ? (
        <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1.4fr)_minmax(340px,1fr)] gap-5 items-start w-full">
          {/* Left Column: Teams & Pods Grid + Department Filter */}
          <div className="min-w-0 flex flex-col gap-4">
            <Card
              dataW="team-pods"
              title="Teams & Pods"
              subtitle={`${allTeams.length} functional ${allTeams.length === 1 ? 'team' : 'teams'} · Click a team to view details`}
              headerAction={
                <span className="px-2.5 py-1 rounded-full bg-surface2 border border-line text-[11.5px] font-semibold text-ink tabular-nums">
                  {allTeams.length} {allTeams.length === 1 ? 'Pod' : 'Pods'}
                </span>
              }
            >
              {/* Filter Tabs & Search Toolbar */}
              <div className="flex flex-col gap-3">
                <Tabs
                  tabs={deptTabs}
                  activeId={deptFilter}
                  onChange={setDeptFilter}
                  size="sm"
                />

                <div className="relative w-full">
                  <Search
                    size={14}
                    className="absolute left-3 top-1/2 -translate-y-1/2 text-muted pointer-events-none"
                  />
                  <input
                    type="text"
                    value={internalSearch}
                    onChange={(e) => setInternalSearch(e.target.value)}
                    placeholder="Search team name, lead, or deliverable..."
                    aria-label="Search teams"
                    className="w-full h-9 bg-surface2/60 border border-line rounded-lg pl-9 pr-8 text-[12.5px] text-ink placeholder:text-muted/70 focus:outline-none focus:border-accent transition-colors"
                  />
                  {internalSearch && (
                    <button
                      type="button"
                      onClick={() => setInternalSearch('')}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted hover:text-ink p-1 cursor-pointer"
                      title="Clear search"
                    >
                      <X size={12} />
                    </button>
                  )}
                </div>
              </div>

              {/* Grid of Team Cards */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-stretch pt-1">
                {filteredTeams.map((team) => (
                  <TeamCard
                    key={team.id}
                    team={team}
                    onSelectTeam={handleSelectTeam}
                  />
                ))}

                {filteredTeams.length === 0 && (
                  <div className="md:col-span-2 py-10 text-center text-muted text-[13px] rounded-xl border border-dashed border-line">
                    No functional pods match your search filter.
                  </div>
                )}
              </div>
            </Card>
          </div>

          {/* Right Column: Pod Capacity & Allocation + Team Life & Milestones */}
          <div className="min-w-0 flex flex-col gap-5">
            {/* Pod Capacity & Allocation */}
            <Card
              dataW="team-distribution"
              title="Pod Capacity & Allocation"
              subtitle={`Headcount and active presence across ${allTeams.length} ${allTeams.length === 1 ? 'team' : 'teams'}`}
            >
              <div className="flex flex-col divide-y divide-line/80 text-[13px]">
                {allTeams.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => handleSelectTeam(t)}
                    className="w-full py-3 px-2.5 text-left flex items-center justify-between gap-4 hover:bg-surface2/60 rounded-lg cursor-pointer transition-colors group"
                  >
                    <div className="flex items-start gap-2.5 min-w-0">
                      <span className="w-2 h-2 rounded-full bg-accent shrink-0 mt-1.5" />
                      <div className="flex flex-col min-w-0">
                        <span className="font-semibold text-ink group-hover:text-accent transition-colors whitespace-normal break-words leading-snug">
                          {t.name}
                        </span>
                        <span className="text-[11.5px] text-muted whitespace-normal break-words mt-0.5">
                          Lead: {t.leadName} · {t.location}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      <div className="flex items-center gap-1.5 text-[12px] tabular-nums whitespace-nowrap">
                        <span className="text-good font-semibold">{t.stats.activeCount} active</span>
                        <span className="text-muted">/ {t.stats.total}</span>
                      </div>
                      <ChevronRight
                        size={15}
                        className="text-muted group-hover:text-accent group-hover:translate-x-0.5 transition-all shrink-0"
                      />
                    </div>
                  </button>
                ))}
              </div>
            </Card>

            {/* Team Life: Birthdays, Anniversaries, Probation */}
            <TeamMilestonesCard
              teamLife={teamLife}
              employees={employees}
              onSelectEmployee={onSelectEmployee}
              onTriggerToast={onTriggerToast}
              showTeamsExtras
            />
          </div>
        </div>
      ) : (
        /* VIEW MODE: ALL EMPLOYEES FLAT DIRECTORY */
        <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1.4fr)_minmax(340px,1fr)] gap-5 items-start w-full">
          {/* 1. Team Directory Widget */}
          <div className="min-w-0">
            <Card
              dataW="team"
              title="All Employees Directory"
              subtitle={`${filteredEmployees.length} of ${employees.length} · salaries are hidden from managers`}
            >
              <div className="relative w-full">
                <Search
                  size={14}
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-muted pointer-events-none"
                />
                <input
                  type="text"
                  value={internalSearch}
                  onChange={(e) => setInternalSearch(e.target.value)}
                  placeholder="Search name, role, department or location..."
                  aria-label="Search employee directory"
                  className="w-full h-9 bg-surface2/60 border border-line rounded-lg pl-9 pr-8 text-[12.5px] text-ink placeholder:text-muted/70 focus:outline-none focus:border-accent transition-colors"
                />
                {internalSearch && (
                  <button
                    type="button"
                    onClick={() => setInternalSearch('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted hover:text-ink p-1 cursor-pointer"
                    title="Clear search"
                  >
                    <X size={12} />
                  </button>
                )}
              </div>

              {/* Role Tier & Location Filter Pills */}
              <div className="flex flex-col gap-2">
                <Tabs
                  tabs={roleTabs}
                  activeId={roleFilter}
                  onChange={setRoleFilter}
                  size="sm"
                />
                <Tabs
                  tabs={stateTabs}
                  activeId={selectedState}
                  onChange={setSelectedState}
                  size="sm"
                />
              </div>

              {/* Employee List */}
              <div className="flex flex-col divide-y divide-line/80 max-h-[560px] overflow-y-auto pr-1">
                {filteredEmployees.map((emp) => {
                  let extraText = '';
                  if (emp.status === 'in-office' || emp.status === 'remote') {
                    extraText = emp.punchIn !== '—' ? emp.punchIn : '';
                  }

                  return (
                    <div
                      key={emp.id}
                      onClick={() => onSelectEmployee(emp)}
                      className="py-3 flex items-center justify-between gap-3 px-2 rounded-lg hover:bg-surface2/50 cursor-pointer transition-colors group"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <Avatar name={emp.name} size={36} />
                        <div className="flex flex-col min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-semibold text-[13.5px] text-ink group-hover:text-accent transition-colors truncate">
                              {emp.name}
                            </span>
                            {emp.orgRole && <Tag>{emp.orgRole}</Tag>}
                            {emp.isProbation && <Tag>Probation</Tag>}
                          </div>
                          <span className="text-[11.5px] text-muted truncate">
                            {emp.role} · {emp.location} · {emp.department}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <StatusPill status={emp.status} extraText={extraText} />
                        <ChevronRight size={14} className="text-muted/60 group-hover:text-accent transition-colors hidden sm:block" />
                      </div>
                    </div>
                  );
                })}

                {filteredEmployees.length === 0 && (
                  <div className="py-10 text-center text-muted text-[13px] rounded-xl border border-dashed border-line">
                    No team members found matching your search.
                  </div>
                )}
              </div>
            </Card>
          </div>

          {/* 2. Team Life & Milestones Widget */}
          <div className="min-w-0 flex flex-col gap-5">
            <TeamMilestonesCard
              teamLife={teamLife}
              employees={employees}
              onSelectEmployee={onSelectEmployee}
              onTriggerToast={onTriggerToast}
            />
          </div>
        </div>
      )}
    </div>
  );
}
