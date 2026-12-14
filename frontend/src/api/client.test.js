import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { handleResponse, hasBackendSession, TOKEN_STORAGE_KEY } from './client.js';

const storage = new Map();

beforeEach(() => {
  storage.clear();
  vi.stubGlobal('localStorage', {
    getItem: vi.fn((key) => storage.get(key) ?? null),
    setItem: vi.fn((key, value) => storage.set(key, String(value))),
    removeItem: vi.fn((key) => storage.delete(key)),
  });
  vi.stubGlobal('window', {
    sessionStorage: {
      getItem: vi.fn((key) => storage.get(`session:${key}`) ?? null),
      setItem: vi.fn((key, value) => storage.set(`session:${key}`, String(value))),
      removeItem: vi.fn((key) => storage.delete(`session:${key}`)),
    },
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('API response errors', () => {
  it('does not classify an HTTP 500 as an unreachable backend', async () => {
    const response = {
      ok: false,
      status: 500,
      json: async () => ({}),
    };

    await expect(handleResponse(response)).rejects.toMatchObject({
      message: 'Backend API returned an internal server error (HTTP 500).',
      status: 500,
    });

    it('does not treat a local demo login as a backend-authenticated session', () => {
      localStorage.setItem(TOKEN_STORAGE_KEY, 'hrms-test-only:manager@company.in');

      expect(hasBackendSession()).toBe(false);
    });
  });
});
