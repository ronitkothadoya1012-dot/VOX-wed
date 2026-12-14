import React, { useState } from 'react';
import { Bookmark, Check, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { getLanguageByCode } from '../data/studioCatalog';
import { DEFAULT_STUDIO_PRESETS, type StudioPreset } from '../lib/storage';
import { StudioSheet } from './StudioSheet';

interface PresetsCardProps {
  presets: StudioPreset[];
  currentVoiceName: string;
  currentLanguageCode: string | null;
  currentStylePreset: string;
  currentCustomStyle: string;
  onApplyPreset: (preset: StudioPreset) => void;
  onSavePreset: (name: string) => void;
  onDeletePreset: (id: string) => void;
  onRestoreDefaultPresets: () => void;
  disabled?: boolean;
}

export const PresetsCard: React.FC<PresetsCardProps> = ({
  presets,
  currentVoiceName,
  currentLanguageCode,
  currentStylePreset,
  currentCustomStyle,
  onApplyPreset,
  onSavePreset,
  onDeletePreset,
  onRestoreDefaultPresets,
  disabled = false,
}) => {
  const [sheetOpen, setSheetOpen] = useState(false);
  const [presetName, setPresetName] = useState('');
  const [savedNotice, setSavedNotice] = useState(false);

  const normalizedCustom = currentCustomStyle.trim();
  const currentLang = getLanguageByCode(currentLanguageCode);

  const isPresetActive = (p: StudioPreset) =>
    p.voiceName === currentVoiceName &&
    (p.languageCode ?? null) === (currentLanguageCode ?? null) &&
    p.stylePreset === currentStylePreset &&
    p.customStyle.trim() === normalizedCustom;

  const handleSaveSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = presetName.trim();
    if (!trimmed) return;
    onSavePreset(trimmed.slice(0, 36));
    setPresetName('');
    setSavedNotice(true);
    window.setTimeout(() => setSavedNotice(false), 1800);
  };

  return (
    <>
      <section
        aria-label="Voice and Style Presets"
        className="bg-studio-card border border-studio-border rounded-2xl p-4 sm:p-5 space-y-3"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Bookmark className="w-4 h-4 text-studio-accent shrink-0" />
            <h2 className="font-display text-sm font-semibold text-studio-text whitespace-nowrap">
              Voice Presets
            </h2>
          </div>

          <button
            type="button"
            disabled={disabled}
            onClick={() => setSheetOpen(true)}
            className="min-h-[36px] px-2.5 -mr-2 rounded-lg text-xs font-semibold text-studio-accent hover:bg-studio-accent-soft flex items-center gap-1 transition-colors whitespace-nowrap disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-studio-accent"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Save / Manage</span>
          </button>
        </div>

        {presets.length === 0 ? (
          <div className="flex items-center justify-between gap-3 py-1 text-xs text-studio-muted">
            <span>No saved presets yet.</span>
            <button
              type="button"
              onClick={onRestoreDefaultPresets}
              className="text-studio-accent font-semibold hover:underline whitespace-nowrap"
            >
              Restore starters
            </button>
          </div>
        ) : (
          <div
            className="flex items-stretch gap-2 overflow-x-auto no-scrollbar pb-0.5 -mx-1 px-1"
            role="group"
            aria-label="Saved voice and style presets"
          >
            {presets.map((preset) => {
              const active = isPresetActive(preset);
              const styleSummary = preset.customStyle.trim()
                ? preset.customStyle.trim()
                : preset.stylePreset;

              return (
                <button
                  key={preset.id}
                  type="button"
                  disabled={disabled}
                  aria-pressed={active}
                  onClick={() => onApplyPreset(preset)}
                  className={`min-w-[138px] max-w-[180px] text-left px-3 py-2 rounded-xl border transition-colors shrink-0 disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-studio-accent ${
                    active
                      ? 'bg-studio-accent-soft/80 border-studio-accent'
                      : 'bg-studio-surface border-studio-border hover:bg-studio-surface-hover'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <span
                      className={`font-display text-xs font-semibold truncate ${
                        active ? 'text-studio-accent' : 'text-studio-text'
                      }`}
                    >
                      {preset.name}
                    </span>
                    {active && (
                      <Check className="w-3.5 h-3.5 text-studio-accent shrink-0" />
                    )}
                  </div>
                  <p className="text-[11px] text-studio-muted truncate mt-0.5">
                    {preset.voiceName} · {styleSummary}
                  </p>
                </button>
              );
            })}
          </div>
        )}
      </section>

      <StudioSheet
        open={sheetOpen}
        onClose={() => setSheetOpen(false)}
        title="Voice & Style Presets"
        subtitle="Save your current voice, language, and style for one-tap reuse"
        maxWidthClass="md:max-w-lg"
      >
        <div className="p-5 space-y-5 pb-safe">
          {/* Save Current Setup Form */}
          <form
            onSubmit={handleSaveSubmit}
            className="p-4 rounded-xl bg-studio-surface border border-studio-border space-y-3"
          >
            <div className="space-y-1">
              <h3 className="font-display text-xs font-semibold text-studio-text">
                Save Current Studio Setup
              </h3>
              <p className="text-[11px] text-studio-muted leading-relaxed">
                <span className="text-studio-text font-medium">{currentVoiceName}</span>
                <span aria-hidden="true" className="mx-1.5">·</span>
                <span>{currentLang.label}</span>
                <span aria-hidden="true" className="mx-1.5">·</span>
                <span>{normalizedCustom || currentStylePreset}</span>
              </p>
            </div>

            <div className="flex items-center gap-2">
              <input
                type="text"
                value={presetName}
                onChange={(e) => setPresetName(e.target.value.slice(0, 36))}
                placeholder='e.g. "Science Fair" or "Podcast Host"'
                aria-label="New preset name"
                className="flex-1 min-h-[42px] px-3 rounded-xl bg-studio-card border border-studio-border text-sm text-studio-text placeholder:text-studio-muted/65 focus:outline-none focus:border-studio-accent"
              />
              <button
                type="submit"
                disabled={!presetName.trim()}
                className="min-h-[42px] px-4 rounded-xl bg-studio-accent hover:bg-studio-accent-hover text-studio-on-accent text-xs font-semibold flex items-center gap-1.5 transition-colors disabled:opacity-40 whitespace-nowrap shrink-0"
              >
                {savedNotice ? (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    <span>Saved</span>
                  </>
                ) : (
                  <>
                    <Plus className="w-3.5 h-3.5" />
                    <span>Save</span>
                  </>
                )}
              </button>
            </div>
          </form>

          {/* Saved Presets List */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display text-xs font-semibold text-studio-muted">
                Saved Presets ({presets.length})
              </h3>
              {DEFAULT_STUDIO_PRESETS.some(
                (d) => !presets.some((p) => p.id === d.id)
              ) && (
                <button
                  type="button"
                  onClick={onRestoreDefaultPresets}
                  className="text-xs font-medium text-studio-accent hover:underline flex items-center gap-1"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Restore starters</span>
                </button>
              )}
            </div>

            {presets.length === 0 ? (
              <p className="text-xs text-studio-muted py-4 text-center">
                Save a preset above to switch voices and styles in one tap.
              </p>
            ) : (
              <div className="space-y-2">
                {presets.map((preset) => {
                  const active = isPresetActive(preset);
                  const lang = getLanguageByCode(preset.languageCode);
                  return (
                    <div
                      key={preset.id}
                      className={`flex items-center justify-between gap-3 p-3 rounded-xl border transition-colors ${
                        active
                          ? 'bg-studio-accent-soft/60 border-studio-accent'
                          : 'bg-studio-surface border-studio-border'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          onApplyPreset(preset);
                          setSheetOpen(false);
                        }}
                        className="flex-1 min-w-0 text-left focus-visible:outline-2 focus-visible:outline-studio-accent rounded-lg"
                      >
                        <div className="flex items-center gap-2">
                          <span className="font-display text-sm font-semibold text-studio-text truncate">
                            {preset.name}
                          </span>
                          {active && (
                            <span className="text-[11px] font-semibold text-studio-accent">
                              Active
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-studio-muted truncate mt-0.5">
                          {preset.voiceName} · {lang.label} ·{' '}
                          {preset.customStyle.trim() || preset.stylePreset}
                        </p>
                      </button>

                      <button
                        type="button"
                        onClick={() => onDeletePreset(preset.id)}
                        aria-label={`Delete preset ${preset.name}`}
                        className="min-w-[38px] min-h-[38px] rounded-lg text-studio-muted hover:text-studio-warm hover:bg-studio-card flex items-center justify-center transition-colors shrink-0"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </StudioSheet>
    </>
  );
};
