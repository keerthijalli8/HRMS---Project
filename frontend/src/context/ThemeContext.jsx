import React, { createContext, useContext, useEffect, useMemo, useState, useCallback } from 'react';
import { useAuth } from '../auth/AuthContext.jsx';
import { API_BASE, buildHeaders, handleResponse, hasBackendSession } from '../api/client.js';
import { runWithoutStateSync } from '../services/pgStateSync.js';

const USER_THEME_LOCAL_PREFIX = 'hrms_user_theme_';
const USER_THEME_SERVER_PREFIX = 'hrms_emp_theme_';

const ThemeContext = createContext({
  theme: 'light',
  isDark: false,
  isLight: true,
  isSaving: false,
  userKey: null,
  setTheme: () => {},
  toggleTheme: () => {},
  saveThemePreference: async () => 'light',
});

export function normalizeTheme(value) {
  return String(value || '').trim().toLowerCase() === 'dark' ? 'dark' : 'light';
}

export function getUserThemeKey(user) {
  if (!user || typeof user !== 'object') return null;
  const raw =
    user.employeeId ||
    user.employee_id ||
    user.id ||
    user.email ||
    user.username;
  if (!raw) return null;
  return String(raw).trim().toLowerCase().replace(/[^a-z0-9._-]/g, '_');
}

export function getLocalThemeStorageKey(userKey) {
  return userKey ? `${USER_THEME_LOCAL_PREFIX}${userKey}` : null;
}

export function getServerThemeStateKey(userKey) {
  return userKey ? `${USER_THEME_SERVER_PREFIX}${userKey}` : null;
}

function readStoredUserTheme(userKey) {
  if (!userKey || typeof window === 'undefined') return 'light';
  const localKey = getLocalThemeStorageKey(userKey);
  const serverKey = getServerThemeStateKey(userKey);
  try {
    const localVal = localKey ? window.localStorage.getItem(localKey) : null;
    if (localVal) return normalizeTheme(localVal);
    const serverCached = serverKey ? window.localStorage.getItem(serverKey) : null;
    if (serverCached) return normalizeTheme(serverCached);
  } catch {
    // Ignore storage read errors
  }
  return 'light';
}

export function applyThemeToDocument(nextTheme = 'light') {
  const normalized = normalizeTheme(nextTheme);
  if (typeof document === 'undefined') return;

  const root = document.documentElement;
  root.setAttribute('data-theme', normalized);
  root.classList.toggle('dark', normalized === 'dark');
  root.classList.toggle('light', normalized === 'light');

  const metaColorScheme = document.querySelector('meta[name="color-scheme"]');
  if (metaColorScheme) {
    metaColorScheme.setAttribute('content', normalized);
  }
}

export function ThemeProvider({ children }) {
  const auth = useAuth();
  const user = auth?.user || null;
  const isAuthenticated = Boolean(auth?.isAuthenticated && user);
  const userKey = useMemo(() => (isAuthenticated ? getUserThemeKey(user) : null), [isAuthenticated, user]);

  const [theme, setThemeState] = useState(() => readStoredUserTheme(userKey));
  const [isSaving, setIsSaving] = useState(false);

  // Sync theme whenever the authenticated user changes (login / logout / user switch)
  useEffect(() => {
    const nextTheme = userKey ? readStoredUserTheme(userKey) : 'light';
    setThemeState(nextTheme);
    applyThemeToDocument(nextTheme);

    if (!userKey || !hasBackendSession()) return undefined;

    let active = true;
    const serverKey = getServerThemeStateKey(userKey);
    const localKey = getLocalThemeStorageKey(userKey);

    (async () => {
      try {
        const headers = await buildHeaders({}, true);
        const res = await fetch(`${API_BASE}/state`, { method: 'GET', headers });
        const payload = await handleResponse(res);
        const serverVal = payload?.data?.[serverKey];
        if (!active || !serverVal) return;
        const normalized = normalizeTheme(serverVal);
        runWithoutStateSync(() => {
          try {
            if (localKey) window.localStorage.setItem(localKey, normalized);
            if (serverKey) window.localStorage.setItem(serverKey, normalized);
          } catch {
            // Ignore storage write errors
          }
        });
        setThemeState(normalized);
        applyThemeToDocument(normalized);
      } catch {
        // Fallback to locally cached per-user preference if state endpoint is unavailable
      }
    })();

    return () => {
      active = false;
    };
  }, [userKey]);

  // Listen for cross-tab or pgStateSync hydration updates for THIS user only
  useEffect(() => {
    if (!userKey || typeof window === 'undefined') return undefined;
    const localKey = getLocalThemeStorageKey(userKey);
    const serverKey = getServerThemeStateKey(userKey);

    const syncFromStorage = () => {
      const next = readStoredUserTheme(userKey);
      setThemeState(next);
      applyThemeToDocument(next);
    };

    const handleStorage = (event) => {
      if (!event?.key || event.key === localKey || event.key === serverKey) {
        syncFromStorage();
      }
    };

    const handleHydrated = (event) => {
      const changed = event?.detail?.changedKeys;
      if (!Array.isArray(changed) || changed.length === 0 || changed.includes(serverKey) || changed.includes(localKey)) {
        syncFromStorage();
      }
    };

    window.addEventListener('storage', handleStorage);
    window.addEventListener('hrms:state-hydrated', handleHydrated);
    return () => {
      window.removeEventListener('storage', handleStorage);
      window.removeEventListener('hrms:state-hydrated', handleHydrated);
    };
  }, [userKey]);

  const saveThemePreference = useCallback(async (nextTheme) => {
    const normalized = normalizeTheme(nextTheme);
    setIsSaving(true);
    try {
      const activeKey = userKey || 'guest';
      const localKey = getLocalThemeStorageKey(activeKey);
      const serverKey = getServerThemeStateKey(activeKey);

      if (userKey && hasBackendSession()) {
        const headers = await buildHeaders({ 'Content-Type': 'application/json' }, true);
        const res = await fetch(`${API_BASE}/state/${encodeURIComponent(serverKey)}`, {
          method: 'PUT',
          headers,
          body: JSON.stringify({ value: normalized }),
        });
        await handleResponse(res);
      }

      runWithoutStateSync(() => {
        try {
          if (localKey) window.localStorage.setItem(localKey, normalized);
          if (serverKey) window.localStorage.setItem(serverKey, normalized);
        } catch {
          // Ignore storage write errors
        }
      });

      setThemeState(normalized);
      applyThemeToDocument(normalized);
      return normalized;
    } finally {
      setIsSaving(false);
    }
  }, [userKey]);

  const setTheme = useCallback((nextTheme) => {
    const normalized = normalizeTheme(nextTheme);
    saveThemePreference(normalized).catch(() => {
      // Keep UI responsive even if background sync fails during quick toggle
    });
  }, [saveThemePreference]);

  const toggleTheme = useCallback(() => {
    setTheme(theme === 'light' ? 'dark' : 'light');
  }, [setTheme, theme]);

  const value = useMemo(
    () => ({
      theme,
      isDark: theme === 'dark',
      isLight: theme === 'light',
      isSaving,
      userKey,
      setTheme,
      toggleTheme,
      saveThemePreference,
    }),
    [theme, isSaving, userKey, setTheme, toggleTheme, saveThemePreference]
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  return useContext(ThemeContext);
}

export default ThemeContext;
