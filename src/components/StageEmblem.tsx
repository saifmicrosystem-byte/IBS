export type StageTierTheme = 't0' | 't10' | 't20' | 't50';

export function getTierFromFee(feeInr: number): StageTierTheme {
  if (feeInr <= 0) return 't0';
  if (feeInr <= 25) return 't10';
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

export function playStageTick(sec: number, enabled: boolean): void {
  if (!enabled || typeof window === 'undefined') return;
  try {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    if (!audioCtx) audioCtx = new Ctx();
    if (audioCtx.state === 'suspended') {
      void audioCtx.resume();
    }
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    const t = audioCtx.currentTime;
    const urgent = sec <= 5;
    const isSpeaking = typeof window !== 'undefined' && Boolean(window.speechSynthesis?.speaking);
    const targetGain = isSpeaking ? (urgent ? 0.045 : 0.022) : urgent ? 0.14 : 0.08;
    osc.type = 'square';
    osc.frequency.value = (sec % 2 ? 1100 : 800) + (urgent ? 240 : 0);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(targetGain, t + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.07);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start(t);
    osc.stop(t + 0.08);
  } catch {
    // ignore Web Audio block errors
  }
}

export function playStageOpeningChime(enabled: boolean): void {
  if (!enabled || typeof window === 'undefined') return;
  try {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    if (!audioCtx) audioCtx = new Ctx();
    if (audioCtx.state === 'suspended') {
      void audioCtx.resume();
    }
    const base = audioCtx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, idx) => {
      if (!audioCtx) return;
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      const startAt = base + idx * 0.09;
      osc.type = 'triangle';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, startAt);
      gain.gain.exponentialRampToValueAtTime(0.09, startAt + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, startAt + 0.52);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start(startAt);
      osc.stop(startAt + 0.55);
    });
  } catch {
    // ignore Web Audio block errors
  }
}
