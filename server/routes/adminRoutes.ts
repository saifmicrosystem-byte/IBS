import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { pgDb } from '../../src/db/index.ts';
import { scholarshipAlerts, schoolBatchMembers, schoolBatches } from '../../src/db/schema.ts';
import { db, normalizePhoneNumber } from '../repositories/dataStore.js';
import { sanitizeAdminPermissions } from '../config/adminPermissions.js';
import {
  AuthenticatedRequest,
  requireAdmin,
  requireAuth,
  requirePermission,
  requireSuperAdmin,
  sanitizeInput,
} from '../middleware/auth.js';
import { realtimeHub } from '../services/realtimeService.js';
import {
  getTtsCacheStats,
  isGeminiConfigured,
  normalizeLangCode,
  pregenerateQuestionVoices,
} from '../services/geminiLangService.js';
import {
  adminGrantManualReward,
  approveGiftClaim,
  approveWithdrawalRequest,
  distributeReferralRewardsForPayment,
  getAdminReferralOverview,
  listAllGiftClaims,
  listAllWithdrawals,
  rejectGiftClaim,
  rejectWithdrawalRequest,
  settleMonthlyIncomeShare,
  updateReferralSettings,
} from '../services/referralService.js';
import {
  buildContestBatchLeaderboardPayload,
  getBatchSizeForLevel,
  reconcileContestBatchesAndQualifiers,
} from '../services/batchLeaderboardService.js';

const router = Router();

router.use(requireAuth, requireAdmin);

const questionSchema = z.object({
  prompt: z.string().trim().min(8).max(800),
  options: z.array(z.string().trim().min(1).max(300)).length(4),
  correctOptionIndex: z.number().int().min(0).max(3),
  explanation: z.string().trim().min(5).max(800),
  subject: z.string().trim().min(2).max(80),
  topic: z.string().trim().min(2).max(80),
  difficulty: z.enum(['beginner', 'intermediate', 'advanced']).default('intermediate'),
  mode: z.enum(['practice', 'scholarship', 'both']).default('both'),
  marks: z.number().int().min(1).max(20).default(4),
  negativeMarks: z.number().min(0).max(10).default(1),
});

const contestSchema = z.object({
  title: z.string().trim().min(4).max(140),
  subtitle: z.string().trim().min(8).max(320),
  subject: z.string().trim().min(2).max(80),
  entryFeeInr: z.number().min(0).max(10000),
  prizePoolInr: z.number().min(0).max(10000000),
  durationMinutes: z.number().int().min(3).max(180),
  questionCount: z.number().int().min(3).max(100),
  marksPerQuestion: z.number().int().min(1).max(20).default(4),
  negativeMarking: z.number().min(0).max(10).default(1),
  maxSeats: z.number().int().min(10).max(50000).default(500),
  liveExamAt: z.string().trim().max(80).nullable().optional(),
  liveExamNotice: z.string().trim().min(3).max(400).optional(),
  status: z.enum(['upcoming', 'live', 'completed']).default('live'),
});

router.get('/session', (req: AuthenticatedRequest, res) => {
  res.json({
    userId: req.user?.userId,
    email: req.user?.email,
    name: req.user?.name,
    adminType: req.user?.adminType || 'super_admin',
    adminRoleLabel: req.user?.adminRoleLabel || 'Super Admin',
    adminPermissions: req.user?.adminPermissions || [],
  });
});

router.get('/overview', requirePermission('overview'), async (_req, res) => {
  try {
    const [questions, contests, payments, users, attempts] = await Promise.all([
      db.questions.find(),
      db.contests.findAll(),
      db.payments.listAll(),
      db.users.listAll(),
      db.attempts.findAllSubmitted(),
    ]);

    const paidPayments = payments.filter((p) => p.status === 'paid');
    const totalRevenueInr = paidPayments.reduce((sum, p) => sum + p.amountInr, 0);

    res.json({
      metrics: {
        totalQuestions: questions.length,
        totalContests: contests.length,
        liveContests: contests.filter((c) => c.status === 'live').length,
        totalStudents: users.filter((u) => u.role === 'student').length,
        totalSubmissions: attempts.length,
        paidRegistrations: paidPayments.length,
        totalRevenueInr,
        activeWebSocketClients: realtimeHub.getActiveCount(),
      },
      recentPayments: payments.slice(0, 15),
    });
  } catch {
    res.status(500).json({ error: 'Failed to fetch admin overview' });
  }
});

router.get('/questions', requirePermission('questions'), async (req, res) => {
  try {
    const subject = typeof req.query.subject === 'string' ? req.query.subject : 'all';
    const difficulty = typeof req.query.difficulty === 'string' ? req.query.difficulty : 'all';
    const mode = typeof req.query.mode === 'string' ? req.query.mode : 'all';
    const search = typeof req.query.search === 'string' ? req.query.search : '';

    const questions = await db.questions.find({ subject, difficulty, mode, search });
    res.json({ questions });
  } catch {
    res.status(500).json({ error: 'Failed to load question bank' });
  }
});

router.post('/questions', requirePermission('questions'), async (req: AuthenticatedRequest, res) => {
  try {
    const body = sanitizeInput(req.body);
    const parsed = questionSchema.safeParse(body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid question payload' });
      return;
    }

    const question = await db.questions.create({
      ...parsed.data,
      createdBy: req.user!.userId,
    });
    res.status(201).json({ question });
  } catch {
    res.status(500).json({ error: 'Failed to create question' });
  }
});

router.post('/questions/bulk', requirePermission('questions'), async (req: AuthenticatedRequest, res) => {
  try {
    const body = sanitizeInput(req.body);
    const bulkSchema = z.object({ questions: z.array(questionSchema).min(1).max(50) });
    const parsed = bulkSchema.safeParse(body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid bulk questions array' });
      return;
    }

    const created = await db.questions.createMany(
      parsed.data.questions.map((q) => ({ ...q, createdBy: req.user!.userId }))
    );
    res.status(201).json({ count: created.length, questions: created });
  } catch {
    res.status(500).json({ error: 'Bulk question import failed' });
  }
});

router.patch('/questions/:id', requirePermission('questions'), async (req, res) => {
  try {
    const body = sanitizeInput(req.body);
    const parsed = questionSchema.partial().safeParse(body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid update payload' });
      return;
    }
    const updated = await db.questions.update(req.params.id, parsed.data);
    if (!updated) {
      res.status(404).json({ error: 'Question not found' });
      return;
    }
    res.json({ question: updated });
  } catch {
    res.status(500).json({ error: 'Failed to update question' });
  }
});

router.delete('/questions/:id', requirePermission('questions'), async (req, res) => {
  try {
    const deleted = await db.questions.delete(req.params.id);
    if (!deleted) {
      res.status(404).json({ error: 'Question not found' });
      return;
    }
    res.json({ deleted: true });
  } catch {
    res.status(500).json({ error: 'Failed to delete question' });
  }
});

router.get('/contests', requirePermission('contests', 'leaderboards', 'questions'), async (_req, res) => {
  try {
    const contests = await db.contests.findAll();
    res.json({ contests });
  } catch {
    res.status(500).json({ error: 'Failed to fetch contests' });
  }
});

router.post('/contests', requirePermission('contests'), async (req, res) => {
  try {
    const body = sanitizeInput(req.body);
    const parsed = contestSchema.safeParse(body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid contest parameters' });
      return;
    }

    const pool = await db.questions.find({
      subject: parsed.data.subject === 'All Subjects' ? 'all' : parsed.data.subject,
      mode: 'scholarship',
    });
    const selectedQuestions = pool.slice(0, parsed.data.questionCount);

    const prizePool = parsed.data.prizePoolInr;
    const now = Date.now();
    const contest = await db.contests.create({
      ...parsed.data,
      questionIds: selectedQuestions.map((q) => q._id),
      questionCount: selectedQuestions.length || parsed.data.questionCount,
      enrolledCount: 0,
      startsAt: new Date(now).toISOString(),
      endsAt: new Date(now + 14 * 86400000).toISOString(),
      prizeBreakdown: [
        { rankRange: 'Rank 1', label: 'Gold Merit Grant', amountInr: Math.round(prizePool * 0.45) },
        { rankRange: 'Rank 2', label: 'Silver Merit Grant', amountInr: Math.round(prizePool * 0.25) },
        { rankRange: 'Rank 3', label: 'Bronze Merit Grant', amountInr: Math.round(prizePool * 0.15) },
        { rankRange: 'Rank 4–10', label: 'Finalist Stipend', amountInr: Math.round(prizePool * 0.15) },
      ],
    });

    res.status(201).json({ contest });
  } catch {
    res.status(500).json({ error: 'Failed to create contest' });
  }
});

router.patch('/contests/:id', requirePermission('contests', 'leaderboards'), async (req, res) => {
  try {
    const body = sanitizeInput(req.body);
    const parsed = contestSchema.partial().safeParse(body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid contest update' });
      return;
    }
    const updated = await db.contests.update(req.params.id, parsed.data);
    if (!updated) {
      res.status(404).json({ error: 'Contest not found' });
      return;
    }
    realtimeHub.broadcast('leaderboard:updated', { contestId: updated._id });
    res.json({ contest: updated });
  } catch {
    res.status(500).json({ error: 'Failed to update contest' });
  }
});

router.delete('/contests/:id', requirePermission('contests'), async (req, res) => {
  try {
    const deleted = await db.contests.delete(req.params.id);
    if (!deleted) {
      res.status(404).json({ error: 'Contest not found' });
      return;
    }
    res.json({ deleted: true });
  } catch {
    res.status(500).json({ error: 'Failed to delete contest' });
  }
});

router.get('/payments', requirePermission('deposits', 'payment_settings'), async (req: AuthenticatedRequest, res) => {
  try {
    const canDeposits =
      req.user?.adminType === 'super_admin' ||
      Boolean(req.user?.adminPermissions?.includes('deposits'));
    const canSettings =
      req.user?.adminType === 'super_admin' ||
      Boolean(req.user?.adminPermissions?.includes('payment_settings'));

    const [allPayments, settings] = await Promise.all([
      canDeposits ? db.payments.listAll() : Promise.resolve([]),
      canSettings ? db.paymentSettings.getOrCreate() : Promise.resolve(null),
    ]);
    const priority: Record<string, number> = {
      pending_approval: 0,
      created: 1,
      rejected: 2,
      paid: 3,
      failed: 4,
    };
    const sorted = [...allPayments].sort(
      (a, b) => (priority[a.status] ?? 9) - (priority[b.status] ?? 9)
    );
    res.json({
      payments: sorted,
      settings: settings || {
        upiId: '',
        payeeName: '',
        bankName: '',
        accountHolder: '',
        accountNumber: '',
        ifscCode: '',
        instructions: '',
      },
    });
  } catch {
    res.status(500).json({ error: 'Failed to load payment ledger' });
  }
});

router.put('/payment-settings', requirePermission('payment_settings'), async (req, res) => {
  try {
    const body = sanitizeInput(req.body || {});
    const schema = z.object({
      upiId: z
        .string()
        .trim()
        .min(5)
        .max(100)
        .regex(/^[a-zA-Z0-9._-]+@[a-zA-Z0-9.-]+$/, 'Enter a valid UPI ID (e.g. name@upi)'),
      payeeName: z.string().trim().min(2).max(80),
      bankName: z.string().trim().max(80).optional().default(''),
      accountHolder: z.string().trim().max(80).optional().default(''),
      accountNumber: z
        .string()
        .trim()
        .max(32)
        .regex(/^[A-Za-z0-9-]*$/, 'Account number must be alphanumeric')
        .optional()
        .default(''),
      ifscCode: z
        .string()
        .trim()
        .max(16)
        .regex(/^$|^[A-Za-z]{4}0[A-Za-z0-9]{6}$/, 'Enter valid 11-character IFSC code (e.g. SBIN0001234)')
        .optional()
        .default(''),
      instructions: z.string().trim().min(8).max(400),
    });
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid UPI settings' });
      return;
    }

    const updated = await db.paymentSettings.update(parsed.data);
    realtimeHub.broadcast('payment:updated', { settingsUpdated: true });
    res.json({ settings: updated });
  } catch {
    res.status(500).json({ error: 'Failed to update UPI payment settings' });
  }
});

router.post('/payments/:id/approve', requirePermission('deposits'), async (req: AuthenticatedRequest, res) => {
  try {
    const body = sanitizeInput(req.body || {});
    const reviewNote = typeof (body as { reviewNote?: unknown }).reviewNote === 'string'
      ? (body as { reviewNote: string }).reviewNote.slice(0, 200)
      : undefined;

    const existing = await db.payments.findById(req.params.id);
    if (!existing) {
      res.status(404).json({ error: 'Payment record not found' });
      return;
    }
    if (existing.status === 'paid') {
      res.json({ approved: true, payment: existing });
      return;
    }

    const updated = await db.payments.approvePending(
      existing._id,
      req.user?.email || 'Admin',
      reviewNote
    );
    if (!updated) {
      res.status(409).json({ error: 'Payment could not be approved from its current state' });
      return;
    }

    await db.contests.incrementEnrolled(updated.contestId);
    const approvedContest = await db.contests.findById(updated.contestId);
    await distributeReferralRewardsForPayment({
      userId: updated.userId,
      contestId: updated.contestId,
      contestTitle: updated.contestTitle,
      orderId: updated.orderId,
      amountInr: updated.amountInr,
      packageFeeInr: approvedContest?.entryFeeInr ?? updated.amountInr,
    }).catch((err: unknown) => {
      console.warn('[Referral] Commission distribution failed on admin approve:', err);
    });

    realtimeHub.broadcast('contest:enrolled', {
      contestId: updated.contestId,
      contestTitle: updated.contestTitle,
    });
    realtimeHub.broadcast('payment:updated', {
      userId: updated.userId,
      contestId: updated.contestId,
      status: updated.status,
      orderId: updated.orderId,
    });

    res.json({ approved: true, payment: updated });
  } catch {
    res.status(500).json({ error: 'Failed to approve payment' });
  }
});

router.post('/payments/:id/reject', requirePermission('deposits'), async (req: AuthenticatedRequest, res) => {
  try {
    const body = sanitizeInput(req.body || {});
    const reviewNote = typeof (body as { reviewNote?: unknown }).reviewNote === 'string'
      ? (body as { reviewNote: string }).reviewNote.slice(0, 200)
      : undefined;

    const existing = await db.payments.findById(req.params.id);
    if (!existing) {
      res.status(404).json({ error: 'Payment record not found' });
      return;
    }
    if (existing.status === 'paid') {
      res.status(409).json({ error: 'Already approved payments cannot be rejected' });
      return;
    }

    const updated = await db.payments.rejectPending(
      existing._id,
      req.user?.email || 'Admin',
      reviewNote
    );
    if (!updated) {
      res.status(409).json({ error: 'Payment could not be rejected from its current state' });
      return;
    }

    realtimeHub.broadcast('payment:updated', {
      userId: updated.userId,
      contestId: updated.contestId,
      status: updated.status,
      orderId: updated.orderId,
    });

    res.json({ rejected: true, payment: updated });
  } catch {
    res.status(500).json({ error: 'Failed to reject payment' });
  }
});

router.get('/tts-cache/stats', requirePermission('questions'), async (_req, res) => {
  try {
    const stats = await getTtsCacheStats();
    res.json(stats);
  } catch {
    res.status(500).json({ error: 'Failed to load TTS cache statistics' });
  }
});

router.post('/tts-cache/pregenerate', requirePermission('questions'), async (req, res) => {
  try {
    const body = sanitizeInput(req.body || {});
    const schema = z.object({
      contestId: z.string().trim().min(1),
      lang: z.enum(['en', 'hi', 'bn', 'as', 'or', 'ta', 'te', 'sat']).default('hi'),
    });
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Select a valid contest and language' });
      return;
    }

    if (!isGeminiConfigured()) {
      res.status(400).json({
        error: 'GEMINI_API_KEY is not configured in Settings > Secrets yet.',
      });
      return;
    }

    const contest = await db.contests.findById(parsed.data.contestId);
    if (!contest) {
      res.status(404).json({ error: 'Contest not found' });
      return;
    }

    const rawQuestions = await db.questions.findByIds(contest.questionIds);
    const byId = new Map(rawQuestions.map((q) => [q._id, q]));
    let orderedQuestions = contest.questionIds
      .map((id) => byId.get(id))
      .filter((q): q is NonNullable<typeof q> => Boolean(q));

    if (orderedQuestions.length === 0) {
      const fallback = await db.questions.find({
        subject: contest.subject === 'All Subjects' ? 'all' : contest.subject,
        mode: 'scholarship',
      });
      orderedQuestions = fallback.slice(0, contest.questionCount);
    }

    const targetLang = normalizeLangCode(parsed.data.lang);
    const anchorCueMode = true;

    const summary = await pregenerateQuestionVoices({
      questions: orderedQuestions.map((q) => ({
        prompt: q.prompt,
        options: q.options,
        explanation: q.explanation,
      })),
      lang: targetLang,
      anchorCueMode,
    });

    const stats = await getTtsCacheStats();
    res.json({
      contestTitle: contest.title,
      lang: targetLang,
      anchorCueMode,
      summary,
      stats,
    });
  } catch {
    res.status(500).json({ error: 'Failed to pre-generate contest voices' });
  }
});

// Admin Referral & Rank Rewards Full Control
router.get('/referrals', requirePermission('referrals'), async (_req, res) => {
  try {
    const overview = await getAdminReferralOverview();
    res.json(overview);
  } catch {
    res.status(500).json({ error: 'Failed to load referral & rank overview' });
  }
});

router.put('/referrals/settings', requirePermission('referrals'), async (req, res) => {
  try {
    const body = sanitizeInput(req.body || {});
    const rankTierSchema = z.object({
      id: z.string().trim().min(1).max(40),
      title: z.string().trim().min(2).max(60),
      minDirects: z.number().int().min(0).max(100000),
      minTeamSize: z.number().int().min(0).max(1000000),
      minPaidVolumeInr: z.number().int().min(0).max(100000000),
      rewardInr: z.number().int().min(0).max(10000000),
      badge: z.string().trim().min(1).max(24),
      enabled: z.boolean(),
    });
    const studentGiftSchema = z.object({
      id: z.string().trim().min(1).max(40),
      title: z.string().trim().min(2).max(80),
      description: z.string().trim().max(200).default(''),
      costInr: z.number().int().min(1).max(1000000),
      badge: z.string().trim().min(1).max(24).default('Gift'),
      enabled: z.boolean(),
    });
    const settingsSchema = z.object({
      enabled: z.boolean(),
      maxLevels: z.number().int().min(1).max(50),
      levelPercents: z.array(z.number().min(0).max(50)).min(1).max(50),
      sponsorEnabled: z.boolean().optional(),
      sponsorPercent: z.number().min(0).max(50).optional(),
      incomeShareEnabled: z.boolean().optional(),
      incomeShareMaxLevels: z.number().int().min(1).max(50).optional(),
      incomeSharePercents: z.array(z.number().min(0).max(50)).min(1).max(50).optional(),
      rankRewardsEnabled: z.boolean(),
      rankTiers: z.array(rankTierSchema).max(50),
      studentReferralEnabled: z.boolean().optional(),
      studentRewardPkg30Inr: z.number().min(0).max(500).optional(),
      studentRewardPkg50Inr: z.number().min(0).max(500).optional(),
      studentRewardPkg100Inr: z.number().min(0).max(500).optional(),
      studentGiftsEnabled: z.boolean().optional(),
      studentGiftCatalog: z.array(studentGiftSchema).max(50).optional(),
      withdrawalsEnabled: z.boolean().optional(),
      minWithdrawalInr: z.number().int().min(1).max(100000).optional(),
      maxWithdrawalInr: z.number().int().min(1).max(500000).optional(),
      withdrawalChargePercent: z.number().min(0).max(50).optional(),
      withdrawalNote: z.string().trim().max(240).optional(),
    });

    const parsed = settingsSchema.safeParse(body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid referral settings' });
      return;
    }

    const updated = await updateReferralSettings(parsed.data);
    realtimeHub.broadcast('analytics:updated', { referralSettingsUpdated: true });
    res.json({ settings: updated });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to update referral settings' });
  }
});

router.post('/referrals/settle-income-share', requirePermission('referrals'), async (req, res) => {
  try {
    const body = sanitizeInput(req.body || {});
    const schema = z.object({
      month: z.string().trim().regex(/^\d{4}-\d{2}$/, 'Enter month in YYYY-MM format').optional(),
    });
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid month format' });
      return;
    }

    const summary = await settleMonthlyIncomeShare(parsed.data.month);
    if (summary.creditsIssued > 0) {
      realtimeHub.broadcast('payment:updated', { incomeShareSettled: true, month: summary.month });
    }
    res.json(summary);
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'Failed to settle monthly team income share',
    });
  }
});

router.post('/referrals/manual-reward', requirePermission('referrals'), async (req, res) => {
  try {
    const body = sanitizeInput(req.body || {});
    const schema = z.object({
      targetUserId: z.string().trim().min(1),
      amountInr: z.number().min(-50000).max(500000),
      entryType: z.enum(['rank_reward', 'admin_adjustment']),
      rankTitle: z.string().trim().max(60).optional(),
      note: z.string().trim().min(2).max(200),
    });
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid manual reward request' });
      return;
    }

    const result = await adminGrantManualReward(parsed.data);
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to apply reward adjustment' });
  }
});

// Admin Wallet Withdrawal Queue & Payout Control
router.get('/withdrawals', requirePermission('withdrawals'), async (_req, res) => {
  try {
    const withdrawals = await listAllWithdrawals();
    res.json({ withdrawals });
  } catch {
    res.status(500).json({ error: 'Failed to load withdrawal requests' });
  }
});

router.post('/withdrawals/:id/approve', requirePermission('withdrawals'), async (req: AuthenticatedRequest, res) => {
  try {
    const body = sanitizeInput(req.body || {});
    const schema = z.object({
      payoutReference: z.string().trim().max(80).optional(),
      adminNote: z.string().trim().max(200).optional(),
    });
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid payout approval payload' });
      return;
    }

    const updated = await approveWithdrawalRequest({
      id: req.params.id,
      adminEmail: req.user?.email || 'Admin',
      payoutReference: parsed.data.payoutReference,
      adminNote: parsed.data.adminNote,
    });

    realtimeHub.broadcast('payment:updated', {
      userId: updated.userId,
      withdrawalId: updated.id,
      status: updated.status,
    });

    res.json({ approved: true, withdrawal: updated });
  } catch (err) {
    res.status(409).json({
      error: err instanceof Error ? err.message : 'Failed to approve withdrawal',
    });
  }
});

router.post('/withdrawals/:id/reject', requirePermission('withdrawals'), async (req: AuthenticatedRequest, res) => {
  try {
    const body = sanitizeInput(req.body || {});
    const schema = z.object({
      adminNote: z.string().trim().max(200).optional(),
    });
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid rejection note' });
      return;
    }

    const updated = await rejectWithdrawalRequest({
      id: req.params.id,
      adminEmail: req.user?.email || 'Admin',
      adminNote: parsed.data.adminNote,
    });

    realtimeHub.broadcast('payment:updated', {
      userId: updated.userId,
      withdrawalId: updated.id,
      status: updated.status,
    });

    res.json({ rejected: true, withdrawal: updated });
  } catch (err) {
    res.status(409).json({
      error: err instanceof Error ? err.message : 'Failed to reject withdrawal',
    });
  }
});

// Admin Student Gift Claim Queue & Dispatch Control
router.get('/gift-claims', requirePermission('referrals'), async (_req, res) => {
  try {
    const giftClaims = await listAllGiftClaims();
    res.json({ giftClaims });
  } catch {
    res.status(500).json({ error: 'Failed to load student gift claims' });
  }
});

router.post('/gift-claims/:id/approve', requirePermission('referrals'), async (req: AuthenticatedRequest, res) => {
  try {
    const body = sanitizeInput(req.body || {});
    const schema = z.object({
      dispatchRef: z.string().trim().max(100).optional(),
      adminNote: z.string().trim().max(200).optional(),
    });
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid gift dispatch approval payload' });
      return;
    }

    const updated = await approveGiftClaim({
      id: req.params.id,
      adminEmail: req.user?.email || 'Admin',
      dispatchRef: parsed.data.dispatchRef,
      adminNote: parsed.data.adminNote,
    });

    realtimeHub.broadcast('payment:updated', {
      userId: updated.userId,
      giftClaimId: updated.id,
      status: updated.status,
    });

    res.json({ approved: true, giftClaim: updated });
  } catch (err) {
    res.status(409).json({
      error: err instanceof Error ? err.message : 'Failed to approve gift claim',
    });
  }
});

router.post('/gift-claims/:id/reject', requirePermission('referrals'), async (req: AuthenticatedRequest, res) => {
  try {
    const body = sanitizeInput(req.body || {});
    const schema = z.object({
      adminNote: z.string().trim().max(200).optional(),
    });
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid rejection note' });
      return;
    }

    const updated = await rejectGiftClaim({
      id: req.params.id,
      adminEmail: req.user?.email || 'Admin',
      adminNote: parsed.data.adminNote,
    });

    realtimeHub.broadcast('payment:updated', {
      userId: updated.userId,
      giftClaimId: updated.id,
      status: updated.status,
    });

    res.json({ rejected: true, giftClaim: updated });
  } catch (err) {
    res.status(409).json({
      error: err instanceof Error ? err.message : 'Failed to reject gift claim',
    });
  }
});

function formatIstParts(iso?: string): { dateIst: string; timeIst: string } {
  const dt = iso ? new Date(iso) : new Date();
  const safeDate = Number.isNaN(dt.getTime()) ? new Date() : dt;
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(safeDate);
  const map: Record<string, string> = {};
  for (const p of parts) {
    if (p.type !== 'literal') map[p.type] = p.value;
  }
  const hour = map.hour === '24' ? '00' : map.hour || '00';
  return {
    dateIst: `${map.year}-${map.month}-${map.day}`,
    timeIst: `${hour}:${map.minute || '00'}:${map.second || '00'}`,
  };
}

router.get('/reports/transactions', requirePermission('reports'), async (req, res) => {
  try {
    const fromDate =
      typeof req.query.from === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.from)
        ? req.query.from
        : '';
    const toDate =
      typeof req.query.to === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.to)
        ? req.query.to
        : '';
    const packageFeeFilter =
      typeof req.query.packageFee === 'string' && ['30', '50', '100'].includes(req.query.packageFee)
        ? Number(req.query.packageFee)
        : null;
    const statusFilter =
      typeof req.query.status === 'string' &&
      ['paid', 'all', 'pending_approval', 'rejected'].includes(req.query.status)
        ? req.query.status
        : 'paid';
    const includeFreeTest = req.query.includeFreeTest !== 'false';

    const [allPayments, allContests] = await Promise.all([
      db.payments.listAll(),
      db.contests.findAll(),
    ]);
    const contestById = new Map(allContests.map((c) => [c._id, c]));

    const enriched = allPayments.map((p) => {
      const contest = contestById.get(p.contestId);
      let packageFeeInr = contest?.entryFeeInr ?? p.amountInr;
      if (!contest) {
        if (/₹\s*(25|30)\b|Silver/i.test(p.contestTitle)) packageFeeInr = 30;
        else if (/₹\s*50\b|Gold/i.test(p.contestTitle)) packageFeeInr = 50;
        else if (/₹\s*100\b|Diamond/i.test(p.contestTitle)) packageFeeInr = 100;
      } else if (packageFeeInr === 25) {
        packageFeeInr = 30;
      }

      const isFreeTest = p.gateway === 'free_test' || p.amountInr === 0;
      const effectiveIso =
        p.status === 'paid'
          ? p.paidAt || p.utrSubmittedAt || p.createdAt
          : p.utrSubmittedAt || p.createdAt;
      const { dateIst, timeIst } = formatIstParts(effectiveIso);

      return {
        id: p._id,
        dateIst,
        timeIst,
        effectiveIso,
        userId: p.userId,
        userName: p.userName,
        userEmail: p.userEmail,
        contestId: p.contestId,
        contestTitle: contest?.title || p.contestTitle,
        packageFeeInr,
        amountInr: p.amountInr,
        isFreeTest,
        utrNumber: p.utrNumber || '',
        payerUpiId: p.payerUpiId || '',
        method: p.method,
        gateway: p.gateway,
        status: p.status,
        approvedBy: p.approvedBy || '',
        orderId: p.orderId,
      };
    });

    const filtered = enriched.filter((row) => {
      if (statusFilter !== 'all' && row.status !== statusFilter) return false;
      if (statusFilter === 'all' && row.status === 'created') return false;
      if (!includeFreeTest && row.isFreeTest) return false;
      if (packageFeeFilter !== null && row.packageFeeInr !== packageFeeFilter) return false;
      if (fromDate && row.dateIst < fromDate) return false;
      if (toDate && row.dateIst > toDate) return false;
      return true;
    });

    type PkgStat = {
      packageFeeInr: number;
      label: string;
      paidEntries: number;
      freeTestEntries: number;
      totalEntries: number;
      uniqueUsers: number;
      totalAmountInr: number;
    };

    const makePkgBuckets = () => ({
      30: { users: new Set<string>(), paidEntries: 0, freeTestEntries: 0, totalAmountInr: 0 },
      50: { users: new Set<string>(), paidEntries: 0, freeTestEntries: 0, totalAmountInr: 0 },
      100: { users: new Set<string>(), paidEntries: 0, freeTestEntries: 0, totalAmountInr: 0 },
      other: { users: new Set<string>(), paidEntries: 0, freeTestEntries: 0, totalAmountInr: 0 },
    });

    const overallBuckets = makePkgBuckets();
    const overallUsers = new Set<string>();

    const dailyMap = new Map<
      string,
      {
        date: string;
        pkg30Paid: number;
        pkg30Free: number;
        pkg30AmountInr: number;
        pkg50Paid: number;
        pkg50Free: number;
        pkg50AmountInr: number;
        pkg100Paid: number;
        pkg100Free: number;
        pkg100AmountInr: number;
        otherPaid: number;
        otherFree: number;
        otherAmountInr: number;
        totalPaidEntries: number;
        totalFreeTestEntries: number;
        totalJoined: number;
        uniqueUsers: number;
        totalAmountInr: number;
        _userSet: Set<string>;
      }
    >();

    for (const row of filtered) {
      overallUsers.add(row.userId);
      const bKey: 30 | 50 | 100 | 'other' =
        row.packageFeeInr === 30 || row.packageFeeInr === 50 || row.packageFeeInr === 100
          ? row.packageFeeInr
          : 'other';

      const ob = overallBuckets[bKey];
      ob.users.add(row.userId);
      if (row.isFreeTest) {
        ob.freeTestEntries += 1;
      } else {
        ob.paidEntries += 1;
      }
      if (row.status === 'paid') {
        ob.totalAmountInr += row.amountInr;
      }

      let day = dailyMap.get(row.dateIst);
      if (!day) {
        day = {
          date: row.dateIst,
          pkg30Paid: 0,
          pkg30Free: 0,
          pkg30AmountInr: 0,
          pkg50Paid: 0,
          pkg50Free: 0,
          pkg50AmountInr: 0,
          pkg100Paid: 0,
          pkg100Free: 0,
          pkg100AmountInr: 0,
          otherPaid: 0,
          otherFree: 0,
          otherAmountInr: 0,
          totalPaidEntries: 0,
          totalFreeTestEntries: 0,
          totalJoined: 0,
          uniqueUsers: 0,
          totalAmountInr: 0,
          _userSet: new Set<string>(),
        };
        dailyMap.set(row.dateIst, day);
      }

      day._userSet.add(row.userId);
      day.totalJoined += 1;
      if (row.isFreeTest) {
        day.totalFreeTestEntries += 1;
      } else {
        day.totalPaidEntries += 1;
      }
      const amt = row.status === 'paid' ? row.amountInr : 0;
      day.totalAmountInr += amt;

      if (bKey === 30) {
        if (row.isFreeTest) day.pkg30Free += 1;
        else day.pkg30Paid += 1;
        day.pkg30AmountInr += amt;
      } else if (bKey === 50) {
        if (row.isFreeTest) day.pkg50Free += 1;
        else day.pkg50Paid += 1;
        day.pkg50AmountInr += amt;
      } else if (bKey === 100) {
        if (row.isFreeTest) day.pkg100Free += 1;
        else day.pkg100Paid += 1;
        day.pkg100AmountInr += amt;
      } else {
        if (row.isFreeTest) day.otherFree += 1;
        else day.otherPaid += 1;
        day.otherAmountInr += amt;
      }
    }

    const summaryByPackage: PkgStat[] = [
      {
        packageFeeInr: 30,
        label: '₹30 Silver Package',
        paidEntries: overallBuckets[30].paidEntries,
        freeTestEntries: overallBuckets[30].freeTestEntries,
        totalEntries: overallBuckets[30].paidEntries + overallBuckets[30].freeTestEntries,
        uniqueUsers: overallBuckets[30].users.size,
        totalAmountInr: overallBuckets[30].totalAmountInr,
      },
      {
        packageFeeInr: 50,
        label: '₹50 Gold Package',
        paidEntries: overallBuckets[50].paidEntries,
        freeTestEntries: overallBuckets[50].freeTestEntries,
        totalEntries: overallBuckets[50].paidEntries + overallBuckets[50].freeTestEntries,
        uniqueUsers: overallBuckets[50].users.size,
        totalAmountInr: overallBuckets[50].totalAmountInr,
      },
      {
        packageFeeInr: 100,
        label: '₹100 Diamond Package',
        paidEntries: overallBuckets[100].paidEntries,
        freeTestEntries: overallBuckets[100].freeTestEntries,
        totalEntries: overallBuckets[100].paidEntries + overallBuckets[100].freeTestEntries,
        uniqueUsers: overallBuckets[100].users.size,
        totalAmountInr: overallBuckets[100].totalAmountInr,
      },
    ];

    const dailyRows = Array.from(dailyMap.values())
      .map(({ _userSet, ...rest }) => ({
        ...rest,
        uniqueUsers: _userSet.size,
      }))
      .sort((a, b) => b.date.localeCompare(a.date));

    const sortedTransactions = [...filtered].sort((a, b) => {
      if (b.dateIst !== a.dateIst) return b.dateIst.localeCompare(a.dateIst);
      if (b.timeIst !== a.timeIst) return b.timeIst.localeCompare(a.timeIst);
      return Number(b.id) - Number(a.id);
    });

    const totals = {
      totalTransactions: sortedTransactions.length,
      totalPaidEntries: sortedTransactions.filter((t) => !t.isFreeTest).length,
      totalFreeTestEntries: sortedTransactions.filter((t) => t.isFreeTest).length,
      totalUniqueUsers: overallUsers.size,
      totalRevenueInr: sortedTransactions.reduce(
        (sum, t) => sum + (t.status === 'paid' ? t.amountInr : 0),
        0
      ),
    };

    res.json({
      filters: {
        from: fromDate || null,
        to: toDate || null,
        packageFee: packageFeeFilter,
        status: statusFilter,
        includeFreeTest,
      },
      totals,
      summaryByPackage,
      dailyRows,
      transactions: sortedTransactions,
    });
  } catch {
    res.status(500).json({ error: 'Failed to generate daily transaction report' });
  }
});

const adminAlertSchema = z.object({
  title: z.string().trim().min(4).max(160),
  organizer: z.string().trim().min(2).max(120),
  eligibleClasses: z.string().trim().min(2).max(80),
  benefitSummary: z.string().trim().min(3).max(160),
  deadlineText: z.string().trim().min(2).max(80),
  category: z.enum(['Government', 'Olympiad', 'Merit Exam']).default('Government'),
  applyUrl: z
    .string()
    .trim()
    .url()
    .refine((u) => u.startsWith('https://') || u.startsWith('http://'), 'URL must use http(s)'),
  highlights: z.string().trim().max(300).default(''),
  isActive: z.boolean().default(true),
});

router.get('/scholarship-alerts', requirePermission('studyhub'), async (_req, res) => {
  try {
    const rows = await pgDb
      .select()
      .from(scholarshipAlerts)
      .orderBy(desc(scholarshipAlerts.id));
    res.json({
      alerts: rows.map((r) => ({
        ...r,
        createdAt: r.createdAt instanceof Date ? r.createdAt.toISOString() : String(r.createdAt),
      })),
    });
  } catch {
    res.status(500).json({ error: 'Failed to load scholarship alerts' });
  }
});

router.post('/scholarship-alerts', requirePermission('studyhub'), async (req, res) => {
  try {
    const body = sanitizeInput(req.body);
    const parsed = adminAlertSchema.safeParse(body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid scholarship alert payload' });
      return;
    }
    const [created] = await pgDb.insert(scholarshipAlerts).values(parsed.data).returning();
    res.status(201).json({
      alert: {
        ...created,
        createdAt: created.createdAt instanceof Date ? created.createdAt.toISOString() : String(created.createdAt),
      },
    });
  } catch {
    res.status(500).json({ error: 'Failed to create scholarship alert' });
  }
});

router.patch('/scholarship-alerts/:id', requirePermission('studyhub'), async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid alert ID' });
      return;
    }
    const body = sanitizeInput(req.body);
    const parsed = adminAlertSchema.partial().safeParse(body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid alert update' });
      return;
    }
    const [updated] = await pgDb
      .update(scholarshipAlerts)
      .set(parsed.data)
      .where(eq(scholarshipAlerts.id, id))
      .returning();
    if (!updated) {
      res.status(404).json({ error: 'Scholarship alert not found' });
      return;
    }
    res.json({ alert: updated });
  } catch {
    res.status(500).json({ error: 'Failed to update scholarship alert' });
  }
});

router.delete('/scholarship-alerts/:id', requirePermission('studyhub'), async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid alert ID' });
      return;
    }
    const deleted = await pgDb
      .delete(scholarshipAlerts)
      .where(eq(scholarshipAlerts.id, id))
      .returning({ id: scholarshipAlerts.id });
    if (deleted.length === 0) {
      res.status(404).json({ error: 'Scholarship alert not found' });
      return;
    }
    res.json({ deleted: true });
  } catch {
    res.status(500).json({ error: 'Failed to delete scholarship alert' });
  }
});

router.get('/school-batches', requirePermission('studyhub'), async (_req, res) => {
  try {
    const [batches, members] = await Promise.all([
      pgDb.select().from(schoolBatches).orderBy(desc(schoolBatches.id)),
      pgDb.select().from(schoolBatchMembers),
    ]);
    const countMap = new Map<number, number>();
    for (const m of members) {
      countMap.set(m.batchId, (countMap.get(m.batchId) || 0) + 1);
    }
    res.json({
      batches: batches.map((b) => ({
        ...b,
        membersCount: countMap.get(b.id) || 0,
        createdAt: b.createdAt instanceof Date ? b.createdAt.toISOString() : String(b.createdAt),
      })),
    });
  } catch {
    res.status(500).json({ error: 'Failed to fetch school batches' });
  }
});

router.get('/promoters', requirePermission('promoters'), async (_req, res) => {
  try {
    const list = await db.promoters.listAll();
    res.json({ promoters: list });
  } catch {
    res.status(500).json({ error: 'Failed to load promoters list' });
  }
});

router.post('/promoters', requirePermission('promoters'), async (req: AuthenticatedRequest, res) => {
  try {
    const body = sanitizeInput(req.body || {});
    const schema = z.object({
      identifier: z.string().trim().min(3, 'Enter promoter email or mobile number').max(120),
      label: z.string().trim().max(100).optional(),
    });
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid promoter details' });
      return;
    }

    const raw = parsed.data.identifier.trim();
    let email = '';
    let phone = '';

    if (raw.includes('@')) {
      const emailCheck = z.string().email('Enter a valid email address').safeParse(raw);
      if (!emailCheck.success) {
        res.status(400).json({ error: 'Enter a valid email address or 10-digit mobile number' });
        return;
      }
      email = raw.toLowerCase();
    } else {
      phone = normalizePhoneNumber(raw);
      if (!phone) {
        res.status(400).json({ error: 'Enter a valid email address or 10-digit Indian mobile number' });
        return;
      }
    }

    const promoter = await db.promoters.createOrEnable({
      email,
      phone,
      label: parsed.data.label,
      addedBy: req.user?.email || 'admin',
    });
    const list = await db.promoters.listAll();
    res.status(201).json({ promoter, promoters: list });
  } catch {
    res.status(500).json({ error: 'Failed to add promoter pass' });
  }
});

router.patch('/promoters/:id', requirePermission('promoters'), async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid promoter ID' });
      return;
    }
    const body = sanitizeInput(req.body || {});
    const schema = z.object({
      isActive: z.boolean(),
    });
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid status payload' });
      return;
    }
    const updated = await db.promoters.toggleActive(id, parsed.data.isActive);
    if (!updated) {
      res.status(404).json({ error: 'Promoter not found' });
      return;
    }
    const list = await db.promoters.listAll();
    res.json({ promoter: updated, promoters: list });
  } catch {
    res.status(500).json({ error: 'Failed to update promoter status' });
  }
});

router.delete('/promoters/:id', requirePermission('promoters'), async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid promoter ID' });
      return;
    }
    const deleted = await db.promoters.delete(id);
    if (!deleted) {
      res.status(404).json({ error: 'Promoter not found' });
      return;
    }
    const list = await db.promoters.listAll();
    res.json({ deleted: true, promoters: list });
  } catch {
    res.status(500).json({ error: 'Failed to delete promoter' });
  }
});

router.get('/leaderboards', requirePermission('leaderboards'), async (req, res) => {
  try {
    const [allContests, allUsers] = await Promise.all([
      db.contests.findAll(),
      db.users.listAll(),
    ]);
    const sortedContests = [...allContests].sort((a, b) => a.entryFeeInr - b.entryFeeInr);
    const userById = new Map(allUsers.map((u) => [u._id, u]));

    const contestSummaries = await Promise.all(
      sortedContests.map(async (c) => {
        const levels = await Promise.all(
          [1, 2, 3, 4].map(async (lvl) => {
            const paid = await reconcileContestBatchesAndQualifiers(c._id, lvl);
            const batchSize = getBatchSizeForLevel(lvl);
            const totalParticipants = paid.length;
            const totalBatches = Math.max(1, Math.ceil(totalParticipants / batchSize));
            const completedBatches = Math.floor(totalParticipants / batchSize);
            const activeBatchFilledCount =
              totalParticipants === 0
                ? 0
                : totalParticipants % batchSize === 0
                ? batchSize
                : totalParticipants % batchSize;

            return {
              level: lvl,
              batchSize,
              totalParticipants,
              totalBatches,
              completedBatches,
              activeBatchNumber: totalBatches,
              activeBatchFilledCount,
            };
          })
        );

        const totalAllLevels = levels.reduce((sum, item) => sum + item.totalParticipants, 0);
        return {
          contest: {
            _id: c._id,
            title: c.title,
            subtitle: c.subtitle,
            subject: c.subject,
            entryFeeInr: c.entryFeeInr,
            prizePoolInr: c.prizePoolInr,
            questionCount: c.questionCount,
            durationMinutes: c.durationMinutes,
            status: c.status,
            startsAt: c.startsAt,
            liveExamAt: c.liveExamAt ?? null,
            liveExamNotice: c.liveExamNotice ?? '',
          },
          totalAllLevels,
          levels,
        };
      })
    );

    const requestedContestId =
      typeof req.query.contestId === 'string' && req.query.contestId.trim()
        ? req.query.contestId.trim()
        : sortedContests[0]?._id || '';
    const requestedLevelRaw =
      typeof req.query.level === 'string' ? parseInt(req.query.level, 10) : 1;
    const requestedLevel =
      Number.isFinite(requestedLevelRaw) && requestedLevelRaw >= 1 && requestedLevelRaw <= 4
        ? requestedLevelRaw
        : 1;
    const requestedBatchRaw =
      typeof req.query.batch === 'string' ? parseInt(req.query.batch, 10) : undefined;
    const requestedBatch =
      requestedBatchRaw && Number.isFinite(requestedBatchRaw) && requestedBatchRaw >= 1
        ? requestedBatchRaw
        : undefined;

    const activeContest =
      sortedContests.find((c) => c._id === requestedContestId) ?? sortedContests[0] ?? null;

    let selected: Record<string, unknown> | null = null;
    if (activeContest) {
      const payload = await buildContestBatchLeaderboardPayload({
        contest: activeContest,
        level: requestedLevel,
        requestedBatch,
      });

      const rankedEntries = [...payload.entries]
        .sort((a, b) => a.rank - b.rank || a.slotNumber - b.slotNumber)
        .map((entry) => {
          const u = userById.get(entry.userId);
          return {
            ...entry,
            userEmail: u?.email || '',
            userPhone: u?.phone || '',
            userState: u?.state || '',
          };
        });

      selected = {
        ...payload,
        entries: rankedEntries,
      };
    }

    res.json({
      contests: contestSummaries,
      selected,
    });
  } catch {
    res.status(500).json({ error: 'Failed to load admin leaderboards' });
  }
});

// Super-Admin Only: Role-Based Sub-Admin Management
router.get('/sub-admins', requireSuperAdmin, async (_req, res) => {
  try {
    const list = await db.subAdmins.listAll();
    res.json({ subAdmins: list });
  } catch {
    res.status(500).json({ error: 'Failed to load sub-admins' });
  }
});

router.post('/sub-admins', requireSuperAdmin, async (req: AuthenticatedRequest, res) => {
  try {
    const body = sanitizeInput(req.body || {});
    const schema = z.object({
      name: z.string().trim().min(2, 'Name must be at least 2 characters').max(80),
      email: z.string().trim().email('Valid email address is required').max(120),
      passcode: z.string().min(6, 'Passcode must be at least 6 characters').max(100),
      roleLabel: z.string().trim().min(2, 'Role label is required').max(60),
      permissions: z.array(z.string()).min(1, 'Select at least 1 permission'),
    });
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid sub-admin details' });
      return;
    }

    const cleanPerms = sanitizeAdminPermissions(parsed.data.permissions);
    if (cleanPerms.length === 0) {
      res.status(400).json({ error: 'Select at least one valid permission' });
      return;
    }

    const email = parsed.data.email.toLowerCase();
    const existing = await db.subAdmins.findByEmail(email);
    if (existing) {
      res.status(409).json({ error: 'A sub-admin with this email already exists' });
      return;
    }

    const passcodeHash = await bcrypt.hash(parsed.data.passcode, 10);
    const subAdmin = await db.subAdmins.create({
      name: parsed.data.name,
      email,
      passcodeHash,
      roleLabel: parsed.data.roleLabel,
      permissions: cleanPerms,
      addedBy: req.user?.email || 'super_admin',
    });
    const list = await db.subAdmins.listAll();
    res.status(201).json({ subAdmin, subAdmins: list });
  } catch {
    res.status(500).json({ error: 'Failed to create sub-admin' });
  }
});

router.patch('/sub-admins/:id', requireSuperAdmin, async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid sub-admin ID' });
      return;
    }
    const body = sanitizeInput(req.body || {});
    const schema = z.object({
      name: z.string().trim().min(2).max(80).optional(),
      roleLabel: z.string().trim().min(2).max(60).optional(),
      permissions: z.array(z.string()).min(1).optional(),
      isActive: z.boolean().optional(),
      newPasscode: z.string().min(6).max(100).optional(),
    });
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid update payload' });
      return;
    }

    const patch: Parameters<typeof db.subAdmins.update>[1] = {};
    if (parsed.data.name !== undefined) patch.name = parsed.data.name;
    if (parsed.data.roleLabel !== undefined) patch.roleLabel = parsed.data.roleLabel;
    if (parsed.data.isActive !== undefined) patch.isActive = parsed.data.isActive;
    if (parsed.data.permissions !== undefined) {
      const cleanPerms = sanitizeAdminPermissions(parsed.data.permissions);
      if (cleanPerms.length === 0) {
        res.status(400).json({ error: 'Select at least one valid permission' });
        return;
      }
      patch.permissions = cleanPerms;
    }
    if (parsed.data.newPasscode) {
      patch.passcodeHash = await bcrypt.hash(parsed.data.newPasscode, 10);
    }

    const updated = await db.subAdmins.update(id, patch);
    if (!updated) {
      res.status(404).json({ error: 'Sub-admin not found' });
      return;
    }
    const list = await db.subAdmins.listAll();
    res.json({ subAdmin: updated, subAdmins: list });
  } catch {
    res.status(500).json({ error: 'Failed to update sub-admin' });
  }
});

router.delete('/sub-admins/:id', requireSuperAdmin, async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid sub-admin ID' });
      return;
    }
    const deleted = await db.subAdmins.delete(id);
    if (!deleted) {
      res.status(404).json({ error: 'Sub-admin not found' });
      return;
    }
    const list = await db.subAdmins.listAll();
    res.json({ deleted: true, subAdmins: list });
  } catch {
    res.status(500).json({ error: 'Failed to delete sub-admin' });
  }
});

// Student Directory & Admin Password Reset
router.get('/users', requirePermission('students'), async (req, res) => {
  try {
    const rawSearch = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';
    const allUsers = await db.users.listAll();
    const students = allUsers.filter((u) => u.role !== 'admin');

    const matched = rawSearch
      ? students.filter((u) => {
          const idMatch = u._id === rawSearch;
          const nameMatch = u.name.toLowerCase().includes(rawSearch);
          const emailMatch = u.email.toLowerCase().includes(rawSearch);
          const phoneMatch = (u.phone || '').toLowerCase().includes(rawSearch);
          const refMatch = (u.referralCode || '').toLowerCase().includes(rawSearch);
          return idMatch || nameMatch || emailMatch || phoneMatch || refMatch;
        })
      : students;

    const sorted = [...matched].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );

    res.json({
      totalCount: students.length,
      users: sorted.slice(0, 100).map((u) => ({
        id: u._id,
        name: u.name,
        email: u.email,
        phone: u.phone || '',
        state: u.state || '',
        institution: u.institution || '',
        referralCode: u.referralCode || '',
        walletBalanceInr: Number(((u.walletBalancePaise ?? 0) / 100).toFixed(2)),
        bonusBalanceInr: Number(((u.bonusBalancePaise ?? 0) / 100).toFixed(2)),
        hasPassword: Boolean(u.passwordHash),
        createdAt: u.createdAt,
      })),
    });
  } catch {
    res.status(500).json({ error: 'Failed to load student accounts' });
  }
});

router.post('/users/:id/reset-password', requirePermission('students'), async (req, res) => {
  try {
    const targetId = String(req.params.id || '').trim();
    if (!targetId) {
      res.status(400).json({ error: 'Valid student ID is required' });
      return;
    }

    const body = sanitizeInput(req.body || {});
    const schema = z.object({
      newPassword: z
        .string()
        .min(6, 'Password must be at least 6 characters')
        .max(100, 'Password must be at most 100 characters'),
    });
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid password' });
      return;
    }

    const target = await db.users.findById(targetId);
    if (!target) {
      res.status(404).json({ error: 'Student account not found' });
      return;
    }
    if (target.role === 'admin') {
      res.status(403).json({ error: 'Administrator passwords cannot be changed from student manager' });
      return;
    }

    const passwordHash = await bcrypt.hash(parsed.data.newPassword, 10);
    const updated = await db.users.updatePasswordHash(target._id, passwordHash);
    if (!updated) {
      res.status(404).json({ error: 'Student account not found' });
      return;
    }

    res.json({
      updated: true,
      user: {
        id: updated._id,
        name: updated.name,
        email: updated.email,
        phone: updated.phone || '',
        hasPassword: true,
      },
    });
  } catch {
    res.status(500).json({ error: 'Failed to update student password' });
  }
});

router.delete('/users/:id', requireSuperAdmin, async (req, res) => {
  try {
    const targetId = String(req.params.id || '').trim();
    if (!targetId) {
      res.status(400).json({ error: 'Valid student ID is required' });
      return;
    }

    const target = await db.users.findById(targetId);
    if (!target) {
      res.status(404).json({ error: 'Student account not found' });
      return;
    }
    if (target.role === 'admin') {
      res.status(403).json({ error: 'Administrator accounts cannot be deleted from student manager' });
      return;
    }

    const result = await db.users.deleteById(target._id);
    if (!result.deleted) {
      res.status(404).json({ error: 'Student account not found' });
      return;
    }

    const subAdminsList = await db.subAdmins.listAll();
    res.json({
      deleted: true,
      deletedUserId: target._id,
      subAdmins: subAdminsList,
    });
  } catch {
    res.status(500).json({ error: 'Failed to delete student account' });
  }
});

router.post('/users/:id/make-subadmin', requireSuperAdmin, async (req: AuthenticatedRequest, res) => {
  try {
    const targetId = String(req.params.id || '').trim();
    if (!targetId) {
      res.status(400).json({ error: 'Valid user ID is required' });
      return;
    }

    const body = sanitizeInput(req.body || {});
    const schema = z.object({
      roleLabel: z.string().trim().min(2, 'Role title is required').max(60),
      permissions: z.array(z.string()).min(1, 'Select at least 1 permission'),
      passcode: z.string().max(100).optional(),
      useExistingPassword: z.boolean().optional(),
    });
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid sub-admin configuration' });
      return;
    }

    const cleanPerms = sanitizeAdminPermissions(parsed.data.permissions);
    if (cleanPerms.length === 0) {
      res.status(400).json({ error: 'Select at least one valid permission' });
      return;
    }

    const target = await db.users.findById(targetId);
    if (!target) {
      res.status(404).json({ error: 'User account not found' });
      return;
    }
    if (target.role === 'admin') {
      res.status(403).json({ error: 'This account is already an Administrator' });
      return;
    }

    const cleanEmail = target.email.trim().toLowerCase();
    const existingSa = await db.subAdmins.findByEmail(cleanEmail);
    if (existingSa) {
      res.status(409).json({ error: 'This user is already configured as a Sub-Admin. Edit their role in Sub-Admins.' });
      return;
    }

    let passcodeHash = '';
    if (parsed.data.useExistingPassword) {
      if (!target.passwordHash) {
        res.status(400).json({
          error: 'This user signed up via Google only and has no password. Enter a new Sub-Admin passcode (min 6 characters).',
        });
        return;
      }
      passcodeHash = target.passwordHash;
    } else {
      const rawPass = typeof parsed.data.passcode === 'string' ? parsed.data.passcode : '';
      if (rawPass.length < 6) {
        res.status(400).json({ error: 'Sub-Admin passcode must be at least 6 characters' });
        return;
      }
      passcodeHash = await bcrypt.hash(rawPass, 10);
    }

    const subAdmin = await db.subAdmins.create({
      name: target.name,
      email: cleanEmail,
      passcodeHash,
      roleLabel: parsed.data.roleLabel,
      permissions: cleanPerms,
      addedBy: req.user?.email || 'super_admin',
    });

    const list = await db.subAdmins.listAll();
    res.status(201).json({ subAdmin, subAdmins: list });
  } catch {
    res.status(500).json({ error: 'Failed to promote user to Sub-Admin' });
  }
});

export default router;
