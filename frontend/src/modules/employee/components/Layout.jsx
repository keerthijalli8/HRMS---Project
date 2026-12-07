// src/modules/employee/components/Layout.jsx
import React, { useState, useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import { Rail } from './Rail.jsx';
import { Header } from './Header.jsx';
import { settingsService } from '../services/settingsService.js';
import '../styles/employee.css';

export function Layout({ children, title }) {
  const { pathname } = useLocation();
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const hamburgerRef = useRef(null);
  const wasMobileNavOpenRef = useRef(false);

  useEffect(() => {
    window.scrollTo(0, 0);
    setMobileNavOpen(false);
  }, [pathname]);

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

  useEffect(() => {
    try {
      const initialSettings = settingsService.getSettings();
      if (initialSettings?.density) {
        settingsService.applyDensity(initialSettings.density);
      }
    } catch (e) {
      console.warn('Failed to initialize employee density settings', e);
    }
  }, []);

  return (
    <div className="mod-employee min-h-[100dvh] max-w-[1640px] ml-0 mr-auto px-3 sm:px-4 md:pl-0 md:pr-6">
      <div className="flex flex-col md:grid md:grid-cols-[var(--rail)_minmax(0,1fr)] md:gap-4 lg:gap-6">
        <Rail
          isOpen={mobileNavOpen}
          onClose={() => setMobileNavOpen(false)}
        />

        <main className="flex-1 min-w-0 py-1.5 pb-10">
          <Header
            title={title}
            navOpen={mobileNavOpen}
            onOpenNav={() => setMobileNavOpen(true)}
            hamburgerRef={hamburgerRef}
          />
          <div className="mt-1">{children}</div>
        </main>
      </div>
    </div>
  );
}

export default Layout;
