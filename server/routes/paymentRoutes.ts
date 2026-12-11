import crypto from 'crypto';
import { Router } from 'express';
import { z } from 'zod';
import { env } from '../config/env.js';
import { db } from '../repositories/dataStore.js';
import { AuthenticatedRequest, requireAuth, sanitizeInput } from '../middleware/auth.js';
import {
  createGatewayOrder,
  generateSandboxPaymentSignature,
  verifyGatewaySignature,
  verifyWebhookSignature,
} from '../services/paymentService.js';
import { realtimeHub } from '../services/realtimeService.js';
import { distributeReferralRewardsForPayment } from '../services/referralService.js';
import {
  payContestUsingBonusAndWallet,
  reserveBonusForUtrPayment,
} from '../services/checkinService.js';

const router = Router();

const createOrderSchema = z.object({
  contestId: z.string().min(1),
});

const submitUtrSchema = z.object({
  contestId: z.string().min(1),
  utrNumber: z
    .string()
    .trim()
    .min(8, 'Enter valid 8–36 character UTR / Transaction Reference')
    .max(36, 'UTR number cannot exceed 36 characters')
    .regex(/^[A-Za-z0-9-]+$/, 'UTR can only contain letters, digits, or hyphens'),
  payerUpiId: z.string().trim().max(100).optional(),
  useBonusCoins: z.boolean().optional(),
});

const payWithWalletSchema = z.object({
  contestId: z.string().min(1),
  useWithdrawableToo: z.boolean().optional(),
});

const verifyPaymentSchema = z.object({
  orderId: z.string().min(1),
  paymentId: z.string().min(1),
  signature: z.string().min(1),
  method: z.string().trim().max(40).default('UPI / Card'),
});

// Live production mode: enforce paid entry for ₹30 / ₹50 / ₹100 unless explicitly overridden in env
const ENABLE_FREE_TEST_ENTRY = process.env.ENABLE_FREE_TEST_ENTRY === 'true';

router.get('/upi-config', async (_req, res) => {
  try {
    const settings = await db.paymentSettings.getOrCreate();
    res.json({ settings, freeTestEnabled: ENABLE_FREE_TEST_ENTRY });
  } catch {
    res.status(500).json({ error: 'Unable to load payment details' });
  }
});

// Temporary Free Test Entry endpoint (₹0, no referral cash rewards, easy to disable via ENABLE_FREE_TEST_ENTRY = false)
router.post('/free-test-entry', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    if (!ENABLE_FREE_TEST_ENTRY) {
      res.status(403).json({
        error: 'Free test mode is currently closed. Please complete UPI payment to join this contest.',
      });
      return;
    }

    const body = sanitizeInput(req.body);
    const parsed = createOrderSchema.safeParse(body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Valid contestId is required' });
      return;
    }

    const contest = await db.contests.findById(parsed.data.contestId);
    if (!contest) {
      res.status(404).json({ error: 'Scholarship package not found' });
      return;
    }
    if (contest.status === 'upcoming') {
      res.status(400).json({ error: 'This scholarship package has not opened for entries yet' });
      return;
    }

    const entryState = await db.payments.getUserContestEntryState(req.user!.userId, contest._id);
    if (entryState.unusedPaidTickets > 0 || entryState.inProgressAttempt) {
      res.json({
        alreadyPaid: true,
        payment: entryState.activePaidPayment,
      });
      return;
    }

    const user = await db.users.findById(req.user!.userId);
    const nowIso = new Date().toISOString();
    const suffix = `${Date.now().toString(36)}_${crypto.randomBytes(2).toString('hex')}`;
    const payment = await db.payments.create({
      userId: req.user!.userId,
      userName: user?.name || req.user!.name,
      userEmail: user?.email || req.user!.email,
      contestId: contest._id,
      contestTitle: contest.title,
      orderId: `free_test_${contest._id}_${suffix}`,
      paymentId: `FREE-${suffix.toUpperCase()}`,
      utrNumber: `FREETEST-${Date.now().toString(36).toUpperCase()}`,
      utrSubmittedAt: nowIso,
      approvedBy: 'system:free_test',
      reviewNote: 'Temporary Free Test Entry (₹0)',
      amountInr: 0,
      currency: 'INR',
      method: 'Free Test Entry (₹0)',
      gateway: 'free_test',
      status: 'paid',
      paidAt: nowIso,
    });

    await db.contests.incrementEnrolled(contest._id);
    realtimeHub.broadcast('payment:updated', {
      userId: req.user!.userId,
      contestId: contest._id,
      status: payment.status,
      orderId: payment.orderId,
    });
    realtimeHub.broadcast('contest:enrolled', {
      contestId: contest._id,
      contestTitle: contest.title,
    });

    res.status(201).json({
      alreadyPaid: false,
      payment,
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to activate free test entry' });
  }
});

router.post('/submit-utr', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const body = sanitizeInput(req.body);
    const parsed = submitUtrSchema.safeParse(body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Valid contestId and UTR number required' });
      return;
    }

    const contest = await db.contests.findById(parsed.data.contestId);
    if (!contest) {
      res.status(404).json({ error: 'Scholarship package not found' });
      return;
    }
    if (contest.status === 'upcoming') {
      res.status(400).json({ error: 'This scholarship package has not opened for entries yet' });
      return;
    }

    const entryState = await db.payments.getUserContestEntryState(req.user!.userId, contest._id);
    if (entryState.unusedPaidTickets > 0 || entryState.inProgressAttempt) {
      res.json({
        alreadyPaid: true,
        payment: entryState.activePaidPayment,
      });
      return;
    }

    if (entryState.paymentStatus === 'pending_approval' && entryState.latestPayment) {
      res.status(409).json({
        error: `UTR ${entryState.latestPayment.utrNumber} is already submitted and waiting for Admin approval.`,
        payment: entryState.latestPayment,
      });
      return;
    }

    const normalizedUtr = parsed.data.utrNumber.trim().toUpperCase();
    const existingUtr = await db.payments.findActiveByUtr(normalizedUtr);
    if (existingUtr) {
      res.status(409).json({
        error: 'This UTR / Reference Number is already linked to another active or verified payment.',
      });
      return;
    }

    const user = await db.users.findById(req.user!.userId);
    let payment = null;
    if (parsed.data.useBonusCoins) {
      const reserved = await reserveBonusForUtrPayment({
        userIdOrUid: req.user!.userId,
        contestId: contest._id,
        contestTitle: contest.title,
        entryFeeInr: contest.entryFeeInr,
        utrNumber: normalizedUtr,
        payerUpiId: parsed.data.payerUpiId,
      });
      payment = await db.payments.findByOrderId(reserved.orderId);
    } else {
      payment = await db.payments.submitManualUtr({
        userId: req.user!.userId,
        userName: user?.name || req.user!.name,
        userEmail: user?.email || req.user!.email,
        contestId: contest._id,
        contestTitle: contest.title,
        amountInr: contest.entryFeeInr,
        utrNumber: normalizedUtr,
        payerUpiId: parsed.data.payerUpiId,
      });
    }

    if (!payment) {
      res.status(500).json({ error: 'Unable to record payment submission' });
      return;
    }

    realtimeHub.broadcast('payment:updated', {
      userId: req.user!.userId,
      contestId: contest._id,
      status: payment.status,
      orderId: payment.orderId,
    });

    res.status(201).json({
      alreadyPaid: false,
      payment,
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to submit UTR' });
  }
});

// Pay full contest entry fee instantly using Check-in Bonus Coins (and optionally Wallet Balance)
router.post('/pay-with-wallet', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const body = sanitizeInput(req.body || {});
    const parsed = payWithWalletSchema.safeParse(body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Valid contestId is required' });
      return;
    }

    const contest = await db.contests.findById(parsed.data.contestId);
    if (!contest) {
      res.status(404).json({ error: 'Scholarship package not found' });
      return;
    }
    if (contest.status === 'upcoming') {
      res.status(400).json({ error: 'This scholarship package has not opened for entries yet' });
      return;
    }

    const entryState = await db.payments.getUserContestEntryState(req.user!.userId, contest._id);
    if (entryState.unusedPaidTickets > 0 || entryState.inProgressAttempt) {
      res.json({
        alreadyPaid: true,
        payment: entryState.activePaidPayment,
      });
      return;
    }

    const paidResult = await payContestUsingBonusAndWallet({
      userIdOrUid: req.user!.userId,
      contestId: contest._id,
      useWithdrawableToo: Boolean(parsed.data.useWithdrawableToo),
    });

    await db.contests.incrementEnrolled(contest._id);

    // Only distribute upline referral commission on the withdrawable-cash portion (never on free check-in bonus coins)
    if (paidResult.withdrawableUsedInr > 0) {
      await distributeReferralRewardsForPayment({
        userId: req.user!.userId,
        contestId: contest._id,
        contestTitle: contest.title,
        orderId: paidResult.orderId,
        amountInr: Math.round(paidResult.withdrawableUsedInr),
        packageFeeInr: contest.entryFeeInr,
      }).catch((err) => {
        console.warn('[Referral] Commission distribution failed on wallet payment:', err);
      });
    }

    const payment = await db.payments.findByOrderId(paidResult.orderId);

    realtimeHub.broadcast('payment:updated', {
      userId: req.user!.userId,
      contestId: contest._id,
      status: 'paid',
      orderId: paidResult.orderId,
    });
    realtimeHub.broadcast('contest:enrolled', {
      contestId: contest._id,
      contestTitle: contest.title,
    });

    res.status(201).json({
      alreadyPaid: false,
      payment,
      bonusUsedInr: paidResult.bonusUsedInr,
      withdrawableUsedInr: paidResult.withdrawableUsedInr,
      bonusBalanceInr: paidResult.bonusBalanceInr,
      walletBalanceInr: paidResult.walletBalanceInr,
    });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'Unable to process wallet entry payment',
    });
  }
});

router.post('/create-order', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const body = sanitizeInput(req.body);
    const parsed = createOrderSchema.safeParse(body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Valid contestId is required' });
      return;
    }

    const contest = await db.contests.findById(parsed.data.contestId);
    if (!contest) {
      res.status(404).json({ error: 'Scholarship contest not found' });
      return;
    }

    const entryState = await db.payments.getUserContestEntryState(req.user!.userId, contest._id);
    if (entryState.unusedPaidTickets > 0 || entryState.inProgressAttempt) {
      res.json({
        alreadyPaid: true,
        payment: entryState.activePaidPayment,
      });
      return;
    }

    const user = await db.users.findById(req.user!.userId);
    const receipt = `mp_${contest._id.slice(-6)}_${Date.now()}`;
    const gatewayOrder = await createGatewayOrder(contest.entryFeeInr, receipt);

    await db.payments.create({
      userId: req.user!.userId,
      userName: user?.name || req.user!.name,
      userEmail: user?.email || req.user!.email,
      contestId: contest._id,
      contestTitle: contest.title,
      orderId: gatewayOrder.orderId,
      amountInr: contest.entryFeeInr,
      currency: 'INR',
      method: 'Pending',
      gateway: gatewayOrder.gateway,
      status: 'created',
    });

    res.status(201).json({
      alreadyPaid: false,
      orderId: gatewayOrder.orderId,
      amountInr: contest.entryFeeInr,
      amountPaise: gatewayOrder.amountPaise,
      currency: 'INR',
      gateway: gatewayOrder.gateway,
      keyId: gatewayOrder.keyId,
      contestTitle: contest.title,
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to initiate payment order' });
  }
});

// Self-approval sandbox shortcut is disabled: participation requires Admin approval after UTR submission
router.post('/sandbox-authorize', requireAuth, async (_req: AuthenticatedRequest, res) => {
  res.status(403).json({
    error: 'Direct payment bypass is disabled. Please pay via UPI QR and submit your UTR for Admin approval.',
  });
});

router.post('/verify', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const body = sanitizeInput(req.body);
    const parsed = verifyPaymentSchema.safeParse(body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Incomplete payment verification payload' });
      return;
    }

    const existing = await db.payments.findByOrderId(parsed.data.orderId);
    if (!existing) {
      res.status(404).json({ error: 'Payment order not found' });
      return;
    }
    if (existing.userId !== req.user!.userId) {
      res.status(403).json({ error: 'Forbidden' });
      return;
    }
    if (existing.status === 'paid') {
      res.json({ verified: true, payment: existing });
      return;
    }

    const isValid = verifyGatewaySignature(
      parsed.data.orderId,
      parsed.data.paymentId,
      parsed.data.signature
    );

    if (!isValid) {
      res.status(400).json({ error: 'Cryptographic payment signature verification failed' });
      return;
    }

    const updated = await db.payments.markPaid(
      parsed.data.orderId,
      parsed.data.paymentId,
      parsed.data.signature,
      parsed.data.method
    );

    await db.contests.incrementEnrolled(existing.contestId);
    const verifiedContest = await db.contests.findById(existing.contestId);
    await distributeReferralRewardsForPayment({
      userId: existing.userId,
      contestId: existing.contestId,
      contestTitle: existing.contestTitle,
      orderId: existing.orderId,
      amountInr: existing.amountInr,
      packageFeeInr: verifiedContest?.entryFeeInr ?? existing.amountInr,
    }).catch((err) => {
      console.warn('[Referral] Commission distribution failed on verify:', err);
    });

    realtimeHub.broadcast('contest:enrolled', {
      contestId: existing.contestId,
      contestTitle: existing.contestTitle,
    });

    res.json({ verified: true, payment: updated });
  } catch {
    res.status(500).json({ error: 'Payment verification error' });
  }
});

router.post('/webhook', async (req, res) => {
  try {
    const sig = String(req.headers['x-razorpay-signature'] || '');
    const rawBody = JSON.stringify(req.body);
    if (!sig || !verifyWebhookSignature(rawBody, sig)) {
      res.status(401).json({ error: 'Invalid webhook signature' });
      return;
    }

    const event = sanitizeInput(req.body) as {
      event?: string;
      payload?: { payment?: { entity?: { id?: string; order_id?: string; method?: string } } };
    };
    const entity = event?.payload?.payment?.entity;
    if (event?.event === 'payment.captured' && entity?.order_id && entity?.id) {
      const existing = await db.payments.findByOrderId(entity.order_id);
      if (existing && existing.status !== 'paid') {
        await db.payments.markPaid(entity.order_id, entity.id, sig, entity.method || 'Gateway Webhook');
        await db.contests.incrementEnrolled(existing.contestId);
        const webhookContest = await db.contests.findById(existing.contestId);
        await distributeReferralRewardsForPayment({
          userId: existing.userId,
          contestId: existing.contestId,
          contestTitle: existing.contestTitle,
          orderId: existing.orderId,
          amountInr: existing.amountInr,
          packageFeeInr: webhookContest?.entryFeeInr ?? existing.amountInr,
        }).catch((err) => {
          console.warn('[Referral] Commission distribution failed on webhook:', err);
        });
      }
    }

    res.json({ received: true });
  } catch {
    res.status(500).json({ error: 'Webhook processing error' });
  }
});

router.get('/contest-status/:contestId', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const entryState = await db.payments.getUserContestEntryState(req.user!.userId, req.params.contestId);
    res.json({
      isPaid: entryState.canEnterExam,
      paymentStatus: entryState.paymentStatus,
      latestPayment: entryState.latestPayment,
      unusedPaidTickets: entryState.unusedPaidTickets,
      paidCount: entryState.paidCount,
      attemptsCompletedCount: entryState.attemptsCompletedCount,
    });
  } catch {
    res.status(500).json({ error: 'Failed to load contest payment status' });
  }
});

router.get('/my-orders', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const orders = await db.payments.findByUser(req.user!.userId);
    res.json({ orders });
  } catch {
    res.status(500).json({ error: 'Failed to fetch payment receipts' });
  }
});

export default router;
