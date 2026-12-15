import React from 'react';
import { ChevronDown, X } from 'lucide-react';
import {
  SPEAKING_STYLE_PRESETS,
  STUDIO_LANGUAGES,
} from '../data/studioCatalog';

interface LanguageStyleControlsProps {
  languageCode: string | null;
  onLanguageChange: (code: string | null) => void;
  stylePreset: string;
  onStylePresetChange: (preset: string) => void;
  customStyle: string;
  onCustomStyleChange: (custom: string) => void;
  humanRealism: boolean;
  onHumanRealismChange: (enabled: boolean) => void;
  isRoboticVoice?: boolean;
  disabled?: boolean;
}

export const LanguageStyleControls: React.FC<LanguageStyleControlsProps> = ({
  languageCode,
  onLanguageChange,
  stylePreset,
  onStylePresetChange,
  customStyle,
  onCustomStyleChange,
  humanRealism,
  onHumanRealismChange,
  isRoboticVoice = false,
  disabled = false,
}) => {
  return (
    <>
      {/* Language Card */}
      <section
        aria-label="Language"
        className="bg-studio-card border border-studio-border rounded-2xl p-4 sm:p-5 space-y-2.5"
      >
        <div className="flex items-center justify-between gap-2">
          <label
            htmlFor="vox-language-select"
            className="font-display text-sm font-semibold text-studio-text"
          >
            Language
          </label>
          <span className="font-mono text-[11px] text-studio-muted">
            {languageCode ?? 'Auto'}
          </span>
        </div>

        <div className="relative">
          <select
            id="vox-language-select"
            value={languageCode ?? ''}
            onChange={(e) => onLanguageChange(e.target.value || null)}
            disabled={disabled}
            className="w-full min-h-[44px] appearance-none rounded-xl bg-studio-surface border border-studio-border pl-3.5 pr-10 py-2.5 text-sm font-medium text-studio-text focus:outline-none focus:border-studio-accent disabled:opacity-50 cursor-pointer"
          >
            {STUDIO_LANGUAGES.map((lang) => (
              <option key={lang.label} value={lang.code ?? ''}>
                {lang.label}
                {lang.code ? ` — ${lang.code}` : ''}
              </option>
            ))}
          </select>
          <ChevronDown
            className="w-4 h-4 text-studio-muted absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
        </div>

        <p className="text-xs text-studio-muted leading-relaxed">
          Auto-detect works well for English, Hindi, Marathi, and most scripts. Selecting a
          language can improve pronunciation.
        </p>
      </section>

      {/* Speaking Style Card */}
      <section
        aria-label="Speaking Style"
        className="bg-studio-card border border-studio-border rounded-2xl p-4 sm:p-5 space-y-3.5"
      >
        <h2 className="font-display text-sm font-semibold text-studio-text">
          Speaking Style
        </h2>

        {/* Scrollable on mobile, clean wrapped grid on larger viewports */}
        <div
          className="flex sm:flex-wrap items-center gap-2 overflow-x-auto sm:overflow-visible no-scrollbar pb-0.5 -mx-1 px-1"
          role="group"
          aria-label="Speaking style presets"
        >
          {SPEAKING_STYLE_PRESETS.map((preset) => {
            const isSelected = stylePreset === preset;
            return (
              <button
                key={preset}
                type="button"
                disabled={disabled}
                aria-pressed={isSelected}
                onClick={() => onStylePresetChange(preset)}
                className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-medium border transition-colors whitespace-nowrap shrink-0 disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-studio-accent ${
                  isSelected
                    ? 'bg-studio-accent text-studio-on-accent border-studio-accent font-semibold'
                    : 'bg-studio-surface text-studio-text border-studio-border hover:bg-studio-surface-hover'
                }`}
              >
                {preset}
              </button>
            );
          })}
        </div>

        {/* Optional Custom Style Direction */}
        <div className="space-y-1.5">
          <label
            htmlFor="vox-custom-style"
            className="block text-xs font-medium text-studio-muted"
          >
            Custom style (optional)
          </label>
          <div className="relative">
            <input
              id="vox-custom-style"
              type="text"
              value={customStyle}
              onChange={(e) => onCustomStyleChange(e.target.value.slice(0, 180))}
              disabled={disabled}
              placeholder='e.g. "slow warm bedtime narration" or "enthusiastic YouTube intro"'
              className="w-full min-h-[44px] rounded-xl bg-studio-surface border border-studio-border pl-3.5 pr-10 py-2 text-sm text-studio-text placeholder:text-studio-muted/65 focus:outline-none focus:border-studio-accent disabled:opacity-50"
            />
            {customStyle && !disabled && (
              <button
                type="button"
                onClick={() => onCustomStyleChange('')}
                aria-label="Clear custom style"
                className="absolute right-1.5 top-1/2 -translate-y-1/2 w-9 h-9 rounded-lg flex items-center justify-center text-studio-muted hover:text-studio-text"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
        {/* Human Realism Toggle */}
        <div className="flex items-center justify-between gap-3 pt-3 border-t border-studio-border/70">
          <div className="min-w-0">
            <p className="font-display text-xs font-semibold text-studio-text">
              {isRoboticVoice ? 'Robotic Voice Processor' : 'Human Realism'}
            </p>
            <p className="text-[11px] text-studio-muted mt-0.5 leading-relaxed">
              {isRoboticVoice
                ? 'Active for this robotic pack — metallic resonance and synthetic cadence applied (human breaths & chuckles paused).'
                : 'AI automatically analyzes your script and inserts natural chuckles, sighs, breaths, gasps, and pauses where they fit best.'}
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={isRoboticVoice ? false : humanRealism}
            aria-label="Toggle Human Realism vocal cues"
            disabled={disabled || isRoboticVoice}
            onClick={() => onHumanRealismChange(!humanRealism)}
            className={`w-11 h-6 rounded-full p-0.5 transition-colors shrink-0 disabled:opacity-45 focus-visible:outline-2 focus-visible:outline-studio-accent ${
              !isRoboticVoice && humanRealism ? 'bg-studio-accent' : 'bg-studio-border'
            }`}
          >
            <span
              className={`block w-5 h-5 rounded-full bg-white shadow-xs transition-transform ${
                !isRoboticVoice && humanRealism ? 'translate-x-5' : 'translate-x-0'
              }`}
            />
          </button>
        </div>
      </section>
    </>
  );
};
