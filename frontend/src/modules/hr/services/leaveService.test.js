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

import {
  approveLeaveRequest,
  rejectLeaveRequest,
} from './leaveService.js';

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

const backendLeave = (status) => ({
  id: 'LV-1',
  employeeId: 'EMP-A',
  employeeName: 'Employee A',
  department: 'Engineering',
  leaveType: 'Casual Leave',
  startDate: '2026-12-10',
  endDate: '2026-12-11',
  days: 2,
  status,
  reviewComment: status === 'Approved' ? 'Approved by HR' : 'Coverage constraints',
  reviewedBy: 'HR-1',
});

describe('authenticated leave review', () => {
  it('updates approval status only after backend confirmation', async () => {
    apiMocks.patch.mockResolvedValue({
      success: true,
      data: backendLeave('Approved'),
      balances: {
        casual: { total: 12, used: 2, available: 10 },
        sick: { total: 10, used: 0, available: 10 },
        earned: { total: 15, used: 0, available: 15 },
      },
    });

    const result = await approveLeaveRequest(
      'LV-1',
      { employeeId: 'HR-1', name: 'HR User', role: 'HR' },
      { note: 'Approved by HR' }
    );

    expect(result.ok).toBe(true);
    expect(result.request.status).toBe('Approved');
    expect(apiMocks.patch).toHaveBeenCalledWith(
      '/v1/leaves/LV-1/review',
      { status: 'Approved', comment: 'Approved by HR' }
    );
  });

  it('updates rejection status only after backend confirmation', async () => {
    apiMocks.patch.mockResolvedValue({
      success: true,
      data: backendLeave('Rejected'),
      balances: {
        casual: { total: 12, used: 0, available: 12 },
        sick: { total: 10, used: 0, available: 10 },
        earned: { total: 15, used: 0, available: 15 },
      },
    });

    const result = await rejectLeaveRequest(
      'LV-1',
      { employeeId: 'HR-1', name: 'HR User', role: 'HR' },
      {
        rejectionReason: 'Operational constraints',
        reasonDetails: 'Coverage is required during the release.',
      }
    );

    expect(result.ok).toBe(true);
    expect(result.request.status).toBe('Rejected');
  });

  it('returns failure without a false frontend status update', async () => {
    apiMocks.patch.mockRejectedValue(new Error('Backend rejected request'));

    const result = await rejectLeaveRequest(
      'LV-1',
      { employeeId: 'HR-1', name: 'HR User', role: 'HR' },
      {
        rejectionReason: 'Operational constraints',
        reasonDetails: 'Coverage is required during the release.',
      }
    );

    expect(result).toEqual({
      ok: false,
      error: 'Backend rejected request',
    });
    expect(storage.has('hrms_leave_requests_v1')).toBe(false);
  });
});
