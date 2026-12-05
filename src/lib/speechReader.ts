// Multi-language Bold Male TV-Anchor Voice Reader (Server Gemini Charon TTS + Language-matched Web Speech fallback)
import { SPEECH_LOCALE_BY_LANG, type LangCode } from './i18n';
import { buildLocalizedAnchorScript } from './anchorScript';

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

let activeAudio: HTMLAudioElement | null = null;
const missedServerTtsKeys = new Set<string>();
const clientAudioUrlCache = new Map<string, string>();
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
  const voices = window.speechSynthesis.getVoices();
  if (!voices || voices.length === 0) {
    return cachedVoiceByLang.get(langCode) ?? { voice: null, isMale: false };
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
  cachedVoiceByLang.set(langCode, picked);
  return picked;
}

export function primeMaleSpeech(lang: LangCode = 'en'): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  try {
    selectBestMaleVoiceForLang(lang);
    window.speechSynthesis.cancel();
    const silent = new SpeechSynthesisUtterance(' ');
    silent.lang = SPEECH_LOCALE_BY_LANG[lang] || 'en-IN';
    silent.volume = 0;
    silent.rate = 2;
    window.speechSynthesis.speak(silent);
  } catch {
    // ignore speech priming errors on restricted browsers
  }
}

export function stopSpeechReader(): void {
  if (activeAudio) {
    try {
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

export function speakQuestionAndOptionsMale(params: {
  questionNumber: number;
  prompt: string;
  options: string[];
  lang?: LangCode;
  introCue?: string;
  outroCue?: string;
  onComplete?: () => void;
  enabled: boolean;
}): () => void {
  if (!params.enabled || typeof window === 'undefined') {
    params.onComplete?.();
    return () => {};
  }

  const lang: LangCode = params.lang ?? 'en';
  const { fullText, segments } = buildLocalizedAnchorScript({
    questionNumber: params.questionNumber,
    prompt: params.prompt,
    options: params.options,
    lang,
    introCue: params.introCue,
    outroCue: params.outroCue,
  });

  let cancelled = false;
  let completed = false;
  let startedWebSpeech = false;
  let pauseTimer: number | undefined;
  let fallbackTimer: number | undefined;
  let stepWatchdogTimer: number | undefined;
  let audioWatchdogTimer: number | undefined;
  let voicesListenerAttached = false;
  const abortController = new AbortController();

  const notifyCompleteOnce = () => {
    if (cancelled || completed) return;
    completed = true;
    if (stepWatchdogTimer) window.clearTimeout(stepWatchdogTimer);
    if (audioWatchdogTimer) window.clearTimeout(audioWatchdogTimer);
    params.onComplete?.();
  };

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
        const utterLang = voice?.lang || SPEECH_LOCALE_BY_LANG[lang] || 'en-IN';

        let step = 0;

        const speakNext = () => {
          if (cancelled) return;
          if (step >= segments.length) {
            notifyCompleteOnce();
            return;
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
          const advance = () => {
            if (cancelled || stepDone) return;
            stepDone = true;
            if (stepWatchdogTimer) window.clearTimeout(stepWatchdogTimer);
            if (step >= segments.length) {
              if (current.pauseAfterMs > 0) {
                pauseTimer = window.setTimeout(notifyCompleteOnce, current.pauseAfterMs);
              } else {
                notifyCompleteOnce();
              }
              return;
            }
            if (current.pauseAfterMs > 0) {
              pauseTimer = window.setTimeout(speakNext, current.pauseAfterMs);
            } else {
              speakNext();
            }
          };

          utter.onend = advance;
          utter.onerror = advance;

          // Safety watchdog per segment in case browser suppresses onend
          const estMs = Math.min(14000, Math.max(3500, current.text.length * 95));
          stepWatchdogTimer = window.setTimeout(advance, estMs);

          synth.speak(utter);
          if (synth.paused) {
            synth.resume();
          }
        };

        pauseTimer = window.setTimeout(speakNext, 150);
      } catch {
        notifyCompleteOnce();
      }
    };

    const voices = window.speechSynthesis.getVoices();
    if (voices.length > 0) {
      run();
    } else {
      voicesListenerAttached = true;
      const onVoicesChanged = () => {
        window.speechSynthesis.removeEventListener('voiceschanged', onVoicesChanged);
        voicesListenerAttached = false;
        run();
      };
      window.speechSynthesis.addEventListener('voiceschanged', onVoicesChanged);
      fallbackTimer = window.setTimeout(() => {
        if (voicesListenerAttached) {
          window.speechSynthesis.removeEventListener('voiceschanged', onVoicesChanged);
          voicesListenerAttached = false;
        }
        run();
      }, 180);
    }
  };

  const attachAudioPlayback = (url: string) => {
    if (cancelled) return;
    const audio = new Audio(url);
    activeAudio = audio;

    // Max safety timeout so the timer never hangs permanently
    audioWatchdogTimer = window.setTimeout(notifyCompleteOnce, 32000);

    audio.onloadedmetadata = () => {
      if (cancelled || !Number.isFinite(audio.duration) || audio.duration <= 0) return;
      if (audioWatchdogTimer) window.clearTimeout(audioWatchdogTimer);
      audioWatchdogTimer = window.setTimeout(notifyCompleteOnce, Math.ceil(audio.duration * 1000) + 1200);
    };

    audio.onended = () => notifyCompleteOnce();
    audio.onerror = () => {
      if (audioWatchdogTimer) window.clearTimeout(audioWatchdogTimer);
      if (!cancelled) startWebSpeechFallback();
    };
    audio.play().catch(() => {
      if (audioWatchdogTimer) window.clearTimeout(audioWatchdogTimer);
      if (!cancelled) startWebSpeechFallback();
    });
  };

  const tryServerCharonTts = async () => {
    stopSpeechReader();

    const cacheKey = `${lang}::${fullText}`;
    if (missedServerTtsKeys.has(cacheKey)) {
      startWebSpeechFallback();
      return;
    }

    const existingUrl = clientAudioUrlCache.get(cacheKey);
    if (existingUrl) {
      attachAudioPlayback(existingUrl);
      return;
    }

    try {
      const res = await fetch('/api/tts/speak', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: fullText, lang }),
        signal: abortController.signal,
      });

      if (!res.ok) {
        if (res.status === 503) {
          missedServerTtsKeys.add(cacheKey);
        }
        if (!cancelled) startWebSpeechFallback();
        return;
      }

      const blob = await res.blob();
      if (cancelled || blob.size === 0) {
        if (!cancelled) startWebSpeechFallback();
        return;
      }

      const objectUrl = URL.createObjectURL(blob);
      if (clientAudioUrlCache.size > 60) {
        const firstKey = clientAudioUrlCache.keys().next().value;
        if (firstKey) {
          const oldUrl = clientAudioUrlCache.get(firstKey);
          if (oldUrl) URL.revokeObjectURL(oldUrl);
          clientAudioUrlCache.delete(firstKey);
        }
      }
      clientAudioUrlCache.set(cacheKey, objectUrl);
      attachAudioPlayback(objectUrl);
    } catch {
      if (!cancelled) startWebSpeechFallback();
    }
  };

  void tryServerCharonTts();

  return () => {
    cancelled = true;
    abortController.abort();
    if (pauseTimer) window.clearTimeout(pauseTimer);
    if (fallbackTimer) window.clearTimeout(fallbackTimer);
    if (stepWatchdogTimer) window.clearTimeout(stepWatchdogTimer);
    if (audioWatchdogTimer) window.clearTimeout(audioWatchdogTimer);
    stopSpeechReader();
  };
}
