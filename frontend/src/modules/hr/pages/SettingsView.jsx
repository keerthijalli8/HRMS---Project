import React, { useState, useEffect } from 'react';
import { PrimaryButton, SecondaryButton } from '../components/Buttons.jsx';
import { Icon } from '../components/Icon.jsx';
import { WorkModeSettingsModal } from '../components/wfo/WorkModeSettingsModal.jsx';
import { loadWorkModeSettings, subscribeWorkMode } from '../services/wfoWfhStore.js';
import { loadAuditSettings, saveAuditSettings } from '../services/auditService.js';
import { AppearanceSettings } from '../../../components/AppearanceSettings.jsx';
import { useTheme } from '../../../context/ThemeContext.jsx';

const panel =
  'glass-card !p-3 !rounded-xl w-full min-w-0';

const inner =
  'rounded-lg border border-line bg-surface2/40 p-3 min-w-0';

const categories = [
  [
    'Sessions',
    'Sessions & Authentication',
    'Login, logout and session changes'
  ],
  [
    'Attendance',
    'Attendance & Roster',
    'Check-in, check-out, breaks and WFH'
  ],
  [
    'Data changes',
    'Data Modifications',
    'Employee, payroll and task changes'
  ],
  [
    'Approvals',
    'Approvals & Sign-offs',
    'Leave, bonus and task approvals'
  ],
  [
    'Files',
    'Documents & Files',
    'Uploads, downloads and document access'
  ],
  [
    'Sensitive',
    'Sensitive Data Access',
    'Salary and confidential profile access'
  ]
];

function SectionTitle({ icon, children }) {
  return (
    <h3 className="flex items-center gap-2 text-sm font-semibold text-ink">
      <Icon
        name={icon}
        className="w-4 h-4 text-accent shrink-0"
      />
      {children}
    </h3>
  );
}

function DetailRow({ label, value }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-2 border-b border-line last:border-b-0">
      <span className="text-xs text-muted">
        {label}
      </span>

      <span className="text-xs font-semibold text-ink break-words">
        {value}
      </span>
    </div>
  );
}

function ToggleRow({
  title,
  description,
  checked,
  onChange
}) {
  return (
    <label className="flex items-center justify-between gap-3 rounded-lg border border-line bg-surface2/40 px-3 py-2 cursor-pointer hover:border-accent">

      <span className="min-w-0">
        <span className="block text-xs font-semibold text-ink">
          {title}
        </span>

        <span className="block text-xs text-muted mt-1">
          {description}
        </span>
      </span>

      <input
        type="checkbox"
        checked={checked}
        onChange={onChange}
        className="w-4 h-4 shrink-0 cursor-pointer"
        style={{
          accentColor: 'var(--accent)'
        }}
      />

    </label>
  );
}

export const SettingsView = ({
  currentUser,
  onTriggerToast
}) => {

  const { theme, setTheme } = useTheme();

  const [isWfoModalOpen, setIsWfoModalOpen] =
    useState(false);

  const [workSettings, setWorkSettings] =
    useState(loadWorkModeSettings);

  const [auditSettings, setAuditSettings] =
    useState(loadAuditSettings);

  const [hasAuditChanges, setHasAuditChanges] =
    useState(false);

  useEffect(
    () => subscribeWorkMode(
      () => setWorkSettings(loadWorkModeSettings())
    ),
    []
  );

  const updateAudit = (key, value) => {
    setAuditSettings(prev => ({
      ...prev,
      [key]: value
    }));

    setHasAuditChanges(true);
  };

  const toggleCategory = key => {
    setAuditSettings(prev => ({
      ...prev,
      enabledCategories: {
        ...prev.enabledCategories,
        [key]: prev.enabledCategories?.[key] === false
      }
    }));

    setHasAuditChanges(true);
  };

  const saveAudit = () => {
    const result = saveAuditSettings(
      auditSettings,
      currentUser
    );

    if (result.ok) {
      setAuditSettings(
        result.settings || loadAuditSettings()
      );

      setHasAuditChanges(false);

      onTriggerToast?.('Audit policy saved.');
    } else {
      onTriggerToast?.('Failed to save audit policy.');
    }
  };

  const cancelAudit = () => {
    setAuditSettings(loadAuditSettings());
    setHasAuditChanges(false);
  };

  const office = workSettings.primaryOffice || {};
  const wifi = workSettings.wifiVerification || {};
  const wfh = workSettings.wfhPolicy || {};

  return (
    <div className="hr-admin-page flex flex-col gap-3 w-full min-w-0 text-left">

      {/* APPEARANCE AND THEME */}

      <section className={panel}>

        <div className="flex flex-wrap items-center justify-between gap-3">

          <SectionTitle icon="settings">
            Appearance & Theme
          </SectionTitle>

          <div className="flex items-center gap-1 rounded-lg border border-line bg-surface2 p-1">

            {['light', 'dark'].map(mode => (
              <button
                key={mode}
                type="button"
                aria-pressed={theme === mode}
                onClick={() => setTheme(mode)}
                className={
                  'inline-flex items-center gap-2 px-3 h-8 rounded-md text-xs font-semibold transition ' +
                  (
                    theme === mode
                      ? 'bg-accent text-on-accent'
                      : 'text-ink hover:bg-surface'
                  )
                }
              >
                <Icon
                  name={mode === 'light' ? 'sun' : 'moon'}
                  className="w-4 h-4"
                />

                {mode === 'light' ? 'Light' : 'Dark'}

              </button>
            ))}

          </div>
        </div>
      </section>


      {/* STATUTORY AND ATTENDANCE POLICIES */}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">

        <section className={panel}>

          <SectionTitle icon="file-text">
            Statutory Settings
          </SectionTitle>

          <span className="text-xs text-muted">
            Reference values - not editable; verify before payroll use.
          </span>

          <div className={inner}>

            <DetailRow
              label="Employee PF"
              value="12% of Basic"
            />

            <DetailRow
              label="Employer PF"
              value="12% (3.67% PF + 8.33% EPS)"
            />

            <DetailRow
              label="Professional Tax (Telangana example)"
              value="INR 200 / Month"
            />

          </div>
        </section>

        <section className={panel}>

          <SectionTitle icon="clock">
            Attendance & Shift Rules
          </SectionTitle>

          <span className="text-xs text-muted">
            Reference values - not editable here.
          </span>

          <div className={inner}>

            <DetailRow
              label="Standard Shift"
              value="09:30 AM - 06:30 PM IST"
            />

            <DetailRow
              label="Grace Period"
              value="15 Minutes (09:45 AM)"
            />

            <DetailRow
              label="Half-Day"
              value="Under 4 Hours"
            />

          </div>
        </section>

      </div>


      {/* GEOFENCE AND WORK FROM HOME */}

      <section className={panel}>

        <div className="flex flex-wrap items-center justify-between gap-3">

          <SectionTitle icon="map-pin">
            Geofence & WFH Policy
          </SectionTitle>

          <PrimaryButton
            icon="settings"
            onClick={() => setIsWfoModalOpen(true)}
          >
            Configure
          </PrimaryButton>

        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">

          <div className={inner + ' flex flex-col gap-1.5'}>

            <span className="text-xs text-muted">
              Primary Office
            </span>

            <strong className="text-sm text-ink break-words">
              {office.name || 'Not configured'}
            </strong>

            <span className="text-xs text-muted break-words">
              {office.address}
            </span>

            <span className="text-xs font-semibold text-accent">
              Radius: {office.geofenceRadiusMeters ?? '-'} m
            </span>

          </div>

          <div className={inner + ' flex flex-col gap-1.5'}>

            <span className="text-xs text-muted">
              Verification Method
            </span>

            <strong className="text-sm text-ink">
              {wifi.requireDualFactor
                ? 'GPS + Wi-Fi'
                : 'Geofence Only'}
            </strong>

            <span className="text-xs text-muted break-words">
              SSIDs: {
                (wifi.corporateSSIDs || [])
                  .slice(0, 2)
                  .join(', ') || 'Not configured'
              }
            </span>

          </div>

          <div className={inner + ' flex flex-col gap-1.5'}>

            <span className="text-xs text-muted">
              WFH Monthly Quota
            </span>

            <strong className="text-sm text-ink">
              {wfh.maxWfhDaysPerMonth ?? '-'} Days / Month
            </strong>

            <span className="text-xs text-muted">
              Notice: {wfh.advanceNoticeHours ?? '-'} hours
            </span>

            <span className="text-xs text-accent">
              {wfh.globalApprovalRequired
                ? 'Manager approval required'
                : 'Flexible remote'}
            </span>

          </div>

        </div>
      </section>


      {/* AUDIT AND ACTIVITY SETTINGS */}

      <section className={panel}>

        <div className="flex flex-wrap items-center justify-between gap-3">

          <SectionTitle icon="shield">
            Audit & Activity Settings
          </SectionTitle>

          <div className="flex flex-wrap items-center gap-2">

            {hasAuditChanges && (
              <span className="text-xs text-warn">
                Unsaved changes
              </span>
            )}

            <SecondaryButton
              onClick={cancelAudit}
              disabled={!hasAuditChanges}
            >
              Cancel
            </SecondaryButton>

            <PrimaryButton
              icon="check"
              onClick={saveAudit}
              disabled={!hasAuditChanges}
            >
              Save Audit Policy
            </PrimaryButton>

          </div>

        </div>

        <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] gap-3">

          <div className="min-w-0 flex flex-col gap-2">

            <h4 className="text-xs font-semibold text-ink">
              Activity Tracking
            </h4>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">

              <ToggleRow
                title="Navigation & Route Tracking"
                description="Page views and time spent in modules"
                checked={Boolean(auditSettings.trackNavigation)}
                onChange={() => updateAudit(
                  'trackNavigation',
                  !auditSettings.trackNavigation
                )}
              />

              {categories.map(
                ([key, title, description]) => (
                  <ToggleRow
                    key={key}
                    title={title}
                    description={description}
                    checked={
                      auditSettings.enabledCategories?.[key] !== false
                    }
                    onChange={() => toggleCategory(key)}
                  />
                )
              )}

            </div>
          </div>

          <div className={inner + ' flex flex-col gap-3 self-start'}>

            <h4 className="text-xs font-semibold text-ink">
              Data Retention
            </h4>

            <label className="flex flex-col gap-2 text-xs text-muted">

              Retention Period

              <select
                value={auditSettings.retentionDays}
                onChange={e => updateAudit(
                  'retentionDays',
                  Number(e.target.value)
                )}
                className="w-full h-9 rounded-lg border border-line bg-surface2 px-3 text-xs text-ink"
              >
                {[30, 60, 90, 180, 365].map(days => (
                  <option key={days} value={days}>
                    {days} Days
                  </option>
                ))}
              </select>

            </label>

            <div className="text-xs text-muted border-t border-line pt-2">

              Last saved:

              <span className="text-ink">
                {' '}
                {auditSettings.lastUpdated
                  ? new Date(
                      auditSettings.lastUpdated
                    ).toLocaleDateString()
                  : 'Not recorded'}
              </span>

            </div>

          </div>

        </div>
      </section>

      <section className={panel}>
        <AppearanceSettings onSaved={(_saved, msg) => onTriggerToast?.(msg)} />
      </section>

      {/* EXISTING CONFIGURATION MODAL */}

      <WorkModeSettingsModal
        isOpen={isWfoModalOpen}
        onClose={() => setIsWfoModalOpen(false)}
        onTriggerToast={onTriggerToast}
      />

    </div>
  );
};