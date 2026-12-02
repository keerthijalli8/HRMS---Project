import React, { useState, useEffect } from 'react';
import { Icon } from '../components/Icon.jsx';
import { LopOverview } from '../components/lop/LopOverview.jsx';
import { MarkLopForm } from '../components/lop/MarkLopForm.jsx';
import { LopRecordsTable } from '../components/lop/LopRecordsTable.jsx';
import { PendingApprovalsList } from '../components/lop/PendingApprovalsList.jsx';
import { LopHistoryTable } from '../components/lop/LopHistoryTable.jsx';
import { LopReports } from '../components/lop/LopReports.jsx';
import { getPendingLopCount, subscribeLop } from '../services/lopService.js';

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

  // Listen to LOP updates in real time
  useEffect(() => {
    const unsub = subscribeLop(() => {
      setPendingCount(getPendingLopCount());
    });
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
      <style>{"\n.hr-lop-v3 {\n  --lop-surface: #142c37;\n  --lop-surface-alt: #193440;\n  --lop-input: #10242e;\n  --lop-border: #34515b;\n  --lop-text: #e5eff0;\n  --lop-muted: #9fb2ba;\n  --lop-accent: #61d8c4;\n  --lop-warning: #e7c45d;\n  --lop-danger: #ef8181;\n\n  display: flex;\n  flex-direction: column;\n  gap: 12px;\n  width: 100%;\n  min-width: 0;\n  font-family: Manrope, sans-serif;\n  color: var(--lop-text);\n  font-size: 12px;\n  line-height: 1.5;\n  color-scheme: dark;\n}\n\n.hr-lop-v3 *,\n.hr-lop-v3 *::before,\n.hr-lop-v3 *::after {\n  box-sizing: border-box;\n}\n\n.hr-lop-v3 .lop-header {\n  display: flex;\n  align-items: center;\n  justify-content: space-between;\n  flex-wrap: wrap;\n  gap: 10px;\n  min-height: 52px;\n  padding: 10px 14px;\n  border: 1px solid var(--lop-border);\n  border-radius: 10px;\n  background: var(--lop-surface);\n  background-image: none;\n  box-shadow: none;\n}\n\n.hr-lop-v3 .lop-header-left {\n  display: flex;\n  align-items: center;\n  gap: 9px;\n  min-width: 0;\n}\n\n.hr-lop-v3 .lop-policy {\n  display: inline-flex;\n  align-items: center;\n  gap: 7px;\n  font-size: 12px;\n  font-weight: 600;\n  color: var(--lop-text);\n}\n\n.hr-lop-v3 .lop-policy-dot {\n  width: 7px;\n  height: 7px;\n  border-radius: 50%;\n  background: var(--lop-accent);\n  flex-shrink: 0;\n}\n\n.hr-lop-v3 .lop-hr-mode {\n  display: flex;\n  align-items: center;\n  gap: 7px;\n  padding: 5px 10px;\n  border: 1px solid var(--lop-border);\n  border-radius: 7px;\n  background: var(--lop-input);\n  white-space: nowrap;\n  font-size: 11px;\n}\n\n.hr-lop-v3 .lop-navigation {\n  display: flex;\n  align-items: center;\n  flex-wrap: nowrap;\n  gap: 4px;\n  width: 100%;\n  min-width: 0;\n  padding: 4px;\n  overflow-x: auto;\n  border: 1px solid var(--lop-border);\n  border-radius: 10px;\n  background: var(--lop-surface);\n  scrollbar-width: thin;\n}\n\n.hr-lop-v3 .lop-tab {\n  display: inline-flex;\n  align-items: center;\n  justify-content: center;\n  flex: 1 0 auto;\n  gap: 7px;\n  min-height: 35px;\n  padding: 7px 12px;\n  border: 1px solid transparent;\n  border-radius: 7px;\n  background: transparent;\n  color: var(--lop-muted);\n  font-size: 12px;\n  font-weight: 600;\n  white-space: nowrap;\n  cursor: pointer;\n  transition: background .15s, color .15s;\n}\n\n.hr-lop-v3 .lop-tab:hover {\n  background: var(--lop-surface-alt);\n  color: var(--lop-text);\n}\n\n.hr-lop-v3 .lop-tab[aria-pressed=\"true\"] {\n  background: var(--lop-surface-alt);\n  border-color: var(--lop-accent);\n  color: var(--lop-accent);\n}\n\n.hr-lop-v3 .lop-pending-count {\n  display: inline-flex;\n  align-items: center;\n  justify-content: center;\n  min-width: 19px;\n  height: 19px;\n  padding: 0 5px;\n  border-radius: 5px;\n  border: 1px solid rgba(231,196,93,.3);\n  background: rgba(231,196,93,.12);\n  color: var(--lop-warning);\n  font-size: 10px;\n  font-weight: 700;\n}\n\n.hr-lop-v3 .lop-content {\n  width: 100%;\n  min-width: 0;\n}\n\n.hr-lop-v3 .glass-card {\n  min-width: 0;\n  border: 1px solid var(--lop-border);\n  border-radius: 10px;\n  background: var(--lop-surface);\n  background-image: none !important;\n  box-shadow: none !important;\n  backdrop-filter: none;\n}\n\n.hr-lop-v3 [class*=\"bg-gradient-\"],\n.hr-lop-v3 [class*=\"bg-linear-\"] {\n  background-image: none !important;\n  background-color: var(--lop-surface) !important;\n}\n\n.hr-lop-v3 [class*=\"bg-purple-\"],\n.hr-lop-v3 [class*=\"bg-violet-\"],\n.hr-lop-v3 [class*=\"bg-indigo-\"] {\n  background-color: var(--lop-surface-alt) !important;\n}\n\n.hr-lop-v3 [class*=\"text-purple-\"],\n.hr-lop-v3 [class*=\"text-violet-\"],\n.hr-lop-v3 [class*=\"text-indigo-\"] {\n  color: var(--lop-accent) !important;\n}\n\n.hr-lop-v3 [class*=\"border-purple-\"],\n.hr-lop-v3 [class*=\"border-violet-\"],\n.hr-lop-v3 [class*=\"border-indigo-\"] {\n  border-color: var(--lop-border) !important;\n}\n\n.hr-lop-v3 [class*=\"bg-accent2\"] {\n  background-color: rgba(231,196,93,.1) !important;\n}\n\n.hr-lop-v3 [class*=\"text-accent2\"] {\n  color: var(--lop-warning) !important;\n}\n\n.hr-lop-v3 [class*=\"border-accent2\"] {\n  border-color: rgba(231,196,93,.3) !important;\n}\n\n.hr-lop-v3 h1 {\n  font-size: 18px !important;\n  font-weight: 700;\n  line-height: 1.4;\n}\n\n.hr-lop-v3 h2,\n.hr-lop-v3 h3,\n.hr-lop-v3 h4 {\n  font-family: inherit;\n  font-size: 14px !important;\n  font-weight: 600;\n  line-height: 1.4;\n}\n\n.hr-lop-v3 .font-data,\n.hr-lop-v3 .font-mono {\n  font-family: inherit;\n}\n\n.hr-lop-v3 .font-num {\n  font-variant-numeric: tabular-nums;\n}\n\n.hr-lop-v3 button {\n  font-family: inherit;\n  white-space: nowrap;\n  line-height: 1.4;\n}\n\n.hr-lop-v3 button:not(.lop-tab) {\n  max-width: 100%;\n  border-radius: 7px;\n}\n\n.hr-lop-v3 button:disabled {\n  opacity: .45;\n  cursor: not-allowed;\n}\n\n.hr-lop-v3 button:focus-visible,\n.hr-lop-v3 input:focus-visible,\n.hr-lop-v3 select:focus-visible,\n.hr-lop-v3 textarea:focus-visible {\n  outline: 2px solid var(--lop-accent);\n  outline-offset: 2px;\n}\n\n.hr-lop-v3 button svg {\n  flex-shrink: 0;\n}\n\n.hr-lop-v3 button[class*=\"bg-accent\"]:not([class*=\"bg-accent2\"]) {\n  box-shadow: none !important;\n  background-image: none !important;\n}\n\n.hr-lop-v3 input:not([type=\"checkbox\"]):not([type=\"radio\"]):not([type=\"range\"]),\n.hr-lop-v3 select {\n  height: 36px;\n  min-height: 36px;\n  min-width: 0;\n  font-family: inherit;\n  font-size: 12px;\n  border-radius: 7px;\n  color: var(--lop-text);\n  background-color: var(--lop-input);\n  border-color: var(--lop-border);\n}\n\n.hr-lop-v3 textarea {\n  min-height: 80px;\n  font-family: inherit;\n  font-size: 12px;\n  border-radius: 7px;\n  background: var(--lop-input);\n  color: var(--lop-text);\n  border-color: var(--lop-border);\n  resize: vertical;\n}\n\n.hr-lop-v3 select,\n.hr-lop-v3 select option,\n.hr-lop-v3 input[type=\"date\"],\n.hr-lop-v3 input[type=\"month\"],\n.hr-lop-v3 input[type=\"datetime-local\"] {\n  color-scheme: dark !important;\n}\n\n.hr-lop-v3 select option {\n  background: #142c37;\n  color: #e5eff0;\n}\n\n.hr-lop-v3 input[type=\"date\"]::-webkit-calendar-picker-indicator,\n.hr-lop-v3 input[type=\"month\"]::-webkit-calendar-picker-indicator,\n.hr-lop-v3 input[type=\"datetime-local\"]::-webkit-calendar-picker-indicator {\n  opacity: 1 !important;\n  filter: none !important;\n  display: block !important;\n  cursor: pointer;\n  pointer-events: auto;\n  width: 17px;\n  height: 17px;\n}\n\n.hr-lop-v3 input[type=\"date\"]::-webkit-datetime-edit,\n.hr-lop-v3 input[type=\"month\"]::-webkit-datetime-edit {\n  color: var(--lop-text) !important;\n  opacity: 1 !important;\n}\n\n.hr-lop-v3 label {\n  font-size: 12px;\n  font-weight: 500;\n}\n\n.hr-lop-v3 table {\n  width: 100%;\n  border-collapse: collapse;\n  font-size: 12px;\n}\n\n.hr-lop-v3 table thead {\n  background: var(--lop-surface-alt);\n}\n\n.hr-lop-v3 table th {\n  padding: 10px 12px !important;\n  font-size: 11px !important;\n  font-weight: 600;\n  white-space: nowrap;\n  text-transform: none;\n  letter-spacing: 0;\n  vertical-align: middle;\n}\n\n.hr-lop-v3 table td {\n  padding: 10px 12px;\n  vertical-align: middle;\n}\n\n.hr-lop-v3 table tbody tr {\n  border-bottom: 1px solid rgba(52,81,91,.45);\n}\n\n.hr-lop-v3 table tbody tr:last-child {\n  border-bottom: none;\n}\n\n.hr-lop-v3 table tbody tr:hover {\n  background-color: rgba(97,216,196,.035);\n}\n\n.hr-lop-v3 table td button {\n  display: inline-flex;\n  align-items: center;\n  justify-content: center;\n  min-width: 28px;\n  min-height: 28px;\n}\n\n.hr-lop-v3 .overflow-x-auto {\n  scrollbar-width: thin;\n  scrollbar-color: var(--lop-border) transparent;\n}\n\n.hr-lop-v3 .fixed.inset-0 {\n  padding: 16px;\n  overflow-y: auto;\n}\n\n.hr-lop-v3 .fixed.inset-0 > .glass-card,\n.hr-lop-v3 .fixed.inset-0 > div[class*=\"rounded\"] {\n  width: 100%;\n  max-height: 88vh;\n  overflow-y: auto;\n  background: var(--lop-surface) !important;\n  border: 1px solid var(--lop-border);\n  border-radius: 12px;\n  box-shadow: 0 16px 45px rgba(0,0,0,.35) !important;\n}\n\n.hr-lop-v3 .lop-overview-panel,\n.hr-lop-v3 .lop-mark-panel,\n.hr-lop-v3 .lop-records-panel,\n.hr-lop-v3 .lop-pending-panel,\n.hr-lop-v3 .lop-history-panel,\n.hr-lop-v3 .lop-reports-panel {\n  width: 100%;\n  min-width: 0;\n  gap: 12px;\n}\n\n.hr-lop-v3 .lop-overview-panel [class*=\"grid-cols-5\"] {\n  gap: 10px;\n  align-items: stretch;\n}\n\n.hr-lop-v3 .lop-overview-panel [class*=\"grid-cols-5\"] > div {\n  min-width: 0;\n  min-height: 92px;\n  height: auto;\n  padding: 12px !important;\n  border-radius: 10px;\n  background-image: none !important;\n}\n\n.hr-lop-v3 .lop-overview-panel [class*=\"grid-cols-5\"] .text-3xl,\n.hr-lop-v3 .lop-overview-panel [class*=\"grid-cols-5\"] .text-2xl {\n  font-size: 22px !important;\n  line-height: 1.3;\n}\n\n.hr-lop-v3 .lop-overview-panel [class*=\"grid-cols-5\"] p {\n  font-size: 11px;\n  line-height: 1.4;\n}\n\n.hr-lop-v3 .lop-overview-panel .lop-toolbar,\n.hr-lop-v3 .lop-records-panel .lop-toolbar,\n.hr-lop-v3 .lop-history-panel .lop-toolbar,\n.hr-lop-v3 .lop-reports-panel .lop-toolbar {\n  display: flex;\n  align-items: center;\n  justify-content: space-between;\n  flex-wrap: wrap;\n  gap: 10px;\n  padding: 12px;\n  background: var(--lop-surface);\n  border: 1px solid var(--lop-border);\n  border-radius: 10px;\n}\n\n.hr-lop-v3 .lop-toolbar button {\n  display: inline-flex;\n  align-items: center;\n  justify-content: center;\n  gap: 6px;\n  flex-shrink: 0;\n  min-height: 34px;\n  padding: 6px 12px;\n  font-size: 12px;\n}\n\n.hr-lop-v3 .lop-toolbar select {\n  flex-shrink: 0;\n}\n\n.hr-lop-v3 .lop-toolbar p {\n  max-width: 480px;\n  line-height: 1.4;\n}\n\n.hr-lop-v3 .lop-reports-panel .text-2xl {\n  font-size: 22px;\n  line-height: 1.3;\n}\n\n.hr-lop-v3 .lop-mark-panel .glass-card {\n  box-shadow: none;\n}\n\n.hr-lop-v3 .lop-mark-panel label {\n  display: block;\n  margin-bottom: 4px;\n}\n\n.hr-lop-v3 .lop-mark-panel input:not([type=\"checkbox\"]):not([type=\"radio\"]),\n.hr-lop-v3 .lop-mark-panel select,\n.hr-lop-v3 .lop-mark-panel textarea {\n  max-width: 100%;\n}\n\n.hr-lop-v3 .animate-pulse {\n  animation: none !important;\n}\n\n@media (max-width: 1100px) {\n  .hr-lop-v3 .lop-tab {\n    flex: 0 0 auto;\n    padding: 7px 10px;\n  }\n\n  .hr-lop-v3 .lop-overview-panel [class*=\"grid-cols-5\"] {\n    grid-template-columns: repeat(3,minmax(0,1fr)) !important;\n  }\n}\n\n@media (max-width: 700px) {\n  .hr-lop-v3 .lop-header {\n    align-items: flex-start;\n  }\n\n  .hr-lop-v3 .lop-overview-panel [class*=\"grid-cols-5\"] {\n    grid-template-columns: repeat(2,minmax(0,1fr)) !important;\n  }\n\n  .hr-lop-v3 .lop-toolbar {\n    align-items: stretch;\n  }\n\n  .hr-lop-v3 .lop-toolbar > div {\n    min-width: 0;\n    flex-wrap: wrap;\n  }\n}\n"}</style>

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
