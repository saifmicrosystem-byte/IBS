import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Award,
  BarChart3,
  BellRing,
  Calendar,
  Check,
  Clock,
  Copy,
  Gift,
  Lock,
  LogOut,
  Receipt,
  Rocket,
  Target,
  TrendingUp,
  Trophy,
  Users,
  Wallet,
} from 'lucide-react';
import refNavProfileImg from '../assets/images/ref_nav_profile.png';
import refTrophy3Img from '../assets/images/ref_trophy_3.png';
import refStatRewardsImg from '../assets/images/ref_stat_rewards.png';
import refStatUsersImg from '../assets/images/ref_stat_users.png';
import refLbAvatar4Img from '../assets/images/ref_lb_avatar_4.png';
import refLbAvatar5Img from '../assets/images/ref_lb_avatar_5.png';
import refLbAvatar6Img from '../assets/images/ref_lb_avatar_6.png';
import refLbAvatar7Img from '../assets/images/ref_lb_avatar_7.png';
import refLbAvatar8Img from '../assets/images/ref_lb_avatar_8.png';
import refLbAvatar9Img from '../assets/images/ref_lb_avatar_9.png';
import refLbAvatar10Img from '../assets/images/ref_lb_avatar_10.png';
import quizAvatar1Img from '../assets/images/quiz_avatar_1.png';
import quizAvatar2Img from '../assets/images/quiz_avatar_2.png';
import quizAvatar3Img from '../assets/images/quiz_avatar_3.png';
import { api } from '../lib/api';
import { getReferralLevelTitle } from '../lib/referralLevels';
import type {
  AnalyticsData,
  Contest,
  PaymentRecord,
  ReferralDashboardData,
  UserProfile,
} from '../types';

interface AnalyticsPageProps {
  user: UserProfile | null;
  contests?: Contest[];
  onOpenAuth: () => void;
  onGoPractice: () => void;
  onOpenRewards: () => void;
  onUnlock100Package?: () => void;
  onEnterExamHall?: (contestId: string) => void;
  onViewLeaderboard?: (contestId: string) => void;
  onLogout: () => void;
  lastRealtimeTick: number;
}

type ProfileSectionTab = 'income' | 'performance' | 'activity';

const AVATAR_POOL = [
  quizAvatar1Img,
  quizAvatar2Img,
  quizAvatar3Img,
  refLbAvatar4Img,
  refLbAvatar5Img,
  refLbAvatar6Img,
  refLbAvatar7Img,
  refLbAvatar8Img,
  refLbAvatar9Img,
  refLbAvatar10Img,
];

function pickAvatarForUser(userId: string): string {
  let hash = 0;
  for (let i = 0; i < userId.length; i++) {
    hash = (hash * 31 + userId.charCodeAt(i)) >>> 0;
  }
  return AVATAR_POOL[hash % AVATAR_POOL.length];
}

function formatLiveScheduleIST(raw?: string | null): string {
  if (!raw) return 'Daily · 08:00 PM IST';
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return raw;
  return `${new Intl.DateTimeFormat('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
    timeZone: 'Asia/Kolkata',
  }).format(parsed)} IST`;
}

export function AnalyticsPage({
  user,
  contests = [],
  onOpenAuth,
  onGoPractice,
  onOpenRewards,
  onUnlock100Package,
  onEnterExamHall,
  onViewLeaderboard,
  onLogout,
  lastRealtimeTick,
}: AnalyticsPageProps) {
  const [data, setData] = useState<AnalyticsData | null>(null);
  const [referral, setReferral] = useState<ReferralDashboardData | null>(null);
  const [orders, setOrders] = useState<PaymentRecord[]>([]);
  const [activeTab, setActiveTab] = useState<ProfileSectionTab>('income');
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);
  const [loading, setLoading] = useState(false);

  const loadProfileData = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      const [analyticsRes, ordersRes, referralRes] = await Promise.all([
        api.analytics.me(),
        api.payments.myOrders(),
        api.referrals.me().catch(() => null),
      ]);
      setData(analyticsRes);
      setOrders(ordersRes.orders);
      if (referralRes) setReferral(referralRes);
    } catch {
      // ignore transient network errors
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    void loadProfileData();
  }, [loadProfileData, lastRealtimeTick]);

  const avatarUrl = useMemo(
    () => (user ? pickAvatarForUser(user.id) : quizAvatar1Img),
    [user]
  );

  async function handleCopyReferralCode(code: string) {
    if (!code) return;
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  }

  if (!user) {
    return (
      <div className="font-poppins max-w-[540px] sm:max-w-3xl mx-auto px-2 sm:px-4 pt-2 pb-6 space-y-3">
        <section className="ibs-ref-card ibs-ref-card-1 p-5 sm:p-8 text-center space-y-4">
          <div className="mx-auto w-16 h-16 rounded-2xl bg-[#0d1c7a]/90 border border-[#5a9bff]/60 flex items-center justify-center shadow-[0_0_20px_rgba(45,155,255,0.45)]">
            <img
              src={refNavProfileImg}
              alt="Scholar Profile"
              referrerPolicy="no-referrer"
              className="w-9 h-9 object-contain"
            />
          </div>
          <div className="space-y-1.5">
            <h1 className="text-xl sm:text-3xl font-extrabold text-white tracking-tight text-balance">
              Scholar Profile, Wallet &amp; Analytics
            </h1>
            <p className="text-xs sm:text-sm text-[#dbeafe] max-w-md mx-auto leading-relaxed">
              Sign in to check your wallet balance, referral &amp; rank reward income, exam receipts, and live performance stats.
            </p>
          </div>
          <div className="flex flex-col sm:flex-row items-center justify-center gap-2.5 pt-1">
            <button
              type="button"
              onClick={onOpenAuth}
              className="ibs-ref-join-3 min-h-[46px] w-full sm:w-auto px-6 py-2.5 rounded-full text-xs sm:text-sm font-bold whitespace-nowrap cursor-pointer"
            >
              Sign In / Create Account
            </button>
            <button
              type="button"
              onClick={onGoPractice}
              className="ibs-ref-practice-btn min-h-[46px] w-full sm:w-auto px-6 py-2.5 text-xs sm:text-sm font-bold text-white whitespace-nowrap cursor-pointer"
            >
              Free Practice →
            </button>
          </div>
        </section>
      </div>
    );
  }

  const walletBalanceInr = referral?.walletBalanceInr ?? user.walletBalanceInr ?? 0;
  const bonusBalanceInr = referral?.bonusBalanceInr ?? user.bonusBalanceInr ?? 0;
  const checkinDaysCount = referral?.checkinDaysCount ?? user.checkinDaysCount ?? 0;
  const referralIncomeInr = referral?.totalReferralEarnedInr ?? 0;
  const rankRewardInr = referral?.totalRankRewardInr ?? 0;
  const totalEarnedInr = referralIncomeInr + rankRewardInr;
  const activeRankTitle = referral?.currentRankTitle || user.currentRankTitle || 'Member';
  const isReferralUnlocked = Boolean(referral?.referralUnlocked ?? user.referralUnlocked);
  const myReferralCode = isReferralUnlocked ? (referral?.referralCode || user.referralCode || '') : '';
  const ledgerEntries = referral?.ledger ?? [];
  const scholarshipStatuses = data?.scholarshipStatuses ?? [];

  const trend = data?.trend ?? [];
  const svgW = 640;
  const svgH = 210;
  const padX = 40;
  const padY = 24;
  const plotW = svgW - padX * 2;
  const plotH = svgH - padY * 2;

  const points = trend.map((item, idx) => {
    const x =
      trend.length === 1
        ? padX + plotW / 2
        : padX + (idx / (trend.length - 1)) * plotW;
    const y =
      padY + plotH - (Math.min(100, Math.max(0, item.accuracy)) / 100) * plotH;
    return { x, y, item };
  });

  const polyline = points.map((p) => `${p.x},${p.y}`).join(' ');
  const areaPath =
    points.length > 0
      ? `M ${points[0].x},${padY + plotH} L ${points
          .map((p) => `${p.x},${p.y}`)
          .join(' L ')} L ${points[points.length - 1].x},${padY + plotH} Z`
      : '';

  return (
    <div className="font-poppins max-w-[540px] sm:max-w-3xl mx-auto px-2 sm:px-4 pt-1 pb-6 space-y-3">
      {/* 1. Scholar Profile Identity Hero Card */}
      <section className="ibs-ref-card ibs-ref-card-1 p-3.5 sm:p-5 space-y-3.5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3 sm:gap-4 min-w-0">
            <img
              src={avatarUrl}
              alt={user.name}
              referrerPolicy="no-referrer"
              className="w-14 h-14 sm:w-16 sm:h-16 rounded-full object-cover border-2 border-[#ffd34d] shadow-[0_0_16px_rgba(255,211,77,0.5)] shrink-0"
            />
            <div className="min-w-0 space-y-0.5">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <h1 className="text-lg sm:text-2xl font-extrabold text-white truncate">
                  {user.name}
                </h1>
                <span className="text-xs sm:text-sm font-bold text-[#ffd34d] whitespace-nowrap">
                  {activeRankTitle}
                </span>
              </div>
              <p className="text-[11px] sm:text-xs text-[#bfdbfe] truncate">
                {user.email}
              </p>
              <p className="text-[11px] sm:text-xs text-[#93c5fd] truncate">
                {user.state || 'All India'}
                <span aria-hidden="true"> · </span>
                {user.institution || 'Independent Scholar'}
                {referral?.sponsor ? (
                  <>
                    <span aria-hidden="true"> · </span>
                    Sponsor: {referral.sponsor.name}
                  </>
                ) : null}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onGoPractice}
              className="ibs-ref-practice-btn min-h-[44px] px-3.5 sm:px-4 py-2 text-xs sm:text-sm font-bold text-white whitespace-nowrap cursor-pointer"
            >
              Practice Now
            </button>
            <button
              type="button"
              onClick={onLogout}
              aria-label="Sign out"
              className="min-h-[44px] min-w-[44px] px-3 py-2 rounded-full border border-[#ff7b8a]/50 bg-[#e03144]/20 text-[#ffb3bc] hover:bg-[#e03144]/35 text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors"
            >
              <LogOut className="w-4 h-4 shrink-0" />
              <span className="hidden sm:inline">Sign Out</span>
            </button>
          </div>
        </div>

        {/* Referral Code & Rank Quick Strip */}
        {myReferralCode ? (
          <div className="ibs-ref-winbox border-[#2d9bff] px-3 py-2 flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-[10px] sm:text-xs font-semibold text-[#9fc5ff]">
                Your Referral Code · Rank #{data?.summary.globalRank ?? '--'}
              </p>
              <p className="font-mono text-sm sm:text-base font-extrabold text-[#ffd34d] tracking-wider tabular-nums">
                {myReferralCode}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void handleCopyReferralCode(myReferralCode)}
                className="min-h-[40px] px-3 py-1.5 rounded-full border border-[#5a9bff] bg-[#0d1c7a] hover:brightness-110 text-xs font-bold text-white inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                {copiedCode ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-[#4ade80]" />
                    <span className="text-[#4ade80]">Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5 text-[#7dd3fc]" />
                    <span>Copy Code</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={onOpenRewards}
                className="min-h-[40px] px-3 py-1.5 rounded-full ibs-ref-join-3 text-xs font-bold whitespace-nowrap cursor-pointer"
              >
                Refer &amp; Earn →
              </button>
            </div>
          </div>
        ) : (
          <div className="ibs-ref-winbox border-[#f59e0b]/70 px-3 py-2 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Lock className="w-4 h-4 text-[#ffd34d] shrink-0" />
              <div className="min-w-0">
                <p className="text-[10px] sm:text-xs font-semibold text-[#ffe69a]">
                  Referral Link Locked · Rank #{data?.summary.globalRank ?? '--'}
                </p>
                <p className="text-xs font-bold text-white truncate">
                  Buy ₹100 Diamond Package to unlock your referral link
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onUnlock100Package ?? onOpenRewards}
              className="min-h-[40px] px-3.5 py-1.5 rounded-full ibs-ref-join-3 text-xs font-bold whitespace-nowrap cursor-pointer"
            >
              Unlock ₹100 Pack →
            </button>
          </div>
        )}
      </section>

      {/* 1B. Scholarship Selection, Exam Hall Entry & Live Exam Date/Time Schedule */}
      <section aria-label="Scholarship Selection and Live Exam Schedule" className="ibs-ref-card ibs-ref-card-2 p-3.5 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-[#14532d]/80 border border-[#4ade80]/60 grid place-items-center shrink-0">
              <Trophy className="w-4 h-4 text-[#ffd34d]" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-extrabold text-white leading-tight">
                Exam Hall Selection &amp; Live Schedule
              </h2>
              <p className="text-[10.5px] sm:text-xs text-[#bfdbfe]">
                Top 10 / Level Winner updates &amp; exact live exam date-time alerts
              </p>
            </div>
          </div>
          {scholarshipStatuses.some((s) => s.canEnterExam) && (
            <span className="px-2.5 py-1 rounded-full bg-[#1faa59]/25 border border-[#4ade80] text-[10px] font-extrabold text-[#b9ffd2] uppercase tracking-wide">
              Exam Hall Unlocked
            </span>
          )}
        </div>

        {scholarshipStatuses.length > 0 ? (
          <div className="space-y-2.5">
            {scholarshipStatuses.map((st) => {
              const isChampionUnlock = st.isWinner && st.canEnterExam;
              const isFinaleResult = st.isGrandFinalist && st.batchComplete;
              const isTop10Batch = st.isTop10 && st.level === 1;
              const nextLvlLabel =
                st.nextLevelToEnter >= 4
                  ? 'Level 4 Grand Finale'
                  : `Level ${st.nextLevelToEnter}`;

              const cardHighlight = isChampionUnlock || isFinaleResult
                ? 'border-[#4ade80] bg-[#0b4d2a]/70'
                : st.canEnterExam || (st.batchComplete && isTop10Batch)
                ? 'border-[#ffd34d]/80 bg-[#1e1b6b]/85'
                : 'border-[#3d6bff]/60 bg-[#0c1a72]/75';

              return (
                <div
                  key={st.contestId}
                  className={`rounded-2xl border p-3.5 space-y-2.5 ${cardHighlight}`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0 space-y-0.5">
                      <p className="text-xs sm:text-sm font-extrabold text-white truncate">
                        {st.contestTitle}
                      </p>
                      <p className="text-[11px] font-mono text-[#bfdbfe] tabular-nums">
                        {st.rank !== null
                          ? `Level ${st.level} · Batch #${st.batchNumber} (${st.filledCount}/${st.batchSize}) · Rank #${st.rank} · Score ${st.score ?? 0}/${st.maxScore ?? 20}`
                          : st.paymentStatus === 'pending_approval'
                          ? 'UTR Submitted · Waiting for Admin Verification'
                          : 'Paid Ticket Approved · Ready to Enter Exam Hall'}
                      </p>
                    </div>

                    <span
                      className={`shrink-0 px-2.5 py-1 rounded-full text-[10.5px] font-extrabold border tabular-nums ${
                        isChampionUnlock
                          ? 'bg-[#1faa59] border-[#5dffa0] text-white'
                          : isFinaleResult
                          ? 'bg-[#ffd34d] border-[#fff3b0] text-[#241300]'
                          : st.batchComplete && isTop10Batch
                          ? 'bg-[#2563eb] border-[#93c5fd] text-white'
                          : st.canEnterExam
                          ? 'bg-[#14532d] border-[#4ade80] text-[#b9ffd2]'
                          : 'bg-white/10 border-white/25 text-[#dbeafe]'
                      }`}
                    >
                      {isChampionUnlock
                        ? `🏆 Winner · ${nextLvlLabel} Unlocked`
                        : isFinaleResult
                        ? `🏆 Rank #${st.rank} · Prize ₹${st.scholarshipAwardInr.toLocaleString('en-IN')}`
                        : st.batchComplete && isTop10Batch
                        ? `★ Top 10 Selected (Rank #${st.rank})`
                        : st.canEnterExam
                        ? `✔ Exam Ready (L${st.nextLevelToEnter})`
                        : st.paymentStatus === 'pending_approval'
                        ? '⏳ Pending Approval'
                        : isTop10Batch
                        ? `★ In Top 10 (#${st.rank})`
                        : `Rank #${st.rank ?? '--'}`}
                    </span>
                  </div>

                  {/* Live Exam Date, Time & Admin Schedule Message */}
                  <div className="rounded-xl bg-[#050b38]/80 border border-[#5a9bff]/45 px-3 py-2 space-y-1">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] sm:text-xs font-bold text-[#ffd34d]">
                      <span className="inline-flex items-center gap-1.5">
                        <Calendar className="w-3.5 h-3.5 text-[#7dd3fc] shrink-0" />
                        Live Exam: {formatLiveScheduleIST(st.liveExamAt)}
                      </span>
                    </div>
                    <p className="text-[11px] text-[#dbeafe] leading-snug flex items-start gap-1.5">
                      <BellRing className="w-3.5 h-3.5 text-[#4ade80] shrink-0 mt-0.5" />
                      <span>{st.liveExamNotice}</span>
                    </p>
                  </div>

                  {/* Direct Exam Hall Entry & Leaderboard Buttons */}
                  <div className="flex flex-wrap items-center gap-2 pt-0.5">
                    {st.canEnterExam && onEnterExamHall && (
                      <button
                        type="button"
                        onClick={() => onEnterExamHall(st.contestId)}
                        className="stage-btn-gold flex-1 min-w-[180px] min-h-[42px] px-4 py-2 text-xs sm:text-sm font-black inline-flex items-center justify-center gap-1.5"
                      >
                        <Rocket className="w-4 h-4 shrink-0" />
                        <span>
                          {st.isWinner
                            ? `Enter ${nextLvlLabel} Exam Hall →`
                            : 'Enter Exam Hall Now →'}
                        </span>
                      </button>
                    )}
                    {onViewLeaderboard && (
                      <button
                        type="button"
                        onClick={() => onViewLeaderboard(st.contestId)}
                        className="stage-btn min-h-[42px] px-3.5 py-2 text-xs font-bold inline-flex items-center justify-center gap-1.5"
                      >
                        <Trophy className="w-3.5 h-3.5 text-[#ffd34d] shrink-0" />
                        <span>Leaderboard</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="space-y-2">
            <p className="text-xs text-[#dbeafe]">
              Join any ₹30, ₹50, or ₹100 package. Top 10 &amp; Next-Level Exam Hall updates will appear here automatically.
            </p>
            {contests.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {[...contests]
                  .sort((a, b) => a.entryFeeInr - b.entryFeeInr)
                  .slice(0, 3)
                  .map((c) => (
                    <div
                      key={c._id}
                      className="rounded-xl bg-[#050b38]/80 border border-[#5a9bff]/40 p-2.5 space-y-1"
                    >
                      <p className="text-xs font-extrabold text-white truncate">
                        ₹{c.entryFeeInr} Contest
                      </p>
                      <p className="text-[10.5px] font-bold text-[#ffd34d] flex items-center gap-1">
                        <Calendar className="w-3 h-3 text-[#7dd3fc] shrink-0" />
                        <span className="truncate">{formatLiveScheduleIST(c.liveExamAt || c.startsAt)}</span>
                      </p>
                      <p className="text-[10px] text-[#bfdbfe] line-clamp-2">
                        {c.liveExamNotice || 'Next Level Live Exam daily at 8:00 PM IST.'}
                      </p>
                    </div>
                  ))}
              </div>
            )}
          </div>
        )}
      </section>

      {/* 2. Income & Wallet Spotlight Card (Amber-Gold Reference Package Card) */}
      <section aria-label="Wallet and Income Summary" className="ibs-ref-card ibs-ref-card-3 p-3.5 sm:p-5 space-y-3">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <img
              src={refTrophy3Img}
              alt=""
              aria-hidden="true"
              referrerPolicy="no-referrer"
              className="w-9 h-9 sm:w-11 sm:h-11 object-contain shrink-0"
            />
            <div className="min-w-0">
              <p className="text-[11px] sm:text-xs font-semibold text-[#ffe69a]">
                Withdrawable Wallet Balance
              </p>
              <p className="text-2xl sm:text-3xl font-extrabold text-[#ffd34d] tabular-nums leading-tight">
                ₹{walletBalanceInr.toLocaleString('en-IN')}
              </p>
              <p className="text-[10.5px] sm:text-xs font-semibold text-[#86efac] tabular-nums mt-0.5">
                Check-in Bonus Coins: ₹{bonusBalanceInr.toLocaleString('en-IN')} ({checkinDaysCount}/50d · Contest Entry Only · Non-Withdrawable)
              </p>
            </div>
          </div>

          <div className="text-right shrink-0 space-y-1">
            <p className="text-[10.5px] sm:text-xs font-semibold text-[#ffe69a]">
              Lifetime Earned: ₹{totalEarnedInr.toLocaleString('en-IN')}
            </p>
            <button
              type="button"
              onClick={onOpenRewards}
              className="ibs-ref-join-3 min-h-[36px] px-3.5 py-1 rounded-full text-[11px] sm:text-xs font-bold whitespace-nowrap cursor-pointer"
            >
              Withdraw / Refer →
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 sm:gap-3">
          <div className="ibs-ref-winbox border-[#22c55e]/80 p-2 sm:p-3 text-center">
            <p className="text-[10px] sm:text-xs font-semibold text-[#86efac]">
              Bonus Coins (Entry)
            </p>
            <p className="text-sm sm:text-lg font-extrabold text-[#4ade80] tabular-nums mt-0.5">
              ₹{bonusBalanceInr.toLocaleString('en-IN')}
            </p>
          </div>

          <div className="ibs-ref-winbox border-[#f59e0b]/80 p-2 sm:p-3 text-center">
            <p className="text-[10px] sm:text-xs font-semibold text-[#ffd88a]">
              Referral Income
            </p>
            <p className="text-sm sm:text-lg font-extrabold text-white tabular-nums mt-0.5">
              ₹{referralIncomeInr.toLocaleString('en-IN')}
            </p>
          </div>

          <div className="ibs-ref-winbox border-[#a855f7]/80 p-2 sm:p-3 text-center">
            <p className="text-[10px] sm:text-xs font-semibold text-[#e9d5ff]">
              Rank Rewards
            </p>
            <p className="text-sm sm:text-lg font-extrabold text-[#ffd34d] tabular-nums mt-0.5">
              ₹{rankRewardInr.toLocaleString('en-IN')}
            </p>
          </div>

          <div className="ibs-ref-winbox border-[#2d9bff]/80 p-2 sm:p-3 text-center">
            <p className="text-[10px] sm:text-xs font-semibold text-[#9fc5ff]">
              Team Members
            </p>
            <p className="text-sm sm:text-lg font-extrabold text-white tabular-nums mt-0.5">
              {referral?.totalTeamSize ?? 0}
              <span className="text-[10px] sm:text-xs font-semibold text-[#7dd3fc] ml-1">
                ({referral?.directReferralsCount ?? 0} dir)
              </span>
            </p>
          </div>
        </div>
      </section>

      {/* 3. Four-Tile Performance Metrics Strip */}
      <section aria-label="Quiz Performance Summary" className="grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-2.5">
        <div className="ibs-ref-stat px-3 py-2.5 flex items-center gap-2.5">
          <img
            src={refStatRewardsImg}
            alt=""
            aria-hidden="true"
            referrerPolicy="no-referrer"
            className="w-8 h-8 object-contain shrink-0"
          />
          <div className="min-w-0">
            <p className="text-[10px] sm:text-xs text-[#b9d6ff] truncate">Global Rank</p>
            <p className="text-base sm:text-lg font-extrabold text-white tabular-nums leading-tight">
              #{data?.summary.globalRank ?? '—'}
            </p>
            <p className="text-[10px] font-semibold text-[#4ade80] tabular-nums truncate">
              {(data?.summary.xp ?? user.xp).toLocaleString('en-IN')} XP
            </p>
          </div>
        </div>

        <div className="ibs-ref-stat px-3 py-2.5 flex items-center gap-2.5">
          <Target className="w-7 h-7 text-[#4ade80] shrink-0" />
          <div className="min-w-0">
            <p className="text-[10px] sm:text-xs text-[#b9d6ff] truncate">Avg Accuracy</p>
            <p className="text-base sm:text-lg font-extrabold text-[#ffd34d] tabular-nums leading-tight">
              {data?.summary.avgAccuracy ?? 0}%
            </p>
            <p className="text-[10px] font-semibold text-[#93c5fd] tabular-nums truncate">
              {data?.summary.totalAttempts ?? 0} Quizzes
            </p>
          </div>
        </div>

        <div className="ibs-ref-stat px-3 py-2.5 flex items-center gap-2.5">
          <Clock className="w-7 h-7 text-[#38bdf8] shrink-0" />
          <div className="min-w-0">
            <p className="text-[10px] sm:text-xs text-[#b9d6ff] truncate">Pace / Q</p>
            <p className="text-base sm:text-lg font-extrabold text-white tabular-nums leading-tight">
              {data?.summary.avgTimePerQuestion ?? 0}s
            </p>
            <p className="text-[10px] font-semibold text-[#ffd34d] tabular-nums truncate">
              {user.streakDays}d Streak
            </p>
          </div>
        </div>

        <div className="ibs-ref-stat px-3 py-2.5 flex items-center gap-2.5">
          <img
            src={refStatUsersImg}
            alt=""
            aria-hidden="true"
            referrerPolicy="no-referrer"
            className="w-8 h-8 object-contain shrink-0"
          />
          <div className="min-w-0">
            <p className="text-[10px] sm:text-xs text-[#b9d6ff] truncate">Contests</p>
            <p className="text-base sm:text-lg font-extrabold text-white tabular-nums leading-tight">
              {data?.summary.scholarshipAttempts ?? 0}
            </p>
            <p className="text-[10px] font-semibold text-[#93c5fd] tabular-nums truncate">
              {data?.summary.practiceAttempts ?? 0} Practice
            </p>
          </div>
        </div>
      </section>

      {/* 4. Interactive Section Filter Tabs (Matching Leaderboard Glowing Tabs) */}
      <section aria-label="Profile Sections" className="grid grid-cols-3 gap-1.5 sm:gap-2.5">
        <button
          type="button"
          onClick={() => setActiveTab('income')}
          className={`ibs-lb-tab min-h-[44px] px-2 sm:px-3 py-1.5 flex items-center justify-center gap-1.5 text-[11px] sm:text-sm font-semibold whitespace-nowrap ${
            activeTab === 'income' ? 'is-active' : ''
          }`}
        >
          <Wallet className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
          <span className="truncate">Income &amp; Ledger</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('performance')}
          className={`ibs-lb-tab min-h-[44px] px-2 sm:px-3 py-1.5 flex items-center justify-center gap-1.5 text-[11px] sm:text-sm font-semibold whitespace-nowrap ${
            activeTab === 'performance' ? 'is-active' : ''
          }`}
        >
          <BarChart3 className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
          <span className="truncate">Performance</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('activity')}
          className={`ibs-lb-tab min-h-[44px] px-2 sm:px-3 py-1.5 flex items-center justify-center gap-1.5 text-[11px] sm:text-sm font-semibold whitespace-nowrap ${
            activeTab === 'activity' ? 'is-active' : ''
          }`}
        >
          <Receipt className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
          <span className="truncate">Attempts &amp; Fees</span>
        </button>
      </section>

      {/* 5. Active Tab Content */}
      {activeTab === 'income' && (
        <section className="ibs-lb-tbl">
          <div className="ibs-lb-th px-3.5 sm:px-5 py-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Gift className="w-4 h-4 text-[#ffd34d] shrink-0" />
              <h2 className="text-xs sm:text-base font-bold text-white">
                Income &amp; Commission Ledger
              </h2>
            </div>
            <div className="flex items-center gap-3 text-[11px] sm:text-xs font-semibold text-[#bfdbfe] tabular-nums">
              <span className="inline-flex items-center gap-1">
                <Users className="w-3.5 h-3.5 text-[#7dd3fc]" />
                Team Paid: ₹{(referral?.teamPaidVolumeInr ?? 0).toLocaleString('en-IN')}
              </span>
              <span className="inline-flex items-center gap-1 text-[#ffd34d]">
                <Award className="w-3.5 h-3.5" />
                {activeRankTitle}
              </span>
            </div>
          </div>

          {loading && !referral ? (
            <div className="py-10 text-center text-xs sm:text-sm text-[#bfdbfe]">
              Loading income ledger...
            </div>
          ) : ledgerEntries.length === 0 ? (
            <div className="py-8 px-4 text-center space-y-3">
              <p className="text-xs sm:text-sm font-semibold text-[#dbeafe]">
                No referral commissions or rank reward credits yet.
              </p>
              <p className="text-[11px] sm:text-xs text-[#93c5fd] max-w-md mx-auto">
                Share your referral code <strong className="text-[#ffd34d]">{myReferralCode || 'IBS'}</strong>. Whenever anyone in your team joins a paid scholarship quiz, your commission credits straight to your wallet.
              </p>
              <button
                type="button"
                onClick={onOpenRewards}
                className="ibs-ref-join-3 min-h-[44px] px-5 py-2 rounded-full text-xs sm:text-sm font-bold cursor-pointer"
              >
                Open Team &amp; Rank Roadmap →
              </button>
            </div>
          ) : (
            <div className="divide-y divide-[#6e96ff]/35">
              {ledgerEntries.map((item) => {
                const label =
                  item.entryType === 'sponsor_income'
                    ? `Sponsor Income (${item.percent}%)`
                    : item.entryType === 'income_override'
                    ? `Team Income Share L${item.level} (${item.percent}%)`
                    : item.entryType === 'referral_commission'
                    ? `${getReferralLevelTitle(item.level)} (${item.percent}%)`
                    : item.entryType === 'rank_reward'
                    ? `Rank Reward · ${item.rankTitle || 'Milestone'}`
                    : item.entryType === 'withdrawal_request'
                    ? 'Wallet Withdrawal Request'
                    : item.entryType === 'withdrawal_refund'
                    ? 'Withdrawal Refund'
                    : item.entryType === 'checkin_bonus'
                    ? `Daily Check-In Bonus (${item.contestTitle || 'Entry Only'})`
                    : item.entryType === 'contest_entry_bonus'
                    ? `Bonus Coins Used (${item.contestTitle || 'Contest Entry'})`
                    : item.entryType === 'contest_bonus_refund'
                    ? `Bonus Coins Refunded (${item.contestTitle || 'Contest'})`
                    : 'Wallet Bonus';
                return (
                  <div
                    key={item.id}
                    className="px-3.5 sm:px-5 py-3 flex items-center justify-between gap-3 hover:bg-white/[0.04] transition-colors"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <p className="text-xs sm:text-sm font-bold text-white truncate">
                        {label}
                      </p>
                      <p className="text-[10.5px] sm:text-xs text-[#93c5fd] truncate">
                        {item.sourceUserName ? `From ${item.sourceUserName}` : item.note}
                        {item.contestTitle ? ` · ${item.contestTitle}` : ''}
                      </p>
                    </div>
                    <div className="text-right shrink-0 tabular-nums">
                      <p
                        className={`text-sm sm:text-base font-extrabold ${
                          item.amountInr >= 0 ? 'text-[#4ade80]' : 'text-[#ff7b8a]'
                        }`}
                      >
                        {item.amountInr >= 0 ? '+' : ''}₹{item.amountInr.toLocaleString('en-IN')}
                      </p>
                      <p className="text-[10px] text-[#bfdbfe]">
                        {new Date(item.createdAt).toLocaleDateString('en-IN', {
                          day: '2-digit',
                          month: 'short',
                        })}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {activeTab === 'performance' && (
        <section className="space-y-3">
          {loading && !data ? (
            <div className="ibs-ref-bar p-8 text-center text-xs sm:text-sm text-[#bfdbfe]">
              Loading analytics...
            </div>
          ) : !data || data.summary.totalAttempts === 0 ? (
            <div className="ibs-ref-card ibs-ref-card-2 p-6 text-center space-y-3">
              <TrendingUp className="w-8 h-8 text-[#ffd34d] mx-auto" />
              <h2 className="text-base sm:text-lg font-extrabold text-white">
                No Quiz Attempts Recorded Yet
              </h2>
              <p className="text-xs sm:text-sm text-[#dbeafe] max-w-md mx-auto">
                Complete your first Free Practice session or Scholarship Contest to unlock accuracy curves and subject mastery insights.
              </p>
              <button
                type="button"
                onClick={onGoPractice}
                className="ibs-ref-practice-btn min-h-[44px] px-5 py-2 text-xs sm:text-sm font-bold text-white cursor-pointer"
              >
                Start Free Practice →
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
              <div className="lg:col-span-7 ibs-lb-tbl p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm sm:text-base font-extrabold text-white">
                      Accuracy Progression
                    </h2>
                    <p className="text-[11px] sm:text-xs text-[#93c5fd]">
                      Last {trend.length} submitted sessions
                    </p>
                  </div>
                  {hoveredIdx !== null && points[hoveredIdx] && (
                    <div className="text-right text-xs font-mono tabular-nums">
                      <span className="font-bold text-[#4ade80]">
                        {points[hoveredIdx].item.accuracy}% Accuracy
                      </span>
                      <span className="text-[#bfdbfe] block">
                        {points[hoveredIdx].item.label}
                      </span>
                    </div>
                  )}
                </div>

                <div className="w-full overflow-x-auto">
                  <svg viewBox={`0 0 ${svgW} ${svgH}`} className="w-full h-48 overflow-visible">
                    {[0, 25, 50, 75, 100].map((tick) => {
                      const y = padY + plotH - (tick / 100) * plotH;
                      return (
                        <g key={tick}>
                          <line
                            x1={padX}
                            y1={y}
                            x2={svgW - padX}
                            y2={y}
                            stroke="rgba(110, 150, 255, 0.25)"
                            strokeDasharray="3 3"
                          />
                          <text
                            x={padX - 8}
                            y={y + 4}
                            textAnchor="end"
                            className="fill-[#bfdbfe] text-[10px] font-mono"
                          >
                            {tick}%
                          </text>
                        </g>
                      );
                    })}

                    {areaPath && <path d={areaPath} fill="#ffd34d" fillOpacity={0.14} />}
                    {points.length > 1 && (
                      <polyline
                        fill="none"
                        stroke="#ffd34d"
                        strokeWidth="2.8"
                        strokeLinejoin="round"
                        points={polyline}
                      />
                    )}
                    {points.map((pt, i) => (
                      <g key={i}>
                        <circle
                          cx={pt.x}
                          cy={pt.y}
                          r={hoveredIdx === i ? 6 : 4.5}
                          fill={pt.item.mode === 'scholarship' ? '#4ade80' : '#ffd34d'}
                          stroke="#050a3a"
                          strokeWidth="2"
                          className="cursor-pointer"
                          onMouseEnter={() => setHoveredIdx(i)}
                          onMouseLeave={() => setHoveredIdx(null)}
                        />
                        <text
                          x={pt.x}
                          y={svgH - 4}
                          textAnchor="middle"
                          className="fill-[#bfdbfe] text-[10px] font-mono"
                        >
                          #{pt.item.index}
                        </text>
                      </g>
                    ))}
                  </svg>
                </div>
              </div>

              <div className="lg:col-span-5 ibs-lb-tbl p-4 space-y-3.5">
                <div>
                  <h2 className="text-sm sm:text-base font-extrabold text-white">
                    Subject Mastery
                  </h2>
                  <p className="text-[11px] sm:text-xs text-[#93c5fd]">
                    Accuracy &amp; solved questions
                  </p>
                </div>

                <div className="space-y-3">
                  {data.subjectBreakdown.map((sub) => (
                    <div key={sub.subject} className="space-y-1">
                      <div className="flex items-center justify-between text-xs gap-2">
                        <span className="font-semibold text-white truncate">
                          {sub.subject}
                        </span>
                        <span className="font-mono text-[#ffd34d] tabular-nums shrink-0">
                          {sub.accuracy}% · {sub.questionsSolved} Qs
                        </span>
                      </div>
                      <div className="h-2 bg-[#070d3e] rounded-full overflow-hidden border border-[#3d6bff]/40">
                        <div
                          className={`h-full rounded-full ${
                            sub.accuracy >= 75
                              ? 'bg-[#4ade80]'
                              : sub.accuracy >= 50
                              ? 'bg-[#ffd34d]'
                              : 'bg-[#e03144]'
                          }`}
                          style={{ width: `${Math.max(4, sub.accuracy)}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </section>
      )}

      {activeTab === 'activity' && (
        <section className="space-y-3">
          {/* Recent Quiz & Contest Attempts */}
          <div className="ibs-lb-tbl">
            <div className="ibs-lb-th px-3.5 sm:px-5 py-2.5 flex items-center justify-between">
              <h2 className="text-xs sm:text-base font-bold text-white">
                Recent Quiz &amp; Exam Attempts
              </h2>
              <span className="text-[11px] font-mono text-[#93c5fd] tabular-nums">
                {data?.recentAttempts.length ?? 0} total
              </span>
            </div>

            {!data || data.recentAttempts.length === 0 ? (
              <div className="py-7 px-4 text-center text-xs sm:text-sm text-[#bfdbfe]">
                No quiz or scholarship exam submissions yet.
              </div>
            ) : (
              <div className="divide-y divide-[#6e96ff]/35">
                {data.recentAttempts.map((a) => (
                  <div
                    key={a._id}
                    className="px-3.5 sm:px-5 py-2.5 flex items-center justify-between gap-2 hover:bg-white/[0.04]"
                  >
                    <div className="min-w-0">
                      <p className="text-xs sm:text-sm font-bold text-white truncate">
                        {a.title}
                      </p>
                      <p className="text-[10.5px] sm:text-xs text-[#93c5fd] capitalize">
                        {a.mode}
                      </p>
                    </div>
                    <div className="flex items-center gap-3 font-mono text-xs tabular-nums shrink-0">
                      <span className="text-white font-bold">
                        {a.score}/{a.maxScore}
                      </span>
                      <span className="text-[#4ade80] font-bold">{a.accuracy}%</span>
                      <span className="text-[#bfdbfe]">{a.timeTakenSec}s</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Exam Entry Fee Receipts */}
          <div className="ibs-lb-tbl">
            <div className="ibs-lb-th px-3.5 sm:px-5 py-2.5 flex items-center justify-between">
              <h2 className="text-xs sm:text-base font-bold text-white">
                Exam Fee Receipts
              </h2>
              <span className="text-[11px] font-mono text-[#93c5fd] tabular-nums">
                {orders.length} orders
              </span>
            </div>

            {orders.length === 0 ? (
              <div className="py-7 px-4 text-center text-xs sm:text-sm text-[#bfdbfe]">
                No contest exam fee payments recorded yet.
              </div>
            ) : (
              <div className="divide-y divide-[#6e96ff]/35">
                {orders.map((ord) => (
                  <div
                    key={ord._id}
                    className="px-3.5 sm:px-5 py-2.5 flex items-center justify-between gap-2 hover:bg-white/[0.04]"
                  >
                    <div className="min-w-0">
                      <p className="text-xs sm:text-sm font-bold text-white truncate">
                        {ord.contestTitle}
                      </p>
                      <p className="text-[10.5px] font-mono text-[#93c5fd] truncate">
                        {ord.orderId} · {ord.method}
                      </p>
                    </div>
                    <div className="text-right font-mono tabular-nums shrink-0">
                      <p className="text-xs sm:text-sm font-extrabold text-[#ffd34d]">
                        ₹{ord.amountInr.toLocaleString('en-IN')}
                      </p>
                      <p
                        className={`text-[10px] font-bold uppercase ${
                          ord.status === 'paid'
                            ? 'text-[#4ade80]'
                            : 'text-[#ffd34d]'
                        }`}
                      >
                        {ord.status}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
