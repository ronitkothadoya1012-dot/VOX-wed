import React, { useState } from 'react';
import {
  Clock,
  Download,
  FileText,
  Play,
  Trash2,
} from 'lucide-react';
import { formatDuration } from '../lib/audioEngine';
import type { HistoryItem } from '../lib/storage';
import { StudioSheet } from './StudioSheet';

interface HistorySheetProps {
  open: boolean;
  onClose: () => void;
  items: HistoryItem[];
  activeTrackId: string | null;
  onPlayItem: (item: HistoryItem) => void;
  onRestoreScript: (item: HistoryItem) => void;
  onDeleteItem: (id: string) => void;
  onClearAll: () => void;
}

function formatRelativeTime(timestamp: number): string {
  const diffSec = Math.floor((Date.now() - timestamp) / 1000);
  if (diffSec < 60) return 'Just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return new Date(timestamp).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
  });
}

export const HistorySheet: React.FC<HistorySheetProps> = ({
  open,
  onClose,
  items,
  activeTrackId,
  onPlayItem,
  onRestoreScript,
  onDeleteItem,
  onClearAll,
}) => {
  const [confirmClear, setConfirmClear] = useState(false);

  const handleDownload = (item: HistoryItem) => {
    const url = URL.createObjectURL(item.wavBlob);
    const stamp = new Date(item.createdAt)
      .toISOString()
      .replace(/[-:T]/g, '')
      .slice(0, 12);
    const a = document.createElement('a');
    a.href = url;
    a.download = `vox-${item.voiceName.toLowerCase()}-${stamp}.wav`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
  };

  return (
    <StudioSheet
      open={open}
      onClose={() => {
        setConfirmClear(false);
        onClose();
      }}
      title="Studio History"
      subtitle={`${items.length} saved ${items.length === 1 ? 'recording' : 'recordings'} stored locally`}
      maxWidthClass="md:max-w-xl"
      headerRight={
        items.length > 0 ? (
          confirmClear ? (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  onClearAll();
                  setConfirmClear(false);
                }}
                className="min-h-[36px] px-3 rounded-lg bg-studio-warm text-studio-on-accent text-xs font-semibold whitespace-nowrap"
              >
                Confirm Clear
              </button>
              <button
                type="button"
                onClick={() => setConfirmClear(false)}
                className="min-h-[36px] px-2.5 rounded-lg bg-studio-surface text-studio-muted text-xs font-medium whitespace-nowrap"
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmClear(true)}
              className="min-h-[36px] px-2.5 rounded-lg text-xs font-medium text-studio-muted hover:text-studio-warm hover:bg-studio-surface transition-colors whitespace-nowrap"
            >
              Clear All
            </button>
          )
        ) : undefined
      }
    >
      {items.length === 0 ? (
        <div className="px-6 py-14 text-center space-y-2.5">
          <div className="w-12 h-12 rounded-2xl bg-studio-surface border border-studio-border flex items-center justify-center mx-auto text-studio-muted">
            <Clock className="w-5 h-5" />
          </div>
          <h3 className="font-display text-sm font-semibold text-studio-text">
            No recordings yet
          </h3>
          <p className="text-xs text-studio-muted max-w-xs mx-auto leading-relaxed">
            Generated studio speech clips are saved automatically to your device so you can
            replay, reload scripts, or export WAV files anytime—even offline.
          </p>
        </div>
      ) : (
        <div className="divide-y divide-studio-border/70 pb-safe">
          {items.map((item) => {
            const isActive = item.id === activeTrackId;
            return (
              <div
                key={item.id}
                className={`px-5 py-4 space-y-2.5 transition-colors ${
                  isActive ? 'bg-studio-accent-soft/45' : ''
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-sm font-display font-semibold text-studio-text">
                      <span>{item.voiceName}</span>
                      <span className="font-mono text-xs font-medium text-studio-accent tabular-nums">
                        {formatDuration(item.durationSec)}
                      </span>
                    </div>
                    <p className="text-xs text-studio-muted mt-0.5 truncate">
                      <span>{item.styleLabel}</span>
                      <span aria-hidden="true" className="mx-1.5">·</span>
                      <span>{item.languageLabel}</span>
                      <span aria-hidden="true" className="mx-1.5">·</span>
                      <span>{formatRelativeTime(item.createdAt)}</span>
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => onDeleteItem(item.id)}
                    aria-label={`Delete recording from ${item.voiceName}`}
                    className="min-w-[38px] min-h-[38px] -mr-1.5 rounded-lg text-studio-muted hover:text-studio-warm hover:bg-studio-surface flex items-center justify-center transition-colors shrink-0"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>

                <p
                  dir="auto"
                  className="text-xs text-studio-text/90 line-clamp-2 leading-relaxed"
                >
                  {item.text}
                </p>

                <div className="flex items-center gap-2 pt-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      onPlayItem(item);
                      onClose();
                    }}
                    className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-studio-accent text-studio-on-accent text-xs font-semibold flex items-center gap-1.5 hover:bg-studio-accent-hover transition-colors whitespace-nowrap"
                  >
                    <Play className="w-3.5 h-3.5 fill-current" />
                    Play
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      onRestoreScript(item);
                      onClose();
                    }}
                    className="min-h-[38px] px-3 py-1.5 rounded-xl bg-studio-surface border border-studio-border text-studio-text text-xs font-medium flex items-center gap-1.5 hover:bg-studio-surface-hover transition-colors whitespace-nowrap"
                  >
                    <FileText className="w-3.5 h-3.5 text-studio-muted" />
                    Load Script
                  </button>

                  <button
                    type="button"
                    onClick={() => handleDownload(item)}
                    aria-label="Download WAV"
                    className="min-h-[38px] px-3 py-1.5 rounded-xl bg-studio-surface border border-studio-border text-studio-text text-xs font-medium flex items-center gap-1.5 hover:bg-studio-surface-hover transition-colors whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5 text-studio-muted" />
                    WAV
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </StudioSheet>
  );
};
