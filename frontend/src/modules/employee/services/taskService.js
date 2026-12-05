// src/services/taskService.js
// Mock only. Replace with real API; enforce scope and rules on the server.

import { apiClient, getStoredToken } from '../../../api/index.js';
import { INITIAL_TASKS } from '../data/employee.js';
import { authService } from './authService.js';

const STORAGE_TASKS_KEY = 'hrms_emp_tasks';

function hasBackendSession() {
  const token = getStoredToken();
  return Boolean(token && !token.startsWith('hrms-test-only:'));
}

function mapServerTaskToUi(t) {
  const meta = t.meta && typeof t.meta === 'object' ? t.meta : {};
  return {
    ...meta,
    id: t.id,
    title: t.title,
    description: t.description || '',
    priority: t.priority || 'Medium',
    status: t.status || 'To do',
    progress: Number(t.progress ?? 0),
    dueDate: t.dueDate || '',
    waitingForManager: Boolean(t.waitingForManager),
    checklist: Array.isArray(t.checklist) ? t.checklist : [],
    comments: Array.isArray(t.comments) ? t.comments : [],
    timeLogs: Array.isArray(t.timeLogs) ? t.timeLogs : []
  };
}

function load() {
  try {
    const raw = localStorage.getItem(STORAGE_TASKS_KEY);
    return raw ? JSON.parse(raw) : INITIAL_TASKS;
  } catch {
    return INITIAL_TASKS;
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
        if (rows.length) {
          const mapped = rows.map(mapServerTaskToUi);
          save(mapped);
          return mapped;
        }
      } catch (err) {
        console.warn('Failed to fetch tasks from backend:', err);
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

