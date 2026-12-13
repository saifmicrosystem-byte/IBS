import crypto from 'crypto';
import { GoogleGenAI, Type } from '@google/genai';
import { eq, sql } from 'drizzle-orm';
import { pgDb } from '../../src/db/index.ts';
import { ttsCache } from '../../src/db/schema.ts';
import { SPEECH_PHRASES } from '../../src/lib/i18n.ts';
import { buildLocalizedAnchorScript, buildStructuredAnchorParts } from '../../src/lib/anchorScript.ts';
import {
  getStaticQuestionTranslation,
  type SupportedLangCode,
} from './questionTranslations.js';
import type { TranslatedQuestionFields } from './questionTranslationsPart1.js';

const LANG_NAME_BY_CODE: Record<SupportedLangCode, string> = {
  en: 'English',
  hi: 'Hindi (Devanagari script)',
  bn: 'Bengali / Bangla (Bengali script)',
  as: 'Assamese (Assamese/Bengali script)',
  or: 'Odia (Odia script)',
  ta: 'Tamil (Tamil script)',
  te: 'Telugu (Telugu script)',
  sat: 'Santali / Santhali (Ol Chiki script ᱥᱟᱱᱛᱟᱲᱤ)',
};

const VOICE_NAME = 'Charon';
const TTS_MODELS = [
  'gemini-2.5-flash-preview-tts',
  'gemini-3.8-flash-lite-tts',
  'gemini-3.8-flash-tts',
] as const;
type TtsModelName = (typeof TTS_MODELS)[number];
let lockedTtsModel: TtsModelName | null = null;
let ttsSerialQueue: Promise<void> = Promise.resolve();
let lastTtsError = '';

export function getLastTtsError(): string {
  return lastTtsError;
}

const runtimeTranslationCache = new Map<string, TranslatedQuestionFields>();
const ttsAudioCache = new Map<string, Buffer>();
const inFlightTts = new Map<string, Promise<Buffer | null>>();
const MAX_TTS_CACHE = 240;

let cachedAiKey = '';
let cachedAiClient: GoogleGenAI | null = null;
let cachedTtsKey = '';
let cachedTtsClient: GoogleGenAI | null = null;

function getAiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim() || '';
  if (!apiKey) return null;
  if (!cachedAiClient || cachedAiKey !== apiKey) {
    cachedAiKey = apiKey;
    cachedAiClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: { 'User-Agent': 'aistudio-build' },
      },
    });
  }
  return cachedAiClient;
}

function getTtsAiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim() || '';
  if (!apiKey) return null;
  if (!cachedTtsClient || cachedTtsKey !== apiKey) {
    cachedTtsKey = apiKey;
    cachedTtsClient = new GoogleGenAI({
      apiKey,
      apiVersion: 'v1beta',
      httpOptions: {
        headers: { 'User-Agent': 'aistudio-build' },
      },
    });
  }
  return cachedTtsClient;
}

export function isGeminiConfigured(): boolean {
  return Boolean(process.env.GEMINI_API_KEY?.trim());
}

export function normalizeLangCode(raw: unknown): SupportedLangCode {
  if (
    raw === 'en' ||
    raw === 'hi' ||
    raw === 'bn' ||
    raw === 'as' ||
    raw === 'or' ||
    raw === 'ta' ||
    raw === 'te' ||
    raw === 'sat'
  ) {
    return raw;
  }
  return 'hi';
}

const TTS_CACHE_VERSION = 'v3';

export function computeTtsCacheKey(lang: SupportedLangCode, cleanText: string): string {
  return crypto
    .createHash('sha256')
    .update(`${TTS_CACHE_VERSION}::${VOICE_NAME}::${lang}::${cleanText}`)
    .digest('hex');
}

function setMemoryTtsCache(cacheKey: string, audioBuffer: Buffer): void {
  if (ttsAudioCache.size >= MAX_TTS_CACHE) {
    const oldestKey = ttsAudioCache.keys().next().value;
    if (oldestKey) ttsAudioCache.delete(oldestKey);
  }
  ttsAudioCache.set(cacheKey, audioBuffer);
}

export function hasInstantQuestionTranslation(
  prompt: string,
  targetLang: SupportedLangCode
): boolean {
  const key = prompt.trim();
  if (!key) return false;
  if (targetLang === 'en') {
    return !/[\u0900-\u0DFF\u1C50-\u1C7F]/.test(key);
  }
  return Boolean(
    getStaticQuestionTranslation(key, targetLang) ||
      runtimeTranslationCache.has(`${targetLang}::${key}`)
  );
}

export interface TranslatableQuestionLike {
  prompt: string;
  options: string[];
  explanation?: string;
}

export async function translateQuestionsBatch<T extends TranslatableQuestionLike>(
  items: T[],
  targetLang: SupportedLangCode,
  opts?: { skipRemoteLlm?: boolean }
): Promise<T[]> {
  if (items.length === 0) {
    return items;
  }

  // If English is requested and all items are already ASCII/Latin (no Indic/Ol Chiki Unicode script), return immediately
  const hasIndicScript = (text: string) => /[\u0900-\u0DFF\u1C50-\u1C7F]/.test(text);
  const itemHasIndic = (item: TranslatableQuestionLike) =>
    hasIndicScript(`${item.prompt} ${item.options.join(' ')} ${item.explanation || ''}`);

  if (targetLang === 'en' && items.every((item) => !itemHasIndic(item))) {
    return items;
  }

  const resolved: Array<TranslatedQuestionFields | null> = items.map((item) => {
    if (targetLang === 'en' && !itemHasIndic(item)) {
      return {
        prompt: item.prompt,
        options: item.options,
        explanation: item.explanation || '',
      };
    }
    const key = item.prompt.trim();
    const fromStatic = getStaticQuestionTranslation(key, targetLang);
    if (fromStatic) return fromStatic;
    const fromRuntime = runtimeTranslationCache.get(`${targetLang}::${key}`);
    if (fromRuntime) return fromRuntime;
    return null;
  });

  const missingIndices: number[] = [];
  resolved.forEach((entry, idx) => {
    if (!entry && items[idx].prompt.trim()) {
      missingIndices.push(idx);
    }
  });

  if (missingIndices.length > 0 && !opts?.skipRemoteLlm) {
    const ai = getAiClient();
    if (ai) {
      const TRANSLATE_MODELS = ['gemini-4-hydrogen', 'gemini-3.1-flash-lite'] as const;
      const CHUNK_SIZE = 10;
      for (let offset = 0; offset < missingIndices.length; offset += CHUNK_SIZE) {
        const chunkIndices = missingIndices.slice(offset, offset + CHUNK_SIZE);
        const payload = chunkIndices.map((idx) => ({
          idx,
          prompt: items[idx].prompt,
          options: items[idx].options,
          explanation: items[idx].explanation || '',
        }));

        let chunkDone = false;
        for (const modelName of TRANSLATE_MODELS) {
          if (chunkDone) break;
          for (let attempt = 1; attempt <= 2; attempt++) {
            try {
              const response = await ai.models.generateContent({
                model: modelName,
                contents: [
                  {
                    role: 'user',
                    parts: [
                      {
                        text: `Translate EVERY question, EVERY option, and EVERY explanation completely and naturally into ${LANG_NAME_BY_CODE[targetLang]}.
CRITICAL STRICT LANGUAGE RULES:
1. Translate BOTH "prompt" AND ALL 4 strings in "options" AND "explanation" into ${LANG_NAME_BY_CODE[targetLang]}.
2. NEVER leave "prompt" in English while translating "options", and NEVER leave "options" in English words when translating to ${LANG_NAME_BY_CODE[targetLang]} (only preserve pure numbers, math formulas, SI units, or code identifiers like O(log N)).
3. If target is English, translate ALL Indic script text completely into clear English.
4. Keep exact array ordering and JSON schema.\n\n${JSON.stringify(payload)}`,
                      },
                    ],
                  },
                ],
                config: {
                  responseMimeType: 'application/json',
                  responseSchema: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        idx: { type: Type.INTEGER },
                        prompt: { type: Type.STRING },
                        options: {
                          type: Type.ARRAY,
                          items: { type: Type.STRING },
                        },
                        explanation: { type: Type.STRING },
                      },
                      required: ['idx', 'prompt', 'options', 'explanation'],
                    },
                  },
                },
              });

              const parsed = JSON.parse(response.text || '[]') as Array<{
                idx: number;
                prompt: string;
                options: string[];
                explanation: string;
              }>;

              let acceptedCount = 0;
              for (const tr of parsed) {
                const orig = items[tr.idx];
                if (!orig || !Array.isArray(tr.options) || tr.options.length !== orig.options.length) {
                  continue;
                }
                const nextPrompt = (tr.prompt || '').trim();
                if (!nextPrompt) continue;
                // Guard against accidental no-op English response when translating into Indic languages
                if (targetLang !== 'en' && !hasIndicScript(nextPrompt)) {
                  continue;
                }
                if (targetLang === 'en' && hasIndicScript(nextPrompt)) {
                  continue;
                }
                const cleanEntry: TranslatedQuestionFields = {
                  prompt: nextPrompt,
                  options: tr.options.map((opt, oi) => (opt && opt.trim() ? opt.trim() : orig.options[oi])),
                  explanation: (tr.explanation || '').trim() || orig.explanation || '',
                };
                resolved[tr.idx] = cleanEntry;
                runtimeTranslationCache.set(`${targetLang}::${orig.prompt.trim()}`, cleanEntry);
                acceptedCount += 1;
              }
              if (acceptedCount > 0) {
                chunkDone = true;
                break;
              }
            } catch (err) {
              const msg = err instanceof Error ? err.message : String(err);
              console.warn(`[Gemini Translate:${modelName}] Chunk attempt ${attempt}/2 failed:`, msg);
              if (msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED') || msg.includes('404')) {
                break;
              }
              if (attempt < 2) {
                await new Promise((r) => setTimeout(r, 350));
              }
            }
          }
        }
      }
    }
  }

  return items.map((item, idx) => {
    const tr = resolved[idx];
    if (!tr) return item;
    return {
      ...item,
      prompt: tr.prompt,
      options: tr.options.length === item.options.length ? tr.options : item.options,
      ...(item.explanation !== undefined ? { explanation: tr.explanation || item.explanation } : {}),
    };
  });
}

async function readPersistentTtsCache(cacheKey: string): Promise<Buffer | null> {
  try {
    const [row] = await pgDb
      .select({ audioBase64: ttsCache.audioBase64 })
      .from(ttsCache)
      .where(eq(ttsCache.cacheKey, cacheKey))
      .limit(1);

    if (!row?.audioBase64) return null;
    return Buffer.from(row.audioBase64, 'base64');
  } catch (err) {
    console.warn('[TTS Cache] PostgreSQL read failed:', err);
    return null;
  }
}

async function writePersistentTtsCache(params: {
  cacheKey: string;
  lang: SupportedLangCode;
  cleanText: string;
  audioBuffer: Buffer;
}): Promise<void> {
  try {
    await pgDb
      .insert(ttsCache)
      .values({
        cacheKey: params.cacheKey,
        lang: params.lang,
        voiceName: VOICE_NAME,
        textPreview: params.cleanText.slice(0, 140),
        audioBase64: params.audioBuffer.toString('base64'),
        byteLength: params.audioBuffer.byteLength,
      })
      .onConflictDoNothing({ target: ttsCache.cacheKey });
  } catch (err) {
    console.warn('[TTS Cache] PostgreSQL save failed:', err);
  }
}

export async function synthesizeMaleAnchorSpeech(params: {
  text: string;
  lang: SupportedLangCode;
}): Promise<{ buffer: Buffer; source: 'memory' | 'postgres' | 'gemini' } | null> {
  const cleanText = params.text.trim().slice(0, 1800);
  if (!cleanText) return null;

  const cacheKey = computeTtsCacheKey(params.lang, cleanText);

  // 1. Fast RAM LRU hit
  const memHit = ttsAudioCache.get(cacheKey);
  if (memHit) {
    return { buffer: memHit, source: 'memory' };
  }

  // 2. Permanent Cloud SQL PostgreSQL cache hit (zero Gemini cost!)
  const dbHit = await readPersistentTtsCache(cacheKey);
  if (dbHit) {
    setMemoryTtsCache(cacheKey, dbHit);
    return { buffer: dbHit, source: 'postgres' };
  }

  // 3. Deduplicate concurrent misses for the exact same script
  const existingFlight = inFlightTts.get(cacheKey);
  if (existingFlight) {
    const buf = await existingFlight;
    return buf ? { buffer: buf, source: 'gemini' } : null;
  }

  const ttsAi = getTtsAiClient();
  if (!ttsAi) {
    return null;
  }

  const languageName = LANG_NAME_BY_CODE[params.lang];
  const runQueued = <T,>(fn: () => Promise<T>): Promise<T> => {
    const next = ttsSerialQueue.then(fn, fn);
    ttsSerialQueue = next.then(
      () => new Promise((r) => setTimeout(r, 200)),
      () => new Promise((r) => setTimeout(r, 200))
    );
    return next;
  };

  const isQuotaOrRateLimit = (err: unknown): boolean => {
    const msg = err instanceof Error ? err.message : String(err);
    return msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED') || msg.includes('Quota exceeded');
  };

  const wrapRawPcmAsWavIfNeeded = (raw: Buffer, mimeType?: string): Buffer => {
    if (raw.byteLength >= 12 && raw.subarray(0, 4).toString('ascii') === 'RIFF') {
      return raw;
    }
    const rateMatch = mimeType?.match(/rate=(\d+)/i);
    const sampleRate = rateMatch ? Number(rateMatch[1]) || 24000 : 24000;
    const numChannels = 1;
    const bitsPerSample = 16;
    const byteRate = sampleRate * numChannels * (bitsPerSample / 8);
    const blockAlign = numChannels * (bitsPerSample / 8);
    const header = Buffer.alloc(44);
    header.write('RIFF', 0);
    header.writeUInt32LE(36 + raw.byteLength, 4);
    header.write('WAVE', 8);
    header.write('fmt ', 12);
    header.writeUInt32LE(16, 16);
    header.writeUInt16LE(1, 20);
    header.writeUInt16LE(numChannels, 22);
    header.writeUInt32LE(sampleRate, 24);
    header.writeUInt32LE(byteRate, 28);
    header.writeUInt16LE(blockAlign, 32);
    header.writeUInt16LE(bitsPerSample, 34);
    header.write('data', 36);
    header.writeUInt32LE(raw.byteLength, 40);
    return Buffer.concat([header, raw]);
  };

  const isNotFoundOrUnsupported = (err: unknown): boolean => {
    const msg = err instanceof Error ? err.message : String(err);
    return (
      msg.includes('404') ||
      msg.includes('NOT_FOUND') ||
      msg.includes('is not found') ||
      msg.includes('not supported')
    );
  };

  const generationPromise = (async (): Promise<Buffer | null> => {
    try {
      return await runQueued(async () => {
        // Strictly stay on the locked model once established so voice timbre NEVER changes mid-quiz
        const candidateModels: readonly TtsModelName[] = lockedTtsModel
          ? [lockedTtsModel]
          : TTS_MODELS;

        for (const modelName of candidateModels) {
          const is25Preview = modelName === 'gemini-2.5-flash-preview-tts';
          const maxAttempts = lockedTtsModel ? 3 : 2;
          for (let attempt = 1; attempt <= maxAttempts; attempt++) {
            try {
              const part = is25Preview
                ? {
                    text: `Say in a bold, deep, powerful news anchor voice in ${languageName}: ${cleanText}`,
                  }
                : {
                    text: cleanText,
                    speechMetadata: {
                      style: `Strictly single consistent speaker: deep, bold, authoritative baritone adult Indian male television quiz show anchor; maintain identical steady low pitch, timbre, and calm measured broadcast cadence across every clip; speak exclusively in ${languageName}.`,
                    },
                  };

              const response = await ttsAi.models.generateContent({
                model: modelName,
                contents: [
                  {
                    role: 'user',
                    parts: [part],
                  },
                ],
                config: {
                  responseModalities: ['AUDIO'],
                  ...(is25Preview ? {} : { seed: 42 }),
                  speechConfig: {
                    voiceConfig: {
                      prebuiltVoiceConfig: {
                        voiceName: VOICE_NAME,
                      },
                    },
                  },
                },
              });

              const inlineData = response.candidates?.[0]?.content?.parts?.[0]?.inlineData;
              const b64 = inlineData?.data;
              if (!b64) {
                lastTtsError = `empty_audio(${modelName}): finishReason=${response.candidates?.[0]?.finishReason || 'unknown'}`;
                if (attempt < maxAttempts) {
                  await new Promise((r) => setTimeout(r, attempt * 400));
                  continue;
                }
                break;
              }

              const decodedBuffer = Buffer.from(b64, 'base64');
              if (decodedBuffer.byteLength < 1000) {
                lastTtsError = `tiny_audio(${modelName}): ${decodedBuffer.byteLength} bytes`;
                if (attempt < maxAttempts) {
                  await new Promise((r) => setTimeout(r, attempt * 400));
                  continue;
                }
                break;
              }

              const audioBuffer = wrapRawPcmAsWavIfNeeded(decodedBuffer, inlineData?.mimeType);

              // Lock this single model for the entire server session so voice never shifts across questions
              if (!lockedTtsModel) {
                lockedTtsModel = modelName;
              }
              lastTtsError = '';
              setMemoryTtsCache(cacheKey, audioBuffer);
              await writePersistentTtsCache({
                cacheKey,
                lang: params.lang,
                cleanText,
                audioBuffer,
              });
              return audioBuffer;
            } catch (err) {
              lastTtsError = err instanceof Error ? err.message : String(err);
              console.warn(`[Gemini TTS:${modelName}] Attempt ${attempt}/${maxAttempts} failed:`, err);
              if (isNotFoundOrUnsupported(err)) {
                // Model unavailable on this endpoint — release lock if set and try next model
                if (lockedTtsModel === modelName) {
                  lockedTtsModel = null;
                }
                break;
              }
              if (isQuotaOrRateLimit(err)) {
                if (!lockedTtsModel) {
                  // Still selecting initial working model: fall through immediately
                  break;
                }
                // Already locked onto one voice model: wait briefly and retry same model instead of changing voice
                if (attempt < maxAttempts) {
                  await new Promise((r) => setTimeout(r, attempt * 900));
                  continue;
                }
                break;
              }
              if (attempt < maxAttempts) {
                await new Promise((r) => setTimeout(r, attempt * 450));
              }
            }
          }
        }
        return null;
      });
    } finally {
      inFlightTts.delete(cacheKey);
    }
  })();

  inFlightTts.set(cacheKey, generationPromise);
  const generated = await generationPromise;
  return generated ? { buffer: generated, source: 'gemini' } : null;
}

export async function getTtsCacheStats(): Promise<{
  geminiKeyConfigured: boolean;
  totalClips: number;
  totalBytes: number;
  byLang: Array<{ lang: string; clips: number; bytes: number }>;
}> {
  try {
    const rows = await pgDb
      .select({
        lang: ttsCache.lang,
        clips: sql<number>`count(*)::int`,
        bytes: sql<number>`coalesce(sum(${ttsCache.byteLength}), 0)::bigint`,
      })
      .from(ttsCache)
      .groupBy(ttsCache.lang);

    let totalClips = 0;
    let totalBytes = 0;
    const byLang = rows.map((r) => {
      const clips = Number(r.clips) || 0;
      const bytes = Number(r.bytes) || 0;
      totalClips += clips;
      totalBytes += bytes;
      return { lang: r.lang, clips, bytes };
    });

    return {
      geminiKeyConfigured: isGeminiConfigured(),
      totalClips,
      totalBytes,
      byLang,
    };
  } catch (err) {
    console.warn('[TTS Cache] Failed to query cache stats:', err);
    return {
      geminiKeyConfigured: isGeminiConfigured(),
      totalClips: 0,
      totalBytes: 0,
      byLang: [],
    };
  }
}

export async function pregenerateQuestionVoices(params: {
  questions: Array<{ prompt: string; options: string[]; explanation?: string }>;
  lang: SupportedLangCode;
  anchorCueMode: boolean;
}): Promise<{
  total: number;
  alreadyCached: number;
  newlyGenerated: number;
  failed: number;
}> {
  const localized = await translateQuestionsBatch(params.questions, params.lang);
  const phrases = SPEECH_PHRASES[params.lang] || SPEECH_PHRASES.en;

  let alreadyCached = 0;
  let newlyGenerated = 0;
  let failed = 0;

  for (let i = 0; i < localized.length; i++) {
    const q = localized[i];
    if (params.anchorCueMode) {
      const parts = buildStructuredAnchorParts({
        questionNumber: i + 1,
        prompt: q.prompt,
        options: q.options,
        lang: params.lang,
        introCue: phrases.anchorIntro,
        outroCue: phrases.anchorTimerStart,
      });
      const clipTexts = [parts.numberText, parts.mainBodyText].filter(Boolean);
      let anyGenerated = false;
      let anyFailed = false;
      for (const clipText of clipTexts) {
        const res = await synthesizeMaleAnchorSpeech({ text: clipText, lang: params.lang });
        if (!res) anyFailed = true;
        else if (res.source === 'gemini') anyGenerated = true;
      }
      if (anyFailed) failed += 1;
      else if (anyGenerated) newlyGenerated += 1;
      else alreadyCached += 1;
    } else {
      const { fullText } = buildLocalizedAnchorScript({
        questionNumber: i + 1,
        prompt: q.prompt,
        options: q.options,
        lang: params.lang,
      });

      const result = await synthesizeMaleAnchorSpeech({
        text: fullText,
        lang: params.lang,
      });

      if (!result) {
        failed += 1;
      } else if (result.source === 'gemini') {
        newlyGenerated += 1;
      } else {
        alreadyCached += 1;
      }
    }
  }

  return {
    total: localized.length,
    alreadyCached,
    newlyGenerated,
    failed,
  };
}
