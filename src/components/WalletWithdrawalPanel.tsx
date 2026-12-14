import { FormEvent, useEffect, useState } from 'react';
import {
  ArrowDownToLine,
  Check,
  Clock,
  Info,
  Lock,
  PauseCircle,
  XCircle,
} from 'lucide-react';
import { api } from '../lib/api';
import type { WithdrawalRequest } from '../types';

export interface WalletWithdrawalRules {
  withdrawalsEnabled: boolean;
  minWithdrawalInr: number;
  maxWithdrawalInr: number;
  withdrawalChargePercent: number;
  withdrawalNote?: string;
}

interface WalletWithdrawalPanelProps {
  walletBalanceInr: number;
  bonusBalanceInr?: number;
  canWithdraw: boolean;
  rules: WalletWithdrawalRules;
  withdrawals: WithdrawalRequest[];
  onUnlock100Package?: () => void;
  onSuccess: () => Promise<void> | void;
  compactHeader?: boolean;
  idPrefix?: string;
}

export function WalletWithdrawalPanel({
  walletBalanceInr,
  bonusBalanceInr = 0,
  canWithdraw,
  rules,
  withdrawals,
  onUnlock100Package,
  onSuccess,
  compactHeader = false,
  idPrefix = 'wallet',
}: WalletWithdrawalPanelProps) {
  const minW = Math.max(1, Math.round(rules.minWithdrawalInr || 50));
  const maxW = Math.max(minW, Math.round(rules.maxWithdrawalInr || 50000));
  const chargePct = Math.max(0, Math.min(50, Number(rules.withdrawalChargePercent) || 0));
  const withdrawalsEnabled = rules.withdrawalsEnabled !== false;
  const withdrawalNote = (rules.withdrawalNote || '').trim();

  const [wMethod, setWMethod] = useState<'upi' | 'bank'>('upi');
  const [wAmount, setWAmount] = useState<string>(String(minW));
  const [wUpiId, setWUpiId] = useState('');
  const [wBankName, setWBankName] = useState('');
  const [wAccountHolder, setWAccountHolder] = useState('');
  const [wAccountNumber, setWAccountNumber] = useState('');
  const [wIfsc, setWIfsc] = useState('');
  const [wSubmitting, setWSubmitting] = useState(false);
  const [wMsg, setWMsg] = useState('');
  const [wError, setWError] = useState('');

  useEffect(() => {
    setWAmount((prev) => {
      const parsed = Number(prev);
      if (!Number.isFinite(parsed) || parsed < minW) {
        return String(minW);
      }
      return prev;
    });
  }, [minW]);

  const numericAmount = Math.round(Number(wAmount) || 0);
  const adminChargeInr =
    numericAmount > 0 ? Number(((numericAmount * chargePct) / 100).toFixed(2)) : 0;
  const netPayoutInr =
    numericAmount > 0 ? Number(Math.max(0, numericAmount - adminChargeInr).toFixed(2)) : 0;
  const maxAllowedForUser = Math.max(minW, Math.min(maxW, Math.floor(walletBalanceInr)));
  const hasEnoughBalance = walletBalanceInr >= minW;

  const quickPresets = Array.from(
    new Set(
      [minW, Math.max(minW, 100), Math.max(minW, 500), Math.floor(walletBalanceInr)].filter(
        (v) => v >= minW && v <= maxW && v <= Math.floor(walletBalanceInr)
      )
    )
  ).slice(0, 4);

  async function handleSubmitWithdrawal(e: FormEvent) {
    e.preventDefault();
    setWError('');
    setWMsg('');

    if (!withdrawalsEnabled) {
      setWError(
        withdrawalNote || 'Wallet withdrawals are temporarily paused by Admin. Please try again shortly.'
      );
      return;
    }

    const amt = Math.round(Number(wAmount));
    if (!Number.isFinite(amt) || amt < minW) {
      setWError(`Minimum withdrawal amount is ₹${minW.toLocaleString('en-IN')}.`);
      return;
    }
    if (amt > maxW) {
      setWError(`Maximum withdrawal per request is ₹${maxW.toLocaleString('en-IN')}.`);
      return;
    }
    if (amt > walletBalanceInr) {
      setWError(`Insufficient wallet balance (Available: ₹${walletBalanceInr.toLocaleString('en-IN')}).`);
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
      const netSent = res.withdrawal.netAmountInr ?? res.withdrawal.amountInr;
      const feeTaken = res.withdrawal.adminChargeInr ?? 0;
      setWMsg(
        feeTaken > 0
          ? `Withdrawal #${res.withdrawal.id} submitted: ₹${res.withdrawal.amountInr} requested · ₹${feeTaken} admin charge · ₹${netSent} net payout to your ${
              wMethod === 'upi' ? 'UPI ID' : 'Bank Account'
            }.`
          : `Withdrawal request #${res.withdrawal.id} for ₹${res.withdrawal.amountInr} submitted! Admin will transfer to your ${
              wMethod === 'upi' ? 'UPI ID' : 'Bank Account'
            } shortly.`
      );
      setWAmount(String(minW));
      await onSuccess();
    } catch (err) {
      setWError(err instanceof Error ? err.message : 'Unable to submit withdrawal request');
    } finally {
      setWSubmitting(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <h2
            className={`${
              compactHeader ? 'text-sm sm:text-base' : 'stage-heading font-display text-base'
            } font-black text-white inline-flex items-center gap-2`}
          >
            <ArrowDownToLine className="w-4 h-4 text-[#4ade80] shrink-0" />
            <span>Withdraw Wallet Balance (UPI / Bank)</span>
          </h2>
          <p className="text-xs text-[#bfdbfe] tabular-nums">
            <span>Min ₹{minW.toLocaleString('en-IN')}</span>
            <span aria-hidden="true"> · </span>
            <span>Max ₹{maxW.toLocaleString('en-IN')}</span>
            <span aria-hidden="true"> · </span>
            <span className={chargePct > 0 ? 'text-[#ffd45a] font-semibold' : 'text-[#86efac] font-semibold'}>
              Admin Charge {chargePct}%{chargePct === 0 ? ' (Free)' : ''}
            </span>
          </p>
          <p className="text-[11px] text-[#b9c3ff]">
            Cash withdrawal is available for Official Associates (₹100 Package). Student Reward Coins (₹
            {bonusBalanceInr.toLocaleString('en-IN')}) apply to Contest Re-Entry &amp; Gifts only.
          </p>
        </div>
        <div className="stage-subcard px-3.5 py-2 text-right tabular-nums shrink-0">
          <p className="text-[10px] font-mono text-[#b9c3ff]">Withdrawable</p>
          <p className="font-mono text-lg font-black text-[#4ade80]">
            ₹{walletBalanceInr.toLocaleString('en-IN')}
          </p>
        </div>
      </div>

      {withdrawalNote && (
        <div className="px-3 py-2 rounded-xl bg-[#0b1968]/80 border border-[#5a9bff]/45 text-[11px] text-[#dbeafe] flex items-start gap-2">
          <Info className="w-3.5 h-3.5 text-[#7dd3fc] shrink-0 mt-0.5" />
          <span>{withdrawalNote}</span>
        </div>
      )}

      {!withdrawalsEnabled ? (
        <div className="stage-subcard p-4 border-[#f59e0b]/60 flex items-start gap-2.5">
          <PauseCircle className="w-5 h-5 text-[#ffd45a] shrink-0 mt-0.5" />
          <div className="space-y-0.5">
            <p className="text-xs sm:text-sm font-extrabold text-[#ffd45a]">
              Withdrawals Temporarily Paused
            </p>
            <p className="text-xs text-[#dbeafe] leading-relaxed">
              {withdrawalNote || 'Admin has temporarily paused new withdrawal requests. Your balance remains safe.'}
            </p>
          </div>
        </div>
      ) : !canWithdraw ? (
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
                On the ₹30 / ₹50 Student Tier, referral rewards go directly to your Reward Wallet for Contest Re-Entry &amp; Student Gifts. Upgrade to the ₹100 Package to withdraw via UPI or Bank (Min ₹
                {minW.toLocaleString('en-IN')}, Admin Charge {chargePct}%).
              </p>
            </div>
          </div>
          {onUnlock100Package && (
            <button
              type="button"
              onClick={onUnlock100Package}
              className="stage-btn-gold min-h-[42px] px-4 py-2 text-xs font-extrabold whitespace-nowrap shrink-0 cursor-pointer"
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
                    className={`min-h-[40px] rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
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
                    className={`min-h-[40px] rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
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
                <label
                  htmlFor={`${idPrefix}-withdraw-amount`}
                  className="block text-[11px] font-mono text-[#ffd45a] mb-1 tabular-nums"
                >
                  Amount ₹ (Min ₹{minW.toLocaleString('en-IN')})
                </label>
                <input
                  id={`${idPrefix}-withdraw-amount`}
                  type="number"
                  required
                  min={minW}
                  max={maxAllowedForUser}
                  value={wAmount}
                  onChange={(e) => setWAmount(e.target.value)}
                  placeholder={String(minW)}
                  className="stage-input w-full px-3 py-2 text-sm font-mono font-bold tabular-nums"
                />
                {quickPresets.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 mt-1.5">
                    {quickPresets.map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setWAmount(String(preset))}
                        className="px-2 py-0.5 rounded-md bg-white/10 hover:bg-white/20 text-[10px] font-mono font-bold text-[#ffd45a] tabular-nums cursor-pointer"
                      >
                        ₹{preset.toLocaleString('en-IN')}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {wMethod === 'upi' ? (
                <div>
                  <label
                    htmlFor={`${idPrefix}-withdraw-upi`}
                    className="block text-[11px] font-mono text-[#ffd45a] mb-1"
                  >
                    Your UPI ID *
                  </label>
                  <input
                    id={`${idPrefix}-withdraw-upi`}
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
                  <label
                    htmlFor={`${idPrefix}-withdraw-holder`}
                    className="block text-[11px] font-mono text-[#ffd45a] mb-1"
                  >
                    Account Holder Name *
                  </label>
                  <input
                    id={`${idPrefix}-withdraw-holder`}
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

            {/* Live Payout & Admin Fee Calculation */}
            <div className="rounded-xl bg-[#050b38]/85 border border-[#5a9bff]/40 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[#dbeafe]">
                <span>
                  Requested:{' '}
                  <strong className="font-mono text-white">
                    ₹{Math.max(0, numericAmount).toLocaleString('en-IN')}
                  </strong>
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  Admin Charge ({chargePct}%):{' '}
                  <strong className={adminChargeInr > 0 ? 'font-mono text-[#ffd45a]' : 'font-mono text-[#4ade80]'}>
                    -₹{adminChargeInr.toLocaleString('en-IN')}
                  </strong>
                </span>
              </div>
              <div className="font-mono font-black text-[#4ade80]">
                You Receive: ₹{netPayoutInr.toLocaleString('en-IN')}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <p className="text-[11px] text-[#b9c3ff]">
                If Admin rejects a payout request, the full requested amount (₹
                {Math.max(0, numericAmount).toLocaleString('en-IN')}) is instantly refunded to your wallet.
              </p>
              <button
                type="submit"
                disabled={wSubmitting || !hasEnoughBalance}
                className="stage-btn-gold min-h-[42px] px-5 py-2 text-xs font-black disabled:opacity-50 whitespace-nowrap cursor-pointer"
              >
                {wSubmitting
                  ? 'Submitting Request...'
                  : !hasEnoughBalance
                  ? `Min ₹${minW.toLocaleString('en-IN')} Needed to Withdraw`
                  : numericAmount >= minW
                  ? `Withdraw ₹${numericAmount.toLocaleString('en-IN')} (Get ₹${netPayoutInr.toLocaleString('en-IN')})`
                  : 'Request Withdrawal'}
              </button>
            </div>
          </form>
        </>
      )}

      {withdrawals.length > 0 && (
        <div className="pt-3 border-t border-white/10 space-y-2">
          <p className="text-xs font-bold text-[#ffd45a]">My Withdrawal Requests</p>
          <div className="space-y-2">
            {withdrawals.map((w) => {
              const fee = w.adminChargeInr ?? 0;
              const feePct = w.chargePercent ?? 0;
              const netAmt = w.netAmountInr ?? w.amountInr;
              return (
                <div
                  key={w.id}
                  className="stage-subcard p-3 flex flex-wrap items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0 space-y-0.5">
                    <p className="font-bold text-white truncate tabular-nums">
                      ₹{w.amountInr.toLocaleString('en-IN')} via{' '}
                      {w.payoutMethod === 'upi'
                        ? `UPI (${w.upiId})`
                        : `${w.bankName || 'Bank'} A/C ••••${(w.accountNumber || '').slice(-4)}`}
                      {fee > 0 ? ` · Net ₹${netAmt.toLocaleString('en-IN')} (Fee ${feePct}% = ₹${fee})` : ''}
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
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
