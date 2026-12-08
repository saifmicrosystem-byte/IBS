import { useEffect, useState } from 'react';
import { Check, ChevronDown, Copy, Gift, Share2, X } from 'lucide-react';
import { api } from '../lib/api';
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
import { getReferralLevelTitle } from '../lib/referralLevels';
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
  onOpenAuth: () => void;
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
  user,
  lang,
  selectedState,
  onChangeLang,
  onChangeState,
  onNavigate,
  onSelectContest,
  onOpenAuth,
  onOpenCameraCheck,
}: OverviewPageProps) {
  const t = STAGE_I18N[lang];
  const [moreLangOpen, setMoreLangOpen] = useState(false);
  const [levelPercents, setLevelPercents] = useState<number[]>([5, 7, 10]);
  const [referralModalOpen, setReferralModalOpen] = useState(false);
  const [pendingReferralAfterAuth, setPendingReferralAfterAuth] = useState(false);
  const [resolvedReferralCode, setResolvedReferralCode] = useState('');
  const [loadingReferral, setLoadingReferral] = useState(false);
  const [copiedField, setCopiedField] = useState<'code' | 'link' | null>(null);

  useEffect(() => {
    let active = true;
    void api.referrals
      .program()
      .then((prog) => {
        if (active && Array.isArray(prog.levelPercents) && prog.levelPercents.length >= 3) {
          setLevelPercents(prog.levelPercents);
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (user?.referralCode) {
      setResolvedReferralCode(user.referralCode);
    } else if (!user) {
      setResolvedReferralCode('');
    }
  }, [user]);

  useEffect(() => {
    if (!user || !pendingReferralAfterAuth) return;
    setPendingReferralAfterAuth(false);
    setReferralModalOpen(true);
    if (!user.referralCode) {
      setLoadingReferral(true);
      void api.referrals
        .me()
        .then((dash) => setResolvedReferralCode(dash.referralCode))
        .catch(() => undefined)
        .finally(() => setLoadingReferral(false));
    }
  }, [user, pendingReferralAfterAuth]);

  function handleReferBadgeClick() {
    if (!user) {
      setPendingReferralAfterAuth(true);
      onOpenAuth();
      return;
    }
    setReferralModalOpen(true);
    if (!resolvedReferralCode && !user.referralCode) {
      setLoadingReferral(true);
      void api.referrals
        .me()
        .then((dash) => setResolvedReferralCode(dash.referralCode))
        .catch(() => undefined)
        .finally(() => setLoadingReferral(false));
    }
  }

  const activeReferralCode = resolvedReferralCode || user?.referralCode || '';
  const referralInviteUrl =
    typeof window !== 'undefined' && activeReferralCode
      ? `${window.location.origin}/?ref=${encodeURIComponent(activeReferralCode)}`
      : '';

  async function handleCopyReferral(value: string, type: 'code' | 'link') {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(type);
      window.setTimeout(() => setCopiedField(null), 2000);
    } catch {
      // ignore clipboard errors
    }
  }

  async function handleShareReferral() {
    if (!activeReferralCode || !referralInviteUrl) return;
    const shareText = `Join Indian Best Scholarship (IBS) using my Referral Code ${activeReferralCode} & compete in live quiz contests! ${referralInviteUrl}`;
    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({
          title: 'Indian Best Scholarship — Refer & Earn',
          text: shareText,
          url: referralInviteUrl,
        });
        return;
      } catch {
        // fallback to copy
      }
    }
    await handleCopyReferral(shareText, 'link');
  }

  const tier1Pct = levelPercents[0] ?? 5;
  const tier2Pct = levelPercents[1] ?? 7;
  const tier3Pct = levelPercents[2] ?? 10;
  const maxTierPct = Math.max(10, tier1Pct, tier2Pct, tier3Pct);
  const total3TierPct = Number((tier1Pct + tier2Pct + tier3Pct).toFixed(2));

  const sortedContests = [...contests]
    .sort((a, b) => a.entryFeeInr - b.entryFeeInr)
    .slice(0, 3);

  const fallbackPackages: Contest[] = [
    {
      _id: 'preview-30',
      title: 'IBS Silver Scholarship — ₹30 Package',
      subtitle: '5 Questions · Top 10 / 100 Advance',
      subject: 'All Subjects',
      entryFeeInr: 30,
      prizePoolInr: 300000,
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
            : (contest.attemptsCount ?? 0) > 0
            ? 'Play Again'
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

              {/* Exam Fee */}
              <div>
                <p className="text-[10px] sm:text-xs font-semibold text-white leading-tight">
                  Exam Fee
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

              {/* Dark Inset Scholarship Box */}
              <div className={`ibs-ref-winbox ${winBorderCls} w-full px-1.5 sm:px-2.5 py-1.5 sm:py-2`}>
                <p className="text-[9.5px] sm:text-xs font-semibold text-white leading-tight">
                  Scholarship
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

      {/* 5B. Refer Others Badge + 3-Level Education Outreach Rewards Showcase */}
      <section aria-label="Education Outreach Rewards Program" className="pt-4 sm:pt-5">
        <div className="ibs-ref-card ibs-ref-card-3 pt-6 sm:pt-6 pb-3.5 sm:pb-4 px-2.5 sm:px-5 space-y-3">
          {/* Interactive Overlapping Crown Badge */}
          <button
            type="button"
            onClick={handleReferBadgeClick}
            className="absolute -top-3.5 sm:-top-3.5 left-1/2 -translate-x-1/2 z-10 ibs-ref-chip-3 w-max max-w-[92%] rounded-full px-3 sm:px-5 py-1 text-[10px] sm:text-xs font-extrabold text-[#1f1200] inline-flex items-center justify-center gap-1.5 text-center leading-tight shadow-[0_0_16px_rgba(245,158,11,0.85)] hover:brightness-110 transition-all cursor-pointer"
          >
            <Gift className="w-3.5 h-3.5 shrink-0" />
            <span>Refer others to help shape India&apos;s future.</span>
          </button>

          {/* Header & Primary Action CTA */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5 min-w-0">
              <img
                src={refFeatRewardsImg}
                alt="Education Outreach Rewards Trophy"
                referrerPolicy="no-referrer"
                className="w-10 h-9 sm:w-12 sm:h-10 object-contain shrink-0"
              />
              <div className="min-w-0">
                <h2 className="text-sm sm:text-lg font-extrabold text-white leading-tight text-balance">
                  Get Up to <span className="italic text-[#ffd84a] tabular-nums">{total3TierPct}%</span> Education Outreach Rewards
                </h2>
                <p className="text-[11px] sm:text-xs text-[#fde68a] leading-snug">
                  {user
                    ? activeReferralCode
                      ? `Your Code: ${activeReferralCode} · Tap to share invite link`
                      : 'Tap to generate and share your personal referral link'
                    : 'Sign up first to unlock your personal referral code & invite link'}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={handleReferBadgeClick}
              className="ibs-ref-join-3 min-h-[40px] sm:min-h-[44px] rounded-full px-4 py-2 text-xs sm:text-sm font-extrabold inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 hover:brightness-105 active:translate-y-[1px] transition-all"
            >
              <span>{user ? 'Get Referral Link' : 'Refer & Sign Up'}</span>
              <span aria-hidden="true">→</span>
            </button>
          </div>

          {/* 3-Level Escalating Commission Chart (5% -> 7% -> 10%) */}
          <div className="grid grid-cols-3 gap-1.5 sm:gap-3">
            {[
              {
                level: 1,
                pct: tier1Pct,
                label: 'Direct Invite',
                borderCls: 'border-[#2d9bff]',
                accentHex: '#38bdf8',
                textCls: 'text-[#7dd3fc]',
              },
              {
                level: 2,
                pct: tier2Pct,
                label: '2nd Tier Team',
                borderCls: 'border-[#a855f7]',
                accentHex: '#c084fc',
                textCls: 'text-[#e9d5ff]',
              },
              {
                level: 3,
                pct: tier3Pct,
                label: '3rd Tier Team',
                borderCls: 'border-[#f59e0b]',
                accentHex: '#fbbf24',
                textCls: 'text-[#fde68a]',
              },
            ].map((tier) => {
              const barPct = Math.max(18, Math.min(100, Math.round((tier.pct / maxTierPct) * 100)));
              return (
                <button
                  key={tier.level}
                  type="button"
                  onClick={handleReferBadgeClick}
                  className={`ibs-ref-winbox ${tier.borderCls} p-2 sm:p-3 text-left space-y-1.5 hover:brightness-110 transition-all cursor-pointer`}
                >
                  <div className="flex items-start justify-between gap-1">
                    <span className={`text-[10px] sm:text-xs font-bold ${tier.textCls} leading-tight`}>
                      {getReferralLevelTitle(tier.level)}
                    </span>
                    <span className="text-[10px] sm:text-xs font-semibold text-white/75 tabular-nums whitespace-nowrap shrink-0">
                      ₹{tier.pct}/₹100
                    </span>
                  </div>

                  <p className="text-xl sm:text-3xl font-extrabold text-white tabular-nums leading-none">
                    {tier.pct}%
                  </p>

                  {/* Proportional Commission Chart Bar */}
                  <svg
                    viewBox="0 0 100 6"
                    preserveAspectRatio="none"
                    aria-hidden="true"
                    className="w-full h-1.5 rounded-full overflow-hidden block"
                  >
                    <rect x="0" y="0" width="100" height="6" fill="rgba(255,255,255,0.12)" />
                    <rect x="0" y="0" width={barPct} height="6" fill={tier.accentHex} />
                  </svg>

                  <p className="text-[9.5px] sm:text-[11px] font-medium text-[#cbd5ff] truncate">
                    Level {tier.level} · {tier.label}
                  </p>
                </button>
              );
            })}
          </div>
        </div>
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

      {/* Referral Link & Invite Modal (opens for signed-in users immediately or right after sign-up) */}
      {referralModalOpen && user && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="home-referral-modal-title"
          className="fixed inset-0 z-50 bg-[#030620]/85 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4"
          onClick={() => setReferralModalOpen(false)}
        >
          <div
            className="stage-card w-full max-w-md p-5 sm:p-6 space-y-4 text-left"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-[#f5c542]/15 border border-[#f5c542] text-[#ffd45a] flex items-center justify-center shrink-0">
                  <Gift className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h3
                    id="home-referral-modal-title"
                    className="stage-heading font-display text-base sm:text-lg font-black leading-snug"
                  >
                    Refer others to help shape India&apos;s future.
                  </h3>
                  <p className="text-[11px] text-[#cbd5ff] leading-snug">
                    {getReferralLevelTitle(1)}: {tier1Pct}% · {getReferralLevelTitle(2)}: {tier2Pct}% · {getReferralLevelTitle(3)}: {tier3Pct}%
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setReferralModalOpen(false)}
                aria-label="Close referral popup"
                className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {loadingReferral ? (
              <div className="stage-subcard p-4 text-center text-xs text-[#b9c3ff]">
                Generating your personal referral code...
              </div>
            ) : (
              <div className="space-y-3">
                <div className="stage-subcard p-3.5 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-[11px] font-semibold text-[#b9c3ff]">Your Referral Code</p>
                    <p className="font-mono text-lg font-black text-[#ffd45a] tracking-wider truncate">
                      {activeReferralCode || 'IBS-MEMBER'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleCopyReferral(activeReferralCode, 'code')}
                    className="stage-btn min-h-[40px] px-3.5 py-2 text-xs inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                  >
                    {copiedField === 'code' ? (
                      <Check className="w-3.5 h-3.5 text-[#4ade80]" />
                    ) : (
                      <Copy className="w-3.5 h-3.5 text-[#ffd45a]" />
                    )}
                    <span>{copiedField === 'code' ? 'Copied' : 'Copy Code'}</span>
                  </button>
                </div>

                <div className="stage-subcard p-3.5 space-y-2">
                  <p className="text-[11px] font-semibold text-[#b9c3ff]">Personal Invite Link</p>
                  <p className="font-mono text-xs text-white break-all bg-[#050a3a]/80 border border-white/10 rounded-lg px-2.5 py-2">
                    {referralInviteUrl}
                  </p>
                  <div className="grid grid-cols-2 gap-2 pt-0.5">
                    <button
                      type="button"
                      onClick={() => void handleCopyReferral(referralInviteUrl, 'link')}
                      className="stage-btn-gold min-h-[42px] px-3 py-2 text-xs font-extrabold inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
                    >
                      {copiedField === 'link' ? (
                        <Check className="w-3.5 h-3.5" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      <span>{copiedField === 'link' ? 'Link Copied' : 'Copy Link'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleShareReferral()}
                      className="stage-btn min-h-[42px] px-3 py-2 text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
                    >
                      <Share2 className="w-3.5 h-3.5 text-[#7dd3fc]" />
                      <span>Share Invite</span>
                    </button>
                  </div>
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={() => {
                setReferralModalOpen(false);
                onNavigate('rewards');
              }}
              className="w-full min-h-[44px] px-4 py-2.5 rounded-full bg-gradient-to-b from-[#22c55e] to-[#15803d] border border-[#86efac] text-white text-xs sm:text-sm font-extrabold inline-flex items-center justify-center gap-1.5 hover:brightness-105 transition-all"
            >
              <span>Open Rewards &amp; Withdraw Wallet →</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
