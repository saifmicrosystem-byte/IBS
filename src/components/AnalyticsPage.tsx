import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowDownToLine,
  Award,
  BarChart3,
  BellRing,
  BookOpen,
  Calendar,
  Check,
  Clock,
  Copy,
  Gift,
  GitBranch,
  Lock,
  LogOut,
  Receipt,
  Rocket,
  Share2,
  Target,
  Ticket,
  TrendingUp,
  Trophy,
  Users,
  Wallet,
} from 'lucide-react';
import { DigitalAdmitCardModal, DigitalCertificateModal } from './CredentialModals';
import { DownlineTreeExplorer } from './DownlineTreeExplorer';
import { WalletWithdrawalPanel } from './WalletWithdrawalPanel';
import refNavProfileImg from '../assets/images/ref_nav_profile.png';
import refTrophy3Img from '../assets/images/ref_trophy_3.png';
import refStatRewardsImg from '../assets/images/ref_stat_rewards.png';
import refStatUsersImg from '../assets/images/ref_stat_users.png';
import refFeatRewardsImg from '../assets/images/ref_feat_rewards.png';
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
  onProfileUpdated?: () => void;
  onEnterExamHall?: (contestId: string) => void;
  onViewLeaderboard?: (contestId: string) => void;
  onOpenStudyHub?: () => void;
  onLogout: () => void;
  lastRealtimeTick: number;
}

type ProfileSectionTab = 'income' | 'team' | 'performance' | 'activity';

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
  onProfileUpdated,
  onEnterExamHall,
  onViewLeaderboard,
  onOpenStudyHub,
  onLogout,
  lastRealtimeTick,
}: AnalyticsPageProps) {
  const [data, setData] = useState<AnalyticsData | null>(null);
  const [referral, setReferral] = useState<ReferralDashboardData | null>(null);
  const [orders, setOrders] = useState<PaymentRecord[]>([]);
  const [activeTab, setActiveTab] = useState<ProfileSectionTab>('income');
  const [withdrawOpen, setWithdrawOpen] = useState(false);
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [copiedField, setCopiedField] = useState<'code' | 'link' | null>(null);
  const [certAttemptId, setCertAttemptId] = useState<string | null>(null);
  const [admitContestId, setAdmitContestId] = useState<string | null>(null);
  const [programInfo, setProgramInfo] = useState<{
    levelPercents: number[];
    sponsorEnabled: boolean;
    sponsorPercent: number;
    incomeShareEnabled: boolean;
    incomeSharePercents: number[];
    studentRewardPkg30Inr: number;
    studentRewardPkg50Inr: number;
    studentRewardPkg100Inr: number;
    withdrawalsEnabled: boolean;
    minWithdrawalInr: number;
    maxWithdrawalInr: number;
    withdrawalChargePercent: number;
    withdrawalNote: string;
  }>({
    levelPercents: [5, 7, 10],
    sponsorEnabled: true,
    sponsorPercent: 5,
    incomeShareEnabled: true,
    incomeSharePercents: [6, 6, 6],
    studentRewardPkg30Inr: 5,
    studentRewardPkg50Inr: 8,
    studentRewardPkg100Inr: 15,
    withdrawalsEnabled: true,
    minWithdrawalInr: 50,
    maxWithdrawalInr: 50000,
    withdrawalChargePercent: 0,
    withdrawalNote: '',
  });
  const [loading, setLoading] = useState(false);

  const loadProfileData = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      const [analyticsRes, ordersRes, referralRes, progRes] = await Promise.all([
        api.analytics.me(),
        api.payments.myOrders(),
        api.referrals.me().catch(() => null),
        api.referrals.program().catch(() => null),
      ]);
      setData(analyticsRes);
      setOrders(ordersRes.orders);
      if (referralRes) setReferral(referralRes);
      const cfg = referralRes?.config ?? progRes;
      if (cfg) {
        setProgramInfo({
          levelPercents: Array.isArray(cfg.levelPercents) && cfg.levelPercents.length > 0 ? cfg.levelPercents : [5, 7, 10],
          sponsorEnabled: cfg.sponsorEnabled !== false,
          sponsorPercent: typeof cfg.sponsorPercent === 'number' ? cfg.sponsorPercent : 5,
          incomeShareEnabled: cfg.incomeShareEnabled !== false,
          incomeSharePercents:
            Array.isArray(cfg.incomeSharePercents) && cfg.incomeSharePercents.length > 0
              ? cfg.incomeSharePercents.slice(0, cfg.incomeShareMaxLevels || cfg.incomeSharePercents.length)
              : [6, 6, 6],
          studentRewardPkg30Inr: typeof cfg.studentRewardPkg30Inr === 'number' ? cfg.studentRewardPkg30Inr : 5,
          studentRewardPkg50Inr: typeof cfg.studentRewardPkg50Inr === 'number' ? cfg.studentRewardPkg50Inr : 8,
          studentRewardPkg100Inr: typeof cfg.studentRewardPkg100Inr === 'number' ? cfg.studentRewardPkg100Inr : 15,
          withdrawalsEnabled: cfg.withdrawalsEnabled !== false,
          minWithdrawalInr: typeof cfg.minWithdrawalInr === 'number' ? cfg.minWithdrawalInr : 50,
          maxWithdrawalInr: typeof cfg.maxWithdrawalInr === 'number' ? cfg.maxWithdrawalInr : 50000,
          withdrawalChargePercent: typeof cfg.withdrawalChargePercent === 'number' ? cfg.withdrawalChargePercent : 0,
          withdrawalNote: typeof cfg.withdrawalNote === 'string' ? cfg.withdrawalNote : '',
        });
      }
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

  async function handleCopyReferralValue(value: string, field: 'code' | 'link') {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(field);
      window.setTimeout(() => setCopiedField(null), 1800);
    } catch {
      // ignore clipboard errors
    }
  }

  async function handleShareReferralLink(code: string, inviteUrl: string) {
    if (!code || !inviteUrl) return;
    const shareText = `Join India's Best Scholarship (IBS) using my Referral Code ${code} & compete in live quiz contests! ${inviteUrl}`;
    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({
          title: "India's Best Scholarship — Refer & Earn",
          text: shareText,
          url: inviteUrl,
        });
        return;
      } catch {
        // fallback to copy
      }
    }
    await handleCopyReferralValue(shareText, 'link');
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
  const accountTier = referral?.accountTier ?? user.accountTier ?? 'none';
  const isReferralUnlocked = Boolean(referral?.referralUnlocked ?? user.referralUnlocked);
  const myReferralCode = isReferralUnlocked ? (referral?.referralCode || user.referralCode || '') : '';
  const referralInviteUrl =
    typeof window !== 'undefined' && isReferralUnlocked && myReferralCode
      ? `${window.location.origin}/?ref=${encodeURIComponent(myReferralCode)}`
      : '';
  const activeSponsorPct = programInfo.sponsorEnabled ? programInfo.sponsorPercent : 0;
  const tier1Pct = programInfo.levelPercents[0] ?? 5;
  const tier2Pct = programInfo.levelPercents[1] ?? 7;
  const tier3Pct = programInfo.levelPercents[2] ?? 10;
  const maxTierPct = Math.max(10, activeSponsorPct, tier1Pct, tier2Pct, tier3Pct);
  const total3TierPct = Number((activeSponsorPct + tier1Pct + tier2Pct + tier3Pct).toFixed(2));
  const incomeShareSummary = programInfo.incomeSharePercents.join('% · ');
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
                {user.phone ? ` · +91 ${user.phone}` : ''}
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

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {onOpenStudyHub && (
              <button
                type="button"
                onClick={onOpenStudyHub}
                className="min-h-[44px] px-3.5 py-2 rounded-full border border-[#5a9bff]/70 bg-[#0d1c7a] hover:brightness-110 text-xs sm:text-sm font-bold text-[#7dd3fc] inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <BookOpen className="w-4 h-4 shrink-0" />
                <span>Study Hub</span>
              </button>
            )}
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

        {/* Referral Code & Tier Quick Strip */}
        {myReferralCode ? (
          <div className="ibs-ref-winbox border-[#2d9bff] px-3 py-2 flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-[10px] sm:text-xs font-semibold text-[#9fc5ff]">
                {accountTier === 'student' ? 'Student Referral Code' : 'Official Associate Code'} · Rank #{data?.summary.globalRank ?? '--'}
              </p>
              <p className="font-mono text-sm sm:text-base font-extrabold text-[#ffd34d] tracking-wider tabular-nums">
                {myReferralCode}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void handleCopyReferralValue(myReferralCode, 'code')}
                className="min-h-[40px] px-3 py-1.5 rounded-full border border-[#5a9bff] bg-[#0d1c7a] hover:brightness-110 text-xs font-bold text-white inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                {copiedField === 'code' ? (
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
                Gifts &amp; Wallet →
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
                  Join ₹30/₹50 (Student Coins) or ₹100 (Associate Cash) to unlock
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onUnlock100Package ?? onOpenRewards}
              className="min-h-[40px] px-3.5 py-1.5 rounded-full ibs-ref-join-3 text-xs font-bold whitespace-nowrap cursor-pointer"
            >
              Unlock Package →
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

                  {/* Direct Exam Hall Entry, Admit Card & Leaderboard Buttons */}
                  <div className="flex flex-wrap items-center gap-2 pt-0.5">
                    {st.canEnterExam && onEnterExamHall && (
                      <button
                        type="button"
                        onClick={() => onEnterExamHall(st.contestId)}
                        className="stage-btn-gold flex-1 min-w-[170px] min-h-[42px] px-4 py-2 text-xs sm:text-sm font-black inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
                      >
                        <Rocket className="w-4 h-4 shrink-0" />
                        <span>
                          {st.isWinner
                            ? `Enter ${nextLvlLabel} Exam Hall →`
                            : 'Enter Exam Hall Now →'}
                        </span>
                      </button>
                    )}
                    {(st.canEnterExam || st.paymentStatus === 'paid') && (
                      <button
                        type="button"
                        onClick={() => setAdmitContestId(st.contestId)}
                        className="stage-btn min-h-[42px] px-3.5 py-2 text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
                      >
                        <Ticket className="w-3.5 h-3.5 text-[#7dd3fc] shrink-0" />
                        <span>Admit Card</span>
                      </button>
                    )}
                    {onViewLeaderboard && (
                      <button
                        type="button"
                        onClick={() => onViewLeaderboard(st.contestId)}
                        className="stage-btn min-h-[42px] px-3.5 py-2 text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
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
      <section id="account-wallet-card" aria-label="Wallet and Income Summary" className="ibs-ref-card ibs-ref-card-3 p-3.5 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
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
                Reward &amp; Bonus Coins: ₹{bonusBalanceInr.toLocaleString('en-IN')} ({checkinDaysCount}/50d · Re-Entry &amp; Gifts · Non-Withdrawable)
              </p>
              <p className="text-[10.5px] sm:text-xs text-[#fde68a] tabular-nums mt-0.5">
                {programInfo.withdrawalsEnabled
                  ? `Min Withdraw ₹${programInfo.minWithdrawalInr.toLocaleString('en-IN')} · Max ₹${programInfo.maxWithdrawalInr.toLocaleString('en-IN')} · Admin Charge ${programInfo.withdrawalChargePercent}%`
                  : 'Withdrawals temporarily paused by Admin'}
              </p>
            </div>
          </div>

          <div className="text-right shrink-0 space-y-1.5">
            <p className="text-[10.5px] sm:text-xs font-semibold text-[#ffe69a] tabular-nums">
              Lifetime Earned: ₹{totalEarnedInr.toLocaleString('en-IN')}
            </p>
            <div className="flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setWithdrawOpen((prev) => !prev)}
                className="stage-btn-gold min-h-[38px] px-3.5 py-1.5 text-[11px] sm:text-xs font-extrabold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <ArrowDownToLine className="w-3.5 h-3.5 shrink-0" />
                <span>{withdrawOpen ? 'Hide Withdraw' : 'Withdraw Money'}</span>
              </button>
              <button
                type="button"
                onClick={onOpenRewards}
                className="ibs-ref-join-3 min-h-[38px] px-3.5 py-1.5 rounded-full text-[11px] sm:text-xs font-bold whitespace-nowrap cursor-pointer"
              >
                Gifts &amp; Store →
              </button>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 sm:gap-3">
          <div className="ibs-ref-winbox border-[#22c55e]/80 p-2 sm:p-3 text-center">
            <p className="text-[10px] sm:text-xs font-semibold text-[#86efac]">
              Reward Coins (Gifts/Entry)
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

          <button
            type="button"
            onClick={() => {
              setActiveTab('team');
              document.getElementById('account-section-tabs')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }}
            className="ibs-ref-winbox border-[#2d9bff]/80 p-2 sm:p-3 text-center hover:brightness-110 transition-all cursor-pointer"
          >
            <p className="text-[10px] sm:text-xs font-semibold text-[#9fc5ff]">
              Team Members
            </p>
            <p className="text-sm sm:text-lg font-extrabold text-white tabular-nums mt-0.5">
              {referral?.totalTeamSize ?? 0}
              <span className="text-[10px] sm:text-xs font-semibold text-[#7dd3fc] ml-1">
                ({referral?.directReferralsCount ?? 0} dir)
              </span>
            </p>
            <p className="text-[9.5px] font-bold text-[#ffd34d] mt-0.5">
              View Downline &amp; Tree →
            </p>
          </button>
        </div>

        {withdrawOpen && (
          <div className="pt-3 border-t border-white/15">
            <WalletWithdrawalPanel
              idPrefix="account-wallet"
              compactHeader
              walletBalanceInr={walletBalanceInr}
              bonusBalanceInr={bonusBalanceInr}
              canWithdraw={Boolean(referral?.canWithdraw ?? accountTier === 'associate')}
              rules={{
                withdrawalsEnabled: programInfo.withdrawalsEnabled,
                minWithdrawalInr: programInfo.minWithdrawalInr,
                maxWithdrawalInr: programInfo.maxWithdrawalInr,
                withdrawalChargePercent: programInfo.withdrawalChargePercent,
                withdrawalNote: programInfo.withdrawalNote,
              }}
              withdrawals={referral?.withdrawals || []}
              onUnlock100Package={onUnlock100Package}
              onSuccess={async () => {
                await loadProfileData();
                onProfileUpdated?.();
              }}
            />
          </div>
        )}
      </section>

      {/* 2B. Refer & Earn Box (Shifted to User Account Page) */}
      <section aria-label="Refer and Earn Outreach Program" className="pt-4 sm:pt-5">
        <div className="ibs-ref-card ibs-ref-card-3 relative pt-6 sm:pt-6 pb-3.5 sm:pb-4 px-2.5 sm:px-5 space-y-3">
          <div className="absolute -top-3.5 left-1/2 -translate-x-1/2 z-10 ibs-ref-chip-3 w-max max-w-[92%] rounded-full px-3 sm:px-5 py-1 text-[10px] sm:text-xs font-extrabold text-[#1f1200] inline-flex items-center justify-center gap-1.5 text-center leading-tight shadow-[0_0_16px_rgba(245,158,11,0.85)]">
            <Gift className="w-3.5 h-3.5 shrink-0" />
            <span>Refer &amp; Earn · Shape India&apos;s Future</span>
          </div>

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
                  {isReferralUnlocked && myReferralCode
                    ? accountTier === 'student'
                      ? `Student Code: ${myReferralCode} · Earn ₹${programInfo.studentRewardPkg30Inr}–₹${programInfo.studentRewardPkg100Inr} Coins (Re-Entry & Gifts) · ₹100 unlocks Cash Withdrawal`
                      : `Official Associate Code: ${myReferralCode} · Full Level Cash Income & UPI/Bank Withdrawal Unlocked`
                    : '₹30/₹50 unlocks Student Gifts & Re-Entry Link · ₹100 unlocks Full Official Associate Cash Income'}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={isReferralUnlocked ? onOpenRewards : onUnlock100Package ?? onOpenRewards}
              className="ibs-ref-join-3 min-h-[40px] sm:min-h-[44px] rounded-full px-4 py-2 text-xs sm:text-sm font-extrabold inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 hover:brightness-105 active:translate-y-[1px] transition-all cursor-pointer"
            >
              <span>
                {isReferralUnlocked ? 'Open Gifts & Team' : 'Unlock Referral Link'}
              </span>
              <span aria-hidden="true">→</span>
            </button>
          </div>

          {/* Direct Referral Invite Link & Share Controls inside Account */}
          {isReferralUnlocked && myReferralCode ? (
            <div className="stage-subcard p-3 space-y-2 border-[#38bdf8]/45">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-[10px] font-mono text-[#b9c3ff] uppercase">
                    Your Personal Invite Link
                  </p>
                  <p className="font-mono text-xs text-white break-all">{referralInviteUrl}</p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleCopyReferralValue(myReferralCode, 'code')}
                  className="stage-btn min-h-[38px] px-3 py-1.5 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {copiedField === 'code' ? (
                    <Check className="w-3.5 h-3.5 text-[#4ade80]" />
                  ) : (
                    <Copy className="w-3.5 h-3.5 text-[#ffd45a]" />
                  )}
                  <span>{copiedField === 'code' ? 'Code Copied' : `Copy ${myReferralCode}`}</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleCopyReferralValue(referralInviteUrl, 'link')}
                  className="stage-btn-gold min-h-[38px] px-3.5 py-1.5 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {copiedField === 'link' ? (
                    <Check className="w-3.5 h-3.5" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>{copiedField === 'link' ? 'Link Copied' : 'Copy Invite Link'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleShareReferralLink(myReferralCode, referralInviteUrl)}
                  className="stage-btn min-h-[38px] px-3.5 py-1.5 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Share2 className="w-3.5 h-3.5 text-[#7dd3fc]" />
                  <span>Share Invite</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="stage-subcard p-3 border-[#f59e0b]/50 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Lock className="w-4 h-4 text-[#ffd45a] shrink-0" />
                <p className="text-xs text-[#dbeafe]">
                  Complete a ₹30/₹50 package for Student Referral Coins, or ₹100 for Official Associate Cash Income.
                </p>
              </div>
            </div>
          )}

          {/* Sponsor + 3-Level Escalating Commission Chart */}
          <div className={`grid grid-cols-2 ${programInfo.sponsorEnabled ? 'sm:grid-cols-4' : 'sm:grid-cols-3'} gap-1.5 sm:gap-2.5`}>
            {[
              ...(programInfo.sponsorEnabled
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
                <div
                  key={tier.key}
                  className={`ibs-ref-winbox ${tier.borderCls} p-2 sm:p-3 text-left space-y-1.5`}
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
                </div>
              );
            })}
          </div>

          {programInfo.incomeShareEnabled && programInfo.incomeSharePercents.length > 0 && (
            <div className="w-full stage-subcard px-3 py-2 border-[#c084fc]/50 flex flex-wrap items-center justify-between gap-2 text-left">
              <div className="min-w-0">
                <p className="text-[11px] sm:text-xs font-extrabold text-[#e9d5ff]">
                  Team Monthly Income Royalty · {programInfo.incomeSharePercents.length} Levels ({incomeShareSummary}%)
                </p>
                <p className="text-[10px] sm:text-[11px] text-[#cbd5ff]">
                  Official Associates (₹100 Package) automatically receive {programInfo.incomeSharePercents[0] ?? 6}% team income share across {programInfo.incomeSharePercents.length} levels.
                </p>
              </div>
              <span className="text-[11px] font-mono font-black text-[#ffd84a] whitespace-nowrap">
                {programInfo.incomeSharePercents.map((p, i) => `L${i + 1}:${p}%`).join(' · ')}
              </span>
            </div>
          )}

          {/* 2-Tier Summary Strip: Student vs Official Associate */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <div className="stage-subcard p-2.5 border-[#38bdf8]/45 text-left">
              <p className="text-[11px] font-extrabold text-[#7dd3fc]">
                Student Tier (₹30 / ₹50 Package · Direct Level 1)
              </p>
              <p className="text-[10px] text-[#dbeafe] leading-snug mt-0.5">
                Direct Referral Coins: ₹{programInfo.studentRewardPkg30Inr}/₹{programInfo.studentRewardPkg50Inr}/₹{programInfo.studentRewardPkg100Inr} for Contest Re-Entry &amp; Student Gifts (Withdrawal Locked)
              </p>
            </div>
            <div className="stage-subcard p-2.5 border-[#4ade80]/45 text-left">
              <p className="text-[11px] font-extrabold text-[#86efac]">
                Official Associate (₹100 Package · Multi-Level)
              </p>
              <p className="text-[10px] text-[#dcfce7] leading-snug mt-0.5">
                Full Sponsor + Level Income + Team Share + Rank Bonuses · Instant UPI / Bank Withdrawal Unlocked
              </p>
            </div>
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
      <section id="account-section-tabs" aria-label="Profile Sections" className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 sm:gap-2.5">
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
          onClick={() => setActiveTab('team')}
          className={`ibs-lb-tab min-h-[44px] px-2 sm:px-3 py-1.5 flex items-center justify-center gap-1.5 text-[11px] sm:text-sm font-semibold whitespace-nowrap ${
            activeTab === 'team' ? 'is-active' : ''
          }`}
        >
          <GitBranch className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
          <span className="truncate">Downline &amp; Tree ({referral?.totalTeamSize ?? 0})</span>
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
            <div className="flex flex-wrap items-center gap-3 text-[11px] sm:text-xs font-semibold text-[#bfdbfe] tabular-nums">
              <span className="inline-flex items-center gap-1">
                <Users className="w-3.5 h-3.5 text-[#7dd3fc]" />
                Team Paid: ₹{(referral?.teamPaidVolumeInr ?? 0).toLocaleString('en-IN')}
              </span>
              <span className="inline-flex items-center gap-1 text-[#ffd34d]">
                <Award className="w-3.5 h-3.5" />
                {activeRankTitle}
              </span>
              {!withdrawOpen && (
                <button
                  type="button"
                  onClick={() => {
                    setWithdrawOpen(true);
                    document.getElementById('account-wallet-card')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                  }}
                  className="stage-btn-gold min-h-[32px] px-3 py-1 text-[11px] font-extrabold inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                >
                  <ArrowDownToLine className="w-3.5 h-3.5" />
                  <span>Withdraw</span>
                </button>
              )}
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
                  item.entryType === 'student_referral_reward'
                    ? 'Student Referral Reward (Bonus Coins)'
                    : item.entryType === 'gift_claim'
                    ? `Student Gift Claimed (${item.contestTitle || 'Gift Store'})`
                    : item.entryType === 'gift_refund'
                    ? `Gift Claim Refunded (${item.contestTitle || 'Gift Store'})`
                    : item.entryType === 'sponsor_income'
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

      {activeTab === 'team' && (
        <DownlineTreeExplorer
          rootUser={{
            id: referral?.rootUserId ?? (Number(user.id) || 0),
            name: user.name,
            referralCode: myReferralCode || user.referralCode,
            accountTier: accountTier,
            currentRankTitle: activeRankTitle,
            directReferralsCount: referral?.directReferralsCount ?? 0,
            totalTeamSize: referral?.totalTeamSize ?? 0,
            teamPaidVolumeInr: referral?.teamPaidVolumeInr ?? 0,
            state: user.state,
          }}
          teamByLevel={referral?.teamByLevel ?? []}
          downlineNodes={referral?.downlineNodes}
          maxCommissionLevels={referral?.config.maxLevels ?? programInfo.levelPercents.length}
          isReferralUnlocked={isReferralUnlocked}
          incomeBreakdown={referral?.incomeBreakdown}
          loading={loading}
          onUnlockClick={onUnlock100Package ?? onOpenRewards}
        />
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
                        {a.mode} · {a.timeTakenSec}s
                      </p>
                    </div>
                    <div className="flex items-center gap-2.5 font-mono text-xs tabular-nums shrink-0">
                      <span className="text-white font-bold">
                        {a.score}/{a.maxScore}
                      </span>
                      <span className="text-[#4ade80] font-bold">{a.accuracy}%</span>
                      <button
                        type="button"
                        onClick={() => setCertAttemptId(a._id)}
                        className="min-h-[34px] px-2.5 py-1 rounded-full border border-[#ffd34d]/60 bg-[#0d1c7a] hover:brightness-110 text-[11px] font-sans font-bold text-[#ffd34d] inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                      >
                        <Award className="w-3 h-3 shrink-0" />
                        <span>Certificate</span>
                      </button>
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
      <DigitalCertificateModal
        attemptId={certAttemptId}
        onClose={() => setCertAttemptId(null)}
      />
      <DigitalAdmitCardModal
        contestId={admitContestId}
        onClose={() => setAdmitContestId(null)}
      />
    </div>
  );
}
