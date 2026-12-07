// src/components/layout/Layout.jsx
// Desktop >=768px/900px grid [236px | minmax(0,1fr)], max-width 1640px, centered.
// Below breakpoint rail becomes horizontal scrollable bar.

import React, { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Rail } from './Rail.jsx';
import { Header } from './Header.jsx';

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

  return (
    <div className="min-h-[100dvh] max-w-[1640px] ml-0 mr-auto px-3 sm:px-4 md:pl-0 md:pr-6">
      <div className="flex flex-col md:grid md:grid-cols-[72px_minmax(0,1fr)] lg:grid-cols-[var(--rail,236px)_minmax(0,1fr)] md:gap-4 lg:gap-6">
        <Rail
          isOpen={mobileNavOpen}
          onClose={() => setMobileNavOpen(false)}
        />

        <main className="flex-1 min-w-0 py-2 pb-12 flex flex-col justify-between">
          <div>
            <Header
              title={title}
              navOpen={mobileNavOpen}
              onOpenNav={() => setMobileNavOpen(true)}
              hamburgerRef={hamburgerRef}
            />
            <div className="mt-2">{children}</div>
          </div>

          <footer className="mt-12 pt-6 border-t border-line/30 flex items-center justify-between text-[12px] text-muted flex-wrap gap-2">
            <span>
              Technomold IT Solutions Pvt Ltd · HRMS Portal
            </span>
            <span className="font-mono text-[11px] text-muted/70">
              Secure Session Active
            </span>
          </footer>
        </main>
      </div>
    </div>
  );
}

export default Layout;

