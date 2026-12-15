import { describe, expect, it } from 'vitest';
import {
  getUserThemeKey,
  getLocalThemeStorageKey,
  getServerThemeStateKey,
  normalizeTheme,
} from './ThemeContext.jsx';

describe('ThemeContext per-user helpers', () => {
  it('normalizes theme values strictly to light or dark with light as default', () => {
    expect(normalizeTheme(undefined)).toBe('light');
    expect(normalizeTheme('')).toBe('light');
    expect(normalizeTheme('classic')).toBe('light');
    expect(normalizeTheme('DARK')).toBe('dark');
    expect(normalizeTheme('dark')).toBe('dark');
  });

  it('derives isolated storage keys per authenticated user', () => {
    const adminKey = getUserThemeKey({ employeeId: 'EMP001', email: 'admin@company.com' });
    const hrKey = getUserThemeKey({ employeeId: 'EMP002', email: 'hr@company.com' });

    expect(adminKey).toBe('emp001');
    expect(hrKey).toBe('emp002');
    expect(getLocalThemeStorageKey(adminKey)).not.toBe(getLocalThemeStorageKey(hrKey));
    expect(getServerThemeStateKey(adminKey)).toBe('hrms_emp_theme_emp001');
    expect(getServerThemeStateKey(hrKey)).toBe('hrms_emp_theme_emp002');
  });
});
