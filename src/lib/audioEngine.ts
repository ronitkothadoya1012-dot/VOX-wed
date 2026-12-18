import {
  buildFramedPrompt,
  getVoiceByName,
  type RobotDspProfile,
} from '../data/studioCatalog';
import {
  getCachedVoicePreview,
  saveCachedVoicePreview,
  type ModelPreference,
} from './storage';
import type { ServerQuotaSnapshot } from './quotaTracker';

export const CHUNK_THRESHOLD = 1200;
export const MAX_SCRIPT_LENGTH = 25000;
const DEFAULT_SAMPLE_RATE = 24000;

/**
 * Splits long Unicode text cleanly at paragraphs, sentence boundaries
 * (Latin, Devanagari Danda, CJK, Arabic), commas, or spaces.
 */
export function splitIntoChunks(input: string, maxChars = CHUNK_THRESHOLD): string[] {
  const normalized = input.replace(/\r\n/g, '\n').trim();
  if (!normalized) return [];
  if (normalized.length <= maxChars) return [normalized];

  const paragraphs = normalized
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);

  const chunks: string[] = [];
  let current = '';

  const pushCurrent = () => {
    if (current.trim()) {
      chunks.push(current.trim());
      current = '';
    }
  };

  for (const para of paragraphs) {
    if (current && current.length + 2 + para.length <= maxChars) {
      current = `${current}\n\n${para}`;
      continue;
    }

    if (para.length <= maxChars) {
      pushCurrent();
      current = para;
      continue;
    }

    // Split oversized paragraph into sentences across Unicode punctuation
    pushCurrent();
    const sentences = para
      .split(/(?<=[.!?।॥。！？؟])\s+|(?<=[。！？])/u)
      .map((s) => s.trim())
      .filter(Boolean);

    for (const sentence of sentences) {
      if (current && current.length + 1 + sentence.length <= maxChars) {
        current = `${current} ${sentence}`;
        continue;
      }

      if (sentence.length <= maxChars) {
        pushCurrent();
        current = sentence;
        continue;
      }

      // Split oversized sentence on commas/semicolons or whitespace
      pushCurrent();
      let remaining = sentence;
      while (remaining.length > maxChars) {
        const slice = remaining.slice(0, maxChars);
        let breakIdx = Math.max(
          slice.lastIndexOf(', '),
          slice.lastIndexOf('; '),
          slice.lastIndexOf('、'),
          slice.lastIndexOf('，'),
          slice.lastIndexOf(' ')
        );
        if (breakIdx < Math.floor(maxChars * 0.45)) {
          breakIdx = maxChars;
        }
        // Ensure we never split inside an inline cue tag like <short pause>
        const candidateSlice = remaining.slice(0, breakIdx);
        const lastOpenTag = candidateSlice.lastIndexOf('<');
        const lastCloseTag = candidateSlice.lastIndexOf('>');
        if (lastOpenTag > lastCloseTag && lastOpenTag > 0) {
          breakIdx = lastOpenTag;
        }
        chunks.push(remaining.slice(0, breakIdx).trim());
        remaining = remaining.slice(breakIdx).trim();
      }
      if (remaining) {
        current = remaining;
      }
    }
  }

  pushCurrent();
  return chunks;
}

/**
 * Estimates spoken duration in seconds for mixed Latin, Indic, Arabic, and CJK scripts.
 */
export function estimateReadingSeconds(text: string): number {
  const trimmed = text.replace(/<[^>]+>/g, ' ').trim();
  if (!trimmed) return 0;

  const cjkMatches = trimmed.match(/[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uac00-\ud7af]/g);
  const cjkCount = cjkMatches ? cjkMatches.length : 0;

  const nonCjk = trimmed.replace(/[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uac00-\ud7af]/g, ' ');
  const words = nonCjk.trim().split(/\s+/).filter(Boolean).length;

  const seconds = (words / 150) * 60 + (cjkCount / 290) * 60;
  return Math.max(1, Math.round(seconds));
}

export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const total = Math.round(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function formatEstimatedDuration(seconds: number): string {
  if (seconds <= 0) return '0s';
  if (seconds < 60) return `~${seconds}s`;
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return secs > 0 ? `~${mins}m ${secs}s` : `~${mins}m`;
}

function base64ToUint8Array(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export interface DecodedPcm {
  pcm: Uint8Array;
  sampleRate: number;
  channels: number;
  bitsPerSample: number;
}

/**
 * Extracts raw PCM from either a complete RIFF WAV file (Gemini 3.8 unary default)
 * or raw 24kHz 16-bit mono PCM bytes.
 */
export function extractPcmFromAudioBytes(bytes: Uint8Array): DecodedPcm {
  const isRiff =
    bytes.length >= 44 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x41 &&
    bytes[10] === 0x56 &&
    bytes[11] === 0x45;

  if (!isRiff) {
    // Ensure even byte length for 16-bit PCM
    const alignedLen = bytes.length - (bytes.length % 2);
    return {
      pcm: bytes.subarray(0, alignedLen),
      sampleRate: DEFAULT_SAMPLE_RATE,
      channels: 1,
      bitsPerSample: 16,
    };
  }

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let sampleRate = DEFAULT_SAMPLE_RATE;
  let channels = 1;
  let bitsPerSample = 16;
  let dataStart = 44;
  let dataLength = bytes.length - 44;

  let offset = 12;
  while (offset + 8 <= bytes.length) {
    const chunkId = String.fromCharCode(
      bytes[offset],
      bytes[offset + 1],
      bytes[offset + 2],
      bytes[offset + 3]
    );
    const chunkSize = view.getUint32(offset + 4, true);

    if (chunkId === 'fmt ' && offset + 24 <= bytes.length) {
      channels = view.getUint16(offset + 10, true) || 1;
      sampleRate = view.getUint32(offset + 12, true) || DEFAULT_SAMPLE_RATE;
      bitsPerSample = view.getUint16(offset + 22, true) || 16;
    } else if (chunkId === 'data') {
      dataStart = offset + 8;
      dataLength = Math.min(chunkSize, bytes.length - dataStart);
      break;
    }

    // Chunks are word-aligned (padded to even byte boundary)
    offset += 8 + chunkSize + (chunkSize % 2);
  }

  const alignedLen = dataLength - (dataLength % 2);
  return {
    pcm: bytes.subarray(dataStart, dataStart + alignedLen),
    sampleRate,
    channels,
    bitsPerSample,
  };
}

interface RobotDspParams {
  combDelayMs: number;
  combFeedback: number;
  combWet: number;
  secondaryTapMs: number;
  secondaryTapGain: number;
  ringFreqHz: number;
  ringWet: number;
  ringLfoHz: number;
  ringLfoDepthHz: number;
  sampleHoldMix: number;
  drive: number;
  toneTilt: number; // positive = crisp bright hologram, negative = deep heavy mech
}

const ROBOT_DSP_PROFILES: Record<RobotDspProfile, RobotDspParams> = {
  // ARIA-7: Sleek holographic AI — glassy metallic shimmer, high clarity
  hologram: {
    combDelayMs: 4.2,
    combFeedback: 0.30,
    combWet: 0.36,
    secondaryTapMs: 1.9,
    secondaryTapGain: 0.16,
    ringFreqHz: 118,
    ringWet: 0.16,
    ringLfoHz: 0,
    ringLfoDepthHz: 0,
    sampleHoldMix: 0,
    drive: 1.05,
    toneTilt: 0.22,
  },
  // NOVA-X: Quirky upbeat companion bot — bright digitized sparkle + chirpy modulation
  companion: {
    combDelayMs: 3.0,
    combFeedback: 0.36,
    combWet: 0.40,
    secondaryTapMs: 1.4,
    secondaryTapGain: 0.14,
    ringFreqHz: 185,
    ringWet: 0.21,
    ringLfoHz: 6.0,
    ringLfoDepthHz: 14,
    sampleHoldMix: 0.20,
    drive: 1.12,
    toneTilt: 0.18,
  },
  // UNIT-09: Analytical deadpan android — hollow metallic chassis + steady synthetic hum
  android: {
    combDelayMs: 6.4,
    combFeedback: 0.42,
    combWet: 0.45,
    secondaryTapMs: 3.1,
    secondaryTapGain: 0.15,
    ringFreqHz: 84,
    ringWet: 0.24,
    ringLfoHz: 0,
    ringLfoDepthHz: 0,
    sampleHoldMix: 0.16,
    drive: 1.15,
    toneTilt: 0.04,
  },
  // TITAN-V: Heavy armored mech commander — deep resonant metallic hull + sub-harmonic grit
  mech: {
    combDelayMs: 9.6,
    combFeedback: 0.45,
    combWet: 0.48,
    secondaryTapMs: 4.8,
    secondaryTapGain: 0.22,
    ringFreqHz: 56,
    ringWet: 0.28,
    ringLfoHz: 0,
    ringLfoDepthHz: 0,
    sampleHoldMix: 0.10,
    drive: 1.45,
    toneTilt: -0.24,
  },
  // LYRA-AI: Semi-robotic feminine neural AI — 85%+ warm human voice with light futuristic sheen
  cyberFeminine: {
    combDelayMs: 2.4,
    combFeedback: 0.16,
    combWet: 0.14,
    secondaryTapMs: 1.1,
    secondaryTapGain: 0.10,
    ringFreqHz: 145,
    ringWet: 0.045,
    ringLfoHz: 0,
    ringLfoDepthHz: 0,
    sampleHoldMix: 0,
    drive: 1.02,
    toneTilt: 0.16,
  },
  // ORION-AI: Semi-robotic masculine neural AI — rich human warmth with subtle synthetic gloss
  cyberMasculine: {
    combDelayMs: 3.6,
    combFeedback: 0.18,
    combWet: 0.16,
    secondaryTapMs: 1.7,
    secondaryTapGain: 0.12,
    ringFreqHz: 96,
    ringWet: 0.055,
    ringLfoHz: 0,
    ringLfoDepthHz: 0,
    sampleHoldMix: 0,
    drive: 1.06,
    toneTilt: -0.06,
  },
};

/**
 * Pure 16-bit PCM robotic voice processor baked directly into the WAV output.
 * Combines a short metallic comb resonator, envelope-gated ring modulation
 * (zero hum during silence), gentle digital texture, and a soft studio limiter.
 */
export function applyRoboticDsp(
  decoded: DecodedPcm,
  profile: RobotDspProfile
): DecodedPcm {
  if (decoded.bitsPerSample !== 16 || decoded.pcm.length < 4) {
    return decoded;
  }

  const cfg = ROBOT_DSP_PROFILES[profile];
  const sampleRate = decoded.sampleRate || DEFAULT_SAMPLE_RATE;
  const channels = Math.max(1, decoded.channels || 1);
  const totalSamples = Math.floor(decoded.pcm.length / 2);
  const frames = Math.floor(totalSamples / channels);

  const inView = new DataView(
    decoded.pcm.buffer,
    decoded.pcm.byteOffset,
    totalSamples * 2
  );
  const outBytes = new Uint8Array(totalSamples * 2);
  const outView = new DataView(outBytes.buffer);

  const delaySamples = Math.max(8, Math.round((sampleRate * cfg.combDelayMs) / 1000));
  const secondaryDelaySamples = Math.max(
    4,
    Math.min(delaySamples - 1, Math.round((sampleRate * cfg.secondaryTapMs) / 1000))
  );

  // Per-channel state for clean mono or stereo processing
  const delayLines = Array.from({ length: channels }, () => new Float32Array(delaySamples));
  const lpStates = new Float32Array(channels);
  const heldSamples = new Float32Array(channels);
  let writeIdx = 0;

  let env = 0;
  let ringPhase = 0;
  const twoPi = Math.PI * 2;
  const lpAlpha = 1 - Math.exp((-twoPi * 1100) / sampleRate);
  const driveNorm = Math.tanh(cfg.drive) || 1;
  const limiterNorm = Math.tanh(0.92);

  for (let frame = 0; frame < frames; frame++) {
    // Advance ring-modulation oscillator (with optional LFO shimmer for companion bot)
    const lfoOffset =
      cfg.ringLfoDepthHz > 0
        ? Math.sin((twoPi * cfg.ringLfoHz * frame) / sampleRate) * cfg.ringLfoDepthHz
        : 0;
    ringPhase += (twoPi * (cfg.ringFreqHz + lfoOffset)) / sampleRate;
    if (ringPhase >= twoPi) ringPhase -= twoPi;
    const carrier = Math.sin(ringPhase);

    // Measure peak amplitude across channels to drive the silence gate
    let frameAbs = 0;
    for (let ch = 0; ch < channels; ch++) {
      const sample = inView.getInt16((frame * channels + ch) * 2, true) / 32768;
      const absVal = Math.abs(sample);
      if (absVal > frameAbs) frameAbs = absVal;
    }

    // Fast attack, smooth release envelope so silence/pauses stay noise-free
    const envCoeff = frameAbs > env ? 0.045 : 0.0025;
    env += (frameAbs - env) * envCoeff;
    const speechGate = Math.min(1, env / 0.014);

    const readIdx = writeIdx;
    const secReadIdx = (writeIdx - secondaryDelaySamples + delaySamples) % delaySamples;

    for (let ch = 0; ch < channels; ch++) {
      const idx = frame * channels + ch;
      const dry = inView.getInt16(idx * 2, true) / 32768;

      // Subtle 2x sample-and-hold digital stepping when configured
      if (frame % 2 === 0) {
        heldSamples[ch] = dry;
      }
      const textured =
        cfg.sampleHoldMix > 0
          ? dry * (1 - cfg.sampleHoldMix) + heldSamples[ch] * cfg.sampleHoldMix
          : dry;

      // Short metallic comb resonator + secondary chassis tap
      const line = delayLines[ch];
      const delayed = line[readIdx];
      const secDelayed = line[secReadIdx];
      const combInput = textured + delayed * cfg.combFeedback;
      line[writeIdx] = Math.max(-1.5, Math.min(1.5, combInput));

      const metallic =
        textured * (1 - cfg.combWet) +
        (delayed + secDelayed * cfg.secondaryTapGain) * cfg.combWet;

      // Envelope-gated ring modulation for authentic robotic carrier shimmer
      const effectiveRingWet = cfg.ringWet * speechGate;
      const modulated =
        metallic * (1 - effectiveRingWet) + metallic * carrier * (1.28 * effectiveRingWet);

      // Gentle tonal tilt (brighter hologram vs deeper mech hull)
      lpStates[ch] += (modulated - lpStates[ch]) * lpAlpha;
      const lowBand = lpStates[ch];
      const highBand = modulated - lowBand;
      const tilted =
        cfg.toneTilt >= 0
          ? modulated + highBand * cfg.toneTilt
          : modulated + lowBand * Math.abs(cfg.toneTilt);

      // Warm saturation + studio soft limiter
      const driven =
        cfg.drive > 1.01 ? Math.tanh(tilted * cfg.drive) / driveNorm : tilted;
      const limited = Math.tanh(driven * 0.92) / limiterNorm;
      const clamped = Math.max(-1, Math.min(1, limited));
      outView.setInt16(idx * 2, Math.round(clamped * 32767), true);
    }

    writeIdx = (writeIdx + 1) % delaySamples;
  }

  return {
    pcm: outBytes,
    sampleRate,
    channels,
    bitsPerSample: 16,
  };
}

export function computeWaveformPeaks(pcm: Uint8Array, barCount = 68): number[] {
  const sampleCount = Math.floor(pcm.length / 2);
  if (sampleCount === 0) return Array.from({ length: barCount }, () => 0.15);

  const view = new DataView(pcm.buffer, pcm.byteOffset, sampleCount * 2);
  const blockSize = Math.max(1, Math.floor(sampleCount / barCount));
  const rawPeaks: number[] = [];
  let maxPeak = 0.01;

  for (let i = 0; i < barCount; i++) {
    const start = i * blockSize;
    const end = Math.min(sampleCount, start + blockSize);
    let sumSq = 0;
    const step = Math.max(1, Math.floor((end - start) / 180));
    let count = 0;

    for (let s = start; s < end; s += step) {
      const sample = view.getInt16(s * 2, true) / 32768;
      sumSq += sample * sample;
      count++;
    }

    const rms = count > 0 ? Math.sqrt(sumSq / count) : 0;
    rawPeaks.push(rms);
    if (rms > maxPeak) maxPeak = rms;
  }

  return rawPeaks.map((val) => {
    const normalized = Math.pow(val / maxPeak, 0.72);
    return Math.min(1, Math.max(0.1, Number(normalized.toFixed(3))));
  });
}

export function encodePcmSegmentsToWav(
  segments: DecodedPcm[],
  gapMs = 150
): { wavBlob: Blob; durationSec: number; peaks: number[] } {
  const first = segments[0];
  const sampleRate = first?.sampleRate ?? DEFAULT_SAMPLE_RATE;
  const channels = first?.channels ?? 1;
  const bitsPerSample = first?.bitsPerSample ?? 16;
  const bytesPerSample = bitsPerSample / 8;
  const blockAlign = channels * bytesPerSample;
  const byteRate = sampleRate * blockAlign;

  const gapBytes =
    segments.length > 1
      ? Math.floor((sampleRate * gapMs) / 1000) * blockAlign
      : 0;

  let totalPcmBytes = 0;
  for (let i = 0; i < segments.length; i++) {
    totalPcmBytes += segments[i].pcm.length;
    if (i < segments.length - 1) totalPcmBytes += gapBytes;
  }

  const wavBuffer = new ArrayBuffer(44 + totalPcmBytes);
  const view = new DataView(wavBuffer);
  const outBytes = new Uint8Array(wavBuffer);

  const writeAscii = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeAscii(0, 'RIFF');
  view.setUint32(4, 36 + totalPcmBytes, true);
  writeAscii(8, 'WAVE');
  writeAscii(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, channels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitsPerSample, true);
  writeAscii(36, 'data');
  view.setUint32(40, totalPcmBytes, true);

  let writeOffset = 44;
  for (let i = 0; i < segments.length; i++) {
    outBytes.set(segments[i].pcm, writeOffset);
    writeOffset += segments[i].pcm.length;
    if (i < segments.length - 1) {
      writeOffset += gapBytes; // Zero-filled silence gap
    }
  }

  const combinedPcm = outBytes.subarray(44);
  const durationSec = byteRate > 0 ? totalPcmBytes / byteRate : 0;
  const peaks = computeWaveformPeaks(combinedPcm, 68);
  const wavBlob = new Blob([wavBuffer], { type: 'audio/wav' });

  return { wavBlob, durationSec, peaks };
}

interface TtsApiResponse {
  audioBase64?: string;
  mimeType?: string;
  modelUsed?: string;
  exhaustedModels?: Array<{
    model: string;
    quotaLimit: number | null;
    retryAfterSec: number | null;
  }>;
  serverQuota?: ServerQuotaSnapshot;
  error?: string;
}

export interface QuotaChunkEvent {
  type: 'success' | 'exhausted';
  modelUsed?: string;
  textSynthesized?: string;
  exhaustedModels?: Array<{
    model: string;
    quotaLimit: number | null;
    retryAfterSec: number | null;
  }>;
  serverQuota?: ServerQuotaSnapshot;
}

export async function fetchServerQuota(): Promise<ServerQuotaSnapshot | null> {
  try {
    const res = await fetch('/api/quota', { cache: 'no-store' });
    if (!res.ok) return null;
    return (await res.json()) as ServerQuotaSnapshot;
  } catch {
    return null;
  }
}

async function requestTtsChunk(params: {
  text: string;
  transcriptText: string;
  voiceName: string;
  languageCode: string | null;
  styleInstruction: string | null;
  modelPreference: ModelPreference;
  humanRealism: boolean;
  signal?: AbortSignal;
  onQuotaEvent?: (event: QuotaChunkEvent) => void;
}): Promise<{ decoded: DecodedPcm; modelUsed: string }> {
  const timeoutController = new AbortController();
  let timedOut = false;

  const onCallerAbort = () => timeoutController.abort();
  if (params.signal) {
    if (params.signal.aborted) {
      throw new DOMException('Request aborted', 'AbortError');
    }
    params.signal.addEventListener('abort', onCallerAbort, { once: true });
  }

  const timer = window.setTimeout(() => {
    timedOut = true;
    timeoutController.abort();
  }, 55000);

  let res: Response;
  try {
    res = await fetch('/api/tts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text: params.text,
        voiceName: params.voiceName,
        languageCode: params.languageCode,
        styleInstruction: params.styleInstruction,
        modelPreference: params.modelPreference,
        humanRealism: params.humanRealism,
      }),
      signal: timeoutController.signal,
    });
  } catch (err) {
    if (timedOut) {
      throw new Error('Speech synthesis timed out. Please try again.');
    }
    if (params.signal?.aborted) {
      throw new DOMException('Request aborted', 'AbortError');
    }
    throw new Error(
      'Unable to reach the VOX speech server. Please check your connection and try again.'
    );
  } finally {
    window.clearTimeout(timer);
    params.signal?.removeEventListener('abort', onCallerAbort);
  }

  let payload: TtsApiResponse = {};
  try {
    payload = (await res.json()) as TtsApiResponse;
  } catch {
    // Non-JSON response
  }

  if (!res.ok || !payload.audioBase64) {
    if (
      (payload.exhaustedModels && payload.exhaustedModels.length > 0) ||
      payload.serverQuota
    ) {
      params.onQuotaEvent?.({
        type: 'exhausted',
        exhaustedModels: payload.exhaustedModels,
        serverQuota: payload.serverQuota,
      });
    }
    throw new Error(
      payload.error || `Speech synthesis failed with status ${res.status}.`
    );
  }

  const modelUsed = payload.modelUsed || 'gemini-3.8-flash-lite-tts';
  params.onQuotaEvent?.({
    type: 'success',
    modelUsed,
    textSynthesized: params.transcriptText,
    exhaustedModels: payload.exhaustedModels,
    serverQuota: payload.serverQuota,
  });

  const bytes = base64ToUint8Array(payload.audioBase64);
  return {
    decoded: extractPcmFromAudioBytes(bytes),
    modelUsed,
  };
}

export interface SynthesisProgress {
  currentChunk: number;
  totalChunks: number;
}

export interface SynthesisResult {
  wavBlob: Blob;
  durationSec: number;
  peaks: number[];
  modelUsed: string;
  chunkCount: number;
  displayStyle: string;
}

export async function synthesizeScript(params: {
  script: string;
  voiceName: string;
  languageCode: string | null;
  stylePreset: string;
  customStyle: string;
  modelPreference: ModelPreference;
  humanRealism: boolean;
  signal: AbortSignal;
  onProgress?: (progress: SynthesisProgress) => void;
  onQuotaEvent?: (event: QuotaChunkEvent) => void;
}): Promise<SynthesisResult> {
  const chunks = splitIntoChunks(params.script, CHUNK_THRESHOLD);
  if (chunks.length === 0) {
    throw new Error('Please enter a script before generating speech.');
  }

  const voice = getVoiceByName(params.voiceName);
  const apiVoiceName = voice.apiVoiceName ?? voice.name;
  const isRobotic = Boolean(voice.robotDspProfile);

  const segments: DecodedPcm[] = [];
  let modelUsed = 'gemini-3.8-flash-tts';
  let displayStyle = params.stylePreset;

  for (let i = 0; i < chunks.length; i++) {
    if (params.signal.aborted) {
      throw new DOMException('Synthesis cancelled', 'AbortError');
    }

    params.onProgress?.({ currentChunk: i + 1, totalChunks: chunks.length });

    const framed = buildFramedPrompt(chunks[i], params.stylePreset, params.customStyle);
    displayStyle = framed.displayStyle;

    const effectiveStyleInstruction = isRobotic
      ? framed.styleInstruction && params.stylePreset !== 'Natural and conversational'
        ? `${voice.robotStyleDirective}. Also adapt delivery tone: ${framed.styleInstruction}`
        : params.customStyle.trim()
          ? `${voice.robotStyleDirective}. Also adapt delivery tone: ${framed.styleInstruction}`
          : (voice.robotStyleDirective ?? framed.styleInstruction)
      : framed.styleInstruction;

    const result = await requestTtsChunk({
      text: framed.text,
      transcriptText: chunks[i],
      voiceName: apiVoiceName,
      languageCode: params.languageCode,
      styleInstruction: effectiveStyleInstruction,
      modelPreference: params.modelPreference,
      humanRealism: isRobotic ? false : params.humanRealism,
      signal: params.signal,
      onQuotaEvent: params.onQuotaEvent,
    });

    const processed = voice.robotDspProfile
      ? applyRoboticDsp(result.decoded, voice.robotDspProfile)
      : result.decoded;

    segments.push(processed);
    modelUsed = result.modelUsed;
  }

  const { wavBlob, durationSec, peaks } = encodePcmSegmentsToWav(segments, 150);
  return {
    wavBlob,
    durationSec,
    peaks,
    modelUsed,
    chunkCount: chunks.length,
    displayStyle,
  };
}

const memoryPreviewCache = new Map<string, Blob>();

export async function getOrSynthesizeVoicePreview(
  voiceName: string,
  sampleLine: string,
  signal?: AbortSignal,
  onQuotaEvent?: (event: QuotaChunkEvent) => void
): Promise<Blob> {
  const inMemory = memoryPreviewCache.get(voiceName);
  if (inMemory) return inMemory;

  const cached = await getCachedVoicePreview(voiceName);
  if (cached) {
    memoryPreviewCache.set(voiceName, cached);
    return cached;
  }

  const voice = getVoiceByName(voiceName);
  const apiVoiceName = voice.apiVoiceName ?? voice.name;

  const { decoded } = await requestTtsChunk({
    text: sampleLine,
    transcriptText: sampleLine,
    voiceName: apiVoiceName,
    languageCode: 'en-US',
    styleInstruction: voice.robotStyleDirective ?? 'Warm, lifelike human speaker',
    modelPreference: 'lite',
    humanRealism: false,
    signal,
    onQuotaEvent,
  });

  const processed = voice.robotDspProfile
    ? applyRoboticDsp(decoded, voice.robotDspProfile)
    : decoded;

  const { wavBlob } = encodePcmSegmentsToWav([processed], 0);
  memoryPreviewCache.set(voiceName, wavBlob);
  await saveCachedVoicePreview(voiceName, wavBlob);
  return wavBlob;
}

export function clearMemoryVoicePreviewCache(): void {
  memoryPreviewCache.clear();
}
