import crypto from 'crypto';
import { GoogleGenAI, Type } from '@google/genai';
import { eq, sql } from 'drizzle-orm';
import { pgDb } from '../../src/db/index.ts';
import { ttsCache } from '../../src/db/schema.ts';
import { SPEECH_PHRASES } from '../../src/lib/i18n.ts';
import { buildLocalizedAnchorScript } from '../../src/lib/anchorScript.ts';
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
};

const VOICE_NAME = 'Charon';
const runtimeTranslationCache = new Map<string, TranslatedQuestionFields>();
const ttsAudioCache = new Map<string, Buffer>();
const inFlightTts = new Map<string, Promise<Buffer | null>>();
const MAX_TTS_CACHE = 240;

function getAiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: { 'User-Agent': 'aistudio-build' },
    },
  });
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
    raw === 'te'
  ) {
    return raw;
  }
  return 'en';
}

export function computeTtsCacheKey(lang: SupportedLangCode, cleanText: string): string {
  return crypto
    .createHash('sha256')
    .update(`${VOICE_NAME}::${lang}::${cleanText}`)
    .digest('hex');
}

function setMemoryTtsCache(cacheKey: string, audioBuffer: Buffer): void {
  if (ttsAudioCache.size >= MAX_TTS_CACHE) {
    const oldestKey = ttsAudioCache.keys().next().value;
    if (oldestKey) ttsAudioCache.delete(oldestKey);
  }
  ttsAudioCache.set(cacheKey, audioBuffer);
}

export interface TranslatableQuestionLike {
  prompt: string;
  options: string[];
  explanation?: string;
}

export async function translateQuestionsBatch<T extends TranslatableQuestionLike>(
  items: T[],
  targetLang: SupportedLangCode
): Promise<T[]> {
  if (targetLang === 'en' || items.length === 0) {
    return items;
  }

  const resolved: Array<TranslatedQuestionFields | null> = items.map((item) => {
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

  if (missingIndices.length > 0) {
    const ai = getAiClient();
    if (ai) {
      try {
        const payload = missingIndices.map((idx) => ({
          idx,
          prompt: items[idx].prompt,
          options: items[idx].options,
          explanation: items[idx].explanation || '',
        }));

        const response = await ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: [
            {
              role: 'user',
              parts: [
                {
                  text: `Translate these multiple-choice academic quiz questions accurately into ${LANG_NAME_BY_CODE[targetLang]}. Keep mathematical symbols, numbers, units, and option ordering strictly intact. Return JSON array matching the schema.\n\n${JSON.stringify(payload)}`,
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

        for (const tr of parsed) {
          const orig = items[tr.idx];
          if (!orig || !Array.isArray(tr.options) || tr.options.length !== orig.options.length) {
            continue;
          }
          const cleanEntry: TranslatedQuestionFields = {
            prompt: tr.prompt || orig.prompt,
            options: tr.options,
            explanation: tr.explanation || orig.explanation || '',
          };
          resolved[tr.idx] = cleanEntry;
          runtimeTranslationCache.set(`${targetLang}::${orig.prompt.trim()}`, cleanEntry);
        }
      } catch (err) {
        console.warn('[Gemini Translate] Falling back to base language for uncached items:', err);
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

  const ai = getAiClient();
  if (!ai) {
    return null;
  }

  const languageName = LANG_NAME_BY_CODE[params.lang];
  const generationPromise = (async (): Promise<Buffer | null> => {
    try {
      const response = await ai.models.generateContent({
        model: 'gemini-3.8-flash-lite-tts',
        contents: [
          {
            role: 'user',
            parts: [
              {
                text: cleanText,
                speechMetadata: {
                  style: `Deep, bold, authoritative, calm Indian male television quiz show anchor reading clearly and unhurriedly in ${languageName}.`,
                },
              },
            ],
          },
        ],
        config: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: {
                voiceName: VOICE_NAME,
              },
            },
          },
        },
      });

      const b64 = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
      if (!b64) return null;

      const audioBuffer = Buffer.from(b64, 'base64');
      setMemoryTtsCache(cacheKey, audioBuffer);
      await writePersistentTtsCache({
        cacheKey,
        lang: params.lang,
        cleanText,
        audioBuffer,
      });
      return audioBuffer;
    } catch (err) {
      console.warn('[Gemini TTS] Synthesis failed:', err);
      return null;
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
    const { fullText } = buildLocalizedAnchorScript({
      questionNumber: i + 1,
      prompt: q.prompt,
      options: q.options,
      lang: params.lang,
      introCue: params.anchorCueMode ? phrases.anchorIntro : undefined,
      outroCue: params.anchorCueMode ? phrases.anchorTimerStart : undefined,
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

  return {
    total: localized.length,
    alreadyCached,
    newlyGenerated,
    failed,
  };
}
