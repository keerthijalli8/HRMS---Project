
import React, {
  useState,
  useEffect,
  useMemo,
  useRef
} from "react";

import { Icon } from "../components/Icon.jsx";
import { Avatar } from "../components/Avatar.jsx";
import { Select } from "../components/Select.jsx";

import {
  formatDate,
  formatPercent
} from "../utils/format.js";

import {
  getMyTasks,
  getTeamTasks,
  canUserAssignTasks,
  isTaskOverdue,
  getTaskDueNotice,
  subscribeTasks,
  startTask
} from "../services/taskStore.js";

import {
  TaskDetailModal,
  AssignTaskModal,
  UpdateProgressModal,
  CompleteTaskModal,
  ReassignTaskModal,
  ChangeDueDateModal,
  VerifyCloseModal
} from "../components/TaskModals.jsx";


// ============================================================
// CONFIGURATION
// ============================================================

const PAGE_SIZES = [5, 10, 20, 50];

const PRIORITY_ORDER = {
  Critical: 4,
  High: 3,
  Medium: 2,
  Low: 1
};

const PRIORITY_STYLES = {
  Critical: "text-bad bg-bad/10 border-bad/30",
  High: "text-bad bg-bad/10 border-bad/30",
  Medium: "text-warn bg-warn/10 border-warn/30",
  Low: "text-good bg-good/10 border-good/30"
};

const STATUS_STYLES = {
  Pending: "text-muted bg-surface2 border-line",
  "In Progress": "text-accent bg-accent/10 border-accent/25",
  "On Hold": "text-warn bg-warn/10 border-warn/25",
  Completed: "text-good bg-good/10 border-good/25",
  Closed: "text-good bg-good/10 border-good/25",
  Cancelled: "text-bad bg-bad/10 border-bad/25",
  Canceled: "text-bad bg-bad/10 border-bad/25",
  Overdue: "text-bad bg-bad/10 border-bad/25"
};

const BUTTON_BASE = `
  inline-flex items-center justify-center gap-1.5
  rounded-lg border px-3 py-1.5
  text-[11px] font-semibold
  transition-colors cursor-pointer
  focus-visible:outline-none
  focus-visible:ring-2
  focus-visible:ring-accent/40
`;


// ============================================================
// HELPER FUNCTIONS
// ============================================================

function normalize(value) {
  return String(value ?? "").trim().toLowerCase();
}


function isCompletedTask(task) {
  return ["Completed", "Closed"].includes(task?.status);
}


function isCancelledTask(task) {
  return ["Cancelled", "Canceled"].includes(task?.status);
}


function isHistoryTask(task) {
  return isCompletedTask(task) || isCancelledTask(task);
}


function isOverdueTask(task) {
  return !isHistoryTask(task) && isTaskOverdue(task);
}


function uniqueTasks(tasks) {
  const map = new Map();

  (tasks || []).forEach(task => {
    if (task?.id) {
      map.set(task.id, task);
    }
  });

  return Array.from(map.values());
}


function matchesIdentity(user, employeeId, employeeName) {
  if (!user) return false;

  const currentId = normalize(user.employeeId);
  const targetId = normalize(employeeId);

  if (currentId && targetId) {
    return currentId === targetId;
  }

  const currentName = normalize(user.name);
  const targetName = normalize(employeeName);

  return Boolean(
    currentName &&
    targetName &&
    currentName === targetName
  );
}


function isTaskAssignee(task, user) {
  return matchesIdentity(
    user,
    task.assigneeId,
    task.assigneeName
  );
}


function isTaskOwner(task, user) {
  return matchesIdentity(
    user,
    task.assignedByEmpId || task.assignedById,
    task.assignedByName
  );
}


function getProgressValue(task) {
  const progress = Number(task?.progress);

  return Number.isFinite(progress)
    ? Math.max(0, Math.min(100, progress))
    : 0;
}


function safeDate(value) {
  if (!value) return "—";

  return formatDate(value);
}


function getDateValue(value) {
  const parsed = new Date(value).getTime();

  return Number.isFinite(parsed)
    ? parsed
    : Number.MAX_SAFE_INTEGER;
}


function matchesStatus(task, status) {
  if (status === "All") return true;

  if (status === "Overdue") {
    return isOverdueTask(task);
  }

  if (status === "Completed") {
    return isCompletedTask(task);
  }

  if (status === "Cancelled") {
    return isCancelledTask(task);
  }

  return task.status === status;
}


// ============================================================
// PRIORITY BADGE
// ============================================================

function PriorityBadge({ priority }) {
  return (
    <span
      className={`
        inline-flex items-center
        text-[10px] font-semibold
        px-2 py-0.5 rounded-md border
        whitespace-nowrap
        ${
          PRIORITY_STYLES[priority] ||
          "text-muted bg-surface2 border-line"
        }
      `}
    >
      {priority || "Medium"}
    </span>
  );
}


// ============================================================
// STATUS BADGE
// ============================================================

function StatusBadge({ task }) {
  const overdue = isOverdueTask(task);

  const status = overdue
    ? "Overdue"
    : task.status === "Canceled"
      ? "Cancelled"
      : task.status;

  return (
    <span
      title={
        overdue
          ? `Current status: ${task.status}`
          : status
      }
      className={`
        inline-flex items-center gap-1.5
        rounded-full border
        px-2.5 py-1
        text-[10.5px] font-semibold
        whitespace-nowrap
        ${
          STATUS_STYLES[status] ||
          STATUS_STYLES.Pending
        }
      `}
    >
      <span className="w-1.5 h-1.5 rounded-full bg-current shrink-0" />

      {status || "Pending"}
    </span>
  );
}


// ============================================================
// PROGRESS BAR
// ============================================================

function TaskProgress({ task }) {
  const progress = getProgressValue(task);

  return (
    <div className="flex flex-col gap-1.5 min-w-[85px]">

      <span className="
        text-[11px] font-semibold
        font-num text-ink tabular-nums
      ">
        {formatPercent(progress, { decimals: 0 })}
      </span>

      <div
        role="progressbar"
        aria-label={`Progress for ${task.title}`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={progress}
        className="
          w-full h-1.5
          rounded-full
          bg-surface2
          border border-line/40
          overflow-hidden
        "
      >
        <div
          className={`
            h-full rounded-full
            transition-all duration-300
            ${
              isCompletedTask(task)
                ? "bg-good"
                : "bg-accent"
            }
          `}
          style={{
            width: `${progress}%`
          }}
        />
      </div>

    </div>
  );
}


// ============================================================
// KPI CARD
// ============================================================

function KpiCard({
  label,
  count,
  icon,
  active,
  danger,
  onClick
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`
        w-full min-w-0
        rounded-xl border
        px-3 py-3
        min-h-[80px]
        flex flex-col
        justify-between gap-2
        text-left transition-colors
        cursor-pointer
        focus-visible:outline-none
        focus-visible:ring-2
        focus-visible:ring-accent/40
        ${
          active
            ? "bg-accent/10 border-accent/60"
            : "bg-surface2/30 border-line hover:border-accent/40"
        }
      `}
    >

      <div className="flex items-center justify-between gap-2">

        <span
          className={`
            font-display font-bold
            font-num tabular-nums
            text-2xl leading-none
            ${danger ? "text-bad" : "text-ink"}
          `}
        >
          {count ?? 0}
        </span>

        <span
          className={`
            w-8 h-8 rounded-lg
            flex items-center justify-center
            shrink-0
            ${
              danger
                ? "bg-bad/10 text-bad"
                : "bg-accent/10 text-accent"
            }
          `}
        >
          <Icon
            name={icon}
            className="w-4 h-4"
          />
        </span>

      </div>

      <span className="
        text-[11.5px] font-medium
        text-muted leading-snug
      ">
        {label}
      </span>

    </button>
  );
}


// ============================================================
// SCOPE TAB
// ============================================================

function ScopeTab({
  label,
  icon,
  count,
  active,
  onClick
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`
        inline-flex items-center
        gap-2 px-3.5 py-2
        rounded-lg
        text-xs font-semibold
        whitespace-nowrap
        transition-colors cursor-pointer
        ${
          active
            ? "bg-accent text-on-accent shadow-sm"
            : "text-muted hover:text-ink hover:bg-surface2"
        }
      `}
    >

      <Icon
        name={icon}
        className="w-3.5 h-3.5 shrink-0"
      />

      <span>{label}</span>

      <span
        className={`
          font-num font-semibold
          text-[10px]
          min-w-[20px]
          px-1.5 py-0.5
          rounded-full text-center
          ${
            active
              ? "bg-black/15 text-on-accent"
              : "bg-surface2 text-muted border border-line"
          }
        `}
      >
        {count}
      </span>

    </button>
  );
}


// ============================================================
// TASK PERSON
// ============================================================

function TaskPerson({
  task,
  showAssignee
}) {
  const name = showAssignee
    ? task.assigneeName
    : task.assignedByName;

  const employeeId = showAssignee
    ? task.assigneeId
    : task.assignedByEmpId;

  const description = showAssignee
    ? [
        task.assigneeId,
        task.assigneeRole,
        task.assigneeDept
      ].filter(Boolean).join(" · ")
    : [
        task.assignedByEmpId,
        task.assignedByRole
      ].filter(Boolean).join(" · ");

  return (
    <div className="flex items-center gap-2.5 min-w-0">

      <Avatar
        name={name || "Unknown"}
        employeeId={employeeId}
        size="sm"
      />

      <div className="flex flex-col min-w-0 gap-0.5">

        <span className="
          text-xs font-semibold text-ink
          max-w-[180px] truncate
        ">
          {name || "—"}
        </span>

        <span
          title={description}
          className="
            text-[10.5px] text-muted
            max-w-[190px] truncate
          "
        >
          {description || "—"}
        </span>

      </div>

    </div>
  );
}


// ============================================================
// TASK DUE DATE
// ============================================================

function TaskDueDate({ task }) {
  const overdue = isOverdueTask(task);

  const notice = isCancelledTask(task)
    ? null
    : getTaskDueNotice(task);

  return (
    <div className="flex flex-col gap-1">

      <span
        className={`
          flex items-center gap-1.5
          text-xs font-num
          whitespace-nowrap
          ${
            overdue
              ? "text-bad font-semibold"
              : "text-ink"
          }
        `}
      >
        <Icon
          name="calendar"
          className="w-3.5 h-3.5 text-muted shrink-0"
        />

        {safeDate(task.dueDate)}
      </span>

      {notice && (
        <span
          className={`
            text-[10.5px] whitespace-nowrap
            ${
              notice.type === "bad"
                ? "text-bad"
                : notice.type === "warn"
                  ? "text-warn"
                  : notice.type === "good"
                    ? "text-good"
                    : "text-muted"
            }
          `}
        >
          {notice.text}
        </span>
      )}

    </div>
  );
}


// ============================================================
// TASK MANAGEMENT PAGE
// ============================================================

export const TasksView = ({
  currentUser,
  initialFilter = "All",
  onTriggerToast
}) => {

  // ----------------------------------------------------------
  // EXISTING ROLE CHECK
  // ----------------------------------------------------------

  const isSupervisor = useMemo(() => {
    if (!currentUser) return false;

    const roleStr = normalize(
      currentUser.systemRole || currentUser.role
    );

    return (
      canUserAssignTasks(currentUser) ||
      roleStr.includes("hr") ||
      roleStr.includes("admin") ||
      roleStr.includes("manager")
    );
  }, [currentUser]);


  // ----------------------------------------------------------
  // PAGE STATE
  // ----------------------------------------------------------

  const [activeTab, setActiveTab] =
    useState("my_tasks");

  const [viewMode, setViewMode] =
    useState("list");

  const [searchTerm, setSearchTerm] =
    useState("");

  const [priorityFilter, setPriorityFilter] =
    useState("All");

  const [statusFilter, setStatusFilter] =
    useState(initialFilter || "All");

  const [categoryFilter, setCategoryFilter] =
    useState("All");

  const [sortBy, setSortBy] =
    useState("due_soon");

  const [page, setPage] =
    useState(1);

  const [pageSize, setPageSize] =
    useState(10);

  const [refreshKey, setRefreshKey] =
    useState(0);

  const [startingTaskId, setStartingTaskId] =
    useState(null);

  const taskListRef = useRef(null);


  // ----------------------------------------------------------
  // MODAL STATE
  // ----------------------------------------------------------

  const [selectedTask, setSelectedTask] =
    useState(null);

  const [isAssignOpen, setIsAssignOpen] =
    useState(false);

  const [progressTask, setProgressTask] =
    useState(null);

  const [completeTaskItem, setCompleteTaskItem] =
    useState(null);

  const [reassignTaskItem, setReassignTaskItem] =
    useState(null);

  const [changeDueTaskItem, setChangeDueTaskItem] =
    useState(null);

  const [verifyCloseTaskItem, setVerifyCloseTaskItem] =
    useState(null);


  // ----------------------------------------------------------
  // EXISTING TASK STORE SUBSCRIPTION
  // ----------------------------------------------------------

  useEffect(() => {
    const unsubscribe = subscribeTasks(() => {
      setRefreshKey(previous => previous + 1);
    });

    return () => {
      if (typeof unsubscribe === "function") {
        unsubscribe();
      }
    };
  }, []);


  useEffect(() => {
    setActiveTab("my_tasks");
    setIsAssignOpen(false);
    setSelectedTask(null);
    setProgressTask(null);
    setCompleteTaskItem(null);
    setReassignTaskItem(null);
    setChangeDueTaskItem(null);
    setVerifyCloseTaskItem(null);
    setSearchTerm("");
    setPriorityFilter("All");
    setCategoryFilter("All");
    setStatusFilter(initialFilter || "All");
    setPage(1);
  }, [currentUser?.employeeId]);


  useEffect(() => {
    setActiveTab("my_tasks");
    setStatusFilter(initialFilter || "All");
    setPage(1);
  }, [initialFilter]);


  // ----------------------------------------------------------
  // TASK DATA
  // ----------------------------------------------------------

  const myTasks = useMemo(() => {
    if (!currentUser) return [];

    return uniqueTasks(
      getMyTasks(currentUser) || []
    );
  }, [currentUser, refreshKey]);


  const teamTasks = useMemo(() => {
    if (!currentUser || !isSupervisor) return [];

    return uniqueTasks(
      getTeamTasks(currentUser) || []
    );
  }, [
    currentUser,
    isSupervisor,
    refreshKey
  ]);


  const allAccessibleTasks = useMemo(() => {
    return uniqueTasks([
      ...myTasks,
      ...teamTasks
    ]);
  }, [
    myTasks,
    teamTasks
  ]);


  // Only tasks assigned by the logged-in user.

  const assignedByMeTasks = useMemo(() => {
    if (!isSupervisor) return [];

    return allAccessibleTasks.filter(task =>
      isTaskOwner(task, currentUser)
    );
  }, [
    allAccessibleTasks,
    currentUser,
    isSupervisor
  ]);


  const historyTasks = useMemo(() => {
    return allAccessibleTasks.filter(isHistoryTask);
  }, [allAccessibleTasks]);


  const effectiveTab =
    !isSupervisor &&
    ["assigned_by_me", "team_tasks"].includes(activeTab)
      ? "my_tasks"
      : activeTab;


  const scopedTasks = useMemo(() => {
    switch (effectiveTab) {
      case "assigned_by_me":
        return assignedByMeTasks;

      case "team_tasks":
        return teamTasks;

      case "history":
        return historyTasks;

      default:
        return myTasks;
    }
  }, [
    effectiveTab,
    assignedByMeTasks,
    teamTasks,
    historyTasks,
    myTasks
  ]);


  // ----------------------------------------------------------
  // KPI CALCULATIONS
  // ----------------------------------------------------------

  const stats = useMemo(() => {
    return {
      total: scopedTasks.length,

      pending: scopedTasks.filter(
        task => task.status === "Pending"
      ).length,

      inProgress: scopedTasks.filter(
        task => task.status === "In Progress"
      ).length,

      onHold: scopedTasks.filter(
        task => task.status === "On Hold"
      ).length,

      completed: scopedTasks.filter(
        isCompletedTask
      ).length,

      overdue: scopedTasks.filter(
        isOverdueTask
      ).length,

      cancelled: scopedTasks.filter(
        isCancelledTask
      ).length
    };
  }, [scopedTasks]);


  // ----------------------------------------------------------
  // CATEGORY OPTIONS
  // ----------------------------------------------------------

  const categories = useMemo(() => {
    return [
      ...new Set(
        scopedTasks
          .map(task => task.category || task.taskCategory)
          .filter(Boolean)
      )
    ].sort();
  }, [scopedTasks]);


  // ----------------------------------------------------------
  // FILTERS
  // ----------------------------------------------------------

  const hasActiveFilters =
    searchTerm.trim() !== "" ||
    priorityFilter !== "All" ||
    statusFilter !== "All" ||
    categoryFilter !== "All" ||
    sortBy !== "due_soon";


  const resetFilters = () => {
    setSearchTerm("");
    setPriorityFilter("All");
    setStatusFilter("All");
    setCategoryFilter("All");
    setSortBy("due_soon");
    setPage(1);
  };


  const handleTabChange = tab => {
    setActiveTab(tab);
    resetFilters();
  };


  const handleStatusCardClick = status => {
    setStatusFilter(status);
    setPage(1);

    requestAnimationFrame(() => {
      taskListRef.current?.scrollIntoView({
        behavior: "smooth",
        block: "nearest"
      });
    });
  };


  // ----------------------------------------------------------
  // FILTER AND SORT TASKS
  // ----------------------------------------------------------

  const filteredTasks = useMemo(() => {

    const query = normalize(searchTerm);

    return scopedTasks
      .filter(task => {

        if (query) {
          const searchable = [
            task.id,
            task.title,
            task.description,
            task.assigneeName,
            task.assigneeId,
            task.assigneeRole,
            task.assigneeDept,
            task.assignedByName,
            task.category,
            task.taskCategory
          ]
            .map(normalize)
            .join(" ");

          if (!searchable.includes(query)) {
            return false;
          }
        }


        if (
          priorityFilter !== "All" &&
          task.priority !== priorityFilter
        ) {
          return false;
        }


        if (
          categoryFilter !== "All" &&
          (task.category || task.taskCategory) !== categoryFilter
        ) {
          return false;
        }


        if (!matchesStatus(task, statusFilter)) {
          return false;
        }

        return true;

      })
      .sort((a, b) => {

        if (sortBy === "due_soon") {
          return (
            getDateValue(a.dueDate) -
            getDateValue(b.dueDate)
          );
        }


        if (sortBy === "due_late") {
          return (
            getDateValue(b.dueDate) -
            getDateValue(a.dueDate)
          );
        }


        if (sortBy === "priority") {
          return (
            (PRIORITY_ORDER[b.priority] || 0) -
            (PRIORITY_ORDER[a.priority] || 0)
          );
        }


        if (sortBy === "recent") {
          const aTime = new Date(
            a.createdAt || a.assignedAt || 0
          ).getTime();

          const bTime = new Date(
            b.createdAt || b.assignedAt || 0
          ).getTime();

          return (
            (bTime || 0) - (aTime || 0) ||
            String(b.id).localeCompare(
              String(a.id),
              undefined,
              { numeric: true }
            )
          );
        }

        return 0;

      });

  }, [
    scopedTasks,
    searchTerm,
    priorityFilter,
    categoryFilter,
    statusFilter,
    sortBy
  ]);


  // ----------------------------------------------------------
  // PAGINATION
  // ----------------------------------------------------------

  const totalPages = Math.max(
    1,
    Math.ceil(filteredTasks.length / pageSize)
  );

  const currentPage = Math.min(
    page,
    totalPages
  );


  const paginatedTasks = useMemo(() => {
    const startIndex =
      (currentPage - 1) * pageSize;

    return filteredTasks.slice(
      startIndex,
      startIndex + pageSize
    );
  }, [
    filteredTasks,
    currentPage,
    pageSize
  ]);


  useEffect(() => {
    setPage(1);
  }, [
    searchTerm,
    statusFilter,
    priorityFilter,
    categoryFilter,
    sortBy,
    effectiveTab,
    pageSize
  ]);


  useEffect(() => {
    if (page > totalPages) {
      setPage(totalPages);
    }
  }, [page, totalPages]);


  // ----------------------------------------------------------
  // KANBAN COLUMNS
  // ----------------------------------------------------------

  const kanbanColumns = useMemo(() => {
    const columns = {
      Pending: filteredTasks.filter(
        task => task.status === "Pending"
      ),

      "In Progress": filteredTasks.filter(
        task => task.status === "In Progress"
      ),

      "On Hold": filteredTasks.filter(
        task => task.status === "On Hold"
      ),

      "Completed & Closed": filteredTasks.filter(
        isCompletedTask
      )
    };

    const cancelled = filteredTasks.filter(
      isCancelledTask
    );

    if (cancelled.length > 0) {
      columns.Cancelled = cancelled;
    }

    return columns;
  }, [filteredTasks]);


  // ----------------------------------------------------------
  // TASK ACTIONS
  // ----------------------------------------------------------

  const notify = message => {
    onTriggerToast?.(message);
  };


  const canManageTask = task => {
    if (!isSupervisor || !task) return false;

    return (
      isTaskOwner(task, currentUser) ||
      teamTasks.some(item => item.id === task.id)
    );
  };


  const handleStartTask = async task => {

    if (
      !isTaskAssignee(task, currentUser) ||
      task.status !== "Pending" ||
      startingTaskId
    ) {
      return;
    }

    try {
      setStartingTaskId(task.id);

      const result = await startTask(
        task.id,
        currentUser
      );

      if (
        result === false ||
        result?.success === false
      ) {
        throw new Error(
          result?.message || "Unable to start task."
        );
      }

      setRefreshKey(previous => previous + 1);

      notify(`Started task "${task.title}"`);

    } catch (error) {

      console.error("Start task error:", error);

      notify(
        error?.message || "Unable to start task."
      );

    } finally {

      setStartingTaskId(null);

    }
  };


  const handleOpenAssign = () => {
    if (!isSupervisor) return;

    setIsAssignOpen(true);
  };


  const handleCloseAssign = () => {
    setIsAssignOpen(false);
    setRefreshKey(previous => previous + 1);
  };


  const resolveLiveTask = task => {
    if (!task) return null;

    return (
      allAccessibleTasks.find(
        item => item.id === task.id
      ) || task
    );
  };


  // ----------------------------------------------------------
  // SCOPE TABS
  // ----------------------------------------------------------

  const tabs = [
    {
      id: "my_tasks",
      label: "My Tasks",
      icon: "user",
      count: myTasks.length
    },

    ...(isSupervisor
      ? [
          {
            id: "assigned_by_me",
            label: "Assigned by Me",
            icon: "users",
            count: assignedByMeTasks.length
          },
          {
            id: "team_tasks",
            label: "Team Tasks",
            icon: "users",
            count: teamTasks.length
          }
        ]
      : []),

    {
      id: "history",
      label: "Task History",
      icon: "clock",
      count: historyTasks.length
    }
  ];


  const scopeTitle = {
    my_tasks: "My Tasks",
    assigned_by_me: "Assigned by Me",
    team_tasks: "Team Tasks",
    history: "Task History"
  }[effectiveTab];


  const scopeDescription = {
    my_tasks:
      "Track your assigned tasks and update work progress.",

    assigned_by_me:
      "Monitor the tasks you have assigned to employees.",

    team_tasks:
      "Review tasks within your authorized team scope.",

    history:
      "Review completed, closed and cancelled task records."
  }[effectiveTab];


  // ----------------------------------------------------------
  // KPI ITEMS
  // ----------------------------------------------------------

  const kpiItems = [
    {
      id: "my_tasks",
      label: "Assigned to Me",
      count: myTasks.length,
      icon: "user",
      active:
        effectiveTab === "my_tasks" &&
        statusFilter === "All",
      onClick: () => handleTabChange("my_tasks")
    },

    ...(isSupervisor
      ? [
          {
            id: "assigned_by_me",
            label: "Assigned by Me",
            count: assignedByMeTasks.length,
            icon: "users",
            active:
              effectiveTab === "assigned_by_me" &&
              statusFilter === "All",
            onClick: () =>
              handleTabChange("assigned_by_me")
          }
        ]
      : []),

    {
      id: "Pending",
      label: "Pending",
      count: stats.pending,
      icon: "clock",
      active: statusFilter === "Pending",
      onClick: () =>
        handleStatusCardClick("Pending")
    },

    {
      id: "In Progress",
      label: "In Progress",
      count: stats.inProgress,
      icon: "trending-up",
      active: statusFilter === "In Progress",
      onClick: () =>
        handleStatusCardClick("In Progress")
    },

    {
      id: "Completed",
      label: "Completed",
      count: stats.completed,
      icon: "check-circle",
      active: statusFilter === "Completed",
      onClick: () =>
        handleStatusCardClick("Completed")
    },

    {
      id: "Overdue",
      label: "Overdue",
      count: stats.overdue,
      icon: "alert-triangle",
      danger: stats.overdue > 0,
      active: statusFilter === "Overdue",
      onClick: () =>
        handleStatusCardClick("Overdue")
    }
  ];


  // ----------------------------------------------------------
  // REUSABLE TASK ACTION BUTTONS
  // ----------------------------------------------------------

  const renderTaskActions = task => {

    const isAssignee = isTaskAssignee(
      task,
      currentUser
    );

    const canManage = canManageTask(task);

    return (
      <div className="
        flex items-center justify-end
        gap-1.5 whitespace-nowrap
      ">

        {/* START TASK */}

        {isAssignee && task.status === "Pending" && (

          <button
            type="button"
            disabled={startingTaskId !== null}
            onClick={() => handleStartTask(task)}
            className={`
              ${BUTTON_BASE}
              bg-accent text-on-accent
              border-transparent
              hover:opacity-90
              disabled:opacity-50
              disabled:cursor-not-allowed
            `}
          >

            <Icon
              name="play"
              className="w-3 h-3"
            />

            {
              startingTaskId === task.id
                ? "Starting..."
                : "Start"
            }

          </button>
        )}


        {/* UPDATE PROGRESS */}

        {isAssignee &&
          ["In Progress", "On Hold"].includes(task.status) && (

            <>

              <button
                type="button"
                title="Update Progress"
                aria-label="Update task progress"
                onClick={() => setProgressTask(task)}
                className={`
                  ${BUTTON_BASE}
                  bg-surface2 border-line text-ink
                  hover:border-accent/60
                `}
              >
                %
              </button>


              <button
                type="button"
                onClick={() => setCompleteTaskItem(task)}
                className={`
                  ${BUTTON_BASE}
                  bg-good/10 text-good border-good/30
                  hover:bg-good/20
                `}
              >

                <Icon
                  name="check"
                  className="w-3 h-3"
                />

                Complete

              </button>

            </>
        )}


        {/* VERIFY AND CLOSE */}

        {canManage &&
          !isAssignee &&
          task.status === "Completed" && (

            <button
              type="button"
              onClick={() => setVerifyCloseTaskItem(task)}
              className={`
                ${BUTTON_BASE}
                bg-good/10 text-good border-good/30
                hover:bg-good/20
              `}
            >

              <Icon
                name="check-circle"
                className="w-3.5 h-3.5"
              />

              Verify & Close

            </button>
        )}


        {/* VIEW DETAILS */}

        <button
          type="button"
          title="View Task Details"
          aria-label={`View ${task.title}`}
          onClick={() => setSelectedTask(task)}
          className="
            w-8 h-8 rounded-lg
            bg-surface2 border border-line
            text-accent
            flex items-center justify-center
            hover:border-accent/60
            transition-colors cursor-pointer
          "
        >

          <Icon
            name="eye"
            className="w-3.5 h-3.5"
          />

        </button>

      </div>
    );
  };


  // ==========================================================
  // MAIN PAGE
  // ==========================================================

  return (
    <div className="
      flex flex-col gap-4
      w-full min-w-0 text-left
    ">


      {/* ====================================================
          1. PAGE HEADER & KPI CARDS
      ==================================================== */}

      <section className="
        glass-card !p-4
        rounded-[18px]
        border border-line
        shadow-sm
        flex flex-col gap-4
      ">

        <div className="
          flex flex-wrap items-center
          justify-between gap-3
        ">

          <div className="flex items-center gap-3">

            <div className="
              w-10 h-10 rounded-xl
              bg-accent/10 border border-accent/20
              text-accent
              flex items-center justify-center
              shrink-0
            ">

              <Icon
                name="check-square"
                className="w-5 h-5"
              />

            </div>


            <div>

              <h2 className="
                font-display font-bold
                text-ink text-xl
                leading-tight
              ">
                Task Management
              </h2>

              <p className="
                text-xs text-muted
                mt-1 leading-relaxed
              ">
                Manage, assign and track daily work activities.
              </p>

            </div>

          </div>


          {isSupervisor && (

            <button
              type="button"
              onClick={handleOpenAssign}
              className="
                inline-flex items-center justify-center
                gap-2 min-h-[38px]
                px-4 py-2
                rounded-xl bg-accent
                text-on-accent
                text-xs font-semibold
                shadow-sm hover:brightness-105
                transition cursor-pointer
                focus-visible:outline-none
                focus-visible:ring-2
                focus-visible:ring-accent/40
              "
            >

              <Icon
                name="plus"
                className="w-4 h-4"
              />

              Assign Task

            </button>

          )}

        </div>


        {/* FUNCTIONAL KPI CARDS */}

        <div
          className={`
            grid grid-cols-2
            md:grid-cols-3 gap-2.5
            ${
              isSupervisor
                ? "xl:grid-cols-6"
                : "xl:grid-cols-5"
            }
          `}
        >

          {kpiItems.map(item => (

            <KpiCard
              key={item.id}
              {...item}
            />

          ))}

        </div>


        {/* SCOPE INFORMATION */}

        <div className="
          flex flex-wrap items-center
          justify-between gap-2
          text-[11px] text-muted
        ">

          <span>
            Status summary for {scopeTitle}
          </span>

          <div className="flex items-center gap-3">

            <span>
              On Hold:{" "}
              <strong className="text-ink font-num">
                {stats.onHold}
              </strong>
            </span>

            <span>
              Cancelled:{" "}
              <strong className="text-ink font-num">
                {stats.cancelled}
              </strong>
            </span>

          </div>

        </div>


        {/* TASK SCOPE TABS */}

        <div className="
          flex flex-wrap items-center
          gap-1.5
          pt-3 border-t border-line/60
        ">

          {tabs.map(tab => (

            <ScopeTab
              key={tab.id}
              label={tab.label}
              icon={tab.icon}
              count={tab.count}
              active={effectiveTab === tab.id}
              onClick={() => handleTabChange(tab.id)}
            />

          ))}

        </div>

      </section>


      {/* ====================================================
          2. FILTER TOOLBAR
      ==================================================== */}

      <section
        ref={taskListRef}
        className="
          glass-card !p-4
          border border-line
          rounded-[18px]
          shadow-sm
          flex flex-col gap-3
          scroll-mt-4
        "
      >

        <div className="
          flex flex-wrap items-center
          justify-between gap-3
        ">

          <div>

            <h3 className="
              text-sm font-display
              font-bold text-ink
            ">
              {scopeTitle}
            </h3>

            <p className="
              text-[11.5px] text-muted
              mt-0.5
            ">
              {scopeDescription}
            </p>

          </div>


          {/* LIST AND KANBAN VIEW */}

          <div className="
            flex items-center gap-1
            p-1 rounded-lg
            bg-surface2/50
            border border-line
            shrink-0
          ">

            {[
              {
                id: "list",
                label: "List",
                icon: "list"
              },
              {
                id: "kanban",
                label: "Kanban",
                icon: "columns"
              }
            ].map(mode => (

              <button
                key={mode.id}
                type="button"
                onClick={() => setViewMode(mode.id)}
                aria-pressed={viewMode === mode.id}
                className={`
                  px-3 py-1.5 rounded-md
                  flex items-center gap-1.5
                  text-xs font-semibold
                  transition-colors cursor-pointer
                  ${
                    viewMode === mode.id
                      ? "bg-accent text-on-accent"
                      : "text-muted hover:text-ink"
                  }
                `}
              >

                <Icon
                  name={mode.icon}
                  className="w-3.5 h-3.5"
                />

                {mode.label}

              </button>

            ))}

          </div>

        </div>


        <div className="
          flex flex-wrap items-center
          gap-2.5
          pt-3 border-t border-line/50
        ">

          {/* SEARCH */}

          <div className="
            relative flex-1
            min-w-[200px]
          ">

            <Icon
              name="search"
              className="
                w-4 h-4 text-muted
                absolute left-3 top-1/2
                -translate-y-1/2
              "
            />

            <input
              type="text"
              value={searchTerm}
              onChange={event =>
                setSearchTerm(event.target.value)
              }
              placeholder="Search task, ID, employee..."
              aria-label="Search tasks"
              className="
                w-full min-h-[36px]
                pl-9 pr-8 py-2
                rounded-lg
                bg-surface border border-line
                text-xs text-ink
                focus:outline-none focus:border-accent
              "
            />

            {searchTerm && (

              <button
                type="button"
                title="Clear search"
                aria-label="Clear search"
                onClick={() => setSearchTerm("")}
                className="
                  absolute right-3 top-1/2
                  -translate-y-1/2
                  text-muted hover:text-ink
                  cursor-pointer
                "
              >

                <Icon
                  name="x"
                  className="w-3.5 h-3.5"
                />

              </button>

            )}

          </div>


          {/* STATUS FILTER */}

          <Select
            size="sm"
            value={statusFilter}
            onChange={event =>
              setStatusFilter(event.target.value)
            }
            className="w-36"
            aria-label="Filter by status"
          >

            <option value="All">
              All Statuses
            </option>

            <option value="Pending">
              Pending
            </option>

            <option value="In Progress">
              In Progress
            </option>

            <option value="On Hold">
              On Hold
            </option>

            <option value="Completed">
              Completed / Closed
            </option>

            <option value="Overdue">
              Overdue
            </option>

            <option value="Cancelled">
              Cancelled
            </option>

          </Select>


          {/* PRIORITY FILTER */}

          <Select
            size="sm"
            value={priorityFilter}
            onChange={event =>
              setPriorityFilter(event.target.value)
            }
            className="w-36"
            aria-label="Filter by priority"
          >

            <option value="All">
              All Priorities
            </option>

            <option value="Critical">
              Critical
            </option>

            <option value="High">
              High
            </option>

            <option value="Medium">
              Medium
            </option>

            <option value="Low">
              Low
            </option>

          </Select>


          {/* CATEGORY FILTER */}

          {categories.length > 0 && (

            <Select
              size="sm"
              value={categoryFilter}
              onChange={event =>
                setCategoryFilter(event.target.value)
              }
              className="w-44"
              aria-label="Filter by category"
            >

              <option value="All">
                All Categories
              </option>

              {categories.map(category => (

                <option
                  key={category}
                  value={category}
                >
                  {category}
                </option>

              ))}

            </Select>

          )}


          {/* SORT */}

          <Select
            size="sm"
            value={sortBy}
            onChange={event =>
              setSortBy(event.target.value)
            }
            className="w-40"
            aria-label="Sort tasks"
          >

            <option value="due_soon">
              Due Soonest
            </option>

            <option value="due_late">
              Due Furthest
            </option>

            <option value="priority">
              Highest Priority
            </option>

            <option value="recent">
              Recently Added
            </option>

          </Select>


          {/* RESET FILTERS */}

          {hasActiveFilters && (

            <button
              type="button"
              onClick={resetFilters}
              className="
                px-2.5 py-2
                rounded-lg
                text-xs font-semibold text-accent
                hover:bg-accent/10
                flex items-center gap-1.5
                transition cursor-pointer
              "
            >

              <Icon
                name="rotate-ccw"
                className="w-3.5 h-3.5"
              />

              Reset

            </button>

          )}

        </div>

      </section>


      {/* ====================================================
          3. LIST VIEW
      ==================================================== */}

      {viewMode === "list" ? (

        <section className="
          glass-card !p-0
          border border-line
          rounded-[18px]
          overflow-hidden shadow-sm
          min-w-0
        ">

          <div className="overflow-x-auto">

            <table className="
              w-full min-w-[850px]
              text-left border-collapse
              text-xs
            ">

              <thead>

                <tr className="
                  bg-surface2/50
                  border-b border-line
                  text-[11px] text-muted
                  font-semibold
                ">

                  <th className="px-4 py-3">
                    Task Details
                  </th>

                  <th className="px-3 py-3">
                    {
                      effectiveTab === "my_tasks"
                        ? "Assigned By"
                        : "Assigned To"
                    }
                  </th>

                  <th className="px-3 py-3">
                    Due Date
                  </th>

                  <th className="px-3 py-3">
                    Progress
                  </th>

                  <th className="px-3 py-3">
                    Status
                  </th>

                  <th className="px-4 py-3 text-right">
                    Actions
                  </th>

                </tr>

              </thead>


              <tbody className="divide-y divide-line/50">

                {paginatedTasks.length === 0 ? (

                  <tr>

                    <td
                      colSpan={6}
                      className="px-4 py-12 text-center"
                    >

                      <div className="
                        flex flex-col
                        items-center justify-center
                        gap-2
                      ">

                        <div className="
                          w-12 h-12 rounded-xl
                          bg-surface2 border border-line
                          text-muted
                          flex items-center justify-center
                        ">

                          <Icon
                            name="check-square"
                            className="w-6 h-6"
                          />

                        </div>

                        <h4 className="
                          text-sm font-semibold text-ink
                        ">
                          No tasks found
                        </h4>

                        <p className="
                          text-xs text-muted
                          max-w-[330px]
                        ">
                          {
                            hasActiveFilters
                              ? "Try changing your search or clearing the filters."
                              : "Tasks will appear here when they are assigned."
                          }
                        </p>

                        {hasActiveFilters && (

                          <button
                            type="button"
                            onClick={resetFilters}
                            className={`
                              ${BUTTON_BASE}
                              bg-surface2 border-line
                              text-accent
                            `}
                          >
                            Clear Filters
                          </button>

                        )}

                        {!hasActiveFilters &&
                          isSupervisor &&
                          effectiveTab === "assigned_by_me" && (

                            <button
                              type="button"
                              onClick={handleOpenAssign}
                              className="
                                mt-1 px-4 py-2
                                rounded-lg bg-accent
                                text-on-accent
                                text-xs font-semibold
                                cursor-pointer
                              "
                            >
                              Assign New Task
                            </button>

                        )}

                      </div>

                    </td>

                  </tr>

                ) : (

                  paginatedTasks.map(task => {

                    const overdue = isOverdueTask(task);

                    return (

                      <tr
                        key={task.id}
                        className={`
                          transition-colors
                          hover:bg-surface2/30
                          ${
                            overdue
                              ? "bg-bad/[0.03]"
                              : ""
                          }
                        `}
                      >

                        {/* TASK DETAILS */}

                        <td className="
                          px-4 py-3
                          min-w-[230px]
                          max-w-[340px]
                        ">

                          <div className="flex flex-col gap-1.5">

                            <div className="
                              flex flex-wrap
                              items-center gap-2
                            ">

                              <span className="
                                text-accent
                                font-data font-semibold
                                text-[10.5px]
                              ">
                                {task.id}
                              </span>

                              <PriorityBadge
                                priority={task.priority}
                              />

                              {task.attachments?.length > 0 && (

                                <span className="
                                  flex items-center gap-1
                                  text-[10px] text-muted
                                ">

                                  <Icon
                                    name="paperclip"
                                    className="w-3 h-3"
                                  />

                                  {task.attachments.length}

                                </span>

                              )}

                            </div>


                            <button
                              type="button"
                              onClick={() => setSelectedTask(task)}
                              title={task.title}
                              className="
                                text-left font-semibold
                                text-ink text-[13px]
                                leading-snug line-clamp-1
                                hover:text-accent
                                transition cursor-pointer
                              "
                            >
                              {task.title}
                            </button>


                            <span
                              title={task.description}
                              className="
                                text-[11px]
                                text-muted truncate
                                max-w-[310px]
                              "
                            >
                              {task.description || "No description"}
                            </span>


                            {(task.category || task.taskCategory) && (

                              <span className="
                                text-[10px] text-muted
                                font-medium
                              ">
                                {task.category || task.taskCategory}
                              </span>

                            )}

                          </div>

                        </td>


                        {/* ASSIGNED PERSON */}

                        <td className="px-3 py-3">

                          <TaskPerson
                            task={task}
                            showAssignee={
                              effectiveTab !== "my_tasks"
                            }
                          />

                        </td>


                        {/* DUE DATE */}

                        <td className="px-3 py-3">

                          <TaskDueDate task={task} />

                        </td>


                        {/* PROGRESS */}

                        <td className="px-3 py-3">

                          <TaskProgress task={task} />

                        </td>


                        {/* STATUS */}

                        <td className="px-3 py-3">

                          <StatusBadge task={task} />

                        </td>


                        {/* ACTIONS */}

                        <td className="px-4 py-3">

                          {renderTaskActions(task)}

                        </td>

                      </tr>

                    );
                  })

                )}

              </tbody>

            </table>

          </div>


          {/* ==================================================
              PAGINATION FOOTER
          ================================================== */}

          <div className="
            flex flex-wrap
            items-center justify-between
            gap-3 px-4 py-3
            border-t border-line/60
            bg-surface2/20
          ">

            <span className="
              text-[11.5px] text-muted
            ">

              Showing{" "}

              <strong className="text-ink font-num">

                {
                  filteredTasks.length === 0
                    ? 0
                    : (currentPage - 1) * pageSize + 1
                }

                {"–"}

                {
                  Math.min(
                    currentPage * pageSize,
                    filteredTasks.length
                  )
                }

              </strong>

              {" of "}

              <strong className="text-ink font-num">
                {filteredTasks.length}
              </strong>

              {" tasks"}

            </span>


            <div className="
              flex flex-wrap
              items-center gap-2
            ">

              <span className="text-[11px] text-muted">
                Rows per page:
              </span>

              <Select
                size="sm"
                value={String(pageSize)}
                onChange={event =>
                  setPageSize(Number(event.target.value))
                }
                className="w-16"
                aria-label="Rows per page"
              >

                {PAGE_SIZES.map(size => (

                  <option
                    key={size}
                    value={String(size)}
                  >
                    {size}
                  </option>

                ))}

              </Select>


              <button
                type="button"
                disabled={currentPage <= 1}
                onClick={() =>
                  setPage(previous =>
                    Math.max(1, previous - 1)
                  )
                }
                aria-label="Previous page"
                className="
                  w-8 h-8 rounded-lg
                  bg-surface border border-line
                  text-ink
                  flex items-center justify-center
                  hover:border-accent/50
                  disabled:opacity-40
                  disabled:cursor-not-allowed
                  transition cursor-pointer
                "
              >

                <Icon
                  name="chevron-left"
                  className="w-4 h-4"
                />

              </button>


              <span className="
                min-w-[60px]
                text-center
                text-xs font-num font-semibold
                text-ink
              ">
                {currentPage} / {totalPages}
              </span>


              <button
                type="button"
                disabled={currentPage >= totalPages}
                onClick={() =>
                  setPage(previous =>
                    Math.min(totalPages, previous + 1)
                  )
                }
                aria-label="Next page"
                className="
                  w-8 h-8 rounded-lg
                  bg-surface border border-line
                  text-ink
                  flex items-center justify-center
                  hover:border-accent/50
                  disabled:opacity-40
                  disabled:cursor-not-allowed
                  transition cursor-pointer
                "
              >

                <Icon
                  name="chevron-right"
                  className="w-4 h-4"
                />

              </button>

            </div>

          </div>

        </section>

      ) : (


        /* ==================================================
            4. KANBAN VIEW
        ================================================== */

        <section className="
          grid grid-cols-1
          md:grid-cols-2
          xl:grid-cols-4
          gap-3 items-start
        ">

          {Object.entries(kanbanColumns).map(
            ([columnName, columnTasks]) => {

              const columnStyles = {
                Pending:
                  "bg-surface2/50 border-line text-muted",

                "In Progress":
                  "bg-accent/10 border-accent/30 text-accent",

                "On Hold":
                  "bg-warn/10 border-warn/30 text-warn",

                "Completed & Closed":
                  "bg-good/10 border-good/30 text-good",

                Cancelled:
                  "bg-bad/10 border-bad/30 text-bad"
              };


              return (

                <div
                  key={columnName}
                  className="
                    glass-card !p-3
                    rounded-[18px]
                    border border-line
                    flex flex-col gap-3
                    min-h-[220px]
                    min-w-0
                  "
                >

                  {/* COLUMN HEADER */}

                  <div
                    className={`
                      flex items-center
                      justify-between gap-2
                      px-3 py-2.5
                      border rounded-lg
                      ${columnStyles[columnName]}
                    `}
                  >

                    <span className="
                      text-xs font-semibold
                    ">
                      {columnName}
                    </span>

                    <span className="
                      bg-surface
                      border border-line
                      px-2 py-0.5
                      rounded-full
                      font-num font-bold
                      text-[11px] text-ink
                    ">
                      {columnTasks.length}
                    </span>

                  </div>


                  {/* KANBAN TASKS */}

                  <div className="
                    flex flex-col gap-2.5
                    max-h-[620px]
                    overflow-y-auto
                  ">

                    {columnTasks.length === 0 ? (

                      <div className="
                        py-8 text-center
                        text-xs text-muted
                      ">
                        No tasks in this column.
                      </div>

                    ) : (

                      columnTasks.map(task => (

                        <div
                          key={task.id}
                          className={`
                            bg-surface
                            border rounded-xl
                            p-3 flex flex-col gap-3
                            transition-colors
                            ${
                              isOverdueTask(task)
                                ? "border-bad/40"
                                : "border-line hover:border-accent/40"
                            }
                          `}
                        >

                          <div className="
                            flex items-center
                            justify-between gap-2
                          ">

                            <span className="
                              text-[10.5px]
                              font-data font-semibold
                              text-accent
                            ">
                              {task.id}
                            </span>

                            <PriorityBadge
                              priority={task.priority}
                            />

                          </div>


                          <button
                            type="button"
                            onClick={() => setSelectedTask(task)}
                            className="
                              text-left text-[13px]
                              font-semibold text-ink
                              leading-snug
                              hover:text-accent
                              cursor-pointer line-clamp-2
                            "
                          >
                            {task.title}
                          </button>


                          <p className="
                            text-[11px]
                            text-muted
                            line-clamp-2
                          ">
                            {task.description}
                          </p>


                          <TaskPerson
                            task={task}
                            showAssignee={
                              effectiveTab !== "my_tasks"
                            }
                          />


                          <TaskProgress task={task} />


                          <div className="
                            border-t border-line/50
                            pt-2.5
                            flex flex-wrap items-center
                            justify-between gap-2
                          ">

                            <TaskDueDate task={task} />

                            <StatusBadge task={task} />

                          </div>


                          <div className="
                            pt-2
                            border-t border-line/40
                            overflow-x-auto
                          ">

                            {renderTaskActions(task)}

                          </div>

                        </div>

                      ))

                    )}

                  </div>

                </div>

              );
            }
          )}

        </section>

      )}


      {/* ====================================================
          5. ASSIGN TASK MODAL
      ==================================================== */}

      {isSupervisor && isAssignOpen && (

        <AssignTaskModal
          isOpen={isAssignOpen}
          currentUser={currentUser}
          onClose={handleCloseAssign}
          onTriggerToast={onTriggerToast}
        />

      )}


      {/* ====================================================
          6. TASK DETAILS MODAL
      ==================================================== */}

      {selectedTask && (

        <TaskDetailModal
          task={resolveLiveTask(selectedTask)}
          currentUser={currentUser}
          isOpen={Boolean(selectedTask)}
          onClose={() => setSelectedTask(null)}
          onTriggerToast={onTriggerToast}

          onOpenReassign={task => {
            const target = task || selectedTask;

            if (
              canManageTask(target) &&
              !isHistoryTask(target)
            ) {
              setSelectedTask(null);
              setReassignTaskItem(target);
            }
          }}

          onOpenChangeDue={task => {
            const target = task || selectedTask;

            if (
              canManageTask(target) &&
              !isHistoryTask(target)
            ) {
              setSelectedTask(null);
              setChangeDueTaskItem(target);
            }
          }}
        />

      )}


      {/* ====================================================
          7. UPDATE PROGRESS MODAL
      ==================================================== */}

      {progressTask && (

        <UpdateProgressModal
          task={resolveLiveTask(progressTask)}
          currentUser={currentUser}
          isOpen={Boolean(progressTask)}
          onClose={() => setProgressTask(null)}
          onTriggerToast={onTriggerToast}
        />

      )}


      {/* ====================================================
          8. COMPLETE TASK MODAL
      ==================================================== */}

      {completeTaskItem && (

        <CompleteTaskModal
          task={resolveLiveTask(completeTaskItem)}
          currentUser={currentUser}
          isOpen={Boolean(completeTaskItem)}
          onClose={() => setCompleteTaskItem(null)}
          onTriggerToast={onTriggerToast}
        />

      )}


      {/* ====================================================
          9. REASSIGN TASK MODAL
      ==================================================== */}

      {reassignTaskItem && (

        <ReassignTaskModal
          task={resolveLiveTask(reassignTaskItem)}
          currentUser={currentUser}
          isOpen={Boolean(reassignTaskItem)}
          onClose={() => setReassignTaskItem(null)}
          onTriggerToast={onTriggerToast}
        />

      )}


      {/* ====================================================
          10. CHANGE DUE DATE MODAL
      ==================================================== */}

      {changeDueTaskItem && (

        <ChangeDueDateModal
          task={resolveLiveTask(changeDueTaskItem)}
          currentUser={currentUser}
          isOpen={Boolean(changeDueTaskItem)}
          onClose={() => setChangeDueTaskItem(null)}
          onTriggerToast={onTriggerToast}
        />

      )}


      {/* ====================================================
          11. VERIFY AND CLOSE MODAL
      ==================================================== */}

      {verifyCloseTaskItem && (

        <VerifyCloseModal
          task={resolveLiveTask(verifyCloseTaskItem)}
          currentUser={currentUser}
          isOpen={Boolean(verifyCloseTaskItem)}
          onClose={() => setVerifyCloseTaskItem(null)}
          onTriggerToast={onTriggerToast}
        />

      )}

    </div>
  );
};

export default TasksView;
