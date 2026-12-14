import React from 'react';
import { Monitor, Moon, Sun, Trash2 } from 'lucide-react';
import type {
  ModelPreference,
  StudioSettings,
  ThemePreference,
} from '../lib/storage';
import { STUDIO_VOICES } from '../data/studioCatalog';
import { PWAInstallButton } from './PWAInstallButton';
import { StudioSheet } from './StudioSheet';

interface SettingsSheetProps {
  open: boolean;
  onClose: () => void;
  themePreference: ThemePreference;
  onThemeChange: (pref: ThemePreference) => void;
  settings: StudioSettings;
  onSettingsChange: (next: StudioSettings) => void;
  historyCount: number;
  previewCacheCount: number;
  onClearPreviewCache: () => void;
  onClearHistory: () => void;
}

const SPEED_OPTIONS = [0.75, 1, 1.25, 1.5, 2] as const;

export const SettingsSheet: React.FC<SettingsSheetProps> = ({
  open,
  onClose,
  themePreference,
  onThemeChange,
  settings,
  onSettingsChange,
  historyCount,
  previewCacheCount,
  onClearPreviewCache,
  onClearHistory,
}) => {
  const themeOptions: { id: ThemePreference; label: string; icon: React.ReactNode }[] = [
    { id: 'system', label: 'System', icon: <Monitor className="w-3.5 h-3.5" /> },
    { id: 'light', label: 'Light', icon: <Sun className="w-3.5 h-3.5" /> },
    { id: 'dark', label: 'Dark', icon: <Moon className="w-3.5 h-3.5" /> },
  ];

  const modelOptions: { id: ModelPreference; title: string; desc: string }[] = [
    {
      id: 'expressive',
      title: 'Gemini 3.8 Flash TTS',
      desc: 'Flagship expressive engine with lifelike breaths, chuckles, sighs, and rich human cadence (default).',
    },
    {
      id: 'lite',
      title: 'Gemini 3.8 Flash Lite TTS',
      desc: 'Fast, low-latency studio engine used when Human Realism is off or as automatic failover.',
    },
  ];

  return (
    <StudioSheet
      open={open}
      onClose={onClose}
      title="Studio Settings"
      subtitle="Preferences are saved locally on this device"
      maxWidthClass="md:max-w-lg"
    >
      <div className="p-5 space-y-6 pb-safe">
        {/* Theme Section */}
        <div className="space-y-2.5">
          <h3 className="font-display text-xs font-semibold text-studio-muted">
            Appearance
          </h3>
          <div className="grid grid-cols-3 gap-2 p-1 rounded-xl bg-studio-surface border border-studio-border">
            {themeOptions.map((opt) => {
              const active = themePreference === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onThemeChange(opt.id)}
                  className={`min-h-[42px] px-3 py-2 rounded-lg text-xs font-medium flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-studio-card text-studio-text shadow-xs border border-studio-border font-semibold'
                      : 'text-studio-muted hover:text-studio-text'
                  }`}
                >
                  {opt.icon}
                  <span>{opt.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Speech Model Preference */}
        <div className="space-y-2.5">
          <h3 className="font-display text-xs font-semibold text-studio-muted">
            Speech Synthesis Engine
          </h3>
          <div className="space-y-2">
            {modelOptions.map((m) => {
              const active = settings.modelPreference === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() =>
                    onSettingsChange({ ...settings, modelPreference: m.id })
                  }
                  aria-pressed={active}
                  className={`w-full text-left p-3.5 rounded-xl border transition-colors ${
                    active
                      ? 'bg-studio-accent-soft/70 border-studio-accent'
                      : 'bg-studio-surface border-studio-border hover:bg-studio-surface-hover'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-display text-sm font-semibold text-studio-text">
                      {m.title}
                    </span>
                    {active && (
                      <span className="text-xs font-semibold text-studio-accent">
                        Active
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-studio-muted mt-1 leading-relaxed">
                    {m.desc}
                  </p>
                </button>
              );
            })}
          </div>
          <p className="text-[11px] text-studio-muted">
            Automatic failover switches to the alternate Gemini TTS model if the primary
            model is temporarily unavailable.
          </p>
        </div>

        {/* Playback Defaults */}
        <div className="space-y-3">
          <h3 className="font-display text-xs font-semibold text-studio-muted">
            Playback
          </h3>

          <div className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-studio-surface border border-studio-border">
            <div>
              <p className="text-sm font-medium text-studio-text">
                Auto-play after synthesis
              </p>
              <p className="text-xs text-studio-muted mt-0.5">
                Start playing immediately once speech generation finishes.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={settings.autoPlay}
              onClick={() =>
                onSettingsChange({ ...settings, autoPlay: !settings.autoPlay })
              }
              className={`w-12 h-7 rounded-full p-0.5 transition-colors shrink-0 focus-visible:outline-2 focus-visible:outline-studio-accent ${
                settings.autoPlay ? 'bg-studio-accent' : 'bg-studio-border'
              }`}
            >
              <span
                className={`block w-6 h-6 rounded-full bg-white shadow-xs transition-transform ${
                  settings.autoPlay ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>

          <div className="space-y-2">
            <span className="text-xs font-medium text-studio-muted">
              Default playback speed
            </span>
            <div className="grid grid-cols-5 gap-1.5">
              {SPEED_OPTIONS.map((spd) => {
                const active = settings.defaultSpeed === spd;
                return (
                  <button
                    key={spd}
                    type="button"
                    aria-pressed={active}
                    onClick={() =>
                      onSettingsChange({ ...settings, defaultSpeed: spd })
                    }
                    className={`min-h-[40px] rounded-xl font-mono text-xs tabular-nums border transition-colors ${
                      active
                        ? 'bg-studio-accent text-studio-on-accent border-studio-accent font-semibold'
                        : 'bg-studio-surface text-studio-text border-studio-border hover:bg-studio-surface-hover'
                    }`}
                  >
                    {spd}x
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* PWA Install */}
        <div className="space-y-2.5">
          <h3 className="font-display text-xs font-semibold text-studio-muted">
            Install VOX App
          </h3>
          <PWAInstallButton variant="card" />
        </div>

        {/* Local Storage Management */}
        <div className="space-y-2.5">
          <h3 className="font-display text-xs font-semibold text-studio-muted">
            Local Cache & History
          </h3>
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-studio-surface border border-studio-border">
              <div className="text-xs">
                <p className="font-medium text-studio-text">Cached voice previews</p>
                <p className="text-studio-muted font-mono tabular-nums mt-0.5">
                  {previewCacheCount} of {STUDIO_VOICES.length} voices cached
                </p>
              </div>
              <button
                type="button"
                disabled={previewCacheCount === 0}
                onClick={onClearPreviewCache}
                className="min-h-[38px] px-3 rounded-lg border border-studio-border bg-studio-card text-xs font-medium text-studio-muted hover:text-studio-warm flex items-center gap-1.5 disabled:opacity-40 transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Clear
              </button>
            </div>

            <div className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-studio-surface border border-studio-border">
              <div className="text-xs">
                <p className="font-medium text-studio-text">Saved studio history</p>
                <p className="text-studio-muted font-mono tabular-nums mt-0.5">
                  {historyCount} {historyCount === 1 ? 'recording' : 'recordings'}
                </p>
              </div>
              <button
                type="button"
                disabled={historyCount === 0}
                onClick={onClearHistory}
                className="min-h-[38px] px-3 rounded-lg border border-studio-border bg-studio-card text-xs font-medium text-studio-muted hover:text-studio-warm flex items-center gap-1.5 disabled:opacity-40 transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Clear
              </button>
            </div>
          </div>
        </div>
      </div>
    </StudioSheet>
  );
};
