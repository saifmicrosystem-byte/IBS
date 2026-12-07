export type StageTierTheme = 't0' | 't10' | 't20' | 't50';

export function getTierFromFee(feeInr: number): StageTierTheme {
  if (feeInr <= 0) return 't0';
  if (feeInr <= 30) return 't10';
  if (feeInr <= 50) return 't20';
  return 't50';
}

const TIER_SVG_VARS: Record<
  StageTierTheme,
  { gold: string; text: string; text2: string; n1: string; n2: string; n3: string; inner: string }
> = {
  t0: {
    gold: '#fcd34d',
    text: '#fef3c7',
    text2: '#fbbf24',
    n1: '#b45309',
    n2: '#78350f',
    n3: '#2e1005',
    inner: '#3b1506',
  },
  t10: {
    gold: '#7dd3fc',
    text: '#e0f2fe',
    text2: '#7dd3fc',
    n1: '#075985',
    n2: '#0c2d6b',
    n3: '#051642',
    inner: '#061c4e',
  },
  t20: {
    gold: '#f0abfc',
    text: '#f5d0fe',
    text2: '#f0abfc',
    n1: '#7e22ce',
    n2: '#4c1d95',
    n3: '#1e0a3c',
    inner: '#2a0a4a',
  },
  t50: {
    gold: '#fda4af',
    text: '#ffe4e6',
    text2: '#fda4af',
    n1: '#be123c',
    n2: '#881337',
    n3: '#3b0214',
    inner: '#4c0519',
  },
};

export function RotatingStageEmblem({
  tier = 't0',
  inline = false,
  className = '',
}: {
  tier?: StageTierTheme;
  inline?: boolean;
  className?: string;
}) {
  const c = TIER_SVG_VARS[tier];
  const gradId = `mp-bg-${tier}-${inline ? 'inline' : 'bg'}`;
  const pathId = `mp-ring-${tier}-${inline ? 'inline' : 'bg'}`;

  return (
    <div
      aria-hidden="true"
      className={
        inline
          ? `pointer-events-none relative flex items-center justify-center ${className}`
          : `pointer-events-none fixed inset-0 flex items-center justify-center z-0 opacity-25 sm:opacity-30 ${className}`
      }
    >
      <div
        className={
          inline
            ? 'w-32 h-32 sm:w-40 sm:h-40 drop-shadow-[0_0_24px_rgba(245,197,66,0.55)]'
            : 'w-56 h-56 sm:w-72 sm:h-72 drop-shadow-[0_0_24px_rgba(245,197,66,0.45)]'
        }
      >
        <svg viewBox="0 0 200 200" width="100%" height="100%">
          <defs>
            <radialGradient id={gradId} cx="50%" cy="50%" r="50%">
              <stop offset="0" stopColor={c.n1} />
              <stop offset="0.6" stopColor={c.n2} />
              <stop offset="1" stopColor={c.n3} />
            </radialGradient>
            <path id={pathId} d="M28,100 a72,72 0 1,1 144,0 a72,72 0 1,1 -144,0" />
          </defs>
          <circle cx="100" cy="100" r="98" fill={`url(#${gradId})`} stroke={c.gold} strokeWidth="3" />
          <g className="emblem-spin-rev">
            <circle
              cx="100"
              cy="100"
              r="92"
              fill="none"
              stroke="#ffffff"
              strokeWidth="3"
              strokeDasharray="0.1 7.2"
              strokeLinecap="round"
              opacity="0.9"
            />
          </g>
          <g className="emblem-spin">
            <text fontSize="14.5" fontWeight="800" fill={c.text} letterSpacing="1.2">
                <textPath href={`#${pathId}`} textLength="446" lengthAdjust="spacing">
                  INDIAN BEST SCHOLARSHIP ✦ INDIAN BEST SCHOLARSHIP ✦
                </textPath>
            </text>
          </g>
          <circle cx="100" cy="100" r="52" fill={c.inner} stroke={c.gold} strokeWidth="2" />
          <g stroke={c.gold} strokeWidth="1.2" opacity="0.5">
            <line x1="100" y1="50" x2="100" y2="150" />
            <line x1="50" y1="100" x2="150" y2="100" />
            <line x1="65" y1="65" x2="135" y2="135" />
            <line x1="135" y1="65" x2="65" y2="135" />
            <line x1="53.8" y1="80.9" x2="146.2" y2="119.1" />
            <line x1="53.8" y1="119.1" x2="146.2" y2="80.9" />
            <line x1="80.9" y1="53.8" x2="119.1" y2="146.2" />
            <line x1="119.1" y1="53.8" x2="80.9" y2="146.2" />
          </g>
          <rect x="38" y="82" width="124" height="36" rx="18" fill="#120a05" stroke={c.gold} strokeWidth="3" />
          <rect x="30" y="94" width="12" height="12" transform="rotate(45 36 100)" fill={c.text2} />
          <rect x="158" y="94" width="12" height="12" transform="rotate(45 164 100)" fill={c.text2} />
          <text
            x="100"
            y="109"
            textAnchor="middle"
            fontSize="24"
            fontWeight="900"
            fill="#ffffff"
            letterSpacing="3"
            fontFamily="Georgia, serif"
          >
            IBS
          </text>
        </svg>
      </div>
    </div>
  );
}

let audioCtx: AudioContext | null = null;

function getOrCreateAudioCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx) audioCtx = new Ctx();
  if (audioCtx.state === 'suspended') {
    void audioCtx.resume();
  }
  return audioCtx;
}

export function getSharedStageAudioContext(): AudioContext | null {
  try {
    return getOrCreateAudioCtx();
  } catch {
    return null;
  }
}

export function unlockStageAudio(): void {
  try {
    getOrCreateAudioCtx();
  } catch {
    // ignore Web Audio block errors
  }
}

export function playStageTick(sec: number, enabled: boolean): void {
  if (!enabled || typeof window === 'undefined') return;
  try {
    const ctx = getOrCreateAudioCtx();
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const t = ctx.currentTime;
    const urgent = sec <= 5;
    const isSpeaking = typeof window !== 'undefined' && Boolean(window.speechSynthesis?.speaking);
    const targetGain = isSpeaking ? (urgent ? 0.045 : 0.022) : urgent ? 0.14 : 0.08;
    osc.type = 'square';
    osc.frequency.value = (sec % 2 ? 1100 : 800) + (urgent ? 240 : 0);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(targetGain, t + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.07);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.08);
  } catch {
    // ignore Web Audio block errors
  }
}

export function playStageOpeningChime(enabled: boolean): void {
  if (!enabled || typeof window === 'undefined') return;
  try {
    const ctx = getOrCreateAudioCtx();
    if (!ctx) return;
    const base = ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const startAt = base + idx * 0.09;
      osc.type = 'triangle';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, startAt);
      gain.gain.exponentialRampToValueAtTime(0.09, startAt + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, startAt + 0.52);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(startAt);
      osc.stop(startAt + 0.55);
    });
  } catch {
    // ignore Web Audio block errors
  }
}

const KBC_QUESTION_INTRO_URL = '/assets/aistudio/kbc-sound-effects_xydRvazN_420c68b3.mp3';
const KBC_START_STINGER_URL = '/assets/aistudio/kbc-sound-effects_GDYCZG11_643e54ce.mp3';
const KBC_CLOCK_TICK_URL = '/assets/aistudio/kbc-sound-effects_t0dqhowJ_bf0b20f9.mp3';
const KBC_CLOCK_TRACK_DURATION_SEC = 22.988;

const decodedAudioCache = new Map<string, AudioBuffer>();
const decodingAudioPromises = new Map<string, Promise<AudioBuffer | null>>();

async function loadDecodedBuffer(url: string): Promise<AudioBuffer | null> {
  const cached = decodedAudioCache.get(url);
  if (cached) return cached;

  const inflight = decodingAudioPromises.get(url);
  if (inflight) return inflight;

  const ctx = getOrCreateAudioCtx();
  if (!ctx) return null;

  const promise = (async () => {
    try {
      const res = await fetch(url);
      if (!res.ok) return null;
      const arr = await res.arrayBuffer();
      const buf = await ctx.decodeAudioData(arr);
      decodedAudioCache.set(url, buf);
      return buf;
    } catch {
      return null;
    } finally {
      decodingAudioPromises.delete(url);
    }
  })();

  decodingAudioPromises.set(url, promise);
  return promise;
}

export function preloadKbcAudioAssets(): void {
  if (typeof window === 'undefined') return;
  try {
    getOrCreateAudioCtx();
    void loadDecodedBuffer(KBC_QUESTION_INTRO_URL);
    void loadDecodedBuffer(KBC_START_STINGER_URL);
    void loadDecodedBuffer(KBC_CLOCK_TICK_URL);
  } catch {
    // ignore preload errors
  }
}

function playOneShotKbcAudio(
  url: string,
  fallbackWatchdogMs: number,
  enabled: boolean,
  onComplete?: () => void
): () => void {
  if (!enabled || typeof window === 'undefined') {
    onComplete?.();
    return () => {};
  }

  let cancelled = false;
  let watchdogTimer: number | null = null;
  let activeSource: AudioBufferSourceNode | null = null;
  let activeEl: HTMLAudioElement | null = null;

  const finishOnce = () => {
    if (cancelled) return;
    cancelled = true;
    if (watchdogTimer !== null) {
      window.clearTimeout(watchdogTimer);
      watchdogTimer = null;
    }
    onComplete?.();
  };

  const ctx = getOrCreateAudioCtx();
  const cachedBuf = decodedAudioCache.get(url);

  if (ctx && cachedBuf) {
    try {
      if (ctx.state === 'suspended') void ctx.resume();
      const src = ctx.createBufferSource();
      const gain = ctx.createGain();
      gain.gain.value = 1.0;
      src.buffer = cachedBuf;
      src.connect(gain);
      gain.connect(ctx.destination);
      activeSource = src;

      const ms = Math.ceil(cachedBuf.duration * 1000) + 120;
      watchdogTimer = window.setTimeout(finishOnce, ms);
      src.onended = finishOnce;
      src.start(0);
    } catch {
      finishOnce();
    }
  } else {
    try {
      const audio = new Audio(url);
      audio.volume = 1.0;
      audio.preload = 'auto';
      activeEl = audio;

      watchdogTimer = window.setTimeout(finishOnce, fallbackWatchdogMs);
      audio.onloadedmetadata = () => {
        if (cancelled || !Number.isFinite(audio.duration) || audio.duration <= 0) return;
        if (watchdogTimer !== null) window.clearTimeout(watchdogTimer);
        watchdogTimer = window.setTimeout(finishOnce, Math.ceil(audio.duration * 1000) + 250);
      };
      audio.onended = finishOnce;
      audio.onerror = finishOnce;
      audio.play().catch(finishOnce);
      void loadDecodedBuffer(url);
    } catch {
      finishOnce();
    }
  }

  return () => {
    if (cancelled) return;
    cancelled = true;
    if (watchdogTimer !== null) {
      window.clearTimeout(watchdogTimer);
      watchdogTimer = null;
    }
    if (activeSource) {
      try {
        activeSource.onended = null;
        activeSource.stop();
      } catch {
        // ignore stop error
      }
      activeSource = null;
    }
    if (activeEl) {
      try {
        activeEl.onended = null;
        activeEl.onerror = null;
        activeEl.pause();
        activeEl.currentTime = 0;
      } catch {
        // ignore pause error
      }
      activeEl = null;
    }
  };
}

/**
 * Plays the user's KBC Question Intro MP3 (~6.74s) completely BEFORE the AI Anchor
 * begins reading the question twice.
 */
export function playKbcQuestionIntroMusic(enabled: boolean, onComplete?: () => void): () => void {
  return playOneShotKbcAudio(KBC_QUESTION_INTRO_URL, 7800, enabled, onComplete);
}

/**
 * Plays the user's KBC "Samay Shuru Hota Hai Ab" orchestral stinger MP3 (~3.06s)
 * right after the AI Anchor finishes speaking, then invokes onComplete() so options
 * appear and the 30s countdown timer starts.
 */
export function playKbcTimerStartMusic(enabled: boolean, onComplete?: () => void): () => void {
  return playOneShotKbcAudio(KBC_START_STINGER_URL, 3800, enabled, onComplete);
}

/**
 * Plays the user's KBC ticking countdown clock MP3 (~22.99s) synced seamlessly
 * to the remaining countdown duration (e.g. 30s) so every 1-second tick stays
 * locked on beat and the final KBC time-up gong lands right at 0s.
 */
export function startKbcCountdownClockMusic(enabled: boolean, durationSec: number): () => void {
  if (!enabled || typeof window === 'undefined' || durationSec <= 0) {
    return () => {};
  }

  let cancelled = false;
  const sources: AudioBufferSourceNode[] = [];
  let masterGain: GainNode | null = null;
  let fallbackEl: HTMLAudioElement | null = null;

  const ctx = getOrCreateAudioCtx();
  const cachedBuf = decodedAudioCache.get(KBC_CLOCK_TICK_URL);

  const playWithBuffer = (buf: AudioBuffer) => {
    if (cancelled || !ctx) return;
    try {
      if (ctx.state === 'suspended') void ctx.resume();
      const totalDur = buf.duration || KBC_CLOCK_TRACK_DURATION_SEC;
      const now = ctx.currentTime + 0.015;

      masterGain = ctx.createGain();
      masterGain.gain.setValueAtTime(1.0, now);
      masterGain.connect(ctx.destination);

      if (durationSec <= totalDur + 0.25) {
        // Play tail segment aligned so the end gong finishes right at durationSec
        const startOffset = Math.max(0, totalDur - durationSec);
        const src = ctx.createBufferSource();
        src.buffer = buf;
        src.connect(masterGain);
        src.start(now, startOffset, totalDur - startOffset);
        sources.push(src);
      } else {
        // Smooth beat-phase-matched splice so ticks stay 1.000s apart for full 30s
        const extraSec = Math.round(durationSec - totalDur);
        const partADur = Math.min(10.2, Math.max(4.2, extraSec + 3.2));
        const partBOffset = Math.max(0.2, partADur - extraSec);
        const partBDur = Math.max(0.5, totalDur - partBOffset);

        const gA = ctx.createGain();
        gA.gain.setValueAtTime(1.0, now);
        gA.gain.setValueAtTime(1.0, now + partADur - 0.025);
        gA.gain.linearRampToValueAtTime(0.0001, now + partADur + 0.005);
        gA.connect(masterGain);

        const srcA = ctx.createBufferSource();
        srcA.buffer = buf;
        srcA.connect(gA);
        srcA.start(now, 0, partADur + 0.01);
        sources.push(srcA);

        const gB = ctx.createGain();
        gB.gain.setValueAtTime(0.0001, now + partADur - 0.02);
        gB.gain.linearRampToValueAtTime(1.0, now + partADur + 0.01);
        gB.connect(masterGain);

        const srcB = ctx.createBufferSource();
        srcB.buffer = buf;
        srcB.connect(gB);
        srcB.start(now + partADur, partBOffset, partBDur);
        sources.push(srcB);
      }
    } catch {
      // ignore Web Audio failure
    }
  };

  if (ctx && cachedBuf) {
    playWithBuffer(cachedBuf);
  } else {
    // Instant HTMLAudio fallback while priming buffer for subsequent questions
    try {
      const audio = new Audio(KBC_CLOCK_TICK_URL);
      audio.volume = 1.0;
      audio.preload = 'auto';
      fallbackEl = audio;

      let extraRemaining = Math.max(0, durationSec - KBC_CLOCK_TRACK_DURATION_SEC);
      if (durationSec < KBC_CLOCK_TRACK_DURATION_SEC - 1) {
        audio.currentTime = Math.max(0, KBC_CLOCK_TRACK_DURATION_SEC - durationSec);
      }
      audio.ontimeupdate = () => {
        if (cancelled || extraRemaining <= 0.4) return;
        if (audio.currentTime >= 16.2) {
          const jumpSec = Math.min(7, Math.round(extraRemaining));
          if (jumpSec >= 1) {
            extraRemaining -= jumpSec;
            audio.currentTime = Math.max(0.2, audio.currentTime - jumpSec);
          }
        }
      };
      audio.play().catch(() => undefined);
      void loadDecodedBuffer(KBC_CLOCK_TICK_URL);
    } catch {
      // ignore fallback error
    }
  }

  return () => {
    if (cancelled) return;
    cancelled = true;
    try {
      if (masterGain && ctx) {
        const t = ctx.currentTime;
        masterGain.gain.cancelScheduledValues(t);
        masterGain.gain.setValueAtTime(masterGain.gain.value, t);
        masterGain.gain.linearRampToValueAtTime(0.0001, t + 0.04);
      }
    } catch {
      // ignore ramp error
    }
    sources.forEach((s) => {
      try {
        s.stop(ctx ? ctx.currentTime + 0.05 : 0);
      } catch {
        // ignore stop error
      }
    });
    if (fallbackEl) {
      try {
        fallbackEl.ontimeupdate = null;
        fallbackEl.pause();
        fallbackEl.currentTime = 0;
      } catch {
        // ignore pause error
      }
      fallbackEl = null;
    }
  };
}

