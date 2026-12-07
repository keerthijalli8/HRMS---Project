import React, { useEffect, useRef, useState } from 'react';
import { Routes, Route, Navigate, useLocation } from 'react-router-dom';
import './index.css';

import { StoreProvider } from './context/StoreContext';
import { LeftRail } from './components/shell/LeftRail';
import { Header } from './components/shell/Header';
import { DrawersManager } from './components/shell/DrawersManager';
import { Toast } from './components/shared/Toast';
import { useUniversalScrollLock } from './utils/scrollLock';

import { DashboardPage } from './components/pages/DashboardPage';
import { UserAccountsPage } from './components/pages/UserAccountsPage';
import { AccessManagementPage } from './components/pages/AccessManagementPage';
import { AssetManagementPage } from './components/pages/AssetManagementPage';
import { AssetAllocationPage } from './components/pages/AssetAllocationPage';
import { HelpdeskPage } from './components/pages/HelpdeskPage';
import { SoftwareManagementPage } from './components/pages/SoftwareManagementPage';
import { SecurityActivityPage } from './components/pages/SecurityActivityPage';
import { ITReportsPage } from './components/pages/ITReportsPage';
import { HelpSupportPage } from './components/pages/HelpSupportPage';
import { SystemSettingsPage } from './components/pages/SystemSettingsPage';

function ItAdminShell() {
  useUniversalScrollLock();

  const location = useLocation();
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const hamburgerRef = useRef(null);
  const wasMobileNavOpenRef = useRef(false);

  useEffect(() => {
    setMobileNavOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (mobileNavOpen) {
      wasMobileNavOpenRef.current = true;
      document.body.style.overflow = 'hidden';
      const handleKeyDown = (e) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          setMobileNavOpen(false);
        }
      };
      window.addEventListener('keydown', handleKeyDown);
      return () => {
        window.removeEventListener('keydown', handleKeyDown);
        document.body.style.overflow = '';
      };
    }
    if (wasMobileNavOpenRef.current) {
      wasMobileNavOpenRef.current = false;
      hamburgerRef.current?.focus();
    }
    return undefined;
  }, [mobileNavOpen]);

  return (
    <div
      style={{
        maxWidth: '1760px',
        '--rail': '236px',
      }}
      className="mod-it ml-0 mr-auto px-3 sm:px-4 md:px-6 min-h-[100dvh] grid grid-cols-1 md:grid-cols-[72px_minmax(0,1fr)] lg:grid-cols-[var(--rail,236px)_minmax(0,1fr)] md:gap-5 lg:gap-8 w-full max-w-full items-start"
    >
      <LeftRail
        mobileOpen={mobileNavOpen}
        onClose={() => setMobileNavOpen(false)}
      />

      <main
        id="main-content"
        className="flex flex-col gap-3 min-w-0 w-full pb-12 pt-1.5"
        tabIndex={-1}
      >
        <Header
          navOpen={mobileNavOpen}
          onOpenNav={() => setMobileNavOpen(true)}
          hamburgerRef={hamburgerRef}
        />

        <div className="flex-1 min-w-0">
          <Routes>
            <Route index element={<Navigate to="/it-admin/dashboard" replace />} />
            <Route path="dashboard" element={<DashboardPage />} />
            <Route path="accounts" element={<UserAccountsPage />} />
            <Route path="access" element={<AccessManagementPage />} />
            <Route path="permissions" element={<Navigate to="/it-admin/access" replace />} />
            <Route path="inventory" element={<AssetManagementPage />} />
            <Route path="hardwareSoftware" element={<Navigate to="/it-admin/inventory" replace />} />
            <Route path="hardware-software" element={<Navigate to="/it-admin/inventory" replace />} />
            <Route path="allocate" element={<AssetAllocationPage />} />
            <Route path="desk" element={<HelpdeskPage />} />
            <Route path="licences" element={<SoftwareManagementPage />} />
            <Route path="licenses" element={<Navigate to="/it-admin/licences" replace />} />
            <Route path="events" element={<SecurityActivityPage />} />
            <Route path="reports" element={<ITReportsPage />} />
            <Route path="help" element={<HelpSupportPage />} />
            <Route path="settings" element={<SystemSettingsPage />} />
            <Route path="*" element={<Navigate to="/it-admin/dashboard" replace />} />
          </Routes>
        </div>
      </main>

      <DrawersManager />

      <Toast />
    </div>
  );
}

export function ItAdminModuleRoutes() {
  return (
    <StoreProvider>
      <ItAdminShell />
    </StoreProvider>
  );
}

export default ItAdminModuleRoutes;
