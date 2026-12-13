import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Bell,
  BookOpen,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  ExternalLink,
  GraduationCap,
  Lightbulb,
  Plus,
  RotateCcw,
  School,
  Sparkles,
  Users,
} from 'lucide-react';
import { api } from '../lib/api';
import {
  REVISION_CLASS_BANDS,
  REVISION_VAULT_CARDS,
  type RevisionClassBand,
} from '../lib/revisionVaultCatalog';
import type {
  MistakeNotebookItem,
  ScholarshipAlertItem,
  SchoolBatchRecord,
  UserProfile,
} from '../types';

export type StudyHubTab = 'mistakes' | 'revision' | 'alerts' | 'batches';

interface StudyHubPageProps {
  user: UserProfile | null;
  initialTab?: StudyHubTab;
  initialBatchCode?: string;
  onOpenAuth: () => void;
  onGoPractice: () => void;
  onOpenAcademic: () => void;
  onBack: () => void;
}

const ALERT_CATEGORIES = ['All', 'Government', 'Olympiad', 'Merit Exam'] as const;
const CLASS_LABELS = [
  'Class 5',
  'Class 6',
  'Class 7',
  'Class 8',
  'Class 9',
  'Class 10',
  'Class 11',
  'Class 12',
];

export function StudyHubPage({
  user,
  initialTab = 'revision',
  initialBatchCode = '',
  onOpenAuth,
  onGoPractice,
  onOpenAcademic,
  onBack,
}: StudyHubPageProps) {
  const [tab, setTab] = useState<StudyHubTab>(initialBatchCode ? 'batches' : initialTab);

  useEffect(() => {
    if (initialBatchCode) {
      setTab('batches');
      setJoinCode(initialBatchCode);
    } else if (initialTab) {
      setTab(initialTab);
    }
  }, [initialTab, initialBatchCode]);

  // Mistakes Notebook state
  const [activeMistakes, setActiveMistakes] = useState<MistakeNotebookItem[]>([]);
  const [masteredMistakes, setMasteredMistakes] = useState<MistakeNotebookItem[]>([]);
  const [mistakeSubjects, setMistakeSubjects] = useState<string[]>([]);
  const [mistakeSubFilter, setMistakeSubFilter] = useState('All');
  const [showMastered, setShowMastered] = useState(false);
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});
  const [savingMistakeId, setSavingMistakeId] = useState<string | null>(null);
  const [mistakesLoading, setMistakesLoading] = useState(false);

  // Revision Vault state
  const [classBand, setClassBand] = useState<RevisionClassBand>('Class 7–8');
  const [revSubjectFilter, setRevSubjectFilter] = useState('All');

  // Scholarship Alerts state
  const [alertCat, setAlertCat] = useState<(typeof ALERT_CATEGORIES)[number]>('All');
  const [alerts, setAlerts] = useState<ScholarshipAlertItem[]>([]);
  const [alertsLoading, setAlertsLoading] = useState(false);

  // School / Coaching Batch Mode state
  const [teachingBatches, setTeachingBatches] = useState<SchoolBatchRecord[]>([]);
  const [joinedBatches, setJoinedBatches] = useState<SchoolBatchRecord[]>([]);
  const [batchesLoading, setBatchesLoading] = useState(false);
  const [joinCode, setJoinCode] = useState(initialBatchCode);
  const [joinClassLabel, setJoinClassLabel] = useState('Class 8');
  const [joiningBatch, setJoiningBatch] = useState(false);
  const [showCreateBatch, setShowCreateBatch] = useState(false);
  const [schoolName, setSchoolName] = useState('');
  const [teacherName, setTeacherName] = useState(user?.name || '');
  const [classRange, setClassRange] = useState('Class 5–12');
  const [subjectFocus, setSubjectFocus] = useState('All Subjects (Maths, Science, Reasoning)');
  const [cityState, setCityState] = useState(user?.state || '');
  const [creatingBatch, setCreatingBatch] = useState(false);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [hubMsg, setHubMsg] = useState('');
  const [hubErr, setHubErr] = useState('');

  useEffect(() => {
    if (user?.name && !teacherName) setTeacherName(user.name);
    if (user?.state && !cityState) setCityState(user.state);
  }, [user?.name, user?.state, teacherName, cityState]);

  const loadMistakes = useCallback(async () => {
    if (!user) return;
    setMistakesLoading(true);
    try {
      const res = await api.studyHub.getMistakes();
      setActiveMistakes(res.activeMistakes);
      setMasteredMistakes(res.masteredMistakes);
      setMistakeSubjects(res.subjects);
      const nextDrafts: Record<string, string> = {};
      for (const item of [...res.activeMistakes, ...res.masteredMistakes]) {
        nextDrafts[item.questionId] = item.personalNote || '';
      }
      setNoteDrafts(nextDrafts);
    } catch {
      // ignore transient errors
    } finally {
      setMistakesLoading(false);
    }
  }, [user]);

  const loadAlerts = useCallback(async () => {
    setAlertsLoading(true);
    try {
      const res = await api.studyHub.getScholarshipAlerts(alertCat);
      setAlerts(res.alerts);
    } catch {
      // ignore transient errors
    } finally {
      setAlertsLoading(false);
    }
  }, [alertCat]);

  const loadSchoolBatches = useCallback(async () => {
    if (!user) return;
    setBatchesLoading(true);
    try {
      const res = await api.studyHub.getMySchoolBatches();
      setTeachingBatches(res.teachingBatches);
      setJoinedBatches(res.joinedBatches);
    } catch {
      // ignore transient errors
    } finally {
      setBatchesLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (tab === 'mistakes' && user) void loadMistakes();
  }, [tab, user, loadMistakes]);

  useEffect(() => {
    if (tab === 'alerts') void loadAlerts();
  }, [tab, loadAlerts]);

  useEffect(() => {
    if (tab === 'batches' && user) void loadSchoolBatches();
  }, [tab, user, loadSchoolBatches]);

  async function handleUpdateMistake(
    questionId: string,
    payload: { status?: 'active' | 'mastered'; personalNote?: string }
  ) {
    setSavingMistakeId(questionId);
    setHubErr('');
    try {
      await api.studyHub.updateMistakeStatus(questionId, payload);
      await loadMistakes();
      setHubMsg(
        payload.status === 'mastered'
          ? 'Marked as mastered!'
          : payload.status === 'active'
          ? 'Moved back to active revision.'
          : 'Revision note saved.'
      );
      window.setTimeout(() => setHubMsg(''), 2000);
    } catch (err) {
      setHubErr(err instanceof Error ? err.message : 'Unable to update mistake');
    } finally {
      setSavingMistakeId(null);
    }
  }

  async function handleJoinBatch(e: FormEvent) {
    e.preventDefault();
    if (!user) {
      onOpenAuth();
      return;
    }
    if (!joinCode.trim()) return;
    setJoiningBatch(true);
    setHubErr('');
    setHubMsg('');
    try {
      const res = await api.studyHub.joinSchoolBatch({
        batchCode: joinCode.trim().toUpperCase(),
        classLabel: joinClassLabel,
      });
      setJoinCode('');
      setHubMsg(`Joined ${res.batch.schoolName} (${res.batch.batchCode})!`);
      await loadSchoolBatches();
    } catch (err) {
      setHubErr(err instanceof Error ? err.message : 'Unable to join batch');
    } finally {
      setJoiningBatch(false);
    }
  }

  async function handleCreateBatch(e: FormEvent) {
    e.preventDefault();
    if (!user) {
      onOpenAuth();
      return;
    }
    setCreatingBatch(true);
    setHubErr('');
    setHubMsg('');
    try {
      const res = await api.studyHub.createSchoolBatch({
        schoolName: schoolName.trim(),
        teacherName: teacherName.trim() || user.name,
        classRange,
        subjectFocus: subjectFocus.trim() || 'All Subjects',
        cityState: cityState.trim() || user.state || 'India',
      });
      setSchoolName('');
      setShowCreateBatch(false);
      setHubMsg(`Batch created! Share code ${res.batch.batchCode} with students.`);
      await loadSchoolBatches();
    } catch (err) {
      setHubErr(err instanceof Error ? err.message : 'Unable to create school batch');
    } finally {
      setCreatingBatch(false);
    }
  }

  async function copyText(val: string, key: string) {
    try {
      await navigator.clipboard.writeText(val);
      setCopiedCode(key);
      window.setTimeout(() => setCopiedCode(null), 1800);
    } catch {
      // ignore
    }
  }

  const displayedMistakes = useMemo(() => {
    const src = showMastered ? masteredMistakes : activeMistakes;
    if (mistakeSubFilter === 'All') return src;
    return src.filter((m) => m.subject === mistakeSubFilter);
  }, [showMastered, activeMistakes, masteredMistakes, mistakeSubFilter]);

  const bandCards = useMemo(
    () => REVISION_VAULT_CARDS.filter((c) => c.classBand === classBand),
    [classBand]
  );

  const bandSubjects = useMemo(
    () => ['All', ...Array.from(new Set(bandCards.map((c) => c.subject)))],
    [bandCards]
  );

  const filteredRevisionCards = useMemo(() => {
    if (revSubjectFilter === 'All') return bandCards;
    return bandCards.filter((c) => c.subject === revSubjectFilter);
  }, [bandCards, revSubjectFilter]);

  return (
    <div className="font-poppins max-w-[540px] sm:max-w-3xl mx-auto px-2 sm:px-4 pt-1 pb-6 space-y-3">
      {/* Header Strip */}
      <section className="ibs-ref-card ibs-ref-card-1 p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#0d1c7a] border border-[#5a9bff]/70 grid place-items-center shrink-0">
              <GraduationCap className="w-5 h-5 text-[#ffd34d]" />
            </div>
            <div className="min-w-0">
              <h1 className="text-base sm:text-xl font-extrabold text-white truncate">
                Study, Alerts &amp; School Hub
              </h1>
              <p className="text-[11px] sm:text-xs text-[#bfdbfe] truncate">
                Mistakes Notebook · Class 5–12 Revision · Govt &amp; Olympiad Alerts · School Batches
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onBack}
            className="stage-btn min-h-[40px] px-3.5 py-1.5 text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Home</span>
          </button>
        </div>

        {/* 4 Segmented Tabs */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
          {(
            [
              { id: 'revision', label: '5–12 Formulas', icon: BookOpen },
              {
                id: 'mistakes',
                label:
                  activeMistakes.length > 0 ? `Mistakes (${activeMistakes.length})` : 'Mistakes',
                icon: ClipboardCheck,
              },
              { id: 'alerts', label: 'Exam Alerts', icon: Bell },
              { id: 'batches', label: 'School Batch', icon: School },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setHubErr('');
                  setHubMsg('');
                  setTab(item.id);
                }}
                className={`ibs-lb-tab min-h-[44px] px-2.5 py-1.5 flex items-center justify-center gap-1.5 text-[11px] sm:text-xs font-bold whitespace-nowrap ${
                  tab === item.id ? 'is-active' : ''
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </section>

      {hubErr && (
        <div className="p-3 rounded-xl bg-[#e03144]/25 border border-[#e03144] text-xs text-white font-semibold">
          {hubErr}
        </div>
      )}
      {hubMsg && (
        <div className="p-3 rounded-xl bg-[#1faa59]/25 border border-[#4ade80] text-xs text-[#dcfce7] font-semibold">
          {hubMsg}
        </div>
      )}

      {/* TAB 1: CLASS 5-12 CHAPTER REVISION VAULT */}
      {tab === 'revision' && (
        <section className="space-y-3">
          <div className="ibs-ref-bar p-3 sm:p-4 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm sm:text-base font-extrabold text-white">
                  Class 5–12 Chapter Formula &amp; Concept Vault
                </h2>
                <p className="text-[11px] text-[#bfdbfe]">
                  Quick exam-ready formulas &amp; shortcuts before every scholarship round
                </p>
              </div>
              <button
                type="button"
                onClick={onOpenAcademic}
                className="stage-btn-gold min-h-[38px] px-3.5 py-1.5 text-xs font-extrabold whitespace-nowrap"
              >
                Practice Class 5–12 Quiz →
              </button>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {REVISION_CLASS_BANDS.map((band) => (
                <button
                  key={band}
                  type="button"
                  onClick={() => {
                    setClassBand(band);
                    setRevSubjectFilter('All');
                  }}
                  className={`min-h-[36px] px-3 py-1 rounded-full text-xs font-bold border transition-all whitespace-nowrap ${
                    classBand === band
                      ? 'bg-[#ffd34d] border-[#fff3b0] text-[#241300]'
                      : 'bg-[#0c1a72] border-[#3d6bff] text-[#dbe4ff]'
                  }`}
                >
                  {band}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap gap-1.5">
              {bandSubjects.map((sub) => (
                <button
                  key={sub}
                  type="button"
                  onClick={() => setRevSubjectFilter(sub)}
                  className={`min-h-[32px] px-2.5 py-1 rounded-full text-[11px] font-semibold border whitespace-nowrap ${
                    revSubjectFilter === sub
                      ? 'bg-[#1faa59] border-[#5dffa0] text-white'
                      : 'bg-white/5 border-white/20 text-[#cbd5ff]'
                  }`}
                >
                  {sub}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {filteredRevisionCards.map((card) => (
              <article key={card.id} className="ibs-lb-tbl p-4 space-y-3 flex flex-col justify-between">
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-[10.5px] font-bold text-[#ffd34d]">
                        {card.classBand} · {card.subject}
                      </p>
                      <h3 className="text-sm sm:text-base font-extrabold text-white leading-snug">
                        {card.chapterTitle}
                      </h3>
                    </div>
                  </div>

                  <ul className="space-y-1.5 text-xs text-[#e0e7ff]">
                    {card.formulas.map((f) => (
                      <li
                        key={f}
                        className="rounded-lg bg-[#050a3a]/80 border border-[#3d6bff]/35 px-2.5 py-1.5 font-mono text-[11px] leading-snug"
                      >
                        {f}
                      </li>
                    ))}
                  </ul>

                  <div className="rounded-xl bg-[#0b4d2a]/55 border border-[#4ade80]/40 p-2.5 text-[11px] text-[#dcfce7] flex items-start gap-2">
                    <Lightbulb className="w-4 h-4 text-[#ffd34d] shrink-0 mt-0.5" />
                    <span>{card.quickTip}</span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={onGoPractice}
                  className="stage-btn min-h-[40px] w-full px-3 py-1.5 text-xs font-bold text-[#7dd3fc] whitespace-nowrap"
                >
                  Practice {card.practiceSubjectHint} →
                </button>
              </article>
            ))}
          </div>
        </section>
      )}

      {/* TAB 2: MISTAKE NOTEBOOK */}
      {tab === 'mistakes' && (
        <section className="space-y-3">
          {!user ? (
            <div className="ibs-ref-card ibs-ref-card-2 p-6 text-center space-y-3">
              <ClipboardCheck className="w-9 h-9 text-[#ffd34d] mx-auto" />
              <h2 className="text-base sm:text-lg font-extrabold text-white">
                Personal Mistake Notebook
              </h2>
              <p className="text-xs sm:text-sm text-[#dbeafe] max-w-md mx-auto">
                Sign in to automatically collect every question you missed in Free Practice or Scholarship Exams, write revision notes, and track mastery.
              </p>
              <button
                type="button"
                onClick={onOpenAuth}
                className="stage-btn-gold min-h-[46px] px-6 py-2.5 text-xs sm:text-sm font-black"
              >
                Sign In to Open Mistake Notebook
              </button>
            </div>
          ) : (
            <>
              <div className="ibs-ref-bar p-3 sm:p-4 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowMastered(false)}
                    className={`min-h-[38px] px-3 py-1.5 rounded-full text-xs font-bold border whitespace-nowrap ${
                      !showMastered
                        ? 'bg-[#ffd34d] border-[#fff3b0] text-[#241300]'
                        : 'bg-[#0c1a72] border-[#3d6bff] text-[#dbe4ff]'
                    }`}
                  >
                    Active ({activeMistakes.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowMastered(true)}
                    className={`min-h-[38px] px-3 py-1.5 rounded-full text-xs font-bold border whitespace-nowrap ${
                      showMastered
                        ? 'bg-[#1faa59] border-[#5dffa0] text-white'
                        : 'bg-[#0c1a72] border-[#3d6bff] text-[#dbe4ff]'
                    }`}
                  >
                    Mastered ({masteredMistakes.length})
                  </button>
                </div>

                {mistakeSubjects.length > 0 && (
                  <select
                    value={mistakeSubFilter}
                    onChange={(e) => setMistakeSubFilter(e.target.value)}
                    aria-label="Filter mistakes by subject"
                    className="stage-input min-h-[38px] px-3 py-1.5 text-xs"
                  >
                    <option value="All">All Subjects</option>
                    {mistakeSubjects.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              {mistakesLoading ? (
                <div className="ibs-lb-tbl p-8 text-center text-xs sm:text-sm text-[#bfdbfe]">
                  Loading your missed questions...
                </div>
              ) : displayedMistakes.length === 0 ? (
                <div className="ibs-lb-tbl p-7 text-center space-y-3">
                  <Sparkles className="w-8 h-8 text-[#4ade80] mx-auto" />
                  <p className="text-sm font-bold text-white">
                    {showMastered
                      ? 'No mastered mistakes marked yet.'
                      : 'No active wrong answers in your notebook!'}
                  </p>
                  <p className="text-xs text-[#bfdbfe] max-w-md mx-auto">
                    Any wrong answer you make in Free Practice or Scholarship Exams is saved here automatically for fast revision.
                  </p>
                  <button
                    type="button"
                    onClick={onGoPractice}
                    className="stage-btn-gold min-h-[42px] px-5 py-2 text-xs font-black"
                  >
                    Start Practice Quiz →
                  </button>
                </div>
              ) : (
                <div className="space-y-3">
                  {displayedMistakes.map((m) => (
                    <article key={m.questionId} className="ibs-lb-tbl p-4 space-y-3">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <p className="text-[11px] font-bold text-[#ffd34d]">
                          {m.subject} · {m.topic}
                          <span className="text-[#93c5fd]"> · Missed {m.wrongCount}×</span>
                        </p>
                        <button
                          type="button"
                          disabled={savingMistakeId === m.questionId}
                          onClick={() =>
                            void handleUpdateMistake(m.questionId, {
                              status: m.status === 'mastered' ? 'active' : 'mastered',
                            })
                          }
                          className={`min-h-[34px] px-3 py-1 rounded-full text-[11px] font-bold border inline-flex items-center gap-1 whitespace-nowrap ${
                            m.status === 'mastered'
                              ? 'bg-white/10 border-white/25 text-white'
                              : 'bg-[#1faa59] border-[#5dffa0] text-white'
                          }`}
                        >
                          {m.status === 'mastered' ? (
                            <>
                              <RotateCcw className="w-3 h-3" />
                              <span>Move to Active</span>
                            </>
                          ) : (
                            <>
                              <CheckCircle2 className="w-3 h-3" />
                              <span>Mark Mastered</span>
                            </>
                          )}
                        </button>
                      </div>

                      <p className="text-xs sm:text-sm font-bold text-white leading-snug">
                        {m.prompt}
                      </p>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                        <div className="rounded-xl bg-[#8e1020]/35 border border-[#ff7b8a]/60 px-3 py-2">
                          <span className="text-[10px] font-bold text-[#ffb3bc] block">
                            Your Last Answer
                          </span>
                          <span className="text-white font-semibold">
                            {m.selectedOptionIndex !== null &&
                            m.options[m.selectedOptionIndex]
                              ? m.options[m.selectedOptionIndex]
                              : 'Skipped / Timed Out'}
                          </span>
                        </div>
                        <div className="rounded-xl bg-[#0b4d2a]/65 border border-[#4ade80]/70 px-3 py-2">
                          <span className="text-[10px] font-bold text-[#86efac] block">
                            Correct Answer
                          </span>
                          <span className="text-white font-semibold">
                            {m.options[m.correctOptionIndex] ?? '—'}
                          </span>
                        </div>
                      </div>

                      {m.explanation && (
                        <p className="text-[11px] sm:text-xs text-[#dbeafe] bg-[#050a3a]/70 rounded-xl p-2.5 border border-white/10">
                          <strong className="text-[#ffd34d]">Concept:</strong> {m.explanation}
                        </p>
                      )}

                      <div className="flex flex-col sm:flex-row gap-2">
                        <input
                          type="text"
                          value={noteDrafts[m.questionId] ?? ''}
                          onChange={(e) =>
                            setNoteDrafts((prev) => ({
                              ...prev,
                              [m.questionId]: e.target.value,
                            }))
                          }
                          placeholder="Add your personal revision trick or formula note..."
                          className="stage-input flex-1 min-h-[38px] px-3 py-1.5 text-xs"
                        />
                        <button
                          type="button"
                          disabled={savingMistakeId === m.questionId}
                          onClick={() =>
                            void handleUpdateMistake(m.questionId, {
                              personalNote: noteDrafts[m.questionId] ?? '',
                            })
                          }
                          className="stage-btn min-h-[38px] px-3.5 py-1.5 text-xs font-bold whitespace-nowrap"
                        >
                          Save Note
                        </button>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </>
          )}
        </section>
      )}

      {/* TAB 3: FREE ALL-INDIA SCHOLARSHIP & EXAM ALERTS */}
      {tab === 'alerts' && (
        <section className="space-y-3">
          <div className="ibs-ref-bar p-3 sm:p-4 space-y-2.5">
            <div>
              <h2 className="text-sm sm:text-base font-extrabold text-white">
                All-India Scholarship &amp; Olympiad Alerts (Class 5–12)
              </h2>
              <p className="text-[11px] text-[#bfdbfe]">
                Verified Government scholarships, NSP schemes, NMMS &amp; National Olympiads with direct official links
              </p>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {ALERT_CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setAlertCat(cat)}
                  className={`min-h-[36px] px-3 py-1 rounded-full text-xs font-bold border whitespace-nowrap ${
                    alertCat === cat
                      ? 'bg-[#ffd34d] border-[#fff3b0] text-[#241300]'
                      : 'bg-[#0c1a72] border-[#3d6bff] text-[#dbe4ff]'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>

          {alertsLoading ? (
            <div className="ibs-lb-tbl p-8 text-center text-xs sm:text-sm text-[#bfdbfe]">
              Loading verified scholarship alerts...
            </div>
          ) : alerts.length === 0 ? (
            <div className="ibs-lb-tbl p-8 text-center text-xs sm:text-sm text-[#bfdbfe]">
              No active scholarship alerts in this category yet.
            </div>
          ) : (
            <div className="space-y-2.5">
              {alerts.map((al) => (
                <article key={al.id} className="ibs-lb-tbl p-4 space-y-2.5">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0 space-y-0.5">
                      <p className="text-[11px] font-bold text-[#ffd34d]">
                        {al.category} · {al.organizer}
                      </p>
                      <h3 className="text-sm sm:text-base font-extrabold text-white leading-snug">
                        {al.title}
                      </h3>
                    </div>
                    <a
                      href={al.applyUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="stage-btn-gold min-h-[38px] px-3.5 py-1.5 text-xs font-black inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                    >
                      <span>Official Portal</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                    <div className="stage-subcard p-2.5">
                      <span className="text-[10px] text-[#93c5fd] block">Eligibility</span>
                      <span className="font-bold text-white">{al.eligibleClasses}</span>
                    </div>
                    <div className="stage-subcard p-2.5">
                      <span className="text-[10px] text-[#93c5fd] block">Scholarship Benefit</span>
                      <span className="font-bold text-[#4ade80]">{al.benefitSummary}</span>
                    </div>
                    <div className="stage-subcard p-2.5">
                      <span className="text-[10px] text-[#93c5fd] block">Application Window</span>
                      <span className="font-bold text-[#ffd34d]">{al.deadlineText}</span>
                    </div>
                  </div>

                  {al.highlights && (
                    <p className="text-[11px] sm:text-xs text-[#dbeafe] leading-relaxed">
                      {al.highlights}
                    </p>
                  )}
                </article>
              ))}
            </div>
          )}
        </section>
      )}

      {/* TAB 4: SCHOOL / COACHING BATCH MODE */}
      {tab === 'batches' && (
        <section className="space-y-3">
          {!user ? (
            <div className="ibs-ref-card ibs-ref-card-2 p-6 text-center space-y-3">
              <School className="w-9 h-9 text-[#ffd34d] mx-auto" />
              <h2 className="text-base sm:text-lg font-extrabold text-white">
                School &amp; Coaching Batch Mode
              </h2>
              <p className="text-xs sm:text-sm text-[#dbeafe] max-w-md mx-auto">
                Teachers can create a free classroom batch code (Class 5–12) to view live student merit reports, and students can join using their teacher&apos;s batch code.
              </p>
              <button
                type="button"
                onClick={onOpenAuth}
                className="stage-btn-gold min-h-[46px] px-6 py-2.5 text-xs sm:text-sm font-black"
              >
                Sign In to Join or Create Batch
              </button>
            </div>
          ) : (
            <>
              {/* Join + Create Teacher Batch Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <form onSubmit={handleJoinBatch} className="ibs-lb-tbl p-4 space-y-3">
                  <div className="flex items-center gap-2">
                    <Users className="w-4 h-4 text-[#7dd3fc] shrink-0" />
                    <h2 className="text-sm font-extrabold text-white">Join School Batch</h2>
                  </div>
                  <input
                    type="text"
                    required
                    value={joinCode}
                    onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                    placeholder="Enter Batch Code (e.g. SCH-A4K2)"
                    className="stage-input w-full min-h-[42px] px-3 py-2 text-xs font-mono uppercase"
                  />
                  <div className="flex gap-2">
                    <select
                      value={joinClassLabel}
                      onChange={(e) => setJoinClassLabel(e.target.value)}
                      className="stage-input flex-1 min-h-[42px] px-3 py-2 text-xs"
                    >
                      {CLASS_LABELS.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                    <button
                      type="submit"
                      disabled={joiningBatch}
                      className="stage-btn-gold min-h-[42px] px-4 py-2 text-xs font-black whitespace-nowrap disabled:opacity-60"
                    >
                      {joiningBatch ? 'Joining...' : 'Join Batch'}
                    </button>
                  </div>
                </form>

                <div className="ibs-lb-tbl p-4 space-y-3 flex flex-col justify-between">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <School className="w-4 h-4 text-[#ffd34d] shrink-0" />
                      <h2 className="text-sm font-extrabold text-white">
                        Teacher / Coaching Institute?
                      </h2>
                    </div>
                    <p className="text-[11px] text-[#bfdbfe] leading-snug">
                      Generate a batch code for your school or coaching students and monitor their live Class 5–12 accuracy &amp; XP.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowCreateBatch((v) => !v)}
                    className="stage-btn min-h-[42px] w-full px-4 py-2 text-xs font-bold inline-flex items-center justify-center gap-1.5"
                  >
                    <Plus className="w-4 h-4 text-[#ffd34d]" />
                    <span>{showCreateBatch ? 'Hide Batch Form' : 'Create Teacher Batch'}</span>
                  </button>
                </div>
              </div>

              {showCreateBatch && (
                <form onSubmit={handleCreateBatch} className="stage-card p-4 sm:p-5 space-y-3">
                  <h3 className="text-sm sm:text-base font-extrabold text-[#ffd34d]">
                    New School / Coaching Batch
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <input
                      type="text"
                      required
                      value={schoolName}
                      onChange={(e) => setSchoolName(e.target.value)}
                      placeholder="School or Coaching Name (e.g. Kendriya Vidyalaya Ranchi)"
                      className="stage-input min-h-[42px] px-3 py-2 text-xs"
                    />
                    <input
                      type="text"
                      required
                      value={teacherName}
                      onChange={(e) => setTeacherName(e.target.value)}
                      placeholder="Teacher / Coordinator Name"
                      className="stage-input min-h-[42px] px-3 py-2 text-xs"
                    />
                    <input
                      type="text"
                      required
                      value={classRange}
                      onChange={(e) => setClassRange(e.target.value)}
                      placeholder="Class Range (e.g. Class 8–10)"
                      className="stage-input min-h-[42px] px-3 py-2 text-xs"
                    />
                    <input
                      type="text"
                      required
                      value={cityState}
                      onChange={(e) => setCityState(e.target.value)}
                      placeholder="City / State (e.g. Patna, Bihar)"
                      className="stage-input min-h-[42px] px-3 py-2 text-xs"
                    />
                  </div>
                  <input
                    type="text"
                    required
                    value={subjectFocus}
                    onChange={(e) => setSubjectFocus(e.target.value)}
                    placeholder="Subject Focus (e.g. NMMS Science & Maths)"
                    className="stage-input w-full min-h-[42px] px-3 py-2 text-xs"
                  />
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setShowCreateBatch(false)}
                      className="stage-btn min-h-[42px] px-4 py-2 text-xs font-bold"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={creatingBatch}
                      className="stage-btn-gold min-h-[42px] px-5 py-2 text-xs font-black disabled:opacity-60"
                    >
                      {creatingBatch ? 'Creating...' : 'Create Batch & Generate Code'}
                    </button>
                  </div>
                </form>
              )}

              {batchesLoading ? (
                <div className="ibs-lb-tbl p-8 text-center text-xs sm:text-sm text-[#bfdbfe]">
                  Loading classroom batches &amp; student merit reports...
                </div>
              ) : teachingBatches.length === 0 && joinedBatches.length === 0 ? (
                <div className="ibs-lb-tbl p-7 text-center text-xs sm:text-sm text-[#bfdbfe]">
                  You haven&apos;t created or joined any school batch yet.
                </div>
              ) : (
                <div className="space-y-3">
                  {[
                    ...teachingBatches.map((b) => ({ ...b, isTeacherView: true })),
                    ...joinedBatches.map((b) => ({ ...b, isTeacherView: false })),
                  ].map((b) => {
                    const inviteUrl =
                      typeof window !== 'undefined'
                        ? `${window.location.origin}/?batch=${encodeURIComponent(b.batchCode)}`
                        : b.batchCode;
                    return (
                      <div key={`${b.isTeacherView ? 't' : 'j'}-${b.id}`} className="ibs-lb-tbl p-4 space-y-3">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="min-w-0 space-y-0.5">
                            <p className="text-[10.5px] font-bold text-[#ffd34d]">
                              {b.isTeacherView ? 'Teacher Dashboard' : 'Joined Class Batch'} ·{' '}
                              {b.classRange} · {b.cityState}
                            </p>
                            <h3 className="text-sm sm:text-base font-extrabold text-white truncate">
                              {b.schoolName}
                            </h3>
                            <p className="text-[11px] text-[#bfdbfe] truncate">
                              Mentor: {b.teacherName} · {b.subjectFocus} · {b.membersCount} Students
                            </p>
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                            <span className="font-mono text-xs font-black px-2.5 py-1 rounded-full bg-[#ffd34d]/15 border border-[#ffd34d] text-[#ffd34d]">
                              {b.batchCode}
                            </span>
                            <button
                              type="button"
                              onClick={() => void copyText(inviteUrl, b.batchCode)}
                              className="stage-btn min-h-[34px] px-3 py-1 text-[11px] font-bold inline-flex items-center gap-1 whitespace-nowrap"
                            >
                              {copiedCode === b.batchCode ? (
                                <>
                                  <Check className="w-3 h-3 text-[#4ade80]" />
                                  <span>Link Copied</span>
                                </>
                              ) : (
                                <>
                                  <Copy className="w-3 h-3" />
                                  <span>Share Link</span>
                                </>
                              )}
                            </button>
                          </div>
                        </div>

                        {b.roster.length === 0 ? (
                          <p className="text-xs text-[#93c5fd] py-2">
                            No students joined yet — share code <strong>{b.batchCode}</strong> with your class!
                          </p>
                        ) : (
                          <div className="overflow-x-auto">
                            <table className="w-full text-left text-xs">
                              <thead>
                                <tr className="border-b border-white/15 text-[10.5px] text-[#93c5fd]">
                                  <th className="py-1.5 pr-2">Rank</th>
                                  <th className="py-1.5 pr-2">Student</th>
                                  <th className="py-1.5 pr-2">Class</th>
                                  <th className="py-1.5 pr-2 text-right">Attempts</th>
                                  <th className="py-1.5 pr-2 text-right">Accuracy</th>
                                  <th className="py-1.5 text-right">XP</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-white/10 tabular-nums">
                                {b.roster.map((stu, idx) => (
                                  <tr key={stu.userId}>
                                    <td className="py-2 pr-2 font-mono font-bold text-[#ffd34d]">
                                      #{idx + 1}
                                    </td>
                                    <td className="py-2 pr-2 font-semibold text-white">
                                      {stu.studentName}
                                    </td>
                                    <td className="py-2 pr-2 text-[#bfdbfe]">{stu.classLabel}</td>
                                    <td className="py-2 pr-2 text-right font-mono text-white">
                                      {stu.attemptsCount}
                                    </td>
                                    <td className="py-2 pr-2 text-right font-mono text-[#4ade80] font-bold">
                                      {stu.avgAccuracy}%
                                    </td>
                                    <td className="py-2 text-right font-mono text-[#ffd34d] font-bold">
                                      {stu.xp.toLocaleString('en-IN')}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </section>
      )}
    </div>
  );
}
