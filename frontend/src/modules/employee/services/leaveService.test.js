import { beforeEach, describe, expect, it, vi } from 'vitest';

const apiMocks = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  patch: vi.fn(),
}));

vi.mock('../../../api/index.js', () => ({
  apiClient: apiMocks,
  getStoredToken: () => 'authenticated-jwt',
  hasBackendSession: () => true,
}));

import { leaveService } from './leaveService.js';

const storage = new Map();

beforeEach(() => {
  storage.clear();
  vi.clearAllMocks();
  vi.stubGlobal('localStorage', {
    getItem: vi.fn((key) => storage.get(key) ?? null),
    setItem: vi.fn((key, value) => storage.set(key, String(value))),
  });
  vi.stubGlobal('window', {
    dispatchEvent: vi.fn(),
  });
});

describe('authenticated leave service', () => {
  it('uses backend identity and reconciles application records', async () => {
    apiMocks.post.mockResolvedValue({
      success: true,
      data: {
        id: 'LV-1',
        employeeId: 'EMP-A',
        employeeName: 'Employee A',
        leaveType: 'Casual Leave',
        startDate: '2026-12-10',
        endDate: '2026-12-11',
        days: 2,
        status: 'Pending',
      },
      balances: {
        casual: { total: 12, used: 2, available: 10 },
        sick: { total: 10, used: 0, available: 10 },
        earned: { total: 15, used: 0, available: 15 },
      },
    });

    const result = await leaveService.applyLeave({
      leaveType: 'Casual Leave',
      fromDate: '2026-12-10',
      toDate: '2026-12-11',
      days: 2,
      reason: 'Family work',
    });

    expect(apiMocks.post).toHaveBeenCalledWith('/v1/leaves', {
      leaveType: 'Casual Leave',
      startDate: '2026-12-10',
      endDate: '2026-12-11',
      days: 2,
      reason: 'Family work',
    });
    expect(result.newRequest.id).toBe('LV-1');
    expect(result.newRequest.status).toBe('Pending');
    expect(result.balances.casual.available).toBe(10);
  });

  it('does not report success when the backend rejects an application', async () => {
    apiMocks.post.mockRejectedValue(new Error('Backend unavailable'));

    await expect(leaveService.applyLeave({
      leaveType: 'Casual Leave',
      fromDate: '2026-12-10',
      toDate: '2026-12-11',
      days: 2,
      reason: 'Family work',
    })).rejects.toThrow('Backend unavailable');

    expect(storage.has('hrms_emp_leave_requests_v2')).toBe(false);
  });

  it('reconciles withdrawal only after backend confirmation', async () => {
    storage.set('hrms_emp_leave_requests_v2', JSON.stringify([
      { id: 'LV-1', status: 'Pending', leaveType: 'Casual Leave' },
    ]));
    apiMocks.post.mockResolvedValue({
      success: true,
      status: 'Withdrawn',
      balances: {
        casual: { total: 12, used: 0, available: 12 },
        sick: { total: 10, used: 0, available: 10 },
        earned: { total: 15, used: 0, available: 15 },
      },
    });

    const result = await leaveService.cancelLeave('LV-1');

    expect(result.requests[0].status).toBe('Cancelled');
    expect(result.balances.casual.available).toBe(12);
  });
});
