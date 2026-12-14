import { beforeEach, describe, expect, it, vi } from 'vitest';

const apiMocks = vi.hoisted(() => ({
  get: vi.fn(),
  patch: vi.fn(),
}));

vi.mock('../../../api/index.js', () => ({
  apiClient: apiMocks,
  hasBackendSession: () => true,
}));

import { taskService } from './taskService.js';

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal('localStorage', {
    getItem: vi.fn(() => null),
    setItem: vi.fn(),
  });
});

describe('authenticated task service', () => {
  it('maps assigned-by and assignment metadata from the backend response', async () => {
    apiMocks.get.mockResolvedValue({
      count: 1,
      data: [{
        id: 'TSK-1',
        title: 'Ship the employee task view',
        description: 'Render assigned task details.',
        assigneeId: 'EMP-1',
        assignedByName: 'Morgan Manager',
        priority: 'High',
        status: 'In progress',
        progress: 45,
        dueDate: '2026-12-20',
        meta: {
          startDate: '2026-12-14',
          linkedGoal: 'Improve dashboard delivery',
        },
      }],
    });

    await expect(taskService.getTasks()).resolves.toEqual([expect.objectContaining({
      id: 'TSK-1',
      assignedBy: { name: 'Morgan Manager' },
      startDate: '2026-12-14',
      dueDate: '2026-12-20',
      linkedGoal: 'Improve dashboard delivery',
      progress: 45,
    })]);
  });

  it('rejects malformed task API response shapes', async () => {
    apiMocks.get.mockResolvedValue({ count: 0, data: null });

    await expect(taskService.getTasks()).rejects.toThrow('The task API returned an invalid response.');
  });

  it('surfaces task-load failures instead of falling back to local tasks', async () => {
    apiMocks.get.mockRejectedValue(new Error('Task API unavailable'));

    await expect(taskService.getTasks()).rejects.toThrow('Task API unavailable');
    expect(localStorage.setItem).not.toHaveBeenCalled();
  });

  it('waits for the backend before confirming task status changes', async () => {
    apiMocks.patch.mockResolvedValue({
      success: true,
      data: {
        id: 'TSK-1',
        status: 'In review',
        progress: 100,
        waitingForManager: true,
      },
    });

    await expect(taskService.updateTaskStatus('TSK-1', 'Done')).resolves.toEqual({
      taskId: 'TSK-1',
      newStatus: 'In review',
      waitingForManager: true,
      progress: 100,
    });
    expect(apiMocks.patch).toHaveBeenCalledWith('/v1/tasks/TSK-1', {
      status: 'In review',
      progress: 100,
      waitingForManager: true,
    });
  });
});
