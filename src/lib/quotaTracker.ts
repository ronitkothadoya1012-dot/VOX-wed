export type TtsModelId = 'gemini-3.8-flash-lite-tts' | 'gemini-3.8-flash-tts';

export interface ExhaustedModelSignal {
  model: string;
  quotaLimit: number | null;
  retryAfterSec: number | null;
}

export interface ModelQuotaRecord {
  modelId: TtsModelId;
  shortName: string;
  dailyLimit: number;
  usedRequests: number;
  usedChars: number;
  usedWords: number;
  exhaustedToday: boolean;
}

export interface DailyQuotaState {
  pacificDate: string;
  models: Record<TtsModelId, ModelQuotaRecord>;
}

export const CHARS_PER_SPEECH_CHUNK = 1200;
export const WORDS_PER_SPEECH_CHUNK = 200; // ~200 words per 1,200-char chunk (~6 chars/word)
export const FREE_TIER_DAILY_LIMIT = 10;

const STORAGE_KEY = 'vox_daily_quota_v1';

/**
 * Gemini API daily RPD quotas reset at midnight Pacific Time (America/Los_Angeles).
 */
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

/**
 * Returns the exact next midnight in America/Los_Angeles as a UTC Date object.
 */
export function getNextPacificMidnight(now = new Date()): Date {
  // Format current PT time components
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

function createFreshState(
  pacificDate: string,
  prevLimits?: Partial<Record<TtsModelId, number>>
): DailyQuotaState {
  return {
    pacificDate,
    models: {
      'gemini-3.8-flash-lite-tts': {
        modelId: 'gemini-3.8-flash-lite-tts',
        shortName: 'Flash Lite',
        dailyLimit: prevLimits?.['gemini-3.8-flash-lite-tts'] ?? FREE_TIER_DAILY_LIMIT,
        usedRequests: 0,
        usedChars: 0,
        usedWords: 0,
        exhaustedToday: false,
      },
      'gemini-3.8-flash-tts': {
        modelId: 'gemini-3.8-flash-tts',
        shortName: 'Flash',
        dailyLimit: prevLimits?.['gemini-3.8-flash-tts'] ?? FREE_TIER_DAILY_LIMIT,
        usedRequests: 0,
        usedChars: 0,
        usedWords: 0,
        exhaustedToday: false,
      },
    },
  };
}

export function loadDailyQuotaState(): DailyQuotaState {
  const todayPT = getPacificDateKey();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createFreshState(todayPT);
    const parsed = JSON.parse(raw) as Partial<DailyQuotaState>;

    const prevLimits: Partial<Record<TtsModelId, number>> = {
      'gemini-3.8-flash-lite-tts':
        parsed.models?.['gemini-3.8-flash-lite-tts']?.dailyLimit ?? FREE_TIER_DAILY_LIMIT,
      'gemini-3.8-flash-tts':
        parsed.models?.['gemini-3.8-flash-tts']?.dailyLimit ?? FREE_TIER_DAILY_LIMIT,
    };

    // Auto-reset at midnight Pacific Time
    if (parsed.pacificDate !== todayPT || !parsed.models) {
      const fresh = createFreshState(todayPT, prevLimits);
      saveDailyQuotaState(fresh);
      return fresh;
    }

    const base = createFreshState(todayPT, prevLimits);
    for (const id of [
      'gemini-3.8-flash-lite-tts',
      'gemini-3.8-flash-tts',
    ] as TtsModelId[]) {
      const saved = parsed.models[id];
      if (saved) {
        base.models[id] = {
          ...base.models[id],
          dailyLimit: Math.max(1, Number(saved.dailyLimit) || FREE_TIER_DAILY_LIMIT),
          usedRequests: Math.max(0, Number(saved.usedRequests) || 0),
          usedChars: Math.max(0, Number(saved.usedChars) || 0),
          usedWords: Math.max(0, Number(saved.usedWords) || 0),
          exhaustedToday: Boolean(saved.exhaustedToday),
        };
      }
    }
    return base;
  } catch {
    return createFreshState(todayPT);
  }
}

export function saveDailyQuotaState(state: DailyQuotaState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage errors
  }
}

export function isKnownTtsModel(model: string): model is TtsModelId {
  return model === 'gemini-3.8-flash-lite-tts' || model === 'gemini-3.8-flash-tts';
}

export function applyQuotaSuccess(
  prev: DailyQuotaState,
  modelUsed: string,
  textSynthesized: string,
  exhaustedSignals?: ExhaustedModelSignal[]
): DailyQuotaState {
  const todayPT = getPacificDateKey();
  let next =
    prev.pacificDate === todayPT
      ? {
          ...prev,
          models: {
            'gemini-3.8-flash-lite-tts': { ...prev.models['gemini-3.8-flash-lite-tts'] },
            'gemini-3.8-flash-tts': { ...prev.models['gemini-3.8-flash-tts'] },
          },
        }
      : createFreshState(todayPT, {
          'gemini-3.8-flash-lite-tts': prev.models['gemini-3.8-flash-lite-tts'].dailyLimit,
          'gemini-3.8-flash-tts': prev.models['gemini-3.8-flash-tts'].dailyLimit,
        });

  if (exhaustedSignals && exhaustedSignals.length > 0) {
    next = applyQuotaExhaustion(next, exhaustedSignals);
  }

  if (isKnownTtsModel(modelUsed)) {
    const rec = next.models[modelUsed];
    rec.usedRequests += 1;
    rec.usedChars += textSynthesized.length;
    rec.usedWords += countWords(textSynthesized);
    rec.exhaustedToday = false;
    // If user exceeded previously assumed limit (e.g. upgraded to paid tier), expand limit gracefully
    if (rec.usedRequests > rec.dailyLimit) {
      rec.dailyLimit = rec.usedRequests;
    }
  }

  saveDailyQuotaState(next);
  return next;
}

export function applyQuotaExhaustion(
  prev: DailyQuotaState,
  signals: ExhaustedModelSignal[]
): DailyQuotaState {
  const todayPT = getPacificDateKey();
  const next: DailyQuotaState =
    prev.pacificDate === todayPT
      ? {
          ...prev,
          models: {
            'gemini-3.8-flash-lite-tts': { ...prev.models['gemini-3.8-flash-lite-tts'] },
            'gemini-3.8-flash-tts': { ...prev.models['gemini-3.8-flash-tts'] },
          },
        }
      : createFreshState(todayPT, {
          'gemini-3.8-flash-lite-tts': prev.models['gemini-3.8-flash-lite-tts'].dailyLimit,
          'gemini-3.8-flash-tts': prev.models['gemini-3.8-flash-tts'].dailyLimit,
        });

  for (const sig of signals) {
    if (!isKnownTtsModel(sig.model)) continue;
    const rec = next.models[sig.model];
    if (sig.quotaLimit && sig.quotaLimit > 0) {
      rec.dailyLimit = sig.quotaLimit;
    }
    rec.usedRequests = Math.max(rec.usedRequests, rec.dailyLimit);
    rec.exhaustedToday = true;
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
  const usedRatio =
    rec.dailyLimit > 0
      ? Math.min(1, (rec.dailyLimit - remainingSpeeches) / rec.dailyLimit)
      : 1;

  return {
    remainingSpeeches,
    remainingChars,
    remainingWords,
    usedRatio,
  };
}
