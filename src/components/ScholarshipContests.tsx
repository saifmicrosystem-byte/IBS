import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Award,
  Camera,
  CheckCircle2,
  Clock,
  ExternalLink,
  Lock,
  ShieldCheck,
  Trophy,
  UserCheck,
  Users,
  Zap,
} from 'lucide-react';
import { api } from '../lib/api';
import { LANG_LABELS, STAGE_I18N, type LangCode } from '../lib/i18n';
import { preloadExamAnchorSpeechQueue, primeMaleSpeech, stopSpeechReader } from '../lib/speechReader';
import { getTierFromFee, playStageOpeningChime, playStageTick, type StageTierTheme } from './StageEmblem';
import { DigitalCertificateModal } from './CredentialModals';
import { ExamOpeningCurtain } from './ExamOpeningCurtain';
import {
  QuizStagePaper,
  acquireFrontCameraStream,
  formatCameraErrorMessage,
  isInsideIframe,
  type SideSpeedCard,
} from './QuizStagePaper';
import type {
  BatchLobbySnapshot,
  Contest,
  QuizQuestion,
  QuizResult,
  UserProfile,
} from '../types';

interface ScholarshipContestsProps {
  contest: Contest;
  user: UserProfile | null;
  lang: LangCode;
  selectedState?: string;
  onChangeLang?: (lang: LangCode) => void;
  wsConnected?: boolean;
  latestLobbyEvent?: BatchLobbySnapshot | null;
  onOpenAuth: () => void;
  onOpenCameraCheck: () => void;
  onRequirePayment: (contest: Contest) => void;
  onBackToHome: () => void;
  onExamCompleted: () => void;
  onViewLeaderboard: (contestId: string) => void;
  onStageModeChange: (active: boolean, tier?: StageTierTheme) => void;
}

const PRE_START_COUNTDOWN_SEC = 60;

export function ScholarshipContests({
  contest,
  user,
  lang,
  selectedState = '',
  onChangeLang,
  wsConnected = false,
  latestLobbyEvent = null,
  onOpenAuth,
  onOpenCameraCheck,
  onRequirePayment,
  onBackToHome,
  onExamCompleted,
  onViewLeaderboard,
  onStageModeChange,
}: ScholarshipContestsProps) {
  const t = STAGE_I18N[lang];
  const [cameraStream, setCameraStream] = useState<MediaStream | null>(null);
  const [cameraPaused, setCameraPaused] = useState(false);

  const [activeLobby, setActiveLobby] = useState<{
    contest: Contest;
    lobby: BatchLobbySnapshot;
    cameraRequired: boolean;
  } | null>(null);
  const [lobbyCountdownSec, setLobbyCountdownSec] = useState(60);
  const [instantLaunching, setInstantLaunching] = useState(false);

  const lobbyVideoRef = useRef<HTMLVideoElement | null>(null);
  const launchingLobbyIdRef = useRef<string | null>(null);
  const activeLobbyRef = useRef(activeLobby);
  activeLobbyRef.current = activeLobby;
  const cameraStreamRef = useRef(cameraStream);
  cameraStreamRef.current = cameraStream;

  const [activeExam, setActiveExam] = useState<{
    attemptId: string;
    contestTitle: string;
    contestId: string;
    entryFeeInr: number;
    durationMinutes: number;
    perQuestionSec: number;
    roundsCount: number;
    questionsPerRound: number;
    marksPerQuestion: number;
    negativeMarking: number;
    prizePoolInr: number;
    questions: QuizQuestion[];
    tier: StageTierTheme;
    cameraRequired: boolean;
  } | null>(null);

  const [currentIdx, setCurrentIdx] = useState(0);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [remainingSec, setRemainingSec] = useState(0);
  const [questionRemainSec, setQuestionRemainSec] = useState(30);
  const [preStartPhase, setPreStartPhase] = useState<'countdown' | 'opening' | 'started'>('countdown');
  const [preStartRemainSec, setPreStartRemainSec] = useState(PRE_START_COUNTDOWN_SEC);
  const [preStartSoundEnabled, setPreStartSoundEnabled] = useState(true);
  const [anchorPhase, setAnchorPhase] = useState<'speaking' | 'answering' | 'revealing'>('speaking');
  const [revealResult, setRevealResult] = useState<{
    questionId: string;
    isCorrect: boolean;
    correctOptionIndex: number;
    explanation: string;
  } | null>(null);
  const [questionStartTs, setQuestionStartTs] = useState(Date.now());
  const [timeSpent, setTimeSpent] = useState<Record<string, number>>({});
  const [sideCards, setSideCards] = useState<SideSpeedCard[]>([]);
  const [tabWarnings, setTabWarnings] = useState(0);
  const [toastMsg, setToastMsg] = useState('');

  const [examResult, setExamResult] = useState<QuizResult | null>(null);
  const [certAttemptId, setCertAttemptId] = useState<string | null>(null);
  const [resultContestId, setResultContestId] = useState<string>('');
  const [loadingId, setLoadingId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [translatingLang, setTranslatingLang] = useState(false);
  const [questionsLang, setQuestionsLang] = useState<LangCode>(lang);
  const [error, setError] = useState('');
  const [cameraErrorContestId, setCameraErrorContestId] = useState<string | null>(null);
  const autoExamSubmittedRef = useRef(false);
  const revealAdvanceTimerRef = useRef<number | undefined>(undefined);
  const preStartOpenTimerRef = useRef<number | undefined>(undefined);
  const revealInFlightRef = useRef(false);
  const activeAnsweringMsRef = useRef(0);
  const answeringSegmentStartPerfRef = useRef<number | null>(null);
  const examLangRef = useRef<LangCode>(lang);

  const stopCamera = useCallback(() => {
    setCameraStream((prev) => {
      if (prev) prev.getTracks().forEach((tr) => tr.stop());
      return null;
    });
  }, []);

  useEffect(() => {
    const activeTier = activeExam?.tier ?? (activeLobby ? getTierFromFee(activeLobby.contest.entryFeeInr) : undefined);
    onStageModeChange(Boolean(activeExam || activeLobby), activeTier);
    return () => onStageModeChange(false);
  }, [activeExam, activeLobby, onStageModeChange]);

  useEffect(() => {
    return () => {
      stopCamera();
      stopSpeechReader();
      if (revealAdvanceTimerRef.current) window.clearTimeout(revealAdvanceTimerRef.current);
      if (preStartOpenTimerRef.current) window.clearTimeout(preStartOpenTimerRef.current);
    };
  }, [stopCamera]);

  // Attach front camera preview inside the 60-Second Batch Lobby
  useEffect(() => {
    const vid = lobbyVideoRef.current;
    if (!vid || !activeLobby) return;
    if (cameraStream) {
      if (vid.srcObject !== cameraStream) {
        vid.srcObject = cameraStream;
      }
      vid.play().catch(() => undefined);
    } else {
      vid.srcObject = null;
    }
  }, [cameraStream, activeLobby]);

  const startExamSession = useCallback(
    async (
      contest: Contest,
      streamToUse: MediaStream | null,
      requireCamera: boolean,
      lobbySnapshot?: BatchLobbySnapshot
    ) => {
      const lockKey = lobbySnapshot?.lobbyId ?? contest._id;
      if (launchingLobbyIdRef.current === lockKey) return;
      launchingLobbyIdRef.current = lockKey;

      setError('');
      setLoadingId(contest._id);
      try {
        const [data, lbRes] = await Promise.all([
          api.exams.start(contest._id, lang),
          api.contests.leaderboard(contest._id).catch(() => ({ entries: [] })),
        ]);

        const tier = getTierFromFee(contest.entryFeeInr);
        const batchPeers: SideSpeedCard[] = (lobbySnapshot?.participants ?? [])
          .filter((p) => p.userId !== user?.id)
          .map((p, idx) => ({
            rank: idx + 1,
            name: p.userName,
            institution: p.state || 'India',
            timeSec: Number((2.25 + idx * 0.48).toFixed(3)),
          }));

        const leaderboardPeers: SideSpeedCard[] = lbRes.entries.slice(0, 10).map((entry, idx) => ({
          rank: entry.rank,
          name: entry.userName,
          institution: entry.institution || 'Scholar',
          timeSec: Number(
            Math.max(1.65, entry.timeTakenSec / Math.max(1, data.questions.length) || 2.35 + idx * 0.54).toFixed(3)
          ),
        }));

        const perQuestionSec = 30;

        setCameraStream(streamToUse);
        setSideCards(batchPeers.length > 0 ? [...batchPeers, ...leaderboardPeers].slice(0, 10) : leaderboardPeers);
        setActiveLobby(null);
        setActiveExam({
          attemptId: data.attemptId,
          contestTitle: data.contest.title,
          contestId: data.contest._id,
          entryFeeInr: contest.entryFeeInr,
          durationMinutes: data.contest.durationMinutes,
          perQuestionSec,
          roundsCount: data.contest.roundsCount ?? contest.roundsCount ?? 1,
          questionsPerRound: data.contest.questionsPerRound ?? contest.questionsPerRound ?? data.questions.length,
          marksPerQuestion: data.contest.marksPerQuestion,
          negativeMarking: data.contest.negativeMarking,
          prizePoolInr: data.contest.prizePoolInr,
          questions: data.questions,
          tier,
          cameraRequired: requireCamera,
        });
        examLangRef.current = lang;
        setQuestionsLang(lang);
        setCurrentIdx(0);
        setAnswers({});
        setTimeSpent({});
        setTabWarnings(0);
        setExamResult(null);
        setResultContestId(data.contest._id);
        setRemainingSec(Math.max(data.contest.durationMinutes * 60, data.questions.length * perQuestionSec));
        setQuestionRemainSec(perQuestionSec);
        if (preStartOpenTimerRef.current) window.clearTimeout(preStartOpenTimerRef.current);
        setPreStartRemainSec(PRE_START_COUNTDOWN_SEC);
        setPreStartPhase('countdown');
        setAnchorPhase('speaking');
        setRevealResult(null);
        revealInFlightRef.current = false;
        activeAnsweringMsRef.current = 0;
        answeringSegmentStartPerfRef.current = null;
        if (revealAdvanceTimerRef.current) window.clearTimeout(revealAdvanceTimerRef.current);
        autoExamSubmittedRef.current = false;
        setQuestionStartTs(Date.now());
      } catch (err) {
        streamToUse?.getTracks().forEach((tr) => tr.stop());
        setCameraStream(null);
        setActiveLobby(null);
        setError(err instanceof Error ? err.message : 'Unable to launch scholarship exam');
      } finally {
        setLoadingId(null);
        setInstantLaunching(false);
        launchingLobbyIdRef.current = null;
      }
    },
    [user?.id, lang]
  );

  // Re-translate active scholarship questions if user changes language mid-exam
  useEffect(() => {
    if (!activeExam || activeExam.questions.length === 0) {
      examLangRef.current = lang;
      setQuestionsLang(lang);
      return;
    }
    if (examLangRef.current === lang) return;
    examLangRef.current = lang;
    let cancelled = false;
    setTranslatingLang(true);
    const uniqueIds = Array.from(new Set(activeExam.questions.map((q) => q._id)));
    void api.questions
      .translate(uniqueIds, lang)
      .then((res) => {
        if (cancelled) return;
        const byId = new Map(res.questions.map((tQ) => [tQ._id, tQ]));
        setActiveExam((prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            questions: prev.questions.map((q) => {
              const tr = byId.get(q._id);
              return tr ? { ...q, prompt: tr.prompt, options: tr.options } : q;
            }),
          };
        });
        setQuestionsLang(lang);
      })
      .catch(() => {
        if (!cancelled) setQuestionsLang(lang);
      })
      .finally(() => {
        if (!cancelled) setTranslatingLang(false);
      });
    return () => {
      cancelled = true;
    };
  }, [lang, activeExam?.attemptId]);

  const isLangSyncing = translatingLang || (Boolean(activeExam) && questionsLang !== lang);

  // Sequentially preload all active exam questions' Charon WAVs during the 60s opening curtain
  useEffect(() => {
    if (!activeExam || activeExam.questions.length === 0 || isLangSyncing) return;
    return preloadExamAnchorSpeechQueue({
      questions: activeExam.questions,
      lang,
      questionsPerRound: activeExam.questionsPerRound,
    });
  }, [activeExam?.attemptId, activeExam?.questions, lang, isLangSyncing]);

  // Sync WebSocket lobby updates into activeLobby state
  useEffect(() => {
    if (!latestLobbyEvent || !activeLobbyRef.current) return;
    const current = activeLobbyRef.current;
    if (latestLobbyEvent.lobbyId !== current.lobby.lobbyId) return;

    setActiveLobby((prev) => (prev ? { ...prev, lobby: latestLobbyEvent } : null));

    if (latestLobbyEvent.status === 'live') {
      void startExamSession(
        current.contest,
        cameraStreamRef.current,
        current.cameraRequired,
        latestLobbyEvent
      );
    }
  }, [latestLobbyEvent, startExamSession]);

  // High-precision countdown synced to server countdownEndsAt + fallback poll if WS drops or reaches 0
  useEffect(() => {
    if (!activeLobby) return;

    function computeRemaining() {
      const endsMs = new Date(activeLobby!.lobby.countdownEndsAt).getTime();
      const rem = Math.max(0, Math.ceil((endsMs - Date.now()) / 1000));
      setLobbyCountdownSec(rem);
      return rem;
    }

    computeRemaining();
    let syncInFlight = false;

    const tickId = window.setInterval(() => {
      const rem = computeRemaining();
      if (rem === 0 && !syncInFlight && activeLobbyRef.current) {
        syncInFlight = true;
        const snap = activeLobbyRef.current;
        void api.lobbies
          .get(snap.contest._id)
          .then((res) => {
            if (!activeLobbyRef.current) return;
            if (!res.lobby || res.lobby.status === 'live') {
              void startExamSession(
                snap.contest,
                cameraStreamRef.current,
                snap.cameraRequired,
                res.lobby ?? snap.lobby
              );
            } else {
              setActiveLobby((prev) => (prev ? { ...prev, lobby: res.lobby! } : null));
            }
          })
          .catch(() => {
            if (activeLobbyRef.current) {
              void startExamSession(snap.contest, cameraStreamRef.current, snap.cameraRequired, snap.lobby);
            }
          })
          .finally(() => {
            syncInFlight = false;
          });
      }
    }, 250);

    // If WebSocket is disconnected, poll lobby state every 2.5s until WS recovers
    let fallbackPollId: number | undefined;
    if (!wsConnected) {
      fallbackPollId = window.setInterval(() => {
        const snap = activeLobbyRef.current;
        if (!snap) return;
        void api.lobbies
          .get(snap.contest._id)
          .then((res) => {
            if (!activeLobbyRef.current || !res.lobby) return;
            setActiveLobby((prev) => (prev ? { ...prev, lobby: res.lobby! } : null));
            if (res.lobby.status === 'live') {
              void startExamSession(snap.contest, cameraStreamRef.current, snap.cameraRequired, res.lobby);
            }
          })
          .catch(() => undefined);
      }, 2500);
    }

    return () => {
      window.clearInterval(tickId);
      if (fallbackPollId) window.clearInterval(fallbackPollId);
    };
  }, [activeLobby?.lobby.lobbyId, activeLobby?.lobby.countdownEndsAt, wsConnected, startExamSession]);

  // Anti-cheat tab switch warning listener
  useEffect(() => {
    if (!activeExam) return;
    function onVisChange() {
      if (document.hidden) {
        setTabWarnings((w) => {
          const next = w + 1;
          setToastMsg(`⚠️ ${t.tabWarn} (#${next})`);
          window.setTimeout(() => setToastMsg(''), 3500);
          return next;
        });
      }
    }
    document.addEventListener('visibilitychange', onVisChange);
    return () => document.removeEventListener('visibilitychange', onVisChange);
  }, [activeExam, t.tabWarn]);

  const isStrictAnchorFlow = Boolean(activeExam);

  const handleAnchorSpeechFinished = useCallback(() => {
    setAnchorPhase((prev) => (prev === 'speaking' ? 'answering' : prev));
    setQuestionStartTs(Date.now());
  }, []);

  // Fullscreen 1-minute (60s) pre-exam countdown -> studio curtain opening animation -> exam auto-start
  useEffect(() => {
    if (!activeExam || preStartPhase !== 'countdown' || cameraPaused) return;
    const timer = window.setInterval(() => {
      setPreStartRemainSec((prev) => {
        const next = Math.max(0, prev - 1);
        if (next > 0 && next <= 5) {
          playStageTick(next, preStartSoundEnabled);
        }
        if (next === 0) {
          playStageOpeningChime(preStartSoundEnabled);
          setPreStartPhase('opening');
          if (preStartOpenTimerRef.current) window.clearTimeout(preStartOpenTimerRef.current);
          preStartOpenTimerRef.current = window.setTimeout(() => {
            setPreStartPhase('started');
            setQuestionStartTs(Date.now());
          }, 950);
        }
        return next;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [activeExam, preStartPhase, cameraPaused, preStartSoundEnabled]);

  const activeQuestionId = activeExam?.questions[currentIdx]?._id ?? '';
  const activeQuestionAnswered = activeQuestionId ? answers[activeQuestionId] !== undefined : false;

  // Measure high-precision active answering milliseconds (stops once a question is answered or during voice/reveal/curtain)
  useEffect(() => {
    const shouldCount = Boolean(
      activeExam &&
        preStartPhase === 'started' &&
        anchorPhase === 'answering' &&
        !cameraPaused &&
        !activeQuestionAnswered
    );
    if (shouldCount) {
      answeringSegmentStartPerfRef.current = performance.now();
    } else if (answeringSegmentStartPerfRef.current !== null) {
      activeAnsweringMsRef.current += Math.max(0, performance.now() - answeringSegmentStartPerfRef.current);
      answeringSegmentStartPerfRef.current = null;
    }
    return () => {
      if (answeringSegmentStartPerfRef.current !== null) {
        activeAnsweringMsRef.current += Math.max(0, performance.now() - answeringSegmentStartPerfRef.current);
        answeringSegmentStartPerfRef.current = null;
      }
    };
  }, [activeExam, preStartPhase, anchorPhase, cameraPaused, activeQuestionId, activeQuestionAnswered]);

  // Exam & per-question countdown tick (pauses during 1-min intro, AI anchor narration, Green/Red reveal, or camera off)
  useEffect(() => {
    if (!activeExam || preStartPhase !== 'started' || cameraPaused) return;
    if (isStrictAnchorFlow && anchorPhase !== 'answering') return;
    const timer = window.setInterval(() => {
      setRemainingSec((prev) => Math.max(0, prev - 1));
      setQuestionRemainSec((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [activeExam, preStartPhase, cameraPaused, isStrictAnchorFlow, anchorPhase]);

  // Unified Post-timer Green/Red reveal -> hold 2.6s -> auto-advance to next question (₹25, ₹50, ₹100)
  useEffect(() => {
    if (!activeExam || preStartPhase !== 'started' || !isStrictAnchorFlow || cameraPaused || submitting) return;
    if (anchorPhase !== 'answering') return;
    if (questionRemainSec > 0 && remainingSec > 0) return;
    if (revealInFlightRef.current) return;

    const currentQ = activeExam.questions[currentIdx];
    if (!currentQ) return;

    revealInFlightRef.current = true;
    setAnchorPhase('revealing');
    recordTime(currentQ._id);

    const picked = answers[currentQ._id] ?? null;
    const shouldEndExam = remainingSec <= 0 || currentIdx >= activeExam.questions.length - 1;
    let revealWindowClosed = false;

    if (revealAdvanceTimerRef.current) {
      window.clearTimeout(revealAdvanceTimerRef.current);
    }

    // Start guaranteed 2.6s auto-advance timer immediately so slow/offline reveal API never blocks next question
    revealAdvanceTimerRef.current = window.setTimeout(() => {
      revealWindowClosed = true;
      revealInFlightRef.current = false;
      setRevealResult(null);
      if (shouldEndExam) {
        if (!autoExamSubmittedRef.current) {
          autoExamSubmittedRef.current = true;
          void submitExam();
        }
      } else {
        setCurrentIdx((i) => Math.min(activeExam.questions.length - 1, i + 1));
        setQuestionRemainSec(activeExam.perQuestionSec);
        setAnchorPhase('speaking');
      }
    }, 2600);

    void api.exams
      .revealQuestion(activeExam.attemptId, {
        questionId: currentQ._id,
        selectedOptionIndex: picked,
        lang,
      })
      .then((res) => {
        if (!revealWindowClosed) {
          setRevealResult(res);
        }
      })
      .catch(() => {
        // Proceed cleanly even if single reveal request fails/times out
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [remainingSec, questionRemainSec, activeExam, preStartPhase, isStrictAnchorFlow, anchorPhase, cameraPaused, submitting, currentIdx, answers, lang]);

  function recordTime(qId: string) {
    const delta = Math.max(1, Math.round((Date.now() - questionStartTs) / 1000));
    setTimeSpent((prev) => ({ ...prev, [qId]: (prev[qId] || 0) + delta }));
    setQuestionStartTs(Date.now());
  }

  async function enterBatchLobby(contest: Contest, requireCamera = true) {
    primeMaleSpeech(lang);
    setError('');
    setCameraErrorContestId(null);
    setLoadingId(contest._id);

    let acquiredStream: MediaStream | null = null;
    if (requireCamera) {
      try {
        acquiredStream = await acquireFrontCameraStream();
      } catch (err) {
        setLoadingId(null);
        setCameraErrorContestId(contest._id);
        setError(formatCameraErrorMessage(err, 'Scholarship Batch Lobby'));
        return;
      }
    }

    try {
      const { lobby } = await api.lobbies.join(contest._id);
      setCameraStream(acquiredStream);

      if (lobby.status === 'live') {
        await startExamSession(contest, acquiredStream, requireCamera, lobby);
        return;
      }

      setLobbyCountdownSec(lobby.remainingSec);
      setActiveLobby({
        contest,
        lobby,
        cameraRequired: requireCamera,
      });
    } catch (err) {
      acquiredStream?.getTracks().forEach((tr) => tr.stop());
      setCameraStream(null);
      setError(err instanceof Error ? err.message : 'Unable to enter 60-second batch lobby');
    } finally {
      setLoadingId(null);
    }
  }

  async function handleInstantFallbackStart() {
    if (!activeLobby || instantLaunching) return;
    primeMaleSpeech(lang);
    setInstantLaunching(true);
    setError('');
    try {
      const { lobby } = await api.lobbies.instantStart(activeLobby.contest._id);
      await startExamSession(activeLobby.contest, cameraStream, activeLobby.cameraRequired, lobby);
    } catch (err) {
      setInstantLaunching(false);
      setError(err instanceof Error ? err.message : 'Unable to start instant exam');
    }
  }

  async function handleLeaveLobby() {
    const current = activeLobby;
    setActiveLobby(null);
    stopCamera();
    if (current) {
      await api.lobbies.leave(current.contest._id).catch(() => undefined);
    }
  }

  async function submitExam() {
    if (!activeExam || submitting) return;
    const currentQ = activeExam.questions[currentIdx];
    if (currentQ) recordTime(currentQ._id);

    if (answeringSegmentStartPerfRef.current !== null) {
      activeAnsweringMsRef.current += Math.max(0, performance.now() - answeringSegmentStartPerfRef.current);
      answeringSegmentStartPerfRef.current = null;
    }
    const totalElapsedMs = Math.max(500, Math.round(activeAnsweringMsRef.current));

    setSubmitting(true);
    setError('');
    try {
      const payload = activeExam.questions.map((q) => ({
        questionId: q._id,
        selectedOptionIndex: answers[q._id] ?? null,
        timeSpentSec: timeSpent[q._id] || 12,
      }));
      const res = await api.exams.submit(activeExam.attemptId, payload, lang, totalElapsedMs);
      stopCamera();
      setExamResult(res);
      setActiveExam(null);
      onExamCompleted();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to submit exam');
    } finally {
      setSubmitting(false);
    }
  }

  function formatMsClock(ms?: number, fallbackSec?: number) {
    const safeSec = typeof ms === 'number' && ms > 0 ? ms / 1000 : Math.max(0, fallbackSec ?? 0);
    const m = Math.floor(safeSec / 60);
    const rem = safeSec - m * 60;
    return `${m}:${rem < 10 ? '0' : ''}${rem.toFixed(2)}`;
  }

  function formatCountdown(sec: number) {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }

  // 1. Active Proctored Scholarship Exam Stage (10 Rounds x 5 Questions Matrix)
  if (activeExam && activeExam.questions[currentIdx]) {
    const q = activeExam.questions[currentIdx];
    const isPreStartActive = preStartPhase !== 'started';

    return (
      <>
        <QuizStagePaper
          tier={activeExam.tier}
          title={activeExam.contestTitle}
          lang={lang}
          onChangeLang={onChangeLang}
          questions={activeExam.questions}
          currentIdx={currentIdx}
          selections={answers}
          roundsCount={activeExam.roundsCount}
          questionsPerRound={activeExam.questionsPerRound}
          timerDisplay={questionRemainSec}
          timerProgressPct={(questionRemainSec / Math.max(1, activeExam.perQuestionSec)) * 100}
          timerLow={questionRemainSec <= 5 && (!isStrictAnchorFlow || anchorPhase === 'answering')}
          cameraRequired={activeExam.cameraRequired}
          cameraStream={cameraStream}
          onCameraRestored={(fresh) => {
            setCameraStream((prev) => {
              if (prev && prev !== fresh) prev.getTracks().forEach((tr) => tr.stop());
              return fresh;
            });
          }}
          onCameraLostPauseChange={setCameraPaused}
          sideCards={sideCards}
          participantName={user?.name || 'You'}
          participantState={user?.state || selectedState || user?.institution || 'India'}
          marksLabel={`+${activeExam.marksPerQuestion} / -${activeExam.negativeMarking}`}
          tabWarnings={tabWarnings}
          toastMsg={toastMsg}
          error={error}
          isPracticeMode={false}
          paused={isPreStartActive}
          translatingLang={isLangSyncing}
          anchorPhase={isStrictAnchorFlow ? anchorPhase : undefined}
          revealedInfo={isStrictAnchorFlow ? revealResult : null}
          lockSelectionOnPick={isStrictAnchorFlow}
          onAnchorSpeechFinished={isStrictAnchorFlow ? handleAnchorSpeechFinished : undefined}
          onSelectOption={(questionId, optionIdx) => {
            if (isPreStartActive) return;
            if (isStrictAnchorFlow && (anchorPhase !== 'answering' || answers[questionId] !== undefined)) {
              return;
            }
            setAnswers((prev) => ({ ...prev, [questionId]: optionIdx }));
          }}
          onGoToQuestion={(idx) => {
            if (isStrictAnchorFlow) return;
            recordTime(q._id);
            setCurrentIdx(idx);
            setQuestionRemainSec(activeExam.perQuestionSec);
          }}
          onClearChoice={() => {
            if (isStrictAnchorFlow) return;
            setAnswers((prev) => {
              const copy = { ...prev };
              delete copy[q._id];
              return copy;
            });
          }}
          onPrev={() => {
            if (isStrictAnchorFlow) return;
            recordTime(q._id);
            setCurrentIdx((i) => Math.max(0, i - 1));
            setQuestionRemainSec(activeExam.perQuestionSec);
          }}
          onNext={() => {
            if (isStrictAnchorFlow) return;
            recordTime(q._id);
            setCurrentIdx((i) => Math.min(activeExam.questions.length - 1, i + 1));
            setQuestionRemainSec(activeExam.perQuestionSec);
          }}
          onFinish={() => {
            if (revealAdvanceTimerRef.current) window.clearTimeout(revealAdvanceTimerRef.current);
            void submitExam();
          }}
          submitting={submitting}
        />

        {isPreStartActive && (
          <ExamOpeningCurtain
            tier={activeExam.tier}
            contestTitle={activeExam.contestTitle}
            entryFeeInr={activeExam.entryFeeInr}
            roundsCount={activeExam.roundsCount}
            questionsPerRound={activeExam.questionsPerRound}
            marksPerQuestion={activeExam.marksPerQuestion}
            negativeMarking={activeExam.negativeMarking}
            remainSec={preStartRemainSec}
            totalSec={PRE_START_COUNTDOWN_SEC}
            phase={preStartPhase === 'opening' ? 'opening' : 'countdown'}
            lang={lang}
            cameraStream={cameraStream}
            soundEnabled={preStartSoundEnabled}
            onToggleSound={() => setPreStartSoundEnabled((s) => !s)}
          />
        )}
      </>
    );
  }

  // 2. Smart 60-Second Batch Lobby + Instant Fallback Stage
  if (activeLobby) {
    const { contest, lobby, cameraRequired } = activeLobby;
    const progressPct = Math.max(
      0,
      Math.min(100, (lobbyCountdownSec / Math.max(1, lobby.countdownDurationSec)) * 100)
    );
    const seatSlots = Array.from({ length: lobby.maxPlayers }, (_, idx) => {
      const seatNumber = idx + 1;
      const occupant = lobby.participants.find((p) => p.seatNumber === seatNumber) ?? lobby.participants[idx];
      return { seatNumber, occupant };
    });

    return (
      <div className="max-w-4xl mx-auto px-3.5 sm:px-6 py-5 space-y-5">
        <section className="stage-3d-slab p-5 sm:p-6 space-y-5">
          {/* Top Lobby Status Strip */}
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-white/10">
            <div className="space-y-0.5">
              <div className="flex items-center gap-2 text-xs font-mono">
                <span className="inline-flex items-center gap-1.5 text-[#4ade80] font-bold">
                  <span className="w-2 h-2 rounded-full bg-[#4ade80] animate-ping" />
                  BATCH #{lobby.batchNumber} WAITING ROOM
                </span>
                <span className="text-[#ffd45a]">· ₹{contest.entryFeeInr} PACKAGE</span>
              </div>
              <h1 className="stage-heading font-display text-xl sm:text-2xl font-black text-white">
                {contest.title}
              </h1>
            </div>

            <div className="flex items-center gap-2 text-xs font-mono">
              <span className="stage-3d-tile px-3 py-1.5 text-[#ffd45a] font-bold tabular-nums">
                {(contest.roundsCount ?? 1) > 1
                  ? `${contest.roundsCount} Rounds × ${contest.questionsPerRound ?? 5} Qs = ${contest.questionCount} Qs`
                  : `${contest.questionCount || 5} Questions · 100-User Batch`}
              </span>
              <span
                className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-bold ${
                  wsConnected
                    ? 'bg-[#1faa59]/20 border-[#4ade80]/60 text-[#4ade80]'
                    : 'bg-[#f5c542]/15 border-[#f5c542]/60 text-[#ffd45a]'
                }`}
              >
                {wsConnected ? 'LIVE WS' : 'SYNCING'}
              </span>
            </div>
          </div>

          {error && (
            <div className="p-3 rounded-xl bg-[#e03144]/30 border border-[#ff7b8a] text-xs text-white font-semibold">
              {error}
            </div>
          )}

          {/* Main 2-Column Lobby Body: Countdown & Camera + 10-Seat Live Table */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-stretch">
            {/* Left: Server 60s Timer + Front Camera Proctoring Preview */}
            <div className="md:col-span-5 space-y-4 flex flex-col justify-between">
              <div className="stage-3d-tile p-4 text-center space-y-3">
                <div className="flex items-center justify-between text-xs font-mono text-[#b9c3ff]">
                  <span className="inline-flex items-center gap-1 text-[#ffd45a] font-bold">
                    <Clock className="w-3.5 h-3.5" />
                    SMART BATCH TIMER
                  </span>
                  <span className="tabular-nums font-bold text-white">
                    {lobby.participants.length}/{lobby.maxPlayers} SEATS
                  </span>
                </div>

                <div className="font-mono text-5xl font-black text-[#ffd45a] tabular-nums tracking-tight">
                  00:{String(lobbyCountdownSec).padStart(2, '0')}
                </div>

                <div className="h-2 rounded-full bg-white/10 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-[#4ade80] via-[#ffd45a] to-[#f97316] transition-all duration-300"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>

                <p className="text-[11px] text-[#cbd5ff] leading-relaxed">
                  Starts automatically when <strong className="text-white">10 scholars join</strong> OR when the{' '}
                  <strong className="text-[#ffd45a]">60-second timer</strong> ends.
                </p>
              </div>

              {/* Live Camera Preview inside Lobby */}
              <div className="relative h-36 sm:h-40 rounded-2xl overflow-hidden border border-[#ffd45a]/40 bg-black/80">
                {cameraStream ? (
                  <video
                    ref={lobbyVideoRef}
                    autoPlay
                    muted
                    playsInline
                    className="w-full h-full object-cover -scale-x-100"
                  />
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center text-[#b9c3ff] text-xs gap-1.5">
                    <Camera className="w-7 h-7 opacity-45" />
                    <span>{cameraRequired ? 'Starting camera...' : 'Standard Mode (Camera Optional)'}</span>
                  </div>
                )}
                <span
                  className={`absolute left-2.5 bottom-2 px-2 py-0.5 rounded-md text-[10px] font-extrabold text-white ${
                    cameraStream ? 'bg-[#e03144]' : 'bg-[#0a1580]/90 border border-[#f5c542]/50'
                  }`}
                >
                  {cameraStream ? '● CAMERA READY' : '● STANDARD MODE'}
                </span>
                <span className="absolute right-2.5 bottom-2 px-2 py-0.5 rounded-md bg-black/70 text-[10px] font-mono text-[#ffd45a]">
                  +{contest.marksPerQuestion} / -{contest.negativeMarking} · {contest.durationMinutes}m
                </span>
              </div>
            </div>

            {/* Right: 10-Seat Live Batch Roster */}
            <div className="md:col-span-7 stage-3d-tile p-4 flex flex-col justify-between space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-mono font-bold text-[#ffd45a]">
                  <Users className="w-4 h-4" />
                  LIVE 10-SCHOLAR BATCH SEATS
                </span>
                <span className="text-[11px] font-mono text-[#4ade80] tabular-nums">
                  {lobby.participants.length} Joined · {lobby.maxPlayers - lobby.participants.length} Open
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {seatSlots.map(({ seatNumber, occupant }) => {
                  const isMe = occupant && user && occupant.userId === user.id;
                  return (
                    <div
                      key={seatNumber}
                      className={`rounded-xl px-3 py-2 border flex items-center justify-between gap-2 transition-all ${
                        isMe
                          ? 'bg-[#f5c542]/20 border-[#ffd45a] text-white'
                          : occupant
                          ? 'bg-[#1faa59]/15 border-[#4ade80]/60 text-white'
                          : 'bg-white/5 border-white/10 text-[#94a3b8]'
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className={`w-6 h-6 rounded-full text-[10px] font-mono font-black flex items-center justify-center shrink-0 ${
                            isMe
                              ? 'bg-[#ffd45a] text-[#1a1200]'
                              : occupant
                              ? 'bg-[#4ade80] text-[#052e16]'
                              : 'bg-white/10 text-[#94a3b8]'
                          }`}
                        >
                          {String(seatNumber).padStart(2, '0')}
                        </span>
                        <div className="min-w-0">
                          <p className="text-xs font-bold truncate">
                            {occupant ? occupant.userName : 'Open Seat'}
                          </p>
                          <p className="text-[10px] font-mono truncate opacity-80">
                            {occupant ? occupant.state : 'Waiting for scholar...'}
                          </p>
                        </div>
                      </div>
                      {isMe ? (
                        <span className="text-[10px] font-mono font-black text-[#ffd45a] shrink-0">YOU</span>
                      ) : occupant ? (
                        <CheckCircle2 className="w-3.5 h-3.5 text-[#4ade80] shrink-0" />
                      ) : null}
                    </div>
                  );
                })}
              </div>

              {/* Instant Fallback Callout */}
              <div className="pt-2 border-t border-white/10 flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                <button
                  type="button"
                  disabled={instantLaunching || loadingId === contest._id}
                  onClick={handleInstantFallbackStart}
                  className="stage-btn-gold flex-1 min-h-[48px] px-4 py-2.5 text-xs sm:text-sm inline-flex items-center justify-center gap-2 disabled:opacity-60"
                >
                  <Zap className="w-4 h-4 shrink-0" />
                  <span>
                    {instantLaunching
                      ? 'Launching Exam Now...'
                      : 'Instant Start Now (Skip Wait)'}
                  </span>
                </button>

                <button
                  type="button"
                  disabled={instantLaunching}
                  onClick={handleLeaveLobby}
                  className="stage-btn min-h-[46px] px-4 py-2.5 text-xs font-bold whitespace-nowrap"
                >
                  Leave Lobby
                </button>
              </div>
            </div>
          </div>
        </section>
      </div>
    );
  }

  // 3. Result Card (#s-res) with 5-Question Scorecard & 4-Level Tournament Status
  if (examResult) {
    const hasMatrix = examResult.breakdown.length > 5;
    const batchNo = examResult.batchNumber ?? 1;
    const batchFill = examResult.batchFilledCount ?? 1;
    const resultLevel = examResult.level ?? 1;
    const isFinalStage = resultLevel >= 4;
    const targetBatchSize = resultLevel >= 2 ? 10 : 100;
    const awardInr = examResult.scholarshipAwardInr ?? 0;
    const isPositiveOutcome =
      Boolean(examResult.qualifiedNextLevel) || (isFinalStage && Boolean(examResult.batchComplete) && awardInr > 0);

    return (
      <div className="max-w-[780px] mx-auto px-3.5 sm:px-6 py-6 space-y-5">
        <section className="stage-3d-slab p-6 text-center space-y-4">
          <div className="text-6xl trophy-pop">🏆</div>
          <h1 className="stage-heading font-display text-2xl sm:text-3xl font-black">
            {isFinalStage
              ? 'Official Exam Scorecard (Level 4 Finale)'
              : resultLevel > 1
              ? `Official Exam Scorecard (Level ${resultLevel})`
              : 'Official Exam Scorecard'}
          </h1>
          <div className="font-mono text-4xl font-black text-[#f5c542] tabular-nums">
            {examResult.score} / {examResult.maxScore}
          </div>
          <p className="text-sm font-bold text-[#4ade80]">
            Batch Rank #{examResult.rank ?? 1} · Accuracy {examResult.accuracy}% · +{examResult.xpEarned} XP
          </p>
          <p className="text-xs text-[#b9c3ff] font-mono tabular-nums">
            Response Time: <span className="text-[#ffd45a] font-bold">{formatMsClock(examResult.timeTakenMs, examResult.timeTakenSec)}</span>
            {tabWarnings > 0 ? ` · Warnings: ${tabWarnings}` : ''}
          </p>

          <div
            className={`stage-subcard p-3.5 text-xs sm:text-sm font-semibold ${
              isPositiveOutcome
                ? 'border-[#4ade80] bg-[#1faa59]/20 text-[#b9ffd2]'
                : examResult.batchComplete
                ? 'border-[#ff6b7a]/70 bg-[#8e1020]/30 text-[#ffe4e6]'
                : 'border-[#3d6bff] text-[#dbe4ff]'
            }`}
          >
            {examResult.batchComplete ? (
              isFinalStage ? (
                <p>
                  🏆 Level 4 Grand Finale Complete! Rank #{examResult.rank ?? 1} of 10 Finalists — Scholarship Prize:{' '}
                  <strong className="text-[#ffd45a] tabular-nums">₹{awardInr.toLocaleString('en-IN')}</strong>
                </p>
              ) : examResult.qualifiedNextLevel ? (
                <p>
                  🏆 Level {resultLevel} Batch #{batchNo} Champion (Rank #1)! Level {resultLevel + 1} is now unlocked for you.
                </p>
              ) : resultLevel === 1 ? (
                <p>
                  Batch #{batchNo} Complete — Top 10 were shortlisted and only Rank #1 Winner from Top 10 advances to Level 2.
                </p>
              ) : (
                <p>
                  Level {resultLevel} Batch #{batchNo} Complete — Only Rank #1 Winner of 10 advances to Level {resultLevel + 1}.
                </p>
              )
            ) : isFinalStage ? (
              <p>
                Level 4 Grand Finale Batch #{batchNo}:{' '}
                <strong className="text-[#ffd45a] tabular-nums">{batchFill} / 10</strong> Finalists Completed — Rank #1–#10 Scholarship Prizes unlock automatically at 10/10!
              </p>
            ) : resultLevel === 1 ? (
              <p>
                Batch #{batchNo} Progress:{' '}
                <strong className="text-[#ffd45a] tabular-nums">{batchFill} / {targetBatchSize}</strong> Paid Participants Completed. Top 10 will be shortlisted and Rank #1 Winner advances to Level 2!
              </p>
            ) : (
              <p>
                Level {resultLevel} Batch #{batchNo} Progress:{' '}
                <strong className="text-[#ffd45a] tabular-nums">{batchFill} / {targetBatchSize}</strong> Winners Completed. Rank #1 Winner advances to Level {resultLevel + 1}!
              </p>
            )}
          </div>

          <div className={`grid grid-cols-5 ${hasMatrix ? 'sm:grid-cols-10' : ''} gap-2 pt-2`}>
            {examResult.breakdown.map((item, idx) => {
              const roundNo = Math.floor(idx / 5) + 1;
              const qInRound = (idx % 5) + 1;
              return (
                <div key={item.questionId} className={`stage-chip ${item.isCorrect ? 'g' : 'x'}`}>
                  <small className="block text-[9px] opacity-85">
                    {hasMatrix ? `R${roundNo}·${qInRound}` : `Q${idx + 1}`}
                  </small>
                  <b className="font-mono text-[11px] tabular-nums">
                    {item.isCorrect ? `${item.timeSpentSec}s` : '✖'}
                  </b>
                </div>
              );
            })}
          </div>

          <div className="space-y-2.5 pt-2">
            {examResult.qualifiedNextLevel && resultLevel < 4 && (
              <button
                type="button"
                onClick={() => {
                  setExamResult(null);
                  void enterBatchLobby(contest, true);
                }}
                className="stage-btn-gold w-full min-h-[48px] py-3 text-sm font-black"
              >
                🚀 Enter Next Level (Level {resultLevel + 1}) Exam →
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setExamResult(null);
                onRequirePayment(contest);
              }}
              className="w-full min-h-[48px] py-3 rounded-full bg-gradient-to-b from-[#22c55e] to-[#15803d] border border-[#86efac] text-white text-sm font-black shadow-[0_0_16px_rgba(34,197,94,0.4)] hover:brightness-105"
            >
              🔁 Pay ₹{contest.entryFeeInr} &amp; Play Again (New Entry) →
            </button>
            {examResult.attemptId && (
              <button
                type="button"
                onClick={() => setCertAttemptId(examResult.attemptId)}
                className="stage-btn w-full min-h-[46px] py-2.5 text-sm font-bold text-[#ffd34d] inline-flex items-center justify-center gap-2 whitespace-nowrap"
              >
                <Award className="w-4 h-4 shrink-0" />
                <span>Download QR-Verified Exam Certificate</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => onViewLeaderboard(resultContestId)}
              className="stage-btn-gold w-full min-h-[48px] py-3 text-sm"
            >
              🏆 {t.viewLb}
            </button>
            <button
              type="button"
              onClick={() => {
                setExamResult(null);
                onBackToHome();
              }}
              className="stage-btn w-full min-h-[46px] py-2.5 text-sm"
            >
              Back to Home
            </button>
          </div>
        </section>
        <DigitalCertificateModal
          attemptId={certAttemptId}
          onClose={() => setCertAttemptId(null)}
        />
      </div>
    );
  }

  const tier = getTierFromFee(contest.entryFeeInr);
  const feeColor =
    tier === 't10' ? 'text-[#34d399]' : tier === 't20' ? 'text-[#e879f9]' : 'text-[#fb7185]';
  const tierLabel =
    contest.entryFeeInr <= 30
      ? 'Silver Package'
      : contest.entryFeeInr <= 50
      ? 'Gold Package'
      : 'Diamond Package';
  const rounds = contest.roundsCount ?? 1;
  const qPerRound = contest.questionsPerRound ?? contest.questionCount ?? 5;
  const isApproved = Boolean(user && contest.isPaid);

  return (
    <div className="max-w-3xl mx-auto px-3.5 sm:px-6 py-6 space-y-5">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <button
          type="button"
          onClick={onBackToHome}
          className="stage-btn min-h-[40px] px-3.5 py-2 text-xs inline-flex items-center gap-1.5"
        >
          <ArrowLeft className="w-4 h-4 text-[#ffd45a]" />
          Back to Home
        </button>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onOpenCameraCheck}
            className="stage-btn min-h-[40px] px-3.5 py-2 text-xs inline-flex items-center gap-1.5"
          >
            <Camera className="w-4 h-4 text-[#ffd45a]" />
            Test Camera
          </button>

          {user ? (
            <div className="stage-3d-tile px-3 py-1.5 min-h-[40px] flex items-center gap-1.5 text-xs">
              <UserCheck className="w-4 h-4 text-[#4ade80] shrink-0" />
              <span className="font-bold text-white truncate max-w-[140px]">{user.name}</span>
            </div>
          ) : (
            <button
              type="button"
              onClick={onOpenAuth}
              className="stage-btn-gold min-h-[40px] px-4 py-2 text-xs"
            >
              Sign In
            </button>
          )}
        </div>
      </div>

      {/* Single Package Official Exam Entry Card */}
      <section data-tier={tier} className="stage-tier p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-xs font-mono text-[#ffd45a] uppercase">{tierLabel} · Official Exam Hall</p>
            <h1 className="stage-heading font-display text-2xl sm:text-3xl font-black text-white mt-0.5">
              {contest.title}
            </h1>
            <p className="text-xs sm:text-sm text-[#cbd5ff] mt-1">{contest.subtitle}</p>
          </div>
          <div className="text-right">
            <span className={`font-mono text-4xl font-black tabular-nums ${feeColor}`}>
              ₹{contest.entryFeeInr}
            </span>
            <p className="text-[11px] font-mono text-[#b9c3ff] tabular-nums mt-0.5">
              {rounds > 1 ? `${rounds}R × ${qPerRound}Q (${contest.questionCount} Qs)` : `${contest.questionCount || 5} Qs · L1 (100→10→1) · L2–3 (10→1) · L4 Prizes`} · {contest.durationMinutes}m
            </p>
          </div>
        </div>

        {/* Pool & Batch Progress */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div className="stage-subcard p-3.5 flex items-center justify-between gap-2 text-xs font-mono tabular-nums">
            <span className="text-[#b9c3ff]">Total Scholarship Pool</span>
            <span className="text-base font-black text-[#4ade80]">
              ₹{contest.prizePoolInr.toLocaleString('en-IN')}
            </span>
          </div>
          <div className="stage-subcard p-3.5 flex items-center justify-between gap-2 text-xs font-mono tabular-nums">
            <span className="text-[#b9c3ff]">Active Batch #{contest.activeBatchNumber ?? 1}</span>
            <span className="text-base font-black text-[#ffd45a]">
              {contest.activeBatchFilledCount ?? 0} / 100 Paid
            </span>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          {contest.prizeBreakdown.map((pt) => (
            <div key={pt.rankRange} className="bg-white/5 border border-white/10 rounded-xl px-3 py-2">
              <p className="text-[11px] font-bold text-white truncate">{pt.rankRange}</p>
              <p className="font-mono text-xs font-extrabold text-[#ffd45a] tabular-nums">
                ₹{pt.amountInr.toLocaleString('en-IN')}
              </p>
            </div>
          ))}
        </div>

        {onChangeLang && (
          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-white/10">
            <span className="text-xs font-bold text-[#ffd45a] shrink-0">{t.selectLang}:</span>
            <div className="flex flex-wrap gap-1.5">
              {(Object.keys(LANG_LABELS) as LangCode[]).map((code) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => {
                    primeMaleSpeech(code);
                    onChangeLang(code);
                  }}
                  className={`min-h-[34px] px-2.5 py-1 text-xs font-bold rounded-xl border transition-all ${
                    lang === code
                      ? 'stage-btn-gold'
                      : 'bg-white/10 border-[#f5c542]/40 text-white hover:bg-white/15'
                  }`}
                >
                  {LANG_LABELS[code]}
                </button>
              ))}
            </div>
          </div>
        )}

        {error && cameraErrorContestId !== contest._id && (
          <div className="p-3 rounded-xl bg-[#e03144]/25 border border-[#e03144] text-xs text-white font-semibold">
            {error}
          </div>
        )}

        {/* Strict Admin-Approval Gate vs Verified Launch */}
        <div className="pt-2 border-t border-white/10 space-y-3">
          {!isApproved ? (
            <div className="stage-subcard p-4 sm:p-5 space-y-3 border-[#f5c542]/50">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-[#f5c542]/20 border border-[#f5c542]/50 flex items-center justify-center shrink-0">
                  <Lock className="w-5 h-5 text-[#ffd45a]" />
                </div>
                <div className="space-y-1 min-w-0">
                  <h2 className="font-display text-base font-extrabold text-white">
                    {!user
                      ? 'Sign In & Complete UPI Payment First'
                      : contest.paymentStatus === 'pending_approval'
                      ? 'UTR Submitted — Waiting for Admin Approval'
                      : contest.paymentStatus === 'rejected'
                      ? 'Payment Rejected — Resubmit UTR'
                      : 'Admin Payment Approval Required'}
                  </h2>
                  <p className="text-xs text-[#cbd5ff] leading-relaxed">
                    {!user
                      ? `Pay ₹${contest.entryFeeInr} via UPI / QR and submit your UTR number. You can participate after Admin approves your payment.`
                      : contest.paymentStatus === 'pending_approval'
                      ? `Your UTR (${contest.latestPayment?.utrNumber ?? 'submitted'}) is under review by Admin. Once approved, this exam unlocks automatically.`
                      : contest.paymentStatus === 'rejected'
                      ? contest.latestPayment?.reviewNote ||
                        'Your previous UTR could not be verified. Open the payment page to submit a valid UTR.'
                      : (contest.attemptsCount ?? 0) > 0
                      ? `You completed ${contest.attemptsCount} exam ${contest.attemptsCount === 1 ? 'entry' : 'entries'} (Last Score: ${contest.userScore ?? 0} Marks). Complete a fresh ₹${contest.entryFeeInr} payment to enter again!`
                      : `Complete ₹${contest.entryFeeInr} payment via UPI QR and submit your UTR number for Admin verification before participating.`}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap gap-2.5">
                <button
                  type="button"
                  onClick={() => onRequirePayment(contest)}
                  className="stage-btn-gold flex-1 min-h-[46px] px-4 py-2.5 text-xs sm:text-sm inline-flex items-center justify-center gap-2"
                >
                  <Award className="w-4 h-4 shrink-0" />
                  <span>
                    {contest.paymentStatus === 'pending_approval'
                      ? 'View Payment / Approval Status'
                      : `Open ₹${contest.entryFeeInr} Payment Page (UPI & UTR)`}
                  </span>
                </button>
                {!user && (
                  <button
                    type="button"
                    onClick={onOpenAuth}
                    className="stage-btn min-h-[46px] px-4 py-2.5 text-xs font-bold"
                  >
                    Sign In
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#1faa59]/20 border border-[#4ade80]/70 text-xs font-mono font-bold text-[#4ade80] flex items-center justify-center gap-2">
                <ShieldCheck className="w-4 h-4 shrink-0" />
                <span>
                  {contest.isPromoterAccess || user?.isPromoter
                    ? '🎟 Promoter Pass Active · Free Entry to All Paid Exam Halls'
                    : `Admin Approved · Official ₹${contest.entryFeeInr} Exam Fee Active`}
                </span>
              </div>

              {contest.hasSubmitted ? (
                <div className="space-y-2.5">
                  <div className="min-h-[42px] px-3.5 py-2 rounded-xl bg-[#1faa59]/25 border border-[#4ade80] text-xs font-mono font-bold text-[#4ade80] flex items-center justify-center gap-1.5 tabular-nums">
                    <Award className="w-4 h-4 shrink-0" />
                    <span>
                      Level {contest.userLevel ?? 1} Completed · {contest.userScore} Marks
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => onViewLeaderboard(contest._id)}
                    className="stage-btn-gold w-full min-h-[46px] px-4 py-2.5 text-sm inline-flex items-center justify-center gap-2"
                  >
                    <Trophy className="w-4 h-4 shrink-0" />
                    <span>
                      View Batch Leaderboard ({contest.activeBatchFilledCount ?? 0}/100)
                    </span>
                  </button>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {contest.userQualifiedNextLevel && (
                    <div className="min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#1faa59]/25 border border-[#5dffa0] text-xs font-bold text-[#b9ffd2] flex items-center justify-center gap-2 text-center">
                      <span>
                        🏆 Level {contest.userLevel ?? 1} Champion (#1)!{' '}
                        {(contest.userLevel ?? 1) >= 3
                          ? 'Level 4 Grand Finale (Top 10 Rank Prizes)'
                          : `Level ${(contest.userLevel ?? 1) + 1}`}{' '}
                        is unlocked for your account.
                      </span>
                    </div>
                  )}
                  <button
                    type="button"
                    disabled={loadingId === contest._id || contest.status === 'upcoming'}
                    onClick={() => enterBatchLobby(contest, true)}
                    className="stage-btn-gold w-full min-h-[48px] px-4 py-3 text-sm inline-flex items-center justify-center gap-2 disabled:opacity-50"
                  >
                    <Camera className="w-4 h-4 shrink-0" />
                    <span>
                      {contest.status === 'upcoming'
                        ? 'Exam Opens Soon'
                        : loadingId === contest._id
                        ? 'Opening Proctored Batch Lobby...'
                        : contest.userQualifiedNextLevel
                        ? (contest.userLevel ?? 1) >= 3
                          ? 'Enter Level 4 Grand Finale Exam (Camera)'
                          : `Enter Level ${(contest.userLevel ?? 1) + 1} Next-Round Exam (Camera)`
                        : 'Enter Paid 5-Question Exam (Camera)'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onViewLeaderboard(contest._id)}
                    className="stage-btn w-full min-h-[42px] px-4 py-2 text-xs inline-flex items-center justify-center gap-1.5"
                  >
                    <Trophy className="w-3.5 h-3.5 text-[#ffd45a] shrink-0" />
                    <span>
                      View Batch Leaderboard ({contest.activeBatchFilledCount ?? 0}/100)
                    </span>
                  </button>
                </div>
              )}

              {cameraErrorContestId === contest._id && error && (
                <div
                  role="alert"
                  className="p-3.5 rounded-xl bg-[#e03144]/30 border border-[#ff7b8a] text-xs text-white space-y-2"
                >
                  <p className="font-bold leading-snug">{error}</p>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={loadingId === contest._id}
                      onClick={() => enterBatchLobby(contest, true)}
                      className="stage-btn-gold min-h-[38px] px-3 py-1.5 text-xs"
                    >
                      Retry Front Camera
                    </button>
                    {isInsideIframe() && typeof window !== 'undefined' && (
                      <a
                        href={window.location.href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/15 border border-[#ffd45a]/70 text-[#ffd45a] font-bold"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        Open in New Tab
                      </a>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
