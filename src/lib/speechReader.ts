// Multi-language Bold Male TV-Anchor Voice Reader (Strictly Single Gemini Charon Voice)
import { SPEECH_LOCALE_BY_LANG, type LangCode } from './i18n';
import { buildLocalizedAnchorScript, buildStructuredAnchorParts } from './anchorScript';
import { getSharedStageAudioContext } from '../components/StageEmblem';

const MALE_VOICE_REGEX =
  /\b(male|man|rishi|prabhat|ravi|hemant|madhur|bashkar|tanmay|valluvar|mohan|subash|surya|arjun|daniel|david|mark|george|ryan|alex|arthur|james|thomas|oliver|guy|aaron|fred|jon|paul|andrew|brian|christopher|eric|steven|roger|liam|william|microsoft ravi|microsoft prabhat|microsoft madhur|microsoft hemant|microsoft bashkar|microsoft valluvar|microsoft mohan|google uk english male)\b|en-gb-x-gbd|en-gb-x-rjs|en-in-x-end|en-in-x-ene|hi-in-x-hie|hi-in-x-hid|bn-in-x-bnd|bn-in-x-bne|ta-in-x-tad|te-in-x-ted/i;

const FEMALE_VOICE_REGEX =
  /\b(female|woman|heera|kalpana|swara|lekha|veena|neerja|aditi|raveena|tanishaa|pallavi|shruti|subhasini|samantha|karen|victoria|zira|hazel|susan|libby|sonia|kate|serena|fiona|tessa|moira|alice|aria|jenny|natasha|sara|emma|claire|ava|allison|catherine|martha|kathy|princess)\b|^google us english$|^google uk english female$|en-in-x-enc|en-in-x-ena|hi-in-x-hia|hi-in-x-hic|bn-in-x-bna|bn-in-x-bnc|ta-in-x-tac|te-in-x-tec/i;

const LANG_PREFIX_FALLBACKS: Record<LangCode, string[]> = {
  hi: ['hi-in', 'hi'],
  bn: ['bn-in', 'bn-bd', 'bn'],
  as: ['as-in', 'as', 'bn-in', 'bn'],
  or: ['or-in', 'or', 'hi-in'],
  ta: ['ta-in', 'ta-sg', 'ta-lk', 'ta'],
  te: ['te-in', 'te'],
  en: ['en-in', 'en-gb', 'en-us', 'en'],
};

interface CachedSpeechAsset {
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
const cachedVoiceByLang = new Map<LangCode, { voice: SpeechSynthesisVoice | null; isMale: boolean }>();

function scoreVoiceForLang(voice: SpeechSynthesisVoice, langCode: LangCode): { score: number; isMale: boolean } {
  const nameLower = voice.name.trim().toLowerCase();
  const nameAndUri = `${voice.name} ${voice.voiceURI}`.toLowerCase();
  const vLang = (voice.lang || '').toLowerCase();

  const prefixes = LANG_PREFIX_FALLBACKS[langCode];
  let score = 0;
  let langMatched = false;

  for (let i = 0; i < prefixes.length; i++) {
    if (vLang.startsWith(prefixes[i])) {
      score += 240 - i * 35;
      langMatched = true;
      break;
    }
  }

  if (!langMatched) {
    score -= 300;
  }

  let isMale = false;
  if (MALE_VOICE_REGEX.test(nameAndUri)) {
    score += 140;
    isMale = true;
  }
  if (FEMALE_VOICE_REGEX.test(nameLower) || FEMALE_VOICE_REGEX.test(nameAndUri)) {
    score -= 110;
    isMale = false;
  }

  if (nameLower.includes('natural') || nameLower.includes('online')) {
    score += 18;
  }
  if (voice.localService) {
    score += 6;
  }

  return { score, isMale };
}

function selectBestMaleVoiceForLang(langCode: LangCode): { voice: SpeechSynthesisVoice | null; isMale: boolean } {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    return { voice: null, isMale: false };
  }
  const alreadyLocked = cachedVoiceByLang.get(langCode);
  if (alreadyLocked?.voice) {
    return alreadyLocked;
  }

  const voices = window.speechSynthesis.getVoices();
  if (!voices || voices.length === 0) {
    return alreadyLocked ?? { voice: null, isMale: false };
  }

  let best: SpeechSynthesisVoice | null = null;
  let bestScore = -Infinity;
  let bestMale = false;

  for (const v of voices) {
    const { score, isMale } = scoreVoiceForLang(v, langCode);
    if (score > bestScore) {
      bestScore = score;
      best = v;
      bestMale = isMale;
    }
  }

  const picked = { voice: best, isMale: bestMale };
  if (picked.voice) {
    cachedVoiceByLang.set(langCode, picked);
  }
  return picked;
}

export function primeMaleSpeech(lang: LangCode = 'hi'): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  try {
    selectBestMaleVoiceForLang(lang);
    window.speechSynthesis.cancel();
    const silent = new SpeechSynthesisUtterance(' ');
    silent.lang = SPEECH_LOCALE_BY_LANG[lang] || 'hi-IN';
    silent.volume = 0;
    silent.rate = 2;
    window.speechSynthesis.speak(silent);
  } catch {
    // ignore speech priming errors on restricted browsers
  }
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
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // ignore
    }
  }
}

async function fetchCharonSpeechAsset(fullText: string, lang: LangCode): Promise<FetchTtsResult> {
  const trimmed = fullText.trim();
  if (!trimmed) {
    return { asset: null, serverUnavailable: false };
  }

  const cacheKey = `v2::${lang}::${trimmed}`;
  const existing = clientSpeechCache.get(cacheKey);
  if (existing) {
    if (!existing.audioBuffer) {
      const ctx = getSharedStageAudioContext();
      if (ctx) {
        try {
          const res = await fetch(existing.objectUrl);
          const arr = await res.arrayBuffer();
          existing.audioBuffer = await ctx.decodeAudioData(arr);
        } catch {
          // keep objectUrl backup
        }
      }
    }
    return { asset: existing, serverUnavailable: false };
  }

  const pending = inFlightClientTts.get(cacheKey);
  if (pending) return pending;

  const task = (async (): Promise<FetchTtsResult> => {
    const maxAttempts = 4;
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      const reqAbort = new AbortController();
      const timeoutId = window.setTimeout(() => reqAbort.abort(), 14000);
      try {
        const res = await fetch('/api/tts/speak', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text: trimmed, lang }),
          signal: reqAbort.signal,
        });
        window.clearTimeout(timeoutId);

        if (res.status === 503) {
          return { asset: null, serverUnavailable: true };
        }

        if (!res.ok) {
          if (attempt < maxAttempts && (res.status >= 500 || res.status === 429)) {
            await new Promise((r) => setTimeout(r, 400 * attempt));
            continue;
          }
          return { asset: null, serverUnavailable: false };
        }

        const arr = await res.arrayBuffer();
        if (arr.byteLength < 500) {
          if (attempt < maxAttempts) {
            await new Promise((r) => setTimeout(r, 350 * attempt));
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
            // slice(0) because decodeAudioData detaches its input ArrayBuffer
            audioBuffer = await ctx.decodeAudioData(arr.slice(0));
          } catch {
            audioBuffer = null;
          }
        }

        if (clientSpeechCache.size > 90) {
          const firstKey = clientSpeechCache.keys().next().value;
          if (firstKey) {
            const old = clientSpeechCache.get(firstKey);
            if (old?.objectUrl) URL.revokeObjectURL(old.objectUrl);
            clientSpeechCache.delete(firstKey);
          }
        }

        const asset: CachedSpeechAsset = { objectUrl, audioBuffer };
        clientSpeechCache.set(cacheKey, asset);
        return { asset, serverUnavailable: false };
      } catch {
        window.clearTimeout(timeoutId);
        if (attempt < maxAttempts) {
          await new Promise((r) => setTimeout(r, 400 * attempt));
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

function findOptionRevealMs(buffer: AudioBuffer, questionRatio: number): number {
  const durationMs = buffer.duration * 1000;
  const estMs = durationMs * questionRatio;
  try {
    const data = buffer.getChannelData(0);
    const sr = buffer.sampleRate;
    const windowMs = Math.max(1200, durationMs * 0.16);
    const minSample = Math.max(0, Math.floor(((estMs - windowMs) / 1000) * sr));
    const maxSample = Math.min(data.length - 1, Math.floor(((estMs + windowMs) / 1000) * sr));
    const stepSamples = Math.max(1, Math.floor(0.02 * sr)); // 20ms chunks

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
  const { fullText, segments } = buildLocalizedAnchorScript({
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
  let startedWebSpeech = false;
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

  // Fallback only when server explicitly reports Gemini API key is unconfigured (503 TTS_UNAVAILABLE)
  const startWebSpeechFallback = () => {
    if (cancelled || startedWebSpeech) return;
    startedWebSpeech = true;

    if (!('speechSynthesis' in window)) {
      notifyCompleteOnce();
      return;
    }

    const run = () => {
      if (cancelled) return;
      try {
        const synth = window.speechSynthesis;
        synth.cancel();

        const { voice, isMale } = selectBestMaleVoiceForLang(lang);
        const pitch = isMale ? 0.78 : 0.62;
        const rate = lang === 'en' ? 0.87 : 0.86;
        const utterLang = voice?.lang || SPEECH_LOCALE_BY_LANG[lang] || 'hi-IN';

        let step = 0;

        const speakNext = () => {
          if (cancelled) return;
          if (step >= segments.length) {
            notifyCompleteOnce();
            return;
          }
          // Reveal options right when Web Speech reaches the options block (segment index >= 3)
          if (isStructuredKbc && step >= 3) {
            triggerOptionsOnce();
          }
          const current = segments[step];
          step += 1;

          const utter = new SpeechSynthesisUtterance(current.text);
          if (voice) utter.voice = voice;
          utter.lang = utterLang;
          utter.pitch = pitch;
          utter.rate = rate;
          utter.volume = 1;

          let stepDone = false;
          let stepWatchdog: number | undefined;
          const advance = () => {
            if (cancelled || stepDone) return;
            stepDone = true;
            clearTimer(stepWatchdog);
            if (step >= segments.length) {
              if (current.pauseAfterMs > 0) {
                registerTimer(notifyCompleteOnce, current.pauseAfterMs);
              } else {
                notifyCompleteOnce();
              }
              return;
            }
            if (current.pauseAfterMs > 0) {
              registerTimer(speakNext, current.pauseAfterMs);
            } else {
              speakNext();
            }
          };

          utter.onend = advance;
          utter.onerror = advance;

          const estMs = Math.min(14000, Math.max(3500, current.text.length * 95));
          stepWatchdog = registerTimer(advance, estMs);

          synth.speak(utter);
          if (synth.paused) {
            synth.resume();
          }
        };

        registerTimer(speakNext, 150);
      } catch {
        notifyCompleteOnce();
      }
    };

    const voices = window.speechSynthesis.getVoices();
    if (voices.length > 0) {
      run();
    } else {
      let voicesListenerAttached = true;
      const onVoicesChanged = () => {
        window.speechSynthesis.removeEventListener('voiceschanged', onVoicesChanged);
        voicesListenerAttached = false;
        run();
      };
      window.speechSynthesis.addEventListener('voiceschanged', onVoicesChanged);
      registerTimer(() => {
        if (voicesListenerAttached) {
          window.speechSynthesis.removeEventListener('voiceschanged', onVoicesChanged);
          voicesListenerAttached = false;
        }
        run();
      }, 180);
    }
  };

  const playSingleAsset = async (
    asset: CachedSpeechAsset,
    optionsRevealRatio?: number
  ): Promise<void> => {
    if (cancelled) return;

    const ctx = getSharedStageAudioContext();
    if (ctx && asset.audioBuffer) {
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
          src.buffer = asset.audioBuffer!;
          src.connect(gain);
          gain.connect(ctx.destination);
          activeBufferSource = src;

          if (typeof optionsRevealRatio === 'number') {
            const revealMs = findOptionRevealMs(asset.audioBuffer!, optionsRevealRatio);
            revealId = registerTimer(triggerOptionsOnce, revealMs);
          }

          const ms = Math.ceil(asset.audioBuffer!.duration * 1000) + 500;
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

    // HTMLAudio playback strictly using the same Charon WAV asset (never switches voice)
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
      watchdogId = registerTimer(finish, 30000);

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

    if (structuredParts) {
      const pNum = fetchCharonSpeechAsset(structuredParts.numberText, lang);
      const pBody = fetchCharonSpeechAsset(structuredParts.mainBodyText, lang);

      const numRes = await pNum;
      if (cancelled) return;

      if (numRes.serverUnavailable) {
        startWebSpeechFallback();
        return;
      }
      if (numRes.asset) {
        await playSingleAsset(numRes.asset);
        if (cancelled) return;
      }

      // Strictly 2-second pause after announcing "सवाल नंबर N" / "Question number N"
      await waitCancellable(2000);
      if (cancelled) return;

      const bodyRes = await pBody;
      if (cancelled) return;
      if (bodyRes.serverUnavailable) {
        startWebSpeechFallback();
        return;
      }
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
      if (!cancelled) notifyCompleteOnce();
    } else if (res.serverUnavailable) {
      startWebSpeechFallback();
    } else {
      notifyCompleteOnce();
    }
  };

  void runServerCharonSequence();

  return () => {
    cancelled = true;
    for (const id of activeTimers) window.clearTimeout(id);
    activeTimers.clear();
    stopSpeechReader();
  };
}
