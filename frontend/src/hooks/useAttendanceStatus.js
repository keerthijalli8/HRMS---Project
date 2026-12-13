import { useState, useEffect, useCallback } from 'react';
import { restrictionsApi } from '../services/restrictionsApi.js';
import { subscribeLiveSync } from '../services/liveSync.js';
import { getStoredToken, hasBackendSession } from '../api/client.js';

const DEFAULT_ALLOWED = {
  allowed: true,
  code: 'ALLOWED',
  message: 'Eligible for attendance check-in.',
  until: null,
};

let statusCache = {
  token: null,
  data: null,
  isLoading: false,
  error: null,
};
let activeRequest = null;
const subscribers = new Set();

function notifySubscribers() {
  const snapshot = {
    data: statusCache.data,
    isLoading: statusCache.isLoading,
    error: statusCache.error,
  };
  subscribers.forEach((fn) => fn(snapshot));
}

async function loadAttendanceStatus({ force = false } = {}) {
  if (!hasBackendSession()) {
    const token = getStoredToken();
    const changed =
      statusCache.token !== token ||
      statusCache.data?.code !== DEFAULT_ALLOWED.code ||
      statusCache.isLoading !== false;
    statusCache = {
      token,
      data: DEFAULT_ALLOWED,
      isLoading: false,
      error: null,
    };
    if (changed) notifySubscribers();
    return DEFAULT_ALLOWED;
  }

  const token = getStoredToken();
  if (statusCache.token !== token) {
    statusCache = {
      token,
      data: null,
      isLoading: true,
      error: null,
    };
    notifySubscribers();
  }

  if (activeRequest && !force) {
    return activeRequest;
  }

  // Only show loading on the very first fetch when no eligibility data exists yet.
  // Never flip isLoading back to true during background polling or live-sync refreshes,
  // so Check-In buttons never flicker between enabled and disabled states.
  if (statusCache.data === null && !statusCache.isLoading) {
    statusCache = { ...statusCache, isLoading: true, error: null };
    notifySubscribers();
  }

  activeRequest = restrictionsApi
    .getMyAttendanceStatus()
    .then((res) => {
      const nextSerialized = JSON.stringify(res || null);
      const prevSerialized = JSON.stringify(statusCache.data || null);
      const changed =
        nextSerialized !== prevSerialized ||
        statusCache.isLoading !== false ||
        statusCache.error !== null;
      statusCache = {
        token,
        data: res,
        isLoading: false,
        error: null,
      };
      if (changed) notifySubscribers();
      return res;
    })
    .catch((err) => {
      const changed = statusCache.isLoading !== false || statusCache.error !== err;
      statusCache = {
        ...statusCache,
        isLoading: false,
        error: err,
      };
      if (changed) notifySubscribers();
      return null;
    })
    .finally(() => {
      activeRequest = null;
    });

  return activeRequest;
}

/**
 * React hook querying GET /api/me/attendance-status with shared deduplication,
 * background-safe live-sync invalidation, and manual refetch.
 */
export function useAttendanceStatus({ enabled = true } = {}) {
  const [state, setState] = useState(() => ({
    data: enabled ? statusCache.data : null,
    isLoading: Boolean(enabled && hasBackendSession() && statusCache.data === null),
    error: enabled ? statusCache.error : null,
  }));

  const refetch = useCallback(async () => {
    if (!enabled) return null;
    return loadAttendanceStatus({ force: true });
  }, [enabled]);

  useEffect(() => {
    if (!enabled) return undefined;

    const handleSnapshot = (snapshot) => setState(snapshot);
    subscribers.add(handleSnapshot);

    if (statusCache.data === null || statusCache.token !== getStoredToken()) {
      loadAttendanceStatus();
    } else {
      setState({
        data: statusCache.data,
        isLoading: statusCache.isLoading,
        error: statusCache.error,
      });
    }

    const unsub = subscribeLiveSync(
      ['employees', 'attendance', 'audit'],
      () => {
        loadAttendanceStatus({ force: true });
      },
      { pollIntervalMs: 30000 }
    );

    const handleAuthChanged = () => {
      statusCache = {
        token: getStoredToken(),
        data: null,
        isLoading: false,
        error: null,
      };
      loadAttendanceStatus({ force: true });
    };

    window.addEventListener('hrms:auth-changed', handleAuthChanged);
    return () => {
      subscribers.delete(handleSnapshot);
      unsub();
      window.removeEventListener('hrms:auth-changed', handleAuthChanged);
    };
  }, [enabled]);

  return {
    data: state.data,
    eligibility: state.data,
    isLoading: state.isLoading,
    error: state.error,
    refetch,
  };
}

export default useAttendanceStatus;
