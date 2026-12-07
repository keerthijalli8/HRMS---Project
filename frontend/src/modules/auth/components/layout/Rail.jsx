// src/components/layout/Rail.jsx
// Left rail navigation (sticky 100vh on desktop, horizontal bar on mobile) matching Monsoon Glass HRMS shell.

import React, { useEffect, useRef } from 'react';
import { NavLink } from 'react-router-dom';
import {
  LayoutDashboard,
  UserCheck,
  Sliders,
  X,
} from 'lucide-react';
import { useAuth } from '../../../../auth/AuthContext.jsx';
import { getHomeRouteForRoles } from '../../../../auth/roles.js';
import { DashboardSwitcher } from '../../../../components/DashboardSwitcher.jsx';

export function Rail({ className = '', isOpen = false, onClose }) {
  const { user, isHR } = useAuth();
  const closeBtnRef = useRef(null);

  useEffect(() => {
    if (isOpen) {
      closeBtnRef.current?.focus();
    }
  }, [isOpen]);

  const homeRoute = getHomeRouteForRoles(user?.roles);

  const navGroups = [
    {
      label: 'SECURITY',
      items: [
        { to: homeRoute, label: 'Dashboard', icon: LayoutDashboard },
        {
          to: '/enroll',
          label: 'Enroll Face',
          icon: UserCheck,
          badge: user?.face_enrolled ? null : 'Setup'
        }
      ]
    },
    ...(isHR
      ? [
          {
            label: 'ADMIN & AUDIT',
            items: [
              { to: '/hr/face-audit', label: 'HR Login Audit', icon: Sliders }
            ]
          }
        ]
      : [])
  ];

  const renderNav = (isMobileDrawer = false) => (
    <>
      <div className={`px-3 pb-4 flex items-center ${isMobileDrawer ? 'justify-between border-b border-line/40' : 'justify-center lg:justify-start'}`}>
        <div className={`${isMobileDrawer ? 'flex' : 'hidden lg:flex'} items-center select-none`} aria-label="Technomold IT Solutions Pvt Ltd">
          <img
            src="/technomold-logo-dark.png"
            alt="Technomold IT Solutions Pvt Ltd"
            className={`hidden dark:block ${isMobileDrawer ? 'w-[165px] h-[38px]' : 'w-[var(--brand-logo-w,198px)] h-[var(--brand-logo-h,44px)]'} max-w-full object-contain`}
          />
          <img
            src="/technomold-logo-light.png"
            alt="Technomold IT Solutions Pvt Ltd"
            className={`block dark:hidden ${isMobileDrawer ? 'w-[165px] h-[38px]' : 'w-[var(--brand-logo-w,198px)] h-[var(--brand-logo-h,44px)]'} max-w-full object-contain`}
          />
        </div>

        {!isMobileDrawer && (
          <div
            className="flex lg:hidden w-10 h-10 rounded-xl bg-accent/15 border border-accent/40 items-center justify-center font-display font-bold text-accent text-sm"
            title="Technomold HRMS"
          >
            TM
          </div>
        )}

        {isMobileDrawer && (
          <button
            ref={closeBtnRef}
            type="button"
            onClick={() => onClose?.()}
            aria-label="Close navigation menu"
            className="w-11 h-11 rounded-xl bg-surface2 border border-line flex items-center justify-center text-muted hover:text-ink shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        )}
      </div>

      <nav
        aria-label={isMobileDrawer ? 'Mobile Security Navigation' : 'Main Navigation'}
        className="flex-1 overflow-y-auto overscroll-contain space-y-4 px-2 py-2"
      >
        {navGroups.map((group) => (
          <div key={group.label} className="space-y-1">
            <div className={`px-3 text-[10px] uppercase font-bold tracking-[0.08em] text-muted/70 mb-1 ${!isMobileDrawer ? 'hidden lg:block' : ''}`}>
              {group.label}
            </div>

            <div className="flex flex-col gap-1">
              {group.items.map((item) => {
                const Icon = item.icon;

                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.to === '/'}
                    title={item.label}
                    aria-label={item.label}
                    onClick={() => onClose?.()}
                    className={({ isActive }) =>
                      `flex items-center ${!isMobileDrawer ? 'md:justify-center lg:justify-between md:px-2 lg:px-[14px]' : 'justify-between px-[14px]'} min-h-[44px] lg:min-h-0 py-[11px] rounded-tpl text-[13px] font-medium transition-all duration-150 whitespace-nowrap ${
                        isActive
                          ? 'bg-surface2 text-ink border border-line shadow-sm'
                          : 'text-muted hover:text-ink hover:bg-surface2/60 border border-transparent'
                      }`
                    }
                  >
                    <div className="flex items-center gap-2.5">
                      <Icon className="w-4 h-4 shrink-0" strokeWidth={1.8} />
                      <span className={!isMobileDrawer ? 'md:hidden lg:inline' : ''}>{item.label}</span>
                    </div>

                    {item.badge && (
                      <span className={`ml-2 px-2 py-0.5 rounded-full bg-warn/20 text-warn border border-warn/40 font-bold text-[10px] leading-none shrink-0 ${!isMobileDrawer ? 'md:hidden lg:inline-block' : ''}`}>
                        {item.badge}
                      </span>
                    )}
                  </NavLink>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      {isMobileDrawer && (
        <div className="sm:hidden px-3 pt-3 border-t border-line/40 shrink-0">
          <DashboardSwitcher />
        </div>
      )}
    </>
  );

  return (
    <>
      <aside
        className={`hidden md:flex md:w-[72px] lg:w-[var(--rail,236px)] md:sticky md:top-0 md:h-[100dvh] flex-col justify-between py-4 select-none shrink-0 border-r border-line/30 overflow-y-auto ${className}`}
      >
        {renderNav(false)}
      </aside>

      {isOpen && (
        <div className="fixed inset-0 z-50 md:hidden flex" role="presentation">
          <div
            className="fixed inset-0 bg-black/65 backdrop-blur-sm"
            onClick={() => onClose?.()}
            aria-hidden="true"
          />
          <aside
            id="auth-mobile-nav-drawer"
            role="dialog"
            aria-modal="true"
            aria-label="Mobile Navigation"
            style={{ backgroundColor: 'var(--drawer-bg, var(--card-bg, #071b26))' }}
            className="relative z-10 w-[80%] max-w-[320px] h-[100dvh] flex flex-col justify-between py-4 select-none border-r border-line shadow-2xl overflow-hidden text-ink"
          >
            {renderNav(true)}
          </aside>
        </div>
      )}
    </>
  );
}

export default Rail;
