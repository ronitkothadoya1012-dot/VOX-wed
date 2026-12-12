import type { HistoryItem } from './storage';

export type TtsModelId = 'gemini-3.8-flash-lite-tts' | 'gemini-3.8-flash-tts';

export interface ExhaustedModelSignal {
  model: string;
  quotaLimit: number | null;
  retryAfterSec: number | null;
}

export interface ServerModelQuota {
  usedRequests: number;
  usedChars: number;
  usedWords: number;
  exhaustedToday: boolean;
  detectedLimit: number | null;
}

export interface ServerQuotaSnapshot {
  pacificDate: string;
  models: Record<TtsModelId, ServerModelQuota>;
}

export interface ModelQuotaRecord {
  modelId: TtsModelId;
  shortName: string;
  dailyLimit: number;
  usedRequests: number;
  usedChars: number;
  usedWords: number;
  exhaustedToday: boolean;
  autoDetectedLimit: boolean;
}

export interface DailyQuotaState {
  pacificDate: string;
  tier: 'free' | 'paid';
  models: Record<TtsModelId, ModelQuotaRecord>;
}

export const CHARS_PER_SPEECH_CHUNK = 1200;
export const WORDS_PER_SPEECH_CHUNK = 200;
export const FREE_TIER_DAILY_LIMIT = 10;
export const PAID_TIER_DAILY_LIMIT = 1000;

const STORAGE_KEY = 'vox_daily_quota_v2';

export function getPacificDateKey(date = new Date()): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Los_Angeles',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(date);
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

export function getNextPacificMidnight(now = new Date()): Date {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Los_Angeles',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(now);

  const get = (type: string) =>
    Number(parts.find((p) => p.type === type)?.value ?? 0);

  const hours = get('hour') % 24;
  const minutes = get('minute');
  const seconds = get('second');

  const elapsedSec = hours * 3600 + minutes * 60 + seconds;
  const remainingSec = Math.max(1, 24 * 3600 - elapsedSec);
  return new Date(now.getTime() + remainingSec * 1000);
}

export function formatResetCountdown(now = new Date()): {
  countdown: string;
  localResetTime: string;
} {
  const nextReset = getNextPacificMidnight(now);
  const diffSec = Math.max(0, Math.floor((nextReset.getTime() - now.getTime()) / 1000));
  const hours = Math.floor(diffSec / 3600);
  const mins = Math.floor((diffSec % 3600) / 60);

  const countdown = hours > 0 ? `${hours}h ${mins}m` : `${Math.max(1, mins)}m`;
  const localResetTime = nextReset.toLocaleTimeString(undefined, {
    hour: 'numeric',
    minute: '2-digit',
  });

  return { countdown, localResetTime };
}

export function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  const cjk = trimmed.match(/[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uac00-\ud7af]/g);
  const cjkWords = cjk ? Math.ceil(cjk.length / 2) : 0;
  const nonCjk = trimmed.replace(
    /[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uac00-\ud7af]/g,
    ' '
  );
  const spaceWords = nonCjk.trim().split(/\s+/).filter(Boolean).length;
  return cjkWords + spaceWords;
}

export function isKnownTtsModel(model: string): model is TtsModelId {
  return model === 'gemini-3.8-flash-lite-tts' || model === 'gemini-3.8-flash-tts';
}

function createFreshState(
  pacificDate: string,
  tier: 'free' | 'paid' = 'free'
): DailyQuotaState {
  const defaultLimit =
    tier === 'paid' ? PAID_TIER_DAILY_LIMIT : FREE_TIER_DAILY_LIMIT;
  return {
    pacificDate,
    tier,
    models: {
      'gemini-3.8-flash-lite-tts': {
        modelId: 'gemini-3.8-flash-lite-tts',
        shortName: 'Flash Lite',
        dailyLimit: defaultLimit,
        usedRequests: 0,
        usedChars: 0,
        usedWords: 0,
        exhaustedToday: false,
        autoDetectedLimit: false,
      },
      'gemini-3.8-flash-tts': {
        modelId: 'gemini-3.8-flash-tts',
        shortName: 'Flash',
        dailyLimit: defaultLimit,
        usedRequests: 0,
        usedChars: 0,
        usedWords: 0,
        exhaustedToday: false,
        autoDetectedLimit: false,
      },
    },
  };
}

export function loadDailyQuotaState(): DailyQuotaState {
  const todayPT = getPacificDateKey();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createFreshState(todayPT, 'free');
    const parsed = JSON.parse(raw) as Partial<DailyQuotaState>;
    const tier: 'free' | 'paid' = parsed.tier === 'paid' ? 'paid' : 'free';

    if (parsed.pacificDate !== todayPT || !parsed.models) {
      const fresh = createFreshState(todayPT, tier);
      saveDailyQuotaState(fresh);
      return fresh;
    }

    const base = createFreshState(todayPT, tier);
    for (const id of [
      'gemini-3.8-flash-lite-tts',
      'gemini-3.8-flash-tts',
    ] as TtsModelId[]) {
      const saved = parsed.models[id];
      if (saved) {
        base.models[id] = {
          ...base.models[id],
          dailyLimit: Math.max(1, Number(saved.dailyLimit) || base.models[id].dailyLimit),
          usedRequests: Math.max(0, Number(saved.usedRequests) || 0),
          usedChars: Math.max(0, Number(saved.usedChars) || 0),
          usedWords: Math.max(0, Number(saved.usedWords) || 0),
          exhaustedToday: Boolean(saved.exhaustedToday),
          autoDetectedLimit: Boolean(saved.autoDetectedLimit),
        };
      }
    }
    return base;
  } catch {
    return createFreshState(todayPT, 'free');
  }
}

export function saveDailyQuotaState(state: DailyQuotaState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage errors
  }
}

function cloneForToday(prev: DailyQuotaState): DailyQuotaState {
  const todayPT = getPacificDateKey();
  if (prev.pacificDate !== todayPT) {
    return createFreshState(todayPT, prev.tier);
  }
  return {
    ...prev,
    models: {
      'gemini-3.8-flash-lite-tts': { ...prev.models['gemini-3.8-flash-lite-tts'] },
      'gemini-3.8-flash-tts': { ...prev.models['gemini-3.8-flash-tts'] },
    },
  };
}

/**
 * Automatically reconciles local quota state with:
 * 1. The live server-side Pacific-day ledger (/api/quota)
 * 2. Today's saved recordings in IndexedDB history & cached voice previews
 */
export function autoReconcileQuota(
  prev: DailyQuotaState,
  options: {
    serverQuota?: ServerQuotaSnapshot | null;
    historyItems?: HistoryItem[];
    previewTimestamps?: number[];
  }
): DailyQuotaState {
  const next = cloneForToday(prev);
  const todayPT = next.pacificDate;

  // 1. Reconcile from IndexedDB History items & cached voice previews created on the current Pacific day
  if (
    (options.historyItems && options.historyItems.length > 0) ||
    (options.previewTimestamps && options.previewTimestamps.length > 0)
  ) {
    const historyTotals: Record<
      TtsModelId,
      { reqs: number; chars: number; words: number }
    > = {
      'gemini-3.8-flash-lite-tts': { reqs: 0, chars: 0, words: 0 },
      'gemini-3.8-flash-tts': { reqs: 0, chars: 0, words: 0 },
    };

    for (const item of options.historyItems ?? []) {
      if (getPacificDateKey(new Date(item.createdAt)) !== todayPT) continue;
      const modelId: TtsModelId = isKnownTtsModel(item.modelUsed)
        ? item.modelUsed
        : 'gemini-3.8-flash-lite-tts';
      historyTotals[modelId].reqs += Math.max(1, item.chunkCount || 1);
      historyTotals[modelId].chars += item.text.length;
      historyTotals[modelId].words += countWords(item.text);
    }

    // Include voice previews generated today (they default to Flash Lite)
    if (options.previewTimestamps && options.previewTimestamps.length > 0) {
      const todayPreviews = options.previewTimestamps.filter(
        (ts) => getPacificDateKey(new Date(ts)) === todayPT
      ).length;
      historyTotals['gemini-3.8-flash-lite-tts'].reqs += todayPreviews;
    }

    for (const id of [
      'gemini-3.8-flash-lite-tts',
      'gemini-3.8-flash-tts',
    ] as TtsModelId[]) {
      const rec = next.models[id];
      const h = historyTotals[id];
      rec.usedRequests = Math.max(rec.usedRequests, h.reqs);
      rec.usedChars = Math.max(rec.usedChars, h.chars);
      rec.usedWords = Math.max(rec.usedWords, h.words);
    }
  }

  // 2. Reconcile from Server-side Pacific-day ledger
  if (options.serverQuota && options.serverQuota.pacificDate === todayPT) {
    for (const id of [
      'gemini-3.8-flash-lite-tts',
      'gemini-3.8-flash-tts',
    ] as TtsModelId[]) {
      const srv = options.serverQuota.models[id];
      if (!srv) continue;
      const rec = next.models[id];

      if (srv.detectedLimit && srv.detectedLimit > 0) {
        rec.dailyLimit = srv.detectedLimit;
        rec.autoDetectedLimit = true;
      }

      rec.usedRequests = Math.max(rec.usedRequests, srv.usedRequests);
      rec.usedChars = Math.max(rec.usedChars, srv.usedChars);
      rec.usedWords = Math.max(rec.usedWords, srv.usedWords);

      if (srv.exhaustedToday) {
        rec.exhaustedToday = true;
        rec.usedRequests = Math.max(rec.usedRequests, rec.dailyLimit);
      }
    }
  }

  // Auto-detect paid tier if successful usage exceeds Free Tier 10/day cap
  for (const id of [
    'gemini-3.8-flash-lite-tts',
    'gemini-3.8-flash-tts',
  ] as TtsModelId[]) {
    const rec = next.models[id];
    if (rec.usedRequests > rec.dailyLimit && !rec.exhaustedToday) {
      next.tier = 'paid';
      rec.dailyLimit = Math.max(PAID_TIER_DAILY_LIMIT, rec.usedRequests);
    }
  }

  saveDailyQuotaState(next);
  return next;
}

export function applyQuotaSuccess(
  prev: DailyQuotaState,
  modelUsed: string,
  textSynthesized: string,
  exhaustedSignals?: ExhaustedModelSignal[],
  serverQuota?: ServerQuotaSnapshot | null
): DailyQuotaState {
  let next = cloneForToday(prev);

  if (exhaustedSignals && exhaustedSignals.length > 0) {
    next = applyQuotaExhaustion(next, exhaustedSignals);
  }

  if (isKnownTtsModel(modelUsed)) {
    const rec = next.models[modelUsed];
    rec.usedRequests += 1;
    rec.usedChars += textSynthesized.length;
    rec.usedWords += countWords(textSynthesized);
    rec.exhaustedToday = false;
    if (rec.usedRequests > rec.dailyLimit) {
      next.tier = 'paid';
      rec.dailyLimit = Math.max(PAID_TIER_DAILY_LIMIT, rec.usedRequests);
    }
  }

  if (serverQuota) {
    next = autoReconcileQuota(next, { serverQuota });
  } else {
    saveDailyQuotaState(next);
  }

  return next;
}

export function applyQuotaExhaustion(
  prev: DailyQuotaState,
  signals: ExhaustedModelSignal[],
  serverQuota?: ServerQuotaSnapshot | null
): DailyQuotaState {
  let next = cloneForToday(prev);

  for (const sig of signals) {
    if (!isKnownTtsModel(sig.model)) continue;
    const rec = next.models[sig.model];
    if (sig.quotaLimit && sig.quotaLimit > 0) {
      rec.dailyLimit = sig.quotaLimit;
      rec.autoDetectedLimit = true;
    }
    rec.usedRequests = Math.max(rec.usedRequests, rec.dailyLimit);
    rec.exhaustedToday = true;
  }

  if (serverQuota) {
    next = autoReconcileQuota(next, { serverQuota });
  } else {
    saveDailyQuotaState(next);
  }

  return next;
}

export function setQuotaTier(
  prev: DailyQuotaState,
  tier: 'free' | 'paid'
): DailyQuotaState {
  const next = cloneForToday(prev);
  const limit = tier === 'paid' ? PAID_TIER_DAILY_LIMIT : FREE_TIER_DAILY_LIMIT;
  next.tier = tier;
  for (const id of [
    'gemini-3.8-flash-lite-tts',
    'gemini-3.8-flash-tts',
  ] as TtsModelId[]) {
    const rec = next.models[id];
    rec.dailyLimit = limit;
    rec.autoDetectedLimit = false;
    if (tier === 'paid') {
      rec.exhaustedToday = false;
    } else {
      rec.exhaustedToday = rec.usedRequests >= limit;
    }
  }
  saveDailyQuotaState(next);
  return next;
}

export function computeModelRemaining(rec: ModelQuotaRecord) {
  const remainingSpeeches = rec.exhaustedToday
    ? 0
    : Math.max(0, rec.dailyLimit - rec.usedRequests);
  const remainingChars = remainingSpeeches * CHARS_PER_SPEECH_CHUNK;
  const remainingWords = remainingSpeeches * WORDS_PER_SPEECH_CHUNK;

  return {
    remainingSpeeches,
    remainingChars,
    remainingWords,
  };
}
