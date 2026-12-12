import 'dotenv/config';
import http from 'http';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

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

const modelCooldownUntil = new Map<string, number>();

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
        if (clientDisconnected || res.writableEnded) return;
        res.json(result);
        return;
      } catch (err) {
        lastError = err;
        const status = getHttpStatusFromError(err);
        const msg = getErrorMessage(err);
        if (status === 429) {
          rateLimitMessages.push(msg);
          if (/per day|PerDay/i.test(msg)) {
            modelCooldownUntil.set(model, Date.now() + 10 * 60 * 1000);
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
