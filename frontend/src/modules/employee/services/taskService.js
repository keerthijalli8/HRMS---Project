// src/services/taskService.js
// Mock only. Replace with real API; enforce scope and rules on the server.

import { apiClient, hasBackendSession } from '../../../api/index.js';
import { INITIAL_TASKS } from '../data/employee.js';
import { authService } from './authService.js';

const STORAGE_TASKS_KEY = 'hrms_emp_tasks';

function computeDueNote(dueDateStr) {
  if (!dueDateStr) return 'No deadline';
  const parsed = new Date(`${String(dueDateStr).slice(0, 10)}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return String(dueDateStr);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const diffDays = Math.round((parsed.getTime() - today.getTime()) / 86400000);
  if (diffDays === 0) return 'Due today';
  if (diffDays === 1) return 'Due tomorrow';
  if (diffDays > 1 && diffDays <= 7) return `Due in ${diffDays} days`;
  if (diffDays > 7) return `Due ${String(dueDateStr).slice(0, 10)}`;
  if (diffDays === -1) return 'Overdue by 1 day';
  return `Overdue by ${Math.abs(diffDays)} days`;
}

function normalizeAssignedBy(t, meta) {
  if (meta?.assignedBy && typeof meta.assignedBy === 'object' && meta.assignedBy.name) {
    return meta.assignedBy;
  }
  const name =
    t.assignedByName ||
    (typeof meta?.assignedBy === 'string' && meta.assignedBy.trim()) ||
    (typeof t.assignedBy === 'string' && t.assignedBy.trim()) ||
    'Manager';
  return {
    id: (typeof t.assignedBy === 'string' && t.assignedBy) || meta?.assignedById || 'MANAGER',
    name,
  };
}

function mapServerTaskToUi(t) {
  const meta = t.meta && typeof t.meta === 'object' ? t.meta : {};
  const dueDate = t.dueDate || meta.dueDate || '';
  return {
    ...meta,
    id: t.id,
    title: t.title || 'Untitled Task',
    description: t.description || '',
    priority: t.priority || 'Medium',
    status: t.status || 'To do',
    progress: Number(t.progress ?? 0),
    dueDate,
    dueNote: meta.dueNote || computeDueNote(dueDate),
    assignedBy: normalizeAssignedBy(t, meta),
    waitingForManager: Boolean(t.waitingForManager),
    checklist: Array.isArray(t.checklist) ? t.checklist : [],
    comments: Array.isArray(t.comments) ? t.comments : [],
    timeLogs: Array.isArray(t.timeLogs) ? t.timeLogs : []
  };
}

function load() {
  const defaultTasks = hasBackendSession() ? [] : INITIAL_TASKS;
  try {
    const raw = localStorage.getItem(STORAGE_TASKS_KEY);
    return raw ? JSON.parse(raw) : defaultTasks;
  } catch {
    return defaultTasks;
  }
}

function save(tasks) {
  localStorage.setItem(STORAGE_TASKS_KEY, JSON.stringify(tasks));
}

export const taskService = {
  async getTasks() {
    if (hasBackendSession()) {
      try {
        const res = await apiClient.get('/v1/tasks');
        const rows = Array.isArray(res?.data) ? res.data : [];
        const mapped = rows.map(mapServerTaskToUi);
        save(mapped);
        return mapped;
      } catch (err) {
        console.warn('Failed to fetch tasks from backend:', err);
        return load();
      }
    }
    await new Promise(r => setTimeout(r, 200));
    return load();
  },

  async updateTaskStatus(taskId, newStatus) {
    await new Promise(r => setTimeout(r, 300));
    const tasks = load();
    const task = tasks.find(t => t.id === taskId);
    if (!task) throw new Error('Task not found');

    // Rule: Employee can move To do -> In progress -> In review.
    // If moving to 'Done', it enters "In review" with flag 'Waiting for manager approval'
    let effectiveStatus = newStatus;
    let waitingForManager = false;

    if (newStatus === 'Done') {
      effectiveStatus = 'In review';
      waitingForManager = true;
    }

    const updated = tasks.map(t => {
      if (t.id === taskId) {
        return {
          ...t,
          status: effectiveStatus,
          waitingForManager,
          progress: newStatus === 'Done' ? 100 : t.progress
        };
      }
      return t;
    });

    save(updated);
    if (hasBackendSession() && String(taskId).startsWith('TSK_')) {
      apiClient.patch(`/v1/tasks/${encodeURIComponent(taskId)}`, {
        status: effectiveStatus,
        waitingForManager,
        progress: newStatus === 'Done' ? 100 : task.progress
      }).catch(() => {});
    }
    return { taskId, newStatus: effectiveStatus, waitingForManager };
  },

  async updateProgress(taskId, progress) {
    await new Promise(r => setTimeout(r, 200));
    const tasks = load();
    const updated = tasks.map(t => t.id === taskId ? { ...t, progress: Number(progress) } : t);
    save(updated);
    if (hasBackendSession() && String(taskId).startsWith('TSK_')) {
      apiClient.patch(`/v1/tasks/${encodeURIComponent(taskId)}`, { progress: Number(progress) }).catch(() => {});
    }
    return true;
  },

  async toggleChecklistItem(taskId, itemIndex) {
    await new Promise(r => setTimeout(r, 150));
    const tasks = load();
    let nextChecklist = null;
    const updated = tasks.map(t => {
      if (t.id === taskId) {
        const checklist = [...(t.checklist || [])];
        if (checklist[itemIndex]) {
          checklist[itemIndex] = {
            ...checklist[itemIndex],
            done: !checklist[itemIndex].done
          };
        }
        nextChecklist = checklist;
        return { ...t, checklist };
      }
      return t;
    });
    save(updated);
    if (hasBackendSession() && String(taskId).startsWith('TSK_') && nextChecklist) {
      apiClient.patch(`/v1/tasks/${encodeURIComponent(taskId)}`, { checklist: nextChecklist }).catch(() => {});
    }
    return true;
  },

  async logTime(taskId, hours, note) {
    await new Promise(r => setTimeout(r, 300));
    const tasks = load();
    const newLog = {
      id: 'tl-' + Date.now(),
      hours: Number(hours),
      date: new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }),
      note
    };

    let nextLogs = null;
    const updated = tasks.map(t => {
      if (t.id === taskId) {
        nextLogs = [newLog, ...(t.timeLogs || [])];
        return {
          ...t,
          timeLogs: nextLogs
        };
      }
      return t;
    });
    save(updated);
    if (hasBackendSession() && String(taskId).startsWith('TSK_') && nextLogs) {
      apiClient.patch(`/v1/tasks/${encodeURIComponent(taskId)}`, { timeLogs: nextLogs }).catch(() => {});
    }
    return newLog;
  },

  async addComment(taskId, text) {
    await new Promise(r => setTimeout(r, 250));
    const tasks = load();
    const newComment = {
      id: 'c-' + Date.now(),
      user: authService.getStoredProfile().name,
      time: 'Just now',
      text
    };

    let nextComments = null;
    const updated = tasks.map(t => {
      if (t.id === taskId) {
        nextComments = [...(t.comments || []), newComment];
        return {
          ...t,
          comments: nextComments
        };
      }
      return t;
    });
    save(updated);
    if (hasBackendSession() && String(taskId).startsWith('TSK_') && nextComments) {
      apiClient.patch(`/v1/tasks/${encodeURIComponent(taskId)}`, { comments: nextComments }).catch(() => {});
    }
    return newComment;
  },

  async requestExtension(taskId, newDate, reason) {
    await new Promise(r => setTimeout(r, 350));
    const tasks = load();
    const ext = { newDate, reason, status: 'Pending manager approval' };
    const updated = tasks.map(t => {
      if (t.id === taskId) {
        return {
          ...t,
          extensionRequested: ext
        };
      }
      return t;
    });
    save(updated);
    if (hasBackendSession() && String(taskId).startsWith('TSK_')) {
      apiClient.patch(`/v1/tasks/${encodeURIComponent(taskId)}`, { meta: { extensionRequested: ext } }).catch(() => {});
    }
    return true;
  }
};

export default taskService;

