import 'dotenv/config';
import crypto from 'crypto';
import fs from 'fs';
import http from 'http';
import os from 'os';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

// Allowed Gemini prebuilt voices (all 30 studio voices)
const VALID_VOICES = new Set([
  // Feminine (13)
  'Kore',
  'Aoede',
  'Leda',
  'Callirrhoe',
  'Autonoe',
  'Despina',
  'Erinome',
  'Laomedeia',
  'Achernar',
  'Gacrux',
  'Pulcherrima',
  'Vindemiatrix',
  'Sulafat',
  // Masculine (11)
  'Puck',
  'Charon',
  'Fenrir',
  'Orus',
  'Iapetus',
  'Algieba',
  'Rasalgethi',
  'Alnilam',
  'Achird',
  'Sadaltager',
  'Sadachbia',
  // Neutral & Distinctive (6)
  'Zephyr',
  'Schedar',
  'Umbriel',
  'Enceladus',
  'Algenib',
  'Zubenelgenubi',
]);

// Server-side alias map if a robotic voice persona name is ever sent directly
const ROBOTIC_VOICE_ALIASES: Record<string, string> = {
  'LYRA-AI': 'Despina',
  'ORION-AI': 'Algieba',
  'ARIA-7': 'Erinome',
  'NOVA-X': 'Laomedeia',
  'UNIT-09': 'Iapetus',
  'TITAN-V': 'Orus',
};

// Dedicated v1beta TTS client (SDK >= 3.0 defaults to v1, while speechConfig/speechMetadata require v1beta)
const ttsAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

// Standard client for Gemini 4 Hydrogen script writing, polishing, and translation (separate from TTS quota)
const textAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

interface ScriptAssistRequestBody {
  mode?: 'write' | 'polish' | 'translate';
  topic?: string;
  script?: string;
  tone?: string;
  targetLanguageLabel?: string;
}

interface TTSRequestBody {
  text?: string;
  voiceName?: string;
  languageCode?: string | null;
  styleInstruction?: string | null;
  modelPreference?: 'lite' | 'expressive';
  humanRealism?: boolean;
}

const VALID_VOCAL_TAG_GLOBAL =
  /<(chuckle|laugh|sigh|breath|gasp|cough|giggle|short pause|long pause)>/gi;

function normalizeVocalTags(input: string): string {
  // Convert legacy square-bracket vocal cues like [chuckle] or [sigh] into Gemini 3.8 <chuckle> / <sigh>
  return input.replace(
    /\[(chuckle|laugh|sigh|breath|gasp|cough|giggle|short pause|long pause)\]/gi,
    (_m, tag: string) => `<${tag.toLowerCase()}>`
  );
}

function stripAllVocalTags(input: string): string {
  return input
    .replace(/<\/?(?:chuckle|laugh|sigh|breath|gasp|cough|giggle|short pause|long pause)>/gi, ' ')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/ ([.,!?;:।॥])/g, '$1')
    .trim();
}

function extractVocalCues(input: string): string[] {
  const matches = input.match(VALID_VOCAL_TAG_GLOBAL);
  return matches ? matches.map((tag) => tag.toLowerCase()) : [];
}

/**
 * Unicode-aware, punctuation-tolerant word comparator so spacing or punctuation
 * around AI-inserted tags like "<chuckle>" never causes valid AI cue placement to be discarded.
 */
function normalizeWordsForCompare(input: string): string {
  return input
    .replace(/<[^>]+>/g, ' ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`${label} timed out after ${timeoutMs}ms`));
    }, timeoutMs);
    promise.then(
      (val) => {
        clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

function stripTagsAndCheckSpokenContent(input: string): boolean {
  const spoken = stripAllVocalTags(input).replace(/[^\p{L}\p{N}]+/gu, '');
  return spoken.length > 0;
}

/**
 * AI Vocal Director: uses Gemini to analyze emotion, pacing, humor, relief, and emphasis
 * in the script, then automatically weaves realistic Gemini 3.8 inline vocal cues
 * (<chuckle>, <sigh>, <breath>, <laugh>, <gasp>, <giggle>, <short pause>) into natural spots
 * while strictly preserving every spoken word verbatim. Uses text quota (not TTS quota).
 */
async function enrichTextWithHumanCues(
  rawText: string,
  styleInstruction: string | null,
  options?: { forceReanalyze?: boolean; allowSlowFallback?: boolean }
): Promise<{ text: string; cues: string[]; modelUsed: string | null }> {
  const normalized = normalizeVocalTags(rawText);
  const existingCues = extractVocalCues(normalized);

  // When called automatically during /api/tts, respect cues the user/AI already placed in the script
  if (!options?.forceReanalyze && existingCues.length > 0) {
    return { text: normalized, cues: existingCues, modelUsed: null };
  }

  const cleanSource = options?.forceReanalyze ? stripAllVocalTags(normalized) : normalized;
  if (cleanSource.length < 12 || !stripTagsAndCheckSpokenContent(cleanSource)) {
    return { text: cleanSource, cues: [], modelUsed: null };
  }

  const systemInstruction =
    'You are an award-winning AI voice director preparing a transcript for Gemini 3.8 Flash TTS. ' +
    'Analyze the emotional arc, humor, tension, relief, surprise, and natural breathing rhythm of the text, ' +
    'and automatically insert expressive inline vocal cues at the exact moments a real human speaker would breathe, pause, chuckle, sigh, gasp, or laugh. ' +
    'Allowed tags ONLY (exact spelling, lowercase): <chuckle>, <sigh>, <breath>, <laugh>, <gasp>, <giggle>, <short pause>, <long pause>. ' +
    'CRITICAL RULES:\n' +
    '1. NEVER change, add, remove, translate, or reorder ANY spoken word from the original text. Keep the exact language and script.\n' +
    '2. Choose cues that genuinely match the meaning and emotion:\n' +
    '   - <chuckle> or <laugh> or <giggle> for witty, warm, playful, funny, or ironic moments\n' +
    '   - <sigh> for tired, relieved, nostalgic, honest, emotional, or reflective moments\n' +
    '   - <gasp> for shocking reveals, amazement, or sudden plot twists\n' +
    '   - <breath> and <short pause> before key takeaways, heartfelt lines, or natural sentence transitions\n' +
    '3. Aim for natural density: 1-2 cues for a short sentence, and 3-6 varied cues per paragraph (include emotional cues like <chuckle> or <sigh> where appropriate, not just <breath>).\n' +
    '4. Insert ONLY standalone tags (e.g. <chuckle> or <sigh>) — NEVER wrap words or write closing tags like </chuckle> or </sigh>.\n' +
    '5. Output ONLY the tagged transcript text with zero commentary, quotes, or markdown fences.';

  const prompt =
    `Speaking style: ${styleInstruction || 'Natural, warm, expressive human conversation'}\n\n` +
    `Transcript:\n${cleanSource}`;

  const sourceWordSig = normalizeWordsForCompare(cleanSource);
  // Fast primary + fast retry on gemini-3.5-flash-lite so TTS is never blocked by slow fallback models
  const directorAttempts: Array<{
    model: string;
    thinkingLevel: ThinkingLevel;
    timeoutMs: number;
  }> = [
    { model: 'gemini-3.5-flash-lite', thinkingLevel: ThinkingLevel.MINIMAL, timeoutMs: 6500 },
    { model: 'gemini-3.5-flash-lite', thinkingLevel: ThinkingLevel.MINIMAL, timeoutMs: 6500 },
  ];

  if (options?.allowSlowFallback) {
    directorAttempts.push({
      model: 'gemini-4-hydrogen',
      thinkingLevel: ThinkingLevel.LOW,
      timeoutMs: 14000,
    });
  }

  let bestFallback: { text: string; cues: string[]; modelUsed: string } | null = null;

  for (let i = 0; i < directorAttempts.length; i++) {
    const candidate = directorAttempts[i];
    if (i > 0 && candidate.model === 'gemini-3.5-flash-lite') {
      await sleep(250);
    }
    try {
      const response = await withTimeout(
        textAi.models.generateContent({
          model: candidate.model,
          contents: prompt,
          config: {
            systemInstruction,
            thinkingConfig: { thinkingLevel: candidate.thinkingLevel },
          },
        }),
        candidate.timeoutMs,
        `Vocal director (${candidate.model})`
      );

      const rawCandidate = (response.text ?? '')
        .replace(/^```[\w-]*\n?/g, '')
        .replace(/\n?```$/g, '')
        .trim();

      if (!rawCandidate) continue;

      // Strip any closing tags (</chuckle>) and any unsupported angle-bracket tags
      const cleaned = normalizeVocalTags(rawCandidate)
        .replace(
          /<(?!(?:chuckle|laugh|sigh|breath|gasp|cough|giggle|short pause|long pause)>)[^>]+>/gi,
          ''
        )
        .replace(/[ \t]{2,}/g, ' ')
        .replace(/ ([.,!?;:।॥])/g, '$1')
        .trim();

      // Verify spoken words are preserved verbatim (punctuation/spacing tolerant)
      if (normalizeWordsForCompare(cleaned) !== sourceWordSig) {
        continue;
      }

      const cues = extractVocalCues(cleaned);
      if (cues.length > 0) {
        return { text: cleaned, cues, modelUsed: candidate.model };
      }

      bestFallback = { text: cleaned, cues, modelUsed: candidate.model };
      if (cleanSource.length < 25) {
        return bestFallback;
      }
    } catch {
      // Try next fast attempt cleanly
    }
  }

  return bestFallback ?? { text: cleanSource, cues: [], modelUsed: null };
}

function buildHumanStyleMetadata(
  styleInstruction: string | null,
  humanRealism: boolean
): string | null {
  const base = styleInstruction?.trim() || '';
  if (!humanRealism) {
    return base || null;
  }
  const realismDirective =
    'Hyper-realistic, lifelike human speaker with natural breathing, expressive pitch and pacing, genuine warmth, subtle conversational micro-pauses, and natural performance of inline cues like chuckles and sighs';
  return base ? `${base}. ${realismDirective}` : realismDirective;
}

function getHttpStatusFromError(err: unknown): number {
  if (err && typeof err === 'object') {
    const e = err as { status?: number; statusCode?: number; code?: number };
    if (typeof e.status === 'number') return e.status;
    if (typeof e.statusCode === 'number') return e.statusCode;
    if (typeof e.code === 'number') return e.code;
  }
  return 500;
}

function getErrorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  if (err && typeof err === 'object' && 'message' in err) {
    return String((err as { message: unknown }).message);
  }
  return 'Unknown speech synthesis error';
}

interface ExhaustedModelInfo {
  model: string;
  quotaLimit: number | null;
  retryAfterSec: number | null;
}

type ServerModelId = 'gemini-3.8-flash-lite-tts' | 'gemini-3.8-flash-tts';

interface ServerModelLedger {
  usedRequests: number;
  usedChars: number;
  usedWords: number;
  exhaustedToday: boolean;
  exhaustedAt: number | null;
  detectedLimit: number | null;
}

interface ServerQuotaLedger {
  pacificDate: string;
  keyFingerprint: string;
  models: Record<ServerModelId, ServerModelLedger>;
}

const QUOTA_LEDGER_PATH = path.join(os.tmpdir(), 'vox-studio-quota-ledger.json');
const modelCooldownUntil = new Map<string, number>();
const modelDailyExhaustedInfo = new Map<string, { info: ExhaustedModelInfo; until: number }>();

function getApiKeyFingerprint(): string {
  const key = process.env.GEMINI_API_KEY || '';
  if (!key) return 'none';
  return crypto.createHash('sha256').update(key).digest('hex').slice(0, 12);
}

function getPacificDateKey(date = new Date()): string {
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

function createEmptyLedger(pacificDate: string): ServerQuotaLedger {
  return {
    pacificDate,
    keyFingerprint: getApiKeyFingerprint(),
    models: {
      'gemini-3.8-flash-lite-tts': {
        usedRequests: 0,
        usedChars: 0,
        usedWords: 0,
        exhaustedToday: false,
        exhaustedAt: null,
        detectedLimit: null,
      },
      'gemini-3.8-flash-tts': {
        usedRequests: 0,
        usedChars: 0,
        usedWords: 0,
        exhaustedToday: false,
        exhaustedAt: null,
        detectedLimit: null,
      },
    },
  };
}

function loadQuotaLedger(): ServerQuotaLedger {
  const todayPT = getPacificDateKey();
  const keyFp = getApiKeyFingerprint();
  try {
    if (fs.existsSync(QUOTA_LEDGER_PATH)) {
      const raw = fs.readFileSync(QUOTA_LEDGER_PATH, 'utf8');
      const parsed = JSON.parse(raw) as Partial<ServerQuotaLedger>;
      if (
        parsed.pacificDate === todayPT &&
        (!parsed.keyFingerprint || parsed.keyFingerprint === keyFp) &&
        parsed.models
      ) {
        const base = createEmptyLedger(todayPT);
        for (const id of [
          'gemini-3.8-flash-lite-tts',
          'gemini-3.8-flash-tts',
        ] as ServerModelId[]) {
          if (parsed.models[id]) {
            base.models[id] = {
              usedRequests: Math.max(0, Number(parsed.models[id].usedRequests) || 0),
              usedChars: Math.max(0, Number(parsed.models[id].usedChars) || 0),
              usedWords: Math.max(0, Number(parsed.models[id].usedWords) || 0),
              exhaustedToday: Boolean(parsed.models[id].exhaustedToday),
              exhaustedAt:
                typeof parsed.models[id].exhaustedAt === 'number'
                  ? parsed.models[id].exhaustedAt
                  : null,
              detectedLimit:
                typeof parsed.models[id].detectedLimit === 'number'
                  ? parsed.models[id].detectedLimit
                  : null,
            };
          }
        }
        return base;
      }
    }
  } catch {
    // Fall back to fresh ledger
  }
  return createEmptyLedger(todayPT);
}

let quotaLedger: ServerQuotaLedger = loadQuotaLedger();

function ensureTodayLedger(): ServerQuotaLedger {
  const todayPT = getPacificDateKey();
  const keyFp = getApiKeyFingerprint();
  if (quotaLedger.pacificDate !== todayPT || quotaLedger.keyFingerprint !== keyFp) {
    quotaLedger = createEmptyLedger(todayPT);
    modelCooldownUntil.clear();
    modelDailyExhaustedInfo.clear();
    persistQuotaLedger();
  }
  return quotaLedger;
}

function persistQuotaLedger(): void {
  try {
    fs.writeFileSync(QUOTA_LEDGER_PATH, JSON.stringify(quotaLedger), 'utf8');
  } catch {
    // Non-fatal
  }
}

function countWordsServer(text: string): number {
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

function recordLedgerSuccess(model: string, text: string): ServerQuotaLedger {
  const ledger = ensureTodayLedger();
  if (model === 'gemini-3.8-flash-lite-tts' || model === 'gemini-3.8-flash-tts') {
    const rec = ledger.models[model];
    rec.usedRequests += 1;
    rec.usedChars += text.length;
    rec.usedWords += countWordsServer(text);
    rec.exhaustedToday = false;
    rec.exhaustedAt = null;
    persistQuotaLedger();
  }
  return ledger;
}

function recordLedgerDailyExhausted(
  model: string,
  quotaLimit: number | null
): ServerQuotaLedger {
  const ledger = ensureTodayLedger();
  if (model === 'gemini-3.8-flash-lite-tts' || model === 'gemini-3.8-flash-tts') {
    const rec = ledger.models[model];
    if (quotaLimit && quotaLimit > 0) {
      rec.detectedLimit = quotaLimit;
      rec.usedRequests = Math.max(rec.usedRequests, quotaLimit);
    }
    rec.exhaustedToday = true;
    rec.exhaustedAt = Date.now();
    persistQuotaLedger();
  }
  return ledger;
}

function isModelBlockedToday(model: ServerModelId): boolean {
  const ledger = ensureTodayLedger();
  const rec = ledger.models[model];
  if (!rec.exhaustedToday) return false;
  // Re-probe at most once per hour in case the user upgraded billing on the same key
  if (rec.exhaustedAt && Date.now() - rec.exhaustedAt > 60 * 60 * 1000) {
    return false;
  }
  return true;
}

function parseRetrySeconds(msg: string): number | null {
  const secMatch = msg.match(/"retryDelay"\s*:\s*"(\d+)s"/i);
  if (secMatch) return Number(secMatch[1]);
  const humanMatch = msg.match(/Please retry in (?:(\d+)h)?(?:(\d+)m)?(\d+(?:\.\d+)?)s/i);
  if (humanMatch) {
    const h = Number(humanMatch[1] || 0);
    const m = Number(humanMatch[2] || 0);
    const s = Math.ceil(Number(humanMatch[3] || 0));
    return h * 3600 + m * 60 + s;
  }
  return null;
}

function parseQuotaLimit(msg: string): number | null {
  const limitMatch =
    msg.match(/limit:\s*(\d+)/i) || msg.match(/"quotaValue"\s*:\s*"(\d+)"/i);
  return limitMatch ? Number(limitMatch[1]) : null;
}

function formatRateLimitMessage(messages: string[]): string {
  const combined = messages.join('\n');
  const isAllDaily =
    messages.length > 0 && messages.every((m) => /per day|PerDay/i.test(m));

  const retryMatch = combined.match(/Please retry in ([^.\n]+)\./i);
  const retryText = retryMatch ? retryMatch[1].replace(/\.\d+s$/, 's') : null;

  if (isAllDaily) {
    return `Daily Free Tier limit reached (10 requests/day per TTS model). Quota resets at midnight Pacific Time${retryText ? ` (in ~${retryText})` : ''}. Upgrade to a billing-enabled API key in Settings > Secrets for higher limits.`;
  }

  if (/per minute|PerMinute/i.test(combined)) {
    return `Per-minute rate limit reached on Gemini TTS. Please wait ${retryText ?? 'about 60 seconds'} and try again.`;
  }

  if (/per day|PerDay/i.test(combined)) {
    return `Free Tier quota reached on Gemini TTS${retryText ? ` (retry in ~${retryText})` : ''}. Please wait a minute and try again, or select a billing-enabled API key in Settings > Secrets.`;
  }

  return 'Rate limit reached on Gemini TTS. Please wait about 60 seconds and try again.';
}

async function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function synthesizeWithModel(params: {
  model: string;
  text: string;
  voiceName: string;
  languageCode: string | null;
  styleInstruction: string | null;
}): Promise<{ audioBase64: string; mimeType: string; modelUsed: string }> {
  const { model, text, voiceName, languageCode, styleInstruction } = params;

  const buildRequest = (includeLanguage: boolean, includeSpeechMetadata: boolean) => {
    const part: Record<string, unknown> = { text };
    if (includeSpeechMetadata && styleInstruction) {
      part.speechMetadata = { style: styleInstruction };
    }

    const speechConfig: Record<string, unknown> = {
      voiceConfig: {
        prebuiltVoiceConfig: { voiceName },
      },
    };
    if (includeLanguage && languageCode) {
      speechConfig.languageCode = languageCode;
    }

    return {
      model,
      contents: [
        {
          role: 'user',
          parts: [part],
        },
      ],
      config: {
        responseModalities: ['AUDIO'],
        speechConfig,
      },
    };
  };

  let includeLanguage = Boolean(languageCode);
  let includeSpeechMetadata = Boolean(styleInstruction);

  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const response = await ttsAi.models.generateContent(
        buildRequest(includeLanguage, includeSpeechMetadata) as Parameters<
          typeof ttsAi.models.generateContent
        >[0]
      );

      const parts = response.candidates?.[0]?.content?.parts ?? [];
      const audioPart = parts.find(
        (p) => p.inlineData && typeof p.inlineData.data === 'string' && p.inlineData.data.length > 0
      );

      if (!audioPart?.inlineData?.data) {
        const finishReason = response.candidates?.[0]?.finishReason;
        if (attempt < 1) {
          await sleep(300);
          continue;
        }
        throw new Error(
          finishReason
            ? `No audio returned by model (finish reason: ${finishReason}).`
            : 'No audio data returned by Gemini TTS.'
        );
      }

      return {
        audioBase64: audioPart.inlineData.data,
        mimeType: audioPart.inlineData.mimeType || 'audio/wav',
        modelUsed: model,
      };
    } catch (err) {
      const status = getHttpStatusFromError(err);
      const msg = getErrorMessage(err);

      // Graceful compatibility retry if an optional field causes 400 INVALID_ARGUMENT
      if (status === 400) {
        if (includeLanguage && /language/i.test(msg)) {
          includeLanguage = false;
          continue;
        }
        if (includeSpeechMetadata && /speechMetadata|speech_metadata|style/i.test(msg)) {
          includeSpeechMetadata = false;
          continue;
        }
      }

      // Exponential backoff on transient upstream 5xx (fail over immediately on 429 rate limits)
      const isTransient5xx = status === 500 || status === 502 || status === 503 || status === 504;
      if (isTransient5xx && attempt < 1) {
        await sleep(500 * Math.pow(2, attempt));
        continue;
      }

      throw err;
    }
  }

  throw new Error(`Synthesis failed on ${model}.`);
}

async function createServer() {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  app.get('/api/health', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({ ok: true, service: 'vox-studio-speech' });
  });

  app.get('/api/quota', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json(ensureTodayLedger());
  });

  app.post('/api/script-assist', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');

    if (!process.env.GEMINI_API_KEY) {
      res.status(500).json({
        error: 'Gemini API key is not configured on the server. Please check Settings > Secrets.',
      });
      return;
    }

    const body = (req.body ?? {}) as ScriptAssistRequestBody;
    const mode =
      body.mode === 'polish' || body.mode === 'translate' ? body.mode : 'write';
    const topic = typeof body.topic === 'string' ? body.topic.trim().slice(0, 600) : '';
    const script = typeof body.script === 'string' ? body.script.trim().slice(0, 12000) : '';
    const tone =
      typeof body.tone === 'string' && body.tone.trim().length > 0
        ? body.tone.trim().slice(0, 120)
        : 'Natural and engaging';
    const targetLanguageLabel =
      typeof body.targetLanguageLabel === 'string' &&
      body.targetLanguageLabel.trim().length > 0
        ? body.targetLanguageLabel.trim().slice(0, 80)
        : 'English (US)';

    if (mode === 'write' && !topic) {
      res.status(400).json({ error: 'Enter a topic or idea to write a script.' });
      return;
    }

    if ((mode === 'polish' || mode === 'translate') && !script) {
      res.status(400).json({ error: 'Add a script in the editor first.' });
      return;
    }

    const systemInstruction =
      'You are a professional voiceover scriptwriter for Gemini 3.8 Flash TTS. ' +
      'Return ONLY the clean spoken script text ready to be read aloud verbatim. ' +
      'Do NOT include titles, headings, markdown, bold/asterisks, bullet points, quotes around the whole script, or square-bracket directions. ' +
      'Use natural conversational rhythm and tastefully include 2 to 4 subtle Gemini 3.8 inline vocal cues where emotionally natural—using ONLY <breath>, <chuckle>, <sigh>, <laugh>, <gasp>, or <short pause>—so the voice sounds genuinely human and expressive.';

    let prompt = '';
    if (mode === 'write') {
      prompt =
        `Write a spoken voiceover script about: "${topic}".\n` +
        `Tone/style: ${tone}.\n` +
        `Language: ${targetLanguageLabel}.\n` +
        'Automatically choose the most natural spoken duration based on the topic depth and delivery tone ' +
        '(for example: quick intros/hooks ~15-25 seconds / 40-65 words; news briefs or concise explanations ~30-45 seconds / 75-115 words; school presentations or storytelling ~45-75 seconds / 115-185 words; or follow any explicit length mentioned in the topic). ' +
        'Keep the script focused and under 1,100 characters unless the topic specifically asks for a longer speech. ' +
        'Include natural human vocal cues (<breath>, <chuckle>, <sigh>, <short pause>, or <gasp> only where they fit the tone naturally). ' +
        'Output only the spoken text.';
    } else if (mode === 'polish') {
      prompt =
        `Rewrite and polish the following script for hyper-realistic, natural human text-to-speech delivery.\n` +
        `Target style/goal: ${tone}.\n` +
        'Keep the original language and core meaning, and weave in 2 to 4 subtle inline cues (<breath>, <chuckle>, <sigh>, <short pause>) where a real human speaker would naturally react or pause. Output only the polished spoken text.\n\n' +
        `Script:\n${script}`;
    } else {
      prompt =
        `Translate the following spoken script into ${targetLanguageLabel}.\n` +
        'Make it sound natural, fluent, and ready to be read aloud by a human voice actor. ' +
        'Preserve any inline vocal cues like <chuckle>, <sigh>, <breath>, <laugh>, <gasp>, or <short pause> in natural positions. ' +
        'Output only the translated spoken text.\n\n' +
        `Script:\n${script}`;
    }

    let clientDisconnected = false;
    res.on('close', () => {
      if (!res.writableEnded) {
        clientDisconnected = true;
      }
    });

    const scriptAttempts: Array<{
      model: string;
      thinkingLevel: ThinkingLevel;
      timeoutMs: number;
    }> = [
      { model: 'gemini-3.5-flash-lite', thinkingLevel: ThinkingLevel.MINIMAL, timeoutMs: 12000 },
      { model: 'gemini-3.5-flash-lite', thinkingLevel: ThinkingLevel.MINIMAL, timeoutMs: 12000 },
      { model: 'gemini-4-hydrogen', thinkingLevel: ThinkingLevel.LOW, timeoutMs: 22000 },
    ];

    let lastError: unknown = null;

    for (let i = 0; i < scriptAttempts.length; i++) {
      const candidate = scriptAttempts[i];
      if (clientDisconnected || res.writableEnded) return;
      if (i > 0 && candidate.model === 'gemini-3.5-flash-lite') {
        await sleep(350);
      }
      try {
        const response = await withTimeout(
          textAi.models.generateContent({
            model: candidate.model,
            contents: prompt,
            config: {
              systemInstruction,
              thinkingConfig: { thinkingLevel: candidate.thinkingLevel },
            },
          }),
          candidate.timeoutMs,
          `Script assist (${candidate.model})`
        );

        const generatedText = (response.text ?? '')
          .replace(/^```[\w-]*\n?/g, '')
          .replace(/\n?```$/g, '')
          .replace(/\*\*/g, '')
          .trim();

        if (!generatedText) {
          lastError = new Error('No script text was returned. Please try again.');
          continue;
        }

        if (clientDisconnected || res.writableEnded) return;
        res.json({ text: generatedText, modelUsed: candidate.model });
        return;
      } catch (err) {
        lastError = err;
        const status = getHttpStatusFromError(err);
        if (status === 401 || status === 403) {
          break;
        }
      }
    }

    if (clientDisconnected || res.writableEnded) return;

    const status = getHttpStatusFromError(lastError);
    const message = getErrorMessage(lastError);
    if (status === 401 || status === 403) {
      res.status(status).json({
        error: 'Gemini API authentication failed. Please check your API key in Settings > Secrets.',
      });
      return;
    }
    if (status === 429) {
      res.status(429).json({
        error: 'AI script assistant rate limit reached. Please wait a moment and try again.',
      });
      return;
    }
    res.status(status >= 400 && status < 600 ? status : 500).json({
      error: message || 'Unable to generate script right now. Please try again.',
    });
  });

  app.post('/api/auto-cues', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');

    if (!process.env.GEMINI_API_KEY) {
      res.status(500).json({
        error: 'Gemini API key is not configured on the server. Please check Settings > Secrets.',
      });
      return;
    }

    const body = (req.body ?? {}) as { text?: string; styleInstruction?: string | null };
    const rawText = typeof body.text === 'string' ? body.text.trim() : '';
    const styleInstruction =
      typeof body.styleInstruction === 'string' && body.styleInstruction.trim().length > 0
        ? body.styleInstruction.trim().slice(0, 320)
        : null;

    if (!rawText) {
      res.status(400).json({ error: 'Enter a script first so AI can place human vocal cues.' });
      return;
    }

    if (rawText.length > 15000) {
      res.status(400).json({ error: 'Script is too long for single-pass AI cue placement.' });
      return;
    }

    try {
      const result = await enrichTextWithHumanCues(rawText, styleInstruction, {
        forceReanalyze: true,
        allowSlowFallback: true,
      });
      res.json({
        text: result.text,
        cuesAdded: result.cues,
        modelUsed: result.modelUsed,
      });
    } catch (err) {
      const status = getHttpStatusFromError(err);
      const message = getErrorMessage(err);
      res.status(status >= 400 && status < 600 ? status : 500).json({
        error: message || 'Unable to analyze script for vocal cues right now.',
      });
    }
  });

  app.post('/api/tts', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');

    if (!process.env.GEMINI_API_KEY) {
      res.status(500).json({
        error: 'Gemini API key is not configured on the server. Please check Settings > Secrets.',
      });
      return;
    }

    const body = (req.body ?? {}) as TTSRequestBody;
    const rawText = typeof body.text === 'string' ? body.text.trim() : '';
    const requestedVoice = typeof body.voiceName === 'string' ? body.voiceName.trim() : 'Kore';
    const voiceName = ROBOTIC_VOICE_ALIASES[requestedVoice] ?? requestedVoice;
    const languageCode =
      typeof body.languageCode === 'string' && body.languageCode.trim().length > 0
        ? body.languageCode.trim()
        : null;
    const styleInstruction =
      typeof body.styleInstruction === 'string' && body.styleInstruction.trim().length > 0
        ? body.styleInstruction.trim().slice(0, 320)
        : null;
    const humanRealism = body.humanRealism !== false;
    const modelPreference = body.modelPreference === 'lite' ? 'lite' : 'expressive';

    if (!rawText) {
      res.status(400).json({ error: 'Text is required for speech synthesis.' });
      return;
    }

    if (!stripTagsAndCheckSpokenContent(rawText)) {
      res.status(400).json({ error: 'Enter some spoken words alongside vocal cue tags.' });
      return;
    }

    if (rawText.length > 4500) {
      res.status(400).json({ error: 'Single synthesis chunk exceeds maximum length.' });
      return;
    }

    if (!VALID_VOICES.has(voiceName)) {
      res.status(400).json({ error: `Unsupported voice "${requestedVoice}".` });
      return;
    }

    const getActiveExhaustedModels = (): ExhaustedModelInfo[] => {
      const currentNow = Date.now();
      const out: ExhaustedModelInfo[] = [];
      for (const [m, entry] of modelDailyExhaustedInfo.entries()) {
        if (entry.until > currentNow) {
          out.push(entry.info);
        } else {
          modelDailyExhaustedInfo.delete(m);
        }
      }
      return out;
    };

    // Flagship gemini-3.8-flash-tts renders human vocal bursts (<chuckle>, <sigh>, <breath>) best
    const primaryModel: ServerModelId =
      humanRealism || modelPreference === 'expressive'
        ? 'gemini-3.8-flash-tts'
        : 'gemini-3.8-flash-lite-tts';
    const fallbackModel: ServerModelId =
      primaryModel === 'gemini-3.8-flash-lite-tts'
        ? 'gemini-3.8-flash-tts'
        : 'gemini-3.8-flash-lite-tts';

    // Skip models already confirmed exhausted for the current Pacific day so we don't log doomed 429 requests
    const now = Date.now();
    const primaryBlocked =
      isModelBlockedToday(primaryModel) || (modelCooldownUntil.get(primaryModel) ?? 0) > now;
    const fallbackBlocked =
      isModelBlockedToday(fallbackModel) || (modelCooldownUntil.get(fallbackModel) ?? 0) > now;

    if (primaryBlocked && fallbackBlocked) {
      res.status(429).json({
        error:
          'Daily Free Tier limit reached on both TTS models. Quota resets at midnight Pacific Time. Upgrade to a billing-enabled API key in Settings > Secrets for higher limits.',
        exhaustedModels: getActiveExhaustedModels(),
        serverQuota: ensureTodayLedger(),
      });
      return;
    }

    const modelsToTry: ServerModelId[] = [];
    if (!primaryBlocked) modelsToTry.push(primaryModel);
    if (!fallbackBlocked) modelsToTry.push(fallbackModel);

    // Listen on res (NOT req — in Node 16+, req emits 'close' as soon as the POST body finishes reading!)
    let clientDisconnected = false;
    res.on('close', () => {
      if (!res.writableEnded) {
        clientDisconnected = true;
      }
    });

    // AI Vocal Director: automatically weaves realistic human cues (<chuckle>, <sigh>, <breath>, <gasp>, <short pause>) when Human Realism is enabled
    const cueResult = humanRealism
      ? await enrichTextWithHumanCues(rawText, styleInstruction, {
          allowSlowFallback: false,
        })
      : { text: normalizeVocalTags(rawText), cues: [] as string[], modelUsed: null };
    const enrichedText = cueResult.text;

    if (clientDisconnected || res.writableEnded) return;

    const effectiveStyleMetadata = buildHumanStyleMetadata(
      styleInstruction,
      humanRealism
    );

    let lastError: unknown = null;
    const rateLimitMessages: string[] = [];

    for (const model of modelsToTry) {
      if (clientDisconnected || res.writableEnded) return;
      try {
        const result = await synthesizeWithModel({
          model,
          text: enrichedText,
          voiceName,
          languageCode,
          styleInstruction: effectiveStyleMetadata,
        });
        modelCooldownUntil.delete(model);
        modelDailyExhaustedInfo.delete(model);
        const serverQuota = recordLedgerSuccess(model, rawText);
        if (clientDisconnected || res.writableEnded) return;
        res.json({
          ...result,
          directedText: enrichedText,
          cuesAdded: cueResult.cues,
          exhaustedModels: getActiveExhaustedModels(),
          serverQuota,
        });
        return;
      } catch (err) {
        lastError = err;
        const status = getHttpStatusFromError(err);
        const msg = getErrorMessage(err);
        if (status === 429) {
          rateLimitMessages.push(msg);
          if (/per day|PerDay/i.test(msg)) {
            const retryAfterSec = parseRetrySeconds(msg);
            const quotaLimit = parseQuotaLimit(msg);
            const cooldownMs = Math.max(60 * 60 * 1000, (retryAfterSec ?? 3600) * 1000);
            const until = Date.now() + cooldownMs;
            modelCooldownUntil.set(model, until);
            modelDailyExhaustedInfo.set(model, {
              info: { model, quotaLimit, retryAfterSec },
              until,
            });
            recordLedgerDailyExhausted(model, quotaLimit);
          } else if (/per minute|PerMinute/i.test(msg)) {
            // Brief 45s cooldown on PerMinute burst so concurrent requests route to the alternate model
            modelCooldownUntil.set(model, Date.now() + 45 * 1000);
          }
        }
        // Do not fail over on authentication/permission errors
        if (status === 401 || status === 403) {
          break;
        }
      }
    }

    if (clientDisconnected || res.writableEnded) return;

    const status = getHttpStatusFromError(lastError);
    const message = getErrorMessage(lastError);

    if (status === 401 || status === 403) {
      res.status(status).json({
        error: 'Gemini API authentication failed. Please check your API key in Settings > Secrets.',
      });
      return;
    }

    if (status === 429) {
      res.status(429).json({
        error: formatRateLimitMessage(rateLimitMessages.length ? rateLimitMessages : [message]),
        exhaustedModels: getActiveExhaustedModels(),
        serverQuota: ensureTodayLedger(),
      });
      return;
    }

    res.status(status >= 400 && status < 600 ? status : 500).json({
      error: message || 'Unable to synthesize speech right now. Please try again.',
    });
  });

  app.all('/api/*', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  const httpServer = http.createServer(app);

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ws: { server: httpServer },
        hmr: process.env.DISABLE_HMR !== 'true',
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`VOX Studio Speech listening on http://0.0.0.0:${PORT}`);
  });
}

createServer().catch((err) => {
  console.error('Failed to start VOX server:', err);
  process.exit(1);
});
