// Employee task operations use the authenticated backend for real accounts.

import { apiClient, hasBackendSession } from '../../../api/index.js';
import { authService } from './authService.js';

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
  const assignedBy = typeof t.assignedBy === 'string' ? t.assignedBy.trim() : '';
  const metaAssignedBy = typeof meta?.assignedBy === 'string' ? meta.assignedBy.trim() : '';
  const name = t.assignedByName || assignedBy || metaAssignedBy || 'Manager';
  const id = t.assignedById || assignedBy || meta?.assignedById;
  return id ? { id, name } : { name };
}

function mapServerTaskToUi(t) {
  if (!t || typeof t !== 'object') {
    throw new Error('The task API returned an invalid task.');
  }
  const meta = t.meta && typeof t.meta === 'object' ? t.meta : {};
  const dueDate = t.dueDate || t.due_date || meta.dueDate || meta.due_date || '';
  const assignedBy = normalizeAssignedBy(t, meta);
  return {
    ...meta,
    id: t.id,
    title: t.title || 'Untitled Task',
    description: t.description || '',
    assignedBy,
    assignedByName: assignedBy.name,
    priority: t.priority || 'Medium',
    status: t.status || 'To do',
    progress: Number.isFinite(Number(t.progress)) ? Number(t.progress) : 0,
    startDate: t.startDate || meta.startDate || '',
    dueDate,
    dueNote: meta.dueNote || computeDueNote(dueDate),
    linkedGoal: t.linkedGoal || meta.linkedGoal || meta.linkedOKR || '',
    waitingForManager: Boolean(t.waitingForManager),
    checklist: Array.isArray(t.checklist) ? t.checklist : [],
    comments: Array.isArray(t.comments) ? t.comments : [],
    timeLogs: Array.isArray(t.timeLogs) ? t.timeLogs : []
  };
}

export const taskService = {
  async getTasks() {
    if (!hasBackendSession()) return [];
    const res = await apiClient.get('/v1/tasks');
    if (!Array.isArray(res?.data)) {
      throw new Error('The task API returned an invalid response.');
    }
    return res.data.map(mapServerTaskToUi);
  },

  async updateTaskStatus(taskId, newStatus) {
    if (hasBackendSession()) {
      const effectiveStatus = newStatus === 'Done' ? 'In review' : newStatus;
      const res = await apiClient.patch(`/v1/tasks/${encodeURIComponent(taskId)}`, {
        status: effectiveStatus,
        progress: newStatus === 'Done' ? 100 : undefined,
        waitingForManager: newStatus === 'Done',
      });
      const updated = mapServerTaskToUi(res?.data);
      return {
        taskId,
        newStatus: updated.status,
        waitingForManager: updated.waitingForManager,
        progress: updated.progress,
      };
    }

    throw new Error('Sign in with an authenticated account to update tasks.');
  },

  async updateProgress(taskId, progress) {
    if (hasBackendSession()) {
      await apiClient.patch(`/v1/tasks/${encodeURIComponent(taskId)}`, { progress: Number(progress) });
      return true;
    }

    throw new Error('Sign in with an authenticated account to update tasks.');
  },

  async toggleChecklistItem(taskId, itemIndex) {
    if (hasBackendSession()) {
      const task = (await this.getTasks()).find((item) => item.id === taskId);
      if (!task) throw new Error('Task not found.');
      const checklist = [...(task.checklist || [])];
      if (!checklist[itemIndex]) throw new Error('Checklist item not found.');
      checklist[itemIndex] = { ...checklist[itemIndex], done: !checklist[itemIndex].done };
      await apiClient.patch(`/v1/tasks/${encodeURIComponent(taskId)}`, { checklist });
      return true;
    }

    throw new Error('Sign in with an authenticated account to update tasks.');
  },

  async logTime(taskId, hours, note) {
    if (hasBackendSession()) {
      const task = (await this.getTasks()).find((item) => item.id === taskId);
      if (!task) throw new Error('Task not found.');
      const newLog = {
        id: 'tl-' + Date.now(),
        hours: Number(hours),
        date: new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }),
        note,
      };
      await apiClient.patch(`/v1/tasks/${encodeURIComponent(taskId)}`, {
        timeLogs: [newLog, ...(task.timeLogs || [])],
      });
      return newLog;
    }

    throw new Error('Sign in with an authenticated account to update tasks.');
  },

  async addComment(taskId, text) {
    if (hasBackendSession()) {
      const task = (await this.getTasks()).find((item) => item.id === taskId);
      if (!task) throw new Error('Task not found.');
      const profile = authService.getStoredProfile();
      const newComment = {
        id: 'c-' + Date.now(),
        user: profile?.name || 'Employee',
        time: 'Just now',
        text,
      };
      await apiClient.patch(`/v1/tasks/${encodeURIComponent(taskId)}`, {
        comments: [...(task.comments || []), newComment],
      });
      return newComment;
    }

    throw new Error('Sign in with an authenticated account to update tasks.');
  },

  async requestExtension(taskId, newDate, reason) {
    if (hasBackendSession()) {
      await apiClient.patch(`/v1/tasks/${encodeURIComponent(taskId)}`, {
        meta: { extensionRequested: { newDate, reason, status: 'Pending manager approval' } },
      });
      return true;
    }

    throw new Error('Sign in with an authenticated account to update tasks.');
  }
};

export default taskService;

