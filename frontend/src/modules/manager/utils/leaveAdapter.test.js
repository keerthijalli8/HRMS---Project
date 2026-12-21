import { describe, expect, it } from 'vitest';
import {
  mapManagerQueueLeave,
  toManagerLeaveBalances,
  toManagerLeaveRequest,
} from './leaveAdapter.js';

describe('toManagerLeaveRequest', () => {
  it('maps backend statuses without inventing approval stages', () => {
    expect(toManagerLeaveRequest({
      id: 'LV-1',
      leaveType: 'Casual Leave',
      fromDate: '2026-12-10',
      toDate: '2026-12-11',
      days: 2,
      status: 'Approved',
      reviewComment: 'Approved',
    })).toMatchObject({
      id: 'LV-1',
      status: 'Approved by Admin',
      duration: '2 days',
      adminNote: 'Approved',
    });

  });

  it('maps backend withdrawal to a withdrawn request', () => {
    expect(toManagerLeaveRequest({
      id: 'LV-2',
      leaveType: 'Sick Leave',
      fromDate: '2026-12-12',
      toDate: '2026-12-12',
      days: 1,
      status: 'Cancelled',
    }).status).toBe('Withdrawn');
  });
});

describe('toManagerLeaveBalances', () => {
  it('maps backend balances to the manager cards', () => {
    expect(toManagerLeaveBalances({
      casual: { available: 10, total: 12, used: 2 },
      sick: { available: 8, total: 10, used: 2 },
      earned: { available: 15, total: 15, used: 0 },
    })).toEqual({
      casual: { remaining: 10, total: 12, used: 2 },
      sick: { remaining: 8, total: 10, used: 2 },
      earned: { remaining: 15, total: 15, used: 0 },
    });
  });
});

describe('mapManagerQueueLeave', () => {
  it('normalizes pending and reviewed manager queue items from backend payloads', () => {
    expect(mapManagerQueueLeave({
      id: 'LV_101',
      employeeId: 'EMP-1',
      employeeName: 'Dev One',
      role: 'Software Engineer',
      department: 'Engineering',
      leaveType: 'Casual Leave',
      startDate: '2026-12-22',
      endDate: '2026-12-23',
      days: 2,
      reason: 'Family function',
      status: 'Pending',
    })).toMatchObject({
      id: 'LV_101',
      employeeId: 'EMP-1',
      name: 'Dev One',
      role: 'Software Engineer',
      department: 'Engineering',
      type: 'Casual Leave',
      dates: '2026-12-22 – 2026-12-23',
      days: '2 days',
      status: 'Pending',
    });
  });
});
