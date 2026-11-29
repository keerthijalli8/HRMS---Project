// src/components/layout/Rail.jsx
// Left rail navigation (sticky 100vh on desktop, horizontal bar on mobile) matching Monsoon Glass HRMS shell.

import React from 'react';
import { NavLink } from 'react-router-dom';
import {
  LayoutDashboard,
  UserCheck,
  Sliders,
} from 'lucide-react';
import { useAuth } from '../../../../auth/AuthContext.jsx';
import { getHomeRouteForRoles } from '../../../../auth/roles.js';

export function Rail({ className = '' }) {
  const { user, isHR } = useAuth();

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

  return (
    <aside
      className={`w-full md:w-[var(--rail)] md:sticky md:top-0 md:h-screen flex flex-col justify-between py-4 select-none shrink-0 border-b md:border-b-0 md:border-r border-line/30 overflow-y-auto ${className}`}
    >
      {/* Top Brand Section */}
      <div className="px-3 pb-4 flex items-center justify-between md:block">
        <div className="flex items-center select-none" aria-label="Technomold IT Solutions Pvt Ltd">
          <img
            src="/technomold-logo-dark.png"
            alt="Technomold IT Solutions Pvt Ltd"
            className="hidden dark:block w-[var(--brand-logo-w,198px)] h-[var(--brand-logo-h,44px)] max-w-full object-contain"
          />
          <img
            src="/technomold-logo-light.png"
            alt="Technomold IT Solutions Pvt Ltd"
            className="block dark:hidden w-[var(--brand-logo-w,198px)] h-[var(--brand-logo-h,44px)] max-w-full object-contain"
          />
        </div>
      </div>

      {/* Nav List Grouped */}
      <nav
        aria-label="Main Navigation"
        className="flex-1 overflow-x-auto md:overflow-x-visible md:overflow-y-auto space-y-0 md:space-y-4 px-2 py-1 flex md:block gap-2 scrollbar-none"
      >
        {navGroups.map((group) => (
          <div key={group.label} className="space-y-1 shrink-0">
            <div className="px-3 text-[10px] uppercase font-bold tracking-[0.08em] text-muted/70 mb-1 hidden md:block">
              {group.label}
            </div>

            <div className="flex md:flex-col gap-1">
              {group.items.map((item) => {
                const Icon = item.icon;

                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.to === '/'}
                    className={({ isActive }) =>
                      `flex items-center justify-between px-[14px] py-[11px] rounded-tpl text-[13px] font-medium transition-all duration-150 whitespace-nowrap ${
                        isActive
                          ? 'bg-surface2 text-ink border border-line shadow-sm'
                          : 'text-muted hover:text-ink hover:bg-surface2/60 border border-transparent'
                      }`
                    }
                  >
                    <div className="flex items-center gap-2.5">
                      <Icon className="w-4 h-4 shrink-0" strokeWidth={1.8} />
                      <span>{item.label}</span>
                    </div>

                    {item.badge && (
                      <span className="ml-2 px-2 py-0.5 rounded-full bg-warn/20 text-warn border border-warn/40 font-bold text-[10px] leading-none shrink-0">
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
    </aside>
  );
}

export default Rail;
