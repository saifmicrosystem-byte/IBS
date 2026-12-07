import { useMemo, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Check,
  ChevronDown,
  ChevronRight,
  GraduationCap,
  Infinity as InfinityIcon,
  Layers,
  X,
} from 'lucide-react';
import refBookBulbImg from '../assets/images/ref_book_bulb.png';
import refGlobeImg from '../assets/images/ref_globe.png';
import refFlagHiImg from '../assets/images/ref_flag_hi.png';
import refFlagEnImg from '../assets/images/ref_flag_en.png';
import refFlagBnImg from '../assets/images/ref_flag_bn.png';
import refFlagAsImg from '../assets/images/ref_flag_as.png';
import {
  ACADEMIC_CLASSES,
  getBoardDisplayLabel,
  getBoardsForClass,
  getSubjectsForClassAndBoard,
  type AcademicBoardId,
  type AcademicClassLevel,
  type AcademicSelection,
} from '../lib/academicCatalog';
import { LANG_LABELS, STAGE_I18N, type LangCode } from '../lib/i18n';

export interface AcademicExamLaunchPayload {
  selection: AcademicSelection;
  difficulty: string;
  questionCount: number | 'unlimited';
}

interface AcademicPageProps {
  lang: LangCode;
  initialSelection?: AcademicSelection | null;
  onChangeLang?: (lang: LangCode) => void;
  onBackToPractice: () => void;
  onStartAcademicPractice: (payload: AcademicExamLaunchPayload) => void;
}

const FEATURED_LANGS: Array<{ code: LangCode; label: string; flag: string }> = [
  { code: 'hi', label: 'हिंदी', flag: refFlagHiImg },
  { code: 'en', label: 'English', flag: refFlagEnImg },
  { code: 'bn', label: 'বাংলা', flag: refFlagBnImg },
  { code: 'as', label: 'অসমীয়া', flag: refFlagAsImg },
];

const DIFFICULTIES = ['all', 'beginner', 'intermediate', 'advanced'] as const;

export function AcademicPage({
  lang,
  initialSelection = null,
  onChangeLang,
  onBackToPractice,
  onStartAcademicPractice,
}: AcademicPageProps) {
  const t = STAGE_I18N[lang];
  const [moreLangOpen, setMoreLangOpen] = useState(false);

  const [selectedClass, setSelectedClass] = useState<AcademicClassLevel | null>(
    initialSelection?.classLevel ?? null
  );
  const [boardMenuOpen, setBoardMenuOpen] = useState<boolean>(Boolean(initialSelection));
  const [selectedBoard, setSelectedBoard] = useState<AcademicBoardId | null>(
    initialSelection?.board ?? null
  );
  const [difficulty, setDifficulty] = useState<string>('all');
  const [questionCount, setQuestionCount] = useState<number | 'unlimited'>(10);

  const boardsForClass = useMemo(
    () => (selectedClass ? getBoardsForClass(selectedClass) : []),
    [selectedClass]
  );

  const activeBoardLabel = useMemo(
    () => (selectedClass && selectedBoard ? getBoardDisplayLabel(selectedClass, selectedBoard) : ''),
    [selectedClass, selectedBoard]
  );

  const subjects = useMemo(
    () => (selectedClass && selectedBoard ? getSubjectsForClassAndBoard(selectedClass, selectedBoard) : []),
    [selectedClass, selectedBoard]
  );

  function handleSelectClass(cls: AcademicClassLevel) {
    setSelectedClass(cls);
    setBoardMenuOpen(true);
    // Keep previously selected board if valid, otherwise reset until user chooses from the compact board menu
    if (!selectedBoard) {
      setSelectedBoard(null);
    }
  }

  function handleSelectBoard(boardId: AcademicBoardId) {
    setSelectedBoard(boardId);
    setBoardMenuOpen(false);
  }

  function handleSelectSubject(subjectName: string) {
    if (!selectedClass || !selectedBoard) return;
    const boardLabel = getBoardDisplayLabel(selectedClass, selectedBoard);
    onStartAcademicPractice({
      selection: {
        classLevel: selectedClass,
        board: selectedBoard,
        boardLabel,
        subject: subjectName,
      },
      difficulty,
      questionCount,
    });
  }

  return (
    <div className="font-poppins max-w-[540px] sm:max-w-3xl mx-auto px-2 sm:px-4 pt-1 pb-6 space-y-2.5 sm:space-y-3.5">
      {/* Top Bar + Language Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={onBackToPractice}
          className="ibs-ref-pill min-h-[38px] px-3.5 py-1.5 inline-flex items-center gap-1.5 text-xs font-bold text-white hover:brightness-110 transition-all"
        >
          <ArrowLeft className="w-3.5 h-3.5 text-[#ffd84a]" />
          <span>Back to Practice</span>
        </button>

        <span className="text-[11px] sm:text-xs font-semibold text-[#ffd84a]">
          Class 7–12 · Free Academic Practice
        </span>
      </div>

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
              <span className="text-xs font-bold text-[#ffd84a] mr-1">{t.selectLang}:</span>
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

      {/* Academic Hero Card */}
      <section className="ibs-ref-card ibs-ref-card-3 p-3.5 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3 sm:gap-4 min-w-0">
          <img
            src={refBookBulbImg}
            alt="Academic Study Practice"
            referrerPolicy="no-referrer"
            className="w-[56px] h-[40px] sm:w-[78px] sm:h-[54px] object-contain shrink-0"
          />
          <div className="min-w-0">
            <p className="text-[11px] sm:text-xs font-semibold text-[#fde68a] tracking-wide">
              NCERT · CBSE · ICSE / ISC · State Board
            </p>
            <h1 className="text-xl sm:text-2xl font-extrabold text-white leading-tight text-balance">
              Academic <span className="italic text-[#ffd84a]">Class 7–12</span> Practice
            </h1>
            <p className="text-[11px] sm:text-xs text-[#fff3c4]/90 mt-0.5 leading-snug">
              Choose Class → Select Board → Pick Subject to launch your Practice Examination.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0 text-xs font-semibold text-white">
          <div className="ibs-ref-winbox border-[#f59e0b] px-3 py-1.5 text-center">
            <p className="text-[10px] text-[#ffd88a]">Practice Fee</p>
            <p className="text-xs sm:text-sm font-extrabold text-[#4ade80] tabular-nums">₹0 Free</p>
          </div>
        </div>
      </section>

      {/* Step 1: Class 7 to Class 12 Picker */}
      <section className="ibs-ref-card ibs-ref-card-1 p-3.5 sm:p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <GraduationCap className="w-4 h-4 sm:w-5 sm:h-5 text-[#7dd3fc] shrink-0" />
            <h2 className="text-xs sm:text-sm font-extrabold text-white">
              1. Select Your Class (7 to 12)
            </h2>
          </div>
          <span className="text-[11px] font-semibold text-[#7dd3fc] whitespace-nowrap">
            {selectedClass ? `Class ${selectedClass}` : 'Tap any Class'}
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
          {ACADEMIC_CLASSES.map((cls) => {
            const active = selectedClass === cls.level;
            return (
              <button
                key={cls.level}
                type="button"
                onClick={() => handleSelectClass(cls.level)}
                className={`min-h-[54px] px-3 py-2 rounded-2xl border-2 text-left transition-all flex items-center justify-between gap-2 ${
                  active
                    ? 'ibs-ref-join-1 border-white shadow-[0_0_16px_rgba(45,155,255,0.65)]'
                    : 'bg-[#0a0538] border-[#2d9bff]/55 text-white hover:border-[#7dd3fc] hover:bg-[#101c6e]'
                }`}
              >
                <div className="min-w-0">
                  <p className="text-xs sm:text-sm font-extrabold text-white leading-tight">
                    {cls.label}
                  </p>
                  <p className="text-[10px] font-medium text-[#b9d6ff] truncate">
                    {cls.stageLabel}
                  </p>
                </div>
                <ChevronRight
                  className={`w-4 h-4 shrink-0 transition-transform ${
                    active ? 'text-white rotate-90' : 'text-[#7dd3fc]'
                  }`}
                />
              </button>
            );
          })}
        </div>

        {/* Compact Board Pop-Menu (opens right when user clicks a Class like Class 8) */}
        {selectedClass && (boardMenuOpen || !selectedBoard) && (
          <div
            role="menu"
            aria-label={`Select Board for Class ${selectedClass}`}
            className="mt-2 rounded-2xl border-2 border-[#f5c542] bg-[#070d4a]/95 p-3 sm:p-3.5 shadow-[0_12px_30px_rgba(0,0,0,0.55)] space-y-2.5"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Layers className="w-4 h-4 text-[#ffd84a] shrink-0" />
                <p className="text-xs sm:text-sm font-extrabold text-white truncate">
                  Choose Board for Class {selectedClass}
                </p>
              </div>
              {selectedBoard && (
                <button
                  type="button"
                  onClick={() => setBoardMenuOpen(false)}
                  aria-label="Close board menu"
                  className="w-7 h-7 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white shrink-0"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {boardsForClass.map((b) => {
                const active = selectedBoard === b.id;
                return (
                  <button
                    key={b.id}
                    type="button"
                    role="menuitemradio"
                    aria-checked={active}
                    onClick={() => handleSelectBoard(b.id)}
                    className={`min-h-[48px] px-2.5 py-2 rounded-xl border-2 text-left transition-all ${
                      active
                        ? 'ibs-ref-join-3 border-white shadow-[0_0_12px_rgba(245,158,11,0.7)]'
                        : 'bg-[#0b1566] border-[#6e96ff]/50 text-white hover:border-[#ffd84a] hover:bg-[#142288]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span
                        className={`text-xs font-extrabold ${
                          active ? 'text-[#241300]' : 'text-[#ffd84a]'
                        }`}
                      >
                        {b.label}
                      </span>
                      {active && <Check className="w-3.5 h-3.5 text-[#241300] shrink-0" />}
                    </div>
                    <p
                      className={`text-[10px] truncate ${
                        active ? 'text-[#241300]/85 font-semibold' : 'text-[#cbd5ff]'
                      }`}
                    >
                      {b.shortDesc}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Selected Board Summary Bar when compact menu collapses */}
        {selectedClass && selectedBoard && !boardMenuOpen && (
          <div className="ibs-ref-winbox border-[#2d9bff] px-3 py-2 flex items-center justify-between gap-2 text-xs">
            <span className="text-[#dce6ff] font-medium truncate">
              Selected:{' '}
              <strong className="text-[#ffd84a]">
                Class {selectedClass} · {activeBoardLabel}
              </strong>
            </span>
            <button
              type="button"
              onClick={() => setBoardMenuOpen(true)}
              className="ibs-ref-pill px-2.5 py-1 text-[11px] font-bold text-[#7dd3fc] hover:text-white whitespace-nowrap shrink-0"
            >
              Change Board
            </button>
          </div>
        )}
      </section>

      {/* Step 2: All Subjects for Selected Class + Board */}
      {selectedClass && selectedBoard && (
        <section className="ibs-ref-card ibs-ref-card-2 p-3.5 sm:p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <BookOpen className="w-4 h-4 sm:w-5 sm:h-5 text-[#e9d5ff] shrink-0" />
              <h2 className="text-xs sm:text-sm font-extrabold text-white truncate">
                2. Class {selectedClass} ({activeBoardLabel}) Subjects
              </h2>
            </div>
            <span className="text-[11px] font-semibold text-[#e9d5ff] whitespace-nowrap">
              Tap subject to start exam
            </span>
          </div>

          {/* Optional Difficulty & Question Count Bar */}
          <div className="ibs-ref-winbox border-[#a855f7] p-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1">
              <span className="text-[10px] font-bold text-[#e9d5ff] mr-1">Level:</span>
              {DIFFICULTIES.map((lvl) => (
                <button
                  key={lvl}
                  type="button"
                  onClick={() => setDifficulty(lvl)}
                  className={`px-2 py-1 rounded-lg text-[10px] font-bold capitalize transition-all ${
                    difficulty === lvl
                      ? 'bg-[#a855f7] text-white'
                      : 'bg-white/5 text-[#cbd5ff] hover:bg-white/10'
                  }`}
                >
                  {lvl === 'all' ? 'Mixed' : lvl}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-1">
              <span className="text-[10px] font-bold text-[#ffd88a] mr-1">Questions:</span>
              {([10, 20, 'unlimited'] as const).map((cnt) => (
                <button
                  key={String(cnt)}
                  type="button"
                  onClick={() => setQuestionCount(cnt)}
                  className={`px-2 py-1 rounded-lg text-[10px] font-bold inline-flex items-center gap-1 transition-all ${
                    questionCount === cnt
                      ? 'bg-[#f59e0b] text-[#241300]'
                      : 'bg-white/5 text-[#cbd5ff] hover:bg-white/10'
                  }`}
                >
                  {cnt === 'unlimited' ? (
                    <>
                      <InfinityIcon className="w-3 h-3" />
                      <span>Unlimited</span>
                    </>
                  ) : (
                    <span>{cnt} Qs</span>
                  )}
                </button>
              ))}
            </div>
          </div>

          {/* Subject Cards Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {subjects.map((subj) => (
              <button
                key={subj.name}
                type="button"
                onClick={() => handleSelectSubject(subj.name)}
                className="min-h-[64px] px-3.5 py-2.5 rounded-2xl border-2 border-[#a855f7]/60 bg-[#0a0538] hover:border-white hover:bg-[#230b66] text-left transition-all flex items-center justify-between gap-2.5 group"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs sm:text-sm font-extrabold text-white truncate">
                      {subj.name}
                    </span>
                    {subj.streamTag && (
                      <span className="text-[10px] font-semibold text-[#ffd84a] shrink-0">
                        · {subj.streamTag}
                      </span>
                    )}
                  </div>
                  <p className="text-[10.5px] text-[#cbd5ff] line-clamp-1">{subj.topicsPreview}</p>
                </div>

                <span className="ibs-ref-join-2 rounded-full px-2.5 py-1 text-[10.5px] font-bold whitespace-nowrap shrink-0 group-hover:brightness-110">
                  Start →
                </span>
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
