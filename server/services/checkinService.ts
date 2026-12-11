import crypto from 'crypto';
import { and, desc, eq, gte, inArray, ne, sql } from 'drizzle-orm';
import { pgDb } from '../../src/db/index.ts';
import {
  contests,
  dailyCheckins,
  payments,
  referralCommissions,
  users,
} from '../../src/db/schema.ts';
import { resolveNumericUser } from './referralService.js';

export const MAX_CHECKIN_DAYS = 50;
export const CHECKIN_REWARD_INR = 1;
export const CHECKIN_REWARD_PAISE = 100;

export function getTodayIstDate(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

export interface CheckinSlot {
  day: number;
  rewardInr: number;
  status: 'claimed' | 'claimable' | 'upcoming' | 'locked';
}

export interface DailyCheckinStatus {
  maxDays: number;
  rewardPerDayInr: number;
  completedDays: number;
  checkedInToday: boolean;
  canClaimToday: boolean;
  reachedMax: boolean;
  nextClaimDay: number | null;
  todayIst: string;
  bonusBalanceInr: number;
  withdrawableBalanceInr: number;
  totalWalletInr: number;
  windowStartDay: number;
  windowEndDay: number;
  slots: CheckinSlot[];
}

export function buildCheckinSlots(params: {
  completedDays: number;
  checkedInToday: boolean;
}): {
  windowStartDay: number;
  windowEndDay: number;
  slots: CheckinSlot[];
} {
  const completed = Math.max(0, Math.min(MAX_CHECKIN_DAYS, params.completedDays));
  const nextDay = completed < MAX_CHECKIN_DAYS ? completed + 1 : MAX_CHECKIN_DAYS;
  const windowStartDay =
    completed < 7 ? 1 : Math.min(MAX_CHECKIN_DAYS - 6, Math.max(1, nextDay - 6));
  const windowEndDay = Math.min(MAX_CHECKIN_DAYS, windowStartDay + 6);

  const slots: CheckinSlot[] = [];
  for (let day = windowStartDay; day <= windowEndDay; day++) {
    let status: CheckinSlot['status'] = 'locked';
    if (day <= completed) {
      status = 'claimed';
    } else if (day === completed + 1) {
      status = params.checkedInToday ? 'upcoming' : 'claimable';
    } else {
      status = 'locked';
    }
    slots.push({
      day,
      rewardInr: CHECKIN_REWARD_INR,
      status,
    });
  }

  return { windowStartDay, windowEndDay, slots };
}

export async function getDailyCheckinStatus(userIdOrUid?: string | null): Promise<DailyCheckinStatus> {
  const todayIst = getTodayIstDate();

  if (!userIdOrUid) {
    const { windowStartDay, windowEndDay, slots } = buildCheckinSlots({
      completedDays: 0,
      checkedInToday: false,
    });
    return {
      maxDays: MAX_CHECKIN_DAYS,
      rewardPerDayInr: CHECKIN_REWARD_INR,
      completedDays: 0,
      checkedInToday: false,
      canClaimToday: false,
      reachedMax: false,
      nextClaimDay: 1,
      todayIst,
      bonusBalanceInr: 0,
      withdrawableBalanceInr: 0,
      totalWalletInr: 0,
      windowStartDay,
      windowEndDay,
      slots,
    };
  }

  const user = await resolveNumericUser(userIdOrUid);
  if (!user) {
    const { windowStartDay, windowEndDay, slots } = buildCheckinSlots({
      completedDays: 0,
      checkedInToday: false,
    });
    return {
      maxDays: MAX_CHECKIN_DAYS,
      rewardPerDayInr: CHECKIN_REWARD_INR,
      completedDays: 0,
      checkedInToday: false,
      canClaimToday: false,
      reachedMax: false,
      nextClaimDay: 1,
      todayIst,
      bonusBalanceInr: 0,
      withdrawableBalanceInr: 0,
      totalWalletInr: 0,
      windowStartDay,
      windowEndDay,
      slots,
    };
  }

  const completedDays = Math.max(0, Math.min(MAX_CHECKIN_DAYS, user.checkinDaysCount ?? 0));
  const checkedInToday = (user.lastCheckinDateIst || '') === todayIst;
  const reachedMax = completedDays >= MAX_CHECKIN_DAYS;
  const canClaimToday = !reachedMax && !checkedInToday;
  const nextClaimDay = reachedMax ? null : completedDays + 1;
  const bonusBalanceInr = Number(((user.bonusBalancePaise ?? 0) / 100).toFixed(2));
  const withdrawableBalanceInr = Number(((user.walletBalancePaise ?? 0) / 100).toFixed(2));

  const { windowStartDay, windowEndDay, slots } = buildCheckinSlots({
    completedDays,
    checkedInToday,
  });

  return {
    maxDays: MAX_CHECKIN_DAYS,
    rewardPerDayInr: CHECKIN_REWARD_INR,
    completedDays,
    checkedInToday,
    canClaimToday,
    reachedMax,
    nextClaimDay,
    todayIst,
    bonusBalanceInr,
    withdrawableBalanceInr,
    totalWalletInr: Number((bonusBalanceInr + withdrawableBalanceInr).toFixed(2)),
    windowStartDay,
    windowEndDay,
    slots,
  };
}

export async function claimDailyCheckin(userIdOrUid: string): Promise<{
  claimed: boolean;
  claimedDay: number;
  rewardInr: number;
  status: DailyCheckinStatus;
}> {
  const user = await resolveNumericUser(userIdOrUid);
  if (!user) {
    throw new Error('Please sign in to claim your daily check-in coin.');
  }

  const todayIst = getTodayIstDate();

  const txResult = await pgDb.transaction(async (tx) => {
    const [updatedUser] = await tx
      .update(users)
      .set({
        bonusBalancePaise: sql`${users.bonusBalancePaise} + ${CHECKIN_REWARD_PAISE}`,
        checkinDaysCount: sql`${users.checkinDaysCount} + 1`,
        lastCheckinDateIst: todayIst,
      })
      .where(
        and(
          eq(users.id, user.id),
          ne(users.lastCheckinDateIst, todayIst),
          sql`${users.checkinDaysCount} < ${MAX_CHECKIN_DAYS}`
        )
      )
      .returning();

    if (!updatedUser) {
      const [fresh] = await tx.select().from(users).where(eq(users.id, user.id)).limit(1);
      if ((fresh?.checkinDaysCount ?? 0) >= MAX_CHECKIN_DAYS) {
        throw new Error('You have completed all 50 days of daily check-in rewards!');
      }
      throw new Error('Today’s check-in coin is already claimed. Come back tomorrow!');
    }

    const claimedDay = updatedUser.checkinDaysCount;
    const txKey = `checkin_${updatedUser.id}_d${claimedDay}`;

    await tx
      .insert(dailyCheckins)
      .values({
        userId: updatedUser.id,
        dayNumber: claimedDay,
        dateIst: todayIst,
        rewardPaise: CHECKIN_REWARD_PAISE,
        txKey,
      })
      .onConflictDoNothing({ target: dailyCheckins.txKey });

    await tx
      .insert(referralCommissions)
      .values({
        txKey,
        beneficiaryUserId: updatedUser.id,
        beneficiaryName: updatedUser.name,
        sourceUserId: updatedUser.id,
        sourceUserName: 'IBS Daily Check-In',
        contestTitle: `Daily Check-In · Day ${claimedDay}/50`,
        entryType: 'checkin_bonus',
        level: 0,
        percentBps: 0,
        baseAmountPaise: CHECKIN_REWARD_PAISE,
        amountPaise: CHECKIN_REWARD_PAISE,
        note: `Day ${claimedDay} check-in coin (+₹1 Bonus · Paid Contest Entry Only, Non-Withdrawable)`,
      })
      .onConflictDoNothing({ target: referralCommissions.txKey });

    return { claimedDay };
  });

  const status = await getDailyCheckinStatus(String(user.id));
  return {
    claimed: true,
    claimedDay: txResult.claimedDay,
    rewardInr: CHECKIN_REWARD_INR,
    status,
  };
}

export async function payContestUsingBonusAndWallet(params: {
  userIdOrUid: string;
  contestId: string;
  useWithdrawableToo?: boolean;
}): Promise<{
  paymentId: number;
  orderId: string;
  bonusUsedInr: number;
  withdrawableUsedInr: number;
  contestTitle: string;
  entryFeeInr: number;
  bonusBalanceInr: number;
  walletBalanceInr: number;
}> {
  const user = await resolveNumericUser(params.userIdOrUid);
  if (!user) {
    throw new Error('Account not found');
  }

  const numContestId = Number(params.contestId);
  if (!Number.isInteger(numContestId) || numContestId <= 0) {
    throw new Error('Invalid contest ID');
  }

  const [contest] = await pgDb
    .select()
    .from(contests)
    .where(eq(contests.id, numContestId))
    .limit(1);

  if (!contest) {
    throw new Error('Scholarship package not found');
  }
  if (contest.status === 'upcoming') {
    throw new Error('This scholarship package has not opened for entries yet');
  }

  const requiredPaise = Math.max(0, contest.entryFeeInr * 100);
  if (requiredPaise <= 0) {
    throw new Error('Invalid contest fee');
  }

  const nowIso = new Date().toISOString();
  const suffix = `${Date.now().toString(36)}_${crypto.randomBytes(2).toString('hex')}`;
  const orderId = `wlt_${contest.id}_${suffix}`;

  const result = await pgDb.transaction(async (tx) => {
    const [lockedUser] = await tx
      .select()
      .from(users)
      .where(eq(users.id, user.id))
      .limit(1);

    if (!lockedUser) {
      throw new Error('Account not found');
    }

    const availableBonus = Math.max(0, lockedUser.bonusBalancePaise ?? 0);
    const availableWithdrawable = params.useWithdrawableToo
      ? Math.max(0, lockedUser.walletBalancePaise ?? 0)
      : 0;

    if (availableBonus + availableWithdrawable < requiredPaise) {
      throw new Error(
        `Insufficient ${params.useWithdrawableToo ? 'wallet & bonus' : 'check-in bonus'} balance. Need ₹${contest.entryFeeInr}.`
      );
    }

    const bonusUsedPaise = Math.min(availableBonus, requiredPaise);
    const withdrawableUsedPaise = requiredPaise - bonusUsedPaise;

    const [debitedUser] = await tx
      .update(users)
      .set({
        bonusBalancePaise: sql`${users.bonusBalancePaise} - ${bonusUsedPaise}`,
        walletBalancePaise: sql`${users.walletBalancePaise} - ${withdrawableUsedPaise}`,
      })
      .where(
        and(
          eq(users.id, lockedUser.id),
          gte(users.bonusBalancePaise, bonusUsedPaise),
          gte(users.walletBalancePaise, withdrawableUsedPaise)
        )
      )
      .returning({
        id: users.id,
        bonusBalancePaise: users.bonusBalancePaise,
        walletBalancePaise: users.walletBalancePaise,
      });

    if (!debitedUser) {
      throw new Error('Wallet balance changed concurrently. Please try again.');
    }

    const bonusUsedInr = Number((bonusUsedPaise / 100).toFixed(2));
    const withdrawableUsedInr = Number((withdrawableUsedPaise / 100).toFixed(2));

    const methodDesc =
      withdrawableUsedPaise > 0
        ? `Check-in Bonus (₹${bonusUsedInr}) + Wallet (₹${withdrawableUsedInr})`
        : `Check-in Bonus Coins (₹${bonusUsedInr})`;

    const [insertedPayment] = await tx
      .insert(payments)
      .values({
        userId: String(lockedUser.id),
        userName: lockedUser.name,
        userEmail: lockedUser.email,
        contestId: String(contest.id),
        contestTitle: contest.title,
        orderId,
        paymentId: `WLT-${suffix.toUpperCase()}`,
        utrNumber: `BONUS-${Date.now().toString(36).toUpperCase()}`,
        utrSubmittedAt: nowIso,
        approvedBy: 'system:wallet_bonus',
        reviewNote: `Paid via ${methodDesc}`,
        amountInr: contest.entryFeeInr,
        bonusUsedPaise,
        currency: 'INR',
        method: methodDesc,
        gateway: 'wallet_bonus',
        status: 'paid',
        paidAt: nowIso,
      })
      .returning();

    if (bonusUsedPaise > 0) {
      await tx.insert(referralCommissions).values({
        txKey: `entry_bonus_${insertedPayment.id}`,
        beneficiaryUserId: lockedUser.id,
        beneficiaryName: lockedUser.name,
        sourceUserId: lockedUser.id,
        sourceUserName: lockedUser.name,
        contestId: String(contest.id),
        contestTitle: contest.title,
        paymentOrderId: orderId,
        entryType: 'contest_entry_bonus',
        level: 0,
        percentBps: 0,
        baseAmountPaise: bonusUsedPaise,
        amountPaise: -bonusUsedPaise,
        note: `Used ₹${bonusUsedInr} Check-in Bonus Coins for ${contest.title}`,
      });
    }

    if (withdrawableUsedPaise > 0) {
      await tx.insert(referralCommissions).values({
        txKey: `entry_wallet_${insertedPayment.id}`,
        beneficiaryUserId: lockedUser.id,
        beneficiaryName: lockedUser.name,
        sourceUserId: lockedUser.id,
        sourceUserName: lockedUser.name,
        contestId: String(contest.id),
        contestTitle: contest.title,
        paymentOrderId: orderId,
        entryType: 'contest_entry_wallet',
        level: 0,
        percentBps: 0,
        baseAmountPaise: withdrawableUsedPaise,
        amountPaise: -withdrawableUsedPaise,
        note: `Used ₹${withdrawableUsedInr} Wallet Balance for ${contest.title}`,
      });
    }

    return {
      paymentId: insertedPayment.id,
      orderId,
      bonusUsedInr,
      withdrawableUsedInr,
      contestTitle: contest.title,
      entryFeeInr: contest.entryFeeInr,
      bonusBalanceInr: Number((debitedUser.bonusBalancePaise / 100).toFixed(2)),
      walletBalanceInr: Number((debitedUser.walletBalancePaise / 100).toFixed(2)),
    };
  });

  return result;
}

export async function reserveBonusForUtrPayment(params: {
  userIdOrUid: string;
  contestId: string;
  contestTitle: string;
  entryFeeInr: number;
  utrNumber: string;
  payerUpiId?: string;
}): Promise<{
  paymentRowId: number;
  orderId: string;
  bonusAppliedInr: number;
  cashPayableInr: number;
}> {
  const user = await resolveNumericUser(params.userIdOrUid);
  if (!user) {
    throw new Error('Account not found');
  }

  const maxDiscountInr = Math.max(0, params.entryFeeInr - 1);
  const nowIso = new Date().toISOString();
  const normalizedUtr = params.utrNumber.trim().toUpperCase();
  const orderId = `utr_${params.contestId}_${Date.now().toString(36)}_${crypto.randomBytes(2).toString('hex')}`;

  return pgDb.transaction(async (tx) => {
    const [lockedUser] = await tx
      .select()
      .from(users)
      .where(eq(users.id, user.id))
      .limit(1);
    if (!lockedUser) {
      throw new Error('Account not found');
    }

    const wholeBonusRupees = Math.floor(Math.max(0, lockedUser.bonusBalancePaise ?? 0) / 100);
    const bonusAppliedInr = Math.min(wholeBonusRupees, maxDiscountInr);
    const bonusUsedPaise = bonusAppliedInr * 100;
    const cashPayableInr = Math.max(1, params.entryFeeInr - bonusAppliedInr);

    if (bonusUsedPaise > 0) {
      const [debited] = await tx
        .update(users)
        .set({
          bonusBalancePaise: sql`${users.bonusBalancePaise} - ${bonusUsedPaise}`,
        })
        .where(and(eq(users.id, lockedUser.id), gte(users.bonusBalancePaise, bonusUsedPaise)))
        .returning({ id: users.id });

      if (!debited) {
        throw new Error('Bonus balance changed concurrently. Please retry.');
      }
    }

    const [inserted] = await tx
      .insert(payments)
      .values({
        userId: String(lockedUser.id),
        userName: lockedUser.name,
        userEmail: lockedUser.email,
        contestId: params.contestId,
        contestTitle: params.contestTitle,
        orderId,
        paymentId: normalizedUtr,
        utrNumber: normalizedUtr,
        payerUpiId: params.payerUpiId?.trim() || null,
        utrSubmittedAt: nowIso,
        reviewNote:
          bonusAppliedInr > 0
            ? `Check-in Bonus applied: ₹${bonusAppliedInr} + UPI paid: ₹${cashPayableInr} (Total ₹${params.entryFeeInr})`
            : null,
        amountInr: cashPayableInr,
        bonusUsedPaise,
        currency: 'INR',
        method: bonusAppliedInr > 0 ? `UPI ₹${cashPayableInr} + Bonus ₹${bonusAppliedInr}` : 'UPI / QR (UTR)',
        gateway: 'manual_upi',
        status: 'pending_approval',
      })
      .returning();

    if (bonusUsedPaise > 0) {
      await tx.insert(referralCommissions).values({
        txKey: `utr_bonus_${inserted.id}`,
        beneficiaryUserId: lockedUser.id,
        beneficiaryName: lockedUser.name,
        sourceUserId: lockedUser.id,
        sourceUserName: lockedUser.name,
        contestId: params.contestId,
        contestTitle: params.contestTitle,
        paymentOrderId: orderId,
        entryType: 'contest_entry_bonus',
        level: 0,
        percentBps: 0,
        baseAmountPaise: bonusUsedPaise,
        amountPaise: -bonusUsedPaise,
        note: `Applied ₹${bonusAppliedInr} Check-in Bonus discount on UTR ${normalizedUtr}`,
      });
    }

    return {
      paymentRowId: inserted.id,
      orderId,
      bonusAppliedInr,
      cashPayableInr,
    };
  });
}

export async function getRecentCheckinHistory(userIdOrUid: string) {
  const user = await resolveNumericUser(userIdOrUid);
  if (!user) return [];
  const rows = await pgDb
    .select()
    .from(dailyCheckins)
    .where(eq(dailyCheckins.userId, user.id))
    .orderBy(desc(dailyCheckins.dayNumber))
    .limit(50);
  return rows.map((r) => ({
    dayNumber: r.dayNumber,
    dateIst: r.dateIst,
    rewardInr: Number((r.rewardPaise / 100).toFixed(2)),
    createdAt: r.createdAt instanceof Date ? r.createdAt.toISOString() : String(r.createdAt),
  }));
}
