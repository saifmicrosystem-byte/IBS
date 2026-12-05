import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import refGlobeImg from '../assets/images/ref_globe.png';
import refFlagHiImg from '../assets/images/ref_flag_hi.png';
import refFlagEnImg from '../assets/images/ref_flag_en.png';
import refFlagBnImg from '../assets/images/ref_flag_bn.png';
import refFlagAsImg from '../assets/images/ref_flag_as.png';
import refHeroBannerImg from '../assets/images/ref_hero_banner.jpg';
import refFeatPracticeImg from '../assets/images/ref_feat_practice.png';
import refFeatContestsImg from '../assets/images/ref_feat_contests.png';
import refFeatRewardsImg from '../assets/images/ref_feat_rewards.png';
import refFeatLeaderboardImg from '../assets/images/ref_feat_leaderboard.png';
import refFeatSafeImg from '../assets/images/ref_feat_safe.png';
import refTrophy1Img from '../assets/images/ref_trophy_1.png';
import refTrophy2Img from '../assets/images/ref_trophy_2.png';
import refTrophy3Img from '../assets/images/ref_trophy_3.png';
import refBookBulbImg from '../assets/images/ref_book_bulb.png';
import refStatUsersImg from '../assets/images/ref_stat_users.png';
import refStatRewardsImg from '../assets/images/ref_stat_rewards.png';
import refStatQuestionsImg from '../assets/images/ref_stat_questions.png';
import refStatFairImg from '../assets/images/ref_stat_fair.png';
import {
  INDIAN_STATES,
  LANG_LABELS,
  STAGE_I18N,
  type LangCode,
} from '../lib/i18n';
import type { AppView, Contest, PlatformStats, UserProfile } from '../types';

interface OverviewPageProps {
  stats: PlatformStats | null;
  contests: Contest[];
  user: UserProfile | null;
  lang: LangCode;
  selectedState: string;
  onChangeLang: (lang: LangCode) => void;
  onChangeState: (state: string) => void;
  onNavigate: (view: AppView) => void;
  onSelectContest: (contest: Contest) => void;
  onOpenCameraCheck: () => void;
  onAuthenticated: (user: UserProfile) => void;
}

const FEATURED_LANGS: Array<{ code: LangCode; label: string; flag: string }> = [
  { code: 'hi', label: 'हिंदी', flag: refFlagHiImg },
  { code: 'en', label: 'English', flag: refFlagEnImg },
  { code: 'bn', label: 'বাংলা', flag: refFlagBnImg },
  { code: 'as', label: 'অসমীয়া', flag: refFlagAsImg },
];

export function OverviewPage({
  stats,
  contests,
  lang,
  selectedState,
  onChangeLang,
  onChangeState,
  onNavigate,
  onSelectContest,
  onOpenCameraCheck,
}: OverviewPageProps) {
  const t = STAGE_I18N[lang];
  const [moreLangOpen, setMoreLangOpen] = useState(false);

  const sortedContests = [...contests]
    .sort((a, b) => a.entryFeeInr - b.entryFeeInr)
    .slice(0, 3);

  const fallbackPackages: Contest[] = [
    {
      _id: 'preview-25',
      title: 'IBS Silver Scholarship — ₹25 Package',
      subtitle: '5 Questions · Top 10 / 100 Advance',
      subject: 'All Subjects',
      entryFeeInr: 25,
      prizePoolInr: 250000,
      durationMinutes: 3,
      questionIds: [],
      questionCount: 5,
      roundsCount: 1,
      questionsPerRound: 5,
      marksPerQuestion: 4,
      negativeMarking: 1,
      maxSeats: 1000,
      enrolledCount: 0,
      startsAt: '',
      endsAt: '',
      status: 'live',
      prizeBreakdown: [],
    },
    {
      _id: 'preview-50',
      title: 'IBS Gold Scholarship — ₹50 Package',
      subtitle: '5 Questions · Top 10 / 100 Advance',
      subject: 'All Subjects',
      entryFeeInr: 50,
      prizePoolInr: 500000,
      durationMinutes: 3,
      questionIds: [],
      questionCount: 5,
      roundsCount: 1,
      questionsPerRound: 5,
      marksPerQuestion: 4,
      negativeMarking: 1,
      maxSeats: 1000,
      enrolledCount: 0,
      startsAt: '',
      endsAt: '',
      status: 'live',
      prizeBreakdown: [],
    },
    {
      _id: 'preview-100',
      title: 'IBS Diamond Scholarship — ₹100 Package',
      subtitle: '5 Questions · Top 10 / 100 Advance',
      subject: 'All Subjects',
      entryFeeInr: 100,
      prizePoolInr: 1000000,
      durationMinutes: 3,
      questionIds: [],
      questionCount: 5,
      roundsCount: 1,
      questionsPerRound: 5,
      marksPerQuestion: 4,
      negativeMarking: 1,
      maxSeats: 1000,
      enrolledCount: 0,
      startsAt: '',
      endsAt: '',
      status: 'live',
      prizeBreakdown: [],
    },
  ];

  const displayContests = sortedContests.length > 0 ? sortedContests : fallbackPackages;

  const totalPoolFormatted = stats
    ? stats.totalPrizePool >= 10000000
      ? `₹${(stats.totalPrizePool / 10000000).toFixed(1)} Cr+`
      : stats.totalPrizePool >= 100000
      ? `₹${(stats.totalPrizePool / 100000).toFixed(1)}L+`
      : `₹${stats.totalPrizePool.toLocaleString('en-IN')}`
    : '₹17.5L+';

  const featureItems = [
    {
      id: 'free',
      label: 'Free\nPractice',
      icon: refFeatPracticeImg,
      boxCls: 'ibs-ref-feature-blue',
      onClick: () => onNavigate('practice'),
    },
    {
      id: 'paid',
      label: 'Paid\nContests',
      icon: refFeatContestsImg,
      boxCls: 'ibs-ref-feature-purple',
      onClick: () => {
        document.getElementById('home-scholarship-packages')?.scrollIntoView({
          behavior: 'smooth',
          block: 'center',
        });
      },
    },
    {
      id: 'rewards',
      label: 'Scholarship\nRewards',
      icon: refFeatRewardsImg,
      boxCls: 'ibs-ref-feature-gold',
      onClick: () => onNavigate('rewards'),
    },
    {
      id: 'leaderboard',
      label: 'Live\nLeaderboard',
      icon: refFeatLeaderboardImg,
      boxCls: 'ibs-ref-feature-teal',
      onClick: () => onNavigate('leaderboard'),
    },
    {
      id: 'fair',
      label: 'Safe &\nFair Play',
      icon: refFeatSafeImg,
      boxCls: 'ibs-ref-feature-blue',
      onClick: onOpenCameraCheck,
    },
  ];

  return (
    <div className="font-poppins max-w-[540px] sm:max-w-3xl mx-auto px-2 sm:px-4 pt-1 pb-3 space-y-2.5 sm:space-y-3.5">
      {/* 1. Reference Language Selector Pill Row */}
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
          <div className="mt-2 stage-card p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs font-bold text-[#ffc83d] mr-1">Languages:</span>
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

            <div className="flex items-center gap-2 shrink-0">
              <label htmlFor="home-state-select" className="text-xs font-bold text-[#7dd3fc] whitespace-nowrap">
                State:
              </label>
              <select
                id="home-state-select"
                value={selectedState}
                onChange={(e) => onChangeState(e.target.value)}
                className="stage-input min-h-[34px] px-2.5 py-1 text-xs"
              >
                <option value="">All India</option>
                {INDIAN_STATES.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </div>
          </div>
        )}
      </section>

      {/* 2. Exact Panoramic Reference Hero Banner */}
      <section className="-mx-2 sm:mx-0 sm:rounded-2xl overflow-hidden">
        <img
          src={refHeroBannerImg}
          alt="Indian Best Scholarship National Quiz Contest — Play Learn Compete Win"
          referrerPolicy="no-referrer"
          className="w-full aspect-[1024/348] object-cover block"
        />
        {lang !== 'en' && (
          <p className="text-center text-[11px] sm:text-xs font-bold text-[#ffc83d] py-1 bg-[#0a1250]/75">
            {t.tagline}
          </p>
        )}
      </section>

      {/* 3. Five Reference Feature Tiles */}
      <section aria-label="Quick features" className="grid grid-cols-5 gap-1.5 sm:gap-3">
        {featureItems.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={item.onClick}
            className={`ibs-ref-feature ${item.boxCls} px-1 py-1.5 sm:py-2.5 flex flex-col items-center justify-center text-center gap-1 min-h-[70px] sm:min-h-[92px]`}
          >
            <img
              src={item.icon}
              alt=""
              aria-hidden="true"
              referrerPolicy="no-referrer"
              className="w-[34px] h-[28px] sm:w-[48px] sm:h-[38px] object-contain shrink-0"
            />
            <span className="text-[9.5px] sm:text-xs font-semibold text-white leading-[1.08] whitespace-pre-line">
              {item.label}
            </span>
          </button>
        ))}
      </section>

      {/* 4. Three Reference Contest Cards Side-by-Side (Tap directly opens Payment Page or Approved Exam) */}
      <section
        id="home-scholarship-packages"
        aria-label="Scholarship Contests"
        className="grid grid-cols-3 gap-1.5 sm:gap-3.5 pt-3 sm:pt-4"
      >
        {displayContests.map((contest, idx) => {
          const slot = idx === 0 ? 1 : idx === 1 ? 2 : 3;
          const cardCls =
            slot === 1 ? 'ibs-ref-card-1' : slot === 2 ? 'ibs-ref-card-2' : 'ibs-ref-card-3';
          const chipCls =
            slot === 1 ? 'ibs-ref-chip-1' : slot === 2 ? 'ibs-ref-chip-2' : 'ibs-ref-chip-3';
          const winBorderCls =
            slot === 1
              ? 'border-[#2d9bff]'
              : slot === 2
              ? 'border-[#a855f7]'
              : 'border-[#f59e0b]';
          const joinCls =
            slot === 1 ? 'ibs-ref-join-1' : slot === 2 ? 'ibs-ref-join-2' : 'ibs-ref-join-3';
          const trophyImg =
            slot === 1 ? refTrophy1Img : slot === 2 ? refTrophy2Img : refTrophy3Img;

          const ctaLabel = contest.hasSubmitted
            ? 'Done'
            : contest.isPaid
            ? 'Enter'
            : contest.paymentStatus === 'pending_approval'
            ? 'Pending'
            : contest.paymentStatus === 'rejected'
            ? 'Retry Pay'
            : 'Join Now';

          return (
            <article
              key={contest._id}
              onClick={() => onSelectContest(contest)}
              className={`ibs-ref-card ${cardCls} cursor-pointer pt-4 sm:pt-5 pb-2.5 sm:pb-3.5 px-1.5 sm:px-3.5 flex flex-col items-center text-center justify-between gap-1.5 sm:gap-2 transition-transform hover:-translate-y-0.5`}
            >
              {/* Overlapping Floating Crown Chip */}
              <div
                className={`absolute -top-3 sm:-top-3.5 left-1/2 -translate-x-1/2 z-10 ${chipCls} rounded-full px-2.5 sm:px-4 py-0.5 sm:py-1 text-[10px] sm:text-xs font-bold text-white inline-flex items-center gap-1 whitespace-nowrap`}
              >
                <span aria-hidden="true" className="text-[#ffd34d]">
                  ♛
                </span>
                <span>Contest {slot}</span>
              </div>

              {/* Entry Fee */}
              <div>
                <p className="text-[10px] sm:text-xs font-semibold text-white leading-tight">
                  Entry Fee
                </p>
                <p className="text-[24px] sm:text-[34px] font-extrabold text-white tabular-nums leading-none mt-0.5">
                  ₹{contest.entryFeeInr}
                </p>
              </div>

              {/* Extracted Trophy + Laurel Artwork */}
              <img
                src={trophyImg}
                alt={`Contest ${slot} trophy`}
                referrerPolicy="no-referrer"
                className="h-[42px] sm:h-[58px] w-auto object-contain"
              />

              {/* Dark Inset Winning Amount Box */}
              <div className={`ibs-ref-winbox ${winBorderCls} w-full px-1.5 sm:px-2.5 py-1.5 sm:py-2`}>
                <p className="text-[9.5px] sm:text-xs font-semibold text-white leading-tight">
                  Winning Amount
                </p>
                <p className="text-[14px] sm:text-[22px] font-extrabold text-[#fff3c4] tabular-nums leading-tight mt-0.5 truncate">
                  ₹{contest.prizePoolInr.toLocaleString('en-IN')}
                </p>
              </div>

              {/* Reference Join Now Gradient Pill CTA */}
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onSelectContest(contest);
                }}
                className={`${joinCls} w-[92%] min-h-[30px] sm:min-h-[38px] rounded-full px-2 sm:px-4 py-1 text-[11px] sm:text-[14px] font-bold inline-flex items-center justify-center gap-1 whitespace-nowrap hover:brightness-105 active:translate-y-[1px] transition-all`}
              >
                <span>{ctaLabel}</span>
                <span aria-hidden="true">→</span>
              </button>
            </article>
          );
        })}
      </section>

      {/* 5. Start with Free Practice Horizontal Bar */}
      <section className="ibs-ref-bar px-2 sm:px-4 py-2 sm:py-3 flex items-center justify-between gap-1.5 sm:gap-3">
        <div className="flex items-center gap-1.5 sm:gap-3 min-w-0">
          <img
            src={refBookBulbImg}
            alt="Open book with glowing lightbulb"
            referrerPolicy="no-referrer"
            className="w-[54px] h-[38px] sm:w-[92px] sm:h-[62px] object-contain shrink-0"
          />
          <div className="min-w-0 leading-tight">
            <p className="text-[11px] sm:text-[18px] font-bold text-white whitespace-nowrap">
              Start with
            </p>
            <p className="text-[13.5px] sm:text-[24px] font-extrabold italic text-[#ffd84a] whitespace-nowrap">
              Free Practice
            </p>
          </div>
        </div>

        <div aria-hidden="true" className="hidden xs:block sm:block w-px h-10 sm:h-12 bg-[#96aaff]/40 shrink-0" />

        <ul className="space-y-0.5 sm:space-y-1 text-[8.5px] sm:text-xs font-semibold text-white shrink-0">
          {[
            'Unlimited Questions',
            'Subject-wise Practice',
            'Real Exam Experience',
          ].map((label) => (
            <li key={label} className="flex items-center gap-1 sm:gap-1.5 whitespace-nowrap">
              <span
                aria-hidden="true"
                className="w-3.5 h-3.5 sm:w-4 sm:h-4 rounded-full bg-[#22c55e] border border-[#0b3d1c] text-white text-[8px] sm:text-[10px] font-bold grid place-items-center shrink-0"
              >
                ✓
              </span>
              <span>{label}</span>
            </li>
          ))}
        </ul>

        <button
          type="button"
          onClick={() => onNavigate('practice')}
          className="ibs-ref-practice-btn min-h-[34px] sm:min-h-[46px] px-2.5 sm:px-5 py-1.5 sm:py-2 text-[10px] sm:text-[15px] font-bold text-white inline-flex items-center justify-center gap-1 whitespace-nowrap shrink-0"
        >
          <span>Practice Now</span>
          <span aria-hidden="true">→</span>
        </button>
      </section>

      {/* 6. Four-Column Reference Stats Bar */}
      <section aria-label="Platform metrics" className="ibs-ref-bar px-1.5 sm:px-3 py-2 sm:py-3">
        <div className="grid grid-cols-4 divide-x divide-[#96aaff]/40">
          <div className="flex items-center justify-center gap-1.5 sm:gap-2.5 px-1 sm:px-2">
            <img
              src={refStatUsersImg}
              alt=""
              aria-hidden="true"
              referrerPolicy="no-referrer"
              className="w-6 h-5 sm:w-10 sm:h-8 object-contain shrink-0"
            />
            <div className="min-w-0 leading-tight">
              <p className="text-[11px] sm:text-[16px] font-extrabold text-white tabular-nums truncate">
                {stats ? `${stats.usersCount}+` : 'Active'}
              </p>
              <p className="text-[8.5px] sm:text-[11px] font-semibold text-[#e4e9ff] leading-[1.12]">
                Registered
                <br />
                Users
              </p>
            </div>
          </div>

          <div className="flex items-center justify-center gap-1.5 sm:gap-2.5 px-1 sm:px-2">
            <img
              src={refStatRewardsImg}
              alt=""
              aria-hidden="true"
              referrerPolicy="no-referrer"
              className="w-6 h-6 sm:w-9 sm:h-9 object-contain shrink-0"
            />
            <div className="min-w-0 leading-tight">
              <p className="text-[11px] sm:text-[16px] font-extrabold text-white tabular-nums truncate">
                {totalPoolFormatted}
              </p>
              <p className="text-[8.5px] sm:text-[11px] font-semibold text-[#e4e9ff] leading-[1.12]">
                Total
                <br />
                Rewards
              </p>
            </div>
          </div>

          <div className="flex items-center justify-center gap-1.5 sm:gap-2.5 px-1 sm:px-2">
            <img
              src={refStatQuestionsImg}
              alt=""
              aria-hidden="true"
              referrerPolicy="no-referrer"
              className="w-5 h-6 sm:w-8 sm:h-9 object-contain shrink-0"
            />
            <div className="min-w-0 leading-tight">
              <p className="text-[11px] sm:text-[16px] font-extrabold text-white tabular-nums truncate">
                {stats ? `${stats.questionCount}+` : '50+'}
              </p>
              <p className="text-[8.5px] sm:text-[11px] font-semibold text-[#e4e9ff] leading-[1.12]">
                Quiz
                <br />
                Questions
              </p>
            </div>
          </div>

          <div className="flex items-center justify-center gap-1.5 sm:gap-2.5 px-1 sm:px-2">
            <img
              src={refStatFairImg}
              alt=""
              aria-hidden="true"
              referrerPolicy="no-referrer"
              className="w-6 h-6 sm:w-9 sm:h-9 object-contain shrink-0"
            />
            <div className="min-w-0 leading-tight">
              <p className="text-[11px] sm:text-[16px] font-extrabold text-white tabular-nums truncate">
                100%
              </p>
              <p className="text-[8.5px] sm:text-[11px] font-semibold text-[#e4e9ff] leading-[1.12]">
                Fair &amp;
                <br />
                Transparent
              </p>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
