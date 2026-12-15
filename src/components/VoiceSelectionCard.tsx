import React from 'react';
import { Bot, ChevronRight, Loader2, Play, Square } from 'lucide-react';
import {
  FEATURED_VOICE_NAMES,
  getVoiceByName,
  type StudioVoice,
  type VoiceCategory,
} from '../data/studioCatalog';

interface VoiceSelectionCardProps {
  selectedVoiceName: string;
  onSelectVoice: (voiceName: string) => void;
  onOpenBrowser: () => void;
  previewingVoice: string | null;
  loadingPreviewVoice: string | null;
  onTogglePreview: (voice: StudioVoice) => void;
  disabled?: boolean;
}

export function getVoiceAvatarClasses(category: VoiceCategory): string {
  switch (category) {
    case 'Feminine':
      return 'bg-studio-accent-soft text-studio-accent border-studio-accent/25';
    case 'Masculine':
      return 'bg-studio-warm-soft text-studio-warm border-studio-warm/25';
    case 'Neutral & Distinctive':
      return 'bg-studio-surface text-studio-text border-studio-border';
    case 'Robotic':
      return 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 border-emerald-500/30';
  }
}

export const VoiceSelectionCard: React.FC<VoiceSelectionCardProps> = ({
  selectedVoiceName,
  onSelectVoice,
  onOpenBrowser,
  previewingVoice,
  loadingPreviewVoice,
  onTogglePreview,
  disabled = false,
}) => {
  const voice = getVoiceByName(selectedVoiceName);
  const isPlayingThis = previewingVoice === voice.name;
  const isLoadingThis = loadingPreviewVoice === voice.name;

  return (
    <section
      aria-label="Voice Selection"
      className="bg-studio-card border border-studio-border rounded-2xl p-4 sm:p-5 space-y-4"
    >
      {/* Header Row */}
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-display text-sm font-semibold text-studio-text">Voice</h2>
        <button
          type="button"
          onClick={onOpenBrowser}
          disabled={disabled}
          className="min-h-[36px] px-2.5 -mr-2 rounded-lg text-xs font-semibold text-studio-accent hover:bg-studio-accent-soft flex items-center gap-1 transition-colors whitespace-nowrap disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-studio-accent"
        >
          <span>Browse Voices</span>
          <ChevronRight className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Selected Voice Summary */}
      <div className="flex items-center gap-3.5 p-3 rounded-xl bg-studio-surface border border-studio-border/80">
        <div
          className={`w-11 h-11 rounded-xl border flex items-center justify-center font-display text-base font-bold shrink-0 ${getVoiceAvatarClasses(voice.category)}`}
          aria-hidden="true"
        >
          {voice.category === 'Robotic' ? (
            <Bot className="w-5 h-5" />
          ) : (
            voice.name.charAt(0)
          )}
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex items-baseline gap-2 min-w-0">
            <span className="font-display text-sm font-semibold text-studio-text truncate">
              {voice.name}
            </span>
            <span className="text-[11px] font-medium text-studio-muted whitespace-nowrap">
              {voice.voiceGender
                ? `${voice.categoryLabel ?? voice.category} · ${voice.voiceGender}`
                : (voice.categoryLabel ?? voice.category)}
            </span>
          </div>
          <p className="text-xs text-studio-muted truncate mt-0.5">
            {voice.characteristics}
          </p>
        </div>

        <button
          type="button"
          onClick={() => onTogglePreview(voice)}
          disabled={disabled}
          aria-label={
            isPlayingThis ? `Stop ${voice.name} preview` : `Preview ${voice.name} voice`
          }
          title={isPlayingThis ? 'Stop preview' : 'Preview voice'}
          className={`min-w-[44px] min-h-[44px] px-3 rounded-xl flex items-center justify-center gap-1.5 text-xs font-semibold transition-colors shrink-0 disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-studio-accent ${
            isPlayingThis
              ? 'bg-studio-warm text-studio-on-accent'
              : 'bg-studio-card border border-studio-border text-studio-text hover:border-studio-accent hover:text-studio-accent'
          }`}
        >
          {isLoadingThis ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : isPlayingThis ? (
            <Square className="w-3.5 h-3.5 fill-current" />
          ) : (
            <Play className="w-3.5 h-3.5 fill-current translate-x-0.5" />
          )}
          <span className="hidden sm:inline">
            {isLoadingThis ? 'Loading' : isPlayingThis ? 'Stop' : 'Preview'}
          </span>
        </button>
      </div>

      {/* 6 Featured Voice Quick-Pick Chips */}
      <div
        className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5 -mx-1 px-1"
        role="group"
        aria-label="Featured voices"
      >
        {FEATURED_VOICE_NAMES.map((name) => {
          const isSelected = name === selectedVoiceName;
          const isRoboticChip = getVoiceByName(name).category === 'Robotic';
          return (
            <button
              key={name}
              type="button"
              disabled={disabled}
              onClick={() => onSelectVoice(name)}
              aria-pressed={isSelected}
              className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-medium border transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-studio-accent ${
                isSelected
                  ? 'bg-studio-accent text-studio-on-accent border-studio-accent font-semibold'
                  : 'bg-studio-surface text-studio-text border-studio-border hover:bg-studio-surface-hover'
              }`}
            >
              {isRoboticChip && <Bot className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />}
              <span>{name}</span>
            </button>
          );
        })}
      </div>
    </section>
  );
};
