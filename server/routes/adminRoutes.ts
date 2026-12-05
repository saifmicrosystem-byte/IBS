import { Router } from 'express';
import { z } from 'zod';
import { db } from '../repositories/dataStore.js';
import { AuthenticatedRequest, requireAdmin, requireAuth, sanitizeInput } from '../middleware/auth.js';
import { realtimeHub } from '../services/realtimeService.js';
import {
  getTtsCacheStats,
  isGeminiConfigured,
  normalizeLangCode,
  pregenerateQuestionVoices,
} from '../services/geminiLangService.js';
import {
  adminGrantManualReward,
  approveWithdrawalRequest,
  distributeReferralRewardsForPayment,
  getAdminReferralOverview,
  listAllWithdrawals,
  rejectWithdrawalRequest,
  updateReferralSettings,
} from '../services/referralService.js';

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
  status: z.enum(['upcoming', 'live', 'completed']).default('live'),
});

router.get('/overview', async (_req, res) => {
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

router.get('/questions', async (req, res) => {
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

router.post('/questions', async (req: AuthenticatedRequest, res) => {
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

router.post('/questions/bulk', async (req: AuthenticatedRequest, res) => {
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

router.patch('/questions/:id', async (req, res) => {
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

router.delete('/questions/:id', async (req, res) => {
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

router.get('/contests', async (_req, res) => {
  try {
    const contests = await db.contests.findAll();
    res.json({ contests });
  } catch {
    res.status(500).json({ error: 'Failed to fetch contests' });
  }
});

router.post('/contests', async (req, res) => {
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

router.patch('/contests/:id', async (req, res) => {
  try {
    const body = sanitizeInput(req.body);
    const parsed = contestSchema.partial().safeParse(body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid contest update' });
      return;
    }
    const updated = await db.contests.update(req.params.id, parsed.data);
    if (!updated) {
      res.status(404).json({ error: 'Contest not found' });
      return;
    }
    res.json({ contest: updated });
  } catch {
    res.status(500).json({ error: 'Failed to update contest' });
  }
});

router.delete('/contests/:id', async (req, res) => {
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

router.get('/payments', async (_req, res) => {
  try {
    const [allPayments, settings] = await Promise.all([
      db.payments.listAll(),
      db.paymentSettings.getOrCreate(),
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
    res.json({ payments: sorted, settings });
  } catch {
    res.status(500).json({ error: 'Failed to load payment ledger' });
  }
});

router.put('/payment-settings', async (req, res) => {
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

router.post('/payments/:id/approve', async (req: AuthenticatedRequest, res) => {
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

    const alreadyPaid = await db.payments.findPaidRegistration(existing.userId, existing.contestId);
    if (alreadyPaid) {
      res.status(409).json({ error: 'User already has an approved seat for this contest' });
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
    await distributeReferralRewardsForPayment({
      userId: updated.userId,
      contestId: updated.contestId,
      contestTitle: updated.contestTitle,
      orderId: updated.orderId,
      amountInr: updated.amountInr,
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

router.post('/payments/:id/reject', async (req: AuthenticatedRequest, res) => {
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

router.get('/tts-cache/stats', async (_req, res) => {
  try {
    const stats = await getTtsCacheStats();
    res.json(stats);
  } catch {
    res.status(500).json({ error: 'Failed to load TTS cache statistics' });
  }
});

router.post('/tts-cache/pregenerate', async (req, res) => {
  try {
    const body = sanitizeInput(req.body || {});
    const schema = z.object({
      contestId: z.string().trim().min(1),
      lang: z.enum(['en', 'hi', 'bn', 'as', 'or', 'ta', 'te']).default('hi'),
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
router.get('/referrals', async (_req, res) => {
  try {
    const overview = await getAdminReferralOverview();
    res.json(overview);
  } catch {
    res.status(500).json({ error: 'Failed to load referral & rank overview' });
  }
});

router.put('/referrals/settings', async (req, res) => {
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
    const settingsSchema = z.object({
      enabled: z.boolean(),
      maxLevels: z.number().int().min(1).max(50),
      levelPercents: z.array(z.number().min(0).max(50)).min(1).max(50),
      rankRewardsEnabled: z.boolean(),
      rankTiers: z.array(rankTierSchema).max(50),
    });

    const parsed = settingsSchema.safeParse(body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid referral settings' });
      return;
    }

    const updated = await updateReferralSettings(parsed.data);
    res.json({ settings: updated });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to update referral settings' });
  }
});

router.post('/referrals/manual-reward', async (req, res) => {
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
router.get('/withdrawals', async (_req, res) => {
  try {
    const withdrawals = await listAllWithdrawals();
    res.json({ withdrawals });
  } catch {
    res.status(500).json({ error: 'Failed to load withdrawal requests' });
  }
});

router.post('/withdrawals/:id/approve', async (req: AuthenticatedRequest, res) => {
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

router.post('/withdrawals/:id/reject', async (req: AuthenticatedRequest, res) => {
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

export default router;
