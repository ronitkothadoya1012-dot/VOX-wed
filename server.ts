import 'dotenv/config';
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
  duration?: '20s' | '45s' | '90s';
  targetLanguageLabel?: string;
}

interface TTSRequestBody {
  text?: string;
  voiceName?: string;
  languageCode?: string | null;
  styleInstruction?: string | null;
  modelPreference?: 'lite' | 'expressive';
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
  detectedLimit: number | null;
}

interface ServerQuotaLedger {
  pacificDate: string;
  models: Record<ServerModelId, ServerModelLedger>;
}

const QUOTA_LEDGER_PATH = path.join(os.tmpdir(), 'vox-studio-quota-ledger.json');
const modelCooldownUntil = new Map<string, number>();
const modelDailyExhaustedInfo = new Map<string, { info: ExhaustedModelInfo; until: number }>();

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
    models: {
      'gemini-3.8-flash-lite-tts': {
        usedRequests: 0,
        usedChars: 0,
        usedWords: 0,
        exhaustedToday: false,
        detectedLimit: null,
      },
      'gemini-3.8-flash-tts': {
        usedRequests: 0,
        usedChars: 0,
        usedWords: 0,
        exhaustedToday: false,
        detectedLimit: null,
      },
    },
  };
}

function loadQuotaLedger(): ServerQuotaLedger {
  const todayPT = getPacificDateKey();
  try {
    if (fs.existsSync(QUOTA_LEDGER_PATH)) {
      const raw = fs.readFileSync(QUOTA_LEDGER_PATH, 'utf8');
      const parsed = JSON.parse(raw) as Partial<ServerQuotaLedger>;
      if (parsed.pacificDate === todayPT && parsed.models) {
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
  if (quotaLedger.pacificDate !== todayPT) {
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
    persistQuotaLedger();
  }
  return ledger;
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
    const duration =
      body.duration === '45s' || body.duration === '90s' ? body.duration : '20s';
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

    const wordTarget =
      duration === '90s' ? '200 to 230 words' : duration === '45s' ? '100 to 120 words' : '45 to 55 words';

    const systemInstruction =
      'You are a professional voiceover scriptwriter for a text-to-speech studio. ' +
      'Return ONLY the clean spoken script text ready to be read aloud verbatim. ' +
      'Do NOT include titles, headings, markdown, bold/asterisks, bullet points, quotes around the whole script, or stage directions like [pause] or (smiles). ' +
      'Use natural punctuation and sentence rhythm so it sounds effortless when spoken.';

    let prompt = '';
    if (mode === 'write') {
      prompt =
        `Write a spoken voiceover script about: "${topic}".\n` +
        `Target spoken length: about ${duration} (${wordTarget}).\n` +
        `Tone/style: ${tone}.\n` +
        `Language: ${targetLanguageLabel}.\n` +
        'Output only the spoken text.';
    } else if (mode === 'polish') {
      prompt =
        `Rewrite and polish the following script for smooth, natural text-to-speech delivery.\n` +
        `Target style/goal: ${tone}.\n` +
        'Keep the original language and core meaning. Output only the polished spoken text.\n\n' +
        `Script:\n${script}`;
    } else {
      prompt =
        `Translate the following spoken script into ${targetLanguageLabel}.\n` +
        'Make it sound natural, fluent, and ready to be read aloud by a voice actor. ' +
        'Output only the translated spoken text.\n\n' +
        `Script:\n${script}`;
    }

    let clientDisconnected = false;
    res.on('close', () => {
      if (!res.writableEnded) {
        clientDisconnected = true;
      }
    });

    const scriptModels: Array<{ model: string; thinkingLevel: ThinkingLevel }> = [
      { model: 'gemini-3.5-flash-lite', thinkingLevel: ThinkingLevel.MINIMAL },
      { model: 'gemini-4-hydrogen', thinkingLevel: ThinkingLevel.LOW },
    ];

    let lastError: unknown = null;

    for (const candidate of scriptModels) {
      if (clientDisconnected || res.writableEnded) return;
      try {
        const response = await textAi.models.generateContent({
          model: candidate.model,
          contents: prompt,
          config: {
            systemInstruction,
            thinkingConfig: { thinkingLevel: candidate.thinkingLevel },
          },
        });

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
    const voiceName = typeof body.voiceName === 'string' ? body.voiceName.trim() : 'Kore';
    const languageCode =
      typeof body.languageCode === 'string' && body.languageCode.trim().length > 0
        ? body.languageCode.trim()
        : null;
    const styleInstruction =
      typeof body.styleInstruction === 'string' && body.styleInstruction.trim().length > 0
        ? body.styleInstruction.trim().slice(0, 240)
        : null;
    const modelPreference = body.modelPreference === 'expressive' ? 'expressive' : 'lite';

    if (!rawText) {
      res.status(400).json({ error: 'Text is required for speech synthesis.' });
      return;
    }

    if (rawText.length > 4500) {
      res.status(400).json({ error: 'Single synthesis chunk exceeds maximum length.' });
      return;
    }

    if (!VALID_VOICES.has(voiceName)) {
      res.status(400).json({ error: `Unsupported voice "${voiceName}".` });
      return;
    }

    const primaryModel =
      modelPreference === 'expressive' ? 'gemini-3.8-flash-tts' : 'gemini-3.8-flash-lite-tts';
    const fallbackModel =
      primaryModel === 'gemini-3.8-flash-lite-tts'
        ? 'gemini-3.8-flash-tts'
        : 'gemini-3.8-flash-lite-tts';

    // Listen on res (NOT req — in Node 16+, req emits 'close' as soon as the POST body finishes reading!)
    let clientDisconnected = false;
    res.on('close', () => {
      if (!res.writableEnded) {
        clientDisconnected = true;
      }
    });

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

    // Prefer a model that is not currently cooled down from a daily quota 429
    const now = Date.now();
    const primaryCooledDown = (modelCooldownUntil.get(primaryModel) ?? 0) > now;
    const fallbackCooledDown = (modelCooldownUntil.get(fallbackModel) ?? 0) > now;
    const modelsToTry =
      primaryCooledDown && !fallbackCooledDown
        ? [fallbackModel, primaryModel]
        : [primaryModel, fallbackModel];

    let lastError: unknown = null;
    const rateLimitMessages: string[] = [];

    for (const model of modelsToTry) {
      if (clientDisconnected || res.writableEnded) return;
      try {
        const result = await synthesizeWithModel({
          model,
          text: rawText,
          voiceName,
          languageCode,
          styleInstruction,
        });
        modelCooldownUntil.delete(model);
        modelDailyExhaustedInfo.delete(model);
        const serverQuota = recordLedgerSuccess(model, rawText);
        if (clientDisconnected || res.writableEnded) return;
        res.json({
          ...result,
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
            const until = Date.now() + Math.max(10 * 60 * 1000, (retryAfterSec ?? 600) * 1000);
            modelCooldownUntil.set(model, Date.now() + 10 * 60 * 1000);
            modelDailyExhaustedInfo.set(model, {
              info: { model, quotaLimit, retryAfterSec },
              until,
            });
            recordLedgerDailyExhausted(model, quotaLimit);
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
