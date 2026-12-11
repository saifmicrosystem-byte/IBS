import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  HelpCircle,
  RotateCcw,
  ShieldAlert,
  X,
} from 'lucide-react';
import {
  buildQuestionFastestFeed,
  formatSecondsMillis,
  type FastestCard,
  type RealParticipantSeed,
} from '../lib/stageDemo';
import {
  playKbcQuestionIntroMusic,
  playKbcTimerStartMusic,
  playStageTick,
  preloadKbcAudioAssets,
  RotatingStageEmblem,
  startKbcCountdownClockMusic,
  unlockStageAudio,
  type StageTierTheme,
} from './StageEmblem';
import {
  prefetchAnchorSpeech,
  primeMaleSpeech,
  speakQuestionAndOptionsMale,
  stopSpeechReader,
} from '../lib/speechReader';
import { LANG_LABELS, SPEECH_PHRASES, type LangCode } from '../lib/i18n';
import type { QuizQuestion } from '../types';

const TIER_ACCENT_HEX: Record<StageTierTheme, string> = {
  t0: '#fbbf24',
  t10: '#38bdf8',
  t20: '#e879f9',
  t50: '#fda4af',
};

export interface SideSpeedCard {
  rank: number;
  name: string;
  institution: string;
  timeSec: number;
}

interface QuizStagePaperProps {
  tier: StageTierTheme;
  title: string;
  lang?: LangCode;
  onChangeLang?: (lang: LangCode) => void;
  questions: QuizQuestion[];
  currentIdx: number;
  selections: Record<string, number>;
  checkedMap?: Record<string, { isCorrect: boolean; correctOptionIndex: number; explanation: string }>;
  timerDisplay: string | number;
  timerProgressPct: number;
  timerLow: boolean;
  cameraRequired: boolean;
  cameraStream: MediaStream | null;
  onCameraRestored: (stream: MediaStream) => void;
  onCameraLostPauseChange?: (paused: boolean) => void;
  sideCards?: SideSpeedCard[];
  realParticipants?: RealParticipantSeed[];
  participantName?: string;
  participantState?: string;
  marksLabel?: string;
  tabWarnings?: number;
  toastMsg?: string;
  error?: string;
  isPracticeMode?: boolean;
  isUnlimited?: boolean;
  roundsCount?: number;
  questionsPerRound?: number;
  anchorPhase?: 'speaking' | 'answering' | 'revealing';
  revealedInfo?: { questionId: string; isCorrect: boolean; correctOptionIndex: number; explanation?: string } | null;
  lockSelectionOnPick?: boolean;
  paused?: boolean;
  translatingLang?: boolean;
  onAnchorSpeechFinished?: () => void;
  onSelectOption: (questionId: string, optionIdx: number) => void;
  onGoToQuestion: (index: number) => void;
  onClearChoice?: () => void;
  onNext?: () => void;
  onPrev?: () => void;
  onFinish: () => void;
  onExit?: () => void;
  submitting?: boolean;
}

function requestStreamWithTimeout(
  constraints: MediaStreamConstraints,
  timeoutMs = 7000
): Promise<MediaStream> {
  return new Promise((resolve, reject) => {
    let settled = false;
    const timer = window.setTimeout(() => {
      if (!settled) {
        settled = true;
        const err = new Error('Camera request timed out. Please check browser camera permissions.');
        err.name = 'TimeoutError';
        reject(err);
      }
    }, timeoutMs);

    navigator.mediaDevices
      .getUserMedia(constraints)
      .then((stream) => {
        if (settled) {
          stream.getTracks().forEach((tr) => tr.stop());
          return;
        }
        settled = true;
        window.clearTimeout(timer);
        resolve(stream);
      })
      .catch((err) => {
        if (!settled) {
          settled = true;
          window.clearTimeout(timer);
          reject(err);
        }
      });
  });
}

export function isInsideIframe(): boolean {
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export function formatCameraErrorMessage(err: unknown, contextLabel = 'Quiz'): string {
  const name = err instanceof Error ? err.name : '';
  const inFrame = isInsideIframe();

  if (name === 'NotAllowedError' || name === 'SecurityError' || name === 'PermissionDeniedError') {
    return inFrame
      ? `Camera is blocked inside this embedded preview frame. Tap "Open in New Tab" below for live front camera, or continue in No-Camera mode for ${contextLabel}.`
      : `Camera permission was denied. Tap the lock/camera icon in your browser address bar to Allow camera, then retry.`;
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return `No camera detected on this device. Connect a webcam or use No-Camera mode below.`;
  }
  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return `Camera is currently in use by another app or tab. Close the other app and try again.`;
  }
  if (name === 'TimeoutError') {
    return inFrame
      ? `Camera prompt did not respond inside this preview frame. Open in a direct browser tab or use No-Camera mode below.`
      : `Camera took too long to start. Allow the permission prompt or try No-Camera mode.`;
  }
  return err instanceof Error ? err.message : 'Unable to start front camera.';
}

export async function acquireFrontCameraStream(): Promise<MediaStream> {
  if (!navigator.mediaDevices?.getUserMedia) {
    const err = new Error(
      isInsideIframe()
        ? 'Camera API is restricted inside this embedded frame. Open in a new Chrome/Safari tab or use No-Camera mode.'
        : 'Camera is not supported in this browser over the current connection.'
    );
    err.name = 'SecurityError';
    throw err;
  }

  const attempts: MediaStreamConstraints[] = [
    { video: { facingMode: { exact: 'user' }, width: { ideal: 640 }, height: { ideal: 480 } }, audio: false },
    { video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } }, audio: false },
    { video: true, audio: false },
  ];

  let lastErr: unknown = null;
  for (const constraints of attempts) {
    try {
      return await requestStreamWithTimeout(constraints, 7000);
    } catch (err) {
      lastErr = err;
      const name = err instanceof Error ? err.name : '';
      if (
        name === 'NotAllowedError' ||
        name === 'SecurityError' ||
        name === 'PermissionDeniedError' ||
        name === 'TimeoutError'
      ) {
        throw err;
      }
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error('Unable to acquire camera stream.');
}

export function QuizStagePaper({
  tier,
  title,
  lang = 'hi',
  onChangeLang,
  questions,
  currentIdx,
  selections,
  checkedMap,
  timerDisplay,
  timerProgressPct,
  timerLow,
  cameraRequired,
  cameraStream,
  onCameraRestored,
  onCameraLostPauseChange,
  sideCards = [],
  realParticipants = [],
  participantName,
  participantState,
  marksLabel,
  tabWarnings = 0,
  toastMsg,
  error,
  isPracticeMode = false,
  isUnlimited = false,
  roundsCount,
  questionsPerRound,
  anchorPhase,
  revealedInfo = null,
  lockSelectionOnPick = false,
  paused = false,
  translatingLang = false,
  onAnchorSpeechFinished,
  onSelectOption,
  onGoToQuestion,
  onClearChoice,
  onNext,
  onPrev,
  onFinish,
  onExit,
  submitting = false,
}: QuizStagePaperProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [voiceEnabled, setVoiceEnabled] = useState(true);
  const [cameraPaused, setCameraPaused] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [questionElapsedMs, setQuestionElapsedMs] = useState(0);
  const [userAnswerMsMap, setUserAnswerMsMap] = useState<Record<string, number>>({});
  const [introMusicPlaying, setIntroMusicPlaying] = useState(false);
  const [stingerPlaying, setStingerPlaying] = useState(false);
  const [optionsVisibleInSpeech, setOptionsVisibleInSpeech] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const elapsedAccumRef = useRef(0);
  const lastTickPerfRef = useRef(0);

  const activeQ = questions[currentIdx];
  const checkedInfo = activeQ && checkedMap ? checkedMap[activeQ._id] : undefined;
  const hasMatrix = Boolean(
    roundsCount &&
      questionsPerRound &&
      roundsCount > 1 &&
      questionsPerRound > 0 &&
      questions.length >= roundsCount * questionsPerRound
  );
  const effectiveRoundsCount = hasMatrix ? roundsCount! : 1;
  const effectiveQPerRound = hasMatrix ? questionsPerRound! : questions.length;
  const currentRoundIdx = hasMatrix
    ? Math.min(effectiveRoundsCount - 1, Math.floor(currentIdx / effectiveQPerRound))
    : 0;
  const inRoundIdx = hasMatrix ? currentIdx % effectiveQPerRound : currentIdx;
  const roundStartIdx = currentRoundIdx * effectiveQPerRound;
  const roundQuestions = hasMatrix
    ? questions.slice(roundStartIdx, roundStartIdx + effectiveQPerRound)
    : questions;
  const stepWindowStart = hasMatrix ? roundStartIdx : Math.floor(currentIdx / 5) * 5;
  const stepQuestions = hasMatrix
    ? roundQuestions
    : questions.slice(stepWindowStart, stepWindowStart + 5);

  // Bind stream continuously to top camera video element & keep playing (EXACT existing placement & behavior)
  useEffect(() => {
    const vid = videoRef.current;
    if (!vid) return;
    if (cameraStream) {
      if (vid.srcObject !== cameraStream) {
        vid.srcObject = cameraStream;
      }
      vid.play().catch(() => undefined);
    } else {
      vid.srcObject = null;
    }
  }, [cameraStream, currentIdx]);

  // Continuous front-camera keep-alive guard while user stays on Question-Answer page
  useEffect(() => {
    if (!cameraRequired) {
      setCameraPaused(false);
      onCameraLostPauseChange?.(false);
      return;
    }

    let cancelled = false;

    async function restoreCamera() {
      try {
        const fresh = await acquireFrontCameraStream();
        if (cancelled) {
          fresh.getTracks().forEach((tr) => tr.stop());
          return;
        }
        setCameraError('');
        setCameraPaused(false);
        onCameraLostPauseChange?.(false);
        onCameraRestored(fresh);
      } catch (err) {
        if (!cancelled) {
          setCameraError(
            err instanceof Error
              ? err.message
              : 'Camera could not resume. Allow camera access and tap Retry.'
          );
        }
      }
    }

    function checkTrackAlive() {
      const track = cameraStream?.getVideoTracks()?.[0];
      if (!track || track.readyState !== 'live' || track.muted) {
        setCameraPaused(true);
        onCameraLostPauseChange?.(true);
        void restoreCamera();
      } else {
        setCameraPaused(false);
        onCameraLostPauseChange?.(false);
        if (videoRef.current && videoRef.current.paused) {
          videoRef.current.play().catch(() => undefined);
        }
      }
    }

    const track = cameraStream?.getVideoTracks()?.[0];
    if (track) {
      track.onended = () => {
        if (!cancelled) {
          setCameraPaused(true);
          onCameraLostPauseChange?.(true);
          window.setTimeout(() => {
            if (!cancelled) void restoreCamera();
          }, 700);
        }
      };
    } else {
      setCameraPaused(true);
      onCameraLostPauseChange?.(true);
      void restoreCamera();
    }

    const guardId = window.setInterval(checkTrackAlive, 2000);
    const onVis = () => {
      if (!document.hidden) checkTrackAlive();
    };
    document.addEventListener('visibilitychange', onVis);

    return () => {
      cancelled = true;
      window.clearInterval(guardId);
      document.removeEventListener('visibilitychange', onVis);
      if (track) track.onended = null;
    };
  }, [cameraRequired, cameraStream, onCameraRestored, onCameraLostPauseChange]);

  const isStrictAnchorFlow = Boolean(anchorPhase);
  const isClockPaused = paused || cameraPaused || (isStrictAnchorFlow && anchorPhase !== 'answering');

  // Reset per-question high-precision millisecond timer
  useEffect(() => {
    elapsedAccumRef.current = 0;
    lastTickPerfRef.current = performance.now();
    setQuestionElapsedMs(0);
  }, [currentIdx]);

  useEffect(() => {
    if (isClockPaused) return;
    lastTickPerfRef.current = performance.now();
    const id = window.setInterval(() => {
      const now = performance.now();
      elapsedAccumRef.current += now - lastTickPerfRef.current;
      lastTickPerfRef.current = now;
      setQuestionElapsedMs(Math.round(elapsedAccumRef.current));
    }, 75);
    return () => window.clearInterval(id);
  }, [currentIdx, isClockPaused]);

  const parsedTimerSec =
    typeof timerDisplay === 'number' ? timerDisplay : parseInt(String(timerDisplay), 10);
  const latestTimerSecRef = useRef(30);
  if (!Number.isNaN(parsedTimerSec) && parsedTimerSec > 0) {
    latestTimerSecRef.current = parsedTimerSec;
  }

  useEffect(() => {
    if (!isPracticeMode) {
      preloadKbcAudioAssets();
    }
  }, [isPracticeMode]);

  useEffect(() => {
    // Paid exam uses the user's KBC ticking clock MP3; synthetic tick stays only for Practice mode
    if (isStrictAnchorFlow && !isPracticeMode) return;
    if (!Number.isNaN(parsedTimerSec) && parsedTimerSec > 0 && parsedTimerSec <= 10 && !isClockPaused) {
      playStageTick(parsedTimerSec, soundEnabled);
    }
  }, [parsedTimerSec, soundEnabled, isClockPaused, isStrictAnchorFlow, isPracticeMode]);

  // Play KBC countdown clock MP3 across the 30s answering window
  useEffect(() => {
    if (isPracticeMode || !isStrictAnchorFlow) return;
    if (anchorPhase !== 'answering' || !activeQ || paused || cameraPaused || !soundEnabled) {
      return;
    }
    const durSec = Math.max(1, latestTimerSecRef.current || 30);
    return startKbcCountdownClockMusic(soundEnabled, durSec);
  }, [isPracticeMode, isStrictAnchorFlow, anchorPhase, activeQ?._id, paused, cameraPaused, soundEnabled]);

  // Bold Male Anchor Voice reading Question & Options in the scholar's selected language
  const displayQNumber = isUnlimited ? currentIdx + 1 : inRoundIdx + 1;
  const phrases = SPEECH_PHRASES[lang] || SPEECH_PHRASES.en;
  useEffect(() => {
    if (isPracticeMode) {
      stopSpeechReader();
      return;
    }
    if (isStrictAnchorFlow) {
      if (anchorPhase !== 'speaking' || !activeQ) {
        setIntroMusicPlaying(false);
        setStingerPlaying(false);
        setOptionsVisibleInSpeech(anchorPhase !== 'speaking');
        stopSpeechReader();
        return;
      }
      if (paused || cameraPaused || translatingLang) {
        setIntroMusicPlaying(false);
        setStingerPlaying(false);
        setOptionsVisibleInSpeech(false);
        stopSpeechReader();
        return;
      }
      if (!voiceEnabled || !soundEnabled) {
        setIntroMusicPlaying(false);
        setStingerPlaying(false);
        setOptionsVisibleInSpeech(true);
        stopSpeechReader();
        onAnchorSpeechFinished?.();
        return;
      }
      unlockStageAudio();
      let effectDisposed = false;
      let cancelIntro: (() => void) | null = null;
      let cancelSpeech: (() => void) | null = null;
      let cancelStinger: (() => void) | null = null;
      setOptionsVisibleInSpeech(false);

      // Prefetch current question Gemini Charon WAVs while the 6.74s intro plays
      prefetchAnchorSpeech({
        questionNumber: displayQNumber,
        prompt: activeQ.prompt,
        options: activeQ.options,
        lang,
        introCue: phrases.anchorIntro,
        outroCue: phrases.anchorTimerStart,
      });

      setIntroMusicPlaying(true);
      cancelIntro = playKbcQuestionIntroMusic(soundEnabled, () => {
        if (effectDisposed) return;
        setIntroMusicPlaying(false);
        cancelSpeech = speakQuestionAndOptionsMale({
          questionNumber: displayQNumber,
          prompt: activeQ.prompt,
          options: activeQ.options,
          lang,
          introCue: phrases.anchorIntro,
          outroCue: phrases.anchorTimerStart,
          onOptionsStart: () => {
            if (!effectDisposed) setOptionsVisibleInSpeech(true);
          },
          onComplete: () => {
            if (effectDisposed) return;
            setOptionsVisibleInSpeech(true);
            setStingerPlaying(true);
            cancelStinger = playKbcTimerStartMusic(soundEnabled, () => {
              if (effectDisposed) return;
              setStingerPlaying(false);
              onAnchorSpeechFinished?.();
            });
          },
          enabled: true,
        });
      });

      return () => {
        effectDisposed = true;
        setIntroMusicPlaying(false);
        setStingerPlaying(false);
        cancelIntro?.();
        cancelSpeech?.();
        cancelStinger?.();
      };
    }

    if (!activeQ || paused || cameraPaused || translatingLang || !voiceEnabled || !soundEnabled) {
      stopSpeechReader();
      return;
    }
    return speakQuestionAndOptionsMale({
      questionNumber: displayQNumber,
      prompt: activeQ.prompt,
      options: activeQ.options,
      lang,
      enabled: true,
    });
  }, [
    isPracticeMode,
    isStrictAnchorFlow,
    anchorPhase,
    activeQ?._id,
    activeQ?.prompt,
    displayQNumber,
    lang,
    paused,
    cameraPaused,
    translatingLang,
    voiceEnabled,
    soundEnabled,
    phrases.anchorIntro,
    phrases.anchorTimerStart,
    onAnchorSpeechFinished,
  ]);

  const effectiveRealSeeds: RealParticipantSeed[] = useMemo(() => {
    if (realParticipants.length > 0) return realParticipants;
    return sideCards.map((sc) => ({
      name: sc.name,
      institution: sc.institution,
      baseTimeMs: Math.round((sc.timeSec || 3.5) * 1000),
    }));
  }, [realParticipants, sideCards]);

  // Base 10 contestants for current question sorted ascending by millisecond time
  const questionScheduledCards = useMemo(
    () => buildQuestionFastestFeed(currentIdx, effectiveRealSeeds, isPracticeMode ? 15000 : 0),
    [currentIdx, effectiveRealSeeds, isPracticeMode]
  );

  const userAnswerKey = activeQ ? `${currentIdx}-${activeQ._id}` : '';

  // Reveal cards 1-by-1 in strict ascending order as elapsed milliseconds reach each contestant's timeMs
  const revealedSorted = useMemo(() => {
    const list: FastestCard[] = questionScheduledCards.filter((card) => card.timeMs <= questionElapsedMs);

    if (activeQ && selections[activeQ._id] !== undefined && userAnswerMsMap[userAnswerKey] !== undefined) {
      list.push({
        id: `me-${userAnswerKey}`,
        name: participantName || 'You',
        institution: participantState || 'Your Answer',
        timeMs: userAnswerMsMap[userAnswerKey],
        isDemo: false,
        isMe: true,
      });
    }

    return list
      .sort((a, b) => a.timeMs - b.timeMs)
      .slice(0, 10)
      .map((card, idx) => ({ ...card, rank: idx + 1 }));
  }, [questionScheduledCards, questionElapsedMs, activeQ, selections, userAnswerMsMap, userAnswerKey, participantName, participantState]);

  const leftSlots = useMemo(
    () => Array.from({ length: 5 }, (_, idx) => ({ rank: idx + 1, card: revealedSorted[idx] })),
    [revealedSorted]
  );

  const rightSlots = useMemo(
    () => Array.from({ length: 5 }, (_, idx) => ({ rank: idx + 6, card: revealedSorted[idx + 5] })),
    [revealedSorted]
  );

  function handleSelectOption(questionId: string, optionIdx: number) {
    const key = `${currentIdx}-${questionId}`;
    setUserAnswerMsMap((prev) => {
      if ((isPracticeMode || lockSelectionOnPick) && prev[key] !== undefined) return prev;
      return { ...prev, [key]: Math.max(180, questionElapsedMs) };
    });
    onSelectOption(questionId, optionIdx);
  }

  if (!activeQ) return null;

  const clampedPct = Math.max(0, Math.min(100, timerProgressPct));
  const tierAccentHex = TIER_ACCENT_HEX[tier];

  return (
    <div className="relative min-h-[100dvh] w-full max-w-[600px] mx-auto flex flex-col pb-4">
      {/* 1. TOP FULL-WIDTH CAMERA FEED (Scholarship Contests) OR STUDIO CONTROL BAR (Free Practice) */}
      {!isPracticeMode ? (
        <div className="relative w-full h-[126px] sm:h-[162px] shrink-0 rounded-b-[18px] overflow-hidden bg-black/90 shadow-[0_6px_24px_rgba(0,0,0,0.65)] z-20">
          {cameraStream ? (
            <video
              ref={videoRef}
              autoPlay
              muted
              playsInline
              className="w-full h-full object-cover -scale-x-100"
            />
          ) : (
            <div className="w-full h-full flex flex-col items-center justify-center bg-[#04092e]/85 text-[#b9c3ff]">
              <Camera className="w-8 h-8 opacity-40 mb-1" />
              <span className="text-[11px] font-mono">
                {cameraRequired ? 'Connecting front camera...' : 'Demo Mode (Camera Off)'}
              </span>
            </div>
          )}

          {/* Top-left exit control over camera when available */}
          {onExit && (
            <div className="absolute top-2.5 left-2.5 flex items-center gap-1.5 z-20">
              <button
                type="button"
                onClick={onExit}
                aria-label="Exit quiz"
                className="w-9 h-9 rounded-full bg-[#050a3a]/65 backdrop-blur-sm border border-[#f5c542]/70 flex items-center justify-center text-white hover:bg-[#050a3a]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* Bottom-left ● LIVE / ● CAM OFF badge */}
          <span
            className={`absolute left-2.5 bottom-2.5 px-2 py-0.5 rounded-md text-[10px] font-extrabold text-white tracking-wide ${
              cameraStream ? 'bg-[#e03144] animate-pulse' : 'bg-[#0a1580]/90 border border-[#f5c542]/60'
            }`}
          >
            {cameraStream ? '● LIVE' : '● CAM OFF'}
          </span>
        </div>
      ) : (
        <div className="relative w-full px-3 py-2.5 shrink-0 rounded-b-[18px] bg-[#040826]/90 border-b border-[#fbbf24]/35 shadow-[0_6px_24px_rgba(0,0,0,0.6)] z-20 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            {onExit && (
              <button
                type="button"
                onClick={onExit}
                aria-label="Exit quiz"
                className="w-9 h-9 rounded-full bg-[#050a3a]/80 border border-[#fbbf24]/70 flex items-center justify-center text-white hover:bg-[#0a1456] shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            )}
            <span className="px-2.5 py-1 rounded-md bg-[#b45309]/35 border border-[#fbbf24]/60 text-[10px] font-extrabold text-[#fef3c7] tracking-wide truncate">
              ● FREE PRACTICE · LIVE STAGE
            </span>
          </div>

          <button
            type="button"
            disabled={submitting}
            onClick={onFinish}
            className="px-3.5 py-1.5 rounded-full bg-gradient-to-b from-[#fef08a] to-[#f59e0b] text-[#451a03] text-xs font-extrabold shadow-[0_0_12px_rgba(245,158,11,0.45)] hover:brightness-105 disabled:opacity-60 shrink-0"
          >
            {submitting ? 'Saving...' : 'Finish 🏆'}
          </button>
        </div>
      )}

      {/* 2. UNIFIED KBC STUDIO STAGE FOR ALL PACKAGES (Free Practice, ₹30, ₹50, ₹100) */}
      <div className="relative flex-1 flex flex-col justify-between px-2 sm:px-4 py-2 space-y-2.5 overflow-hidden">
        <div aria-hidden="true" className="ibs-kbc-bg" />
        {/* 3-Column Top Arena: TOP 1-5 | Rotating Circular IBS Logo + Stopwatch | TOP 6-10 */}
        <div className="relative z-10 grid grid-cols-12 gap-1.5 sm:gap-2.5 items-start">
          {/* Left Column: ⚡ TOP 1–5 */}
          <div className="col-span-4 space-y-1">
            <div className="flex items-center justify-between px-1 text-[10px] font-mono font-extrabold">
              <span className="text-[#ffd45a] inline-flex items-center gap-0.5">
                <span>⚡</span>
                <span>TOP 1–5</span>
              </span>
              <span className="text-[#ffd45a] tabular-nums">
                {leftSlots.filter((s) => Boolean(s.card)).length}/5
              </span>
            </div>

            {leftSlots.map(({ rank, card }) => {
              if (!card) {
                return (
                  <div
                    key={`cl-empty-${rank}`}
                    className="rounded-xl px-2 py-1 border border-dashed border-white/10 bg-[#040c36]/25 opacity-35"
                  >
                    <div className="flex items-center gap-1">
                      <span className="w-4 h-4 rounded-full bg-white/15 text-[9px] font-mono font-black flex items-center justify-center text-white/70">
                        {rank}
                      </span>
                      <span className="text-[10px] text-white/60 truncate">Waiting...</span>
                    </div>
                    <p className="text-[8.5px] text-white/40 pl-5 truncate">--</p>
                  </div>
                );
              }
              return (
                <div
                  key={card.id}
                  className={`stage-sc-l rounded-xl px-1.5 py-1 border border-dashed ${
                    card.isMe
                      ? 'bg-[#f5c542]/25 border-[#ffd45a] text-white'
                      : 'bg-[#050e3d]/75 border-[#60a5fa]/45 text-white'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <div className="flex items-center gap-1 min-w-0">
                      <span className="w-4 h-4 rounded-full bg-[#f5c542] text-[#2a1a00] text-[9px] font-mono font-black flex items-center justify-center shrink-0">
                        {rank}
                      </span>
                      <span className="text-[10px] font-bold truncate">{card.name}</span>
                    </div>
                    <span className="font-mono text-[9.5px] font-bold text-[#4ade80] tabular-nums shrink-0">
                      {formatSecondsMillis(card.timeMs)}
                    </span>
                  </div>
                  <p className="text-[8.5px] text-[#cbd5ff] pl-5 truncate leading-tight">
                    {card.institution}
                  </p>
                </div>
              );
            })}
          </div>

          {/* Center Column: Rotating Circular IBS Logo + Stopwatch / Anchor Cue Pill */}
          <div className="col-span-4 flex flex-col items-center justify-end pt-9 sm:pt-11">
            <RotatingStageEmblem tier={tier} inline className="z-10" />

            <div className="mt-1.5 px-3 py-1 rounded-full bg-[#060e38]/90 border border-[#f5c542]/75 shadow-[0_0_12px_rgba(245,197,66,0.3)] inline-flex items-center gap-1.5 font-mono text-[11px] font-extrabold tabular-nums">
              {isStrictAnchorFlow && anchorPhase === 'speaking' ? (
                introMusicPlaying ? (
                  <span className="text-[#ffd45a] animate-pulse">🎺 ...</span>
                ) : stingerPlaying ? (
                  <span className="text-[#ffd45a] animate-pulse">🔔 ⏱ ...</span>
                ) : (
                  <span style={{ color: tierAccentHex }}>🎙 {phrases.listenLabel}</span>
                )
              ) : isStrictAnchorFlow && anchorPhase === 'revealing' && revealedInfo ? (
                <span className={revealedInfo.isCorrect ? 'text-[#4ade80]' : 'text-[#ff7b8a]'}>
                  {revealedInfo.isCorrect ? `✓ ${phrases.correctLabel}` : `✕ ${phrases.wrongLabel}`}
                </span>
              ) : (
                <>
                  <span aria-hidden="true" className="text-[#4ade80]">⏱</span>
                  <span className="text-[#4ade80]">{formatSecondsMillis(questionElapsedMs)}</span>
                  <span className="text-white/35">·</span>
                  <span className={timerLow ? 'text-[#ff7b8a] animate-pulse' : 'text-[#ffd45a]'}>
                    {timerDisplay}s
                  </span>
                  {isStrictAnchorFlow && selections[activeQ._id] !== undefined && (
                    <span className="text-[#ffd45a] ml-0.5">🔒</span>
                  )}
                </>
              )}
            </div>
          </div>

          {/* Right Column: ⚡ TOP 6–10 */}
          <div className="col-span-4 space-y-1">
            <div className="flex items-center justify-between px-1 text-[10px] font-mono font-extrabold">
              <span className="text-[#ffd45a] inline-flex items-center gap-0.5">
                <span>⚡</span>
                <span>TOP 6–10</span>
              </span>
              <span className="text-[#ffd45a] tabular-nums">
                {rightSlots.filter((s) => Boolean(s.card)).length}/5
              </span>
            </div>

            {rightSlots.map(({ rank, card }) => {
              if (!card) {
                return (
                  <div
                    key={`cr-empty-${rank}`}
                    className="rounded-xl px-2 py-1 border border-dashed border-white/10 bg-[#040c36]/25 opacity-35"
                  >
                    <div className="flex items-center gap-1">
                      <span className="w-4 h-4 rounded-full bg-white/15 text-[9px] font-mono font-black flex items-center justify-center text-white/70">
                        {rank}
                      </span>
                      <span className="text-[10px] text-white/60 truncate">Waiting...</span>
                    </div>
                    <p className="text-[8.5px] text-white/40 pl-5 truncate">--</p>
                  </div>
                );
              }
              return (
                <div
                  key={card.id}
                  className={`stage-sc-r rounded-xl px-1.5 py-1 border border-dashed ${
                    card.isMe
                      ? 'bg-[#f5c542]/25 border-[#ffd45a] text-white'
                      : 'bg-[#050e3d]/75 border-[#60a5fa]/45 text-white'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <div className="flex items-center gap-1 min-w-0">
                      <span className="w-4 h-4 rounded-full bg-[#f5c542] text-[#2a1a00] text-[9px] font-mono font-black flex items-center justify-center shrink-0">
                        {rank}
                      </span>
                      <span className="text-[10px] font-bold truncate">{card.name}</span>
                    </div>
                    <span className="font-mono text-[9.5px] font-bold text-[#4ade80] tabular-nums shrink-0">
                      {formatSecondsMillis(card.timeMs)}
                    </span>
                  </div>
                  <p className="text-[8.5px] text-[#cbd5ff] pl-5 truncate leading-tight">
                    {card.institution}
                  </p>
                </div>
              );
            })}
          </div>
        </div>

        {/* Progress Bar + Numbered Step Pills + Metadata Row */}
        <div className="relative z-20 space-y-2 pt-0.5">
          <svg
            viewBox="0 0 100 4"
            preserveAspectRatio="none"
            aria-hidden="true"
            className="w-full h-1.5 rounded-full overflow-hidden block"
          >
            <rect x="0" y="0" width="100" height="4" fill="rgba(255,255,255,0.18)" />
            <rect
              x="0"
              y="0"
              width={clampedPct}
              height="4"
              fill={timerLow ? '#ff4d5a' : tierAccentHex}
            />
          </svg>

          <div className="grid grid-cols-5 gap-1.5">
            {stepQuestions.map((q, localIdx) => {
              const globalIdx = stepWindowStart + localIdx;
              const isNow = globalIdx === currentIdx;
              const answered = selections[q._id] !== undefined;
              return (
                <button
                  key={`${globalIdx}-${q._id}`}
                  type="button"
                  disabled={isStrictAnchorFlow}
                  onClick={() => {
                    if (!isStrictAnchorFlow) onGoToQuestion(globalIdx);
                  }}
                  className={`h-8 rounded-xl text-xs font-mono font-black transition-all tabular-nums ${
                    isNow
                      ? 'bg-gradient-to-b from-[#ffe38a] to-[#d99a0b] text-[#2a1a00] shadow-[0_0_12px_rgba(245,197,66,0.7)]'
                      : answered
                      ? 'bg-[#1faa59]/75 text-white border border-[#4ade80]/60'
                      : 'bg-black/40 text-white/80 border border-white/10 hover:bg-white/15'
                  }`}
                >
                  {isUnlimited ? globalIdx + 1 : localIdx + 1}
                </button>
              );
            })}
          </div>

          <div className="flex items-center justify-between px-1 text-xs font-mono">
            <span className="font-bold text-[#e2e8f0] truncate">
              {isUnlimited ? (
                <>
                  {title || 'Free Practice'} ·{' '}
                  <strong className="text-white">Q{currentIdx + 1} / ∞</strong>
                </>
              ) : hasMatrix ? (
                <>
                  Round {currentRoundIdx + 1}/{effectiveRoundsCount} ·{' '}
                  <strong className="text-white">
                    Q{inRoundIdx + 1}/{roundQuestions.length}
                  </strong>
                </>
              ) : (
                <>
                  {title || 'Free Practice'} ·{' '}
                  <strong className="text-white">
                    Q{currentIdx + 1}/{questions.length}
                  </strong>
                </>
              )}
            </span>

            <div className="relative flex items-center gap-2 shrink-0">
              <span className="font-bold text-[#e2e8f0] tabular-nums">
                🛡 {marksLabel || '+4 / -1'}
              </span>
              <button
                type="button"
                onClick={() => setMenuOpen((o) => !o)}
                aria-label="Quiz options"
                className="w-7 h-7 rounded-full bg-white/15 hover:bg-white/25 border border-white/25 flex items-center justify-center text-white text-xs font-black"
              >
                ⋮
              </button>

              {/* 3-Dot Quick Options Popover anchored directly under ⋮ */}
              {menuOpen && (
                <div className="absolute right-0 top-9 z-40 w-60 rounded-2xl border-2 border-[#5a8dff] bg-[#0a1456]/95 backdrop-blur-md p-3 shadow-[0_12px_32px_rgba(0,0,0,0.75)] space-y-2 text-xs">
                  <div className="flex items-center justify-between border-b border-white/15 pb-2">
                    <span className="font-bold text-[#ffc83d]">Quiz Controls</span>
                    <button
                      type="button"
                      onClick={() => setMenuOpen(false)}
                      aria-label="Close options"
                      className="text-[#b9c3ff] hover:text-white"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const next = !soundEnabled;
                      setSoundEnabled(next);
                      if (next) unlockStageAudio();
                      setMenuOpen(false);
                    }}
                    className="w-full flex items-center justify-between px-2.5 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-white font-semibold"
                  >
                    <span>Tick Sound</span>
                    <span className="text-[#3dff7a]">{soundEnabled ? 'ON' : 'OFF'}</span>
                  </button>
                  {!isPracticeMode && (
                    <button
                      type="button"
                      onClick={() => {
                        const next = !voiceEnabled;
                        setVoiceEnabled(next);
                        if (next) {
                          unlockStageAudio();
                          primeMaleSpeech(lang);
                        }
                        setMenuOpen(false);
                      }}
                      className="w-full flex items-center justify-between px-2.5 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-white font-semibold"
                    >
                      <span>{SPEECH_PHRASES[lang].maleVoiceLabel}</span>
                      <span className="text-[#3dff7a]">
                        {voiceEnabled && soundEnabled ? SPEECH_PHRASES[lang].voiceOn : SPEECH_PHRASES[lang].voiceOff}
                      </span>
                    </button>
                  )}
                  {onChangeLang && (
                    <label className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl bg-white/10 text-white font-semibold">
                      <span>{SPEECH_PHRASES[lang].languageLabel}</span>
                      <select
                        value={lang}
                        onChange={(e) => {
                          const nextLang = e.target.value as LangCode;
                          if (!isPracticeMode) primeMaleSpeech(nextLang);
                          onChangeLang(nextLang);
                          setMenuOpen(false);
                        }}
                        className="bg-[#050a3a] border border-[#5a8dff]/70 rounded-lg px-2 py-1 text-[11px] font-bold text-[#ffd45a] outline-none"
                      >
                        {(Object.keys(LANG_LABELS) as LangCode[]).map((code) => (
                          <option key={code} value={code}>
                            {LANG_LABELS[code]}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                  {onPrev && !isStrictAnchorFlow && (
                    <button
                      type="button"
                      disabled={currentIdx === 0}
                      onClick={() => {
                        onPrev();
                        setMenuOpen(false);
                      }}
                      className="w-full flex items-center justify-between px-2.5 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-white font-semibold disabled:opacity-40"
                    >
                      <span>Previous Question</span>
                      <span>⬅</span>
                    </button>
                  )}
                  {onClearChoice && !isPracticeMode && !lockSelectionOnPick && (
                    <button
                      type="button"
                      onClick={() => {
                        onClearChoice();
                        setMenuOpen(false);
                      }}
                      className="w-full flex items-center justify-between px-2.5 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-white font-semibold"
                    >
                      <span className="inline-flex items-center gap-1.5">
                        <RotateCcw className="w-3.5 h-3.5 text-[#ffc83d]" />
                        Clear Choice
                      </span>
                    </button>
                  )}
                  {tabWarnings > 0 && (
                    <div className="px-2.5 py-1.5 rounded-xl bg-[#e03144]/25 border border-[#ff7b8a]/50 text-[#ffd4d8] flex items-center gap-1.5">
                      <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                      <span>Tab Warnings: {tabWarnings}</span>
                    </div>
                  )}
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => {
                      setMenuOpen(false);
                      onFinish();
                    }}
                    className="w-full px-2.5 py-2 rounded-xl bg-gradient-to-b from-[#ffe26a] to-[#f4a500] text-[#281600] font-extrabold text-center disabled:opacity-50"
                  >
                    {submitting ? 'Submitting...' : 'Submit & Finish'}
                  </button>
                  {onExit && (
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        onExit();
                      }}
                      className="w-full px-2.5 py-2 rounded-xl bg-[#e03144]/80 hover:bg-[#e03144] text-white font-bold text-center"
                    >
                      {isPracticeMode ? 'Exit Practice' : 'Exit Quiz'}
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Hexagonal KBC Question & 2x2 Hexagonal Options */}
        <div className="relative z-10 space-y-2.5 pb-1">
          <div className="hx-q px-5 py-5 min-h-[88px] flex items-center justify-center text-center">
            <p className="text-base sm:text-lg font-extrabold text-white leading-snug">
              {activeQ.prompt}
            </p>
          </div>

          {(!(isStrictAnchorFlow && !isPracticeMode && anchorPhase === 'speaking') || optionsVisibleInSpeech) && (
            <div className="grid grid-cols-2 gap-2.5">
              {activeQ.options.map((opt, idx) => {
                const selected = selections[activeQ._id] === idx;
                const isRevealed = Boolean(revealedInfo && revealedInfo.questionId === activeQ._id);
                const isCorrectOpt = isRevealed && revealedInfo!.correctOptionIndex === idx;
                const isWrongPicked = isRevealed && selected && revealedInfo!.correctOptionIndex !== idx;
                const isLocked =
                  isStrictAnchorFlow &&
                  (anchorPhase !== 'answering' ||
                    (lockSelectionOnPick && selections[activeQ._id] !== undefined) ||
                    isRevealed);

                const stateCls = isRevealed
                  ? isCorrectOpt
                    ? 'ok'
                    : isWrongPicked
                    ? 'bad'
                    : ''
                  : selected
                  ? 'sel'
                  : '';

                return (
                  <button
                    key={idx}
                    type="button"
                    disabled={isLocked}
                    onClick={() => {
                      if (!isLocked) handleSelectOption(activeQ._id, idx);
                    }}
                    className={`hx-o ${stateCls} px-3.5 sm:px-4 py-3 min-h-[54px] flex items-center gap-2 text-left transition-transform ${
                      isLocked ? 'cursor-default' : 'active:scale-[0.99]'
                    }`}
                  >
                    <span className="hx-badge w-7 h-7 shrink-0 flex items-center justify-center text-[11px]">
                      {String.fromCharCode(65 + idx)}:
                    </span>
                    <span className="text-xs sm:text-sm font-bold text-white leading-snug flex-1">
                      {opt}
                    </span>
                    {isCorrectOpt && (
                      <span className="text-xs font-black text-[#bbf7d0] shrink-0">✓</span>
                    )}
                    {isWrongPicked && (
                      <span className="text-xs font-black text-[#fecaca] shrink-0">✕</span>
                    )}
                    {!isRevealed && selected && lockSelectionOnPick && (
                      <span className="text-[11px] font-black text-[#fef08a] shrink-0" aria-label={phrases.lockedLabel}>
                        🔒
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Error & Practice Instant Solution Card below the Stage */}
      {error && (
        <div className="mx-2 mt-2 p-2.5 rounded-xl bg-[#e03144]/85 text-xs text-white font-bold text-center">
          {error}
        </div>
      )}

      {checkedInfo && (
        <div
          className={`mx-2 mt-2 rounded-2xl p-3 border text-xs ${
            checkedInfo.isCorrect
              ? 'bg-[#0f6b3a]/85 border-[#4ade80] text-white'
              : 'bg-[#8a1626]/85 border-[#ff7b8a] text-white'
          }`}
        >
          <p className="font-bold flex items-center gap-1.5 mb-0.5">
            {checkedInfo.isCorrect ? (
              <>
                <CheckCircle2 className="w-4 h-4 text-[#4ade80]" />
                <span>Correct Answer!</span>
              </>
            ) : (
              <>
                <HelpCircle className="w-4 h-4 text-[#ffd45a]" />
                <span>Solution</span>
              </>
            )}
          </p>
          <p className="text-white/95 leading-snug">{checkedInfo.explanation}</p>
        </div>
      )}

      {/* Warning Toast (#warn) */}
      {toastMsg && (
        <div className="fixed left-3 right-3 bottom-4 z-50 bg-[#e03144] text-white p-3 rounded-xl text-center text-xs sm:text-sm font-bold shadow-xl">
          {toastMsg}
        </div>
      )}

      {/* Camera Interrupted Pause Overlay (#ov — keeps camera strictly active on Question-Answer page) */}
      {cameraRequired && cameraPaused && (
        <div className="fixed inset-0 z-50 bg-[#050a3a]/95 backdrop-blur-md text-white flex flex-col items-center justify-center text-center p-6 space-y-4">
          <div className="text-6xl">📷</div>
          <h2 className="stage-heading font-display text-2xl font-black">Camera is off!</h2>
          <p className="text-sm text-[#b9c3ff] max-w-sm">
            The Question-Answer paper is paused. Your front camera must remain ON while you are on this page.
          </p>
          {cameraError && (
            <p className="text-xs text-[#ff7b8a] max-w-sm font-semibold">{cameraError}</p>
          )}
          <button
            type="button"
            onClick={async () => {
              try {
                const fresh = await acquireFrontCameraStream();
                setCameraError('');
                setCameraPaused(false);
                onCameraLostPauseChange?.(false);
                onCameraRestored(fresh);
              } catch (err) {
                setCameraError(formatCameraErrorMessage(err, 'Quiz'));
              }
            }}
            className="stage-btn-gold w-full max-w-xs min-h-[48px] px-5 py-3 text-sm"
          >
            Turn Camera ON again
          </button>
        </div>
      )}
    </div>
  );
}
