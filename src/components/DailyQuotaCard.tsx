import React, { useEffect, useState } from 'react';
import { ChevronRight, ExternalLink, Gauge } from 'lucide-react';
import {
  CHARS_PER_SPEECH_CHUNK,
  FREE_TIER_DAILY_LIMIT,
  PAID_TIER_DAILY_LIMIT,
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
  onChangeTier: (tier: 'free' | 'paid') => void;
}

const MODEL_ORDER: TtsModelId[] = [
  'gemini-3.8-flash-lite-tts',
  'gemini-3.8-flash-tts',
];

export const DailyQuotaCard: React.FC<DailyQuotaCardProps> = ({
  quota,
  activeModelPreference,
  onChangeTier,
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
            const isLow =
              rem.remainingSpeeches <= Math.max(2, Math.floor(rec.dailyLimit * 0.2));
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
                      rem.remainingSpeeches === 0 || isLow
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
          <span>Auto-tracked · Resets in {resetInfo.countdown}</span>
          <span>12:00 AM PT ({resetInfo.localResetTime})</span>
        </div>
      </section>

      {/* Automatic Daily Quota Details Sheet */}
      <StudioSheet
        open={sheetOpen}
        onClose={() => setSheetOpen(false)}
        title="Daily Quota & Usage"
        subtitle={`Automatic tracking · Resets in ${resetInfo.countdown} (${resetInfo.localResetTime} local)`}
        maxWidthClass="md:max-w-lg"
      >
        <div className="p-5 space-y-5 pb-safe">
          {/* Combined Remaining Totals */}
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

          {/* Per-Model Automatic Live Breakdown */}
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
                      {rem.remainingSpeeches.toLocaleString()} / {rec.dailyLimit.toLocaleString()} left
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

                  <div className="grid grid-cols-2 gap-2 pt-1 text-xs font-mono tabular-nums">
                    <div>
                      <span className="text-[11px] text-studio-muted font-sans block">
                        Remaining capacity
                      </span>
                      <span className="text-studio-text">
                        ~{rem.remainingWords.toLocaleString()}w · {rem.remainingChars.toLocaleString()}c
                      </span>
                    </div>
                    <div className="text-right">
                      <span className="text-[11px] text-studio-muted font-sans block">
                        Used today
                      </span>
                      <span className="text-studio-text">
                        {rec.usedRequests.toLocaleString()} req · {rec.usedWords.toLocaleString()}w
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* API Key Tier Switch (Free vs Paid) */}
          <div className="space-y-2">
            <h3 className="font-display text-xs font-semibold text-studio-muted">
              API Key Plan Tier
            </h3>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                aria-pressed={quota.tier === 'free'}
                onClick={() => onChangeTier('free')}
                className={`min-h-[42px] px-3 py-2 rounded-xl border text-xs font-medium transition-colors ${
                  quota.tier === 'free'
                    ? 'bg-studio-accent-soft border-studio-accent text-studio-accent font-semibold'
                    : 'bg-studio-surface border-studio-border text-studio-text hover:bg-studio-surface-hover'
                }`}
              >
                Free Tier ({FREE_TIER_DAILY_LIMIT} / model)
              </button>
              <button
                type="button"
                aria-pressed={quota.tier === 'paid'}
                onClick={() => onChangeTier('paid')}
                className={`min-h-[42px] px-3 py-2 rounded-xl border text-xs font-medium transition-colors ${
                  quota.tier === 'paid'
                    ? 'bg-studio-accent-soft border-studio-accent text-studio-accent font-semibold'
                    : 'bg-studio-surface border-studio-border text-studio-text hover:bg-studio-surface-hover'
                }`}
              >
                Paid Tier ({PAID_TIER_DAILY_LIMIT.toLocaleString()} / model)
              </button>
            </div>
          </div>

          {/* Live AI Studio Rate-Limit Dashboard Link & Note */}
          <div className="space-y-3 pt-2 border-t border-studio-border">
            <a
              href="https://ai.dev/rate-limit"
              target="_blank"
              rel="noopener noreferrer"
              className="w-full min-h-[42px] px-4 py-2 rounded-xl bg-studio-accent-soft text-studio-accent hover:bg-studio-accent hover:text-studio-on-accent text-xs font-semibold flex items-center justify-center gap-2 transition-colors"
            >
              <span>View Official Quota in Google AI Studio</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>

            <p className="text-[11px] text-studio-muted leading-relaxed">
              VOX automatically tracks every synthesis request, voice preview, failover, and
              Gemini daily limit response across sessions and resets at midnight Pacific Time
              ({resetInfo.localResetTime} local). Capacity estimates use{' '}
              {CHARS_PER_SPEECH_CHUNK.toLocaleString()} characters (~{WORDS_PER_SPEECH_CHUNK}{' '}
              words) per speech chunk. Because Google&apos;s Gemini API does not expose a live
              remaining-quota endpoint, usage made outside VOX with the same key appears only in
              Google AI Studio until a daily limit is reached.
            </p>
          </div>
        </div>
      </StudioSheet>
    </>
  );
};
