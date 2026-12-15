import React, { useMemo, useState } from 'react';
import { Bot, Check, Loader2, Play, Search, Square, X } from 'lucide-react';
import {
  STUDIO_VOICES,
  type StudioVoice,
  type VoiceCategory,
} from '../data/studioCatalog';
import { StudioSheet } from './StudioSheet';
import { getVoiceAvatarClasses } from './VoiceSelectionCard';

type CategoryFilter = 'All' | VoiceCategory;

interface VoiceBrowserSheetProps {
  open: boolean;
  onClose: () => void;
  selectedVoiceName: string;
  onSelectVoice: (voiceName: string) => void;
  previewingVoice: string | null;
  loadingPreviewVoice: string | null;
  previewError: string | null;
  onTogglePreview: (voice: StudioVoice) => void;
}

const FILTERS: { id: CategoryFilter; label: string; count: number }[] = [
  { id: 'All', label: 'All', count: STUDIO_VOICES.length },
  {
    id: 'Robotic',
    label: 'Robotic',
    count: STUDIO_VOICES.filter((v) => v.category === 'Robotic').length,
  },
  {
    id: 'Feminine',
    label: 'Feminine',
    count: STUDIO_VOICES.filter((v) => v.category === 'Feminine').length,
  },
  {
    id: 'Masculine',
    label: 'Masculine',
    count: STUDIO_VOICES.filter((v) => v.category === 'Masculine').length,
  },
  {
    id: 'Neutral & Distinctive',
    label: 'Neutral',
    count: STUDIO_VOICES.filter((v) => v.category === 'Neutral & Distinctive').length,
  },
];

export const VoiceBrowserSheet: React.FC<VoiceBrowserSheetProps> = ({
  open,
  onClose,
  selectedVoiceName,
  onSelectVoice,
  previewingVoice,
  loadingPreviewVoice,
  previewError,
  onTogglePreview,
}) => {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<CategoryFilter>('All');

  const filteredVoices = useMemo(() => {
    const q = query.trim().toLowerCase();
    return STUDIO_VOICES.filter((voice) => {
      if (category !== 'All' && voice.category !== category) return false;
      if (!q) return true;
      return (
        voice.name.toLowerCase().includes(q) ||
        voice.characteristics.toLowerCase().includes(q) ||
        voice.category.toLowerCase().includes(q) ||
        (voice.categoryLabel?.toLowerCase().includes(q) ?? false) ||
        (voice.voiceGender?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [query, category]);

  const roboticCount = STUDIO_VOICES.filter((v) => v.category === 'Robotic').length;
  const humanCount = STUDIO_VOICES.length - roboticCount;

  return (
    <StudioSheet
      open={open}
      onClose={onClose}
      title="Voice Library"
      subtitle={`${humanCount} human + ${roboticCount} robotic & cyber-AI voices with cached instant preview`}
      maxWidthClass="md:max-w-2xl"
    >
      {/* Sticky Search & Category Filters */}
      <div className="sticky top-0 z-10 bg-studio-card/95 backdrop-blur-sm border-b border-studio-border px-5 py-3.5 space-y-3">
        <div className="relative">
          <Search
            className="w-4 h-4 text-studio-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search voice name, tone, or robot (e.g. ARIA, warm, mech)..."
            aria-label="Search voices"
            className="w-full min-h-[44px] pl-10 pr-10 rounded-xl bg-studio-surface border border-studio-border text-sm text-studio-text placeholder:text-studio-muted/70 focus:outline-none focus:border-studio-accent"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Clear search"
              className="absolute right-1.5 top-1/2 -translate-y-1/2 w-9 h-9 rounded-lg flex items-center justify-center text-studio-muted hover:text-studio-text"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Category Segmented Tabs */}
        <div
          className="flex items-center gap-1.5 overflow-x-auto no-scrollbar"
          role="tablist"
          aria-label="Filter voices by category"
        >
          {FILTERS.map((f) => {
            const active = category === f.id;
            return (
              <button
                key={f.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setCategory(f.id)}
                className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-medium transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 focus-visible:outline-2 focus-visible:outline-studio-accent ${
                  active
                    ? 'bg-studio-accent text-studio-on-accent font-semibold'
                    : 'bg-studio-surface text-studio-muted hover:text-studio-text hover:bg-studio-surface-hover'
                }`}
              >
                <span>{f.label}</span>
                <span
                  className={`font-mono text-[11px] tabular-nums ${
                    active ? 'opacity-85' : 'opacity-70'
                  }`}
                >
                  {f.count}
                </span>
              </button>
            );
          })}
        </div>

        {previewError && (
          <p role="alert" className="text-xs text-studio-warm">
            {previewError}
          </p>
        )}
      </div>

      {/* Voice List */}
      <div className="divide-y divide-studio-border/70 pb-safe">
        {filteredVoices.length === 0 ? (
          <div className="px-5 py-12 text-center space-y-2">
            <p className="text-sm font-medium text-studio-text">No matching voices</p>
            <p className="text-xs text-studio-muted">
              Try searching a different characteristic or switch to All voices.
            </p>
          </div>
        ) : (
          filteredVoices.map((voice) => {
            const isSelected = voice.name === selectedVoiceName;
            const isPlaying = previewingVoice === voice.name;
            const isLoading = loadingPreviewVoice === voice.name;

            return (
              <div
                key={voice.name}
                className={`flex items-center gap-3 px-5 py-3 transition-colors ${
                  isSelected ? 'bg-studio-accent-soft/60' : 'hover:bg-studio-surface/50'
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    onSelectVoice(voice.name);
                    onClose();
                  }}
                  className="flex-1 min-w-0 flex items-center gap-3.5 text-left min-h-[48px] focus-visible:outline-2 focus-visible:outline-studio-accent rounded-lg"
                >
                  <div
                    className={`w-10 h-10 rounded-xl border flex items-center justify-center font-display text-sm font-bold shrink-0 ${getVoiceAvatarClasses(voice.category)}`}
                    aria-hidden="true"
                  >
                    {voice.category === 'Robotic' ? (
                      <Bot className="w-4 h-4" />
                    ) : (
                      voice.name.charAt(0)
                    )}
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-display text-sm font-semibold text-studio-text truncate">
                        {voice.name}
                      </span>
                      <span className="text-[11px] text-studio-muted whitespace-nowrap">
                        {voice.voiceGender
                          ? `${voice.categoryLabel ?? voice.category} · ${voice.voiceGender}`
                          : (voice.categoryLabel ?? voice.category)}
                      </span>
                      {isSelected && (
                        <Check className="w-3.5 h-3.5 text-studio-accent shrink-0" />
                      )}
                    </div>
                    <p className="text-xs text-studio-muted truncate mt-0.5">
                      {voice.characteristics}
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => onTogglePreview(voice)}
                  aria-label={
                    isPlaying ? `Stop ${voice.name} preview` : `Preview ${voice.name}`
                  }
                  className={`min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center shrink-0 transition-colors focus-visible:outline-2 focus-visible:outline-studio-accent ${
                    isPlaying
                      ? 'bg-studio-warm text-studio-on-accent'
                      : 'bg-studio-surface border border-studio-border text-studio-text hover:border-studio-accent hover:text-studio-accent'
                  }`}
                >
                  {isLoading ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : isPlaying ? (
                    <Square className="w-3.5 h-3.5 fill-current" />
                  ) : (
                    <Play className="w-3.5 h-3.5 fill-current translate-x-0.5" />
                  )}
                </button>
              </div>
            );
          })
        )}
      </div>
    </StudioSheet>
  );
};
