import React, { useEffect, useState } from 'react';
import {
  ChevronRight,
  ExternalLink,
  Gauge,
  Minus,
  Plus,
  RotateCcw,
} from 'lucide-react';
import {
  CHARS_PER_SPEECH_CHUNK,
  FREE_TIER_DAILY_LIMIT,
  WORDS_PER_SPEECH_CHUNK,
  computeModelRemaining,
  formatResetCountdown,
  type DailyQuotaState,
  type TtsModelId,
} from '../lib/quotaTracker';
import { StudioSheet } from './StudioSheet';

interface DailyQuotaCardProps {
  quota: DailyQuotaState;
  activeModelPreference: 'lite' | 'expressive';
  onUpdateQuota: (next: DailyQuotaState) => void;
  onResetToday: () => void;
}

const MODEL_ORDER: TtsModelId[] = [
  'gemini-3.8-flash-lite-tts',
  'gemini-3.8-flash-tts',
];

export const DailyQuotaCard: React.FC<DailyQuotaCardProps> = ({
  quota,
  activeModelPreference,
  onUpdateQuota,
  onResetToday,
}) => {
  const [sheetOpen, setSheetOpen] = useState(false);
  const [resetInfo, setResetInfo] = useState(() => formatResetCountdown());

  useEffect(() => {
    const update = () => setResetInfo(formatResetCountdown());
    const id = window.setInterval(update, 60_000);
    return () => window.clearInterval(id);
  }, []);

  const lite = quota.models['gemini-3.8-flash-lite-tts'];
  const flash = quota.models['gemini-3.8-flash-tts'];
  const liteRem = computeModelRemaining(lite);
  const flashRem = computeModelRemaining(flash);

  const totalRemainingSpeeches =
    liteRem.remainingSpeeches + flashRem.remainingSpeeches;
  const totalRemainingWords = liteRem.remainingWords + flashRem.remainingWords;
  const totalRemainingChars = liteRem.remainingChars + flashRem.remainingChars;

  const updateModelField = (
    modelId: TtsModelId,
    patch: Partial<{ dailyLimit: number; usedRequests: number; exhaustedToday: boolean }>
  ) => {
    const current = quota.models[modelId];
    const nextLimit = Math.max(
      1,
      Math.min(100000, patch.dailyLimit ?? current.dailyLimit)
    );
    const nextUsed = Math.max(
      0,
      Math.min(nextLimit, patch.usedRequests ?? current.usedRequests)
    );
    const nextExhausted =
      patch.exhaustedToday !== undefined
        ? patch.exhaustedToday
        : nextUsed >= nextLimit;

    onUpdateQuota({
      ...quota,
      models: {
        ...quota.models,
        [modelId]: {
          ...current,
          dailyLimit: nextLimit,
          usedRequests: nextUsed,
          exhaustedToday: nextExhausted,
        },
      },
    });
  };

  const applyTierPreset = (limitPerModel: number) => {
    onUpdateQuota({
      ...quota,
      models: {
        'gemini-3.8-flash-lite-tts': {
          ...lite,
          dailyLimit: limitPerModel,
          exhaustedToday: lite.usedRequests >= limitPerModel,
        },
        'gemini-3.8-flash-tts': {
          ...flash,
          dailyLimit: limitPerModel,
          exhaustedToday: flash.usedRequests >= limitPerModel,
        },
      },
    });
  };

  return (
    <>
      <section
        aria-label="Daily Speech Quota"
        className="bg-studio-card border border-studio-border rounded-2xl p-4 sm:p-5 space-y-3.5"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Gauge className="w-4 h-4 text-studio-accent shrink-0" />
            <h2 className="font-display text-sm font-semibold text-studio-text whitespace-nowrap">
              Daily Quota
            </h2>
          </div>

          <button
            type="button"
            onClick={() => setSheetOpen(true)}
            className="min-h-[36px] px-2.5 -mr-2 rounded-lg text-xs font-semibold text-studio-accent hover:bg-studio-accent-soft flex items-center gap-1 transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-studio-accent"
          >
            <span>Details</span>
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Combined Remaining Summary */}
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
          <div className="flex items-baseline gap-1.5 font-mono tabular-nums">
            <span
              className={`text-lg font-semibold ${
                totalRemainingSpeeches === 0
                  ? 'text-studio-warm'
                  : 'text-studio-text'
              }`}
            >
              {totalRemainingSpeeches.toLocaleString()}
            </span>
            <span className="text-xs text-studio-muted">
              {totalRemainingSpeeches === 1 ? 'speech left today' : 'speeches left today'}
            </span>
          </div>

          <span className="font-mono text-[11px] tabular-nums text-studio-muted">
            ~{totalRemainingWords.toLocaleString()} words · {totalRemainingChars.toLocaleString()} chars
          </span>
        </div>

        {/* Per-model Breakdown (Flash Lite & Flash) */}
        <div className="divide-y divide-studio-border/70 border-t border-studio-border/70 pt-1">
          {MODEL_ORDER.map((id) => {
            const rec = quota.models[id];
            const rem = computeModelRemaining(rec);
            const isPreferred =
              (id === 'gemini-3.8-flash-lite-tts' && activeModelPreference === 'lite') ||
              (id === 'gemini-3.8-flash-tts' && activeModelPreference === 'expressive');
            const isLow = rem.remainingSpeeches <= Math.max(2, Math.floor(rec.dailyLimit * 0.2));
            const remainingPct =
              rec.dailyLimit > 0
                ? Math.round((rem.remainingSpeeches / rec.dailyLimit) * 100)
                : 0;

            return (
              <div key={id} className="py-2.5 first:pt-2 last:pb-0 space-y-1.5">
                <div className="flex items-baseline justify-between gap-2 text-xs">
                  <div className="flex items-baseline gap-1.5 min-w-0">
                    <span className="font-display font-semibold text-studio-text truncate">
                      {rec.shortName}
                    </span>
                    {isPreferred && (
                      <span className="text-[11px] text-studio-accent whitespace-nowrap">
                        Primary
                      </span>
                    )}
                  </div>

                  <span
                    className={`font-mono tabular-nums font-medium whitespace-nowrap ${
                      rem.remainingSpeeches === 0
                        ? 'text-studio-warm'
                        : isLow
                          ? 'text-studio-warm'
                          : 'text-studio-text'
                    }`}
                  >
                    {rem.remainingSpeeches.toLocaleString()} / {rec.dailyLimit.toLocaleString()} left
                  </span>
                </div>

                {/* Remaining Capacity Bar */}
                <div className="h-1.5 w-full rounded-full bg-studio-surface overflow-hidden">
                  <div
                    style={{ width: `${remainingPct}%` }}
                    className={`h-full rounded-full transition-all duration-300 ${
                      rem.remainingSpeeches === 0 || isLow
                        ? 'bg-studio-warm'
                        : 'bg-studio-accent'
                    }`}
                  />
                </div>

                <div className="flex items-center justify-between gap-2 text-[11px] text-studio-muted font-mono tabular-nums">
                  {rem.remainingSpeeches === 0 ? (
                    <span className="text-studio-warm">Daily limit reached</span>
                  ) : (
                    <span>
                      ~{rem.remainingWords.toLocaleString()} words · {rem.remainingChars.toLocaleString()} chars
                    </span>
                  )}
                  <span>{rec.usedRequests.toLocaleString()} used</span>
                </div>
              </div>
            );
          })}
        </div>

        {/* Reset Countdown Footer */}
        <div className="flex items-center justify-between gap-2 pt-1 text-[11px] text-studio-muted border-t border-studio-border/60">
          <span>Resets in {resetInfo.countdown}</span>
          <span>12:00 AM PT ({resetInfo.localResetTime} local)</span>
        </div>
      </section>

      {/* Detailed Daily Quota & Calibration Sheet */}
      <StudioSheet
        open={sheetOpen}
        onClose={() => setSheetOpen(false)}
        title="Daily Quota & Usage"
        subtitle={`Pacific Day ${quota.pacificDate} · Resets in ${resetInfo.countdown}`}
        maxWidthClass="md:max-w-lg"
      >
        <div className="p-5 space-y-5 pb-safe">
          {/* Combined Totals */}
          <div className="grid grid-cols-3 gap-2.5">
            <div className="p-3 rounded-xl bg-studio-surface border border-studio-border">
              <p className="text-[11px] text-studio-muted">Speeches left</p>
              <p className="font-mono text-lg font-semibold tabular-nums text-studio-text mt-1">
                {totalRemainingSpeeches.toLocaleString()}
              </p>
            </div>
            <div className="p-3 rounded-xl bg-studio-surface border border-studio-border">
              <p className="text-[11px] text-studio-muted">Est. words</p>
              <p className="font-mono text-lg font-semibold tabular-nums text-studio-text mt-1">
                ~{totalRemainingWords.toLocaleString()}
              </p>
            </div>
            <div className="p-3 rounded-xl bg-studio-surface border border-studio-border">
              <p className="text-[11px] text-studio-muted">Max chars</p>
              <p className="font-mono text-lg font-semibold tabular-nums text-studio-text mt-1">
                {totalRemainingChars.toLocaleString()}
              </p>
            </div>
          </div>

          {/* Per-Model Detailed Cards & Calibration */}
          <div className="space-y-3">
            {MODEL_ORDER.map((id) => {
              const rec = quota.models[id];
              const rem = computeModelRemaining(rec);
              const remainingPct =
                rec.dailyLimit > 0
                  ? Math.round((rem.remainingSpeeches / rec.dailyLimit) * 100)
                  : 0;

              return (
                <div
                  key={id}
                  className="p-4 rounded-xl bg-studio-surface border border-studio-border space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="font-display text-sm font-semibold text-studio-text">
                        Gemini 3.8 {rec.shortName} TTS
                      </h3>
                      <p className="font-mono text-[11px] text-studio-muted truncate mt-0.5">
                        {rec.modelId}
                      </p>
                    </div>
                    <span
                      className={`font-mono text-xs font-semibold tabular-nums whitespace-nowrap ${
                        rem.remainingSpeeches === 0
                          ? 'text-studio-warm'
                          : 'text-studio-accent'
                      }`}
                    >
                      {rem.remainingSpeeches.toLocaleString()} left
                    </span>
                  </div>

                  <div className="h-1.5 w-full rounded-full bg-studio-card overflow-hidden">
                    <div
                      style={{ width: `${remainingPct}%` }}
                      className={`h-full rounded-full transition-all duration-300 ${
                        rem.remainingSpeeches === 0
                          ? 'bg-studio-warm'
                          : 'bg-studio-accent'
                      }`}
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-studio-muted font-mono tabular-nums">
                    <span>
                      Left: ~{rem.remainingWords.toLocaleString()} words ·{' '}
                      {rem.remainingChars.toLocaleString()} chars
                    </span>
                    <span>
                      Used: {rec.usedWords.toLocaleString()}w · {rec.usedChars.toLocaleString()}c
                    </span>
                  </div>

                  {/* Calibration Controls (Used Today & Daily Limit) */}
                  <div className="grid grid-cols-2 gap-2.5 pt-1 border-t border-studio-border/80">
                    <div className="space-y-1">
                      <span className="text-[11px] text-studio-muted block">
                        Used today
                      </span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          aria-label={`Decrease ${rec.shortName} used count`}
                          onClick={() =>
                            updateModelField(id, {
                              usedRequests: Math.max(0, rec.usedRequests - 1),
                              exhaustedToday: false,
                            })
                          }
                          className="w-9 h-9 rounded-lg bg-studio-card border border-studio-border flex items-center justify-center text-studio-text hover:border-studio-accent"
                        >
                          <Minus className="w-3.5 h-3.5" />
                        </button>
                        <input
                          type="number"
                          min={0}
                          max={rec.dailyLimit}
                          value={rec.usedRequests}
                          onChange={(e) => {
                            const val = Math.max(0, Number(e.target.value) || 0);
                            updateModelField(id, {
                              usedRequests: val,
                              exhaustedToday: val >= rec.dailyLimit,
                            });
                          }}
                          aria-label={`${rec.shortName} requests used today`}
                          className="w-full h-9 rounded-lg bg-studio-card border border-studio-border text-center font-mono text-xs tabular-nums text-studio-text focus:outline-none focus:border-studio-accent"
                        />
                        <button
                          type="button"
                          aria-label={`Increase ${rec.shortName} used count`}
                          onClick={() =>
                            updateModelField(id, {
                              usedRequests: Math.min(rec.dailyLimit, rec.usedRequests + 1),
                            })
                          }
                          className="w-9 h-9 rounded-lg bg-studio-card border border-studio-border flex items-center justify-center text-studio-text hover:border-studio-accent"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="space-y-1">
                      <span className="text-[11px] text-studio-muted block">
                        Daily limit (RPD)
                      </span>
                      <input
                        type="number"
                        min={1}
                        max={100000}
                        value={rec.dailyLimit}
                        onChange={(e) =>
                          updateModelField(id, {
                            dailyLimit: Math.max(1, Number(e.target.value) || 1),
                          })
                        }
                        aria-label={`${rec.shortName} daily request limit`}
                        className="w-full h-9 px-3 rounded-lg bg-studio-card border border-studio-border font-mono text-xs tabular-nums text-studio-text focus:outline-none focus:border-studio-accent"
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Tier Presets & Reset */}
          <div className="space-y-2.5">
            <h3 className="font-display text-xs font-semibold text-studio-muted">
              Quick Tier Presets
            </h3>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => applyTierPreset(FREE_TIER_DAILY_LIMIT)}
                className={`min-h-[42px] px-3 py-2 rounded-xl border text-xs font-medium transition-colors ${
                  lite.dailyLimit === FREE_TIER_DAILY_LIMIT &&
                  flash.dailyLimit === FREE_TIER_DAILY_LIMIT
                    ? 'bg-studio-accent-soft border-studio-accent text-studio-accent font-semibold'
                    : 'bg-studio-surface border-studio-border text-studio-text hover:bg-studio-surface-hover'
                }`}
              >
                Free Tier (10 / model)
              </button>
              <button
                type="button"
                onClick={() => applyTierPreset(1000)}
                className={`min-h-[42px] px-3 py-2 rounded-xl border text-xs font-medium transition-colors ${
                  lite.dailyLimit === 1000 && flash.dailyLimit === 1000
                    ? 'bg-studio-accent-soft border-studio-accent text-studio-accent font-semibold'
                    : 'bg-studio-surface border-studio-border text-studio-text hover:bg-studio-surface-hover'
                }`}
              >
                Paid Tier (1,000 / model)
              </button>
            </div>
          </div>

          {/* Actions & Honest Methodology Note */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-studio-border">
            <button
              type="button"
              onClick={onResetToday}
              className="min-h-[40px] px-3 py-1.5 rounded-xl bg-studio-surface border border-studio-border text-xs font-medium text-studio-muted hover:text-studio-text flex items-center gap-1.5 transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset local counters
            </button>

            <a
              href="https://ai.dev/rate-limit"
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[40px] px-3 py-1.5 rounded-xl bg-studio-accent-soft text-studio-accent hover:bg-studio-accent hover:text-studio-on-accent text-xs font-semibold flex items-center gap-1.5 transition-colors"
            >
              <span>Check live AI Studio limits</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>

          <p className="text-[11px] text-studio-muted leading-relaxed">
            Estimates assume up to {CHARS_PER_SPEECH_CHUNK.toLocaleString()} characters
            (~{WORDS_PER_SPEECH_CHUNK} words) per speech request. Counts reset
            automatically at midnight Pacific Time ({resetInfo.localResetTime} local) and
            auto-sync whenever Gemini reports a daily limit on a model.
          </p>
        </div>
      </StudioSheet>
    </>
  );
};
