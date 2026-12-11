import { useCallback, useEffect, useState } from 'react';
import {
  ArrowDownToLine,
  Award,
  Check,
  Clock,
  Coins,
  Copy,
  Gift,
  Lock,
  Package,
  Share2,
  ShieldCheck,
  Sparkles,
  Trophy,
  Users,
  Wallet,
  X,
  XCircle,
} from 'lucide-react';
import { api } from '../lib/api';
import { getReferralLevelTitle } from '../lib/referralLevels';
import type {
  RankRewardTier,
  ReferralDashboardData,
  StudentGiftTier,
  UserProfile,
} from '../types';

interface RewardsReferralPageProps {
  user: UserProfile | null;
  onOpenAuth: () => void;
  onProfileUpdated: () => void;
  onUnlock100Package?: () => void;
  lastRealtimeTick: number;
}

export function RewardsReferralPage({
  user,
  onOpenAuth,
  onProfileUpdated,
  onUnlock100Package,
  lastRealtimeTick,
}: RewardsReferralPageProps) {
  const [dashboard, setDashboard] = useState<ReferralDashboardData | null>(null);
  const [publicProgram, setPublicProgram] = useState<{
    enabled: boolean;
    maxLevels: number;
    levelPercents: number[];
    sponsorEnabled: boolean;
    sponsorPercent: number;
    incomeShareEnabled: boolean;
    incomeShareMaxLevels: number;
    incomeSharePercents: number[];
    rankRewardsEnabled: boolean;
    rankTiers: RankRewardTier[];
    studentReferralEnabled: boolean;
    studentRewardPkg30Inr: number;
    studentRewardPkg50Inr: number;
    studentRewardPkg100Inr: number;
    studentGiftsEnabled: boolean;
    studentGiftCatalog: StudentGiftTier[];
  } | null>(null);
  const [loading, setLoading] = useState(false);
  const [copiedType, setCopiedType] = useState<'code' | 'link' | null>(null);
  const [bindCode, setBindCode] = useState('');
  const [bindMsg, setBindMsg] = useState('');
  const [bindError, setBindError] = useState('');
  const [binding, setBinding] = useState(false);
  const [activeLevelTab, setActiveLevelTab] = useState<number>(1);
  const [wMethod, setWMethod] = useState<'upi' | 'bank'>('upi');
  const [wAmount, setWAmount] = useState('50');
  const [wUpiId, setWUpiId] = useState('');
  const [wBankName, setWBankName] = useState('');
  const [wAccountHolder, setWAccountHolder] = useState('');
  const [wAccountNumber, setWAccountNumber] = useState('');
  const [wIfsc, setWIfsc] = useState('');
  const [wSubmitting, setWSubmitting] = useState(false);
  const [wMsg, setWMsg] = useState('');
  const [wError, setWError] = useState('');

  // Student Gift Claim modal state
  const [claimingGift, setClaimingGift] = useState<StudentGiftTier | null>(null);
  const [claimName, setClaimName] = useState(user?.name || '');
  const [claimPhone, setClaimPhone] = useState('');
  const [claimAddress, setClaimAddress] = useState('');
  const [claimSubmitting, setClaimSubmitting] = useState(false);
  const [claimMsg, setClaimMsg] = useState('');
  const [claimError, setClaimError] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const prog = await api.referrals.program();
      setPublicProgram(prog);
      if (user) {
        const dash = await api.referrals.me();
        setDashboard(dash);
      } else {
        setDashboard(null);
      }
    } catch {
      // ignore transient errors
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    void loadData();
  }, [loadData, lastRealtimeTick]);

  useEffect(() => {
    if (user?.name && !claimName) {
      setClaimName(user.name);
    }
  }, [user?.name, claimName]);

  const isReferralUnlocked = Boolean(dashboard?.referralUnlocked && dashboard?.referralCode);
  const accountTier = dashboard?.accountTier ?? user?.accountTier ?? 'none';
  const isAssociate = accountTier === 'associate';
  const isStudentTier = accountTier === 'student';
  const referralUrl =
    typeof window !== 'undefined' && isReferralUnlocked
      ? `${window.location.origin}/?ref=${encodeURIComponent(dashboard!.referralCode)}`
      : '';

  async function copyValue(value: string, type: 'code' | 'link') {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopiedType(type);
      window.setTimeout(() => setCopiedType(null), 2000);
    } catch {
      // ignore clipboard restrictions
    }
  }

  async function handleShare() {
    if (!dashboard?.referralCode) return;
    const text = `Join India's Best Scholarship (IBS) using my Referral Code ${dashboard.referralCode} and compete in live quiz scholarships! ${referralUrl}`;
    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({
          title: "India's Best Scholarship Invite",
          text,
          url: referralUrl,
        });
        return;
      } catch {
        // fall through to copy
      }
    }
    await copyValue(text, 'link');
  }

  async function handleBindCode(e: React.FormEvent) {
    e.preventDefault();
    setBindError('');
    setBindMsg('');
    if (!bindCode.trim()) return;
    setBinding(true);
    try {
      const res = await api.referrals.bind(bindCode.trim());
      setDashboard(res.dashboard);
      setBindMsg(`Successfully linked to sponsor: ${res.sponsorName || 'Team Leader'}`);
      setBindCode('');
      onProfileUpdated();
    } catch (err) {
      setBindError(err instanceof Error ? err.message : 'Unable to link referral code');
    } finally {
      setBinding(false);
    }
  }

  async function handleSubmitWithdrawal(e: React.FormEvent) {
    e.preventDefault();
    setWError('');
    setWMsg('');
    const amt = Math.round(Number(wAmount));
    if (!Number.isFinite(amt) || amt < 50) {
      setWError('Minimum withdrawal amount is ₹50.');
      return;
    }
    if (dashboard && amt > dashboard.walletBalanceInr) {
      setWError(`Insufficient wallet balance (Available: ₹${dashboard.walletBalanceInr}).`);
      return;
    }

    setWSubmitting(true);
    try {
      const res = await api.referrals.withdraw({
        amountInr: amt,
        payoutMethod: wMethod,
        ...(wMethod === 'upi'
          ? { upiId: wUpiId.trim() }
          : {
              bankName: wBankName.trim(),
              accountHolder: wAccountHolder.trim(),
              accountNumber: wAccountNumber.trim(),
              ifscCode: wIfsc.trim().toUpperCase(),
            }),
      });
      setWMsg(
        `Withdrawal request #${res.withdrawal.id} for ₹${res.withdrawal.amountInr} submitted! Admin will transfer to your ${
          wMethod === 'upi' ? 'UPI ID' : 'Bank Account'
        } shortly.`
      );
      setWAmount('50');
      await loadData();
      onProfileUpdated();
    } catch (err) {
      setWError(err instanceof Error ? err.message : 'Unable to submit withdrawal request');
    } finally {
      setWSubmitting(false);
    }
  }

  async function handleClaimGiftSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!claimingGift) return;
    setClaimError('');
    setClaimMsg('');

    const cleanedPhone = claimPhone.replace(/\D/g, '');
    if (!/^[6-9]\d{9}$/.test(cleanedPhone)) {
      setClaimError('Please enter a valid 10-digit Indian mobile number.');
      return;
    }
    if (claimName.trim().length < 2) {
      setClaimError('Please enter recipient full name.');
      return;
    }
    if (claimAddress.trim().length < 6) {
      setClaimError('Please enter delivery address or email/note for digital pass.');
      return;
    }

    setClaimSubmitting(true);
    try {
      const res = await api.referrals.claimGift({
        giftId: claimingGift.id,
        recipientName: claimName.trim(),
        phone: cleanedPhone,
        deliveryAddress: claimAddress.trim(),
      });
      setClaimMsg(
        `Gift Claim #${res.claim.id} submitted for "${res.claim.giftTitle}"! Admin will verify and dispatch shortly.`
      );
      setClaimingGift(null);
      setClaimAddress('');
      await loadData();
      onProfileUpdated();
    } catch (err) {
      setClaimError(err instanceof Error ? err.message : 'Unable to submit gift claim');
    } finally {
      setClaimSubmitting(false);
    }
  }

  const activeConfig = dashboard?.config ?? publicProgram;
  const rankList = dashboard?.rankRoadmap ?? publicProgram?.rankTiers ?? [];
  const giftCatalog = dashboard?.studentGifts ?? publicProgram?.studentGiftCatalog ?? [];
  const bonusBalanceInr = dashboard?.bonusBalanceInr ?? user?.bonusBalanceInr ?? 0;

  return (
    <div className="max-w-[740px] lg:max-w-5xl mx-auto px-3.5 sm:px-6 py-6 space-y-5">
      {/* Header Banner */}
      <section className="stage-3d-slab p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <p className="text-xs font-mono text-[#ffd45a]">
            2-Tier System · Student Referrals &amp; Gifts (₹30/₹50) + Official Associate Cash Plan (₹100)
          </p>
          <h1 className="stage-heading font-display text-2xl sm:text-3xl font-black">
            Referrals, Rewards &amp; Student Gift Store
          </h1>
          <p className="text-xs sm:text-sm text-[#cbd5ff]">
            Join ₹30/₹50 to unlock your Student Referral Link for Contest Re-Entry &amp; Gifts — or buy ₹100 to become an Official Associate and unlock Multi-Level Cash Income &amp; UPI/Bank Withdrawals.
          </p>
        </div>

        {!user ? (
          <button
            type="button"
            onClick={onOpenAuth}
            className="stage-btn-gold min-h-[46px] px-5 py-2.5 text-xs sm:text-sm shrink-0"
          >
            Sign In to View Rewards &amp; Gifts
          </button>
        ) : (
          <div className="stage-3d-tile px-4 py-2.5 text-left sm:text-right shrink-0 space-y-0.5">
            <p className="text-[11px] font-mono text-[#ffd45a]">Account Tier</p>
            <p
              className={`font-display text-sm sm:text-base font-black ${
                isAssociate
                  ? 'text-[#4ade80]'
                  : isStudentTier
                  ? 'text-[#7dd3fc]'
                  : 'text-[#fbbf24]'
              }`}
            >
              {isAssociate
                ? 'Official Associate (₹100)'
                : isStudentTier
                ? 'Student Referrer (₹30/₹50)'
                : 'Free Explorer'}
            </p>
            {isAssociate && (
              <p className="text-[11px] font-mono text-[#cbd5ff]">
                Rank: {dashboard?.currentRankTitle || user.currentRankTitle || 'Member'}
              </p>
            )}
          </div>
        )}
      </section>

      {/* 2-Tier Plan Strip (Live Admin-Controlled Rates) */}
      {activeConfig && (
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Student Tier Card */}
          <div className="lg:col-span-5 stage-card p-5 space-y-3 border-[#38bdf8]/45">
            <div className="flex items-center justify-between gap-2">
              <h2 className="stage-heading font-display text-base font-black inline-flex items-center gap-2 text-[#7dd3fc]">
                <Sparkles className="w-4 h-4 text-[#38bdf8]" />
                Student Tier (₹30 / ₹50)
              </h2>
              <span
                className={`text-[11px] font-mono font-bold ${
                  activeConfig.studentReferralEnabled ? 'text-[#4ade80]' : 'text-[#ff7b8a]'
                }`}
              >
                {activeConfig.studentReferralEnabled ? 'ACTIVE' : 'PAUSED'}
              </span>
            </div>

            <p className="text-xs text-[#dbeafe] leading-relaxed">
              Refer friends to earn instant <strong>Reward Coins</strong> usable for <strong>Paid Contest Re-Entry</strong> or claiming <strong>Student Gifts</strong>. Cash withdrawal is locked on Student Tier.
            </p>

            <div className="grid grid-cols-3 gap-2">
              <div className="stage-subcard p-2.5 text-center border-[#38bdf8]/35">
                <p className="text-[10px] font-mono text-[#cbd5ff]">₹30 Invite</p>
                <p className="font-mono text-lg font-black text-[#ffd45a] tabular-nums">
                  +₹{activeConfig.studentRewardPkg30Inr}
                </p>
                <p className="text-[9px] text-[#7dd3fc]">Coins</p>
              </div>
              <div className="stage-subcard p-2.5 text-center border-[#38bdf8]/35">
                <p className="text-[10px] font-mono text-[#cbd5ff]">₹50 Invite</p>
                <p className="font-mono text-lg font-black text-[#ffd45a] tabular-nums">
                  +₹{activeConfig.studentRewardPkg50Inr}
                </p>
                <p className="text-[9px] text-[#7dd3fc]">Coins</p>
              </div>
              <div className="stage-subcard p-2.5 text-center border-[#38bdf8]/35">
                <p className="text-[10px] font-mono text-[#cbd5ff]">₹100 Invite</p>
                <p className="font-mono text-lg font-black text-[#4ade80] tabular-nums">
                  +₹{activeConfig.studentRewardPkg100Inr}
                </p>
                <p className="text-[9px] text-[#7dd3fc]">Coins</p>
              </div>
            </div>

            {isStudentTier && onUnlock100Package && (
              <button
                type="button"
                onClick={onUnlock100Package}
                className="stage-btn-gold w-full min-h-[40px] px-4 py-2 text-xs font-extrabold"
              >
                Upgrade to ₹100 Associate for Cash Withdrawal →
              </button>
            )}
          </div>

          {/* Official Associate Cash Plan Card */}
          <div className="lg:col-span-7 stage-card p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="stage-heading font-display text-base font-black inline-flex items-center gap-2">
                <Gift className="w-4 h-4 text-[#ffd45a]" />
                Official Associate Cash Plan (₹100 Package)
              </h2>
              <span
                className={`text-xs font-mono font-bold ${
                  activeConfig.enabled ? 'text-[#4ade80]' : 'text-[#ff7b8a]'
                }`}
              >
                {activeConfig.enabled ? 'ACTIVE' : 'PAUSED BY ADMIN'}
              </span>
            </div>

            <div
              className={`grid grid-cols-2 ${
                activeConfig.sponsorEnabled
                  ? activeConfig.maxLevels <= 3
                    ? 'sm:grid-cols-4'
                    : 'sm:grid-cols-6'
                  : activeConfig.maxLevels <= 3
                  ? 'sm:grid-cols-3'
                  : 'sm:grid-cols-5'
              } gap-2`}
            >
              {activeConfig.sponsorEnabled && (
                <div className="stage-subcard p-2.5 text-center border-[#22c55e]/55 bg-[#1faa59]/10">
                  <p className="text-[11px] font-mono font-bold text-[#86efac]">
                    Sponsor Income
                  </p>
                  <p className="font-mono text-lg font-black text-[#4ade80] tabular-nums mt-0.5">
                    {activeConfig.sponsorPercent}%
                  </p>
                  <p className="text-[10px] text-[#cbd5ff]">Direct Cash</p>
                </div>
              )}
              {activeConfig.levelPercents.slice(0, activeConfig.maxLevels).map((pct, idx) => (
                <div key={idx} className="stage-subcard p-2.5 text-center">
                  <p className="text-[11px] font-mono font-bold text-[#cbd5ff]">
                    Level {idx + 1} · {getReferralLevelTitle(idx + 1)}
                  </p>
                  <p className="font-mono text-lg font-black text-[#ffd45a] tabular-nums mt-0.5">
                    {pct}%
                  </p>
                </div>
              ))}
            </div>

            {activeConfig.incomeShareEnabled && (
              <div className="stage-subcard p-3 border-[#c084fc]/50 space-y-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-extrabold text-[#e9d5ff]">
                    Team Monthly Income Share ({activeConfig.incomeShareMaxLevels} Levels)
                  </p>
                  <span className="text-[10px] font-mono text-[#ffd45a]">
                    Income on Team Member&apos;s Income
                  </span>
                </div>
                <p className="text-[11px] text-[#cbd5ff]">
                  Official Associates receive{' '}
                  {activeConfig.incomeSharePercents
                    .slice(0, activeConfig.incomeShareMaxLevels)
                    .map((p, i) => `L${i + 1}: ${p}%`)
                    .join(' · ')}{' '}
                  on their team&apos;s cash earnings, with full UPI &amp; Bank Withdrawal unlocked.
                </p>
              </div>
            )}
          </div>
        </section>
      )}

      {/* Authenticated User Wallet, Invite & Gift Store */}
      {user && dashboard && (
        <>
          {/* 4-Card Wallet & Team Metrics */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="stage-card p-4">
              <div className="flex items-center justify-between text-xs text-[#b9c3ff]">
                <span>Withdrawable Cash</span>
                <Wallet className="w-4 h-4 text-[#4ade80]" />
              </div>
              <p className="font-mono text-2xl font-black text-[#4ade80] tabular-nums mt-1.5">
                ₹{dashboard.walletBalanceInr.toLocaleString('en-IN')}
              </p>
              <p className="text-[11px] mt-0.5 tabular-nums">
                {dashboard.canWithdraw ? (
                  <span className="text-[#86efac] font-semibold">UPI / Bank Unlocked</span>
                ) : (
                  <span className="text-[#fbbf24] font-semibold">Locked (Need ₹100 Pkg)</span>
                )}
              </p>
            </div>

            <div className="stage-card p-4">
              <div className="flex items-center justify-between text-xs text-[#b9c3ff]">
                <span>Reward &amp; Bonus Coins</span>
                <Coins className="w-4 h-4 text-[#ffd45a]" />
              </div>
              <p className="font-mono text-2xl font-black text-[#ffd45a] tabular-nums mt-1.5">
                ₹{bonusBalanceInr.toLocaleString('en-IN')}
              </p>
              <p className="text-[11px] text-[#7dd3fc] mt-0.5 tabular-nums">
                Re-Entry &amp; Gifts · Earned: ₹{(dashboard.totalStudentRewardEarnedInr ?? 0).toLocaleString('en-IN')}
              </p>
            </div>

            <div className="stage-card p-4">
              <div className="flex items-center justify-between text-xs text-[#b9c3ff]">
                <span>Associate Income</span>
                <Trophy className="w-4 h-4 text-[#e879f9]" />
              </div>
              <p className="font-mono text-2xl font-black text-white tabular-nums mt-1.5">
                ₹{(dashboard.totalReferralEarnedInr + dashboard.totalRankRewardInr).toLocaleString('en-IN')}
              </p>
              <p className="text-[11px] text-[#b9c3ff] mt-0.5 tabular-nums">
                Month ₹{(dashboard.thisMonthEarningInr ?? 0).toLocaleString('en-IN')} · Rank ₹{dashboard.totalRankRewardInr.toLocaleString('en-IN')}
              </p>
            </div>

            <div className="stage-card p-4">
              <div className="flex items-center justify-between text-xs text-[#b9c3ff]">
                <span>My Team</span>
                <Users className="w-4 h-4 text-[#38bdf8]" />
              </div>
              <p className="font-mono text-2xl font-black text-white tabular-nums mt-1.5">
                {dashboard.totalTeamSize}
              </p>
              <p className="text-[11px] text-[#b9c3ff] font-mono tabular-nums mt-0.5">
                {dashboard.directReferralsCount} Direct · ₹{dashboard.teamPaidVolumeInr} Vol
              </p>
            </div>
          </div>

          {/* Share Link & Code Card */}
          <section className="stage-card p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="stage-heading font-display text-base font-black">
                  {isStudentTier
                    ? 'Your Student Referral Code & Invite Link'
                    : isAssociate
                    ? 'Your Official Associate Referral Code & Invite Link'
                    : 'Your Personal Referral Code & Invite Link'}
                </h2>
                <p className="text-xs text-[#b9c3ff]">
                  {isStudentTier
                    ? 'Share this link with friends! Every verified ₹30, ₹50, or ₹100 entry gives you Reward Coins for Contest Re-Entry & Gifts.'
                    : `Anyone registering with your code automatically joins ${getReferralLevelTitle(1)} (Level 1) of your team.`}
                </p>
              </div>
              {dashboard.sponsor && (
                <div className="stage-subcard px-3 py-1.5 text-xs">
                  <span className="text-[#b9c3ff]">Sponsored by: </span>
                  <strong className="text-[#ffd45a]">{dashboard.sponsor.name}</strong>
                </div>
              )}
            </div>

            {isReferralUnlocked ? (
              <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
                <div className="md:col-span-4 stage-subcard p-3 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-[10px] font-mono text-[#b9c3ff] uppercase">Referral Code</p>
                    <p className="font-mono text-base font-black text-[#ffd45a] tracking-wider">
                      {dashboard.referralCode}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void copyValue(dashboard.referralCode, 'code')}
                    className="stage-btn min-h-[38px] px-3 py-1.5 text-xs inline-flex items-center gap-1.5 shrink-0"
                  >
                    {copiedType === 'code' ? (
                      <Check className="w-3.5 h-3.5 text-[#4ade80]" />
                    ) : (
                      <Copy className="w-3.5 h-3.5 text-[#ffd45a]" />
                    )}
                    <span>{copiedType === 'code' ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>

                <div className="md:col-span-8 stage-subcard p-3 flex items-center justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="text-[10px] font-mono text-[#b9c3ff] uppercase">Invite Link</p>
                    <p className="font-mono text-xs text-white truncate">{referralUrl}</p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => void copyValue(referralUrl, 'link')}
                      className="stage-btn min-h-[38px] px-3 py-1.5 text-xs inline-flex items-center gap-1"
                    >
                      {copiedType === 'link' ? (
                        <Check className="w-3.5 h-3.5 text-[#4ade80]" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      <span>{copiedType === 'link' ? 'Copied' : 'Link'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleShare()}
                      className="stage-btn-gold min-h-[38px] px-3.5 py-1.5 text-xs inline-flex items-center gap-1.5"
                    >
                      <Share2 className="w-3.5 h-3.5" />
                      <span>Share</span>
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <div className="stage-subcard p-4 border-[#f59e0b]/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-2.5 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-[#f5c542]/15 border border-[#f5c542]/60 text-[#ffd45a] flex items-center justify-center shrink-0">
                    <Lock className="w-4 h-4" />
                  </div>
                  <div className="space-y-0.5 min-w-0">
                    <p className="text-xs sm:text-sm font-extrabold text-[#ffd45a]">
                      Referral Link Locked — Purchase ₹30, ₹50 or ₹100 Package
                    </p>
                    <p className="text-xs text-[#dbeafe] leading-relaxed">
                      Join any ₹30 or ₹50 package to unlock your Student Referral Link for Reward Coins &amp; Student Gifts — or join ₹100 to unlock Official Associate Cash Income &amp; Withdrawals.
                    </p>
                  </div>
                </div>
                {onUnlock100Package && (
                  <button
                    type="button"
                    onClick={onUnlock100Package}
                    className="stage-btn-gold min-h-[42px] px-4 py-2 text-xs font-extrabold whitespace-nowrap shrink-0"
                  >
                    Unlock Package →
                  </button>
                )}
              </div>
            )}

            {dashboard.canBindReferralOnce && (
              <form
                onSubmit={handleBindCode}
                className="pt-3 border-t border-white/10 flex flex-col sm:flex-row sm:items-center gap-2.5"
              >
                <span className="text-xs text-[#cbd5ff] shrink-0">Have a sponsor code?</span>
                <input
                  type="text"
                  value={bindCode}
                  onChange={(e) => setBindCode(e.target.value.toUpperCase())}
                  placeholder="Enter Referral Code (e.g. IBS8F2A10)"
                  className="stage-input flex-1 px-3 py-2 text-xs font-mono uppercase"
                />
                <button
                  type="submit"
                  disabled={binding || !bindCode.trim()}
                  className="stage-btn-gold min-h-[38px] px-4 py-1.5 text-xs disabled:opacity-50"
                >
                  {binding ? 'Linking...' : 'Apply Code'}
                </button>
              </form>
            )}

            {bindMsg && <p className="text-xs font-bold text-[#4ade80]">{bindMsg}</p>}
            {bindError && <p className="text-xs font-bold text-[#ff7b8a]">{bindError}</p>}
          </section>

          {/* Student Gift Store & Claim Redemption */}
          {(activeConfig?.studentGiftsEnabled || (dashboard.giftClaims && dashboard.giftClaims.length > 0)) && (
            <section className="stage-card p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="stage-heading font-display text-base font-black inline-flex items-center gap-2">
                    <Package className="w-4 h-4 text-[#ffd45a]" />
                    Student Gift Store (Redeem Reward &amp; Bonus Coins)
                  </h2>
                  <p className="text-xs text-[#b9c3ff]">
                    Use your non-withdrawable Reward Coins for Paid Contest Re-Entry or claim physical &amp; digital Student Gifts below.
                  </p>
                </div>
                <div className="stage-subcard px-3.5 py-2 text-right tabular-nums">
                  <p className="text-[10px] font-mono text-[#b9c3ff]">Available Coins</p>
                  <p className="font-mono text-lg font-black text-[#ffd45a]">
                    ₹{bonusBalanceInr.toLocaleString('en-IN')}
                  </p>
                </div>
              </div>

              {claimMsg && (
                <div className="p-3 rounded-xl bg-[#1faa59]/25 border border-[#4ade80] text-xs text-white font-semibold">
                  {claimMsg}
                </div>
              )}

              {activeConfig?.studentGiftsEnabled && giftCatalog.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {giftCatalog.map((gift) => {
                    const pct = Math.min(100, Math.round((bonusBalanceInr / Math.max(1, gift.costInr)) * 100));
                    const canAfford = bonusBalanceInr >= gift.costInr && accountTier !== 'none';
                    return (
                      <div
                        key={gift.id}
                        className={`stage-subcard p-4 flex flex-col justify-between gap-3 ${
                          canAfford ? 'border-[#ffd45a]/70' : ''
                        }`}
                      >
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="px-2 py-0.5 rounded bg-[#f5c542]/20 border border-[#f5c542]/50 text-[10px] font-mono font-bold text-[#ffd45a]">
                              {gift.badge || 'Gift'}
                            </span>
                            <span className="font-mono text-sm font-black text-[#4ade80] tabular-nums">
                              ₹{gift.costInr.toLocaleString('en-IN')} Coins
                            </span>
                          </div>
                          <p className="font-display text-sm font-black text-white leading-snug">
                            {gift.title}
                          </p>
                          <p className="text-[11px] text-[#cbd5ff] leading-relaxed">
                            {gift.description}
                          </p>
                        </div>

                        <div className="space-y-2">
                          <div className="space-y-1">
                            <div className="flex justify-between text-[10px] font-mono text-[#b9c3ff] tabular-nums">
                              <span>Progress</span>
                              <span>
                                ₹{Math.min(bonusBalanceInr, gift.costInr).toFixed(0)} / ₹{gift.costInr} ({pct}%)
                              </span>
                            </div>
                            <div className="h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
                              <div
                                className="h-full bg-gradient-to-r from-[#38bdf8] to-[#ffd45a] transition-all"
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                          </div>

                          <button
                            type="button"
                            disabled={!canAfford}
                            onClick={() => {
                              setClaimError('');
                              setClaimMsg('');
                              setClaimingGift(gift);
                            }}
                            className={`w-full min-h-[38px] px-3 py-1.5 text-xs font-extrabold rounded-xl transition-all ${
                              canAfford
                                ? 'stage-btn-gold'
                                : 'bg-white/5 border border-white/10 text-[#94a3b8] cursor-not-allowed'
                            }`}
                          >
                            {accountTier === 'none'
                              ? 'Buy ₹30+ Pkg to Unlock'
                              : bonusBalanceInr >= gift.costInr
                              ? 'Claim Gift Now →'
                              : `Need ₹${Math.ceil(gift.costInr - bonusBalanceInr)} More`}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {dashboard.giftClaims && dashboard.giftClaims.length > 0 && (
                <div className="pt-3 border-t border-white/10 space-y-2">
                  <p className="text-xs font-bold text-[#ffd45a]">My Gift Claims</p>
                  <div className="space-y-2">
                    {dashboard.giftClaims.map((gc) => (
                      <div
                        key={gc.id}
                        className="stage-subcard p-3 flex flex-wrap items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0 space-y-0.5">
                          <p className="font-bold text-white truncate">
                            🎁 {gc.giftTitle} (₹{gc.costInr} Coins)
                          </p>
                          <p className="text-[11px] text-[#b9c3ff] truncate">
                            {gc.recipientName} · {gc.phone} · {new Date(gc.createdAt).toLocaleDateString('en-IN')}
                            {gc.dispatchRef ? ` · Tracking/Ref: ${gc.dispatchRef}` : ''}
                            {gc.adminNote ? ` · ${gc.adminNote}` : ''}
                          </p>
                        </div>
                        <span
                          className={`inline-flex items-center gap-1 font-mono text-[11px] font-extrabold uppercase shrink-0 ${
                            gc.status === 'approved'
                              ? 'text-[#4ade80]'
                              : gc.status === 'rejected'
                              ? 'text-[#ff7b8a]'
                              : 'text-[#ffd45a]'
                          }`}
                        >
                          {gc.status === 'approved' ? (
                            <Check className="w-3.5 h-3.5" />
                          ) : gc.status === 'rejected' ? (
                            <XCircle className="w-3.5 h-3.5" />
                          ) : (
                            <Clock className="w-3.5 h-3.5" />
                          )}
                          {gc.status === 'approved'
                            ? 'Dispatched'
                            : gc.status === 'rejected'
                            ? 'Refunded'
                            : 'Pending Dispatch'}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </section>
          )}

          {/* Wallet Withdrawal Request Card (Official Associate ₹100 ONLY) */}
          <section className="stage-card p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="stage-heading font-display text-base font-black inline-flex items-center gap-2">
                  <ArrowDownToLine className="w-4 h-4 text-[#4ade80]" />
                  Withdraw Wallet Balance (UPI / Bank)
                </h2>
                <p className="text-xs text-[#b9c3ff]">
                  Minimum withdrawal ₹50. Cash withdrawal is available exclusively for Official Associates (₹100 Package). Student Reward Coins (₹{bonusBalanceInr.toLocaleString('en-IN')}) apply to Contest Re-Entry &amp; Gifts only.
                </p>
              </div>
              <div className="stage-subcard px-3.5 py-2 text-right tabular-nums">
                <p className="text-[10px] font-mono text-[#b9c3ff]">Withdrawable</p>
                <p className="font-mono text-lg font-black text-[#4ade80]">
                  ₹{dashboard.walletBalanceInr.toLocaleString('en-IN')}
                </p>
              </div>
            </div>

            {!dashboard.canWithdraw ? (
              <div className="stage-subcard p-4 border-[#f59e0b]/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-2.5 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-[#f5c542]/15 border border-[#f5c542]/60 text-[#ffd45a] flex items-center justify-center shrink-0">
                    <Lock className="w-4 h-4" />
                  </div>
                  <div className="space-y-0.5 min-w-0">
                    <p className="text-xs sm:text-sm font-extrabold text-[#ffd45a]">
                      Cash Withdrawal Locked — ₹100 Official Associate Package Required
                    </p>
                    <p className="text-xs text-[#dbeafe] leading-relaxed">
                      On the ₹30 / ₹50 Student Tier, referral rewards go directly to your Reward Wallet for Contest Re-Entry &amp; Student Gifts. Buy the ₹100 Diamond Package to unlock Sponsor Income, Multi-Level Commissions, Team Share, Rank Bonuses &amp; UPI/Bank Payouts.
                    </p>
                  </div>
                </div>
                {onUnlock100Package && (
                  <button
                    type="button"
                    onClick={onUnlock100Package}
                    className="stage-btn-gold min-h-[42px] px-4 py-2 text-xs font-extrabold whitespace-nowrap shrink-0"
                  >
                    Upgrade to ₹100 Associate →
                  </button>
                )}
              </div>
            ) : (
              <>
                {wError && (
                  <div className="p-3 rounded-xl bg-[#e03144]/25 border border-[#e03144] text-xs text-white font-semibold">
                    {wError}
                  </div>
                )}
                {wMsg && (
                  <div className="p-3 rounded-xl bg-[#1faa59]/25 border border-[#4ade80] text-xs text-white font-semibold">
                    {wMsg}
                  </div>
                )}

                <form onSubmit={handleSubmitWithdrawal} className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-[11px] font-mono text-[#ffd45a] mb-1">
                        Payout Method
                      </label>
                      <div className="grid grid-cols-2 gap-1.5">
                        <button
                          type="button"
                          onClick={() => setWMethod('upi')}
                          className={`min-h-[40px] rounded-xl text-xs font-bold border transition-colors ${
                            wMethod === 'upi'
                              ? 'stage-btn-gold'
                              : 'bg-white/5 border-white/15 text-white hover:bg-white/10'
                          }`}
                        >
                          UPI Payout
                        </button>
                        <button
                          type="button"
                          onClick={() => setWMethod('bank')}
                          className={`min-h-[40px] rounded-xl text-xs font-bold border transition-colors ${
                            wMethod === 'bank'
                              ? 'stage-btn-gold'
                              : 'bg-white/5 border-white/15 text-white hover:bg-white/10'
                          }`}
                        >
                          Bank Transfer
                        </button>
                      </div>
                    </div>

                    <div>
                      <label htmlFor="withdraw-amount-input" className="block text-[11px] font-mono text-[#ffd45a] mb-1">
                        Amount ₹ (Min ₹50)
                      </label>
                      <input
                        id="withdraw-amount-input"
                        type="number"
                        required
                        min={50}
                        max={Math.max(50, Math.floor(dashboard.walletBalanceInr))}
                        value={wAmount}
                        onChange={(e) => setWAmount(e.target.value)}
                        placeholder="50"
                        className="stage-input w-full px-3 py-2 text-sm font-mono font-bold"
                      />
                    </div>

                    {wMethod === 'upi' ? (
                      <div>
                        <label htmlFor="withdraw-upi-input" className="block text-[11px] font-mono text-[#ffd45a] mb-1">
                          Your UPI ID *
                        </label>
                        <input
                          id="withdraw-upi-input"
                          type="text"
                          required
                          value={wUpiId}
                          onChange={(e) => setWUpiId(e.target.value)}
                          placeholder="yourname@okicici"
                          className="stage-input w-full px-3 py-2 text-sm font-mono"
                        />
                      </div>
                    ) : (
                      <div>
                        <label htmlFor="withdraw-holder-input" className="block text-[11px] font-mono text-[#ffd45a] mb-1">
                          Account Holder Name *
                        </label>
                        <input
                          id="withdraw-holder-input"
                          type="text"
                          required
                          value={wAccountHolder}
                          onChange={(e) => setWAccountHolder(e.target.value)}
                          placeholder="Full Name"
                          className="stage-input w-full px-3 py-2 text-sm"
                        />
                      </div>
                    )}
                  </div>

                  {wMethod === 'bank' && (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="block text-[11px] font-mono text-[#b9c3ff] mb-1">
                          Bank Name
                        </label>
                        <input
                          type="text"
                          value={wBankName}
                          onChange={(e) => setWBankName(e.target.value)}
                          placeholder="e.g. SBI / HDFC"
                          className="stage-input w-full px-3 py-2 text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-mono text-[#ffd45a] mb-1">
                          Account Number *
                        </label>
                        <input
                          type="text"
                          required
                          value={wAccountNumber}
                          onChange={(e) => setWAccountNumber(e.target.value)}
                          placeholder="Account Number"
                          className="stage-input w-full px-3 py-2 text-xs font-mono"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-mono text-[#ffd45a] mb-1">
                          IFSC Code *
                        </label>
                        <input
                          type="text"
                          required
                          value={wIfsc}
                          onChange={(e) => setWIfsc(e.target.value.toUpperCase())}
                          placeholder="e.g. SBIN0001234"
                          className="stage-input w-full px-3 py-2 text-xs font-mono uppercase"
                        />
                      </div>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <p className="text-[11px] text-[#b9c3ff]">
                      If Admin rejects a payout request, the full amount is instantly refunded to your wallet.
                    </p>
                    <button
                      type="submit"
                      disabled={wSubmitting || dashboard.walletBalanceInr < 50}
                      className="stage-btn-gold min-h-[42px] px-5 py-2 text-xs font-black disabled:opacity-50"
                    >
                      {wSubmitting
                        ? 'Submitting Request...'
                        : dashboard.walletBalanceInr < 50
                        ? 'Min ₹50 Needed to Withdraw'
                        : 'Request Withdrawal'}
                    </button>
                  </div>
                </form>
              </>
            )}

            {dashboard.withdrawals && dashboard.withdrawals.length > 0 && (
              <div className="pt-3 border-t border-white/10 space-y-2">
                <p className="text-xs font-bold text-[#ffd45a]">My Withdrawal Requests</p>
                <div className="space-y-2">
                  {dashboard.withdrawals.map((w) => (
                    <div
                      key={w.id}
                      className="stage-subcard p-3 flex flex-wrap items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <p className="font-bold text-white truncate">
                          ₹{w.amountInr.toLocaleString('en-IN')} via{' '}
                          {w.payoutMethod === 'upi'
                            ? `UPI (${w.upiId})`
                            : `${w.bankName || 'Bank'} A/C ••••${(w.accountNumber || '').slice(-4)}`}
                        </p>
                        <p className="text-[11px] text-[#b9c3ff] truncate">
                          {new Date(w.createdAt).toLocaleString('en-IN')}
                          {w.payoutReference ? ` · Ref/UTR: ${w.payoutReference}` : ''}
                          {w.adminNote ? ` · ${w.adminNote}` : ''}
                        </p>
                      </div>
                      <span
                        className={`inline-flex items-center gap-1 font-mono text-[11px] font-extrabold uppercase shrink-0 ${
                          w.status === 'approved'
                            ? 'text-[#4ade80]'
                            : w.status === 'rejected'
                            ? 'text-[#ff7b8a]'
                            : 'text-[#ffd45a]'
                        }`}
                      >
                        {w.status === 'approved' ? (
                          <Check className="w-3.5 h-3.5" />
                        ) : w.status === 'rejected' ? (
                          <XCircle className="w-3.5 h-3.5" />
                        ) : (
                          <Clock className="w-3.5 h-3.5" />
                        )}
                        {w.status === 'approved' ? 'Paid' : w.status}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>

          {/* Multi-Level Team Viewer */}
          <section className="stage-card p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="stage-heading font-display text-base font-black">
                  Team Network Breakdown (Up to Level {dashboard.config.maxLevels})
                </h2>
                <p className="text-xs text-[#b9c3ff]">
                  Tap a level to inspect your team members and their paid quiz volume.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {dashboard.teamByLevel.map((lvl) => (
                <button
                  key={lvl.level}
                  type="button"
                  onClick={() => setActiveLevelTab(lvl.level)}
                  className={`min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-mono font-bold transition-colors ${
                    activeLevelTab === lvl.level
                      ? 'stage-btn-gold'
                      : 'bg-white/10 border border-white/15 text-white hover:bg-white/15'
                  }`}
                >
                  {getReferralLevelTitle(lvl.level)} ({lvl.members.length}) · {lvl.percent}%
                </button>
              ))}
            </div>

            {(() => {
              const currentLevelData =
                dashboard.teamByLevel.find((l) => l.level === activeLevelTab) ?? dashboard.teamByLevel[0];
              if (!currentLevelData || currentLevelData.members.length === 0) {
                return (
                  <div className="stage-subcard p-6 text-center text-xs text-[#b9c3ff]">
                    No members in {getReferralLevelTitle(activeLevelTab)} yet.{' '}
                    {isReferralUnlocked
                      ? 'Share your referral link to grow your team!'
                      : 'Purchase any ₹30, ₹50 or ₹100 package to unlock your referral link!'}
                  </div>
                );
              }
              return (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {currentLevelData.members.map((m) => (
                    <div
                      key={m.id}
                      className="stage-subcard p-3 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-white truncate">{m.name}</p>
                        <p className="text-[11px] text-[#b9c3ff] truncate">{m.state}</p>
                      </div>
                      <div className="text-right font-mono tabular-nums shrink-0">
                        <p className="text-xs font-black text-[#4ade80]">₹{m.paidInr} Paid</p>
                        <p className="text-[10px] text-[#b9c3ff]">
                          {getReferralLevelTitle(currentLevelData.level)}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              );
            })()}
          </section>
        </>
      )}

      {/* Rank Rewards Roadmap (Official Associates ₹100) */}
      <section className="stage-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="stage-heading font-display text-base font-black inline-flex items-center gap-2">
              <Award className="w-4 h-4 text-[#ffd45a]" />
              Associate Rank Reward Milestones (₹100 Package)
            </h2>
            <p className="text-xs text-[#b9c3ff]">
              Official Associates unlock automatic cash rank bonuses as directs, team size, and team paid volume grow.
            </p>
          </div>
          {activeConfig && (
            <span
              className={`text-xs font-mono font-bold ${
                activeConfig.rankRewardsEnabled ? 'text-[#4ade80]' : 'text-[#ff7b8a]'
              }`}
            >
              {activeConfig.rankRewardsEnabled ? 'AUTO-REWARDS ON' : 'PAUSED BY ADMIN'}
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {rankList.map((tier) => {
            const unlocked = Boolean(tier.unlocked);
            return (
              <div
                key={tier.id}
                className={`stage-subcard p-4 space-y-2 ${
                  unlocked ? 'border-[#4ade80]/70 bg-[#1faa59]/10' : ''
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-display text-sm font-black text-white">{tier.title}</span>
                  <span className="font-mono text-sm font-black text-[#ffd45a] tabular-nums">
                    +₹{tier.rewardInr.toLocaleString('en-IN')}
                  </span>
                </div>
                <div className="text-[11px] font-mono text-[#cbd5ff] space-y-0.5 tabular-nums">
                  <p>Directs: {dashboard ? `${dashboard.directReferralsCount}/${tier.minDirects}` : tier.minDirects}</p>
                  <p>Team Size: {dashboard ? `${dashboard.totalTeamSize}/${tier.minTeamSize}` : tier.minTeamSize}</p>
                  <p>
                    Team Paid Volume: ₹
                    {dashboard ? `${dashboard.teamPaidVolumeInr}/${tier.minPaidVolumeInr}` : tier.minPaidVolumeInr}
                  </p>
                </div>
                <div className="pt-1 flex items-center gap-1.5 text-[11px] font-bold">
                  <ShieldCheck className={`w-3.5 h-3.5 ${unlocked ? 'text-[#4ade80]' : 'text-[#94a3b8]'}`} />
                  <span className={unlocked ? 'text-[#4ade80]' : 'text-[#94a3b8]'}>
                    {unlocked
                      ? 'Unlocked & Credited'
                      : isStudentTier
                      ? 'Official Associate (₹100) Only'
                      : 'In Progress'}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Commission & Reward Statement */}
      {user && dashboard && (
        <section className="stage-card p-5 space-y-3">
          <h2 className="stage-heading font-display text-base font-black">
            Commission, Bonus &amp; Gift Statement
          </h2>
          {loading && dashboard.ledger.length === 0 ? (
            <p className="text-xs text-[#b9c3ff] py-4">Loading statement...</p>
          ) : dashboard.ledger.length === 0 ? (
            <p className="text-xs text-[#b9c3ff] py-4">
              No referral rewards, gifts, or commissions recorded yet. Invite friends and earn whenever they enter a paid quiz!
            </p>
          ) : (
            <div className="space-y-2">
              {dashboard.ledger.map((row) => (
                <div
                  key={row.id}
                  className="stage-subcard p-3.5 flex flex-wrap items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-white truncate">
                      {row.entryType === 'student_referral_reward'
                        ? `🎓 Student Referral Reward · ${row.sourceUserName}`
                        : row.entryType === 'gift_claim'
                        ? `🎁 Gift Claimed: ${row.contestTitle}`
                        : row.entryType === 'gift_refund'
                        ? `↩️ Gift Coins Refunded: ${row.contestTitle}`
                        : row.entryType === 'sponsor_income'
                        ? `🤝 Sponsor Income (${row.percent}%) · ${row.sourceUserName}`
                        : row.entryType === 'income_override'
                        ? `💫 Team Income Share L${row.level} (${row.percent}%) · ${row.sourceUserName}`
                        : row.entryType === 'rank_reward'
                        ? `🏆 Rank Bonus: ${row.rankTitle || row.contestTitle}`
                        : row.entryType === 'withdrawal_request'
                        ? `💸 Withdrawal Requested`
                        : row.entryType === 'withdrawal_refund'
                        ? `↩️ Withdrawal Refunded`
                        : row.entryType === 'checkin_bonus'
                        ? `🪙 Daily Check-In Bonus Coin (${row.contestTitle || 'Entry Only'})`
                        : row.entryType === 'contest_entry_bonus'
                        ? `🎟️ Coins Used · ${row.contestTitle || 'Paid Contest Entry'}`
                        : row.entryType === 'contest_bonus_refund'
                        ? `↩️ Coins Refunded · ${row.contestTitle || 'Contest'}`
                        : row.entryType === 'admin_adjustment'
                        ? `⚙️ ${row.contestTitle || 'Admin Adjustment'}`
                        : `${getReferralLevelTitle(row.level)} (${row.percent}%) · ${row.sourceUserName}`}
                    </p>
                    <p className="text-xs text-[#b9c3ff] truncate">{row.note}</p>
                  </div>
                  <div className="text-right font-mono tabular-nums shrink-0">
                    <p className={`text-sm font-black ${row.amountInr >= 0 ? 'text-[#4ade80]' : 'text-[#ff7b8a]'}`}>
                      {row.amountInr >= 0 ? '+' : ''}₹{row.amountInr.toFixed(2)}
                    </p>
                    <p className="text-[10px] text-[#b9c3ff]">
                      {new Date(row.createdAt).toLocaleDateString('en-IN')}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Claim Student Gift Modal */}
      {claimingGift && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="claim-gift-modal-title"
          className="fixed inset-0 z-50 bg-[#030620]/85 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4"
          onClick={() => setClaimingGift(null)}
        >
          <div
            className="stage-card w-full max-w-md p-5 sm:p-6 space-y-4 text-left"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[11px] font-mono font-bold text-[#ffd45a]">
                  REDEEM ₹{claimingGift.costInr} REWARD COINS
                </p>
                <h3
                  id="claim-gift-modal-title"
                  className="stage-heading font-display text-lg font-black text-white"
                >
                  {claimingGift.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setClaimingGift(null)}
                aria-label="Close gift claim modal"
                className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-[#dbeafe]">{claimingGift.description}</p>

            {claimError && (
              <div className="p-3 rounded-xl bg-[#e03144]/25 border border-[#e03144] text-xs text-white font-semibold">
                {claimError}
              </div>
            )}

            <form onSubmit={handleClaimGiftSubmit} className="space-y-3">
              <div>
                <label htmlFor="gift-recipient-name" className="block text-[11px] font-mono text-[#ffd45a] mb-1">
                  Recipient Full Name *
                </label>
                <input
                  id="gift-recipient-name"
                  type="text"
                  required
                  value={claimName}
                  onChange={(e) => setClaimName(e.target.value)}
                  placeholder="Student full name"
                  className="stage-input w-full px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label htmlFor="gift-recipient-phone" className="block text-[11px] font-mono text-[#ffd45a] mb-1">
                  10-Digit Mobile / WhatsApp Number *
                </label>
                <input
                  id="gift-recipient-phone"
                  type="tel"
                  required
                  maxLength={10}
                  value={claimPhone}
                  onChange={(e) => setClaimPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                  placeholder="e.g. 9876543210"
                  className="stage-input w-full px-3 py-2 text-sm font-mono"
                />
              </div>

              <div>
                <label htmlFor="gift-delivery-address" className="block text-[11px] font-mono text-[#ffd45a] mb-1">
                  Full Delivery Address + PIN (or Email for Digital Pass) *
                </label>
                <textarea
                  id="gift-delivery-address"
                  rows={3}
                  required
                  value={claimAddress}
                  onChange={(e) => setClaimAddress(e.target.value)}
                  placeholder="House/Street, City, State, PIN Code — or Email ID for Digital E-Pass"
                  className="stage-input w-full px-3 py-2 text-xs"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setClaimingGift(null)}
                  className="stage-btn px-4 py-2 text-xs"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={claimSubmitting}
                  className="stage-btn-gold px-5 py-2 text-xs font-black disabled:opacity-50"
                >
                  {claimSubmitting ? 'Submitting Claim...' : `Confirm Claim (-₹${claimingGift.costInr})`}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
