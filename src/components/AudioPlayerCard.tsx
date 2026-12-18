import React, { useEffect, useRef, useState } from 'react';
import {
  Download,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  Share2,
  Volume2,
} from 'lucide-react';
import { formatDuration } from '../lib/audioEngine';

export interface ActiveAudioTrack {
  id: string;
  wavBlob: Blob;
  peaks: number[];
  durationSec: number;
  voiceName: string;
  languageLabel: string;
  styleLabel: string;
  chunkCount: number;
  createdAt: number;
}

interface AudioPlayerCardProps {
  track: ActiveAudioTrack | null;
  defaultSpeed: number;
  autoPlayTrigger: number;
  onStopPreview?: () => void;
}

const SPEED_OPTIONS = [0.75, 1, 1.25, 1.5, 2] as const;

export const AudioPlayerCard: React.FC<AudioPlayerCardProps> = ({
  track,
  defaultSpeed,
  autoPlayTrigger,
  onStopPreview,
}) => {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const waveformRef = useRef<HTMLDivElement | null>(null);
  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [playbackRate, setPlaybackRate] = useState<number>(defaultSpeed);
  const [shareNote, setShareNote] = useState<string | null>(null);
  const isScrubbingRef = useRef(false);
  const lastAutoPlayedTriggerRef = useRef(0);

  useEffect(() => {
    setPlaybackRate(defaultSpeed);
    if (audioRef.current) {
      audioRef.current.playbackRate = defaultSpeed;
    }
  }, [defaultSpeed]);

  useEffect(() => {
    if (!track) {
      setObjectUrl(null);
      setIsPlaying(false);
      setCurrentTime(0);
      setDuration(0);
      return;
    }

    const url = URL.createObjectURL(track.wavBlob);
    setObjectUrl(url);
    setCurrentTime(0);
    setDuration(track.durationSec);
    setIsPlaying(false);

    return () => {
      URL.revokeObjectURL(url);
    };
  }, [track]);

  // Auto-play only when a new autoPlayTrigger increment occurs
  useEffect(() => {
    if (
      !objectUrl ||
      autoPlayTrigger === 0 ||
      autoPlayTrigger === lastAutoPlayedTriggerRef.current
    ) {
      return;
    }
    const audio = audioRef.current;
    if (!audio) return;

    lastAutoPlayedTriggerRef.current = autoPlayTrigger;
    audio.playbackRate = playbackRate;
    onStopPreview?.();
    const playPromise = audio.play();
    if (playPromise) {
      playPromise.catch(() => {
        // Autoplay policy blocked; user can press Play manually
      });
    }
  }, [objectUrl, autoPlayTrigger]);

  if (!track) {
    return null;
  }

  const effectiveDuration = duration > 0 ? duration : track.durationSec || 1;
  const progress = Math.min(1, Math.max(0, currentTime / effectiveDuration));

  const togglePlay = async () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (audio.paused) {
      onStopPreview?.();
      audio.playbackRate = playbackRate;
      try {
        await audio.play();
      } catch {
        // Ignore play error
      }
    } else {
      audio.pause();
    }
  };

  const skipBy = (delta: number) => {
    const audio = audioRef.current;
    if (!audio) return;
    const next = Math.min(effectiveDuration, Math.max(0, audio.currentTime + delta));
    audio.currentTime = next;
    setCurrentTime(next);
  };

  const cycleSpeed = () => {
    const idx = SPEED_OPTIONS.indexOf(playbackRate as (typeof SPEED_OPTIONS)[number]);
    const next = SPEED_OPTIONS[(idx + 1) % SPEED_OPTIONS.length];
    setPlaybackRate(next);
    if (audioRef.current) {
      audioRef.current.playbackRate = next;
    }
  };

  const seekFromClientX = (clientX: number) => {
    const el = waveformRef.current;
    const audio = audioRef.current;
    if (!el || !audio) return;
    const rect = el.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    const target = ratio * effectiveDuration;
    audio.currentTime = target;
    setCurrentTime(target);
  };

  const buildFileName = () => {
    const stamp = new Date(track.createdAt)
      .toISOString()
      .replace(/[-:T]/g, '')
      .slice(0, 12);
    return `vox-${track.voiceName.toLowerCase()}-${stamp}.wav`;
  };

  const handleDownload = () => {
    const url = objectUrl ?? URL.createObjectURL(track.wavBlob);
    const a = document.createElement('a');
    a.href = url;
    a.download = buildFileName();
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    if (!objectUrl) {
      window.setTimeout(() => URL.revokeObjectURL(url), 1500);
    }
  };

  const handleShare = async () => {
    const file = new File([track.wavBlob], buildFileName(), { type: 'audio/wav' });
    const nav = navigator as Navigator & {
      canShare?: (data: { files?: File[] }) => boolean;
    };
    if (nav.share && nav.canShare?.({ files: [file] })) {
      try {
        await nav.share({
          title: `VOX — ${track.voiceName}`,
          files: [file],
        });
        return;
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return;
        }
        // Fall through to WAV download if share API is blocked in an embedded context
      }
    }
    handleDownload();
    setShareNote('Saved WAV file');
    window.setTimeout(() => setShareNote(null), 2200);
  };

  const peaks = track.peaks.length > 0 ? track.peaks : Array.from({ length: 64 }, () => 0.25);

  return (
    <section
      aria-label="Studio Audio Player"
      className="bg-studio-card border border-studio-border rounded-2xl p-4 sm:p-5 space-y-4"
    >
      <audio
        ref={audioRef}
        src={objectUrl ?? undefined}
        preload="metadata"
        onPlay={() => setIsPlaying(true)}
        onPause={() => setIsPlaying(false)}
        onEnded={() => {
          setIsPlaying(false);
          setCurrentTime(effectiveDuration);
        }}
        onLoadedMetadata={(e) => {
          const d = e.currentTarget.duration;
          if (Number.isFinite(d) && d > 0) setDuration(d);
          e.currentTarget.playbackRate = playbackRate;
        }}
        onTimeUpdate={(e) => {
          if (!isScrubbingRef.current) {
            setCurrentTime(e.currentTarget.currentTime);
          }
        }}
      />

      {/* Top Row: Voice & Metadata + Download / Share */}
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Volume2 className="w-4 h-4 text-studio-accent shrink-0" />
            <h3 className="font-display text-sm font-semibold text-studio-text truncate">
              {track.voiceName}
            </h3>
          </div>
          <p className="text-xs text-studio-muted truncate mt-1">
            <span>{track.styleLabel}</span>
            <span aria-hidden="true" className="mx-1.5">·</span>
            <span>{track.languageLabel}</span>
            <span aria-hidden="true" className="mx-1.5">·</span>
            <span className="font-mono">24 kHz WAV</span>
            {track.chunkCount > 1 && (
              <>
                <span aria-hidden="true" className="mx-1.5">·</span>
                <span className="font-mono">{track.chunkCount} parts</span>
              </>
            )}
          </p>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => void handleShare()}
            aria-label="Share audio"
            title="Share audio"
            className="min-w-[40px] min-h-[40px] rounded-xl text-studio-muted hover:text-studio-text hover:bg-studio-surface flex items-center justify-center transition-colors focus-visible:outline-2 focus-visible:outline-studio-accent"
          >
            <Share2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={handleDownload}
            className="min-h-[40px] px-3 py-1.5 rounded-xl bg-studio-surface hover:bg-studio-surface-hover border border-studio-border text-xs font-medium text-studio-text flex items-center gap-1.5 transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-studio-accent"
          >
            <Download className="w-3.5 h-3.5 text-studio-accent" />
            <span>{shareNote ?? 'WAV'}</span>
          </button>
        </div>
      </div>

      {/* Interactive Studio Waveform Scrubber */}
      <div
        ref={waveformRef}
        role="slider"
        tabIndex={0}
        aria-label="Audio playback position"
        aria-valuemin={0}
        aria-valuemax={Math.round(effectiveDuration)}
        aria-valuenow={Math.round(currentTime)}
        onPointerDown={(e) => {
          isScrubbingRef.current = true;
          e.currentTarget.setPointerCapture(e.pointerId);
          seekFromClientX(e.clientX);
        }}
        onPointerMove={(e) => {
          if (isScrubbingRef.current) {
            seekFromClientX(e.clientX);
          }
        }}
        onPointerUp={(e) => {
          isScrubbingRef.current = false;
          if (e.currentTarget.hasPointerCapture(e.pointerId)) {
            e.currentTarget.releasePointerCapture(e.pointerId);
          }
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowRight') skipBy(5);
          if (e.key === 'ArrowLeft') skipBy(-5);
          if (e.key === ' ') {
            e.preventDefault();
            void togglePlay();
          }
        }}
        className="relative h-14 px-2.5 py-2 rounded-xl bg-studio-surface border border-studio-border/80 flex items-center gap-[2px] cursor-pointer select-none touch-none focus-visible:outline-2 focus-visible:outline-studio-accent"
      >
        {peaks.map((amp, index) => {
          const barRatio = index / peaks.length;
          const isPlayed = barRatio <= progress;
          const isPlayhead =
            Math.abs(barRatio - progress) < 1 / peaks.length && currentTime > 0;
          const heightPct = Math.round(Math.max(14, amp * 100));

          return (
            <div
              key={index}
              className="flex-1 h-full flex items-center justify-center"
            >
              <div
                style={{ height: `${heightPct}%` }}
                className={`w-full max-w-[3.5px] rounded-full transition-colors duration-100 ${
                  isPlayhead
                    ? 'bg-studio-warm'
                    : isPlayed
                      ? 'bg-studio-accent'
                      : 'bg-studio-border'
                }`}
              />
            </div>
          );
        })}
      </div>

      {/* Transport Controls & Timecode */}
      <div className="flex items-center justify-between gap-2">
        <span className="font-mono text-xs tabular-nums text-studio-muted min-w-[82px]">
          <span className="text-studio-text font-medium">{formatDuration(currentTime)}</span>
          <span className="mx-1">/</span>
          <span>{formatDuration(effectiveDuration)}</span>
        </span>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => skipBy(-10)}
            aria-label="Rewind 10 seconds"
            title="Back 10s"
            className="min-w-[44px] min-h-[44px] rounded-xl text-studio-muted hover:text-studio-text hover:bg-studio-surface flex items-center justify-center transition-colors focus-visible:outline-2 focus-visible:outline-studio-accent"
          >
            <RotateCcw className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => void togglePlay()}
            aria-label={isPlaying ? 'Pause audio' : 'Play audio'}
            className="w-12 h-12 rounded-full bg-studio-accent hover:bg-studio-accent-hover text-studio-on-accent flex items-center justify-center shadow-sm active:scale-95 transition-all focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-studio-accent"
          >
            {isPlaying ? (
              <Pause className="w-5 h-5 fill-current" />
            ) : (
              <Play className="w-5 h-5 fill-current translate-x-0.5" />
            )}
          </button>

          <button
            type="button"
            onClick={() => skipBy(10)}
            aria-label="Forward 10 seconds"
            title="Forward 10s"
            className="min-w-[44px] min-h-[44px] rounded-xl text-studio-muted hover:text-studio-text hover:bg-studio-surface flex items-center justify-center transition-colors focus-visible:outline-2 focus-visible:outline-studio-accent"
          >
            <RotateCw className="w-4 h-4" />
          </button>
        </div>

        <div className="min-w-[82px] flex justify-end">
          <button
            type="button"
            onClick={cycleSpeed}
            aria-label={`Playback speed ${playbackRate}x. Tap to change.`}
            className="min-h-[38px] px-2.5 py-1 rounded-lg bg-studio-surface hover:bg-studio-surface-hover border border-studio-border font-mono text-xs font-medium tabular-nums text-studio-text transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-studio-accent"
          >
            {playbackRate}x
          </button>
        </div>
      </div>
    </section>
  );
};
