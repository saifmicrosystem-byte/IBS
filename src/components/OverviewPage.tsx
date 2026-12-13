import { useCallback, useEffect, useState } from 'react';
import {
  Award,
  Bell,
  BookOpen,
  Check,
  ChevronDown,
  ClipboardCheck,
  Coins,
  School,
  ShieldCheck,
  Wallet,
} from 'lucide-react';
import { api } from '../lib/api';
import { CertificateVerifierModal } from './CredentialModals';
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
import type {
  AppView,
  Contest,
  DailyCheckinStatus,
  PlatformStats,
  UserProfile,
  WinnersWallEntry,
} from '../types';

interface OverviewPageProps {
  stats: PlatformStats | null;
  contests: Contest[];
  user: UserProfile | null;
  lang: LangCode;
  selectedState: string;
  lastRealtimeTick?: number;
  onChangeLang: (lang: LangCode) => void;
  onChangeState: (state: string) => void;
  onNavigate: (view: AppView) => void;
  onOpenStudyHub?: (tab: 'mistakes' | 'revision' | 'alerts' | 'batches') => void;
  onSelectContest: (contest: Contest) => void;
  onOpenAuth: () => void;
  onOpenCameraCheck: () => void;
  onAuthenticated: (user: UserProfile) => void;
  onRefreshProfile?: () => void;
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
  lastRealtimeTick = 0,
  onChangeLang,
  onChangeState,
  onNavigate,
  onOpenStudyHub,
  onSelectContest,
  onOpenAuth,
  onOpenCameraCheck,
  onAuthenticated,
  onRefreshProfile,
}: OverviewPageProps) {
  const t = STAGE_I18N[lang];
  const [moreLangOpen, setMoreLangOpen] = useState(false);

  const [checkinStatus, setCheckinStatus] = useState<DailyCheckinStatus | null>(null);
  const [checkinClaiming, setCheckinClaiming] = useState(false);
  const [checkinError, setCheckinError] = useState('');
  const [pendingCheckinAfterAuth, setPendingCheckinAfterAuth] = useState(false);
  const [coinAnimNonce, setCoinAnimNonce] = useState(0);
  const [showCoinBurst, setShowCoinBurst] = useState(false);
  const [walletPopActive, setWalletPopActive] = useState(false);
  const [winnersWall, setWinnersWall] = useState<WinnersWallEntry[]>([]);
  const [verifyCertCode, setVerifyCertCode] = useState<string | null>(null);

  const loadCheckinStatus = useCallback(async () => {
    try {
      const [status, wallRes] = await Promise.all([
        api.referrals.checkinStatus(),
        api.studyHub.getWinnersWall().catch(() => null),
      ]);
      setCheckinStatus(status);
      if (wallRes?.winners) setWinnersWall(wallRes.winners.slice(0, 6));
    } catch {
      // ignore transient error
    }
  }, []);

  useEffect(() => {
    void loadCheckinStatus();
  }, [loadCheckinStatus, user?.id, lastRealtimeTick]);

  const handleClaimDailyCheckin = useCallback(async () => {
    if (!user) {
      setPendingCheckinAfterAuth(true);
      onOpenAuth();
      return;
    }
    if (checkinClaiming) return;
    setCheckinError('');
    setCheckinClaiming(true);
    try {
      const res = await api.referrals.claimCheckin();
      setCheckinStatus(res.status);
      setCoinAnimNonce((n) => n + 1);
      setShowCoinBurst(true);
      setWalletPopActive(true);
      window.setTimeout(() => setWalletPopActive(false), 650);
      window.setTimeout(() => setShowCoinBurst(false), 1600);
      onAuthenticated({
        ...user,
        bonusBalanceInr: res.status.bonusBalanceInr,
        checkinDaysCount: res.status.completedDays,
      });
      onRefreshProfile?.();
    } catch (err) {
      setCheckinError(err instanceof Error ? err.message : 'Unable to claim daily check-in reward');
    } finally {
      setCheckinClaiming(false);
    }
  }, [user, checkinClaiming, onOpenAuth, onAuthenticated, onRefreshProfile]);

  useEffect(() => {
    if (!user || !pendingCheckinAfterAuth) return;
    setPendingCheckinAfterAuth(false);
    void handleClaimDailyCheckin();
  }, [user, pendingCheckinAfterAuth, handleClaimDailyCheckin]);

  const sortedContests = [...contests]
    .sort((a, b) => a.entryFeeInr - b.entryFeeInr)
    .slice(0, 3);

  const fallbackPackages: Contest[] = [
    {
      _id: 'preview-30',
      title: 'IBS Silver Scholarship — ₹30 Package',
      subtitle: '5 Questions · L1 (100→10→1) · L2–3 (10→1) · L4 Prizes',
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
      subtitle: '5 Questions · L1 (100→10→1) · L2–3 (10→1) · L4 Prizes',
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
      subtitle: '5 Questions · L1 (100→10→1) · L2–3 (10→1) · L4 Prizes',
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
          alt="India's Best Scholarship National Quiz Contest — Play Learn Compete Win"
          referrerPolicy="no-referrer"
          className="w-full aspect-[1024/363] object-cover block"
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

      {/* 3B. Slim Daily Check-In Bar (Days 1–7 -> up to 50 Days, Direct Tap on Day Tile) */}
      {(() => {
        const defaultSlots = Array.from({ length: 7 }, (_, i) => ({
          day: i + 1,
          rewardInr: 1,
          status: (i === 0 ? 'claimable' : 'locked') as 'claimed' | 'claimable' | 'upcoming' | 'locked',
        }));
        const completedDays = checkinStatus?.completedDays ?? user?.checkinDaysCount ?? 0;
        const maxDays = checkinStatus?.maxDays ?? 50;
        const bonusBalanceInr = checkinStatus?.bonusBalanceInr ?? user?.bonusBalanceInr ?? 0;
        const canClaimToday = !user ? true : Boolean(checkinStatus?.canClaimToday ?? true);
        const slots = checkinStatus?.slots?.length ? checkinStatus.slots : defaultSlots;
        const progressPct = Math.min(100, Math.round((completedDays / maxDays) * 100));

        return (
          <section
            aria-label="Daily Check-In Rewards"
            className="ibs-ref-card ibs-ref-card-1 relative overflow-hidden px-2.5 py-2 sm:px-3.5 sm:py-2.5 space-y-2"
          >
            {/* Compact Single-Line Header + Animated Bonus Wallet */}
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg bg-gradient-to-br from-[#ffe27a] to-[#d97706] border border-[#fff3b0] text-[#2a1800] flex items-center justify-center shadow-[0_0_10px_rgba(245,197,66,0.6)] shrink-0">
                  <Coins className="w-4 h-4" />
                </div>
                <div className="min-w-0 leading-tight">
                  <div className="flex items-center gap-1.5">
                    <h2 className="text-xs sm:text-sm font-extrabold text-white truncate">
                      Daily Check-In
                    </h2>
                    <span className="text-[10px] sm:text-[11px] font-mono font-bold text-[#ffd34d] tabular-nums shrink-0">
                      {completedDays}/{maxDays}d
                    </span>
                  </div>
                  <p className="text-[9.5px] sm:text-[10.5px] text-[#bfdbfe] truncate">
                    Tap day for ₹1 Coin · Paid entry only
                  </p>
                </div>
              </div>

              {/* Animated Bonus Wallet Counter */}
              <div className="relative shrink-0">
                {showCoinBurst && (
                  <div
                    key={`burst-${coinAnimNonce}`}
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center"
                  >
                    <span className="ibs-coin-fly inline-flex items-center justify-center w-6 h-6 rounded-full bg-gradient-to-b from-[#fff3b0] to-[#f59e0b] border-2 border-white text-[#2a1800] text-[10px] font-black shadow-[0_0_14px_rgba(255,211,77,0.95)]">
                      ₹1
                    </span>
                    <span className="ibs-coin-float absolute -top-4 right-0 whitespace-nowrap text-[11px] font-extrabold text-[#4ade80] drop-shadow-[0_2px_6px_rgba(0,0,0,0.9)]">
                      +₹1 Coin!
                    </span>
                  </div>
                )}

                <div
                  className={`ibs-ref-winbox border-[#f59e0b] px-2.5 py-1 flex items-center gap-1.5 ${
                    walletPopActive ? 'ibs-wallet-pop border-[#4ade80]' : ''
                  }`}
                >
                  <Wallet className="w-3.5 h-3.5 text-[#ffd34d] shrink-0" />
                  <span className="text-xs sm:text-sm font-extrabold text-[#4ade80] tabular-nums">
                    ₹{bonusBalanceInr.toLocaleString('en-IN')}
                  </span>
                  <span className="text-[9px] sm:text-[10px] font-semibold text-[#fde68a] whitespace-nowrap">
                    Coins
                  </span>
                </div>
              </div>
            </div>

            {/* Slim 7-Day Direct-Tap Tiles */}
            <div className="grid grid-cols-7 gap-1 sm:gap-1.5">
              {slots.map((slot) => {
                const isClaimed = slot.status === 'claimed';
                const isClaimable = slot.status === 'claimable' || (!user && slot.day === 1);
                const isUpcoming = slot.status === 'upcoming';
                const clickable = isClaimable && canClaimToday && !checkinClaiming;

                return (
                  <button
                    key={slot.day}
                    type="button"
                    disabled={!clickable}
                    onClick={() => {
                      if (clickable) void handleClaimDailyCheckin();
                    }}
                    aria-label={`Day ${slot.day} reward ₹${slot.rewardInr}`}
                    className={`min-h-[46px] sm:min-h-[52px] rounded-lg border px-0.5 py-1 flex flex-col items-center justify-center gap-0.5 text-center transition-all ${
                      isClaimed
                        ? 'bg-[#14532d]/85 border-[#4ade80] text-white shadow-[0_0_10px_rgba(74,222,128,0.28)]'
                        : isClaimable
                        ? 'bg-gradient-to-b from-[#4c1d95]/95 to-[#1e1b6b] border-[#ffd34d] text-white shadow-[0_0_12px_rgba(255,211,77,0.5)] cursor-pointer hover:brightness-110 active:scale-95'
                        : isUpcoming
                        ? 'bg-[#172554]/85 border-[#7dd3fc]/60 text-[#dbeafe] cursor-default'
                        : 'bg-[#050b38]/80 border-[#3d6bff]/40 text-[#93c5fd] opacity-80 cursor-default'
                    }`}
                  >
                    <span className="text-[8.5px] sm:text-[9.5px] font-bold leading-none whitespace-nowrap">
                      D{slot.day}
                    </span>

                    <div
                      className={`w-5 h-5 sm:w-6 sm:h-6 rounded-full flex items-center justify-center text-[9.5px] sm:text-[11px] font-black leading-none ${
                        isClaimed
                          ? 'bg-[#22c55e] text-white'
                          : isClaimable
                          ? 'ibs-coin-idle bg-gradient-to-b from-[#fff3b0] to-[#f59e0b] text-[#2a1800] border border-white'
                          : 'bg-[#0d1c7a] border border-[#5a9bff]/45 text-[#ffd34d]'
                      }`}
                    >
                      {isClaimed ? (
                        <Check className="w-3 h-3 stroke-[3]" />
                      ) : (
                        `₹${slot.rewardInr}`
                      )}
                    </div>
                  </button>
                );
              })}
            </div>

            {checkinError && (
              <p className="text-[10.5px] font-bold text-[#ff8a96] leading-tight">
                {checkinError}
              </p>
            )}

            {/* Slim Glowing Streak Hairline */}
            <div className="h-1 w-full rounded-full bg-[#050a3a] overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-[#ffd34d] via-[#fbbf24] to-[#4ade80] transition-all duration-300"
                style={{ width: `${Math.max(3, progressPct)}%` }}
              />
            </div>
          </section>
        );
      })()}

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
                {stats ? (stats.usersCount >= 10 ? `${stats.usersCount}+` : `${stats.usersCount}`) : 'Active'}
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

      {/* 7. Student Study Hub, Alerts & School Batch Shortcuts */}
      <section aria-label="Study and Alerts Hub" className="ibs-ref-card ibs-ref-card-1 p-3 sm:p-4 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h2 className="text-xs sm:text-sm font-extrabold text-white truncate">
              Study, Exam Alerts &amp; School Batch Hub
            </h2>
            <p className="text-[10px] sm:text-xs text-[#bfdbfe] truncate">
              Class 5–12 Formulas · Mistakes Notebook · Govt Scholarships · Teacher Batches
            </p>
          </div>
          <button
            type="button"
            onClick={() => (onOpenStudyHub ? onOpenStudyHub('revision') : onNavigate('studyhub'))}
            className="text-[11px] font-bold text-[#ffd34d] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
          >
            Open Hub →
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 sm:gap-2">
          {[
            {
              tab: 'revision' as const,
              title: '5–12 Formulas',
              sub: 'Chapter Vault',
              icon: BookOpen,
              cls: 'border-[#38bdf8]/60 text-[#7dd3fc]',
            },
            {
              tab: 'mistakes' as const,
              title: 'Mistake Notes',
              sub: 'Revise Wrong Qs',
              icon: ClipboardCheck,
              cls: 'border-[#c084fc]/60 text-[#e9d5ff]',
            },
            {
              tab: 'alerts' as const,
              title: 'Exam Alerts',
              sub: 'NMMS · NSP · SOF',
              icon: Bell,
              cls: 'border-[#fbbf24]/60 text-[#ffd34d]',
            },
            {
              tab: 'batches' as const,
              title: 'School Batch',
              sub: 'Teacher Code',
              icon: School,
              cls: 'border-[#4ade80]/60 text-[#86efac]',
            },
          ].map((tile) => {
            const Icon = tile.icon;
            return (
              <button
                key={tile.tab}
                type="button"
                onClick={() => (onOpenStudyHub ? onOpenStudyHub(tile.tab) : onNavigate('studyhub'))}
                className={`ibs-ref-winbox ${tile.cls} p-2.5 text-left flex items-center gap-2 hover:brightness-110 transition-all cursor-pointer`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <div className="min-w-0 leading-tight">
                  <p className="text-[11px] sm:text-xs font-extrabold text-white truncate">
                    {tile.title}
                  </p>
                  <p className="text-[9.5px] sm:text-[10.5px] opacity-90 truncate">{tile.sub}</p>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* 8. Verified Scholarship Winners Wall */}
      <section aria-label="Verified Scholarship Winners Wall" className="ibs-ref-bar p-3 sm:p-4 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Award className="w-4 h-4 text-[#ffd34d] shrink-0" />
            <div className="min-w-0">
              <h2 className="text-xs sm:text-sm font-extrabold text-white truncate">
                Verified Scholarship Winners Wall
              </h2>
              <p className="text-[10px] sm:text-xs text-[#bfdbfe] truncate">
                QR-authenticated merit rankers &amp; level qualifiers
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onNavigate('leaderboard')}
            className="stage-btn min-h-[34px] px-3 py-1 text-[11px] font-bold text-[#ffd34d] whitespace-nowrap shrink-0 cursor-pointer"
          >
            Winners Wall &amp; Verify →
          </button>
        </div>

        {winnersWall.length === 0 ? (
          <div className="rounded-xl bg-[#050a3a]/70 border border-[#3d6bff]/40 p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-[#dbeafe]">
              Complete any paid contest to earn your Rank &amp; QR-Verified Merit Certificate on the Wall!
            </span>
            <button
              type="button"
              onClick={() => onNavigate('leaderboard')}
              className="text-xs font-bold text-[#ffd34d] hover:underline whitespace-nowrap"
            >
              Verify Certificate ID →
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {winnersWall.map((w) => (
              <div
                key={w.attemptId}
                className="rounded-xl bg-[#050a3a]/75 border border-[#5a9bff]/45 p-2.5 flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <p className="text-xs font-extrabold text-white truncate flex items-center gap-1">
                    <ShieldCheck className="w-3.5 h-3.5 text-[#4ade80] shrink-0" />
                    <span className="truncate">{w.userName}</span>
                  </p>
                  <p className="text-[10px] text-[#93c5fd] truncate">
                    {w.state} · L{w.level} Rank #{w.rank} · {w.score}/{w.maxScore}
                  </p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {w.scholarshipAwardInr > 0 && (
                    <span className="font-mono text-xs font-black text-[#4ade80] tabular-nums">
                      ₹{w.scholarshipAwardInr.toLocaleString('en-IN')}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => setVerifyCertCode(w.certCode)}
                    className="min-h-[30px] px-2.5 py-0.5 rounded-full border border-[#ffd34d]/60 bg-[#0d1c7a] text-[10.5px] font-bold text-[#ffd34d] whitespace-nowrap cursor-pointer hover:brightness-110"
                  >
                    Verify QR
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <CertificateVerifierModal
        certCode={verifyCertCode}
        onClose={() => setVerifyCertCode(null)}
      />
    </div>
  );
}
