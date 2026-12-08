// Multi-language Bold Male TV-Anchor Voice Reader (Strictly Single Gemini Charon Voice — Never Switches Voice)
import { SPEECH_PHRASES, type LangCode } from './i18n';
import { buildLocalizedAnchorScript, buildStructuredAnchorParts } from './anchorScript';
import { getSharedStageAudioContext, unlockStageAudio } from '../components/StageEmblem';

interface CachedSpeechAsset {
  blob: Blob;
  objectUrl: string;
  audioBuffer: AudioBuffer | null;
}

interface FetchTtsResult {
  asset: CachedSpeechAsset | null;
  serverUnavailable: boolean;
}

let activeAudio: HTMLAudioElement | null = null;
let activeBufferSource: AudioBufferSourceNode | null = null;
const clientSpeechCache = new Map<string, CachedSpeechAsset>();
const inFlightClientTts = new Map<string, Promise<FetchTtsResult>>();

export function primeMaleSpeech(_lang: LangCode = 'hi'): void {
  // Strictly unlock Web Audio Context for Gemini Charon playback (no browser Web Speech voice priming)
  unlockStageAudio();
}

export function stopSpeechReader(): void {
  if (activeBufferSource) {
    try {
      activeBufferSource.onended = null;
      activeBufferSource.stop();
    } catch {
      // ignore
    }
    activeBufferSource = null;
  }
  if (activeAudio) {
    try {
      activeAudio.onended = null;
      activeAudio.onerror = null;
      activeAudio.pause();
      activeAudio.currentTime = 0;
    } catch {
      // ignore
    }
    activeAudio = null;
  }
}

async function decodeAssetBuffer(asset: CachedSpeechAsset): Promise<AudioBuffer | null> {
  if (asset.audioBuffer) return asset.audioBuffer;
  const ctx = getSharedStageAudioContext();
  if (!ctx) return null;
  try {
    const arr = await asset.blob.arrayBuffer();
    asset.audioBuffer = await ctx.decodeAudioData(arr);
    return asset.audioBuffer;
  } catch {
    return null;
  }
}

async function fetchCharonSpeechAsset(
  fullText: string,
  lang: LangCode,
  opts?: { maxAttempts?: number; timeoutMs?: number }
): Promise<FetchTtsResult> {
  const trimmed = fullText.trim();
  if (!trimmed) {
    return { asset: null, serverUnavailable: false };
  }

  const cacheKey = `v3::${lang}::${trimmed}`;
  const existing = clientSpeechCache.get(cacheKey);
  if (existing) {
    if (!existing.audioBuffer) {
      await decodeAssetBuffer(existing);
    }
    return { asset: existing, serverUnavailable: false };
  }

  const pending = inFlightClientTts.get(cacheKey);
  if (pending) return pending;

  const task = (async (): Promise<FetchTtsResult> => {
    const maxAttempts = opts?.maxAttempts ?? 4;
    const timeoutMs = opts?.timeoutMs ?? 14000;
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      const reqAbort = new AbortController();
      const timeoutId = window.setTimeout(() => reqAbort.abort(), timeoutMs);
      try {
        const res = await fetch('/api/tts/speak', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text: trimmed, lang }),
          signal: reqAbort.signal,
        });
        window.clearTimeout(timeoutId);

        if (res.status === 503) {
          if (attempt < Math.min(2, maxAttempts)) {
            await new Promise((r) => setTimeout(r, 700));
            continue;
          }
          return { asset: null, serverUnavailable: true };
        }

        if (!res.ok) {
          if (attempt < maxAttempts && (res.status >= 500 || res.status === 429 || res.status === 408)) {
            await new Promise((r) => setTimeout(r, Math.min(2500, 450 * attempt)));
            continue;
          }
          return { asset: null, serverUnavailable: false };
        }

        const arr = await res.arrayBuffer();
        if (arr.byteLength < 500) {
          if (attempt < maxAttempts) {
            await new Promise((r) => setTimeout(r, 450 * attempt));
            continue;
          }
          return { asset: null, serverUnavailable: false };
        }

        const blob = new Blob([arr], { type: 'audio/wav' });
        const objectUrl = URL.createObjectURL(blob);

        let audioBuffer: AudioBuffer | null = null;
        const ctx = getSharedStageAudioContext();
        if (ctx) {
          try {
            audioBuffer = await ctx.decodeAudioData(arr.slice(0));
          } catch {
            audioBuffer = null;
          }
        }

        if (clientSpeechCache.size > 120) {
          const firstKey = clientSpeechCache.keys().next().value;
          if (firstKey) {
            const old = clientSpeechCache.get(firstKey);
            if (old?.objectUrl) URL.revokeObjectURL(old.objectUrl);
            clientSpeechCache.delete(firstKey);
          }
        }

        const asset: CachedSpeechAsset = { blob, objectUrl, audioBuffer };
        clientSpeechCache.set(cacheKey, asset);
        return { asset, serverUnavailable: false };
      } catch {
        window.clearTimeout(timeoutId);
        // Patient exponential backoff on weak/unstable mobile network
        if (attempt < maxAttempts) {
          await new Promise((r) => setTimeout(r, Math.min(2500, 450 * attempt)));
          continue;
        }
        return { asset: null, serverUnavailable: false };
      }
    }
    return { asset: null, serverUnavailable: false };
  })().finally(() => {
    inFlightClientTts.delete(cacheKey);
  });

  inFlightClientTts.set(cacheKey, task);
  return task;
}

export function prefetchAnchorSpeech(params: {
  questionNumber: number;
  prompt: string;
  options: string[];
  lang?: LangCode;
  introCue?: string;
  outroCue?: string;
}): void {
  if (typeof window === 'undefined' || !params.prompt.trim()) return;
  const lang: LangCode = params.lang ?? 'hi';
  if (params.introCue && params.outroCue) {
    const parts = buildStructuredAnchorParts({
      questionNumber: params.questionNumber,
      prompt: params.prompt,
      options: params.options,
      lang,
      introCue: params.introCue,
      outroCue: params.outroCue,
    });
    if (parts.numberText) void fetchCharonSpeechAsset(parts.numberText, lang);
    if (parts.mainBodyText) void fetchCharonSpeechAsset(parts.mainBodyText, lang);
  } else {
    const { fullText } = buildLocalizedAnchorScript({
      questionNumber: params.questionNumber,
      prompt: params.prompt,
      options: params.options,
      lang,
      introCue: params.introCue,
      outroCue: params.outroCue,
    });
    void fetchCharonSpeechAsset(fullText, lang);
  }
}

/**
 * Sequentially pre-downloads and decodes all exam questions' Gemini Charon WAVs
 * during the 60-second opening curtain so weak mid-exam internet never interrupts voice.
 */
export function preloadExamAnchorSpeechQueue(params: {
  questions: Array<{ prompt: string; options: string[] }>;
  lang: LangCode;
  questionsPerRound?: number;
}): () => void {
  if (typeof window === 'undefined' || params.questions.length === 0) return () => {};
  let cancelled = false;
  const phrases = SPEECH_PHRASES[params.lang] || SPEECH_PHRASES.hi;
  const perRound = params.questionsPerRound && params.questionsPerRound > 0 ? params.questionsPerRound : params.questions.length;

  void (async () => {
    for (let i = 0; i < params.questions.length; i++) {
      if (cancelled) return;
      const q = params.questions[i];
      if (!q?.prompt?.trim()) continue;
      const displayQNumber = (i % perRound) + 1;
      const parts = buildStructuredAnchorParts({
        questionNumber: displayQNumber,
        prompt: q.prompt,
        options: q.options,
        lang: params.lang,
        introCue: phrases.anchorIntro,
        outroCue: phrases.anchorTimerStart,
      });
      if (parts.numberText) {
        const resNum = await fetchCharonSpeechAsset(parts.numberText, params.lang, {
          maxAttempts: 5,
          timeoutMs: 20000,
        });
        if (cancelled || resNum.serverUnavailable) return;
      }
      await new Promise((r) => setTimeout(r, 250));
      if (cancelled) return;
      if (parts.mainBodyText) {
        const resBody = await fetchCharonSpeechAsset(parts.mainBodyText, params.lang, {
          maxAttempts: 5,
          timeoutMs: 20000,
        });
        if (cancelled || resBody.serverUnavailable) return;
      }
      await new Promise((r) => setTimeout(r, 350));
    }
  })();

  return () => {
    cancelled = true;
  };
}

function findOptionRevealMs(buffer: AudioBuffer, questionRatio: number): number {
  const durationMs = buffer.duration * 1000;
  const estMs = durationMs * questionRatio;
  try {
    const data = buffer.getChannelData(0);
    const sr = buffer.sampleRate;
    const windowMs = Math.max(1200, durationMs * 0.16);
    const minSample = Math.max(0, Math.floor(((estMs - windowMs) / 1000) * sr));
    const maxSample = Math.min(data.length - 1, Math.floor(((estMs + windowMs) / 1000) * sr));
    const stepSamples = Math.max(1, Math.floor(0.02 * sr));

    let bestRunStart = -1;
    let bestRunLen = 0;
    let curRunStart = -1;
    let curRunLen = 0;

    for (let s = minSample; s < maxSample; s += stepSamples) {
      let peak = 0;
      const end = Math.min(data.length, s + stepSamples);
      for (let i = s; i < end; i++) {
        const a = Math.abs(data[i]);
        if (a > peak) peak = a;
      }
      if (peak < 0.015) {
        if (curRunStart < 0) curRunStart = s;
        curRunLen += stepSamples;
        if (curRunLen > bestRunLen) {
          bestRunLen = curRunLen;
          bestRunStart = curRunStart;
        }
      } else {
        curRunStart = -1;
        curRunLen = 0;
      }
    }

    if (bestRunStart >= 0 && bestRunLen >= 0.15 * sr) {
      return Math.max(300, Math.round(((bestRunStart + bestRunLen) / sr) * 1000));
    }
  } catch {
    // fallback to proportional estimate
  }
  return Math.max(400, Math.round(estMs));
}

export function speakQuestionAndOptionsMale(params: {
  questionNumber: number;
  prompt: string;
  options: string[];
  lang?: LangCode;
  introCue?: string;
  outroCue?: string;
  onOptionsStart?: () => void;
  onComplete?: () => void;
  enabled: boolean;
}): () => void {
  if (!params.enabled || typeof window === 'undefined') {
    params.onOptionsStart?.();
    params.onComplete?.();
    return () => {};
  }

  const lang: LangCode = params.lang ?? 'hi';
  const isStructuredKbc = Boolean(params.introCue && params.outroCue);
  const { fullText } = buildLocalizedAnchorScript({
    questionNumber: params.questionNumber,
    prompt: params.prompt,
    options: params.options,
    lang,
    introCue: params.introCue,
    outroCue: params.outroCue,
  });
  const structuredParts = isStructuredKbc
    ? buildStructuredAnchorParts({
        questionNumber: params.questionNumber,
        prompt: params.prompt,
        options: params.options,
        lang,
        introCue: params.introCue,
        outroCue: params.outroCue,
      })
    : null;

  let cancelled = false;
  let completed = false;
  let optionsTriggered = false;
  const activeTimers = new Set<number>();

  const registerTimer = (fn: () => void, ms: number): number => {
    const id = window.setTimeout(() => {
      activeTimers.delete(id);
      fn();
    }, ms);
    activeTimers.add(id);
    return id;
  };

  const clearTimer = (id?: number) => {
    if (id !== undefined) {
      activeTimers.delete(id);
      window.clearTimeout(id);
    }
  };

  const triggerOptionsOnce = () => {
    if (cancelled || optionsTriggered) return;
    optionsTriggered = true;
    params.onOptionsStart?.();
  };

  const notifyCompleteOnce = () => {
    if (cancelled || completed) return;
    completed = true;
    triggerOptionsOnce();
    for (const id of activeTimers) window.clearTimeout(id);
    activeTimers.clear();
    params.onComplete?.();
  };

  const waitCancellable = (ms: number): Promise<void> =>
    new Promise((resolve) => {
      if (cancelled || ms <= 0) {
        resolve();
        return;
      }
      registerTimer(resolve, ms);
    });

  const playSingleAsset = async (
    asset: CachedSpeechAsset,
    optionsRevealRatio?: number
  ): Promise<void> => {
    if (cancelled) return;

    const ctx = getSharedStageAudioContext();
    const decodedBuffer = ctx ? await decodeAssetBuffer(asset) : null;
    if (cancelled) return;

    if (ctx && decodedBuffer) {
      if (ctx.state === 'suspended') {
        await ctx.resume().catch(() => undefined);
      }
      if (cancelled) return;
      await new Promise<void>((resolve) => {
        if (cancelled) {
          resolve();
          return;
        }
        let settled = false;
        let watchdogId: number | undefined;
        let revealId: number | undefined;
        const finish = () => {
          if (settled) return;
          settled = true;
          clearTimer(watchdogId);
          clearTimer(revealId);
          resolve();
        };
        try {
          const src = ctx.createBufferSource();
          const gain = ctx.createGain();
          gain.gain.value = 1.0;
          src.buffer = decodedBuffer;
          src.connect(gain);
          gain.connect(ctx.destination);
          activeBufferSource = src;

          if (typeof optionsRevealRatio === 'number') {
            const revealMs = findOptionRevealMs(decodedBuffer, optionsRevealRatio);
            revealId = registerTimer(triggerOptionsOnce, revealMs);
          }

          const ms = Math.ceil(decodedBuffer.duration * 1000) + 500;
          watchdogId = registerTimer(finish, ms);
          src.onended = () => {
            if (activeBufferSource === src) activeBufferSource = null;
            finish();
          };
          src.start(0);
        } catch {
          activeBufferSource = null;
          finish();
        }
      });
      return;
    }

    // HTMLAudio playback strictly using the exact same Charon WAV blob (never switches voice)
    await new Promise<void>((resolve) => {
      if (cancelled) {
        resolve();
        return;
      }
      let settled = false;
      let watchdogId: number | undefined;
      let revealId: number | undefined;
      const finish = () => {
        if (settled) return;
        settled = true;
        clearTimer(watchdogId);
        clearTimer(revealId);
        resolve();
      };

      const audio = new Audio(asset.objectUrl);
      activeAudio = audio;
      watchdogId = registerTimer(finish, 35000);

      audio.onloadedmetadata = () => {
        if (cancelled || !Number.isFinite(audio.duration) || audio.duration <= 0) return;
        clearTimer(watchdogId);
        watchdogId = registerTimer(finish, Math.ceil(audio.duration * 1000) + 800);
        if (typeof optionsRevealRatio === 'number') {
          revealId = registerTimer(triggerOptionsOnce, Math.round(audio.duration * optionsRevealRatio * 1000));
        }
      };
      audio.onended = finish;
      audio.onerror = finish;
      audio.play().catch(finish);
    });
  };

  const runServerCharonSequence = async () => {
    stopSpeechReader();

    // Strictly single Charon voice only: NEVER fall back to browser/phone Web Speech voices
    if (structuredParts) {
      const pNum = fetchCharonSpeechAsset(structuredParts.numberText, lang, {
        maxAttempts: 3,
        timeoutMs: 12000,
      });
      const pBody = fetchCharonSpeechAsset(structuredParts.mainBodyText, lang, {
        maxAttempts: 3,
        timeoutMs: 12000,
      });

      const numRes = await pNum;
      if (cancelled) return;

      if (numRes.asset) {
        await playSingleAsset(numRes.asset);
        if (cancelled) return;
        // Strictly 2-second pause after announcing "सवाल नंबर N" / "Question number N"
        await waitCancellable(2000);
        if (cancelled) return;
      }

      const bodyRes = await pBody;
      if (cancelled) return;
      if (bodyRes.asset) {
        await playSingleAsset(bodyRes.asset, structuredParts.questionRatio);
      }
      if (!cancelled) notifyCompleteOnce();
      return;
    }

    const res = await fetchCharonSpeechAsset(fullText, lang);
    if (cancelled) return;
    if (res.asset) {
      await playSingleAsset(res.asset);
    }
    if (!cancelled) notifyCompleteOnce();
  };

  void runServerCharonSequence();

  return () => {
    cancelled = true;
    for (const id of activeTimers) window.clearTimeout(id);
    activeTimers.clear();
    stopSpeechReader();
  };
}
