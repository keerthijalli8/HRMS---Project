import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { DEFAULT_BRANDING, applyCompanyBranding, getTenantId, loadCompanyBranding } from "../services/companyBranding";
import {
  ADMIN_THEME_EVENT,
  getAdminThemeStorageKey,
  normalizeAdminTheme,
  readAdminThemePreference,
  saveAdminThemePreference,
} from "../services/adminTheme";
import { useAuth } from "../../../auth/AuthContext.jsx";
import { useTheme } from "../../../context/ThemeContext.jsx";

const CompanyThemeContext = createContext(null);

export function CompanyThemeProvider({ children }) {
  const { isAuthenticated, user } = useAuth();
  const { theme } = useTheme();
  const [branding, setBranding] = useState(DEFAULT_BRANDING);
  const [tenantId, setTenantId] = useState(() => getTenantId(user));
  const [adminTheme, setAdminThemeState] = useState(() => readAdminThemePreference(user));

  useEffect(() => {
    setAdminThemeState(readAdminThemePreference(user));
  }, [user]);

  useEffect(() => {
    const expectedKey = getAdminThemeStorageKey(user);
    const syncPreference = () => {
      setAdminThemeState(readAdminThemePreference(user));
    };
    const handleStorage = (event) => {
      if (!event?.key || event.key === expectedKey) {
        syncPreference();
      }
    };
    const handleHydrated = (event) => {
      const changed = event?.detail?.changedKeys;
      if (!Array.isArray(changed) || changed.length === 0 || changed.includes(expectedKey)) {
        syncPreference();
      }
    };
    window.addEventListener("storage", handleStorage);
    window.addEventListener("hrms:state-hydrated", handleHydrated);
    window.addEventListener(ADMIN_THEME_EVENT, syncPreference);
    return () => {
      window.removeEventListener("storage", handleStorage);
      window.removeEventListener("hrms:state-hydrated", handleHydrated);
      window.removeEventListener(ADMIN_THEME_EVENT, syncPreference);
    };
  }, [user]);

  const setAdminTheme = useCallback(
    (nextTheme) => {
      const resolved = saveAdminThemePreference(normalizeAdminTheme(nextTheme), user);
      setAdminThemeState(resolved);
      return resolved;
    },
    [user]
  );

  useEffect(() => {
    if (!isAuthenticated) return undefined;
    let active = true;
    const tenant = getTenantId(user);
    setTenantId(tenant);
    loadCompanyBranding(tenant).then((next) => {
      if (active) {
        setBranding(next);
        applyCompanyBranding(next, theme, adminTheme);
      }
    });
    return () => {
      active = false;
    };
  }, [isAuthenticated, user, theme, adminTheme]);

  useEffect(() => {
    applyCompanyBranding(branding, theme, adminTheme);
  }, [branding, theme, adminTheme]);

  const value = useMemo(
    () => ({ branding, tenantId, setBranding, adminTheme, setAdminTheme }),
    [branding, tenantId, adminTheme, setAdminTheme]
  );

  return <CompanyThemeContext.Provider value={value}>{children}</CompanyThemeContext.Provider>;
}

export function useCompanyTheme() {
  return useContext(CompanyThemeContext);
}
