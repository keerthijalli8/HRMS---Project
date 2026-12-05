
/**
 * Unified Task Management Store - HRMS
 * Supports assignment, monitoring, task history,
 * progress updates, reassignment, cancellation,
 * verification and notifications.
 */

import { apiClient, getStoredToken } from "../../../api/index.js";
import { addNotification } from "./notificationStore.js";

const STORAGE_KEY = "hrms_tasks_v1";
const EVENT_NAME = "hrms_tasks_updated";

function hasBackendSession() {
  const token = getStoredToken();
  return Boolean(token && !token.startsWith("hrms-test-only:"));
}

function patchTaskToApi(task, metaExtra = {}) {
  if (!task || !hasBackendSession() || !String(task.id).startsWith("TSK_")) return;
  apiClient
    .patch(`/v1/tasks/${encodeURIComponent(task.id)}`, {
      status: task.status,
      progress: task.progress,
      meta: { activityHistory: task.activityHistory, ...metaExtra }
    })
    .catch(() => {});
}

export async function syncTasksFromApi() {
  if (!hasBackendSession()) return loadAllTasks();
  try {
    const res = await apiClient.get("/v1/tasks");
    const rows = Array.isArray(res?.data) ? res.data : [];
    if (!rows.length) return loadAllTasks();
    const mapped = rows.map(t => {
      const meta = t.meta && typeof t.meta === "object" ? t.meta : {};
      return {
        ...meta,
        id: t.id,
        title: t.title,
        description: t.description || "",
        assigneeId: t.assigneeId,
        assigneeName: t.assigneeName || t.assigneeId,
        assigneeRole: meta.assigneeRole || "Team Member",
        assigneeDept: meta.assigneeDept || "General",
        assignedByEmpId: t.assignedBy || "EMP-1001",
        assignedByName: t.assignedByName || "HR Manager",
        assignedByRole: meta.assignedByRole || "HR Manager",
        assignedDate: (t.createdAt || "").slice(0, 10),
        startDate: meta.startDate || (t.createdAt || "").slice(0, 10),
        dueDate: t.dueDate || "",
        priority: t.priority || "Medium",
        status: t.status || "Pending",
        progress: Number(t.progress ?? 0),
        instructions: meta.instructions || "",
        attachments: meta.attachments || [],
        comments: Array.isArray(t.comments) ? t.comments : [],
        activityHistory: Array.isArray(meta.activityHistory) ? meta.activityHistory : []
      };
    });
    saveAllTasks(mapped);
    return mapped;
  } catch (e) {
    console.warn("Unable to sync HR tasks from PostgreSQL:", e);
    return loadAllTasks();
  }
}

export const TASK_PRIORITIES = [
  "Critical",
  "High",
  "Medium",
  "Low"
];

export const TASK_STATUSES = [
  "Pending",
  "In Progress",
  "On Hold",
  "Completed",
  "Closed",
  "Cancelled"
];

export const TASK_CATEGORIES = [
  "Employee Documentation",
  "Recruitment & Onboarding",
  "Payroll & Compliance",
  "Attendance & Leave",
  "Performance Review",
  "Training & Development",
  "Employee Engagement",
  "Offboarding",
  "Administrative Tasks",
  "Project Management",
  "Technical Tasks",
  "Team Operations"
];

const FINAL_STATUSES = [
  "Completed",
  "Closed",
  "Cancelled",
  "Canceled"
];


// ============================================================
// UTILITIES
// ============================================================

const text = value => String(value ?? "").trim();

const normalize = value =>
  text(value).toLowerCase();

const employeeId = user =>
  text(user?.employeeId || user?.id);

const employeeName = user =>
  text(user?.name || user?.fullName);

const employeeRole = user =>
  text(
    user?.role ||
    user?.designation ||
    user?.systemRole ||
    "Employee"
  );

const employeeDept = user =>
  text(user?.dept || user?.department || "General");

const now = () => new Date().toISOString();

function today() {
  const date = new Date();

  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0")
  ].join("-");
}

function uniqueId(prefix = "TSK") {
  const random = globalThis.crypto?.randomUUID?.();

  return random
    ? `${prefix}-${random.slice(0, 8).toUpperCase()}`
    : `${prefix}-${Date.now()}-${Math.random()
        .toString(36)
        .slice(2, 7)}`;
}

function validDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text(value))) {
    return false;
  }

  const date = new Date(`${value}T00:00:00Z`);

  return (
    Number.isFinite(date.getTime()) &&
    date.toISOString().slice(0, 10) === value
  );
}

function dateNumber(value) {
  return new Date(`${value}T00:00:00Z`).getTime();
}

function samePerson(user, id, name) {
  if (!user) return false;

  const currentId = normalize(employeeId(user));
  const targetId = normalize(id);

  if (currentId && targetId) {
    return currentId === targetId;
  }

  const currentName = normalize(employeeName(user));

  return Boolean(
    currentName &&
    name &&
    currentName === normalize(name)
  );
}

function roleText(user) {
  return [
    user?.systemRole,
    user?.role,
    user?.designation
  ]
    .map(normalize)
    .join(" ")
    .replace(/[_-]/g, " ");
}

function isHR(user) {
  return /\bhr\b|human resources|hrbp/.test(
    roleText(user)
  );
}

function isExecutive(user) {
  const role = roleText(user);

  return (
    /\bsuper\s*admin\b/.test(role) ||
    normalize(user?.systemRole) === "admin" ||
    /\bhr\s*(manager|admin|head|lead)\b/.test(role) ||
    /\bdirector\b/.test(role)
  );
}

function isFinal(task) {
  return FINAL_STATUSES.includes(task?.status);
}

function sameCompany(user, target) {
  if (!user || !target) return false;

  const keys = [
    "tenantId",
    "companyId",
    "organizationId"
  ];

  return keys.every(key => {
    if (!user[key] || !target[key]) return true;

    return normalize(user[key]) === normalize(target[key]);
  });
}

function isAssignee(task, user) {
  return sameCompany(user, task) &&
    samePerson(
      user,
      task.assigneeId,
      task.assigneeName
    );
}

function isAssigner(task, user) {
  return sameCompany(user, task) &&
    samePerson(
      user,
      task.assignedByEmpId,
      task.assignedByName
    );
}

function requireUser(user) {
  if (!user || !employeeId(user)) {
    throw new Error("Valid employee session required.");
  }
}

function requireAssignee(task, user) {
  requireUser(user);

  if (!isAssignee(task, user)) {
    throw new Error(
      "Only the assigned employee can perform this action."
    );
  }
}

function requireManager(task, user) {
  requireUser(user);

  if (!canManageTask(task, user)) {
    throw new Error(
      "You do not have permission to manage this task."
    );
  }
}

function requireEditable(task) {
  if (isFinal(task)) {
    throw new Error(
      "Completed, closed or cancelled tasks cannot be modified."
    );
  }
}

function activity(action, user) {
  return {
    id: uniqueId("a"),
    action,
    by: employeeName(user) || "User",
    byEmployeeId: employeeId(user),
    timestamp: now()
  };
}

function commentEntry(message, user) {
  return {
    id: uniqueId("c"),
    author: employeeName(user) || "User",
    authorId: employeeId(user),
    authorRole: employeeRole(user),
    text: text(message),
    timestamp: now()
  };
}

function withActivity(task, changes, action, user) {
  return {
    ...task,
    ...changes,
    updatedAt: now(),
    activityHistory: [
      ...(task.activityHistory || []),
      activity(action, user)
    ]
  };
}

function notify(task, target, title, desc, icon) {
  if (!target) return;

  try {
    addNotification({
      title,
      desc,
      icon: icon || "check-square",
      type: "task",
      targetEmployeeId: target,
      taskId: task.id
    });
  } catch (error) {
    console.warn(
      "Task saved, but notification failed:",
      error
    );
  }
}


// ============================================================
// INITIAL SAMPLE TASKS
// ============================================================

function sampleTask({
  id,
  title,
  description,
  category,
  assignee,
  assigner,
  assignedDate,
  startDate,
  dueDate,
  priority,
  status,
  progress,
  instructions = "",
  attachments = [],
  comments = [],
  extra = {}
}) {
  return {
    id,
    title,
    description,
    category,
    taskCategory: category,

    assigneeId: assignee.id,
    assigneeName: assignee.name,
    assigneeRole: assignee.role,
    assigneeDept: assignee.dept,

    assignedByEmpId: assigner.id,
    assignedByName: assigner.name,
    assignedByRole: assigner.role,

    assignedDate,
    startDate,
    dueDate,
    priority,
    status,
    progress,
    instructions,
    attachments,
    comments,

    activityHistory: [
      {
        id: `a-${id}`,
        action: "Task Assigned",
        by: assigner.name,
        timestamp: `${assignedDate}T09:00:00.000Z`
      }
    ],

    ...extra
  };
}

const POOJA = {
  id: "EMP-1088",
  name: "Pooja Patel",
  role: "Senior HRBP",
  dept: "Human Resources"
};

const MEERA = {
  id: "EMP-1001",
  name: "Meera Reddy",
  role: "HR Manager",
  dept: "Human Resources"
};

const AARAV = {
  id: "EMP-1042",
  name: "Aarav Sharma",
  role: "Engineering Manager",
  dept: "Engineering"
};

const INITIAL_TASKS = [

  sampleTask({
    id: "TSK-1001",
    title: "Q3 Indian Payroll Compliance Audit",
    description:
      "Audit PF, ESI, PT and TDS deductions. Reconcile payroll compliance records.",
    category: "Payroll & Compliance",
    assignee: POOJA,
    assigner: MEERA,
    assignedDate: "2026-11-05",
    startDate: "2026-11-06",
    dueDate: "2026-11-12",
    priority: "High",
    status: "In Progress",
    progress: 65,
    instructions:
      "Reconcile Telangana professional tax brackets.",
    attachments: [
      {
        name: "Oct_Payroll_Summary_Hyd.xlsx",
        size: "2.4 MB",
        type: "excel"
      },
      {
        name: "Compliance_Checklist_Q3.pdf",
        size: "540 KB",
        type: "pdf"
      }
    ]
  }),

  sampleTask({
    id: "TSK-1002",
    title: "Kubernetes Cluster Node Migration (Hyderabad Hub)",
    description:
      "Perform rolling upgrade of AWS EKS worker nodes for HRMS services.",
    category: "Technical Tasks",
    assignee: {
      id: "EMP-1145",
      name: "Sneha Nair",
      role: "DevOps Specialist",
      dept: "Engineering"
    },
    assigner: AARAV,
    assignedDate: "2026-11-07",
    startDate: "2026-11-08",
    dueDate: "2026-11-14",
    priority: "High",
    status: "In Progress",
    progress: 80,
    attachments: [
      {
        name: "EKS_Upgrade_Playbook_v2.pdf",
        size: "1.1 MB",
        type: "pdf"
      }
    ]
  }),

  sampleTask({
    id: "TSK-1003",
    title: "POSH Awareness Training Deck Review",
    description:
      "Review annual POSH awareness training material and committee recommendations.",
    category: "Training & Development",
    assignee: POOJA,
    assigner: MEERA,
    assignedDate: "2026-11-09",
    startDate: "2026-11-10",
    dueDate: "2026-11-16",
    priority: "Medium",
    status: "Pending",
    progress: 0,
    attachments: [
      {
        name: "POSH_Training_Draft_2026.pptx",
        size: "4.8 MB",
        type: "ppt"
      }
    ]
  }),

  sampleTask({
    id: "TSK-1004",
    title: "Gratuity Valuation Report Preparation",
    description:
      "Compile employee liability inputs and service tenure records for annual valuation.",
    category: "Payroll & Compliance",
    assignee: POOJA,
    assigner: MEERA,
    assignedDate: "2026-11-01",
    startDate: "2026-11-02",
    dueDate: "2026-11-08",
    priority: "High",
    status: "In Progress",
    progress: 40,
    attachments: [
      {
        name: "Actuarial_Input_Template.xlsx",
        size: "820 KB",
        type: "excel"
      }
    ]
  }),

  sampleTask({
    id: "TSK-1005",
    title: "Form 12BB Proof Verification Batch #1",
    description:
      "Validate employee investment declarations and supporting documents.",
    category: "Payroll & Compliance",
    assignee: POOJA,
    assigner: MEERA,
    assignedDate: "2026-11-03",
    startDate: "2026-11-03",
    dueDate: "2026-11-09",
    priority: "Medium",
    status: "Completed",
    progress: 100,
    extra: {
      completionRemarks:
        "Verified all 142 employee declarations for Batch #1.",
      completionProof: {
        name: "Batch1_Verification_Signoff.pdf",
        size: "450 KB",
        type: "pdf",
        uploadedAt: "2026-11-09T18:00:00.000Z"
      }
    }
  }),

  sampleTask({
    id: "TSK-1006",
    title: "Monsoon Glass Design System Dark Mode Contrast Audit",
    description:
      "Review UI contrast across cards, buttons, text and application views.",
    category: "Technical Tasks",
    assignee: {
      id: "EMP-1234",
      name: "Devansh Mehta",
      role: "Frontend Engineer II",
      dept: "Engineering"
    },
    assigner: AARAV,
    assignedDate: "2026-11-06",
    startDate: "2026-11-07",
    dueDate: "2026-11-11",
    priority: "Medium",
    status: "In Progress",
    progress: 50
  }),

  sampleTask({
    id: "TSK-1007",
    title: "EPF ECR Filing Validation for October",
    description:
      "Validate employee provident fund ECR filing and employee records.",
    category: "Payroll & Compliance",
    assignee: {
      id: "EMP-1201",
      name: "Kavita Rao",
      role: "Lead Payroll Accountant",
      dept: "Finance"
    },
    assigner: MEERA,
    assignedDate: "2026-11-07",
    startDate: "2026-11-08",
    dueDate: "2026-11-13",
    priority: "High",
    status: "In Progress",
    progress: 75
  }),

  sampleTask({
    id: "TSK-1008",
    title: "Candidate Background Verification (Tech Team Hires)",
    description:
      "Coordinate credential and employment verification for shortlisted candidates.",
    category: "Recruitment & Onboarding",
    assignee: POOJA,
    assigner: MEERA,
    assignedDate: "2026-10-25",
    startDate: "2026-10-26",
    dueDate: "2026-11-02",
    priority: "Low",
    status: "Closed",
    progress: 100,
    extra: {
      completionRemarks:
        "Vendor verification reports received.",
      closedBy: "Meera Reddy",
      closedAt: "2026-11-03T11:00:00.000Z",
      closingNote: "Verified and closed."
    }
  })

];


// ============================================================
// STORAGE AND MIGRATION
// ============================================================

function inferCategory(task) {
  const value = normalize(
    `${task.title || ""} ${task.description || ""}`
  );

  if (/payroll|gratuity|tds|epf|form 12bb|compliance/.test(value)) {
    return "Payroll & Compliance";
  }

  if (/recruitment|candidate|hiring|onboarding/.test(value)) {
    return "Recruitment & Onboarding";
  }

  if (/training|posh|learning/.test(value)) {
    return "Training & Development";
  }

  if (/attendance|leave|shift/.test(value)) {
    return "Attendance & Leave";
  }

  if (/performance|appraisal/.test(value)) {
    return "Performance Review";
  }

  if (/kubernetes|software|frontend|backend|design system/.test(value)) {
    return "Technical Tasks";
  }

  return "Administrative Tasks";
}

function migrateTask(task) {
  const category =
    task.category ||
    task.taskCategory ||
    inferCategory(task);

  const status =
    task.status === "Canceled"
      ? "Cancelled"
      : task.status || "Pending";

  return {
    ...task,
    category,
    taskCategory: category,
    status,

    priority: TASK_PRIORITIES.includes(task.priority)
      ? task.priority
      : "Medium",

    progress: Math.max(
      0,
      Math.min(100, Number(task.progress) || 0)
    ),

    attachments: Array.isArray(task.attachments)
      ? task.attachments
      : [],

    comments: Array.isArray(task.comments)
      ? task.comments
      : [],

    activityHistory: Array.isArray(task.activityHistory)
      ? task.activityHistory
      : []
  };
}

export function loadAllTasks() {
  const raw = localStorage.getItem(STORAGE_KEY);

  if (raw === null) {
    const initial = INITIAL_TASKS.map(migrateTask);

    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify(initial)
    );

    return initial;
  }

  try {
    const parsed = JSON.parse(raw);

    if (!Array.isArray(parsed)) {
      throw new Error("Invalid task storage format.");
    }

    return parsed.map(migrateTask);

  } catch (error) {
    console.error("Unable to read task storage:", error);

    throw new Error(
      "Task storage could not be read. Existing data has not been overwritten."
    );
  }
}

export function saveAllTasks(tasks) {
  if (!Array.isArray(tasks)) {
    throw new Error("Invalid task list.");
  }

  localStorage.setItem(
    STORAGE_KEY,
    JSON.stringify(tasks)
  );

  window.dispatchEvent(
    new CustomEvent(EVENT_NAME, {
      detail: tasks
    })
  );

  return tasks;
}

export function getTaskById(taskId) {
  return loadAllTasks().find(
    task => task.id === taskId
  ) || null;
}

function modifyTask(taskId, updater) {
  const tasks = loadAllTasks();

  const index = tasks.findIndex(
    task => task.id === taskId
  );

  if (index === -1) {
    throw new Error("Task not found.");
  }

  const updated = updater(tasks[index]);

  const next = [...tasks];

  next[index] = updated;

  saveAllTasks(next);

  return updated;
}


// ============================================================
// ROLE AND PERMISSION MANAGEMENT
// ============================================================

export function canUserAssignTasks(user) {
  if (!user) return false;

  const role = roleText(user);

  return (
    isExecutive(user) ||
    isHR(user) ||
    /\bmanager\b|\blead\b|\bhead\b|\badmin\b|\barchitect\b/.test(role)
  );
}

export function canAssignToEmployee(user, target) {
  if (
    !canUserAssignTasks(user) ||
    !employeeId(target) ||
    !sameCompany(user, target)
  ) {
    return false;
  }

  if (
    samePerson(
      user,
      employeeId(target),
      employeeName(target)
    )
  ) {
    return false;
  }

  const status = normalize(
    target.employmentStatus || target.status
  );

  if (
    target.isActive === false ||
    [
      "inactive",
      "suspended",
      "terminated",
      "resigned",
      "disabled"
    ].includes(status)
  ) {
    return false;
  }

  const targetRole = roleText(target);

  if (/\bsuper\s*admin\b/.test(targetRole)) {
    return false;
  }

  if (isHR(user) && !isExecutive(user)) {
    if (
      /\bhr\s*(manager|head|admin|lead)\b|\bdirector\b/.test(targetRole)
    ) {
      return false;
    }
  }

  if (isHR(user) || isExecutive(user)) {
    return true;
  }

  const sourceDept = normalize(employeeDept(user));
  const targetDept = normalize(employeeDept(target));

  return sourceDept === targetDept;
}

export function canManageTask(task, user) {
  if (!task || !user || !sameCompany(user, task)) {
    return false;
  }

  if (isAssigner(task, user)) {
    return true;
  }

  if (!canUserAssignTasks(user)) {
    return false;
  }

  if (isExecutive(user)) {
    return true;
  }

  return Boolean(
    normalize(user.dept || user.department) &&
    normalize(user.dept || user.department) ===
      normalize(task.assigneeDept)
  );
}


// ============================================================
// TASK FILTERS
// ============================================================

export function getMyTasks(user) {
  if (!user) return [];

  return loadAllTasks().filter(task =>
    isAssignee(task, user)
  );
}

export function getAssignedByMeTasks(user) {
  if (!user) return [];

  return loadAllTasks().filter(task =>
    isAssigner(task, user)
  );
}

export function getTeamTasks(user) {
  if (!canUserAssignTasks(user)) {
    return [];
  }

  return loadAllTasks().filter(task =>
    canManageTask(task, user)
  );
}

export function getTaskHistory(user) {
  if (!user) return [];

  return loadAllTasks().filter(task =>
    isFinal(task) &&
    (
      isAssignee(task, user) ||
      canManageTask(task, user)
    )
  );
}


// ============================================================
// DUE DATE AND OVERDUE CALCULATION
// ============================================================

export function isTaskOverdue(task) {
  if (
    !task ||
    isFinal(task) ||
    !validDate(task.dueDate)
  ) {
    return false;
  }

  return task.dueDate < today();
}

export function getTaskDueNotice(task) {
  if (!task) return null;

  if (task.status === "Completed") {
    return {
      text: "Completed",
      type: "good"
    };
  }

  if (task.status === "Closed") {
    return {
      text: "Closed",
      type: "neutral"
    };
  }

  if (
    task.status === "Cancelled" ||
    task.status === "Canceled"
  ) {
    return {
      text: "Cancelled",
      type: "neutral"
    };
  }

  if (!validDate(task.dueDate)) {
    return null;
  }

  const diffDays = Math.round(
    (
      dateNumber(task.dueDate) -
      dateNumber(today())
    ) / 86400000
  );

  if (diffDays < 0) {
    return {
      text: `Overdue by ${Math.abs(diffDays)}d`,
      type: "bad",
      isOverdue: true
    };
  }

  if (diffDays === 0) {
    return {
      text: "Due Today",
      type: "warn",
      isToday: true
    };
  }

  if (diffDays === 1) {
    return {
      text: "Due Tomorrow",
      type: "warn"
    };
  }

  return {
    text: `Due in ${diffDays}d`,
    type: diffDays <= 3 ? "warn" : "muted"
  };
}


// ============================================================
// KPI SUMMARY
// ============================================================

export function getTaskStats(taskList = []) {
  const tasks = Array.isArray(taskList)
    ? taskList
    : [];

  const stats = {
    totalAssigned: tasks.length,
    pending: 0,
    inProgress: 0,
    completed: 0,
    closed: 0,
    cancelled: 0,
    onHold: 0,
    overdue: 0,
    active: 0,
    completionRate: 0
  };

  tasks.forEach(task => {
    switch (task.status) {

      case "Pending":
        stats.pending++;
        break;

      case "In Progress":
        stats.inProgress++;
        break;

      case "On Hold":
        stats.inProgress++;
        stats.onHold++;
        break;

      case "Completed":
        stats.completed++;
        break;

      case "Closed":
        stats.completed++;
        stats.closed++;
        break;

      case "Cancelled":
      case "Canceled":
        stats.cancelled++;
        break;

      default:
        break;
    }

    if (isTaskOverdue(task)) {
      stats.overdue++;
    }

    if (!isFinal(task)) {
      stats.active++;
    }
  });

  const applicable =
    stats.totalAssigned - stats.cancelled;

  stats.completionRate = applicable > 0
    ? Math.round(
        (stats.completed / applicable) * 100
      )
    : 0;

  return stats;
}


// ============================================================
// CREATE AND ASSIGN TASK
// ============================================================

export function createTask(taskData, creatorUser) {
  requireUser(creatorUser);

  if (!canUserAssignTasks(creatorUser)) {
    throw new Error(
      "You do not have task assignment permission."
    );
  }

  const {
    title,
    description,
    assignees = [],
    priority = "Medium",
    startDate = today(),
    dueDate,
    instructions = "",
    attachments = []
  } = taskData || {};

  const category =
    taskData?.category ||
    taskData?.taskCategory ||
    "Administrative Tasks";

  if (!text(title)) {
    throw new Error("Task title is required.");
  }

  if (!text(description)) {
    throw new Error("Task description is required.");
  }

  if (!TASK_PRIORITIES.includes(priority)) {
    throw new Error("Invalid task priority.");
  }

  if (
    !validDate(startDate) ||
    !validDate(dueDate) ||
    dueDate < startDate ||
    dueDate < today()
  ) {
    throw new Error("Invalid task dates.");
  }

  if (
    !Array.isArray(assignees) ||
    !assignees.length
  ) {
    throw new Error("Select at least one employee.");
  }

  const uniqueEmployees = [
    ...new Map(
      assignees.map(employee => [
        employeeId(employee),
        employee
      ])
    ).values()
  ];

  uniqueEmployees.forEach(employee => {
    if (!canAssignToEmployee(creatorUser, employee)) {
      throw new Error(
        `Assignment not permitted for ${employeeName(employee) || "selected employee"}.`
      );
    }
  });

  const all = loadAllTasks();

  const createdTasks = uniqueEmployees.map(employee => ({
    id: uniqueId(),

    title: text(title),
    description: text(description),
    category,
    taskCategory: category,

    assigneeId: employeeId(employee),
    assigneeName: employeeName(employee),
    assigneeRole: employeeRole(employee),
    assigneeDept: employeeDept(employee),

    assignedByEmpId: employeeId(creatorUser),
    assignedByName: employeeName(creatorUser),
    assignedByRole: employeeRole(creatorUser),

    tenantId:
      creatorUser.tenantId ||
      employee.tenantId ||
      null,

    companyId:
      creatorUser.companyId ||
      employee.companyId ||
      null,

    organizationId:
      creatorUser.organizationId ||
      employee.organizationId ||
      null,

    assignedDate: today(),
    startDate,
    dueDate,

    priority,
    status: "Pending",
    progress: 0,

    instructions: text(instructions),

    attachments: Array.isArray(attachments)
      ? attachments
      : [],

    comments: [],

    activityHistory: [
      activity("Task Assigned", creatorUser)
    ],

    createdAt: now(),
    updatedAt: now()
  }));

  saveAllTasks([
    ...createdTasks,
    ...all
  ]);

  if (hasBackendSession()) {
    createdTasks.forEach(ct => {
      apiClient
        .post("/v1/tasks", {
          title: ct.title,
          description: ct.description,
          assigneeId: ct.assigneeId,
          assigneeName: ct.assigneeName,
          priority: ct.priority,
          status: ct.status,
          dueDate: ct.dueDate || undefined,
          meta: {
            assigneeRole: ct.assigneeRole,
            assigneeDept: ct.assigneeDept,
            assignedByRole: ct.assignedByRole,
            startDate: ct.startDate,
            instructions: ct.instructions,
            activityHistory: ct.activityHistory
          }
        })
        .then(res => {
          if (res?.id) {
            const synced = loadAllTasks().map(item =>
              item.id === ct.id ? { ...item, id: res.id } : item
            );
            saveAllTasks(synced);
          }
        })
        .catch(() => {});
    });
  }

  createdTasks.forEach(task => {
    notify(
      task,
      task.assigneeId,
      `New Task: ${task.title}`,
      `Assigned by ${task.assignedByName}. Due on ${task.dueDate}.`,
      "check-square"
    );
  });

  return createdTasks;
}


// ============================================================
// START TASK
// ============================================================

export function startTask(taskId, user) {
  const task = modifyTask(taskId, current => {
    requireAssignee(current, user);

    if (current.status !== "Pending") {
      throw new Error(
        "Only pending tasks can be started."
      );
    }

    return withActivity(
      current,
      {
        status: "In Progress",
        progress: current.progress || 15,
        startedAt: now()
      },
      "Task Started",
      user
    );
  });

  notify(
    task,
    task.assignedByEmpId,
    `Task Started: ${task.title}`,
    `${employeeName(user)} started working on this task.`,
    "play"
  );

  patchTaskToApi(task);

  return task;
}


// ============================================================
// UPDATE TASK PROGRESS
// Supports both old and new modal signatures.
// ============================================================

export function updateTaskProgress(
  taskId,
  progress,
  status,
  note,
  user
) {
  // New modal:
  // updateTaskProgress(id, progress, currentUser)

  if (status && typeof status === "object") {
    user = status;
    status = undefined;
    note = "";
  }

  // Optional four-argument signature.

  if (note && typeof note === "object" && !user) {
    user = note;
    note = "";
  }

  const numericProgress = Number(progress);

  if (
    !Number.isFinite(numericProgress) ||
    numericProgress < 0 ||
    numericProgress > 100
  ) {
    throw new Error(
      "Progress must be between 0 and 100."
    );
  }

  const task = modifyTask(taskId, current => {
    requireAssignee(current, user);
    requireEditable(current);

    if (
      !["In Progress", "On Hold"].includes(current.status)
    ) {
      throw new Error("Start the task before updating progress.");
    }

    const nextStatus = status || current.status;

    if (
      !["In Progress", "On Hold"].includes(nextStatus)
    ) {
      throw new Error(
        "Use the completion action to submit a completed task."
      );
    }

    const comments = [
      ...(current.comments || [])
    ];

    if (text(note)) {
      comments.push(
        commentEntry(
          `Progress update (${numericProgress}%): ${text(note)}`,
          user
        )
      );
    }

    return withActivity(
      current,
      {
        progress: numericProgress,
        status: nextStatus,
        comments
      },
      `Progress updated to ${numericProgress}% (${nextStatus})`,
      user
    );
  });

  notify(
    task,
    task.assignedByEmpId,
    `Progress Update: ${task.title}`,
    `${employeeName(user)} updated progress to ${numericProgress}%.`,
    "trending-up"
  );

  return task;
}


// ============================================================
// COMPLETE TASK
// Supports old and new modal signatures.
// ============================================================

export function completeTask(
  taskId,
  completionRemarks,
  completionProof,
  user
) {
  // New modal:
  // completeTask(id, remarks, currentUser)

  if (
    !user &&
    completionProof &&
    typeof completionProof === "object" &&
    (
      completionProof.employeeId ||
      completionProof.id
    )
  ) {
    user = completionProof;
    completionProof = null;
  }

  if (!text(completionRemarks)) {
    throw new Error(
      "Completion remarks are required."
    );
  }

  const task = modifyTask(taskId, current => {
    requireAssignee(current, user);

    if (
      !["In Progress", "On Hold"].includes(current.status)
    ) {
      throw new Error(
        "Only active tasks can be submitted for review."
      );
    }

    return withActivity(
      current,
      {
        status: "Completed",
        progress: 100,
        completionRemarks: text(completionRemarks),
        completionProof: completionProof || null,
        completedAt: now()
      },
      "Task Marked as Completed",
      user
    );
  });

  notify(
    task,
    task.assignedByEmpId,
    `Task Completed: ${task.title}`,
    `${employeeName(user)} submitted the task for review.`,
    "check-circle"
  );

  patchTaskToApi(task, { completionRemarks: task.completionRemarks });

  return task;
}


// ============================================================
// VERIFY AND CLOSE TASK
// ============================================================

export function verifyAndCloseTask(
  taskId,
  closingNote,
  supervisor
) {
  const task = modifyTask(taskId, current => {
    requireManager(current, supervisor);

    if (isAssignee(current, supervisor)) {
      throw new Error(
        "Employees cannot verify their own completed tasks."
      );
    }

    if (current.status !== "Completed") {
      throw new Error(
        "Only completed tasks can be verified and closed."
      );
    }

    return withActivity(
      current,
      {
        status: "Closed",
        progress: 100,
        closedBy: employeeName(supervisor),
        closedByEmpId: employeeId(supervisor),
        closedAt: now(),
        closingNote:
          text(closingNote) || "Verified and approved."
      },
      "Task Verified & Closed",
      supervisor
    );
  });

  notify(
    task,
    task.assigneeId,
    `Task Verified & Closed: ${task.title}`,
    `${employeeName(supervisor)} verified and closed your task.`,
    "check-circle"
  );

  patchTaskToApi(task, {
    closedBy: task.closedBy,
    closedAt: task.closedAt,
    closingNote: task.closingNote
  });

  return task;
}


// ============================================================
// EDIT TASK DETAILS
// ============================================================

export function updateTaskDetails(
  taskId,
  changes,
  supervisor
) {
  const task = modifyTask(taskId, current => {
    requireManager(current, supervisor);
    requireEditable(current);

    const updates = {};

    if (changes.title !== undefined) {
      if (!text(changes.title)) {
        throw new Error("Task title is required.");
      }

      updates.title = text(changes.title);
    }

    if (changes.description !== undefined) {
      if (!text(changes.description)) {
        throw new Error("Description is required.");
      }

      updates.description = text(changes.description);
    }

    if (changes.priority !== undefined) {
      if (!TASK_PRIORITIES.includes(changes.priority)) {
        throw new Error("Invalid task priority.");
      }

      updates.priority = changes.priority;
    }

    if (
      changes.category !== undefined ||
      changes.taskCategory !== undefined
    ) {
      const category = text(
        changes.category || changes.taskCategory
      );

      if (!category) {
        throw new Error("Task category is required.");
      }

      updates.category = category;
      updates.taskCategory = category;
    }

    if (changes.instructions !== undefined) {
      updates.instructions = text(changes.instructions);
    }

    if (changes.attachments !== undefined) {
      if (!Array.isArray(changes.attachments)) {
        throw new Error("Invalid attachments.");
      }

      updates.attachments = changes.attachments;
    }

    return withActivity(
      current,
      updates,
      "Task Details Updated",
      supervisor
    );
  });

  notify(
    task,
    task.assigneeId,
    `Task Updated: ${task.title}`,
    `${employeeName(supervisor)} updated task details.`,
    "edit"
  );

  return task;
}

export const editTask = updateTaskDetails;


// ============================================================
// REASSIGN TASK
// ============================================================

export function reassignTask(
  taskId,
  newAssignee,
  reason,
  supervisor
) {
  // New modal:
  // reassignTask(id, employee, currentUser)

  if (reason && typeof reason === "object") {
    supervisor = reason;
    reason = "Reassigned by supervisor.";
  }

  const reassignmentReason =
    text(reason) || "Reassigned by supervisor.";

  let previousAssigneeId = "";

  const task = modifyTask(taskId, current => {
    requireManager(current, supervisor);
    requireEditable(current);

    if (!canAssignToEmployee(supervisor, newAssignee)) {
      throw new Error(
        "The selected employee is not eligible."
      );
    }

    if (
      normalize(employeeId(newAssignee)) ===
      normalize(current.assigneeId)
    ) {
      throw new Error(
        "Select a different employee."
      );
    }

    previousAssigneeId = current.assigneeId;

    return withActivity(
      current,
      {
        assigneeId: employeeId(newAssignee),
        assigneeName: employeeName(newAssignee),
        assigneeRole: employeeRole(newAssignee),
        assigneeDept: employeeDept(newAssignee),

        previousAssigneeId,
        reassignmentReason,
        reassignedAt: now(),
        reassignedBy: employeeName(supervisor)
      },
      `Reassigned to ${employeeName(newAssignee)}. Reason: ${reassignmentReason}`,
      supervisor
    );
  });

  notify(
    task,
    task.assigneeId,
    `Task Reassigned: ${task.title}`,
    `Assigned to you by ${employeeName(supervisor)}. Reason: ${reassignmentReason}`,
    "check-square"
  );

  if (previousAssigneeId !== task.assigneeId) {
    notify(
      task,
      previousAssigneeId,
      `Task Reassigned: ${task.title}`,
      `This task has been reassigned to ${task.assigneeName}.`,
      "users"
    );
  }

  return task;
}


// ============================================================
// CHANGE DUE DATE
// ============================================================

export function changeTaskDueDate(
  taskId,
  newDueDate,
  reason,
  supervisor
) {
  // New modal:
  // changeTaskDueDate(id, date, currentUser)

  if (reason && typeof reason === "object") {
    supervisor = reason;
    reason = "Deadline revised by supervisor.";
  }

  const changeReason =
    text(reason) || "Deadline revised by supervisor.";

  if (
    !validDate(newDueDate) ||
    newDueDate < today()
  ) {
    throw new Error("Select a valid future due date or today.");
  }

  const task = modifyTask(taskId, current => {
    requireManager(current, supervisor);
    requireEditable(current);

    if (
      current.startDate &&
      newDueDate < current.startDate
    ) {
      throw new Error(
        "Due date cannot be before the start date."
      );
    }

    if (newDueDate === current.dueDate) {
      throw new Error(
        "Select a different due date."
      );
    }

    return withActivity(
      current,
      {
        previousDueDate: current.dueDate,
        dueDate: newDueDate,
        dueDateChangeReason: changeReason,
        dueDateChangedAt: now()
      },
      `Due date changed from ${current.dueDate} to ${newDueDate}. Reason: ${changeReason}`,
      supervisor
    );
  });

  notify(
    task,
    task.assigneeId,
    `Task Due Date Updated: ${task.title}`,
    `New deadline: ${newDueDate}. Reason: ${changeReason}`,
    "calendar"
  );

  return task;
}


// ============================================================
// CANCEL TASK - SOFT CANCELLATION
// ============================================================

export function cancelTask(
  taskId,
  reason,
  supervisor
) {
  if (!text(reason)) {
    throw new Error(
      "Cancellation reason is required."
    );
  }

  const task = modifyTask(taskId, current => {
    requireManager(current, supervisor);
    requireEditable(current);

    return withActivity(
      current,
      {
        previousStatus: current.status,
        status: "Cancelled",
        cancellationReason: text(reason),
        cancelledBy: employeeName(supervisor),
        cancelledByEmpId: employeeId(supervisor),
        cancelledAt: now()
      },
      `Task Cancelled. Reason: ${text(reason)}`,
      supervisor
    );
  });

  notify(
    task,
    task.assigneeId,
    `Task Cancelled: ${task.title}`,
    `Cancelled by ${employeeName(supervisor)}. Reason: ${text(reason)}`,
    "x-circle"
  );

  return task;
}


// ============================================================
// TASK COMMENTS AND DISCUSSION
// ============================================================

export function addTaskComment(
  taskId,
  commentText,
  user
) {
  requireUser(user);

  if (!text(commentText)) {
    throw new Error("Comment cannot be empty.");
  }

  const task = modifyTask(taskId, current => {
    if (
      !isAssignee(current, user) &&
      !canManageTask(current, user)
    ) {
      throw new Error(
        "You do not have access to this discussion."
      );
    }

    return withActivity(
      current,
      {
        comments: [
          ...(current.comments || []),
          commentEntry(commentText, user)
        ]
      },
      "Comment Added",
      user
    );
  });

  const recipientId = isAssignee(task, user)
    ? task.assignedByEmpId
    : task.assigneeId;

  if (recipientId !== employeeId(user)) {
    notify(
      task,
      recipientId,
      `New Comment on: ${task.title}`,
      `${employeeName(user)}: ${text(commentText).slice(0, 100)}`,
      "message-square"
    );
  }

  return task;
}


// ============================================================
// TASK UPDATE SUBSCRIPTION
// ============================================================

export function subscribeTasks(callback) {
  if (typeof callback !== "function") {
    return () => {};
  }

  const handler = event => {
    if (
      event.type === "storage" &&
      event.key !== null &&
      event.key !== STORAGE_KEY
    ) {
      return;
    }

    callback();
  };

  window.addEventListener(
    EVENT_NAME,
    handler
  );

  window.addEventListener(
    "storage",
    handler
  );

  return () => {
    window.removeEventListener(
      EVENT_NAME,
      handler
    );

    window.removeEventListener(
      "storage",
      handler
    );
  };
}
