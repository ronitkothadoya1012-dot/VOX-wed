import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  AudioLines,
  History,
  Loader2,
  Moon,
  Settings,
  Sun,
  X,
} from 'lucide-react';
import {
  DEFAULT_SPEAKING_STYLE,
  SPEAKING_STYLE_PRESETS,
  getLanguageByCode,
  getVoiceByName,
  type StudioVoice,
} from './data/studioCatalog';
import {
  clearMemoryVoicePreviewCache,
  fetchServerQuota,
  getOrSynthesizeVoicePreview,
  synthesizeScript,
  type QuotaChunkEvent,
  type SynthesisProgress,
} from './lib/audioEngine';
import {
  applyQuotaExhaustion,
  applyQuotaSuccess,
  autoReconcileQuota,
  getPacificDateKey,
  loadDailyQuotaState,
  setQuotaTier,
  type DailyQuotaState,
} from './lib/quotaTracker';
import {
  DEFAULT_STUDIO_PRESETS,
  addHistoryItem,
  clearAllHistory,
  clearVoicePreviewCache,
  deleteHistoryItem,
  getAllHistory,
  getCachedVoicePreviewCount,
  getCachedVoicePreviewTimestamps,
  loadStudioDraft,
  loadStudioPresets,
  loadStudioSettings,
  saveStudioDraft,
  saveStudioPresets,
  saveStudioSettings,
  type HistoryItem,
  type StudioPreset,
  type StudioSettings,
} from './lib/storage';
import { useStudioTheme } from './hooks/useStudioTheme';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import { VoxLogo } from './components/VoxLogo';
import { OfflineIndicator, PWAInstallButton } from './components/PWAInstallButton';
import { ScriptEditorCard } from './components/ScriptEditorCard';
import { ScriptAssistSheet } from './components/ScriptAssistSheet';
import { PresetsCard } from './components/PresetsCard';
import { VoiceSelectionCard } from './components/VoiceSelectionCard';
import { VoiceBrowserSheet } from './components/VoiceBrowserSheet';
import { LanguageStyleControls } from './components/LanguageStyleControls';
import { DailyQuotaCard } from './components/DailyQuotaCard';
import {
  AudioPlayerCard,
  type ActiveAudioTrack,
} from './components/AudioPlayerCard';
import { HistorySheet } from './components/HistorySheet';
import { SettingsSheet } from './components/SettingsSheet';

export default function App() {
  const { preference: themePreference, isDark, setPreference, toggleLightDark } =
    useStudioTheme();
  const isOnline = useOnlineStatus();

  // Studio draft state (restored from localStorage)
  const initialDraft = useRef(loadStudioDraft());
  const [script, setScript] = useState<string>(initialDraft.current.script ?? '');
  const [voiceName, setVoiceName] = useState<string>(
    initialDraft.current.voiceName ?? 'Kore'
  );
  const [languageCode, setLanguageCode] = useState<string | null>(
    initialDraft.current.languageCode ?? null
  );
  const [stylePreset, setStylePreset] = useState<string>(
    initialDraft.current.stylePreset ?? DEFAULT_SPEAKING_STYLE
  );
  const [customStyle, setCustomStyle] = useState<string>(
    initialDraft.current.customStyle ?? ''
  );

  // Studio settings & custom presets
  const [settings, setSettings] = useState<StudioSettings>(() =>
    loadStudioSettings()
  );
  const [presets, setPresets] = useState<StudioPreset[]>(() =>
    loadStudioPresets()
  );

  // Sheets / modals
  const [scriptAssistOpen, setScriptAssistOpen] = useState(false);
  const [voiceBrowserOpen, setVoiceBrowserOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);

  // Synthesis state
  const [isGenerating, setIsGenerating] = useState(false);
  const [progress, setProgress] = useState<SynthesisProgress | null>(null);
  const [synthError, setSynthError] = useState<string | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  // Active audio player state
  const [activeTrack, setActiveTrack] = useState<ActiveAudioTrack | null>(null);
  const [autoPlayTrigger, setAutoPlayTrigger] = useState(0);

  // History, voice cache, and daily quota state
  const [historyItems, setHistoryItems] = useState<HistoryItem[]>([]);
  const [previewCacheCount, setPreviewCacheCount] = useState(0);
  const [dailyQuota, setDailyQuota] = useState<DailyQuotaState>(() =>
    loadDailyQuotaState()
  );

  // Voice preview playback state
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);
  const previewUrlRef = useRef<string | null>(null);
  const previewAbortRef = useRef<AbortController | null>(null);
  const [previewingVoice, setPreviewingVoice] = useState<string | null>(null);
  const [loadingPreviewVoice, setLoadingPreviewVoice] = useState<string | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);

  const handleQuotaEvent = useCallback((event: QuotaChunkEvent) => {
    setDailyQuota((prev) => {
      if (event.type === 'success' && event.modelUsed) {
        return applyQuotaSuccess(
          prev,
          event.modelUsed,
          event.textSynthesized ?? '',
          event.exhaustedModels,
          event.serverQuota
        );
      }
      if (event.exhaustedModels && event.exhaustedModels.length > 0) {
        return applyQuotaExhaustion(
          prev,
          event.exhaustedModels,
          event.serverQuota
        );
      }
      if (event.serverQuota) {
        return autoReconcileQuota(prev, { serverQuota: event.serverQuota });
      }
      return prev;
    });
  }, []);

  const handleChangeQuotaTier = useCallback((tier: 'free' | 'paid') => {
    setDailyQuota((prev) => setQuotaTier(prev, tier));
  }, []);

  // Load persisted history, cached voice previews, and live server quota on mount
  useEffect(() => {
    let active = true;
    void (async () => {
      const [items, count, previewTimestamps, serverQuota] = await Promise.all([
        getAllHistory(),
        getCachedVoicePreviewCount(),
        getCachedVoicePreviewTimestamps(),
        fetchServerQuota(),
      ]);
      if (!active) return;
      setHistoryItems(items);
      setPreviewCacheCount(count);
      setDailyQuota((prev) =>
        autoReconcileQuota(prev, {
          serverQuota,
          historyItems: items,
          previewTimestamps,
        })
      );
    })();

    // Auto-refresh quota when tab regains focus or rolls past midnight Pacific Time
    const syncLiveQuota = () => {
      void fetchServerQuota().then((serverQuota) => {
        if (!active) return;
        setDailyQuota((prev) =>
          autoReconcileQuota(prev, { serverQuota })
        );
      });
    };

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        syncLiveQuota();
      }
    };

    const rolloverInterval = window.setInterval(() => {
      setDailyQuota((prev) => {
        if (prev.pacificDate !== getPacificDateKey()) {
          syncLiveQuota();
          return autoReconcileQuota(prev, {});
        }
        return prev;
      });
    }, 60_000);

    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      active = false;
      window.clearInterval(rolloverInterval);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  // Debounced draft persistence
  useEffect(() => {
    const timer = window.setTimeout(() => {
      saveStudioDraft({
        script,
        voiceName,
        languageCode,
        stylePreset,
        customStyle,
      });
    }, 350);
    return () => window.clearTimeout(timer);
  }, [script, voiceName, languageCode, stylePreset, customStyle]);

  // Clean up audio & abort controllers on unmount
  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
      previewAbortRef.current?.abort();
      if (previewAudioRef.current) {
        previewAudioRef.current.pause();
      }
      if (previewUrlRef.current) {
        URL.revokeObjectURL(previewUrlRef.current);
      }
    };
  }, []);

  const stopVoicePreview = useCallback(() => {
    previewAbortRef.current?.abort();
    previewAbortRef.current = null;
    if (previewAudioRef.current) {
      previewAudioRef.current.pause();
      previewAudioRef.current.currentTime = 0;
    }
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = null;
    }
    setPreviewingVoice(null);
    setLoadingPreviewVoice(null);
  }, []);

  const handleToggleVoicePreview = useCallback(
    async (voice: StudioVoice) => {
      setPreviewError(null);

      // Clicking the currently playing/loading voice stops it
      if (previewingVoice === voice.name || loadingPreviewVoice === voice.name) {
        stopVoicePreview();
        return;
      }

      stopVoicePreview();

      const controller = new AbortController();
      previewAbortRef.current = controller;
      setLoadingPreviewVoice(voice.name);

      try {
        const wavBlob = await getOrSynthesizeVoicePreview(
          voice.name,
          voice.sampleLine,
          controller.signal,
          handleQuotaEvent
        );

        if (controller.signal.aborted) return;

        const count = await getCachedVoicePreviewCount();
        setPreviewCacheCount(count);

        const url = URL.createObjectURL(wavBlob);
        previewUrlRef.current = url;

        const audio = new Audio(url);
        previewAudioRef.current = audio;

        audio.onended = () => {
          setPreviewingVoice((cur) => (cur === voice.name ? null : cur));
        };
        audio.onerror = () => {
          setPreviewingVoice(null);
          setPreviewError(`Could not play preview for ${voice.name}.`);
        };

        setLoadingPreviewVoice(null);
        setPreviewingVoice(voice.name);
        await audio.play();
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return;
        }
        setLoadingPreviewVoice(null);
        setPreviewingVoice(null);
        const msg =
          err instanceof Error
            ? err.message
            : 'Unable to load voice preview right now.';
        setPreviewError(msg);
      }
    },
    [previewingVoice, loadingPreviewVoice, stopVoicePreview, handleQuotaEvent]
  );

  const handleGenerate = useCallback(async () => {
    const trimmed = script.trim();
    const spokenOnly = trimmed
      .replace(/<\/?(?:chuckle|laugh|sigh|breath|gasp|cough|giggle|short pause|long pause)>/gi, ' ')
      .replace(/[^\p{L}\p{N}]+/gu, '');
    if (!trimmed || !spokenOnly) {
      setSynthError('Enter some spoken words in your script before generating speech.');
      return;
    }

    if (!isOnline) {
      setSynthError(
        'You appear to be offline. Reconnect to synthesize new speech, or replay saved audio from History.'
      );
      return;
    }

    stopVoicePreview();
    setSynthError(null);
    setIsGenerating(true);
    setProgress({ currentChunk: 1, totalChunks: 1 });

    const controller = new AbortController();
    abortControllerRef.current = controller;

    try {
      const result = await synthesizeScript({
        script: trimmed,
        voiceName,
        languageCode,
        stylePreset,
        customStyle,
        modelPreference: settings.modelPreference,
        humanRealism: settings.humanRealism,
        signal: controller.signal,
        onProgress: (p) => setProgress(p),
        onQuotaEvent: handleQuotaEvent,
      });

      const language = getLanguageByCode(languageCode);
      const id =
        typeof crypto !== 'undefined' && 'randomUUID' in crypto
          ? crypto.randomUUID()
          : `vox-${Date.now()}`;
      const createdAt = Date.now();

      const track: ActiveAudioTrack = {
        id,
        wavBlob: result.wavBlob,
        peaks: result.peaks,
        durationSec: result.durationSec,
        voiceName,
        languageLabel: language.label,
        styleLabel: result.displayStyle,
        chunkCount: result.chunkCount,
        createdAt,
      };

      setActiveTrack(track);
      if (settings.autoPlay) {
        setAutoPlayTrigger((n) => n + 1);
      }

      const historyEntry: HistoryItem = {
        id,
        createdAt,
        text: trimmed,
        voiceName,
        languageCode,
        languageLabel: language.label,
        styleLabel: result.displayStyle,
        customStyle: customStyle.trim(),
        durationSec: result.durationSec,
        modelUsed: result.modelUsed,
        chunkCount: result.chunkCount,
        wavBlob: result.wavBlob,
        peaks: result.peaks,
      };

      await addHistoryItem(historyEntry);
      const updated = await getAllHistory();
      setHistoryItems(updated);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        // User cancelled cleanly
        return;
      }
      const message =
        err instanceof Error
          ? err.message
          : 'Speech synthesis failed. Please try again.';
      setSynthError(message);
    } finally {
      abortControllerRef.current = null;
      setIsGenerating(false);
      setProgress(null);
    }
  }, [
    script,
    isOnline,
    stopVoicePreview,
    voiceName,
    languageCode,
    stylePreset,
    customStyle,
    settings.modelPreference,
    settings.humanRealism,
    settings.autoPlay,
    handleQuotaEvent,
  ]);

  const handleCancelGeneration = useCallback(() => {
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    setIsGenerating(false);
    setProgress(null);
  }, []);

  // Keyboard shortcut: Cmd/Ctrl + Enter to generate
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && !isGenerating && script.trim()) {
        e.preventDefault();
        void handleGenerate();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleGenerate, isGenerating, script]);

  const handleUpdateSettings = (next: StudioSettings) => {
    setSettings(next);
    saveStudioSettings(next);
  };

  const handlePlayHistoryItem = (item: HistoryItem) => {
    stopVoicePreview();
    setActiveTrack({
      id: item.id,
      wavBlob: item.wavBlob,
      peaks: item.peaks,
      durationSec: item.durationSec,
      voiceName: item.voiceName,
      languageLabel: item.languageLabel,
      styleLabel: item.styleLabel,
      chunkCount: item.chunkCount,
      createdAt: item.createdAt,
    });
    setAutoPlayTrigger((n) => n + 1);
  };

  const handleRestoreHistoryScript = (item: HistoryItem) => {
    setScript(item.text);
    setVoiceName(item.voiceName);
    setLanguageCode(item.languageCode);
    setCustomStyle(item.customStyle);
    const isKnownPreset = (SPEAKING_STYLE_PRESETS as readonly string[]).includes(
      item.styleLabel
    );
    setStylePreset(
      !item.customStyle && isKnownPreset ? item.styleLabel : DEFAULT_SPEAKING_STYLE
    );
    setSynthError(null);
  };

  const handleDeleteHistoryItem = async (id: string) => {
    await deleteHistoryItem(id);
    setHistoryItems((prev) => prev.filter((item) => item.id !== id));
    if (activeTrack?.id === id) {
      setActiveTrack(null);
    }
  };

  const handleClearHistory = async () => {
    await clearAllHistory();
    setHistoryItems([]);
  };

  const handleClearPreviewCache = async () => {
    stopVoicePreview();
    clearMemoryVoicePreviewCache();
    await clearVoicePreviewCache();
    setPreviewCacheCount(0);
  };

  const handleApplyPreset = useCallback((preset: StudioPreset) => {
    setVoiceName(preset.voiceName);
    setLanguageCode(preset.languageCode);
    setStylePreset(preset.stylePreset);
    setCustomStyle(preset.customStyle);
    setSynthError(null);
  }, []);

  const handleSavePreset = useCallback(
    (name: string) => {
      const id =
        typeof crypto !== 'undefined' && 'randomUUID' in crypto
          ? crypto.randomUUID()
          : `preset-${Date.now()}`;
      const newPreset: StudioPreset = {
        id,
        name,
        voiceName,
        languageCode,
        stylePreset,
        customStyle: customStyle.trim(),
        createdAt: Date.now(),
      };
      setPresets((prev) => {
        const next = [newPreset, ...prev.filter((p) => p.name.toLowerCase() !== name.toLowerCase())];
        saveStudioPresets(next);
        return next;
      });
    },
    [voiceName, languageCode, stylePreset, customStyle]
  );

  const handleDeletePreset = useCallback((id: string) => {
    setPresets((prev) => {
      const next = prev.filter((p) => p.id !== id);
      saveStudioPresets(next);
      return next;
    });
  }, []);

  const handleRestoreDefaultPresets = useCallback(() => {
    setPresets((prev) => {
      const existingIds = new Set(prev.map((p) => p.id));
      const missing = DEFAULT_STUDIO_PRESETS.filter((d) => !existingIds.has(d.id));
      const next = [...prev, ...missing];
      saveStudioPresets(next);
      return next;
    });
  }, []);

  const handleApplyAssistedScript = useCallback(
    (nextScript: string, nextLangCode?: string | null) => {
      setScript(nextScript);
      if (nextLangCode !== undefined) {
        setLanguageCode(nextLangCode);
      }
      setSynthError(null);
    },
    []
  );

  const progressPct =
    progress && progress.totalChunks > 0
      ? Math.round(((progress.currentChunk - 0.35) / progress.totalChunks) * 100)
      : 20;

  return (
    <div className="min-h-dvh flex flex-col bg-studio-bg text-studio-text">
      {/* Compact Studio Top Bar (56px height) */}
      <header className="sticky top-0 z-30 h-14 bg-studio-bg/92 backdrop-blur-md border-b border-studio-border">
        <div className="max-w-[1120px] h-full mx-auto px-4 sm:px-6 flex items-center justify-between gap-4">
          <VoxLogo />

          <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
            <PWAInstallButton variant="header" />

            <button
              type="button"
              onClick={() => setHistoryOpen(true)}
              aria-label={`Open History (${historyItems.length} saved)`}
              title="History"
              className="relative min-w-[44px] min-h-[44px] rounded-xl text-studio-muted hover:text-studio-text hover:bg-studio-surface flex items-center justify-center transition-colors focus-visible:outline-2 focus-visible:outline-studio-accent"
            >
              <History className="w-[19px] h-[19px]" />
              {historyItems.length > 0 && (
                <span className="absolute top-2 right-1.5 min-w-[16px] h-4 px-1 rounded-full bg-studio-accent text-studio-on-accent font-mono text-[10px] font-semibold leading-4 text-center tabular-nums">
                  {historyItems.length > 99 ? '99' : historyItems.length}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={toggleLightDark}
              aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
              title={isDark ? 'Light theme' : 'Dark theme'}
              className="min-w-[44px] min-h-[44px] rounded-xl text-studio-muted hover:text-studio-text hover:bg-studio-surface flex items-center justify-center transition-colors focus-visible:outline-2 focus-visible:outline-studio-accent"
            >
              {isDark ? (
                <Sun className="w-[19px] h-[19px]" />
              ) : (
                <Moon className="w-[19px] h-[19px]" />
              )}
            </button>

            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              aria-label="Open Studio Settings"
              title="Settings"
              className="min-w-[44px] min-h-[44px] -mr-1.5 rounded-xl text-studio-muted hover:text-studio-text hover:bg-studio-surface flex items-center justify-center transition-colors focus-visible:outline-2 focus-visible:outline-studio-accent"
            >
              <Settings className="w-[19px] h-[19px]" />
            </button>
          </div>
        </div>
      </header>

      {/* Main Studio Workspace */}
      <main className="flex-1 w-full max-w-[1120px] mx-auto px-4 sm:px-6 py-4 sm:py-6 pb-10">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5 items-stretch">
          {/* Left Column: Script Editor */}
          <div className="lg:col-span-7 flex flex-col">
            <ScriptEditorCard
              value={script}
              onChange={(val) => {
                setScript(val);
                if (synthError) setSynthError(null);
              }}
              onSelectSampleLanguage={(code) => setLanguageCode(code)}
              onOpenAiAssist={() => setScriptAssistOpen(true)}
              humanRealism={settings.humanRealism}
              isRoboticVoice={Boolean(getVoiceByName(voiceName).robotDspProfile)}
              styleHint={customStyle.trim() || stylePreset}
              disabled={isGenerating}
            />
          </div>

          {/* Right Column: Presets, Voice, Language, Style, Generate, Audio Player */}
          <div className="lg:col-span-5 flex flex-col gap-4">
            <PresetsCard
              presets={presets}
              currentVoiceName={voiceName}
              currentLanguageCode={languageCode}
              currentStylePreset={stylePreset}
              currentCustomStyle={customStyle}
              onApplyPreset={handleApplyPreset}
              onSavePreset={handleSavePreset}
              onDeletePreset={handleDeletePreset}
              onRestoreDefaultPresets={handleRestoreDefaultPresets}
              disabled={isGenerating}
            />

            <VoiceSelectionCard
              selectedVoiceName={voiceName}
              onSelectVoice={(name) => setVoiceName(name)}
              onOpenBrowser={() => {
                setPreviewError(null);
                setVoiceBrowserOpen(true);
              }}
              previewingVoice={previewingVoice}
              loadingPreviewVoice={loadingPreviewVoice}
              onTogglePreview={(voice) => void handleToggleVoicePreview(voice)}
              disabled={isGenerating}
            />

            {previewError && !voiceBrowserOpen && (
              <div
                role="alert"
                className="flex items-start justify-between gap-2.5 px-3.5 py-2.5 rounded-xl bg-studio-card border border-studio-warm/50 text-xs text-studio-text"
              >
                <div className="flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 text-studio-warm shrink-0 mt-0.5" />
                  <span>{previewError}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setPreviewError(null)}
                  aria-label="Dismiss preview error"
                  className="text-studio-muted hover:text-studio-text"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            <LanguageStyleControls
              languageCode={languageCode}
              onLanguageChange={setLanguageCode}
              stylePreset={stylePreset}
              onStylePresetChange={setStylePreset}
              customStyle={customStyle}
              onCustomStyleChange={setCustomStyle}
              humanRealism={settings.humanRealism}
              onHumanRealismChange={(enabled) =>
                handleUpdateSettings({ ...settings, humanRealism: enabled })
              }
              isRoboticVoice={Boolean(getVoiceByName(voiceName).robotDspProfile)}
              disabled={isGenerating}
            />

            {/* Generate Speech CTA & Multi-chunk Progress */}
            <section
              aria-label="Speech Generation Controls"
              className="space-y-2.5"
            >
              {isGenerating ? (
                <div className="bg-studio-card border border-studio-border rounded-2xl p-4 space-y-3">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Loader2 className="w-4 h-4 text-studio-accent animate-spin shrink-0" />
                      <span className="text-sm font-medium text-studio-text truncate">
                        {progress && progress.totalChunks > 1
                          ? `Synthesizing part ${progress.currentChunk} of ${progress.totalChunks}...`
                          : 'Synthesizing studio speech...'}
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={handleCancelGeneration}
                      className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-studio-surface hover:bg-studio-surface-hover border border-studio-border text-xs font-semibold text-studio-text hover:text-studio-warm transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-studio-accent"
                    >
                      Cancel
                    </button>
                  </div>

                  {/* Subtle studio progress bar */}
                  <div className="h-1.5 w-full rounded-full bg-studio-surface overflow-hidden">
                    <div
                      style={{ width: `${Math.max(12, Math.min(96, progressPct))}%` }}
                      className="h-full rounded-full bg-studio-accent transition-all duration-300"
                    />
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => void handleGenerate()}
                  disabled={!script.trim()}
                  className="w-full min-h-[52px] px-5 py-3 rounded-2xl bg-studio-accent hover:bg-studio-accent-hover text-studio-on-accent font-display text-[15px] font-semibold flex items-center justify-center gap-2.5 shadow-sm active:scale-[0.99] transition-all disabled:opacity-45 disabled:cursor-not-allowed disabled:active:scale-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-studio-accent"
                >
                  <AudioLines className="w-[18px] h-[18px]" />
                  <span>Generate Speech</span>
                </button>
              )}

              {synthError && (
                <div
                  role="alert"
                  className="flex items-start justify-between gap-2.5 px-4 py-3 rounded-xl bg-studio-card border border-studio-warm/60 text-xs text-studio-text leading-relaxed"
                >
                  <div className="flex items-start gap-2.5">
                    <AlertCircle className="w-4 h-4 text-studio-warm shrink-0 mt-0.5" />
                    <span>{synthError}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSynthError(null)}
                    aria-label="Dismiss error"
                    className="text-studio-muted hover:text-studio-text shrink-0"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              )}
            </section>

            {/* Studio Audio Player */}
            <AudioPlayerCard
              track={activeTrack}
              defaultSpeed={settings.defaultSpeed}
              autoPlayTrigger={autoPlayTrigger}
              onStopPreview={stopVoicePreview}
            />

            {/* Daily Quota Tracker (Flash Lite & Flash) */}
            <DailyQuotaCard
              quota={dailyQuota}
              activeModelPreference={
                settings.humanRealism ? 'expressive' : settings.modelPreference
              }
              onChangeTier={handleChangeQuotaTier}
            />
          </div>
        </div>
      </main>

      {/* Bottom Sheet / Modal: AI Script Writer & Translator */}
      <ScriptAssistSheet
        open={scriptAssistOpen}
        onClose={() => setScriptAssistOpen(false)}
        currentScript={script}
        currentLanguageCode={languageCode}
        onApplyScript={handleApplyAssistedScript}
      />

      {/* Bottom Sheet / Modal: 30-Voice Browser */}
      <VoiceBrowserSheet
        open={voiceBrowserOpen}
        onClose={() => setVoiceBrowserOpen(false)}
        selectedVoiceName={voiceName}
        onSelectVoice={(name) => setVoiceName(name)}
        previewingVoice={previewingVoice}
        loadingPreviewVoice={loadingPreviewVoice}
        previewError={previewError}
        onTogglePreview={(voice) => void handleToggleVoicePreview(voice)}
      />

      {/* Bottom Sheet / Modal: History */}
      <HistorySheet
        open={historyOpen}
        onClose={() => setHistoryOpen(false)}
        items={historyItems}
        activeTrackId={activeTrack?.id ?? null}
        onPlayItem={handlePlayHistoryItem}
        onRestoreScript={handleRestoreHistoryScript}
        onDeleteItem={(id) => void handleDeleteHistoryItem(id)}
        onClearAll={() => void handleClearHistory()}
      />

      {/* Bottom Sheet / Modal: Settings */}
      <SettingsSheet
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        themePreference={themePreference}
        onThemeChange={setPreference}
        settings={settings}
        onSettingsChange={handleUpdateSettings}
        historyCount={historyItems.length}
        previewCacheCount={previewCacheCount}
        onClearPreviewCache={() => void handleClearPreviewCache()}
        onClearHistory={() => void handleClearHistory()}
      />

      {/* Offline Status Banner */}
      <OfflineIndicator />
    </div>
  );
}
