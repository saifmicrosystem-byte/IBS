import { useCallback, useEffect, useState } from 'react';
import { Check, ChevronDown, Coins, Copy, Gift, Lock, Share2, Wallet, X } from 'lucide-react';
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
import type { AppView, Contest, DailyCheckinStatus, PlatformStats, UserProfile } from '../types';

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
  onSelectContest,
  onOpenAuth,
  onOpenCameraCheck,
  onAuthenticated,
  onRefreshProfile,
}: OverviewPageProps) {
  const t = STAGE_I18N[lang];
  const [moreLangOpen, setMoreLangOpen] = useState(false);
  const [levelPercents, setLevelPercents] = useState<number[]>([5, 7, 10]);
  const [sponsorEnabled, setSponsorEnabled] = useState(true);
  const [sponsorPercent, setSponsorPercent] = useState(5);
  const [incomeShareEnabled, setIncomeShareEnabled] = useState(true);
  const [incomeSharePercents, setIncomeSharePercents] = useState<number[]>([6, 6, 6]);
  const [referralModalOpen, setReferralModalOpen] = useState(false);
  const [pendingReferralAfterAuth, setPendingReferralAfterAuth] = useState(false);
  const [resolvedReferralCode, setResolvedReferralCode] = useState('');
  const [resolvedReferralUnlocked, setResolvedReferralUnlocked] = useState<boolean | null>(null);
  const [resolvedAccountTier, setResolvedAccountTier] = useState<'none' | 'student' | 'associate'>(
    user?.accountTier || 'none'
  );
  const [studentRewardPkg30, setStudentRewardPkg30] = useState(5);
  const [studentRewardPkg50, setStudentRewardPkg50] = useState(8);
  const [studentRewardPkg100, setStudentRewardPkg100] = useState(15);
  const [loadingReferral, setLoadingReferral] = useState(false);
  const [copiedField, setCopiedField] = useState<'code' | 'link' | null>(null);

  const [checkinStatus, setCheckinStatus] = useState<DailyCheckinStatus | null>(null);
  const [checkinClaiming, setCheckinClaiming] = useState(false);
  const [checkinError, setCheckinError] = useState('');
  const [pendingCheckinAfterAuth, setPendingCheckinAfterAuth] = useState(false);
  const [coinAnimNonce, setCoinAnimNonce] = useState(0);
  const [showCoinBurst, setShowCoinBurst] = useState(false);
  const [walletPopActive, setWalletPopActive] = useState(false);

  useEffect(() => {
    let active = true;
    void api.referrals
      .program()
      .then((prog) => {
        if (!active) return;
        if (Array.isArray(prog.levelPercents) && prog.levelPercents.length >= 1) {
          setLevelPercents(prog.levelPercents);
        }
        if (typeof prog.sponsorEnabled === 'boolean') {
          setSponsorEnabled(prog.sponsorEnabled);
        }
        if (typeof prog.sponsorPercent === 'number') {
          setSponsorPercent(prog.sponsorPercent);
        }
        if (typeof prog.incomeShareEnabled === 'boolean') {
          setIncomeShareEnabled(prog.incomeShareEnabled);
        }
        if (Array.isArray(prog.incomeSharePercents) && prog.incomeSharePercents.length > 0) {
          setIncomeSharePercents(prog.incomeSharePercents.slice(0, prog.incomeShareMaxLevels || prog.incomeSharePercents.length));
        }
        if (typeof prog.studentRewardPkg30Inr === 'number') setStudentRewardPkg30(prog.studentRewardPkg30Inr);
        if (typeof prog.studentRewardPkg50Inr === 'number') setStudentRewardPkg50(prog.studentRewardPkg50Inr);
        if (typeof prog.studentRewardPkg100Inr === 'number') setStudentRewardPkg100(prog.studentRewardPkg100Inr);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [lastRealtimeTick]);

  useEffect(() => {
    if (!user) {
      setResolvedReferralCode('');
      setResolvedReferralUnlocked(null);
      setResolvedAccountTier('none');
      return;
    }
    setResolvedReferralUnlocked(Boolean(user.referralUnlocked));
    setResolvedReferralCode(user.referralUnlocked && user.referralCode ? user.referralCode : '');
    setResolvedAccountTier(user.accountTier || (user.referralUnlocked ? 'associate' : 'none'));
    let active = true;
    void api.referrals
      .me()
      .then((dash) => {
        if (!active) return;
        setResolvedReferralUnlocked(Boolean(dash.referralUnlocked));
        setResolvedReferralCode(dash.referralUnlocked && dash.referralCode ? dash.referralCode : '');
        setResolvedAccountTier(dash.accountTier || 'none');
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [user, lastRealtimeTick]);

  const loadCheckinStatus = useCallback(async () => {
    try {
      const status = await api.referrals.checkinStatus();
      setCheckinStatus(status);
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

  useEffect(() => {
    if (!user || !pendingReferralAfterAuth) return;
    setPendingReferralAfterAuth(false);
    setReferralModalOpen(true);
    setLoadingReferral(true);
    void api.referrals
      .me()
      .then((dash) => {
        setResolvedReferralUnlocked(Boolean(dash.referralUnlocked));
        setResolvedReferralCode(dash.referralUnlocked && dash.referralCode ? dash.referralCode : '');
        setResolvedAccountTier(dash.accountTier || 'none');
      })
      .catch(() => undefined)
      .finally(() => setLoadingReferral(false));
  }, [user, pendingReferralAfterAuth]);

  function handleReferBadgeClick() {
    if (!user) {
      setPendingReferralAfterAuth(true);
      onOpenAuth();
      return;
    }
    setReferralModalOpen(true);
    setLoadingReferral(true);
    void api.referrals
      .me()
      .then((dash) => {
        setResolvedReferralUnlocked(Boolean(dash.referralUnlocked));
        setResolvedReferralCode(dash.referralUnlocked && dash.referralCode ? dash.referralCode : '');
        setResolvedAccountTier(dash.accountTier || 'none');
      })
      .catch(() => undefined)
      .finally(() => setLoadingReferral(false));
  }

  const isReferralUnlocked = Boolean(resolvedReferralUnlocked ?? user?.referralUnlocked);
  const activeReferralCode = isReferralUnlocked ? (resolvedReferralCode || user?.referralCode || '') : '';
  const referralInviteUrl =
    typeof window !== 'undefined' && isReferralUnlocked && activeReferralCode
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
    const shareText = `Join India's Best Scholarship (IBS) using my Referral Code ${activeReferralCode} & compete in live quiz contests! ${referralInviteUrl}`;
    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({
          title: "India's Best Scholarship — Refer & Earn",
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

  const activeSponsorPct = sponsorEnabled ? sponsorPercent : 0;
  const tier1Pct = levelPercents[0] ?? 5;
  const tier2Pct = levelPercents[1] ?? 7;
  const tier3Pct = levelPercents[2] ?? 10;
  const maxTierPct = Math.max(10, activeSponsorPct, tier1Pct, tier2Pct, tier3Pct);
  const total3TierPct = Number((activeSponsorPct + tier1Pct + tier2Pct + tier3Pct).toFixed(2));
  const incomeShareSummary = incomeSharePercents.join('% · ');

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
  const diamondContest =
    displayContests.find((c) => c.entryFeeInr >= 100) ?? displayContests[displayContests.length - 1];
  const isDiamondPending = diamondContest?.paymentStatus === 'pending_approval';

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
                    ? isReferralUnlocked && activeReferralCode
                      ? resolvedAccountTier === 'student'
                        ? `Student Code: ${activeReferralCode} · Earn ₹${studentRewardPkg30}–₹${studentRewardPkg100} Coins for Re-Entry & Gifts · ₹100 unlocks Cash Withdrawal`
                        : `Associate Code: ${activeReferralCode} · Cash Income & Bank/UPI Withdrawal Unlocked`
                      : isDiamondPending
                      ? '⏳ Package UTR pending Admin approval · Link unlocks right after verification'
                      : '₹30/₹50 unlocks Student Gifts & Re-Entry Link · ₹100 unlocks Full Associate Cash Income'
                    : '₹30/₹50 Students win Referral Gifts & Re-Entry · ₹100 Associates earn Cash Income'}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={handleReferBadgeClick}
              className="ibs-ref-join-3 min-h-[40px] sm:min-h-[44px] rounded-full px-4 py-2 text-xs sm:text-sm font-extrabold inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 hover:brightness-105 active:translate-y-[1px] transition-all"
            >
              <span>
                {!user
                  ? 'Refer & Sign Up'
                  : isReferralUnlocked
                  ? 'Get Referral Link'
                  : 'Unlock Referral Link'}
              </span>
              <span aria-hidden="true">→</span>
            </button>
          </div>

          {/* Sponsor + 3-Level Escalating Commission Chart (5% + 5% -> 7% -> 10%) */}
          <div className={`grid grid-cols-2 ${sponsorEnabled ? 'sm:grid-cols-4' : 'sm:grid-cols-3'} gap-1.5 sm:gap-2.5`}>
            {[
              ...(sponsorEnabled
                ? [
                    {
                      key: 'sponsor',
                      title: 'Sponsor Income',
                      pct: activeSponsorPct,
                      sub: 'Direct Referrer Bonus',
                      borderCls: 'border-[#22c55e]',
                      accentHex: '#4ade80',
                      textCls: 'text-[#86efac]',
                    },
                  ]
                : []),
              {
                key: 'level-1',
                title: getReferralLevelTitle(1),
                pct: tier1Pct,
                sub: 'Level 1 · Direct Invite',
                borderCls: 'border-[#2d9bff]',
                accentHex: '#38bdf8',
                textCls: 'text-[#7dd3fc]',
              },
              {
                key: 'level-2',
                title: getReferralLevelTitle(2),
                pct: tier2Pct,
                sub: 'Level 2 · 2nd Tier Team',
                borderCls: 'border-[#a855f7]',
                accentHex: '#c084fc',
                textCls: 'text-[#e9d5ff]',
              },
              {
                key: 'level-3',
                title: getReferralLevelTitle(3),
                pct: tier3Pct,
                sub: 'Level 3 · 3rd Tier Team',
                borderCls: 'border-[#f59e0b]',
                accentHex: '#fbbf24',
                textCls: 'text-[#fde68a]',
              },
            ].map((tier) => {
              const barPct = Math.max(18, Math.min(100, Math.round((tier.pct / maxTierPct) * 100)));
              return (
                <button
                  key={tier.key}
                  type="button"
                  onClick={handleReferBadgeClick}
                  className={`ibs-ref-winbox ${tier.borderCls} p-2 sm:p-3 text-left space-y-1.5 hover:brightness-110 transition-all cursor-pointer`}
                >
                  <div className="flex items-start justify-between gap-1">
                    <span className={`text-[10px] sm:text-xs font-bold ${tier.textCls} leading-tight`}>
                      {tier.title}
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
                    {tier.sub}
                  </p>
                </button>
              );
            })}
          </div>

          {incomeShareEnabled && incomeSharePercents.length > 0 && (
            <button
              type="button"
              onClick={handleReferBadgeClick}
              className="w-full stage-subcard px-3 py-2 border-[#c084fc]/50 flex flex-wrap items-center justify-between gap-2 text-left hover:brightness-110 transition-all cursor-pointer"
            >
              <div className="min-w-0">
                <p className="text-[11px] sm:text-xs font-extrabold text-[#e9d5ff]">
                  Team Monthly Income Royalty · {incomeSharePercents.length} Levels ({incomeShareSummary}%)
                </p>
                <p className="text-[10px] sm:text-[11px] text-[#cbd5ff]">
                  Official Associates (₹100 Package) automatically receive {incomeSharePercents[0] ?? 6}% team income share across {incomeSharePercents.length} levels.
                </p>
              </div>
              <span className="text-[11px] font-mono font-black text-[#ffd84a] whitespace-nowrap">
                {incomeSharePercents.map((p, i) => `L${i + 1}:${p}%`).join(' · ')}
              </span>
            </button>
          )}

          {/* 2-Tier Summary Strip: Student vs Official Associate */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <button
              type="button"
              onClick={handleReferBadgeClick}
              className="stage-subcard p-2.5 border-[#38bdf8]/45 text-left hover:brightness-110 transition-all cursor-pointer"
            >
              <p className="text-[11px] font-extrabold text-[#7dd3fc]">
                Student Tier (₹30 / ₹50 Package)
              </p>
              <p className="text-[10px] text-[#dbeafe] leading-snug mt-0.5">
                Unlock Referral Link · Earn ₹{studentRewardPkg30}/₹{studentRewardPkg50}/₹{studentRewardPkg100} Reward Coins for Contest Re-Entry &amp; Student Gifts (Withdrawal Locked)
              </p>
            </button>
            <button
              type="button"
              onClick={handleReferBadgeClick}
              className="stage-subcard p-2.5 border-[#4ade80]/45 text-left hover:brightness-110 transition-all cursor-pointer"
            >
              <p className="text-[11px] font-extrabold text-[#86efac]">
                Official Associate (₹100 Package)
              </p>
              <p className="text-[10px] text-[#dcfce7] leading-snug mt-0.5">
                Full Sponsor + Level Income + Team Share + Rank Bonuses · Instant UPI / Bank Withdrawal Unlocked
              </p>
            </button>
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
                    {sponsorEnabled ? `Sponsor: ${activeSponsorPct}% · ` : ''}
                    {getReferralLevelTitle(1)}: {tier1Pct}% · {getReferralLevelTitle(2)}: {tier2Pct}% · {getReferralLevelTitle(3)}: {tier3Pct}%
                    {incomeShareEnabled && incomeSharePercents.length > 0
                      ? ` · Team Share: ${incomeSharePercents[0]}% × ${incomeSharePercents.length}L`
                      : ''}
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
                Checking your package &amp; referral tier...
              </div>
            ) : !isReferralUnlocked || !activeReferralCode ? (
              <div className="space-y-3">
                <div className="stage-subcard p-4 border-[#f59e0b]/60 space-y-2">
                  <div className="flex items-center gap-2 text-[#ffd45a]">
                    <Lock className="w-4 h-4 shrink-0" />
                    <p className="text-xs sm:text-sm font-extrabold">
                      Referral Link Locked (Any Paid Package Unlocks)
                    </p>
                  </div>
                  <p className="text-xs text-[#dbeafe] leading-relaxed">
                    {isDiamondPending
                      ? 'Your package UTR is pending Admin approval. Your referral link & code will unlock automatically as soon as it is verified.'
                      : `Purchase ₹30 or ₹50 to unlock your Student Referral Link (earn ₹${studentRewardPkg30}–₹${studentRewardPkg100} Reward Coins for Contest Re-Entry & Student Gifts), OR purchase ₹100 to become an Official Associate with full multi-level cash income & UPI/Bank withdrawal.`}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setReferralModalOpen(false);
                    if (diamondContest) {
                      onSelectContest(diamondContest);
                    }
                  }}
                  className="stage-btn-gold w-full min-h-[44px] px-4 py-2.5 rounded-full text-xs sm:text-sm font-extrabold inline-flex items-center justify-center gap-1.5"
                >
                  <span>
                    {isDiamondPending
                      ? 'Check Package Approval Status →'
                      : 'Choose ₹30, ₹50 or ₹100 Package →'}
                  </span>
                </button>
              </div>
            ) : (
              <div className="space-y-3">
                <div
                  className={`stage-subcard p-3 text-xs leading-relaxed ${
                    resolvedAccountTier === 'student'
                      ? 'border-[#38bdf8]/60 bg-[#0ea5e9]/10 text-[#bae6fd]'
                      : 'border-[#4ade80]/60 bg-[#16a34a]/10 text-[#dcfce7]'
                  }`}
                >
                  {resolvedAccountTier === 'student' ? (
                    <>
                      <strong className="text-[#7dd3fc]">Student Referrer Active:</strong> Earn{' '}
                      <strong className="text-[#ffd45a]">
                        ₹{studentRewardPkg30} / ₹{studentRewardPkg50} / ₹{studentRewardPkg100}
                      </strong>{' '}
                      Reward Coins per invite for Contest Re-Entry &amp; Student Gifts. Upgrade to ₹100 anytime to unlock Cash Withdrawal &amp; Level Income.
                    </>
                  ) : (
                    <>
                      <strong className="text-[#86efac]">Official Associate Active:</strong> Full Sponsor, Multi-Level Commissions, Team Share, Rank Bonuses &amp; UPI/Bank Withdrawal unlocked!
                    </>
                  )}
                </div>

                <div className="stage-subcard p-3.5 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-[11px] font-semibold text-[#b9c3ff]">Your Referral Code</p>
                    <p className="font-mono text-lg font-black text-[#ffd45a] tracking-wider truncate">
                      {activeReferralCode}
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
              <span>Open Rewards, Gifts &amp; Wallet →</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
