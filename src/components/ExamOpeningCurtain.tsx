import { useEffect, useId, useRef } from 'react';
import { Camera, Volume2, VolumeX } from 'lucide-react';
import { PRE_START_PHRASES, type LangCode } from '../lib/i18n';
import { primeMaleSpeech } from '../lib/speechReader';
import { RotatingStageEmblem, type StageTierTheme } from './StageEmblem';

interface ExamOpeningCurtainProps {
  tier: StageTierTheme;
  contestTitle: string;
  entryFeeInr: number;
  roundsCount: number;
  questionsPerRound: number;
  marksPerQuestion: number;
  negativeMarking: number;
  remainSec: number;
  totalSec: number;
  phase: 'countdown' | 'opening';
  lang: LangCode;
  cameraStream: MediaStream | null;
  soundEnabled: boolean;
  onToggleSound: () => void;
}

const TIER_CURTAIN_PALETTE: Record<
  StageTierTheme,
  {
    doorBgLeft: string;
    doorBgRight: string;
    seamBorder: string;
    ringStroke: string;
    accentText: string;
    glowRgba: string;
  }
> = {
  t0: {
    doorBgLeft: 'linear-gradient(135deg, #090518 0%, #241205 62%, #3a1d06 100%)',
    doorBgRight: 'linear-gradient(225deg, #090518 0%, #241205 62%, #3a1d06 100%)',
    seamBorder: 'rgba(251, 191, 36, 0.72)',
    ringStroke: '#fbbf24',
    accentText: 'text-[#fde68a]',
    glowRgba: 'rgba(245, 158, 11, 0.45)',
  },
  t10: {
    doorBgLeft: 'linear-gradient(135deg, #030926 0%, #06184a 62%, #0a296e 100%)',
    doorBgRight: 'linear-gradient(225deg, #030926 0%, #06184a 62%, #0a296e 100%)',
    seamBorder: 'rgba(56, 189, 248, 0.78)',
    ringStroke: '#38bdf8',
    accentText: 'text-[#7dd3fc]',
    glowRgba: 'rgba(56, 189, 248, 0.48)',
  },
  t20: {
    doorBgLeft: 'linear-gradient(135deg, #0b031c 0%, #25084d 62%, #3d0c7a 100%)',
    doorBgRight: 'linear-gradient(225deg, #0b031c 0%, #25084d 62%, #3d0c7a 100%)',
    seamBorder: 'rgba(232, 121, 249, 0.78)',
    ringStroke: '#e879f9',
    accentText: 'text-[#f0abfc]',
    glowRgba: 'rgba(217, 70, 239, 0.48)',
  },
  t50: {
    doorBgLeft: 'linear-gradient(135deg, #120209 0%, #3b051b 62%, #5e0829 100%)',
    doorBgRight: 'linear-gradient(225deg, #120209 0%, #3b051b 62%, #5e0829 100%)',
    seamBorder: 'rgba(251, 113, 133, 0.8)',
    ringStroke: '#fb7185',
    accentText: 'text-[#fda4af]',
    glowRgba: 'rgba(244, 63, 94, 0.5)',
  },
};

export function ExamOpeningCurtain({
  tier,
  contestTitle,
  entryFeeInr,
  roundsCount,
  questionsPerRound,
  marksPerQuestion,
  negativeMarking,
  remainSec,
  totalSec,
  phase,
  lang,
  cameraStream,
  soundEnabled,
  onToggleSound,
}: ExamOpeningCurtainProps) {
  const ringMaskId = useId();
  const previewVideoRef = useRef<HTMLVideoElement | null>(null);
  const phrases = PRE_START_PHRASES[lang] || PRE_START_PHRASES.en;
  const palette = TIER_CURTAIN_PALETTE[tier] || TIER_CURTAIN_PALETTE.t10;
  const isOpening = phase === 'opening';
  const isUrgent = remainSec > 0 && remainSec <= 5;
  const clampedPct = Math.max(0, Math.min(100, (remainSec / Math.max(1, totalSec)) * 100));

  useEffect(() => {
    const vid = previewVideoRef.current;
    if (!vid) return;
    if (cameraStream) {
      if (vid.srcObject !== cameraStream) {
        vid.srcObject = cameraStream;
      }
      vid.play().catch(() => undefined);
    } else {
      vid.srcObject = null;
    }
  }, [cameraStream]);

  const mins = Math.floor(remainSec / 60);
  const secs = remainSec % 60;
  const clockText = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={phrases.headline}
      className="fixed inset-0 z-40 overflow-hidden select-none"
    >
      {/* Left Studio Vault Curtain */}
      <div
        aria-hidden="true"
        className={`ibs-curtain-door ibs-curtain-door-left fixed inset-y-0 left-0 w-1/2 pointer-events-none ${
          isOpening ? 'is-opening' : ''
        }`}
        style={{
          background: palette.doorBgLeft,
          borderRight: `2px solid ${palette.seamBorder}`,
          boxShadow: `inset -36px 0 80px rgba(0, 0, 0, 0.55), 0 0 28px ${palette.glowRgba}`,
        }}
      />

      {/* Right Studio Vault Curtain */}
      <div
        aria-hidden="true"
        className={`ibs-curtain-door ibs-curtain-door-right fixed inset-y-0 right-0 w-1/2 pointer-events-none ${
          isOpening ? 'is-opening' : ''
        }`}
        style={{
          background: palette.doorBgRight,
          borderLeft: `2px solid ${palette.seamBorder}`,
          boxShadow: `inset 36px 0 80px rgba(0, 0, 0, 0.55), 0 0 28px ${palette.glowRgba}`,
        }}
      />

      {/* Center Golden Light Burst Seam when screen opens */}
      <div
        aria-hidden="true"
        className={`ibs-curtain-seam fixed inset-y-0 left-1/2 -translate-x-1/2 w-4 pointer-events-none opacity-0 ${
          isOpening ? 'is-opening' : ''
        }`}
        style={{
          background: `radial-gradient(ellipse at center, #ffffff 0%, ${palette.ringStroke} 45%, transparent 80%)`,
          filter: 'blur(6px)',
        }}
      />

      {/* Center Fullscreen 1-Minute Timer & Message Layer */}
      <div
        className={`ibs-curtain-hud relative z-10 min-h-[100dvh] w-full flex flex-col items-center justify-center px-5 py-6 text-center ${
          isOpening ? 'is-opening pointer-events-none' : ''
        }`}
      >
        <div className="w-full max-w-xl mx-auto flex flex-col items-center space-y-5 sm:space-y-6">
          {/* Unboxed Contest Identity Header */}
          <div className="space-y-1">
            <p className={`text-xs sm:text-sm font-mono font-bold tracking-wider uppercase ${palette.accentText}`}>
              ₹{entryFeeInr} Official Scholarship · {contestTitle}
            </p>
            <p className="text-xs font-mono text-white/75 tabular-nums">
              {roundsCount > 1
                ? `${roundsCount} Rounds × ${questionsPerRound} Questions`
                : `${questionsPerRound} Questions · 100-User Batch (Top 10 Next Level)`}{' '}
              <span aria-hidden="true">·</span> +{marksPerQuestion} / -{negativeMarking} Marks
            </p>
          </div>

          {/* 60-Second Giant Circular Ring + Rotating Studio Emblem */}
          <div className="relative w-56 h-56 sm:w-64 sm:h-64 flex items-center justify-center">
            <div className="absolute inset-0 flex items-center justify-center opacity-25 scale-90 pointer-events-none">
              <RotatingStageEmblem tier={tier} inline />
            </div>

            <svg
              viewBox="0 0 220 220"
              className="absolute inset-0 w-full h-full -rotate-90"
              aria-hidden="true"
            >
              <defs>
                <mask id={ringMaskId}>
                  <circle
                    cx="110"
                    cy="110"
                    r="96"
                    fill="none"
                    stroke="#ffffff"
                    strokeWidth="14"
                    pathLength="100"
                    strokeDasharray={`${clampedPct} 100`}
                  />
                </mask>
              </defs>
              <circle
                cx="110"
                cy="110"
                r="96"
                fill="none"
                stroke="rgba(255,255,255,0.12)"
                strokeWidth="10"
                strokeDasharray="4 4"
              />
              <circle
                cx="110"
                cy="110"
                r="96"
                fill="none"
                stroke={isUrgent ? '#ff4d5a' : palette.ringStroke}
                strokeWidth="12"
                strokeDasharray="4 4"
                mask={`url(#${ringMaskId})`}
                style={{
                  filter: `drop-shadow(0 0 10px ${isUrgent ? 'rgba(255,77,90,0.85)' : palette.glowRgba})`,
                }}
              />
            </svg>

            <div className="relative z-10 flex flex-col items-center">
              <span
                className={`font-mono text-5xl sm:text-6xl font-black tabular-nums tracking-tight ${
                  isUrgent ? 'text-[#ff7b8a]' : 'text-white'
                }`}
                style={{ textShadow: `0 0 24px ${palette.glowRgba}` }}
              >
                {clockText}
              </span>
              <span className={`mt-1 text-[11px] sm:text-xs font-mono font-bold uppercase tracking-widest ${palette.accentText}`}>
                {remainSec === 0 ? phrases.openingNow : phrases.secondsLabel}
              </span>
            </div>
          </div>

          {/* Primary Pre-Start Notice */}
          <div className="space-y-2 max-w-lg">
            <h1 className="font-display text-2xl sm:text-4xl font-black text-white leading-tight text-balance">
              {phrases.headline}
            </h1>
            <p className="text-xs sm:text-sm text-[#e2e8f0] leading-relaxed">
              {phrases.subMessage}
            </p>
          </div>

          {/* Readiness & Audio Controls Bar */}
          <div className="w-full max-w-md pt-4 border-t border-white/15 flex items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2.5 min-w-0">
              {cameraStream ? (
                <video
                  ref={previewVideoRef}
                  autoPlay
                  muted
                  playsInline
                  className="w-12 h-9 rounded-lg object-cover -scale-x-100 border border-white/25 shrink-0 bg-black"
                />
              ) : (
                <div className="w-10 h-9 rounded-lg border border-white/20 bg-white/5 flex items-center justify-center shrink-0 text-white/70">
                  <Camera className="w-4 h-4" />
                </div>
              )}
              <span className="font-semibold text-white/90 truncate">
                {cameraStream ? phrases.cameraLive : phrases.cameraDemo}
              </span>
            </div>

            <button
              type="button"
              onClick={() => {
                primeMaleSpeech(lang);
                onToggleSound();
              }}
              className="min-h-[44px] px-3.5 py-2 rounded-xl border border-white/20 bg-white/10 hover:bg-white/15 text-white font-semibold inline-flex items-center gap-2 shrink-0 whitespace-nowrap transition-colors"
            >
              {soundEnabled ? (
                <Volume2 className="w-4 h-4 text-[#4ade80]" />
              ) : (
                <VolumeX className="w-4 h-4 text-[#ff7b8a]" />
              )}
              <span>
                {phrases.soundLabel}: {soundEnabled ? 'ON' : 'OFF'}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
