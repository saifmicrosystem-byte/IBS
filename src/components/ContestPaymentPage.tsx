import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import {
  AlertCircle,
  ArrowLeft,
  Award,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Ticket,
  Wallet,
  Zap,
} from 'lucide-react';
import { api } from '../lib/api';
import { DigitalAdmitCardModal } from './CredentialModals';
import { getTierFromFee } from './StageEmblem';
import type { Contest, PaymentRecord, PaymentSettings, UserProfile } from '../types';

interface ContestPaymentPageProps {
  contest: Contest;
  user: UserProfile | null;
  lastRealtimeTick?: number;
  onBack: () => void;
  onOpenAuth: () => void;
  onPaymentUpdated: () => void;
  onEnterApprovedExam: (contest: Contest) => void;
}

export function ContestPaymentPage({
  contest,
  user,
  lastRealtimeTick = 0,
  onBack,
  onOpenAuth,
  onPaymentUpdated,
  onEnterApprovedExam,
}: ContestPaymentPageProps) {
  const [upiSettings, setUpiSettings] = useState<PaymentSettings>({
    upiId: 'indianbest@upi',
    payeeName: "India's Best Scholarship",
    instructions:
      'Scan QR or copy UPI ID, complete exact exam fee payment, and enter your 12-digit UTR number for Admin verification.',
  });
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [utrNumber, setUtrNumber] = useState('');
  const [payerUpiId, setPayerUpiId] = useState('');
  const [copiedField, setCopiedField] = useState<'upi' | 'amount' | 'account' | 'ifsc' | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [freeTestEnabled, setFreeTestEnabled] = useState(false);
  const [freeTestLoading, setFreeTestLoading] = useState(false);
  const [walletPaying, setWalletPaying] = useState(false);
  const [bonusBalanceInr, setBonusBalanceInr] = useState<number>(user?.bonusBalanceInr ?? 0);
  const [withdrawableBalanceInr, setWithdrawableBalanceInr] = useState<number>(user?.walletBalanceInr ?? 0);
  const [useBonusCoins, setUseBonusCoins] = useState(true);
  const [useWithdrawableToo, setUseWithdrawableToo] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [admitOpen, setAdmitOpen] = useState(false);
  const [error, setError] = useState('');
  const [localPayment, setLocalPayment] = useState<PaymentRecord | null>(null);
  const [serverStatus, setServerStatus] = useState<{
    isPaid: boolean;
    paymentStatus: 'none' | 'pending_approval' | 'paid' | 'rejected';
    attemptsCompletedCount: number;
  } | null>(null);

  const tier = getTierFromFee(contest.entryFeeInr);

  const loadConfigAndStatus = useCallback(async () => {
    try {
      const cfg = await api.payments.upiConfig();
      if (cfg.settings) {
        setUpiSettings(cfg.settings);
      }
      setFreeTestEnabled(Boolean(cfg.freeTestEnabled));
      if (user) {
        const [statusRes, checkinRes] = await Promise.all([
          api.payments.contestStatus(contest._id),
          api.referrals.checkinStatus().catch(() => null),
        ]);
        setLocalPayment(statusRes.latestPayment);
        setServerStatus({
          isPaid: statusRes.isPaid,
          paymentStatus: statusRes.paymentStatus,
          attemptsCompletedCount: statusRes.attemptsCompletedCount,
        });
        if (checkinRes) {
          setBonusBalanceInr(checkinRes.bonusBalanceInr);
          setWithdrawableBalanceInr(checkinRes.withdrawableBalanceInr);
        }
      } else {
        setLocalPayment(null);
        setServerStatus(null);
        setBonusBalanceInr(0);
        setWithdrawableBalanceInr(0);
      }
    } catch {
      // ignore transient fetch errors
    }
  }, [contest._id, user]);

  useEffect(() => {
    void loadConfigAndStatus();
  }, [loadConfigAndStatus, lastRealtimeTick]);

  const wholeBonusRupees = Math.floor(Math.max(0, bonusBalanceInr));
  const wholeWithdrawableRupees = Math.floor(Math.max(0, withdrawableBalanceInr));
  const canPayFullWithBonusOnly = wholeBonusRupees >= contest.entryFeeInr;
  const canPayFullWithCombined =
    wholeBonusRupees + wholeWithdrawableRupees >= contest.entryFeeInr;
  const appliedUtrDiscountInr =
    user && useBonusCoins && wholeBonusRupees > 0 && !canPayFullWithBonusOnly
      ? Math.min(wholeBonusRupees, Math.max(0, contest.entryFeeInr - 1))
      : 0;
  const payableUpiInr = Math.max(1, contest.entryFeeInr - appliedUtrDiscountInr);

  const upiUri = useMemo(() => {
    const params = new URLSearchParams({
      pa: upiSettings.upiId,
      pn: upiSettings.payeeName,
      am: String(payableUpiInr),
      cu: 'INR',
      tn: `IBS Rs${payableUpiInr} Contest`,
    });
    return `upi://pay?${params.toString()}`;
  }, [upiSettings.upiId, upiSettings.payeeName, payableUpiInr]);

  useEffect(() => {
    let active = true;
    void QRCode.toDataURL(upiUri, {
      width: 280,
      margin: 2,
      color: {
        dark: '#090e38',
        light: '#ffffff',
      },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [upiUri]);

  function handleCopy(field: 'upi' | 'amount' | 'account' | 'ifsc', text: string) {
    navigator.clipboard?.writeText(text).catch(() => undefined);
    setCopiedField(field);
    window.setTimeout(() => setCopiedField(null), 1800);
  }

  async function handleRefreshStatus() {
    setRefreshing(true);
    setError('');
    try {
      await loadConfigAndStatus();
      onPaymentUpdated();
    } finally {
      setRefreshing(false);
    }
  }

  async function handleSubmitUtr(e: FormEvent) {
    e.preventDefault();
    if (!user) {
      onOpenAuth();
      return;
    }

    const cleaned = utrNumber.trim().toUpperCase();
    if (!/^[A-Za-z0-9-]{8,36}$/.test(cleaned)) {
      setError('Please enter a valid 8–36 character UTR / Transaction Reference Number.');
      return;
    }

    setSubmitting(true);
    setError('');
    try {
      const res = await api.payments.submitUtr({
        contestId: contest._id,
        utrNumber: cleaned,
        payerUpiId: payerUpiId.trim() || undefined,
        useBonusCoins: appliedUtrDiscountInr > 0,
      });
      setLocalPayment(res.payment);
      setUtrNumber('');
      await loadConfigAndStatus();
      onPaymentUpdated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit UTR for approval');
    } finally {
      setSubmitting(false);
    }
  }

  async function handlePayWithWallet() {
    if (!user) {
      onOpenAuth();
      return;
    }

    setWalletPaying(true);
    setError('');
    try {
      const res = await api.payments.payWithWallet({
        contestId: contest._id,
        useWithdrawableToo: !canPayFullWithBonusOnly && useWithdrawableToo,
      });
      if (res.payment) {
        setLocalPayment(res.payment);
      }
      await loadConfigAndStatus();
      onPaymentUpdated();
      onEnterApprovedExam({
        ...contest,
        isPaid: true,
        isEnrolled: true,
        paymentStatus: 'paid',
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to complete wallet entry payment');
    } finally {
      setWalletPaying(false);
    }
  }

  async function handleFreeTestEntry() {
    if (!user) {
      onOpenAuth();
      return;
    }

    setFreeTestLoading(true);
    setError('');
    try {
      const res = await api.payments.freeTestEntry(contest._id);
      setLocalPayment(res.payment);
      onPaymentUpdated();
      onEnterApprovedExam({
        ...contest,
        isPaid: true,
        isEnrolled: true,
        paymentStatus: 'paid',
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to enter free test mode');
    } finally {
      setFreeTestLoading(false);
    }
  }

  const effectiveStatus = serverStatus?.paymentStatus || localPayment?.status || contest.paymentStatus || 'none';
  const effectiveUtr = localPayment?.utrNumber || contest.latestPayment?.utrNumber;
  const effectiveOrderId = localPayment?.orderId || contest.latestPayment?.orderId;
  const effectiveReviewNote = localPayment?.reviewNote || contest.latestPayment?.reviewNote;
  const effectiveSubmittedAt = localPayment?.utrSubmittedAt || contest.latestPayment?.utrSubmittedAt;
  const completedAttempts = serverStatus?.attemptsCompletedCount ?? contest.attemptsCount ?? 0;

  const isApproved = serverStatus ? serverStatus.isPaid : Boolean(contest.isPaid || effectiveStatus === 'paid');
  const isPending = !isApproved && effectiveStatus === 'pending_approval';
  const isRejected = !isApproved && effectiveStatus === 'rejected';

  const feeAccent =
    tier === 't10'
      ? 'text-[#38bdf8]'
      : tier === 't20'
      ? 'text-[#e879f9]'
      : 'text-[#fb7185]';

  return (
    <div className="max-w-5xl mx-auto px-3 sm:px-6 py-4 sm:py-6 space-y-4 font-poppins">
      {/* Top Return & Package Summary Header */}
      <section className="stage-3d-slab p-4 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={onBack}
            className="stage-btn min-h-[42px] px-3.5 py-2 text-xs font-bold inline-flex items-center gap-1.5"
          >
            <ArrowLeft className="w-4 h-4 text-[#ffd45a]" />
            <span>Back to Home</span>
          </button>

          <div className="flex items-center gap-2 text-xs font-mono">
            <ShieldCheck className="w-4 h-4 text-[#4ade80]" />
            <span className="text-[#cbd5ff]">Admin Verified UPI Entry</span>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1 border-t border-white/10">
          <div className="space-y-1">
            <p className="text-xs font-mono text-[#ffd45a]">
              Scholarship Exam Fee Checkout ·{' '}
              {(contest.roundsCount ?? 1) > 1
                ? `${contest.roundsCount} Rounds × ${contest.questionsPerRound ?? 5} Questions`
                : `${contest.questionCount || 5} Questions · 100-User Batch (Top 10 Next Level)`}
            </p>
            <h1 className="stage-heading font-display text-xl sm:text-2xl font-black text-white">
              {contest.title}
            </h1>
            <p className="text-xs text-[#cbd5ff]">
              Scoring: +{contest.marksPerQuestion} / -{contest.negativeMarking} · Duration: {contest.durationMinutes} min · Prize Pool:{' '}
              <span className="font-bold text-[#4ade80] tabular-nums">
                ₹{contest.prizePoolInr.toLocaleString('en-IN')}
              </span>
            </p>
          </div>

          <div className="stage-subcard px-4 py-3 text-left sm:text-right shrink-0">
            <p className="text-[11px] font-mono text-[#b9c3ff]">Exam Fee</p>
            <p className={`font-mono text-3xl font-black tabular-nums ${feeAccent}`}>
              ₹{contest.entryFeeInr.toLocaleString('en-IN')}
            </p>
          </div>
        </div>
      </section>

      {/* Main 2-Column Payment Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        {/* Left: Scannable QR Code & Copyable UPI ID */}
        <section className="lg:col-span-5 stage-card p-5 flex flex-col justify-between space-y-4">
          <div className="space-y-3 text-center">
            <div className="flex items-center justify-center gap-2 text-xs font-mono font-bold text-[#ffd45a]">
              <QrCode className="w-4 h-4" />
              <span>SCAN QR &amp; PAY ₹{payableUpiInr}</span>
            </div>

            <div className="mx-auto w-56 h-56 sm:w-60 sm:h-60 rounded-2xl bg-white p-3 shadow-lg flex items-center justify-center border-2 border-[#f5c542]">
              {qrDataUrl ? (
                <img
                  src={qrDataUrl}
                  alt={`UPI QR Code to pay ₹${payableUpiInr} to ${upiSettings.upiId}`}
                  className="w-full h-full object-contain"
                />
              ) : (
                <div className="text-xs text-slate-600 font-semibold">Generating UPI QR...</div>
              )}
            </div>

            <p className="text-xs font-semibold text-white">
              Payee: <span className="text-[#ffd45a]">{upiSettings.payeeName}</span>
            </p>
            <p className="text-[11px] text-[#cbd5ff] leading-relaxed">
              {upiSettings.instructions}
            </p>
          </div>

          {/* Copyable UPI ID & Amount Rows */}
          <div className="space-y-2.5 pt-2 border-t border-white/10">
            <div className="stage-subcard px-3.5 py-2.5 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[10px] font-mono text-[#b9c3ff]">Official UPI ID</p>
                <p className="text-sm font-mono font-bold text-white truncate">{upiSettings.upiId}</p>
              </div>
              <button
                type="button"
                onClick={() => handleCopy('upi', upiSettings.upiId)}
                className="stage-btn-gold min-h-[38px] px-3 py-1.5 text-xs inline-flex items-center gap-1.5 shrink-0"
              >
                {copiedField === 'upi' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedField === 'upi' ? 'Copied' : 'Copy UPI'}</span>
              </button>
            </div>

            <div className="stage-subcard px-3.5 py-2.5 flex items-center justify-between gap-2">
              <div>
                <p className="text-[10px] font-mono text-[#b9c3ff]">
                  {appliedUtrDiscountInr > 0
                    ? `Net Payable (₹${contest.entryFeeInr} - ₹${appliedUtrDiscountInr} Bonus)`
                    : 'Exact Amount'}
                </p>
                <p className="text-sm font-mono font-black text-[#4ade80] tabular-nums">
                  ₹{payableUpiInr}
                </p>
              </div>
              <button
                type="button"
                onClick={() => handleCopy('amount', String(payableUpiInr))}
                className="stage-btn min-h-[38px] px-3 py-1.5 text-xs inline-flex items-center gap-1.5 shrink-0"
              >
                {copiedField === 'amount' ? <Check className="w-3.5 h-3.5 text-[#4ade80]" /> : <Copy className="w-3.5 h-3.5 text-[#ffd45a]" />}
                <span>{copiedField === 'amount' ? 'Copied' : 'Copy ₹'}</span>
              </button>
            </div>

            <a
              href={upiUri}
              className="stage-btn w-full min-h-[44px] px-4 py-2.5 text-xs font-bold inline-flex items-center justify-center gap-2 text-[#7dd3fc]"
            >
              <Smartphone className="w-4 h-4 shrink-0" />
              <span>Open Installed UPI App (Pay ₹{payableUpiInr})</span>
              <ExternalLink className="w-3.5 h-3.5 shrink-0" />
            </a>

            {(upiSettings.accountNumber || upiSettings.ifscCode) && (
              <div className="stage-subcard p-3 space-y-2 border border-[#3d6bff]/40">
                <p className="text-[11px] font-mono font-bold text-[#7dd3fc]">
                  Bank Deposit Details (IMPS / NEFT)
                </p>
                {upiSettings.bankName && (
                  <p className="text-xs text-[#cbd5ff]">
                    Bank: <strong className="text-white">{upiSettings.bankName}</strong>
                  </p>
                )}
                {upiSettings.accountHolder && (
                  <p className="text-xs text-[#cbd5ff]">
                    A/C Name: <strong className="text-white">{upiSettings.accountHolder}</strong>
                  </p>
                )}
                {upiSettings.accountNumber && (
                  <div className="flex items-center justify-between gap-2 text-xs font-mono">
                    <span className="text-white font-bold truncate">
                      A/C: {upiSettings.accountNumber}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleCopy('account', upiSettings.accountNumber || '')}
                      className="stage-btn px-2.5 py-1 text-[11px] inline-flex items-center gap-1 shrink-0"
                    >
                      {copiedField === 'account' ? <Check className="w-3 h-3 text-[#4ade80]" /> : <Copy className="w-3 h-3" />}
                      <span>{copiedField === 'account' ? 'Copied' : 'Copy A/C'}</span>
                    </button>
                  </div>
                )}
                {upiSettings.ifscCode && (
                  <div className="flex items-center justify-between gap-2 text-xs font-mono">
                    <span className="text-white font-bold truncate">
                      IFSC: {upiSettings.ifscCode}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleCopy('ifsc', upiSettings.ifscCode || '')}
                      className="stage-btn px-2.5 py-1 text-[11px] inline-flex items-center gap-1 shrink-0"
                    >
                      {copiedField === 'ifsc' ? <Check className="w-3 h-3 text-[#4ade80]" /> : <Copy className="w-3 h-3" />}
                      <span>{copiedField === 'ifsc' ? 'Copied' : 'Copy IFSC'}</span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </section>

        {/* Right: UTR Verification Form / Pending Approval Gate / Approved Launch */}
        <section className="lg:col-span-7 stage-card p-5 sm:p-6 flex flex-col justify-between space-y-5">
          {!user ? (
            <div className="my-auto py-6 text-center space-y-4">
              <div className="w-14 h-14 rounded-full bg-[#f5c542]/15 border border-[#f5c542] text-[#ffd45a] flex items-center justify-center mx-auto">
                <ShieldCheck className="w-7 h-7" />
              </div>
              <div className="space-y-1.5">
                <h2 className="stage-heading font-display text-xl font-black text-white">
                  Sign In to Join Contest
                </h2>
                <p className="text-xs sm:text-sm text-[#cbd5ff] max-w-md mx-auto">
                  Sign in with Google or Email to submit your UTR — or try this ₹{contest.entryFeeInr} contest in temporary Free Test Mode!
                </p>
              </div>
              <div className="flex flex-col sm:flex-row items-center justify-center gap-2.5">
                <button
                  type="button"
                  onClick={onOpenAuth}
                  className="stage-btn-gold min-h-[48px] px-6 py-3 text-sm w-full sm:w-auto"
                >
                  Sign In / Create Account
                </button>
                {freeTestEnabled && contest.status !== 'upcoming' && (
                  <button
                    type="button"
                    onClick={() => void handleFreeTestEntry()}
                    className="min-h-[48px] px-5 py-3 rounded-full bg-gradient-to-b from-[#22c55e] to-[#15803d] border border-[#86efac] text-white text-sm font-extrabold inline-flex items-center justify-center gap-1.5 shadow-[0_0_16px_rgba(34,197,94,0.45)] hover:brightness-105 w-full sm:w-auto"
                  >
                    <Zap className="w-4 h-4 shrink-0" />
                    <span>Free Test Entry (₹0) →</span>
                  </button>
                )}
              </div>
            </div>
          ) : isApproved ? (
            <div className="my-auto py-4 space-y-5 text-center">
              <div className="w-16 h-16 rounded-full bg-[#1faa59]/25 border-2 border-[#4ade80] text-[#4ade80] flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-9 h-9" />
              </div>
              <div className="space-y-1.5">
                <h2 className="stage-heading font-display text-2xl font-black text-white">
                  Payment Approved by Admin!
                </h2>
                <p className="text-xs sm:text-sm text-[#cbd5ff]">
                  Your entry for <strong className="text-white">{contest.title}</strong> is verified. You are now eligible to enter the live scholarship exam.
                </p>
              </div>

              <div className="stage-subcard p-4 text-left text-xs font-mono space-y-2 tabular-nums">
                <div className="flex justify-between gap-2">
                  <span className="text-[#b9c3ff]">Status</span>
                  <span className="text-[#4ade80] font-bold">APPROVED · ELIGIBLE</span>
                </div>
                {effectiveUtr && (
                  <div className="flex justify-between gap-2">
                    <span className="text-[#b9c3ff]">UTR Number</span>
                    <span className="text-white font-bold">{effectiveUtr}</span>
                  </div>
                )}
                {effectiveOrderId && (
                  <div className="flex justify-between gap-2">
                    <span className="text-[#b9c3ff]">Order Ref</span>
                    <span className="text-white truncate">{effectiveOrderId}</span>
                  </div>
                )}
                <div className="flex justify-between gap-2">
                  <span className="text-[#b9c3ff]">Exam Fee</span>
                  <span className="text-[#ffd45a] font-bold">₹{contest.entryFeeInr}</span>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row gap-2.5">
                <button
                  type="button"
                  onClick={() => onEnterApprovedExam(contest)}
                  className="stage-btn-gold flex-1 min-h-[50px] px-5 py-3 text-sm font-black inline-flex items-center justify-center gap-2 whitespace-nowrap"
                >
                  <Award className="w-4 h-4 shrink-0" />
                  <span>
                    {contest.hasSubmitted
                      ? 'View Result / Package Arena →'
                      : 'Enter Paid Scholarship Exam →'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setAdmitOpen(true)}
                  className="stage-btn min-h-[50px] px-4 py-3 text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
                >
                  <Ticket className="w-4 h-4 text-[#7dd3fc] shrink-0" />
                  <span>Admit Card</span>
                </button>
              </div>
            </div>
          ) : isPending ? (
            <div className="my-auto py-4 space-y-5">
              <div className="flex items-start gap-3 p-4 rounded-2xl bg-[#f5c542]/15 border border-[#f5c542]/60">
                <Clock className="w-6 h-6 text-[#ffd45a] shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <h2 className="font-display text-lg font-black text-white">
                    UTR Submitted · Pending Admin Approval
                  </h2>
                  <p className="text-xs sm:text-sm text-[#cbd5ff] leading-relaxed">
                    Your UTR has been sent to Admin for verification. Participation unlocks automatically as soon as Admin approves this payment.
                  </p>
                </div>
              </div>

              <div className="stage-subcard p-4 text-xs font-mono space-y-2.5 tabular-nums">
                <div className="flex justify-between gap-2">
                  <span className="text-[#b9c3ff]">Submitted UTR Number</span>
                  <span className="text-[#ffd45a] font-black">{effectiveUtr || '—'}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-[#b9c3ff]">Order Reference</span>
                  <span className="text-white truncate">{effectiveOrderId || '—'}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-[#b9c3ff]">Package &amp; Fee</span>
                  <span className="text-white font-bold">₹{contest.entryFeeInr} · {contest.title}</span>
                </div>
                {effectiveSubmittedAt && (
                  <div className="flex justify-between gap-2">
                    <span className="text-[#b9c3ff]">Submitted At</span>
                    <span className="text-[#cbd5ff]">
                      {new Date(effectiveSubmittedAt).toLocaleString('en-IN')}
                    </span>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  disabled={refreshing}
                  onClick={handleRefreshStatus}
                  className="stage-btn-gold min-h-[46px] px-4 py-2.5 text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 disabled:opacity-60"
                >
                  <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
                  <span>{refreshing ? 'Checking Status...' : 'Check Admin Approval Status'}</span>
                </button>
                <button
                  type="button"
                  onClick={onBack}
                  className="stage-btn min-h-[46px] px-4 py-2.5 text-xs sm:text-sm font-bold"
                >
                  Back to Home
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {contest.status !== 'upcoming' && (wholeBonusRupees > 0 || wholeWithdrawableRupees > 0) && (
                <div className="rounded-2xl bg-[#f59e0b]/15 border-2 border-[#ffd45a]/80 p-4 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-extrabold text-[#ffd45a] inline-flex items-center gap-1.5">
                      <Wallet className="w-4 h-4 shrink-0" />
                      <span>Use Reward &amp; Bonus Coins</span>
                    </span>
                    <span className="text-[11px] font-mono font-bold text-[#fde68a] tabular-nums">
                      Reward/Bonus: ₹{wholeBonusRupees} · Wallet: ₹{wholeWithdrawableRupees}
                    </span>
                  </div>

                  {canPayFullWithBonusOnly ? (
                    <>
                      <p className="text-xs text-[#fef3c7] leading-snug">
                        You have <strong>₹{wholeBonusRupees} Reward &amp; Bonus Coins</strong> (contest re-entry &amp; gifts). Unlock this ₹{contest.entryFeeInr} contest instantly using your coins!
                        {contest.entryFeeInr >= 100
                          ? ' Entering this ₹100 package also activates Official Associate Cash Income & Bank/UPI Withdrawal!'
                          : ''}
                      </p>
                      <button
                        type="button"
                        disabled={walletPaying}
                        onClick={() => void handlePayWithWallet()}
                        className="stage-btn-gold w-full min-h-[46px] px-4 py-2.5 text-sm font-black inline-flex items-center justify-center gap-2 disabled:opacity-60"
                      >
                        <Wallet className="w-4 h-4 shrink-0" />
                        <span>
                          {walletPaying
                            ? 'Unlocking Entry with Coins...'
                            : `Enter Using ₹${contest.entryFeeInr} Reward Coins →`}
                        </span>
                      </button>
                    </>
                  ) : (
                    <div className="space-y-2">
                      {wholeBonusRupees > 0 && (
                        <label className="flex items-start gap-2.5 text-xs text-[#fef3c7] cursor-pointer">
                          <input
                            type="checkbox"
                            checked={useBonusCoins}
                            onChange={(e) => setUseBonusCoins(e.target.checked)}
                            className="mt-0.5 accent-[#f59e0b]"
                          />
                          <span>
                            Apply <strong>₹{Math.min(wholeBonusRupees, contest.entryFeeInr - 1)} Reward &amp; Bonus Coins</strong> toward this entry (pay only <strong>₹{payableUpiInr}</strong> via UPI).
                          </span>
                        </label>
                      )}

                      {canPayFullWithCombined && wholeWithdrawableRupees > 0 && (
                        <div className="pt-1 border-t border-white/10 space-y-2">
                          <label className="flex items-start gap-2.5 text-xs text-[#dcfce7] cursor-pointer">
                            <input
                              type="checkbox"
                              checked={useWithdrawableToo}
                              onChange={(e) => setUseWithdrawableToo(e.target.checked)}
                              className="mt-0.5 accent-[#22c55e]"
                            />
                            <span>
                              Also combine <strong>₹{Math.max(0, contest.entryFeeInr - wholeBonusRupees)}</strong> from my Withdrawable Wallet to enter instantly without UPI.
                            </span>
                          </label>
                          {useWithdrawableToo && (
                            <button
                              type="button"
                              disabled={walletPaying}
                              onClick={() => void handlePayWithWallet()}
                              className="stage-btn-gold w-full min-h-[44px] px-4 py-2 text-xs sm:text-sm font-black inline-flex items-center justify-center gap-2 disabled:opacity-60"
                            >
                              <Wallet className="w-4 h-4 shrink-0" />
                              <span>
                                {walletPaying
                                  ? 'Processing Entry...'
                                  : `Pay ₹${contest.entryFeeInr} via Bonus + Wallet & Enter →`}
                              </span>
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {freeTestEnabled && contest.status !== 'upcoming' && (
                <div className="rounded-2xl bg-[#16a34a]/20 border-2 border-[#4ade80] p-4 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-mono font-extrabold text-[#86efac] uppercase tracking-wide">
                      ⚡ Temporary Free Test Mode
                    </span>
                    <span className="text-xs font-mono font-black text-[#ffd45a]">
                      ₹0 Free Trial
                    </span>
                  </div>
                  <p className="text-xs text-[#dcfce7] leading-snug">
                    For testing purposes, you can enter this ₹{contest.entryFeeInr} contest with a <strong>Free Test</strong> pass without making a payment.
                  </p>
                  <button
                    type="button"
                    disabled={freeTestLoading}
                    onClick={() => void handleFreeTestEntry()}
                    className="w-full min-h-[46px] px-4 py-2.5 rounded-full bg-gradient-to-b from-[#22c55e] to-[#15803d] border border-[#86efac] text-white text-sm font-black inline-flex items-center justify-center gap-2 shadow-[0_0_16px_rgba(34,197,94,0.45)] hover:brightness-105 disabled:opacity-60"
                  >
                    <Zap className="w-4 h-4 shrink-0" />
                    <span>
                      {freeTestLoading
                        ? 'Unlocking Free Test...'
                        : `Free Test Entry — Enter ₹${contest.entryFeeInr} Contest Free →`}
                    </span>
                  </button>
                </div>
              )}

              <form onSubmit={handleSubmitUtr} className="space-y-4">
                {completedAttempts > 0 && (
                  <div className="p-3 rounded-xl bg-[#3d6bff]/20 border border-[#7dd3fc]/50 text-xs text-[#dbeafe] flex items-center justify-between gap-2">
                    <span>
                      Completed Entries: <strong className="text-[#ffd45a] tabular-nums">{completedAttempts}</strong>
                    </span>
                    <span className="font-semibold text-[#86efac]">
                      Pay again to unlock your next entry &amp; earn upline rewards!
                    </span>
                  </div>
                )}

                <div className="space-y-1">
                  <h2 className="stage-heading font-display text-lg sm:text-xl font-black text-white">
                    {completedAttempts > 0 ? 'Pay Again · Enter New UTR Number' : 'Enter UTR / Reference Number'}
                  </h2>
                  <p className="text-xs text-[#cbd5ff]">
                    Step 1: Pay ₹{payableUpiInr} using the QR code or copied UPI ID{appliedUtrDiscountInr > 0 ? ` (after ₹${appliedUtrDiscountInr} Bonus Coin discount)` : ''}. Step 2: Enter the 12-digit UTR / Ref Number below for Admin verification.
                  </p>
                </div>

              {isRejected && (
                <div
                  role="alert"
                  className="p-3.5 rounded-xl bg-[#e03144]/25 border border-[#ff7b8a] flex items-start gap-2.5 text-xs text-white"
                >
                  <AlertCircle className="w-4 h-4 text-[#ff7b8a] shrink-0 mt-0.5" />
                  <div className="space-y-0.5">
                    <p className="font-bold">Previous UTR Rejected by Admin ({effectiveUtr})</p>
                    <p className="text-[#ffe4e6]">
                      {effectiveReviewNote || 'UTR did not match statement. Please enter the correct 12-digit UTR.'}
                    </p>
                  </div>
                </div>
              )}

              {error && (
                <div className="p-3 rounded-xl bg-[#e03144]/25 border border-[#e03144] text-xs text-white font-semibold">
                  {error}
                </div>
              )}

              <div>
                <label htmlFor="utr-number-input" className="block text-xs font-bold text-[#ffd45a] mb-1.5">
                  UTR / UPI Transaction Reference Number *
                </label>
                <input
                  id="utr-number-input"
                  type="text"
                  required
                  minLength={8}
                  maxLength={36}
                  value={utrNumber}
                  onChange={(e) => setUtrNumber(e.target.value.toUpperCase())}
                  placeholder="e.g. 432819472615"
                  className="stage-input w-full px-3.5 py-3 text-sm sm:text-base font-mono uppercase tracking-wider"
                />
                <p className="text-[11px] text-[#b9c3ff] mt-1">
                  Find your 12-digit UTR / UPI Ref No inside PhonePe, Google Pay, Paytm, or BHIM transaction receipt.
                </p>
              </div>

              <div>
                <label htmlFor="payer-upi-input" className="block text-xs font-bold text-[#ffd45a] mb-1.5">
                  Your Payer UPI ID (Optional)
                </label>
                <input
                  id="payer-upi-input"
                  type="text"
                  maxLength={100}
                  value={payerUpiId}
                  onChange={(e) => setPayerUpiId(e.target.value)}
                  placeholder="e.g. yourname@okicici"
                  className="stage-input w-full px-3.5 py-2.5 text-sm font-mono"
                />
              </div>

              <div className="pt-1 space-y-2.5">
                <button
                  type="submit"
                  disabled={submitting || contest.status === 'upcoming'}
                  className="stage-btn-gold w-full min-h-[48px] px-5 py-3 text-sm font-black disabled:opacity-60"
                >
                  {contest.status === 'upcoming'
                    ? 'Contest Opens Soon'
                    : submitting
                    ? 'Submitting UTR for Verification...'
                    : `Submit UTR & Request Approval (₹${payableUpiInr})`}
                </button>

                <p className="text-[11px] text-[#b9c3ff] text-center">
                  Only Admin-approved payments unlock entry into the Paid Scholarship Exam &amp; Batch Lobby.
                </p>
                <div
                  className={`p-2.5 rounded-xl border text-[11px] text-center ${
                    contest.entryFeeInr >= 100
                      ? 'bg-[#16a34a]/15 border-[#4ade80]/50 text-[#dcfce7]'
                      : 'bg-[#0ea5e9]/15 border-[#38bdf8]/50 text-[#bae6fd]'
                  }`}
                >
                  {contest.entryFeeInr >= 100
                    ? '₹100 Diamond Package unlocks Official Associate Status: Direct Sponsor, Multi-Level Commissions, Team Share, Rank Bonuses & UPI/Bank Withdrawals.'
                    : `₹${contest.entryFeeInr} Student Package unlocks your Student Referral Link to win Reward Coins for Contest Re-Entry & Student Gifts.`}
                </div>
              </div>
            </form>
            </div>
          )}
        </section>
      </div>
      <DigitalAdmitCardModal
        contestId={admitOpen ? contest._id : null}
        onClose={() => setAdmitOpen(false)}
      />
    </div>
  );
}
