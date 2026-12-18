import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ClipboardPaste,
  Loader2,
  RotateCcw,
  Sparkles,
  Trash2,
  Wand2,
} from 'lucide-react';
import {
  CHUNK_THRESHOLD,
  MAX_SCRIPT_LENGTH,
  estimateReadingSeconds,
  formatEstimatedDuration,
  splitIntoChunks,
} from '../lib/audioEngine';
import { SAMPLE_SCRIPTS } from '../data/studioCatalog';

const VOCAL_CUE_REGEX =
  /<(chuckle|laugh|sigh|breath|gasp|cough|giggle|short pause|long pause)>/gi;

interface ScriptEditorCardProps {
  value: string;
  onChange: (value: string) => void;
  onSelectSampleLanguage?: (languageCode: string | null) => void;
  onOpenAiAssist?: () => void;
  humanRealism?: boolean;
  isRoboticVoice?: boolean;
  styleHint?: string;
  disabled?: boolean;
}

export const ScriptEditorCard: React.FC<ScriptEditorCardProps> = ({
  value,
  onChange,
  onSelectSampleLanguage,
  onOpenAiAssist,
  humanRealism = true,
  isRoboticVoice = false,
  styleHint,
  disabled = false,
}) => {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const [undoSnapshot, setUndoSnapshot] = useState<string | null>(null);
  const [cueUndoSnapshot, setCueUndoSnapshot] = useState<string | null>(null);
  const [isAnalyzingCues, setIsAnalyzingCues] = useState(false);
  const [cueFeedback, setCueFeedback] = useState<string | null>(null);
  const [pasteFeedback, setPasteFeedback] = useState<string | null>(null);
  const undoTimerRef = useRef<number | null>(null);
  const pasteTimerRef = useRef<number | null>(null);
  const cueTimerRef = useRef<number | null>(null);
  const cueAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (disabled) {
      cueAbortRef.current?.abort();
    }
  }, [disabled]);

  useEffect(() => {
    return () => {
      if (undoTimerRef.current) window.clearTimeout(undoTimerRef.current);
      if (pasteTimerRef.current) window.clearTimeout(pasteTimerRef.current);
      if (cueTimerRef.current) window.clearTimeout(cueTimerRef.current);
      cueAbortRef.current?.abort();
    };
  }, []);

  const charCount = value.length;
  const chunkCount = useMemo(() => {
    if (charCount <= CHUNK_THRESHOLD) return charCount > 0 ? 1 : 0;
    return splitIntoChunks(value, CHUNK_THRESHOLD).length;
  }, [value, charCount]);

  const estimatedSec = useMemo(() => estimateReadingSeconds(value), [value]);

  const handlePaste = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (!text) {
        setPasteFeedback('Clipboard is empty');
      } else {
        const next = (value ? `${value}\n${text}` : text).slice(0, MAX_SCRIPT_LENGTH);
        onChange(next);
        setUndoSnapshot(null);
        setPasteFeedback('Pasted from clipboard');
        textareaRef.current?.focus();
      }
    } catch {
      setPasteFeedback('Use Ctrl/Cmd+V to paste');
      textareaRef.current?.focus();
    }

    if (pasteTimerRef.current) window.clearTimeout(pasteTimerRef.current);
    pasteTimerRef.current = window.setTimeout(() => setPasteFeedback(null), 2400);
  };

  const handleClear = () => {
    if (!value) return;
    if (value.trim().length >= 30) {
      setUndoSnapshot(value);
      if (undoTimerRef.current) window.clearTimeout(undoTimerRef.current);
      undoTimerRef.current = window.setTimeout(() => setUndoSnapshot(null), 7000);
    }
    onChange('');
    textareaRef.current?.focus();
  };

  const handleUndoClear = () => {
    if (undoSnapshot !== null) {
      onChange(undoSnapshot);
      setUndoSnapshot(null);
      if (undoTimerRef.current) window.clearTimeout(undoTimerRef.current);
    }
  };

  const existingCueCount = useMemo(() => {
    const matches = value.match(VOCAL_CUE_REGEX);
    return matches ? matches.length : 0;
  }, [value]);

  const handleAutoPlaceCues = async () => {
    if (disabled || isAnalyzingCues || isRoboticVoice) return;
    const trimmed = value.trim();
    if (trimmed.length < 12) {
      setCueFeedback('Add a bit more text for AI cues');
      if (cueTimerRef.current) window.clearTimeout(cueTimerRef.current);
      cueTimerRef.current = window.setTimeout(() => setCueFeedback(null), 2600);
      return;
    }

    cueAbortRef.current?.abort();
    const controller = new AbortController();
    cueAbortRef.current = controller;
    setIsAnalyzingCues(true);
    setCueFeedback(null);

    const timeoutId = window.setTimeout(() => controller.abort(), 25000);
    try {
      const res = await fetch('/api/auto-cues', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: value,
          styleInstruction: styleHint || null,
        }),
        signal: controller.signal,
      });

      const payload = (await res.json().catch(() => ({}))) as {
        text?: string;
        cuesAdded?: string[];
        error?: string;
      };

      if (!res.ok || !payload.text) {
        throw new Error(payload.error || 'Could not place AI cues right now.');
      }

      const count = payload.cuesAdded?.length ?? 0;
      if (count > 0 && payload.text !== value) {
        setCueUndoSnapshot(value);
        onChange(payload.text.slice(0, MAX_SCRIPT_LENGTH));
        setCueFeedback(`AI placed ${count} human ${count === 1 ? 'cue' : 'cues'}`);
      } else {
        setCueFeedback('Script already has natural rhythm');
      }
    } catch (err) {
      if ((err as Error)?.name !== 'AbortError') {
        setCueFeedback(
          err instanceof Error ? err.message : 'Unable to place AI cues right now.'
        );
      }
    } finally {
      window.clearTimeout(timeoutId);
      setIsAnalyzingCues(false);
      if (cueTimerRef.current) window.clearTimeout(cueTimerRef.current);
      cueTimerRef.current = window.setTimeout(() => setCueFeedback(null), 4000);
    }
  };

  const handleUndoCues = () => {
    if (cueUndoSnapshot !== null) {
      onChange(cueUndoSnapshot);
      setCueUndoSnapshot(null);
      setCueFeedback(null);
    }
  };

  const handleStripCues = () => {
    if (disabled || existingCueCount === 0) return;
    setCueUndoSnapshot(value);
    const cleaned = value
      .replace(VOCAL_CUE_REGEX, ' ')
      .replace(/[ \t]{2,}/g, ' ')
      .replace(/ ([.,!?;:।॥])/g, '$1')
      .trim();
    onChange(cleaned);
    setCueFeedback('Removed inline cues (AI still adds them on generate)');
    if (cueTimerRef.current) window.clearTimeout(cueTimerRef.current);
    cueTimerRef.current = window.setTimeout(() => setCueFeedback(null), 3500);
  };

  const nearLimit = charCount > MAX_SCRIPT_LENGTH * 0.9;

  return (
    <section
      aria-label="Script Editor"
      className="flex flex-col bg-studio-card border border-studio-border rounded-2xl overflow-hidden lg:h-full lg:min-h-[560px]"
    >
      {/* Card Header */}
      <div className="flex items-center justify-between gap-2 px-4 sm:px-5 py-3 border-b border-studio-border">
        <div className="flex items-baseline gap-2.5 min-w-0">
          <h2 className="font-display text-sm font-semibold text-studio-text whitespace-nowrap">
            Script
          </h2>
          {pasteFeedback && (
            <span className="text-xs text-studio-accent truncate">{pasteFeedback}</span>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {onOpenAiAssist && (
            <button
              type="button"
              onClick={onOpenAiAssist}
              disabled={disabled}
              className="min-h-[38px] px-3 py-1.5 rounded-lg bg-studio-accent-soft text-studio-accent hover:bg-studio-accent hover:text-studio-on-accent text-xs font-semibold flex items-center gap-1.5 transition-colors disabled:opacity-40 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-studio-accent"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>AI Write</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => void handlePaste()}
            disabled={disabled}
            aria-label="Paste from clipboard"
            title="Paste"
            className="min-h-[38px] px-2.5 py-1.5 rounded-lg text-xs font-medium text-studio-muted hover:text-studio-text hover:bg-studio-surface flex items-center gap-1.5 transition-colors disabled:opacity-40 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-studio-accent"
          >
            <ClipboardPaste className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Paste</span>
          </button>

          <button
            type="button"
            onClick={handleClear}
            disabled={disabled || charCount === 0}
            aria-label="Clear script"
            title="Clear"
            className="min-h-[38px] px-2.5 py-1.5 rounded-lg text-xs font-medium text-studio-muted hover:text-studio-warm hover:bg-studio-surface flex items-center gap-1.5 transition-colors disabled:opacity-35 disabled:hover:bg-transparent disabled:hover:text-studio-muted whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-studio-accent"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Clear</span>
          </button>
        </div>
      </div>

      {/* Undo banner when long script was cleared */}
      {undoSnapshot !== null && charCount === 0 && (
        <div className="flex items-center justify-between gap-3 px-4 sm:px-5 py-2.5 bg-studio-surface border-b border-studio-border text-xs">
          <span className="text-studio-muted">Script cleared.</span>
          <button
            type="button"
            onClick={handleUndoClear}
            className="min-h-[32px] px-2.5 py-1 rounded-lg bg-studio-accent-soft text-studio-accent font-semibold flex items-center gap-1.5 hover:bg-studio-accent hover:text-studio-on-accent transition-colors whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Undo
          </button>
        </div>
      )}

      {/* Main Textarea */}
      <div className="relative flex-1 flex flex-col">
        <textarea
          ref={textareaRef}
          value={value}
          onChange={(e) => {
            if (undoSnapshot !== null) setUndoSnapshot(null);
            if (cueUndoSnapshot !== null) setCueUndoSnapshot(null);
            onChange(e.target.value.slice(0, MAX_SCRIPT_LENGTH));
          }}
          disabled={disabled}
          dir="auto"
          spellCheck={true}
          maxLength={MAX_SCRIPT_LENGTH}
          placeholder="Type or paste your script here in English, हिन्दी, मराठी, العربية, 日本語, 한국어, or any Unicode language..."
          className="w-full flex-1 min-h-[220px] sm:min-h-[270px] lg:min-h-[420px] p-4 sm:p-5 bg-transparent text-base sm:text-[15.5px] leading-relaxed text-studio-text placeholder:text-studio-muted/60 resize-y lg:resize-none focus:outline-none studio-scroll disabled:opacity-60"
        />

        {/* Quick multilingual sample strip when empty */}
        {charCount === 0 && !disabled && (
          <div className="px-4 sm:px-5 pb-4 pt-1 flex flex-wrap items-center gap-2">
            <span className="text-xs text-studio-muted mr-0.5">Try a sample:</span>
            {SAMPLE_SCRIPTS.map((sample) => (
              <button
                key={sample.label}
                type="button"
                onClick={() => {
                  onChange(sample.text);
                  onSelectSampleLanguage?.(sample.languageCode);
                }}
                className="min-h-[34px] px-3 py-1 rounded-lg bg-studio-surface hover:bg-studio-surface-hover border border-studio-border text-xs font-medium text-studio-text transition-colors whitespace-nowrap"
              >
                {sample.label}
              </button>
            ))}
          </div>
        )}
        {/* Automatic AI Vocal Cues Strip */}
        {!disabled && (
          <div className="px-4 sm:px-5 pb-3 pt-1 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0 text-[11px] text-studio-muted">
              <Wand2
                className={`w-3.5 h-3.5 shrink-0 ${
                  !isRoboticVoice && humanRealism ? 'text-studio-accent' : 'text-studio-muted/70'
                }`}
                aria-hidden="true"
              />
              <span className="truncate">
                {cueFeedback
                  ? cueFeedback
                  : isRoboticVoice
                    ? 'Robotic voice active — human vocal cues paused'
                    : existingCueCount > 0
                      ? `${existingCueCount} AI human ${existingCueCount === 1 ? 'cue' : 'cues'} placed in script`
                      : humanRealism
                        ? 'AI auto-places chuckles, sighs & breaths when generating'
                        : 'Turn on Human Realism for automatic AI vocal cues'}
              </span>
            </div>

            {!isRoboticVoice && charCount > 0 && (
              <div className="flex items-center gap-1.5 shrink-0">
                {cueUndoSnapshot !== null && (
                  <button
                    type="button"
                    onClick={handleUndoCues}
                    className="min-h-[30px] px-2.5 py-1 rounded-lg bg-studio-surface hover:bg-studio-surface-hover border border-studio-border text-[11px] font-medium text-studio-muted hover:text-studio-text transition-colors whitespace-nowrap"
                  >
                    Undo
                  </button>
                )}

                {existingCueCount > 0 && (
                  <button
                    type="button"
                    onClick={handleStripCues}
                    disabled={isAnalyzingCues}
                    className="min-h-[30px] px-2.5 py-1 rounded-lg bg-studio-surface hover:bg-studio-surface-hover border border-studio-border text-[11px] font-medium text-studio-muted hover:text-studio-text transition-colors whitespace-nowrap disabled:opacity-40"
                  >
                    Strip Cues
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => void handleAutoPlaceCues()}
                  disabled={isAnalyzingCues || value.trim().length < 12}
                  title="Let AI analyze emotion and place chuckles, sighs, breaths, and pauses automatically"
                  className="min-h-[30px] px-2.5 py-1 rounded-lg bg-studio-accent-soft text-studio-accent hover:bg-studio-accent hover:text-studio-on-accent text-[11px] font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-studio-accent"
                >
                  {isAnalyzingCues ? (
                    <>
                      <Loader2 className="w-3 h-3 animate-spin" />
                      <span>Placing cues...</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-3 h-3" />
                      <span>{existingCueCount > 0 ? 'Refresh AI Cues' : 'Preview AI Cues'}</span>
                    </>
                  )}
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Footer Status Bar */}
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 px-4 sm:px-5 py-3 bg-studio-surface/65 border-t border-studio-border text-xs text-studio-muted">
        <div className="flex items-center gap-2 font-mono tabular-nums">
          <span className={nearLimit ? 'text-studio-warm font-semibold' : 'text-studio-text font-medium'}>
            {charCount.toLocaleString()}
          </span>
          <span className="text-studio-muted/70">/ {MAX_SCRIPT_LENGTH.toLocaleString()} chars</span>
        </div>

        <div className="flex items-center gap-2 font-mono tabular-nums">
          {charCount > CHUNK_THRESHOLD && (
            <>
              <span className="text-studio-accent font-medium">
                {chunkCount} {chunkCount === 1 ? 'chunk' : 'chunks'}
              </span>
              <span aria-hidden="true" className="text-studio-border">
                ·
              </span>
            </>
          )}
          <span>Est. {formatEstimatedDuration(estimatedSec)}</span>
        </div>
      </div>
    </section>
  );
};
