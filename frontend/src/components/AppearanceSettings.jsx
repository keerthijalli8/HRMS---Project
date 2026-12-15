import React, { useEffect, useState } from 'react';
import { Check, Moon, RotateCcw, Save, Sun } from 'lucide-react';
import { useTheme } from '../context/ThemeContext.jsx';

const THEME_OPTIONS = [
  {
    id: 'light',
    name: 'Light Theme',
    description: 'Clean white enterprise workspace with subtle borders and teal accents.',
    previewBg: '#f8fafc',
    previewSidebar: '#ffffff',
    previewHeader: '#ffffff',
    previewCard: '#ffffff',
    previewBorder: '#e2e8f0',
    previewText: '#0f172a',
    previewMuted: '#94a3b8',
    previewAccent: '#0f766e',
    Icon: Sun,
  },
  {
    id: 'dark',
    name: 'Dark Theme',
    description: 'Dark slate interface (#0F172A) with #1E293B surfaces and #14B8A6 accents.',
    previewBg: '#0f172a',
    previewSidebar: '#111827',
    previewHeader: '#111827',
    previewCard: '#1e293b',
    previewBorder: '#334155',
    previewText: '#f8fafc',
    previewMuted: '#94a3b8',
    previewAccent: '#14b8a6',
    Icon: Moon,
  },
];

export function AppearanceSettings({ onSaved, className = '' }) {
  const { theme, saveThemePreference, isSaving } = useTheme();
  const [selectedTheme, setSelectedTheme] = useState(theme);
  const [statusMessage, setStatusMessage] = useState('');
  const [errorMessage, setErrorMessage] = useState('');

  useEffect(() => {
    setSelectedTheme(theme);
  }, [theme]);

  const hasPendingChanges = selectedTheme !== theme;

  const handleSelect = (nextId) => {
    setSelectedTheme(nextId);
    setStatusMessage('');
    setErrorMessage('');
  };

  const handleCancel = () => {
    setSelectedTheme(theme);
    setStatusMessage('');
    setErrorMessage('');
  };

  const handleSave = async () => {
    setStatusMessage('');
    setErrorMessage('');
    try {
      const saved = await saveThemePreference(selectedTheme);
      const msg = 'Appearance settings saved successfully.';
      setStatusMessage(msg);
      if (typeof onSaved === 'function') {
        onSaved(saved, msg);
      }
    } catch (err) {
      setErrorMessage(err?.message || 'Failed to save appearance settings. Please try again.');
    }
  };

  return (
    <div
      className={`rounded-xl border p-5 transition-colors ${className}`}
      style={{
        backgroundColor: 'var(--card-bg)',
        borderColor: 'var(--border-color)',
        color: 'var(--text-primary)',
      }}
    >
      <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
        <div>
          <h3
            className="text-base font-bold m-0"
            style={{ color: 'var(--text-primary)' }}
          >
            Appearance
          </h3>
          <p
            className="text-xs mt-1 mb-0"
            style={{ color: 'var(--text-secondary)' }}
          >
            Choose your preferred workspace theme. Your selection is saved per account.
          </p>
        </div>
        {hasPendingChanges && (
          <span
            className="inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-semibold"
            style={{
              backgroundColor: 'var(--accent-soft)',
              color: 'var(--accent-color)',
              border: '1px solid var(--accent-color)',
            }}
          >
            Unsaved change
          </span>
        )}
      </div>

      <div
        role="radiogroup"
        aria-label="Theme selection"
        className="grid grid-cols-1 md:grid-cols-2 gap-4"
      >
        {THEME_OPTIONS.map((option) => {
          const isSelected = selectedTheme === option.id;
          const isActiveSaved = theme === option.id;
          const OptionIcon = option.Icon;

          return (
            <button
              key={option.id}
              type="button"
              role="radio"
              aria-checked={isSelected}
              onClick={() => handleSelect(option.id)}
              className="text-left rounded-xl p-3.5 transition-all cursor-pointer flex flex-col gap-3"
              style={{
                backgroundColor: isSelected ? 'var(--accent-soft)' : 'var(--surface-bg)',
                border: `2px solid ${isSelected ? 'var(--accent-color)' : 'var(--border-color)'}`,
                color: 'var(--text-primary)',
              }}
            >
              {/* Mini UI Preview */}
              <div
                className="w-full h-28 rounded-lg overflow-hidden flex border"
                style={{
                  backgroundColor: option.previewBg,
                  borderColor: option.previewBorder,
                }}
              >
                <div
                  className="w-12 h-full p-2 flex flex-col gap-1.5 border-r shrink-0"
                  style={{
                    backgroundColor: option.previewSidebar,
                    borderColor: option.previewBorder,
                  }}
                >
                  <span
                    className="w-full h-2 rounded-sm"
                    style={{ backgroundColor: option.previewAccent }}
                  />
                  <span
                    className="w-3/4 h-1.5 rounded-sm opacity-70"
                    style={{ backgroundColor: option.previewMuted }}
                  />
                  <span
                    className="w-5/6 h-1.5 rounded-sm opacity-50"
                    style={{ backgroundColor: option.previewMuted }}
                  />
                </div>
                <div className="flex-1 flex flex-col">
                  <div
                    className="h-6 px-2.5 flex items-center justify-between border-b"
                    style={{
                      backgroundColor: option.previewHeader,
                      borderColor: option.previewBorder,
                    }}
                  >
                    <span
                      className="w-12 h-1.5 rounded-sm"
                      style={{ backgroundColor: option.previewText }}
                    />
                    <span
                      className="w-3 h-3 rounded-full"
                      style={{ backgroundColor: option.previewAccent }}
                    />
                  </div>
                  <div className="p-2 grid grid-cols-2 gap-1.5 flex-1">
                    <div
                      className="rounded p-1.5 border flex flex-col justify-between"
                      style={{
                        backgroundColor: option.previewCard,
                        borderColor: option.previewBorder,
                      }}
                    >
                      <span
                        className="w-8 h-1 rounded-sm"
                        style={{ backgroundColor: option.previewMuted }}
                      />
                      <span
                        className="w-6 h-2 rounded-sm"
                        style={{ backgroundColor: option.previewAccent }}
                      />
                    </div>
                    <div
                      className="rounded p-1.5 border flex flex-col justify-between"
                      style={{
                        backgroundColor: option.previewCard,
                        borderColor: option.previewBorder,
                      }}
                    >
                      <span
                        className="w-8 h-1 rounded-sm"
                        style={{ backgroundColor: option.previewMuted }}
                      />
                      <span
                        className="w-10 h-2 rounded-sm"
                        style={{ backgroundColor: option.previewText }}
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Meta & Radio Indicator */}
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-start gap-2.5 min-w-0">
                  <span
                    className="mt-0.5 w-4 h-4 rounded-full flex items-center justify-center shrink-0"
                    style={{
                      border: `2px solid ${isSelected ? 'var(--accent-color)' : 'var(--border-color)'}`,
                    }}
                  >
                    {isSelected && (
                      <span
                        className="w-2 h-2 rounded-full"
                        style={{ backgroundColor: 'var(--accent-color)' }}
                      />
                    )}
                  </span>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <OptionIcon size={14} style={{ color: 'var(--accent-color)' }} />
                      <span
                        className="text-sm font-semibold"
                        style={{ color: 'var(--text-primary)' }}
                      >
                        {option.name}
                      </span>
                      {isActiveSaved && (
                        <span
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold"
                          style={{
                            backgroundColor: 'var(--accent-soft)',
                            color: 'var(--accent-color)',
                          }}
                        >
                          <Check size={10} />
                          Current
                        </span>
                      )}
                    </div>
                    <p
                      className="text-xs mt-1 mb-0 leading-relaxed"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      {option.description}
                    </p>
                  </div>
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {statusMessage && (
        <div
          role="status"
          className="mt-4 px-3.5 py-2.5 rounded-lg text-xs font-medium flex items-center gap-2 border"
          style={{
            backgroundColor: 'var(--accent-soft)',
            borderColor: 'var(--accent-color)',
            color: 'var(--accent-color)',
          }}
        >
          <Check size={14} />
          <span>{statusMessage}</span>
        </div>
      )}

      {errorMessage && (
        <div
          role="alert"
          className="mt-4 px-3.5 py-2.5 rounded-lg text-xs font-medium border"
          style={{
            backgroundColor: 'rgba(220, 38, 38, 0.12)',
            borderColor: 'var(--bad, #dc2626)',
            color: 'var(--bad, #dc2626)',
          }}
        >
          {errorMessage}
        </div>
      )}

      <div className="mt-4 pt-4 border-t flex flex-wrap items-center justify-end gap-2.5" style={{ borderColor: 'var(--border-color)' }}>
        <button
          type="button"
          onClick={handleCancel}
          disabled={!hasPendingChanges || isSaving}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold border transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          style={{
            backgroundColor: 'var(--surface-bg)',
            borderColor: 'var(--border-color)',
            color: 'var(--text-primary)',
          }}
        >
          <RotateCcw size={13} />
          Cancel
        </button>

        <button
          type="button"
          onClick={handleSave}
          disabled={!hasPendingChanges || isSaving}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          style={{
            backgroundColor: 'var(--accent-color)',
            color: '#ffffff',
            border: '1px solid var(--accent-color)',
          }}
        >
          <Save size={13} />
          {isSaving ? 'Saving...' : 'Save Changes'}
        </button>
      </div>
    </div>
  );
}

export default AppearanceSettings;
