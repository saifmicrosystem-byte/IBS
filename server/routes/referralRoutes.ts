import { Router } from 'express';
import { z } from 'zod';
import { AuthenticatedRequest, optionalAuth, requireAuth, sanitizeInput } from '../middleware/auth.js';
import { realtimeHub } from '../services/realtimeService.js';
import { claimDailyCheckin, getDailyCheckinStatus } from '../services/checkinService.js';
import {
  bindReferralByCode,
  claimStudentGift,
  createWithdrawalRequest,
  getOrCreateReferralSettings,
  getUserReferralDashboard,
  listUserGiftClaims,
  listUserWithdrawals,
  resolveNumericUser,
} from '../services/referralService.js';

const router = Router();

// Public referral program summary (shows active Admin-configured levels & rank tiers)
router.get('/program', async (_req, res) => {
  try {
    const settings = await getOrCreateReferralSettings();
    res.json({
      enabled: settings.enabled,
      maxLevels: settings.maxLevels,
      levelPercents: settings.levelPercents,
      sponsorEnabled: settings.sponsorEnabled,
      sponsorPercent: settings.sponsorPercent,
      incomeShareEnabled: settings.incomeShareEnabled,
      incomeShareMaxLevels: settings.incomeShareMaxLevels,
      incomeSharePercents: settings.incomeSharePercents,
      rankRewardsEnabled: settings.rankRewardsEnabled,
      rankTiers: settings.rankTiers.filter((t) => t.enabled),
      studentReferralEnabled: settings.studentReferralEnabled,
      studentRewardPkg30Inr: settings.studentRewardPkg30Inr,
      studentRewardPkg50Inr: settings.studentRewardPkg50Inr,
      studentRewardPkg100Inr: settings.studentRewardPkg100Inr,
      studentGiftsEnabled: settings.studentGiftsEnabled,
      studentGiftCatalog: settings.studentGiftsEnabled
        ? settings.studentGiftCatalog.filter((g) => g.enabled)
        : [],
      withdrawalsEnabled: settings.withdrawalsEnabled,
      minWithdrawalInr: settings.minWithdrawalInr,
      maxWithdrawalInr: settings.maxWithdrawalInr,
      withdrawalChargePercent: settings.withdrawalChargePercent,
      withdrawalNote: settings.withdrawalNote,
    });
  } catch {
    res.status(500).json({ error: 'Failed to load referral program configuration' });
  }
});

// Authenticated user's full team, wallet, commissions & rank roadmap
router.get('/me', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const dashboard = await getUserReferralDashboard(req.user!.userId);
    res.json(dashboard);
  } catch {
    res.status(500).json({ error: 'Failed to load referral & reward dashboard' });
  }
});

// One-time sponsor code binding for users who signed up without a code (before any paid order)
router.post('/bind', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const body = sanitizeInput(req.body || {});
    const schema = z.object({
      referralCode: z.string().trim().min(3).max(24),
    });
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Enter a valid referral code' });
      return;
    }

    const user = await resolveNumericUser(req.user!.userId);
    if (!user) {
      res.status(404).json({ error: 'Account not found' });
      return;
    }

    const result = await bindReferralByCode(user.id, parsed.data.referralCode);
    if (!result.bound) {
      res.status(400).json({ error: result.reason || 'Unable to apply referral code' });
      return;
    }

    const dashboard = await getUserReferralDashboard(req.user!.userId);
    res.json({ bound: true, sponsorName: result.sponsorName, dashboard });
  } catch {
    res.status(500).json({ error: 'Failed to bind referral code' });
  }
});

// User withdrawal history
router.get('/withdrawals', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const withdrawals = await listUserWithdrawals(req.user!.userId);
    res.json({ withdrawals });
  } catch {
    res.status(500).json({ error: 'Failed to load withdrawal history' });
  }
});

// Submit wallet withdrawal request (UPI or Bank Transfer)
router.post('/withdraw', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const body = sanitizeInput(req.body || {});
    const schema = z
      .object({
        amountInr: z.number().int().min(1, 'Enter a valid withdrawal amount').max(500000),
        payoutMethod: z.enum(['upi', 'bank']).default('upi'),
        upiId: z.string().trim().max(100).optional(),
        bankName: z.string().trim().max(80).optional(),
        accountHolder: z.string().trim().max(80).optional(),
        accountNumber: z.string().trim().max(32).optional(),
        ifscCode: z.string().trim().max(16).optional(),
      })
      .superRefine((val, ctx) => {
        if (val.payoutMethod === 'upi') {
          if (!val.upiId || !/^[a-zA-Z0-9._-]+@[a-zA-Z0-9.-]+$/.test(val.upiId)) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              message: 'Enter a valid UPI ID (e.g. name@upi)',
            });
          }
        } else {
          if (!val.accountHolder || val.accountHolder.length < 2) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              message: 'Enter account holder name',
            });
          }
          if (!val.accountNumber || !/^[A-Za-z0-9]{6,24}$/.test(val.accountNumber)) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              message: 'Enter valid bank account number',
            });
          }
          if (!val.ifscCode || !/^[A-Za-z]{4}0[A-Za-z0-9]{6}$/.test(val.ifscCode)) {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              message: 'Enter valid 11-character IFSC code (e.g. SBIN0001234)',
            });
          }
        }
      });

    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid withdrawal request' });
      return;
    }

    const result = await createWithdrawalRequest({
      userIdOrUid: req.user!.userId,
      ...parsed.data,
    });

    realtimeHub.broadcast('payment:updated', {
      userId: req.user!.userId,
      withdrawalId: result.withdrawal.id,
      status: result.withdrawal.status,
    });

    res.status(201).json(result);
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'Unable to submit withdrawal request',
    });
  }
});

// Daily Check-In (1–7 Days initially, advances up to 50 Days max · ₹1 Bonus Coin/day, Non-Withdrawable)
router.get('/checkin', optionalAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const status = await getDailyCheckinStatus(req.user?.userId || null);
    res.json(status);
  } catch {
    res.status(500).json({ error: 'Failed to load daily check-in status' });
  }
});

router.post('/checkin/claim', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const result = await claimDailyCheckin(req.user!.userId);
    realtimeHub.broadcast('analytics:updated', {
      userId: req.user!.userId,
      checkinClaimedDay: result.claimedDay,
    });
    res.status(201).json(result);
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'Unable to claim daily check-in reward',
    });
  }
});

// Student Gift Catalog & Claim Redemption (uses non-withdrawable Reward & Bonus Coins)
router.get('/gifts', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const [settings, claims] = await Promise.all([
      getOrCreateReferralSettings(),
      listUserGiftClaims(req.user!.userId),
    ]);
    res.json({
      studentGiftsEnabled: settings.studentGiftsEnabled,
      gifts: settings.studentGiftsEnabled
        ? settings.studentGiftCatalog.filter((g) => g.enabled)
        : [],
      claims,
    });
  } catch {
    res.status(500).json({ error: 'Failed to load student gifts and claims' });
  }
});

router.post('/gifts/claim', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const body = sanitizeInput(req.body || {});
    const schema = z.object({
      giftId: z.string().trim().min(1).max(40),
      recipientName: z.string().trim().min(2, 'Enter recipient full name').max(80),
      phone: z
        .string()
        .trim()
        .regex(/^[6-9]\d{9}$/, 'Enter a valid 10-digit Indian mobile number'),
      deliveryAddress: z
        .string()
        .trim()
        .min(6, 'Enter full delivery address or digital email note')
        .max(300),
    });

    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid gift claim details' });
      return;
    }

    const result = await claimStudentGift({
      userIdOrUid: req.user!.userId,
      ...parsed.data,
    });

    realtimeHub.broadcast('payment:updated', {
      userId: req.user!.userId,
      giftClaimId: result.claim.id,
      status: result.claim.status,
    });

    res.status(201).json(result);
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'Unable to claim student gift',
    });
  }
});

export default router;
