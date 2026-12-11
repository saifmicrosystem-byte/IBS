import { useCallback, useEffect, useState } from 'react';
import {
  ArrowDownToLine,
  Award,
  Check,
  Clock,
  Copy,
  Gift,
  Lock,
  Share2,
  ShieldCheck,
  Trophy,
  Users,
  Wallet,
  XCircle,
} from 'lucide-react';
import { api } from '../lib/api';
import { getReferralLevelTitle } from '../lib/referralLevels';
import type { RankRewardTier, ReferralDashboardData, UserProfile } from '../types';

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

  const isReferralUnlocked = Boolean(dashboard?.referralUnlocked && dashboard?.referralCode);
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
    const text = `Join Indian Best Scholarship (IBS) using my Referral Code ${dashboard.referralCode} and compete in live quiz scholarships! ${referralUrl}`;
    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({
          title: 'Indian Best Scholarship Invite',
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

  const activeConfig = dashboard?.config ?? publicProgram;
  const rankList = dashboard?.rankRoadmap ?? publicProgram?.rankTiers ?? [];

  return (
    <div className="max-w-[740px] lg:max-w-5xl mx-auto px-3.5 sm:px-6 py-6 space-y-5">
      {/* Header Banner */}
      <section className="stage-3d-slab p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <p className="text-xs font-mono text-[#ffd45a]">
            Multi-Level Team Income · {activeConfig?.maxLevels ?? 5}-Level Commission & Rank Rewards
          </p>
          <h1 className="stage-heading font-display text-2xl sm:text-3xl font-black">
            Referrals, Team &amp; Level Rewards
          </h1>
          <p className="text-xs sm:text-sm text-[#cbd5ff]">
            Refer friends to build your team. Whenever anyone in your team joins a paid scholarship quiz, you earn automatic level commission plus milestone rank bonuses.
          </p>
        </div>

        {!user ? (
          <button
            type="button"
            onClick={onOpenAuth}
            className="stage-btn-gold min-h-[46px] px-5 py-2.5 text-xs sm:text-sm shrink-0"
          >
            Sign In to View Rewards &amp; Referral Plan
          </button>
        ) : (
          <div className="stage-3d-tile px-4 py-2.5 text-right shrink-0">
            <p className="text-[11px] font-mono text-[#ffd45a]">Active Rank</p>
            <p className="font-display text-base font-black text-[#4ade80]">
              {dashboard?.currentRankTitle || user.currentRankTitle || 'Member'}
            </p>
          </div>
        )}
      </section>

      {/* Live Admin Commission Structure Strip */}
      {activeConfig && (
        <section className="stage-card p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="stage-heading font-display text-base font-black inline-flex items-center gap-2">
              <Gift className="w-4 h-4 text-[#ffd45a]" />
              Live {activeConfig.maxLevels}-Level Commission Plan (Admin Controlled)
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
                  : 'lg:grid-cols-6'
                : activeConfig.maxLevels <= 3
                ? 'sm:grid-cols-3'
                : 'lg:grid-cols-5'
            } gap-2.5`}
          >
            {activeConfig.sponsorEnabled && (
              <div className="stage-subcard p-3 text-center border-[#22c55e]/55 bg-[#1faa59]/10">
                <p className="text-xs font-mono font-bold text-[#86efac]">
                  Sponsor Income
                </p>
                <p className="font-mono text-xl font-black text-[#4ade80] tabular-nums mt-0.5">
                  {activeConfig.sponsorPercent}%
                </p>
                <p className="text-[10px] text-[#cbd5ff]">Direct Referrer</p>
              </div>
            )}
            {activeConfig.levelPercents.slice(0, activeConfig.maxLevels).map((pct, idx) => (
              <div key={idx} className="stage-subcard p-3 text-center">
                <p className="text-xs font-mono font-bold text-[#cbd5ff]">
                  Level {idx + 1} · {getReferralLevelTitle(idx + 1)}
                </p>
                <p className="font-mono text-xl font-black text-[#ffd45a] tabular-nums mt-0.5">
                  {pct}%
                </p>
              </div>
            ))}
          </div>

          {activeConfig.incomeShareEnabled && (
            <div className="stage-subcard p-3.5 border-[#c084fc]/50 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs sm:text-sm font-extrabold text-[#e9d5ff]">
                  Team Monthly Income Share ({activeConfig.incomeShareMaxLevels} Levels)
                </p>
                <span className="text-[11px] font-mono text-[#ffd45a]">
                  Income on Team Member&apos;s Income
                </span>
              </div>
              <p className="text-xs text-[#cbd5ff]">
                For example, if a team member earns ₹100 in a month, their upline receives{' '}
                {activeConfig.incomeSharePercents
                  .slice(0, activeConfig.incomeShareMaxLevels)
                  .map((p, i) => `Level ${i + 1}: ${p}%`)
                  .join(' · ')}{' '}
                distributed automatically across upline levels.
              </p>
            </div>
          )}
        </section>
      )}

      {/* Authenticated User Wallet, Invite & Team Tree */}
      {user && dashboard && (
        <>
          {/* 4-Card Wallet & Team Metrics */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="stage-card p-4">
              <div className="flex items-center justify-between text-xs text-[#b9c3ff]">
                <span>Withdrawable Wallet</span>
                <Wallet className="w-4 h-4 text-[#4ade80]" />
              </div>
              <p className="font-mono text-2xl font-black text-[#4ade80] tabular-nums mt-1.5">
                ₹{dashboard.walletBalanceInr.toLocaleString('en-IN')}
              </p>
              <p className="text-[11px] text-[#b9c3ff] mt-0.5 tabular-nums">
                Check-in Bonus: ₹{(dashboard.bonusBalanceInr ?? user.bonusBalanceInr ?? 0).toLocaleString('en-IN')} (Entry Only)
              </p>
            </div>

            <div className="stage-card p-4">
              <div className="flex items-center justify-between text-xs text-[#b9c3ff]">
                <span>Referral &amp; Share Income</span>
                <Gift className="w-4 h-4 text-[#ffd45a]" />
              </div>
              <p className="font-mono text-2xl font-black text-[#ffd45a] tabular-nums mt-1.5">
                ₹{dashboard.totalReferralEarnedInr.toLocaleString('en-IN')}
              </p>
              <p className="text-[11px] text-[#b9c3ff] mt-0.5 tabular-nums">
                This Month ₹{(dashboard.thisMonthEarningInr ?? 0).toLocaleString('en-IN')} · Share ₹{(dashboard.totalIncomeShareEarnedInr ?? 0).toLocaleString('en-IN')}
              </p>
            </div>

            <div className="stage-card p-4">
              <div className="flex items-center justify-between text-xs text-[#b9c3ff]">
                <span>Rank Rewards</span>
                <Trophy className="w-4 h-4 text-[#e879f9]" />
              </div>
              <p className="font-mono text-2xl font-black text-white tabular-nums mt-1.5">
                ₹{dashboard.totalRankRewardInr.toLocaleString('en-IN')}
              </p>
              <p className="text-[11px] text-[#4ade80] mt-0.5">{dashboard.currentRankTitle}</p>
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

          {/* Wallet Withdrawal Request Card */}
          <section className="stage-card p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="stage-heading font-display text-base font-black inline-flex items-center gap-2">
                  <ArrowDownToLine className="w-4 h-4 text-[#4ade80]" />
                  Withdraw Wallet Balance (UPI / Bank)
                </h2>
                <p className="text-xs text-[#b9c3ff]">
                  Minimum withdrawal ₹50. Only referral &amp; rank rewards are withdrawable; Daily Check-in Bonus Coins (₹{(dashboard.bonusBalanceInr ?? user.bonusBalanceInr ?? 0).toLocaleString('en-IN')}) are non-withdrawable and apply only to Paid Contest Entries.
                </p>
              </div>
              <div className="stage-subcard px-3.5 py-2 text-right tabular-nums">
                <p className="text-[10px] font-mono text-[#b9c3ff]">Withdrawable</p>
                <p className="font-mono text-lg font-black text-[#4ade80]">
                  ₹{dashboard.walletBalanceInr.toLocaleString('en-IN')}
                </p>
              </div>
            </div>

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

          {/* Share Link & Code Card */}
          <section className="stage-card p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="stage-heading font-display text-base font-black">
                  Your Personal Referral Code & Invite Link
                </h2>
                <p className="text-xs text-[#b9c3ff]">
                  Anyone registering with your code automatically joins {getReferralLevelTitle(1)} (Level 1) of your team.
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
                      Referral Link Locked — ₹100 Package Required
                    </p>
                    <p className="text-xs text-[#dbeafe] leading-relaxed">
                      Purchase the ₹100 Diamond Scholarship Package to unlock your personal referral code and invite link. Your referral link activates immediately after payment verification.
                    </p>
                  </div>
                </div>
                {onUnlock100Package && (
                  <button
                    type="button"
                    onClick={onUnlock100Package}
                    className="stage-btn-gold min-h-[42px] px-4 py-2 text-xs font-extrabold whitespace-nowrap shrink-0"
                  >
                    Buy ₹100 Package →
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

            {bindMsg && (
              <p className="text-xs font-bold text-[#4ade80]">{bindMsg}</p>
            )}
            {bindError && (
              <p className="text-xs font-bold text-[#ff7b8a]">{bindError}</p>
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
                      : 'Activate the ₹100 package to unlock your referral link and grow your team!'}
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

      {/* Rank Rewards Roadmap (Visible both before & after login) */}
      <section className="stage-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="stage-heading font-display text-base font-black inline-flex items-center gap-2">
              <Award className="w-4 h-4 text-[#ffd45a]" />
              Level &amp; Rank Reward Milestones
            </h2>
            <p className="text-xs text-[#b9c3ff]">
              Unlock automatic cash rank bonuses as your direct referrals, total team size, and team paid quiz volume grow.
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
                    {unlocked ? 'Unlocked & Credited' : 'In Progress'}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Commission & Rank Reward Ledger */}
      {user && dashboard && (
        <section className="stage-card p-5 space-y-3">
          <h2 className="stage-heading font-display text-base font-black">
            Commission & Reward Statement
          </h2>
          {loading && dashboard.ledger.length === 0 ? (
            <p className="text-xs text-[#b9c3ff] py-4">Loading statement...</p>
          ) : dashboard.ledger.length === 0 ? (
            <p className="text-xs text-[#b9c3ff] py-4">
              No referral commissions or rank bonuses credited yet. Invite friends and earn whenever they enter a paid quiz!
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
                      {row.entryType === 'sponsor_income'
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
                        ? `🎟️ Bonus Coins Used · ${row.contestTitle || 'Paid Contest Entry'}`
                        : row.entryType === 'contest_bonus_refund'
                        ? `↩️ Bonus Coins Refunded · ${row.contestTitle || 'Contest'}`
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
    </div>
  );
}
