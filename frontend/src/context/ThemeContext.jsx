import React, { createContext, useContext, useEffect, useMemo, useState, useCallback } from 'react';

const THEME_STORAGE_KEY = 'hrms_theme';
const THEME_EXPLICIT_KEY = 'hrms_theme_user_selected';
const SUPER_ADMIN_THEME_KEY = 'superAdminTheme';

const ThemeContext = createContext({
  theme: 'light',
  isDark: false,
  isLight: true,
  setTheme: () => {},
  toggleTheme: () => {},
});

function readStoredTheme() {
  try {
    const explicit = localStorage.getItem(THEME_EXPLICIT_KEY);
    if (explicit === '1') {
      const saved = localStorage.getItem(THEME_STORAGE_KEY);
      if (saved === 'light' || saved === 'dark') {
        return saved;
      }
      const saSaved = localStorage.getItem(SUPER_ADMIN_THEME_KEY);
      if (saSaved === 'light' || saSaved === 'dark') {
        return saSaved;
      }
    }
  } catch {
    // Ignore storage read errors
  }
  return 'light';
}

export function applyThemeToDocument(theme) {
  const normalized = theme === 'light' ? 'light' : 'dark';
  if (typeof document === 'undefined') return;

  const root = document.documentElement;
  root.setAttribute('data-theme', normalized);
  if (normalized === 'light') {
    root.classList.remove('dark');
    root.classList.add('light');
  } else {
    root.classList.remove('light');
    root.classList.add('dark');
  }

  const metaColorScheme = document.querySelector('meta[name="color-scheme"]');
  if (metaColorScheme) {
    metaColorScheme.setAttribute('content', normalized);
  }
}

export function ThemeProvider({ children }) {
  const [theme, setThemeState] = useState(readStoredTheme);

  const setTheme = useCallback((nextTheme) => {
    const resolved = typeof nextTheme === 'function' ? nextTheme(readStoredTheme()) : nextTheme;
    const normalized = resolved === 'dark' ? 'dark' : 'light';
    setThemeState(normalized);
    applyThemeToDocument(normalized);
    try {
      localStorage.setItem(THEME_EXPLICIT_KEY, '1');
      localStorage.setItem(THEME_STORAGE_KEY, normalized);
      localStorage.setItem(SUPER_ADMIN_THEME_KEY, normalized);
    } catch {
      // Ignore storage write errors
    }
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }, [setTheme]);

  useEffect(() => {
    applyThemeToDocument(theme);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // Ignore storage write errors
    }
  }, [theme]);

  useEffect(() => {
    const handleStorage = (event) => {
      if (event.key === THEME_STORAGE_KEY && (event.newValue === 'light' || event.newValue === 'dark')) {
        setThemeState(event.newValue);
        applyThemeToDocument(event.newValue);
      } else if (event.key === SUPER_ADMIN_THEME_KEY && event.newValue) {
        const mapped = event.newValue === 'light' ? 'light' : 'dark';
        setThemeState(mapped);
        applyThemeToDocument(mapped);
      }
    };
    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, []);

  const value = useMemo(
    () => ({
      theme,
      isDark: theme === 'dark',
      isLight: theme === 'light',
      setTheme,
      toggleTheme,
    }),
    [theme, setTheme, toggleTheme]
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  return useContext(ThemeContext);
}

export default ThemeContext;
