// Teams and Pods configuration for HRMS Manager Dashboard
import { hasBackendSession } from '../../../api/index.js';

export const teamsData = [
  {
    id: 'team-frontend',
    name: 'Frontend Engineering',
    shortName: 'Frontend',
    icon: 'Layout',
    department: 'Engineering',
    location: 'Bengaluru HQ',
    leadId: 'EMP-114',
    leadName: 'Farhan Akhtar',
    leadRole: 'Senior Frontend Engineer',
    description: 'Core web UI architecture, Monsoon Glass design system, React 18 modernization, and web performance optimization.',
    activeProjects: [
      'Monsoon Glass Design System v2',
      'Core Web Vitals Optimization (LCP < 1.8s)',
      'Design Token Accessibility (WCAG AAA)',
    ],
    memberIds: ['EMP-114', 'EMP-108', 'EMP-122', 'EMP-107', 'EMP-118'],
  },
  {
    id: 'team-backend',
    name: 'Backend & Systems',
    shortName: 'Backend',
    icon: 'Server',
    department: 'Engineering',
    location: 'Bengaluru & Hyderabad',
    leadId: 'EMP-117',
    leadName: 'Nikhil Verma',
    leadRole: 'System Architect',
    description: 'High-throughput microservices, payroll rules engine, biometric sync pipelines, and database optimization.',
    activeProjects: [
      'Biometric Multi-Clock Device Gateway',
      'Payroll Calculation Engine v3',
      'PostgreSQL Query Latency Optimization',
    ],
    memberIds: ['EMP-117', 'EMP-104', 'EMP-111', 'EMP-119', 'EMP-109'],
  },
  {
    id: 'team-platform',
    name: 'Platform & DevOps',
    shortName: 'DevOps',
    icon: 'Cloud',
    department: 'Platform',
    location: 'Pune & Bengaluru',
    leadId: 'EMP-106',
    leadName: 'Aarav Shah',
    leadRole: 'DevOps Lead',
    description: 'CI/CD deployment pipelines, cloud infrastructure, monitoring, security hardening, and disaster recovery.',
    activeProjects: [
      'Zero-Downtime Deployment Pipelines',
      'SOC-2 Compliance & Security Hardening',
      'Kubernetes Cluster Auto-Scaling',
    ],
    memberIds: ['EMP-106', 'EMP-112', 'EMP-121'],
  },
  {
    id: 'team-qa',
    name: 'Quality Assurance',
    shortName: 'QA & Testing',
    icon: 'CheckCircle2',
    department: 'Quality Assurance',
    location: 'Bengaluru HQ',
    leadId: 'EMP-102',
    leadName: 'Rahul Verma',
    leadRole: 'QA Lead',
    description: 'Automated regression testing suites, load testing, biometric punch verification, and end-to-end reliability.',
    activeProjects: [
      'Playwright E2E Integration Suite',
      'Payroll Edge-Case Stress Testing',
      'Mobile Responsive Cross-Browser Testing',
    ],
    memberIds: ['EMP-102', 'EMP-115'],
  },
  {
    id: 'team-design',
    name: 'Product Design & UI/UX',
    shortName: 'Design',
    icon: 'Palette',
    department: 'Product Design',
    location: 'Bengaluru HQ',
    leadId: 'EMP-103',
    leadName: 'Divya Menon',
    leadRole: 'Design Team Lead',
    description: 'Design system components, UX research, user workflows, prototyping, and accessibility standards.',
    activeProjects: [
      'Dark Theme Monsoon Glass Styleguide',
      'Manager Dashboard Usability Research',
      'Employee Self-Service Mobile Wireframes',
    ],
    memberIds: ['EMP-103', 'EMP-113'],
  },
  {
    id: 'team-data',
    name: 'Data & Business Intelligence',
    shortName: 'Data & BI',
    icon: 'BarChart2',
    department: 'Data & BI',
    location: 'Pune & Hyderabad',
    leadId: 'EMP-110',
    leadName: 'Fatima Shaikh',
    leadRole: 'Data & BI Team Lead',
    description: 'HR analytics, attendance predictive models, attrition risk scoring, and statutory compliance reporting.',
    activeProjects: [
      'Attendance Predictive Attrition Model',
      'Real-Time Overtime & Capacity Dashboard',
      'Statutory Compliance Export Generator',
    ],
    memberIds: ['EMP-110', 'EMP-116', 'EMP-124'],
  },
  {
    id: 'team-hr',
    name: 'HR & People Operations',
    shortName: 'Human Resources',
    icon: 'Users',
    department: 'Human Resources',
    location: 'Bengaluru & Hyderabad',
    leadId: 'EMP-105',
    leadName: 'Meera Iyer',
    leadRole: 'HR Business Partner',
    description: 'Attendance policy governance, leave compliance, onboarding, employee relations, and performance cycles.',
    activeProjects: [
      'Q3 FY26–27 Appraisal Cycle Rollout',
      'Biometric & GPS Attendance Compliance',
      'Employee Retention & Onboarding Revamp',
    ],
    memberIds: ['EMP-105', 'EMP-120', 'EMP-123'],
  },
];

function buildTeamStats(team, members) {
  const total = members.length;
  const inOffice = members.filter((m) => m.status === 'in-office').length;
  const remote = members.filter((m) => m.status === 'remote').length;
  const onLeave = members.filter((m) => m.status === 'on-leave').length;
  const notPunched = members.filter((m) => m.status === 'not-punched').length;
  const activeCount = inOffice + remote;

  const totalGoals = members.reduce((acc, m) => acc + (m.goalsProgress || 0), 0);
  const avgGoals = total > 0 ? Math.round(totalGoals / total) : 0;

  const workedMembers = members.filter((m) => m.hoursDecimal > 0);
  const totalHours = workedMembers.reduce((acc, m) => acc + m.hoursDecimal, 0);
  const avgHoursNum = workedMembers.length > 0 ? totalHours / workedMembers.length : 0;
  const avgHoursFormatted = `${Math.floor(avgHoursNum)}h ${Math.round((avgHoursNum % 1) * 60)}m`;

  return {
    ...team,
    members,
    stats: {
      total,
      inOffice,
      remote,
      onLeave,
      notPunched,
      activeCount,
      activeRate: total > 0 ? Math.round((activeCount / total) * 100) : 0,
      avgGoals,
      avgHoursFormatted,
    },
  };
}

function buildDynamicTeams(allEmployees = []) {
  const deptMap = new Map();
  allEmployees.forEach((emp) => {
    const dept = String(emp.department || 'General').trim() || 'General';
    if (!deptMap.has(dept)) deptMap.set(dept, []);
    deptMap.get(dept).push(emp);
  });

  return Array.from(deptMap.entries()).map(([dept, members]) => {
    const slug = dept.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'general';
    const lead =
      members.find((m) => m.orgRole === 'Team Lead' || /lead|manager|head/i.test(m.role || '')) ||
      members[0];
    const locations = Array.from(new Set(members.map((m) => m.location).filter(Boolean)));
    const team = {
      id: `team-${slug}`,
      name: dept,
      shortName: dept,
      icon: 'Users',
      department: dept,
      location: locations[0] || 'HQ',
      leadId: lead?.id || '',
      leadName: lead?.name || 'Unassigned',
      leadRole: lead?.role || 'Lead',
      description: `${dept} team directory and daily attendance overview.`,
      activeProjects: [],
      memberIds: members.map((m) => m.id),
    };
    return buildTeamStats(team, members);
  });
}

/**
 * Computes rich team stats given live employees list
 */
export function getTeamWithMembers(teamId, allEmployees = []) {
  if (hasBackendSession()) {
    return buildDynamicTeams(allEmployees).find((t) => t.id === teamId) || null;
  }

  const team = teamsData.find((t) => t.id === teamId);
  if (!team) return null;

  const members = allEmployees.filter((emp) => team.memberIds.includes(emp.id));
  return buildTeamStats(team, members);
}

/**
 * Returns all teams with calculated stats
 */
export function getAllTeamsWithStats(allEmployees = []) {
  if (hasBackendSession()) {
    return buildDynamicTeams(allEmployees);
  }
  return teamsData.map((team) => getTeamWithMembers(team.id, allEmployees));
}

