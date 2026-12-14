import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  ChevronDown,
  Languages,
  Loader2,
  PenLine,
  RefreshCw,
  Sparkles,
  Wand2,
} from 'lucide-react';
import { STUDIO_LANGUAGES } from '../data/studioCatalog';
import { estimateReadingSeconds, formatEstimatedDuration } from '../lib/audioEngine';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { StudioSheet } from './StudioSheet';

type AssistMode = 'write' | 'polish' | 'translate';
type DurationOption = '20s' | '45s' | '90s';

interface ScriptAssistSheetProps {
  open: boolean;
  onClose: () => void;
  currentScript: string;
  currentLanguageCode: string | null;
  onApplyScript: (nextScript: string, languageCode?: string | null) => void;
}

const WRITE_TONES = [
  'Clear school presentation',
  'Engaging storytelling',
  'Crisp news anchor',
  'Warm & conversational',
  'Energetic YouTube intro',
] as const;

const POLISH_GOALS = [
  'Smoother & more natural to speak',
  'Clearer & more confident presentation',
  'Shorter (~20 seconds)',
  'More energetic & expressive',
  'Calm, warm storytelling',
] as const;

const STARTER_TOPICS = [
  'How AI text-to-speech works in everyday life',
  'Why renewable energy is shaping our future',
  'A quick welcome intro for our school demo',
] as const;

const EXPLICIT_LANGUAGES = STUDIO_LANGUAGES.filter((l) => l.code !== null);

function pickSmartTranslateTarget(currentCode: string | null): string {
  if (!currentCode || currentCode.startsWith('en-')) {
    return 'hi-IN';
  }
  return 'en-US';
}

export const ScriptAssistSheet: React.FC<ScriptAssistSheetProps> = ({
  open,
  onClose,
  currentScript,
  currentLanguageCode,
  onApplyScript,
}) => {
  const isOnline = useOnlineStatus();
  const abortRef = useRef<AbortController | null>(null);

  const [mode, setMode] = useState<AssistMode>('write');
  const [topic, setTopic] = useState('');
  const [duration, setDuration] = useState<DurationOption>('20s');
  const [writeTone, setWriteTone] = useState<string>(WRITE_TONES[0]);
  const [polishGoal, setPolishGoal] = useState<string>(POLISH_GOALS[0]);
  const [writeLangCode, setWriteLangCode] = useState<string>(
    currentLanguageCode || 'en-US'
  );
  const [translateLangCode, setTranslateLangCode] = useState<string>(() =>
    pickSmartTranslateTarget(currentLanguageCode)
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resultText, setResultText] = useState<string | null>(null);

  const abortActiveRequest = () => {
    abortRef.current?.abort();
    abortRef.current = null;
  };

  useEffect(() => {
    if (open) {
      setError(null);
      setResultText(null);
      setLoading(false);
      setWriteLangCode(currentLanguageCode || 'en-US');
      setTranslateLangCode(pickSmartTranslateTarget(currentLanguageCode));
      setMode(currentScript.trim().length > 0 ? 'polish' : 'write');
    } else {
      abortActiveRequest();
      setLoading(false);
    }
    // Only reset when sheet opens or closes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    return () => abortActiveRequest();
  }, []);

  const activeLangCode = mode === 'translate' ? translateLangCode : writeLangCode;
  const targetLanguage =
    EXPLICIT_LANGUAGES.find((l) => l.code === activeLangCode) ?? EXPLICIT_LANGUAGES[0];

  const handleSwitchMode = (nextMode: AssistMode) => {
    if (nextMode === mode) return;
    abortActiveRequest();
    setLoading(false);
    setMode(nextMode);
    setError(null);
    setResultText(null);
  };

  const handleClose = () => {
    abortActiveRequest();
    setLoading(false);
    onClose();
  };

  const handleRun = async () => {
    if (!isOnline) {
      setError('You appear to be offline. Reconnect to use AI Script Studio.');
      return;
    }

    abortActiveRequest();
    const controller = new AbortController();
    abortRef.current = controller;

    let timedOut = false;
    const timer = window.setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, 35_000);

    setError(null);
    setLoading(true);
    try {
      const res = await fetch('/api/script-assist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode,
          topic: topic.trim(),
          script: currentScript.trim(),
          tone: mode === 'write' ? writeTone : polishGoal,
          duration,
          targetLanguageLabel: targetLanguage.label,
        }),
        signal: controller.signal,
      });

      const data = (await res.json()) as { text?: string; error?: string };
      if (!res.ok || !data.text) {
        throw new Error(data.error || 'Unable to generate script right now.');
      }

      if (!controller.signal.aborted) {
        setResultText(data.text);
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        if (timedOut) {
          setError('Script generation timed out. Please try again.');
        }
        return;
      }
      setError(
        err instanceof Error ? err.message : 'Unable to reach the AI script assistant.'
      );
    } finally {
      window.clearTimeout(timer);
      if (abortRef.current === controller) {
        abortRef.current = null;
        setLoading(false);
      }
    }
  };

  const handleUseResult = () => {
    if (!resultText) return;
    if (mode === 'write' || mode === 'translate') {
      onApplyScript(resultText, targetLanguage.code);
    } else {
      onApplyScript(resultText);
    }
    handleClose();
  };

  const canRun =
    !loading &&
    (mode === 'write' ? topic.trim().length > 0 : currentScript.trim().length > 0);

  const tabs: { id: AssistMode; label: string; icon: React.ReactNode }[] = [
    { id: 'write', label: 'Write', icon: <PenLine className="w-3.5 h-3.5" /> },
    { id: 'polish', label: 'Polish', icon: <Wand2 className="w-3.5 h-3.5" /> },
    { id: 'translate', label: 'Translate', icon: <Languages className="w-3.5 h-3.5" /> },
  ];

  return (
    <StudioSheet
      open={open}
      onClose={handleClose}
      title="AI Script Studio"
      subtitle="Fast Gemini AI · Does not use your daily TTS quota"
      maxWidthClass="md:max-w-xl"
    >
      <div className="p-5 space-y-5 pb-safe">
        {/* Mode Tabs */}
        <div
          className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-studio-surface border border-studio-border"
          role="tablist"
          aria-label="AI Script Assistant Mode"
        >
          {tabs.map((tab) => {
            const active = mode === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => handleSwitchMode(tab.id)}
                className={`min-h-[40px] px-2.5 py-1.5 rounded-lg text-xs font-medium flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-studio-card text-studio-text shadow-xs border border-studio-border font-semibold'
                    : 'text-studio-muted hover:text-studio-text'
                }`}
              >
                {tab.icon}
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Mode 1: Write From Topic */}
        {mode === 'write' && (
          <div className="space-y-4">
            <div className="space-y-2">
              <label
                htmlFor="vox-ai-topic"
                className="block text-xs font-medium text-studio-muted"
              >
                What should the speech be about?
              </label>
              <textarea
                id="vox-ai-topic"
                rows={3}
                value={topic}
                onChange={(e) => setTopic(e.target.value.slice(0, 500))}
                placeholder='e.g. "Introduce my school science project on solar-powered water filters"'
                className="w-full p-3.5 rounded-xl bg-studio-surface border border-studio-border text-sm text-studio-text placeholder:text-studio-muted/65 focus:outline-none focus:border-studio-accent resize-none"
              />
              <div className="flex flex-wrap gap-1.5">
                {STARTER_TOPICS.map((idea) => (
                  <button
                    key={idea}
                    type="button"
                    onClick={() => setTopic(idea)}
                    className="px-2.5 py-1 rounded-lg bg-studio-surface hover:bg-studio-surface-hover border border-studio-border text-[11px] text-studio-muted hover:text-studio-text transition-colors text-left"
                  >
                    {idea}
                  </button>
                ))}
              </div>
            </div>

            {/* Length + Language Row */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <span className="block text-xs font-medium text-studio-muted">
                  Spoken length
                </span>
                <div className="grid grid-cols-3 gap-1.5">
                  {(['20s', '45s', '90s'] as DurationOption[]).map((dur) => {
                    const active = duration === dur;
                    return (
                      <button
                        key={dur}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setDuration(dur)}
                        className={`min-h-[40px] rounded-xl font-mono text-xs border transition-colors ${
                          active
                            ? 'bg-studio-accent text-studio-on-accent border-studio-accent font-semibold'
                            : 'bg-studio-surface text-studio-text border-studio-border hover:bg-studio-surface-hover'
                        }`}
                      >
                        ~{dur}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="vox-ai-write-lang"
                  className="block text-xs font-medium text-studio-muted"
                >
                  Language
                </label>
                <div className="relative">
                  <select
                    id="vox-ai-write-lang"
                    value={writeLangCode}
                    onChange={(e) => setWriteLangCode(e.target.value)}
                    className="w-full min-h-[40px] appearance-none rounded-xl bg-studio-surface border border-studio-border pl-3 pr-9 py-2 text-xs font-medium text-studio-text focus:outline-none focus:border-studio-accent cursor-pointer"
                  >
                    {EXPLICIT_LANGUAGES.map((lang) => (
                      <option key={lang.code} value={lang.code!}>
                        {lang.label}
                      </option>
                    ))}
                  </select>
                  <ChevronDown
                    className="w-4 h-4 text-studio-muted absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                </div>
              </div>
            </div>

            {/* Tone Selector */}
            <div className="space-y-1.5">
              <span className="block text-xs font-medium text-studio-muted">
                Delivery tone
              </span>
              <div className="flex flex-wrap gap-1.5">
                {WRITE_TONES.map((t) => {
                  const active = writeTone === t;
                  return (
                    <button
                      key={t}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setWriteTone(t)}
                      className={`min-h-[36px] px-3 py-1 rounded-xl text-xs font-medium border transition-colors ${
                        active
                          ? 'bg-studio-accent text-studio-on-accent border-studio-accent font-semibold'
                          : 'bg-studio-surface text-studio-text border-studio-border hover:bg-studio-surface-hover'
                      }`}
                    >
                      {t}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* Mode 2: Polish Existing Script */}
        {mode === 'polish' && (
          <div className="space-y-4">
            {currentScript.trim() ? (
              <div className="p-3.5 rounded-xl bg-studio-surface border border-studio-border space-y-1">
                <div className="flex items-center justify-between text-[11px] text-studio-muted">
                  <span>Current script</span>
                  <span className="font-mono tabular-nums">
                    {currentScript.trim().length.toLocaleString()} chars · Est.{' '}
                    {formatEstimatedDuration(estimateReadingSeconds(currentScript))}
                  </span>
                </div>
                <p dir="auto" className="text-xs text-studio-text line-clamp-3 leading-relaxed">
                  {currentScript.trim()}
                </p>
              </div>
            ) : (
              <div className="p-3.5 rounded-xl bg-studio-surface border border-studio-border text-xs text-studio-muted">
                Your script editor is empty. Switch to <strong className="text-studio-text">Write</strong> to create one from a topic, or paste a script in the editor first.
              </div>
            )}

            <div className="space-y-1.5">
              <span className="block text-xs font-medium text-studio-muted">
                How should we improve it?
              </span>
              <div className="flex flex-wrap gap-1.5">
                {POLISH_GOALS.map((g) => {
                  const active = polishGoal === g;
                  return (
                    <button
                      key={g}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setPolishGoal(g)}
                      className={`min-h-[36px] px-3 py-1 rounded-xl text-xs font-medium border transition-colors ${
                        active
                          ? 'bg-studio-accent text-studio-on-accent border-studio-accent font-semibold'
                          : 'bg-studio-surface text-studio-text border-studio-border hover:bg-studio-surface-hover'
                      }`}
                    >
                      {g}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* Mode 3: Translate Existing Script */}
        {mode === 'translate' && (
          <div className="space-y-4">
            {currentScript.trim() ? (
              <div className="p-3.5 rounded-xl bg-studio-surface border border-studio-border space-y-1">
                <div className="flex items-center justify-between text-[11px] text-studio-muted">
                  <span>Current script</span>
                  <span className="font-mono tabular-nums">
                    {currentScript.trim().length.toLocaleString()} chars
                  </span>
                </div>
                <p dir="auto" className="text-xs text-studio-text line-clamp-3 leading-relaxed">
                  {currentScript.trim()}
                </p>
              </div>
            ) : (
              <div className="p-3.5 rounded-xl bg-studio-surface border border-studio-border text-xs text-studio-muted">
                Enter or paste a script in the editor first to translate it into another language.
              </div>
            )}

            <div className="space-y-1.5">
              <label
                htmlFor="vox-ai-translate-lang"
                className="block text-xs font-medium text-studio-muted"
              >
                Translate into
              </label>
              <div className="relative">
                <select
                  id="vox-ai-translate-lang"
                  value={translateLangCode}
                  onChange={(e) => setTranslateLangCode(e.target.value)}
                  className="w-full min-h-[44px] appearance-none rounded-xl bg-studio-surface border border-studio-border pl-3.5 pr-10 py-2.5 text-sm font-medium text-studio-text focus:outline-none focus:border-studio-accent cursor-pointer"
                >
                  {EXPLICIT_LANGUAGES.map((lang) => (
                    <option key={lang.code} value={lang.code!}>
                      {lang.label} — {lang.code}
                    </option>
                  ))}
                </select>
                <ChevronDown
                  className="w-4 h-4 text-studio-muted absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
              </div>
              <p className="text-[11px] text-studio-muted">
                Applying the translation also sets VOX&apos;s Language selector to{' '}
                <span className="text-studio-text font-medium">{targetLanguage.label}</span>.
              </p>
            </div>
          </div>
        )}

        {/* Primary Action / Cancel Button */}
        {loading ? (
          <div className="flex items-center gap-2">
            <div className="flex-1 min-h-[46px] px-4 py-2.5 rounded-xl bg-studio-surface border border-studio-border text-sm font-medium text-studio-text flex items-center justify-center gap-2">
              <Loader2 className="w-4 h-4 text-studio-accent animate-spin shrink-0" />
              <span className="truncate">
                {mode === 'write'
                  ? 'Writing script...'
                  : mode === 'polish'
                    ? 'Polishing script...'
                    : `Translating to ${targetLanguage.label}...`}
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                abortActiveRequest();
                setLoading(false);
              }}
              className="min-h-[46px] px-4 rounded-xl bg-studio-surface hover:bg-studio-surface-hover border border-studio-border text-xs font-semibold text-studio-text hover:text-studio-warm transition-colors shrink-0"
            >
              Cancel
            </button>
          </div>
        ) : (
          <button
            type="button"
            disabled={!canRun}
            onClick={() => void handleRun()}
            className="w-full min-h-[46px] px-4 py-2.5 rounded-xl bg-studio-accent hover:bg-studio-accent-hover text-studio-on-accent font-display text-sm font-semibold flex items-center justify-center gap-2 transition-colors disabled:opacity-40"
          >
            <Sparkles className="w-4 h-4" />
            <span>
              {mode === 'write'
                ? 'Write Speech Script'
                : mode === 'polish'
                  ? 'Polish Script'
                  : `Translate to ${targetLanguage.label}`}
            </span>
          </button>
        )}

        {/* Error Display */}
        {error && (
          <div
            role="alert"
            className="flex items-start gap-2.5 px-3.5 py-2.5 rounded-xl bg-studio-surface border border-studio-warm/60 text-xs text-studio-text"
          >
            <AlertCircle className="w-4 h-4 text-studio-warm shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {/* Generated Result Preview */}
        {resultText && (
          <div className="space-y-3 pt-2 border-t border-studio-border">
            <div className="flex items-center justify-between text-xs">
              <span className="font-display font-semibold text-studio-text">
                Ready-to-Speak Result
              </span>
              <span className="font-mono text-[11px] tabular-nums text-studio-muted">
                {resultText.length.toLocaleString()} chars · Est.{' '}
                {formatEstimatedDuration(estimateReadingSeconds(resultText))}
              </span>
            </div>

            <textarea
              value={resultText}
              onChange={(e) => setResultText(e.target.value)}
              dir="auto"
              rows={5}
              aria-label="Generated script preview"
              className="w-full p-3.5 rounded-xl bg-studio-surface border border-studio-border text-sm leading-relaxed text-studio-text focus:outline-none focus:border-studio-accent resize-y"
            />

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleUseResult}
                className="flex-1 min-h-[44px] px-4 rounded-xl bg-studio-accent hover:bg-studio-accent-hover text-studio-on-accent text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
              >
                <Check className="w-4 h-4" />
                <span>Use in Script Editor</span>
              </button>
              <button
                type="button"
                disabled={loading}
                onClick={() => void handleRun()}
                aria-label="Regenerate script"
                className="min-h-[44px] px-3.5 rounded-xl bg-studio-surface hover:bg-studio-surface-hover border border-studio-border text-xs font-medium text-studio-text flex items-center gap-1.5 transition-colors disabled:opacity-40"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Retry</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </StudioSheet>
  );
};
