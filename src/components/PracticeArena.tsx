import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Award, ChevronDown, GraduationCap, Infinity as InfinityIcon, RotateCcw, Zap } from 'lucide-react';
import refGlobeImg from '../assets/images/ref_globe.png';
import refFlagHiImg from '../assets/images/ref_flag_hi.png';
import refFlagEnImg from '../assets/images/ref_flag_en.png';
import refFlagBnImg from '../assets/images/ref_flag_bn.png';
import refFlagAsImg from '../assets/images/ref_flag_as.png';
import refBookBulbImg from '../assets/images/ref_book_bulb.png';
import refFeatPracticeImg from '../assets/images/ref_feat_practice.png';
import refStatQuestionsImg from '../assets/images/ref_stat_questions.png';
import refStatFairImg from '../assets/images/ref_stat_fair.png';
import refTrophy1Img from '../assets/images/ref_trophy_1.png';
import { formatAcademicSubjectKey, type AcademicSelection } from '../lib/academicCatalog';
import { api } from '../lib/api';
import { LANG_LABELS, STAGE_I18N, type LangCode } from '../lib/i18n';
import { DigitalCertificateModal } from './CredentialModals';
import { QuizStagePaper, type SideSpeedCard } from './QuizStagePaper';
import type { QuizQuestion, QuizResult, UserProfile } from '../types';

export interface AcademicLaunchRequest {
  selection: AcademicSelection;
  difficulty: string;
  questionCount: number | 'unlimited';
  nonce: number;
}

interface PracticeArenaProps {
  user: UserProfile | null;
  lang: LangCode;
  selectedState?: string;
  academicLaunch?: AcademicLaunchRequest | null;
  onOpenAcademic: () => void;
  onChangeLang?: (lang: LangCode) => void;
  onOpenAuth: () => void;
  onPracticeCompleted: () => void;
  onStageModeChange: (active: boolean, tier?: 't0' | 't10' | 't20' | 't50') => void;
  onViewLeaderboard: () => void;
}

const FEATURED_LANGS: Array<{ code: LangCode; label: string; flag: string }> = [
  { code: 'hi', label: 'हिंदी', flag: refFlagHiImg },
  { code: 'en', label: 'English', flag: refFlagEnImg },
  { code: 'bn', label: 'বাংলা', flag: refFlagBnImg },
  { code: 'as', label: 'অসমীয়া', flag: refFlagAsImg },
];

const SUBJECTS = [
  'all',
  'Quantitative Aptitude',
  'Computer Science & AI',
  'Logical Reasoning',
  'General Science',
];
const DIFFICULTIES = ['all', 'beginner', 'intermediate', 'advanced'];
const QUESTION_SEC = 30;
const UNLIMITED_BATCH_SIZE = 15;

export function PracticeArena({
  user,
  lang,
  selectedState = '',
  academicLaunch = null,
  onOpenAcademic,
  onChangeLang,
  onOpenAuth,
  onPracticeCompleted,
  onStageModeChange,
  onViewLeaderboard,
}: PracticeArenaProps) {
  const t = STAGE_I18N[lang];
  const [subject, setSubject] = useState('all');
  const [activeAcademic, setActiveAcademic] = useState<AcademicSelection | null>(null);
  const [difficulty, setDifficulty] = useState('all');
  const [questionCount, setQuestionCount] = useState<number | 'unlimited'>('unlimited');
  const [moreLangOpen, setMoreLangOpen] = useState(false);

  const [stage, setStage] = useState<'setup' | 'active' | 'review'>('setup');
  const [questions, setQuestions] = useState<QuizQuestion[]>([]);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [maxVisitedIdx, setMaxVisitedIdx] = useState(0);
  const [slotSelections, setSlotSelections] = useState<Record<number, number>>({});

  const [questionRemainSec, setQuestionRemainSec] = useState(QUESTION_SEC);
  const [anchorPhase, setAnchorPhase] = useState<'answering' | 'revealing'>('answering');
  const [revealResult, setRevealResult] = useState<{
    questionId: string;
    isCorrect: boolean;
    correctOptionIndex: number;
    explanation: string;
  } | null>(null);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [questionStartTs, setQuestionStartTs] = useState(Date.now());
  const [slotTimeSpent, setSlotTimeSpent] = useState<Record<number, number>>({});
  const [sideCards, setSideCards] = useState<SideSpeedCard[]>([]);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<QuizResult | null>(null);
  const [certAttemptId, setCertAttemptId] = useState<string | null>(null);
  const [questionsLang, setQuestionsLang] = useState<LangCode>(lang);
  const autoFinishTriggeredRef = useRef(false);
  const fetchingBatchRef = useRef(false);
  const fetchingBatchPromiseRef = useRef<Promise<QuizQuestion[]> | null>(null);
  const revealInFlightRef = useRef(false);
  const revealAdvanceTimerRef = useRef<number | null>(null);
  const questionsRef = useRef<QuizQuestion[]>([]);
  questionsRef.current = questions;

  const isUnlimited = questionCount === 'unlimited';

  useEffect(() => {
    onStageModeChange(stage === 'active', 't0');
    return () => {
      onStageModeChange(false);
    };
  }, [stage, onStageModeChange]);

  useEffect(() => {
    return () => {
      if (revealAdvanceTimerRef.current) window.clearTimeout(revealAdvanceTimerRef.current);
    };
  }, []);

  // Re-translate active questions smoothly if scholar changes language mid-quiz
  const loadedLangRef = useRef<LangCode>(lang);
  useEffect(() => {
    if (stage !== 'active' || questionsRef.current.length === 0) {
      loadedLangRef.current = lang;
      setQuestionsLang(lang);
      return;
    }
    if (loadedLangRef.current === lang) return;
    loadedLangRef.current = lang;
    let cancelled = false;
    const ids = Array.from(new Set(questionsRef.current.map((q) => q._id)));
    void api.questions
      .translate(ids, lang)
      .then((res) => {
        if (cancelled) return;
        const byId = new Map(res.questions.map((tQ) => [tQ._id, tQ]));
        setQuestions((prev) =>
          prev.map((q) => {
            const tr = byId.get(q._id);
            return tr ? { ...q, prompt: tr.prompt, options: tr.options } : q;
          })
        );
        setQuestionsLang(lang);
      })
      .catch(() => {
        if (!cancelled) setQuestionsLang(lang);
      });
    return () => {
      cancelled = true;
    };
  }, [lang, stage]);

  const fetchMoreUnlimitedQuestions = useCallback(async (): Promise<QuizQuestion[]> => {
    if (fetchingBatchPromiseRef.current) return fetchingBatchPromiseRef.current;
    fetchingBatchRef.current = true;
    const p = (async () => {
      try {
        const recentIds = questionsRef.current.slice(-45).map((q) => q._id);
        let data = await api.practice.start({
          subject,
          difficulty,
          count: UNLIMITED_BATCH_SIZE,
          excludeIds: recentIds,
          lang,
          ...(activeAcademic
            ? {
                academic: {
                  classLevel: activeAcademic.classLevel,
                  board: activeAcademic.board,
                  subject: activeAcademic.subject,
                },
              }
            : {}),
        });
        if (data.questions.length === 0) {
          data = await api.practice.start({
            subject,
            difficulty,
            count: UNLIMITED_BATCH_SIZE,
            lang,
            ...(activeAcademic
              ? {
                  academic: {
                    classLevel: activeAcademic.classLevel,
                    board: activeAcademic.board,
                    subject: activeAcademic.subject,
                  },
                }
              : {}),
          });
        }
        if (data.questions.length > 0) {
          setQuestions((prev) => [...prev, ...data.questions]);
        }
        return data.questions;
      } catch {
        return [];
      } finally {
        fetchingBatchRef.current = false;
        fetchingBatchPromiseRef.current = null;
      }
    })();
    fetchingBatchPromiseRef.current = p;
    return p;
  }, [subject, difficulty, lang, activeAcademic]);

  // Pre-fetch next batch in background whenever user approaches the end of buffered questions
  useEffect(() => {
    if (stage !== 'active' || !isUnlimited || questions.length === 0) return;
    if (questions.length - currentIdx <= 5) {
      void fetchMoreUnlimitedQuestions();
    }
  }, [stage, isUnlimited, currentIdx, questions.length, fetchMoreUnlimitedQuestions]);

  useEffect(() => {
    if (stage !== 'active' || anchorPhase !== 'answering') return;
    const id = window.setInterval(() => {
      setElapsedSec((s) => s + 1);
      setQuestionRemainSec((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => window.clearInterval(id);
  }, [stage, anchorPhase]);

  // Post-timer Green/Red reveal -> hold 2.6s -> auto-advance to next question (exact ₹25 anchor flow)
  useEffect(() => {
    if (stage !== 'active' || loading || questions.length === 0) return;
    if (anchorPhase !== 'answering' || questionRemainSec > 0) return;
    if (revealInFlightRef.current) return;

    const currentQ = questions[currentIdx];
    if (!currentQ) return;

    revealInFlightRef.current = true;
    setAnchorPhase('revealing');
    recordSlotTime(currentIdx);

    const picked = slotSelections[currentIdx] ?? null;
    const shouldEndPractice = !isUnlimited && currentIdx >= questions.length - 1;
    let revealWindowClosed = false;

    if (revealAdvanceTimerRef.current) {
      window.clearTimeout(revealAdvanceTimerRef.current);
    }

    // Start guaranteed 2.6s auto-advance timer immediately so network lag never stalls next question
    revealAdvanceTimerRef.current = window.setTimeout(() => {
      revealWindowClosed = true;
      revealInFlightRef.current = false;
      setRevealResult(null);
      if (shouldEndPractice) {
        if (!autoFinishTriggeredRef.current) {
          autoFinishTriggeredRef.current = true;
          void finishPractice();
        }
      } else {
        void goToNextQuestion();
      }
    }, 2600);

    void api.practice
      .checkQuestion({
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
  }, [questionRemainSec, stage, anchorPhase, loading, currentIdx, questions.length, isUnlimited, slotSelections, lang]);

  function recordSlotTime(slotIdx: number) {
    const spent = Math.max(1, Math.round((Date.now() - questionStartTs) / 1000));
    setSlotTimeSpent((prev) => ({ ...prev, [slotIdx]: (prev[slotIdx] || 0) + spent }));
    setQuestionStartTs(Date.now());
  }

  async function loadSideCards() {
    try {
      const lb = await api.contests.globalLeaderboard();
      setSideCards(
        lb.leaders.slice(0, 10).map((l, idx) => ({
          rank: l.rank,
          name: l.name,
          institution: l.institution || 'Scholar',
          timeSec: Number((2.15 + idx * 0.62).toFixed(3)),
        }))
      );
    } catch {
      // ignore optional side feed fetch error
    }
  }

  async function launchPracticeSession(overrides?: {
    nextSubject?: string;
    nextAcademic?: AcademicSelection | null;
    nextDifficulty?: string;
    nextQuestionCount?: number | 'unlimited';
  }) {
    const useSubject = overrides?.nextSubject ?? subject;
    const useAcademic = overrides?.nextAcademic !== undefined ? overrides.nextAcademic : activeAcademic;
    const useDifficulty = overrides?.nextDifficulty ?? difficulty;
    const useCount = overrides?.nextQuestionCount ?? questionCount;
    const useUnlimited = useCount === 'unlimited';

    setError('');
    setLoading(true);
    if (revealAdvanceTimerRef.current) window.clearTimeout(revealAdvanceTimerRef.current);
    revealInFlightRef.current = false;

    try {
      const initialCount = useUnlimited ? UNLIMITED_BATCH_SIZE : useCount;
      const [data] = await Promise.all([
        api.practice.start({
          subject: useSubject,
          difficulty: useDifficulty,
          count: initialCount,
          lang,
          ...(useAcademic
            ? {
                academic: {
                  classLevel: useAcademic.classLevel,
                  board: useAcademic.board,
                  subject: useAcademic.subject,
                },
              }
            : {}),
        }),
        loadSideCards(),
      ]);
      if (data.questions.length === 0) {
        setError('No practice questions matched this filter. Try Mixed difficulty or another subject.');
        return;
      }
      loadedLangRef.current = lang;
      setQuestionsLang(lang);
      setQuestions(data.questions);
      setCurrentIdx(0);
      setMaxVisitedIdx(0);
      setSlotSelections({});
      setElapsedSec(0);
      setQuestionRemainSec(QUESTION_SEC);
      setAnchorPhase('answering');
      setRevealResult(null);
      setSlotTimeSpent({});
      setQuestionStartTs(Date.now());
      setResult(null);
      autoFinishTriggeredRef.current = false;
      setStage('active');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to start practice quiz');
    } finally {
      setLoading(false);
    }
  }

  async function startPractice() {
    await launchPracticeSession();
  }

  const lastLaunchNonceRef = useRef<number | null>(null);
  useEffect(() => {
    if (!academicLaunch || academicLaunch.nonce === lastLaunchNonceRef.current) return;
    lastLaunchNonceRef.current = academicLaunch.nonce;
    const formattedKey = formatAcademicSubjectKey(
      academicLaunch.selection.classLevel,
      academicLaunch.selection.boardLabel,
      academicLaunch.selection.subject
    );
    setActiveAcademic(academicLaunch.selection);
    setSubject(formattedKey);
    setDifficulty(academicLaunch.difficulty);
    setQuestionCount(academicLaunch.questionCount);
    void launchPracticeSession({
      nextSubject: formattedKey,
      nextAcademic: academicLaunch.selection,
      nextDifficulty: academicLaunch.difficulty,
      nextQuestionCount: academicLaunch.questionCount,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [academicLaunch?.nonce]);

  function selectPracticeOption(_qId: string, optionIdx: number) {
    if (anchorPhase !== 'answering' || slotSelections[currentIdx] !== undefined) return;
    setSlotSelections((prev) => ({ ...prev, [currentIdx]: optionIdx }));
    recordSlotTime(currentIdx);
  }

  function goToQuestion(nextIdx: number) {
    if (nextIdx < 0 || nextIdx >= questions.length) return;
    if (revealAdvanceTimerRef.current) {
      window.clearTimeout(revealAdvanceTimerRef.current);
      revealAdvanceTimerRef.current = null;
    }
    revealInFlightRef.current = false;
    recordSlotTime(currentIdx);
    setCurrentIdx(nextIdx);
    setMaxVisitedIdx((m) => Math.max(m, nextIdx));
    setQuestionRemainSec(QUESTION_SEC);
    setAnchorPhase('answering');
    setQuestionStartTs(Date.now());
    setRevealResult(null);
  }

  async function goToNextQuestion() {
    const nextIdx = currentIdx + 1;
    if (nextIdx < questionsRef.current.length) {
      setCurrentIdx(nextIdx);
      setMaxVisitedIdx((m) => Math.max(m, nextIdx));
      setQuestionRemainSec(QUESTION_SEC);
      setAnchorPhase('answering');
      setQuestionStartTs(Date.now());
      return;
    }
    if (isUnlimited) {
      setLoading(true);
      const added = await fetchMoreUnlimitedQuestions();
      setLoading(false);
      if (added.length > 0) {
        setCurrentIdx(nextIdx);
        setMaxVisitedIdx((m) => Math.max(m, nextIdx));
        setQuestionRemainSec(QUESTION_SEC);
        setAnchorPhase('answering');
        setQuestionStartTs(Date.now());
      }
    }
  }

  async function finishPractice() {
    if (revealAdvanceTimerRef.current) window.clearTimeout(revealAdvanceTimerRef.current);
    revealInFlightRef.current = false;
    recordSlotTime(currentIdx);
    setLoading(true);
    setError('');
    try {
      const targetQuestions = isUnlimited
        ? questions.slice(0, Math.min(questions.length, maxVisitedIdx + 1))
        : questions;

      const answers = targetQuestions.map((q, idx) => ({
        questionId: q._id,
        selectedOptionIndex: slotSelections[idx] ?? null,
        timeSpentSec: slotTimeSpent[idx] || Math.max(4, Math.round(elapsedSec / Math.max(1, targetQuestions.length))),
      }));

      const res = await api.practice.submit({
        subject: subject === 'all' ? 'Mixed Practice' : subject,
        answers,
        totalTimeSec: Math.max(1, elapsedSec),
        lang,
      });
      setRevealResult(null);
      setResult(res);
      setStage('review');
      onPracticeCompleted();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Submission failed');
    } finally {
      setLoading(false);
    }
  }

  // Map per-slot selections to question IDs for the currently visible window + active question
  const visibleSelections = useMemo(() => {
    const map: Record<string, number> = {};
    const windowStart = isUnlimited ? Math.floor(currentIdx / 5) * 5 : 0;
    const windowEnd = isUnlimited ? Math.min(questions.length, windowStart + 5) : questions.length;
    for (let i = windowStart; i < windowEnd; i++) {
      const q = questions[i];
      if (q && slotSelections[i] !== undefined) {
        map[q._id] = slotSelections[i];
      }
    }
    const activeQ = questions[currentIdx];
    if (activeQ) {
      if (slotSelections[currentIdx] !== undefined) {
        map[activeQ._id] = slotSelections[currentIdx];
      } else {
        delete map[activeQ._id];
      }
    }
    return map;
  }, [questions, currentIdx, slotSelections, isUnlimited]);

  if (stage === 'active' && questions[currentIdx]) {
    return (
      <QuizStagePaper
        tier="t0"
        title={activeAcademic ? subject : 'Free Practice'}
        lang={lang}
        onChangeLang={onChangeLang}
        questions={questions}
        currentIdx={currentIdx}
        selections={visibleSelections}
        timerDisplay={questionRemainSec}
        timerProgressPct={(questionRemainSec / QUESTION_SEC) * 100}
        timerLow={questionRemainSec <= 8 && anchorPhase === 'answering'}
        cameraRequired={false}
        cameraStream={null}
        onCameraRestored={() => {}}
        sideCards={sideCards}
        participantName={user?.name || 'You'}
        participantState={user?.state || selectedState || user?.institution || 'India'}
        marksLabel="+4 / 0"
        error={error}
        isPracticeMode
        isUnlimited={isUnlimited}
        translatingLang={questionsLang !== lang}
        anchorPhase={anchorPhase}
        revealedInfo={revealResult}
        lockSelectionOnPick
        onSelectOption={selectPracticeOption}
        onGoToQuestion={goToQuestion}
        onFinish={() => void finishPractice()}
        onExit={() => {
          if (revealAdvanceTimerRef.current) window.clearTimeout(revealAdvanceTimerRef.current);
          revealInFlightRef.current = false;
          setRevealResult(null);
          setStage('setup');
        }}
        submitting={loading}
      />
    );
  }

  if (stage === 'review' && result) {
    return (
      <div className="font-poppins max-w-[540px] sm:max-w-3xl mx-auto px-2 sm:px-4 pt-1 pb-6 space-y-3 sm:space-y-4">
        <section className="ibs-ref-card ibs-ref-card-1 p-4 sm:p-6 text-center space-y-3.5">
          <div className="flex flex-col items-center gap-2">
            <img
              src={refTrophy1Img}
              alt="Practice Trophy"
              referrerPolicy="no-referrer"
              className="h-14 sm:h-16 w-auto object-contain trophy-pop"
            />
            <h1 className="text-xl sm:text-3xl font-extrabold text-white tracking-tight">
              {t.resultTitle}
            </h1>
            <p className="text-xs sm:text-sm font-medium text-[#b9d6ff]">
              {subject === 'all' ? 'All Subjects' : subject} · {LANG_LABELS[lang]}
            </p>
          </div>

          <div className="grid grid-cols-3 gap-2 sm:gap-3">
            <div className="ibs-ref-winbox border-[#2d9bff] p-2.5 sm:p-3">
              <p className="text-[10px] sm:text-xs font-semibold text-[#9fc5ff]">Correct</p>
              <p className="text-lg sm:text-2xl font-extrabold text-white tabular-nums mt-0.5">
                {result.correctCount} / {result.breakdown.length}
              </p>
            </div>
            <div className="ibs-ref-winbox border-[#a855f7] p-2.5 sm:p-3">
              <p className="text-[10px] sm:text-xs font-semibold text-[#deb8ff]">Accuracy</p>
              <p className="text-lg sm:text-2xl font-extrabold text-[#fff3c4] tabular-nums mt-0.5">
                {result.accuracy}%
              </p>
            </div>
            <div className="ibs-ref-winbox border-[#f59e0b] p-2.5 sm:p-3">
              <p className="text-[10px] sm:text-xs font-semibold text-[#ffd88a]">XP &amp; Time</p>
              <p className="text-sm sm:text-lg font-extrabold text-[#4ade80] tabular-nums mt-1">
                +{result.xpEarned} XP · {result.timeTakenSec}s
              </p>
            </div>
          </div>

          <div className="grid grid-cols-4 sm:grid-cols-6 gap-1.5 sm:gap-2 pt-1">
            {result.breakdown.map((item, idx) => (
              <div
                key={`${idx}-${item.questionId}`}
                className={`rounded-xl border px-2 py-1.5 text-center ${
                  item.isCorrect
                    ? 'bg-[#1faa59]/25 border-[#4ade80] text-white'
                    : 'bg-[#e03144]/22 border-[#ff7b8a] text-white'
                }`}
              >
                <span className="block text-[10px] font-semibold text-white/80">Q{idx + 1}</span>
                <strong className="text-xs font-bold tabular-nums">
                  {item.isCorrect ? `${item.timeSpentSec}s` : '✕'}
                </strong>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
            <button
              type="button"
              onClick={() => setStage('setup')}
              className="ibs-ref-practice-btn min-h-[46px] px-4 py-2.5 text-xs sm:text-sm font-bold text-white inline-flex items-center justify-center gap-2 whitespace-nowrap"
            >
              <RotateCcw className="w-4 h-4 shrink-0" />
              <span>Practice Another Round</span>
            </button>
            <button
              type="button"
              onClick={onViewLeaderboard}
              className="ibs-ref-join-3 min-h-[46px] rounded-full px-4 py-2.5 text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap hover:brightness-105 transition-all"
            >
              <span>{t.viewLb}</span>
              <span aria-hidden="true">→</span>
            </button>
          </div>

          {result.attemptId && (
            <button
              type="button"
              onClick={() => setCertAttemptId(result.attemptId)}
              className="stage-btn w-full min-h-[44px] px-4 py-2 text-xs sm:text-sm font-bold text-[#ffd34d] inline-flex items-center justify-center gap-2 whitespace-nowrap"
            >
              <Award className="w-4 h-4 shrink-0" />
              <span>Download QR-Verified Practice Certificate</span>
            </button>
          )}
        </section>

        <DigitalCertificateModal
          attemptId={certAttemptId}
          onClose={() => setCertAttemptId(null)}
        />

        <section className="ibs-ref-bar p-3.5 sm:p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base sm:text-lg font-extrabold text-white">Answer Explanations</h2>
            <span className="text-xs font-semibold text-[#9fc5ff] tabular-nums">
              {result.score}/{result.maxScore} Marks
            </span>
          </div>
          <div className="space-y-3">
            {result.breakdown.map((item, idx) => (
              <div
                key={`${idx}-${item.questionId}`}
                className="ibs-ref-winbox border-[#3b4fd8] p-3.5 sm:p-4 space-y-2.5"
              >
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="text-[#9fc5ff] font-semibold">
                    Q{idx + 1} · {item.subject}
                  </span>
                  <span
                    className={
                      item.selectedOptionIndex === null
                        ? 'text-[#ffd45a] font-bold'
                        : item.isCorrect
                        ? 'text-[#4ade80] font-bold'
                        : 'text-[#ff7b8a] font-bold'
                    }
                  >
                    {item.selectedOptionIndex === null
                      ? 'Skipped · 0 Marks'
                      : item.isCorrect
                      ? `Correct · +${item.marksAwarded} Marks`
                      : 'Wrong · 0 Marks'}
                  </span>
                </div>
                <p className="text-sm font-bold text-white leading-snug">{item.prompt}</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {item.options.map((optText, optIdx) => {
                    const isCorrectOpt = optIdx === item.correctOptionIndex;
                    const isSelectedWrong =
                      item.selectedOptionIndex === optIdx && optIdx !== item.correctOptionIndex;
                    const isSelectedRight =
                      item.selectedOptionIndex === optIdx && optIdx === item.correctOptionIndex;

                    const optionStyle = isCorrectOpt
                      ? 'bg-[#1faa59]/25 border-[#4ade80] text-white'
                      : isSelectedWrong
                      ? 'bg-[#e03144]/25 border-[#ff7b8a] text-white'
                      : 'bg-[#101a6a]/70 border-[#3b4fd8]/60 text-[#d8e3ff]';

                    return (
                      <div
                        key={optIdx}
                        className={`rounded-xl border px-3 py-2 text-xs flex items-center justify-between gap-2 ${optionStyle}`}
                      >
                        <span className="font-semibold leading-snug">
                          <strong className="mr-1.5 text-[#ffd45a]">
                            {String.fromCharCode(65 + optIdx)}.
                          </strong>
                          {optText}
                        </span>
                        {isSelectedRight ? (
                          <span className="shrink-0 text-[10px] font-bold text-[#4ade80]">✓ You</span>
                        ) : isCorrectOpt ? (
                          <span className="shrink-0 text-[10px] font-bold text-[#4ade80]">✓ Correct</span>
                        ) : isSelectedWrong ? (
                          <span className="shrink-0 text-[10px] font-bold text-[#ff7b8a]">✕ You</span>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
                <p className="text-xs text-[#b9c3ff] leading-relaxed">{item.explanation}</p>
              </div>
            ))}
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="font-poppins max-w-[540px] sm:max-w-3xl mx-auto px-2 sm:px-4 pt-1 pb-5 space-y-2.5 sm:space-y-3.5">
      {/* 1. Home-Matched Language Pill Strip */}
      {onChangeLang && (
        <section className="relative z-20">
          <div className="flex items-center justify-between gap-1 sm:gap-1.5 overflow-x-auto py-0.5">
            <button
              type="button"
              onClick={() => setMoreLangOpen((o) => !o)}
              className="ibs-ref-pill min-h-[32px] sm:min-h-[38px] px-2.5 sm:px-3.5 py-1 inline-flex items-center gap-1.5 text-[10px] sm:text-xs font-semibold text-white whitespace-nowrap shrink-0"
            >
              <img
                src={refGlobeImg}
                alt=""
                aria-hidden="true"
                referrerPolicy="no-referrer"
                className="w-4 h-3.5 sm:w-5 sm:h-4 object-contain shrink-0"
              />
              <span>Language / भाषा चुनें</span>
              <ChevronDown className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-white shrink-0" />
            </button>

            {FEATURED_LANGS.map((item) => {
              const active = lang === item.code;
              return (
                <button
                  key={item.code}
                  type="button"
                  onClick={() => onChangeLang(item.code)}
                  className={`${
                    active ? 'ibs-ref-pill-gold' : 'ibs-ref-pill'
                  } min-h-[32px] sm:min-h-[38px] px-2 sm:px-3 py-1 inline-flex items-center gap-1 sm:gap-1.5 text-[10px] sm:text-xs font-semibold text-white whitespace-nowrap shrink-0`}
                >
                  <img
                    src={item.flag}
                    alt=""
                    aria-hidden="true"
                    referrerPolicy="no-referrer"
                    className="w-4 h-3 sm:w-5 sm:h-3.5 object-contain shrink-0"
                  />
                  <span>{item.label}</span>
                </button>
              );
            })}

            <button
              type="button"
              onClick={() => setMoreLangOpen((o) => !o)}
              className="ibs-ref-pill min-h-[32px] sm:min-h-[38px] px-2.5 sm:px-3 py-1 inline-flex items-center gap-0.5 text-[10px] sm:text-xs font-semibold text-white whitespace-nowrap shrink-0"
            >
              <span>More</span>
              <ChevronDown className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-white shrink-0" />
            </button>
          </div>

          {moreLangOpen && (
            <div className="mt-2 ibs-ref-bar p-3 flex flex-wrap items-center gap-1.5">
              <span className="text-xs font-bold text-[#ffd84a] mr-1">
                {t.selectLang}:
              </span>
              {(Object.keys(LANG_LABELS) as LangCode[]).map((code) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => {
                    onChangeLang(code);
                    setMoreLangOpen(false);
                  }}
                  className={`${
                    lang === code ? 'ibs-ref-pill-gold' : 'ibs-ref-pill'
                  } px-2.5 py-1 text-xs font-semibold text-white whitespace-nowrap`}
                >
                  {LANG_LABELS[code]}
                </button>
              ))}
            </div>
          )}
        </section>
      )}

      {/* 2. Home-Matched Cosmic Royal Blue Practice Hero Header */}
      <section className="ibs-ref-card ibs-ref-card-1 p-3.5 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3 sm:gap-4 min-w-0">
          <img
            src={refBookBulbImg}
            alt="Free Practice Book"
            referrerPolicy="no-referrer"
            className="w-[62px] h-[44px] sm:w-[88px] sm:h-[60px] object-contain shrink-0"
          />
          <div className="min-w-0">
            <p className="text-[11px] sm:text-xs font-semibold text-[#7dd3fc] tracking-wide">
              Free ₹0 Entry · No Camera · Unlimited Questions
            </p>
            <h1 className="text-xl sm:text-3xl font-extrabold text-white leading-tight text-balance">
              Free <span className="italic text-[#ffd84a]">Practice</span> Arena
            </h1>
            <p className="text-[11px] sm:text-xs text-[#dce6ff] mt-0.5 leading-snug">
              {user
                ? 'Your practice XP and accuracy sync automatically to Analytics.'
                : 'Practice freely anytime without camera — sign in to save XP.'}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-1.5 sm:gap-2 shrink-0">
          <div className="ibs-ref-winbox border-[#2d9bff] px-2.5 py-1.5 text-center">
            <p className="text-[10px] font-semibold text-[#9fc5ff]">Timer</p>
            <p className="text-xs sm:text-sm font-extrabold text-white tabular-nums">30s / Q</p>
          </div>
          <div className="ibs-ref-winbox border-[#a855f7] px-2.5 py-1.5 text-center">
            <p className="text-[10px] font-semibold text-[#deb8ff]">Marking</p>
            <p className="text-xs sm:text-sm font-extrabold text-white tabular-nums">+4 / 0</p>
          </div>
          <div className="ibs-ref-winbox border-[#f59e0b] px-2.5 py-1.5 text-center">
            <p className="text-[10px] font-semibold text-[#ffd88a]">Fee</p>
            <p className="text-xs sm:text-sm font-extrabold text-[#ffd84a] tabular-nums">₹0 Free</p>
          </div>
        </div>
      </section>

      {/* Sign-in Strip if Guest */}
      {!user && (
        <section className="ibs-ref-bar px-3 sm:px-4 py-2 sm:py-2.5 flex items-center justify-between gap-2.5">
          <div className="flex items-center gap-2 min-w-0">
            <img
              src={refStatFairImg}
              alt=""
              aria-hidden="true"
              referrerPolicy="no-referrer"
              className="w-6 h-6 sm:w-7 sm:h-7 object-contain shrink-0"
            />
            <p className="text-[11px] sm:text-xs font-semibold text-white truncate">
              Sign in to save practice XP, streaks, and rank progress.
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenAuth}
            className="ibs-ref-join-1 min-h-[34px] sm:min-h-[38px] rounded-full px-3 sm:px-4 py-1 text-[11px] sm:text-xs font-bold inline-flex items-center gap-1 whitespace-nowrap shrink-0 hover:brightness-105 transition-all"
          >
            <span>Sign In</span>
            <span aria-hidden="true">→</span>
          </button>
        </section>
      )}

      {/* 3. Subject Selector Card (Electric Blue Theme — matches Contest 1) */}
      <section className="ibs-ref-card ibs-ref-card-1 p-3.5 sm:p-4 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <img
              src={refStatQuestionsImg}
              alt=""
              aria-hidden="true"
              referrerPolicy="no-referrer"
              className="w-5 h-6 object-contain shrink-0"
            />
            <h2 className="text-xs sm:text-sm font-extrabold text-white">
              1. Choose Subject
            </h2>
          </div>
          <span className="text-[11px] font-semibold text-[#7dd3fc] whitespace-nowrap">
            {subject === 'all' ? 'All Subjects' : subject}
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
          {SUBJECTS.map((sub) => {
            const active = !activeAcademic && subject === sub;
            return (
              <button
                key={sub}
                type="button"
                onClick={() => {
                  setActiveAcademic(null);
                  setSubject(sub);
                }}
                className={`min-h-[44px] px-3 py-2 text-xs font-bold rounded-2xl border-2 transition-all whitespace-nowrap truncate ${
                  active
                    ? 'ibs-ref-join-1 border-white shadow-[0_0_16px_rgba(45,155,255,0.65)]'
                    : 'bg-[#0a0538] border-[#2d9bff]/55 text-white hover:border-[#7dd3fc] hover:bg-[#101c6e]'
                }`}
              >
                {sub === 'all' ? 'All Subjects' : sub}
              </button>
            );
          })}

          <button
            type="button"
            onClick={onOpenAcademic}
            className={`min-h-[44px] px-3 py-2 text-xs font-extrabold rounded-2xl border-2 transition-all inline-flex items-center justify-center gap-1.5 whitespace-nowrap ${
              activeAcademic
                ? 'ibs-ref-join-3 border-white shadow-[0_0_16px_rgba(245,158,11,0.75)]'
                : 'bg-gradient-to-b from-[#f59e0b]/25 to-[#b45309]/25 border-[#ffd84a] text-[#ffd84a] hover:brightness-115'
            }`}
          >
            <GraduationCap className="w-4 h-4 shrink-0" />
            <span>Academic (5–12) →</span>
          </button>
        </div>

        {activeAcademic && (
          <div className="ibs-ref-winbox border-[#f59e0b] px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-[#fff3c4] font-semibold truncate">
              Active Syllabus:{' '}
              <strong className="text-[#ffd84a]">
                Class {activeAcademic.classLevel} · {activeAcademic.boardLabel} · {activeAcademic.subject}
              </strong>
            </span>
            <button
              type="button"
              onClick={onOpenAcademic}
              className="ibs-ref-pill px-2.5 py-1 text-[11px] font-bold text-[#ffd84a] hover:brightness-110 whitespace-nowrap"
            >
              Change Class / Board →
            </button>
          </div>
        )}
      </section>

      {/* 4. Difficulty (Violet Theme — Contest 2) + Questions (Gold Theme — Contest 3) */}
      <section className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:gap-3.5">
        {/* Difficulty Card */}
        <div className="ibs-ref-card ibs-ref-card-2 p-3.5 sm:p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-xs sm:text-sm font-extrabold text-white">
              2. Difficulty Level
            </h2>
            <span className="text-[11px] font-semibold text-[#e9d5ff] capitalize whitespace-nowrap">
              {difficulty === 'all' ? 'Mixed' : difficulty}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2">
            {DIFFICULTIES.map((lvl) => {
              const active = difficulty === lvl;
              return (
                <button
                  key={lvl}
                  type="button"
                  onClick={() => setDifficulty(lvl)}
                  className={`min-h-[44px] px-2.5 py-2 text-xs font-bold rounded-2xl border-2 capitalize transition-all whitespace-nowrap ${
                    active
                      ? 'ibs-ref-join-2 border-white shadow-[0_0_16px_rgba(168,85,247,0.65)]'
                      : 'bg-[#0a0538] border-[#a855f7]/55 text-white hover:border-[#d8b4fe] hover:bg-[#2a0c6e]'
                  }`}
                >
                  {lvl === 'all' ? 'Mixed' : lvl}
                </button>
              );
            })}
          </div>
        </div>

        {/* Question Count Card */}
        <div className="ibs-ref-card ibs-ref-card-3 p-3.5 sm:p-4 space-y-2.5 flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-xs sm:text-sm font-extrabold text-white">
              3. Questions Mode
            </h2>
            <span className="text-[11px] font-semibold text-[#fde68a] tabular-nums whitespace-nowrap">
              {isUnlimited ? 'Unlimited ∞' : `${questionCount} Questions`}
            </span>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => setQuestionCount('unlimited')}
              className={`min-h-[44px] px-2 py-2 text-xs font-bold rounded-2xl border-2 inline-flex items-center justify-center gap-1 transition-all whitespace-nowrap ${
                questionCount === 'unlimited'
                  ? 'ibs-ref-join-3 border-white shadow-[0_0_16px_rgba(245,158,11,0.65)]'
                  : 'bg-[#0a0538] border-[#f59e0b]/55 text-white hover:border-[#fcd34d] hover:bg-[#4a2200]'
              }`}
            >
              <InfinityIcon className="w-3.5 h-3.5 shrink-0" />
              <span>Unlimited</span>
            </button>
            {[10, 20].map((cnt) => {
              const active = questionCount === cnt;
              return (
                <button
                  key={cnt}
                  type="button"
                  onClick={() => setQuestionCount(cnt)}
                  className={`min-h-[44px] px-2 py-2 text-xs font-bold rounded-2xl border-2 tabular-nums transition-all whitespace-nowrap ${
                    active
                      ? 'ibs-ref-join-3 border-white shadow-[0_0_16px_rgba(245,158,11,0.65)]'
                      : 'bg-[#0a0538] border-[#f59e0b]/55 text-white hover:border-[#fcd34d] hover:bg-[#4a2200]'
                  }`}
                >
                  {cnt} Qs
                </button>
              );
            })}
          </div>

          <div className="ibs-ref-winbox border-[#f59e0b] px-3 py-1.5 text-[11px] font-medium text-[#fff3c4] text-center">
            {isUnlimited
              ? 'Continuous stream — auto-loads fresh questions without stopping.'
              : `Timed ${questionCount}-question drill with full answer explanations.`}
          </div>
        </div>
      </section>

      {error && (
        <div
          role="alert"
          className="p-3 rounded-2xl bg-[#e03144]/30 border-2 border-[#ff7b8a] text-xs text-white"
        >
          <p className="font-bold leading-snug">{error}</p>
        </div>
      )}

      {/* 5. Home-Matched Start Practice Action Bar */}
      <section className="ibs-ref-bar px-3 sm:px-4 py-2.5 sm:py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <img
            src={refFeatPracticeImg}
            alt=""
            aria-hidden="true"
            referrerPolicy="no-referrer"
            className="w-9 h-8 sm:w-11 sm:h-9 object-contain shrink-0"
          />
          <div className="min-w-0 leading-tight">
            <p className="text-xs sm:text-sm font-bold text-white truncate">
              {subject === 'all' ? 'All Subjects' : subject} ·{' '}
              <span className="capitalize text-[#ffd84a]">
                {difficulty === 'all' ? 'Mixed' : difficulty}
              </span>
            </p>
            <p className="text-[11px] text-[#b9d6ff] truncate">
              {LANG_LABELS[lang]} Voice ·{' '}
              {isUnlimited ? 'Unlimited Questions' : `${questionCount} Questions`} · No Camera
            </p>
          </div>
        </div>

        <button
          type="button"
          disabled={loading}
          onClick={() => void startPractice()}
          className="ibs-ref-practice-btn min-h-[44px] sm:min-h-[48px] px-5 py-2.5 text-xs sm:text-sm font-bold text-white inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 disabled:opacity-60"
        >
          <Zap className="w-4 h-4 shrink-0" />
          <span>
            {loading
              ? 'Loading Questions...'
              : isUnlimited
              ? 'Start Unlimited Practice →'
              : `Start ${questionCount} Qs Practice →`}
          </span>
        </button>
      </section>
    </div>
  );
}
