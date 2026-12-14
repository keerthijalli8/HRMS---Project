import { beforeEach, describe, expect, it, vi } from 'vitest';

const apiMocks = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
}));

vi.mock('../../../api/index.js', () => ({
  apiClient: apiMocks,
  getStoredToken: () => 'authenticated-jwt',
  hasBackendSession: () => true,
}));

vi.mock('../utils/geo.js', () => ({
  getDeviceGPSLocation: vi.fn().mockResolvedValue({
    latitude: 17.4,
    longitude: 78.4,
  }),
  normalizeGpsLocation: vi.fn((location) => location || null),
}));

import { attendanceService } from './attendanceService.js';

const storage = new Map();

beforeEach(() => {
  storage.clear();
  vi.clearAllMocks();
  vi.stubGlobal('localStorage', {
    getItem: vi.fn((key) => storage.get(key) ?? null),
    setItem: vi.fn((key, value) => storage.set(key, String(value))),
    removeItem: vi.fn((key) => storage.delete(key)),
  });
});

describe('authenticated attendance service', () => {
  it('does not check in when the backend attendance read fails', async () => {
    const readError = new Error('Backend API returned an internal server error (HTTP 500).');
    apiMocks.get.mockRejectedValue(readError);
    apiMocks.post.mockResolvedValue({ success: true });

    await expect(attendanceService.punchIn()).rejects.toBe(readError);

    expect(apiMocks.get).toHaveBeenCalledWith(expect.stringMatching(/^\/hrms\/attendance\?workDate=/));
    expect(apiMocks.post).not.toHaveBeenCalled();
  });
});
