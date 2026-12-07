import React, { useState, useEffect } from 'react';
import { Icon } from '../components/Icon.jsx';
import { LopOverview } from '../components/lop/LopOverview.jsx';
import { MarkLopForm } from '../components/lop/MarkLopForm.jsx';
import { LopRecordsTable } from '../components/lop/LopRecordsTable.jsx';
import { PendingApprovalsList } from '../components/lop/PendingApprovalsList.jsx';
import { LopHistoryTable } from '../components/lop/LopHistoryTable.jsx';
import { LopReports } from '../components/lop/LopReports.jsx';
import { getPendingLopCount, subscribeLop, syncLopFromApi } from '../services/lopService.js';

export const LopView = ({ currentUser, onTriggerToast, setCurrentRoute }) => {
  // Read initial tab from URL query params or default to 'overview'
  const [activeTab, setActiveTab] = useState(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const tab = params.get("tab");
      if (["overview", "mark", "records", "pending", "history", "reports"].includes(tab)) {
        return tab;
      }
    } catch (e) {}
    return "overview";
  });

  const [selectedMonth, setSelectedMonth] = useState("November 2026");
  const [pendingCount, setPendingCount] = useState(() => getPendingLopCount());

  // Listen to LOP updates in real time and hydrate from PostgreSQL
  useEffect(() => {
    const unsub = subscribeLop(() => {
      setPendingCount(getPendingLopCount());
    });
    syncLopFromApi().catch(() => {});
    return () => unsub();
  }, []);

  // Sync tab with URL
  const handleTabChange = (tab) => {
    setActiveTab(tab);
    try {
      const url = new URL(window.location.href);
      url.searchParams.set("tab", tab);
      window.history.pushState({}, "", url.toString());
    } catch (e) {}
  };

  const tabs = [
    { id: "overview", label: "LOP Overview", icon: "layout-dashboard" },
    { id: "mark", label: "Mark LOP", icon: "user-plus" },
    { id: "records", label: "LOP Records", icon: "file-text" },
    { id: "pending", label: "Pending Approvals", icon: "clock", badge: pendingCount > 0 ? pendingCount : null },
    { id: "history", label: "LOP History", icon: "clock" },
    { id: "reports", label: "LOP Reports", icon: "bar-chart-2" }
  ];

  return (
    <div className="hr-lop-v3">
      <style>{`
        .hr-lop-v3 {
          --lop-surface: #ffffff;
          --lop-surface-alt: #f8fafc;
          --lop-input: #ffffff;
          --lop-border: #e2e8f0;
          --lop-text: #0f172a;
          --lop-muted: #64748b;
          --lop-accent: #0d9488;
          --lop-warning: #d97706;
          --lop-danger: #dc2626;

          display: flex;
          flex-direction: column;
          gap: 12px;
          width: 100%;
          min-width: 0;
          font-family: var(--font-primary);
          color: var(--lop-text);
          font-size: 12px;
          line-height: 1.5;
          color-scheme: light;
        }

        .hr-lop-v3 *,
        .hr-lop-v3 *::before,
        .hr-lop-v3 *::after {
          box-sizing: border-box;
        }

        .hr-lop-v3 .lop-header {
          display: flex;
          align-items: center;
          justify-content: space-between;
          flex-wrap: wrap;
          gap: 10px;
          min-height: 52px;
          padding: 10px 14px;
          border: 1px solid var(--lop-border);
          border-radius: 12px;
          background: var(--lop-surface);
          box-shadow: 0 1px 3px rgba(0,0,0,0.04);
        }

        .hr-lop-v3 .lop-header-left {
          display: flex;
          align-items: center;
          gap: 9px;
          min-width: 0;
        }

        .hr-lop-v3 .lop-policy {
          display: inline-flex;
          align-items: center;
          gap: 7px;
          font-size: 12px;
          font-weight: 600;
          color: var(--lop-text);
        }

        .hr-lop-v3 .lop-policy-dot {
          width: 7px;
          height: 7px;
          border-radius: 50%;
          background: var(--lop-accent);
          flex-shrink: 0;
        }

        .hr-lop-v3 .lop-hr-mode {
          display: flex;
          align-items: center;
          gap: 7px;
          padding: 5px 10px;
          border: 1px solid var(--lop-border);
          border-radius: 8px;
          background: var(--lop-surface-alt);
          white-space: nowrap;
          font-size: 11px;
        }

        .hr-lop-v3 .lop-navigation {
          display: flex;
          align-items: center;
          flex-wrap: nowrap;
          gap: 4px;
          width: 100%;
          min-width: 0;
          padding: 4px;
          overflow-x: auto;
          border: 1px solid var(--lop-border);
          border-radius: 12px;
          background: var(--lop-surface);
          box-shadow: 0 1px 3px rgba(0,0,0,0.04);
          scrollbar-width: thin;
        }

        .hr-lop-v3 .lop-tab {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          flex: 1 0 auto;
          gap: 7px;
          min-height: 35px;
          padding: 7px 12px;
          border: 1px solid transparent;
          border-radius: 8px;
          background: transparent;
          color: var(--lop-muted);
          font-size: 12px;
          font-weight: 600;
          white-space: nowrap;
          cursor: pointer;
          transition: background .15s, color .15s;
        }

        .hr-lop-v3 .lop-tab:hover {
          background: var(--lop-surface-alt);
          color: var(--lop-text);
        }

        .hr-lop-v3 .lop-tab[aria-pressed="true"] {
          background: var(--lop-surface-alt);
          border-color: var(--lop-accent);
          color: var(--lop-accent);
        }

        .hr-lop-v3 .lop-pending-count {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          min-width: 19px;
          height: 19px;
          padding: 0 5px;
          border-radius: 5px;
          border: 1px solid rgba(217,119,6,.3);
          background: rgba(217,119,6,.1);
          color: var(--lop-warning);
          font-size: 10px;
          font-weight: 700;
        }

        .hr-lop-v3 .lop-content {
          width: 100%;
          min-width: 0;
        }

        .hr-lop-v3 .glass-card {
          min-width: 0;
          border: 1px solid var(--lop-border);
          border-radius: 12px;
          background: var(--lop-surface) !important;
          background-image: none !important;
          box-shadow: 0 1px 3px rgba(0,0,0,0.04) !important;
        }

        .hr-lop-v3 [class*="bg-gradient-"],
        .hr-lop-v3 [class*="bg-linear-"] {
          background-image: none !important;
          background-color: var(--lop-surface) !important;
        }

        .hr-lop-v3 [class*="bg-purple-"],
        .hr-lop-v3 [class*="bg-violet-"],
        .hr-lop-v3 [class*="bg-indigo-"] {
          background-color: var(--lop-surface-alt) !important;
        }

        .hr-lop-v3 [class*="text-purple-"],
        .hr-lop-v3 [class*="text-violet-"],
        .hr-lop-v3 [class*="text-indigo-"] {
          color: var(--lop-accent) !important;
        }

        .hr-lop-v3 [class*="border-purple-"],
        .hr-lop-v3 [class*="border-violet-"],
        .hr-lop-v3 [class*="border-indigo-"] {
          border-color: var(--lop-border) !important;
        }

        .hr-lop-v3 h1 {
          font-size: 18px !important;
          font-weight: 700;
          line-height: 1.4;
          color: var(--lop-text);
        }

        .hr-lop-v3 h2,
        .hr-lop-v3 h3,
        .hr-lop-v3 h4 {
          font-family: inherit;
          font-size: 14px !important;
          font-weight: 600;
          line-height: 1.4;
          color: var(--lop-text);
        }

        .hr-lop-v3 button {
          font-family: inherit;
          white-space: nowrap;
          line-height: 1.4;
        }

        .hr-lop-v3 button:not(.lop-tab) {
          max-width: 100%;
          border-radius: 8px;
        }

        .hr-lop-v3 button:disabled {
          opacity: .45;
          cursor: not-allowed;
        }

        .hr-lop-v3 button:focus-visible,
        .hr-lop-v3 input:focus-visible,
        .hr-lop-v3 select:focus-visible,
        .hr-lop-v3 textarea:focus-visible {
          outline: 2px solid var(--lop-accent);
          outline-offset: 2px;
        }

        .hr-lop-v3 input:not([type="checkbox"]):not([type="radio"]):not([type="range"]),
        .hr-lop-v3 select {
          height: 36px;
          min-height: 36px;
          min-width: 0;
          font-family: inherit;
          font-size: 12px;
          border-radius: 8px;
          color: var(--lop-text);
          background-color: var(--lop-input);
          border: 1px solid var(--lop-border);
        }

        .hr-lop-v3 textarea {
          min-height: 80px;
          font-family: inherit;
          font-size: 12px;
          border-radius: 8px;
          background: var(--lop-input);
          color: var(--lop-text);
          border: 1px solid var(--lop-border);
          resize: vertical;
        }

        .hr-lop-v3 select,
        .hr-lop-v3 select option {
          color-scheme: light !important;
          background: #ffffff;
          color: #0f172a;
        }

        .hr-lop-v3 label {
          font-size: 12px;
          font-weight: 500;
          color: var(--lop-text);
        }

        .hr-lop-v3 table {
          width: 100%;
          border-collapse: collapse;
          font-size: 12px;
        }

        .hr-lop-v3 table thead {
          background: var(--lop-surface-alt);
        }

        .hr-lop-v3 table th {
          padding: 10px 12px !important;
          font-size: 11px !important;
          font-weight: 600;
          color: var(--lop-muted);
          white-space: nowrap;
          text-transform: none;
          letter-spacing: 0;
          vertical-align: middle;
        }

        .hr-lop-v3 table td {
          padding: 10px 12px;
          vertical-align: middle;
          color: var(--lop-text);
        }

        .hr-lop-v3 table tbody tr {
          border-bottom: 1px solid var(--lop-border);
        }

        .hr-lop-v3 table tbody tr:last-child {
          border-bottom: none;
        }

        .hr-lop-v3 table tbody tr:hover {
          background-color: rgba(13,148,136,.035);
        }

        .hr-lop-v3 .fixed.inset-0 > .glass-card,
        .hr-lop-v3 .fixed.inset-0 > div[class*="rounded"] {
          background: var(--lop-surface) !important;
          border: 1px solid var(--lop-border);
          border-radius: 12px;
          box-shadow: 0 20px 25px -5px rgba(0,0,0,0.1), 0 10px 10px -5px rgba(0,0,0,0.04) !important;
        }

        .hr-lop-v3 .lop-overview-panel .lop-toolbar,
        .hr-lop-v3 .lop-records-panel .lop-toolbar,
        .hr-lop-v3 .lop-history-panel .lop-toolbar,
        .hr-lop-v3 .lop-reports-panel .lop-toolbar {
          display: flex;
          align-items: center;
          justify-content: space-between;
          flex-wrap: wrap;
          gap: 10px;
          padding: 12px;
          background: var(--lop-surface);
          border: 1px solid var(--lop-border);
          border-radius: 12px;
        }
      `}</style>

      <header className="lop-header">
        <div className="lop-header-left">
          <span className="lop-policy">
            <span className="lop-policy-dot" />
            Manual Policy Active
          </span>
        </div>

        <div className="lop-hr-mode">
          <Icon name="shield" className="w-4 h-4 text-accent" />
          <span className="text-muted">HR Mode:</span>
          <strong className="text-ink">
            {currentUser?.name || "HR Lead"}
          </strong>
        </div>
      </header>

      <nav
        className="lop-navigation"
        aria-label="LOP Management Navigation"
      >
        {tabs.map(tab => {
          const isActive = activeTab === tab.id;

          return (
            <button
              key={tab.id}
              type="button"
              aria-pressed={isActive}
              className="lop-tab"
              onClick={() => handleTabChange(tab.id)}
            >
              <Icon
                name={tab.icon}
                className="w-4 h-4"
              />

              <span>{tab.label}</span>

              {tab.badge ? (
                <span className="lop-pending-count">
                  {tab.badge}
                </span>
              ) : null}
            </button>
          );
        })}
      </nav>

      {/* Tab Content Panels */}
      <div className="lop-content">
        {activeTab === "overview" && (
          <LopOverview
            currentUser={currentUser}
            onNavigateTab={handleTabChange}
            onTriggerToast={onTriggerToast}
            selectedMonth={selectedMonth}
            onChangeMonth={setSelectedMonth}
          />
        )}

        {activeTab === "mark" && (
          <MarkLopForm
            currentUser={currentUser}
            onTriggerToast={onTriggerToast}
            onSuccess={() => handleTabChange("records")}
            onCancel={() => handleTabChange("overview")}
          />
        )}

        {activeTab === "records" && (
          <LopRecordsTable
            currentUser={currentUser}
            onTriggerToast={onTriggerToast}
          />
        )}

        {activeTab === "pending" && (
          <PendingApprovalsList
            currentUser={currentUser}
            onTriggerToast={onTriggerToast}
          />
        )}

        {activeTab === "history" && (
          <LopHistoryTable
            onTriggerToast={onTriggerToast}
          />
        )}

        {activeTab === "reports" && (
          <LopReports
            onTriggerToast={onTriggerToast}
          />
        )}
      </div>
    </div>
  );
};