import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ClipboardPaste, RotateCcw, Sparkles, Trash2 } from 'lucide-react';
import {
  CHUNK_THRESHOLD,
  MAX_SCRIPT_LENGTH,
  estimateReadingSeconds,
  formatEstimatedDuration,
  splitIntoChunks,
} from '../lib/audioEngine';
import { HUMAN_VOCAL_CUES, SAMPLE_SCRIPTS } from '../data/studioCatalog';

interface ScriptEditorCardProps {
  value: string;
  onChange: (value: string) => void;
  onSelectSampleLanguage?: (languageCode: string | null) => void;
  onOpenAiAssist?: () => void;
  disabled?: boolean;
}

export const ScriptEditorCard: React.FC<ScriptEditorCardProps> = ({
  value,
  onChange,
  onSelectSampleLanguage,
  onOpenAiAssist,
  disabled = false,
}) => {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const [undoSnapshot, setUndoSnapshot] = useState<string | null>(null);
  const [pasteFeedback, setPasteFeedback] = useState<string | null>(null);
  const undoTimerRef = useRef<number | null>(null);
  const pasteTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (undoTimerRef.current) window.clearTimeout(undoTimerRef.current);
      if (pasteTimerRef.current) window.clearTimeout(pasteTimerRef.current);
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

  const handleInsertVocalCue = (tag: string) => {
    if (disabled) return;
    const el = textareaRef.current;
    const start = el?.selectionStart ?? value.length;
    const end = el?.selectionEnd ?? value.length;
    const before = value.slice(0, start);
    const after = value.slice(end);
    const needsLeadingSpace = before.length > 0 && !/\s$/.test(before);
    const needsTrailingSpace = after.length === 0 || !/^\s/.test(after);
    const insertion = `${needsLeadingSpace ? ' ' : ''}${tag}${needsTrailingSpace ? ' ' : ''}`;
    const next = `${before}${insertion}${after}`.slice(0, MAX_SCRIPT_LENGTH);
    onChange(next);
    if (undoSnapshot !== null) setUndoSnapshot(null);
    requestAnimationFrame(() => {
      if (el) {
        const cursor = Math.min(next.length, start + insertion.length);
        el.focus();
        el.setSelectionRange(cursor, cursor);
      }
    });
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
        {/* Quick vocal cue insertion strip */}
        {!disabled && (
          <div className="px-4 sm:px-5 pb-3 pt-1 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            <span className="text-[11px] text-studio-muted shrink-0 mr-0.5">
              Add cue:
            </span>
            {HUMAN_VOCAL_CUES.map((cue) => (
              <button
                key={cue.tag}
                type="button"
                onClick={() => handleInsertVocalCue(cue.tag)}
                title={`Insert ${cue.tag} at cursor`}
                className="min-h-[30px] px-2.5 py-1 rounded-lg bg-studio-surface hover:bg-studio-accent-soft hover:text-studio-accent border border-studio-border text-[11px] font-medium text-studio-muted transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-studio-accent"
              >
                + {cue.label}
              </button>
            ))}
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
