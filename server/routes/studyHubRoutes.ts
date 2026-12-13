import crypto from 'crypto';
import { Router } from 'express';
import { and, desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { pgDb } from '../../src/db/index.ts';
import {
  mistakeBookmarks,
  scholarshipAlerts,
  schoolBatchMembers,
  schoolBatches,
  users,
} from '../../src/db/schema.ts';
import { db } from '../repositories/dataStore.js';
import type { IAttempt } from '../models/schemas.js';
import { AuthenticatedRequest, requireAuth, sanitizeInput } from '../middleware/auth.js';
import {
  compareAttemptRank,
  computeAwardInr,
  getBatchSizeForLevel,
  reconcileContestBatchesAndQualifiers,
  TOP_SHORTLIST_COUNT,
} from '../services/batchLeaderboardService.js';

const router = Router();

const DEFAULT_SCHOLARSHIP_ALERTS = [
  {
    title: 'NMMS — National Means-cum-Merit Scholarship (Class 8)',
    organizer: 'Ministry of Education, Govt. of India',
    eligibleClasses: 'Class 8 (Govt / Aided Schools)',
    benefitSummary: '₹12,000 / year (₹1,000/month) from Class 9 to Class 12',
    deadlineText: 'Aug – Nov (State-wise annually)',
    category: 'Government',
    applyUrl: 'https://scholarships.gov.in/',
    highlights: 'MAT + SAT exam pattern · Minimum 55% in Class 7 · Family income below ₹3.5 Lakh/year.',
    isActive: true,
  },
  {
    title: 'NSP Pre-Matric Scholarship Schemes (Class 5–10)',
    organizer: 'National Scholarship Portal (NSP)',
    eligibleClasses: 'Class 5 to Class 10',
    benefitSummary: 'Annual Tuition & Maintenance Allowance (₹3,500 – ₹7,000+)',
    deadlineText: 'Oct – Nov annually',
    category: 'Government',
    applyUrl: 'https://scholarships.gov.in/',
    highlights: 'OTR registration mandatory on NSP Portal · Direct Benefit Transfer (DBT) to Aadhaar-seeded bank account.',
    isActive: true,
  },
  {
    title: 'NSP Post-Matric Merit Scholarships (Class 11–12)',
    organizer: 'National Scholarship Portal (NSP)',
    eligibleClasses: 'Class 11 & Class 12',
    benefitSummary: 'Up to ₹10,000 – ₹15,000 / year academic grant',
    deadlineText: 'Nov – Dec annually',
    category: 'Government',
    applyUrl: 'https://scholarships.gov.in/',
    highlights: 'Covers Science, Commerce & Arts streams · Renewal supported based on annual promotion.',
    isActive: true,
  },
  {
    title: 'PM YASASVI Entrance & Merit Test (Class 9 & 11)',
    organizer: 'Ministry of Social Justice & Empowerment / NTA',
    eligibleClasses: 'Class 9 & Class 11',
    benefitSummary: 'Up to ₹75,000 (Class 9) & ₹1,25,000 (Class 11) per year',
    deadlineText: 'July – Sept annually',
    category: 'Merit Exam',
    applyUrl: 'https://yet.nta.ac.in/',
    highlights: 'Objective MCQ test on Maths, Science, Social Science & GK · OBC/EBC/DNT category top-school grant.',
    isActive: true,
  },
  {
    title: 'INSPIRE Awards — MANAK Science Innovation (Class 6–10)',
    organizer: 'Dept. of Science & Technology (DST) & NIF India',
    eligibleClasses: 'Class 6 to Class 10 (Age 10–15)',
    benefitSummary: '₹10,000 Innovation Award directly to student bank account',
    deadlineText: 'June – Sept annually',
    category: 'Government',
    applyUrl: 'https://www.inspireawards-dst.gov.in/',
    highlights: 'School nominates best original science/technology idea · National exhibition opportunities.',
    isActive: true,
  },
  {
    title: 'CBSE Merit Scholarship for Single Girl Child (Class 10→11/12)',
    organizer: 'Central Board of Secondary Education (CBSE)',
    eligibleClasses: 'Class 10 passed (studying Class 11–12)',
    benefitSummary: '₹500 / month (₹6,000/year) for 2 years',
    deadlineText: 'Oct – Nov annually',
    category: 'Merit Exam',
    applyUrl: 'https://www.cbse.gov.in/',
    highlights: '60%+ in CBSE Class 10 Board Exam · Single girl child of parents studying in CBSE affiliated schools.',
    isActive: true,
  },
  {
    title: 'SOF National Science & Mathematics Olympiads (NSO / IMO)',
    organizer: 'Science Olympiad Foundation (SOF)',
    eligibleClasses: 'Class 5 to Class 12',
    benefitSummary: 'Up to ₹50,000 Cash Awards + Gold Medals & Merit Certificates',
    deadlineText: 'Sept – Dec (Multiple Dates)',
    category: 'Olympiad',
    applyUrl: 'https://sofworld.org/',
    highlights: 'School-level & International Level 2 ranking · Strengthens NCERT & logical reasoning speed.',
    isActive: true,
  },
  {
    title: 'UP / Bihar / State Board Pre & Post-Matric Scholarships',
    organizer: 'State Social Welfare Departments (UP / Bihar / MH / RBSE)',
    eligibleClasses: 'Class 5 to Class 12',
    benefitSummary: 'Tuition reimbursement + Annual scholarship stipend',
    deadlineText: 'Aug – Dec annually',
    category: 'Government',
    applyUrl: 'https://scholarship.up.gov.in/',
    highlights: 'Apply via respective state portals (UP Scholarship, Medhasoft Bihar, MahaDBT, Shala Darpan).',
    isActive: true,
  },
];

let alertsSeeded = false;
async function ensureScholarshipAlertsSeeded(): Promise<void> {
  if (alertsSeeded) return;
  const existing = await pgDb.select({ id: scholarshipAlerts.id }).from(scholarshipAlerts).limit(1);
  if (existing.length === 0) {
    await pgDb.insert(scholarshipAlerts).values(DEFAULT_SCHOLARSHIP_ALERTS);
  }
  alertsSeeded = true;
}

export function buildCertificateCode(attempt: Pick<IAttempt, '_id' | 'mode' | 'userId' | 'startedAt'>): string {
  const sig = crypto
    .createHash('sha256')
    .update(`${attempt._id}:${attempt.userId}:${attempt.startedAt}:ibs-verified-cert-v1`)
    .digest('hex')
    .slice(0, 6)
    .toUpperCase();
  const prefix = attempt.mode === 'scholarship' ? 'SCH' : 'PRC';
  return `IBS-${prefix}-${attempt._id}-${sig}`;
}

async function buildCertificatePayload(attempt: IAttempt) {
  const user = await db.users.findById(attempt.userId);
  let rank: number | null = null;
  let scholarshipAwardInr = 0;

  if (attempt.mode === 'scholarship' && attempt.contestId) {
    const contest = await db.contests.findById(attempt.contestId);
    if (contest) {
      const level = attempt.level ?? 1;
      const batchSize = getBatchSizeForLevel(level);
      const allPaid = await reconcileContestBatchesAndQualifiers(contest._id, level);
      const batchNumber = attempt.batchNumber ?? 1;
      const sameBatch = allPaid.filter((a) => (a.batchNumber ?? 1) === batchNumber);
      const sorted = [...sameBatch].sort(compareAttemptRank);
      const idx = sorted.findIndex((s) => s._id === attempt._id);
      if (idx >= 0) {
        rank = idx + 1;
        const batchComplete = sameBatch.length >= batchSize;
        scholarshipAwardInr = computeAwardInr(contest, rank, batchComplete, level);
      }
    }
  }

  return {
    certCode: buildCertificateCode(attempt),
    attemptId: attempt._id,
    holderName: attempt.userName || user?.name || 'IBS Scholar',
    state: user?.state || 'India',
    institution: attempt.userInstitution || user?.institution || 'Independent Scholar',
    mode: attempt.mode,
    title: attempt.contestTitle || `${attempt.subject} Practice Assessment`,
    subject: attempt.subject,
    score: attempt.score,
    maxScore: attempt.maxScore,
    accuracy: attempt.accuracy,
    correctCount: attempt.correctCount,
    totalQuestions: Math.max(attempt.questionIds.length, attempt.correctCount + attempt.wrongCount + attempt.skippedCount),
    level: attempt.level ?? 1,
    batchNumber: attempt.batchNumber ?? 1,
    rank,
    scholarshipAwardInr,
    qualifiedNextLevel: Boolean(attempt.qualifiedNextLevel),
    issuedAt: attempt.submittedAt || attempt.startedAt,
  };
}

// 1. Public Certificate Verification Endpoint (QR scan opens /?cert=IBS-...)
router.get('/certificates/verify/:certCode', async (req, res) => {
  try {
    const raw = String(req.params.certCode || '').trim().toUpperCase();
    const match = /^IBS-(SCH|PRC)-(\d+)-([A-F0-9]{6})$/.exec(raw);
    if (!match) {
      res.status(404).json({ valid: false, error: 'Invalid certificate code format' });
      return;
    }

    const attemptId = match[2];
    const attempt = await db.attempts.findById(attemptId);
    if (!attempt || attempt.status !== 'submitted') {
      res.status(404).json({ valid: false, error: 'Certificate record not found' });
      return;
    }

    const expected = buildCertificateCode(attempt);
    if (expected !== raw) {
      res.status(404).json({ valid: false, error: 'Certificate verification signature mismatch' });
      return;
    }

    const certificate = await buildCertificatePayload(attempt);
    res.json({ valid: true, certificate });
  } catch {
    res.status(500).json({ valid: false, error: 'Failed to verify certificate' });
  }
});

// 1B. Authenticated User Certificate Fetch for a specific attempt
router.get('/certificates/attempt/:attemptId', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const attempt = await db.attempts.findById(req.params.attemptId);
    if (!attempt || attempt.status !== 'submitted') {
      res.status(404).json({ error: 'Submitted attempt not found' });
      return;
    }
    if (attempt.userId !== req.user!.userId && req.user!.role !== 'admin') {
      res.status(403).json({ error: 'Forbidden' });
      return;
    }
    const certificate = await buildCertificatePayload(attempt);
    res.json({ certificate });
  } catch {
    res.status(500).json({ error: 'Failed to generate certificate' });
  }
});

// 2. Digital Exam Admit Card / Hall Ticket for Paid Contest Participant
router.get('/admit-card/:contestId', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const contest = await db.contests.findById(req.params.contestId);
    if (!contest) {
      res.status(404).json({ error: 'Contest not found' });
      return;
    }

    const userId = req.user!.userId;
    const [user, entryState] = await Promise.all([
      db.users.findById(userId),
      db.payments.getUserContestEntryState(userId, contest._id),
    ]);

    if (!user) {
      res.status(404).json({ error: 'User account not found' });
      return;
    }

    if (entryState.paidCount === 0 && !entryState.canEnterExam && entryState.attemptsCompletedCount === 0) {
      res.status(403).json({ error: 'Exam Admit Card unlocks after your contest payment is verified.' });
      return;
    }

    const nextLevel = entryState.hasNextLevelUnlock ? entryState.nextLevelToUnlock : 1;
    const allPaidInLevel = await reconcileContestBatchesAndQualifiers(contest._id, nextLevel);
    const batchSize = getBatchSizeForLevel(nextLevel);
    const assignedBatch =
      entryState.latestSubmittedAttempt && (entryState.latestSubmittedAttempt.level ?? 1) === nextLevel
        ? entryState.latestSubmittedAttempt.batchNumber ?? 1
        : Math.max(1, Math.ceil((allPaidInLevel.length + 1) / batchSize));

    const padUser = user._id.padStart(4, '0');
    const padContest = contest._id.padStart(2, '0');
    const ticketNo = `IBS-${padContest}-L${nextLevel}-B${String(assignedBatch).padStart(2, '0')}-${padUser}`;

    res.json({
      admitCard: {
        ticketNo,
        candidateName: user.name,
        candidateEmail: user.email,
        state: user.state || 'All India',
        institution: user.institution || 'Independent Scholar',
        contestId: contest._id,
        contestTitle: contest.title,
        subject: contest.subject,
        entryFeeInr: contest.entryFeeInr,
        prizePoolInr: contest.prizePoolInr,
        level: nextLevel,
        batchNumber: assignedBatch,
        seatNumber: (allPaidInLevel.length % batchSize) + 1,
        durationMinutes: contest.durationMinutes,
        questionCount: contest.questionCount,
        liveExamAt: contest.liveExamAt || contest.startsAt || null,
        liveExamNotice:
          contest.liveExamNotice ||
          'Join Exam Hall 10 minutes before start time with front camera enabled.',
        paymentOrderId:
          entryState.activePaidPayment?.orderId ||
          (entryState.isPromoterAccess ? `PROMOTER-${padUser}` : `PAID-${padUser}`),
        issuedAt: entryState.activePaidPayment?.paidAt || new Date().toISOString(),
        statusLabel: entryState.canEnterExam ? 'EXAM HALL UNLOCKED' : 'COMPLETED / RECORD',
      },
    });
  } catch {
    res.status(500).json({ error: 'Failed to load exam admit card' });
  }
});

// 3. Mistake Notebook & Revision Vault (derived from real wrong answers + persistent status/notes)
router.get('/study/mistakes', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const userId = req.user!.userId;
    const [attempts, bookmarkRows] = await Promise.all([
      db.attempts.findByUser(userId),
      pgDb
        .select()
        .from(mistakeBookmarks)
        .where(eq(mistakeBookmarks.userId, userId)),
    ]);

    const bookmarkByQ = new Map(bookmarkRows.map((b) => [b.questionId, b]));
    const wrongMetaMap = new Map<
      string,
      {
        questionId: string;
        selectedOptionIndex: number | null;
        wrongCount: number;
        lastMissedAt: string;
        sourceTitle: string;
        subjectHint: string;
        topicHint: string;
      }
    >();

    for (const attempt of attempts) {
      if (attempt.status !== 'submitted' || !Array.isArray(attempt.answers)) continue;
      for (const ans of attempt.answers) {
        if (ans.isCorrect) continue;
        const existing = wrongMetaMap.get(ans.questionId);
        if (!existing) {
          wrongMetaMap.set(ans.questionId, {
            questionId: ans.questionId,
            selectedOptionIndex: ans.selectedOptionIndex,
            wrongCount: 1,
            lastMissedAt: attempt.submittedAt || attempt.startedAt,
            sourceTitle: attempt.contestTitle || `${attempt.subject} Practice`,
            subjectHint: ans.subject || attempt.subject,
            topicHint: ans.topic || 'General',
          });
        } else {
          existing.wrongCount += 1;
        }
      }
    }

    const qIds = Array.from(wrongMetaMap.keys());
    const dbQuestions = qIds.length > 0 ? await db.questions.findByIds(qIds) : [];
    const qById = new Map(dbQuestions.map((q) => [q._id, q]));

    const allItems = qIds
      .map((qid) => {
        const meta = wrongMetaMap.get(qid)!;
        const q = qById.get(qid);
        if (!q) return null;
        const bm = bookmarkByQ.get(qid);
        return {
          questionId: q._id,
          prompt: q.prompt,
          options: q.options,
          correctOptionIndex: q.correctOptionIndex,
          selectedOptionIndex: meta.selectedOptionIndex,
          explanation: q.explanation,
          subject: q.subject || meta.subjectHint,
          topic: q.topic || meta.topicHint,
          difficulty: q.difficulty,
          wrongCount: meta.wrongCount,
          lastMissedAt: meta.lastMissedAt,
          sourceTitle: meta.sourceTitle,
          status: bm?.status === 'mastered' ? ('mastered' as const) : ('active' as const),
          personalNote: bm?.personalNote || '',
        };
      })
      .filter((item): item is NonNullable<typeof item> => Boolean(item));

    const activeMistakes = allItems.filter((i) => i.status === 'active');
    const masteredMistakes = allItems.filter((i) => i.status === 'mastered');
    const subjects = Array.from(new Set(allItems.map((i) => i.subject)));

    res.json({
      activeMistakes,
      masteredMistakes,
      counts: {
        active: activeMistakes.length,
        mastered: masteredMistakes.length,
        total: allItems.length,
      },
      subjects,
    });
  } catch {
    res.status(500).json({ error: 'Failed to load mistake notebook' });
  }
});

const mistakeStatusSchema = z.object({
  status: z.enum(['active', 'mastered']).optional(),
  personalNote: z.string().trim().max(500).optional(),
});

router.post('/study/mistakes/:questionId', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const body = sanitizeInput(req.body);
    const parsed = mistakeStatusSchema.safeParse(body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid mistake update' });
      return;
    }

    const userId = req.user!.userId;
    const questionId = String(req.params.questionId || '').trim();
    if (!questionId) {
      res.status(400).json({ error: 'Question ID required' });
      return;
    }

    const entryKey = `${userId}::${questionId}`;
    const existingRows = await pgDb
      .select()
      .from(mistakeBookmarks)
      .where(eq(mistakeBookmarks.entryKey, entryKey))
      .limit(1);

    if (existingRows[0]) {
      const [updated] = await pgDb
        .update(mistakeBookmarks)
        .set({
          status: parsed.data.status ?? existingRows[0].status,
          personalNote:
            parsed.data.personalNote !== undefined
              ? parsed.data.personalNote
              : existingRows[0].personalNote,
          updatedAt: new Date(),
        })
        .where(eq(mistakeBookmarks.id, existingRows[0].id))
        .returning();
      res.json({ item: updated });
      return;
    }

    const [created] = await pgDb
      .insert(mistakeBookmarks)
      .values({
        userId,
        questionId,
        entryKey,
        status: parsed.data.status ?? 'active',
        personalNote: parsed.data.personalNote ?? '',
      })
      .returning();

    res.status(201).json({ item: created });
  } catch {
    res.status(500).json({ error: 'Failed to update mistake notebook entry' });
  }
});

// 4. Verified Scholarship Winners Wall (Public)
router.get('/winners/wall', async (_req, res) => {
  try {
    const [contests, allUsers, submittedAttempts] = await Promise.all([
      db.contests.findAll(),
      db.users.listAll(),
      db.attempts.findAllSubmitted(),
    ]);

    const userMap = new Map(allUsers.map((u) => [u._id, u]));
    const scholarshipAttempts = submittedAttempts.filter((a) => a.mode === 'scholarship');

    const wallEntries: Array<{
      attemptId: string;
      certCode: string;
      userName: string;
      state: string;
      institution: string;
      contestId: string;
      contestTitle: string;
      entryFeeInr: number;
      level: number;
      batchNumber: number;
      batchFilled: number;
      batchSize: number;
      batchComplete: boolean;
      rank: number;
      score: number;
      maxScore: number;
      accuracy: number;
      qualifiedNextLevel: boolean;
      scholarshipAwardInr: number;
      submittedAt: string;
    }> = [];

    for (const contest of contests) {
      for (const level of [4, 3, 2, 1]) {
        const paidInLevel = await reconcileContestBatchesAndQualifiers(contest._id, level);
        if (paidInLevel.length === 0) continue;

        const batchSize = getBatchSizeForLevel(level);
        const byBatch = new Map<number, IAttempt[]>();
        for (const a of paidInLevel) {
          const b = a.batchNumber ?? 1;
          const arr = byBatch.get(b) || [];
          arr.push(a);
          byBatch.set(b, arr);
        }

        for (const [batchNum, group] of byBatch.entries()) {
          const sorted = [...group].sort(compareAttemptRank);
          const batchComplete = group.length >= batchSize;
          const topSlice = sorted.slice(0, Math.min(TOP_SHORTLIST_COUNT, sorted.length));

          topSlice.forEach((a, idx) => {
            const rank = idx + 1;
            const award = computeAwardInr(contest, rank, batchComplete, level);
            const u = userMap.get(a.userId);
            wallEntries.push({
              attemptId: a._id,
              certCode: buildCertificateCode(a),
              userName: a.userName || u?.name || 'IBS Scholar',
              state: u?.state || 'India',
              institution: a.userInstitution || u?.institution || 'Independent Scholar',
              contestId: contest._id,
              contestTitle: contest.title,
              entryFeeInr: contest.entryFeeInr,
              level,
              batchNumber: batchNum,
              batchFilled: group.length,
              batchSize,
              batchComplete,
              rank,
              score: a.score,
              maxScore: a.maxScore,
              accuracy: a.accuracy,
              qualifiedNextLevel: Boolean(a.qualifiedNextLevel),
              scholarshipAwardInr: award,
              submittedAt: a.submittedAt || a.startedAt,
            });
          });
        }
      }
    }

    wallEntries.sort((a, b) => {
      if (b.scholarshipAwardInr !== a.scholarshipAwardInr) return b.scholarshipAwardInr - a.scholarshipAwardInr;
      if (b.level !== a.level) return b.level - a.level;
      if (Number(b.qualifiedNextLevel) !== Number(a.qualifiedNextLevel)) {
        return Number(b.qualifiedNextLevel) - Number(a.qualifiedNextLevel);
      }
      if (a.rank !== b.rank) return a.rank - b.rank;
      return b.score - a.score;
    });

    const totalPrizePoolInr = contests.reduce((s, c) => s + c.prizePoolInr, 0);

    res.json({
      winners: wallEntries.slice(0, 30),
      summary: {
        totalWinnersShown: Math.min(30, wallEntries.length),
        totalQualifiedCount: wallEntries.filter((w) => w.qualifiedNextLevel || w.scholarshipAwardInr > 0).length,
        totalScholarshipAttempts: scholarshipAttempts.length,
        totalPrizePoolInr,
      },
    });
  } catch {
    res.status(500).json({ error: 'Failed to load verified winners wall' });
  }
});

// 5. School / Coaching Teacher Batch Mode
const createBatchSchema = z.object({
  schoolName: z.string().trim().min(2).max(120),
  teacherName: z.string().trim().min(2).max(80),
  classRange: z.string().trim().min(2).max(40).default('Class 5–12'),
  subjectFocus: z.string().trim().min(2).max(80).default('All Subjects'),
  cityState: z.string().trim().max(80).default(''),
});

router.post('/school-batches', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const body = sanitizeInput(req.body);
    const parsed = createBatchSchema.safeParse(body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid school batch details' });
      return;
    }

    const numericUserId = Number(req.user!.userId);
    if (!Number.isInteger(numericUserId) || numericUserId <= 0) {
      res.status(400).json({ error: 'Invalid user account' });
      return;
    }

    let batchCode = '';
    for (let i = 0; i < 6; i++) {
      const candidate = `SCH-${crypto.randomBytes(2).toString('hex').toUpperCase()}${Math.floor(10 + Math.random() * 89)}`;
      const exists = await pgDb
        .select({ id: schoolBatches.id })
        .from(schoolBatches)
        .where(eq(schoolBatches.batchCode, candidate))
        .limit(1);
      if (exists.length === 0) {
        batchCode = candidate;
        break;
      }
    }
    if (!batchCode) {
      batchCode = `SCH-${Date.now().toString().slice(-6)}`;
    }

    const [batch] = await pgDb
      .insert(schoolBatches)
      .values({
        batchCode,
        schoolName: parsed.data.schoolName,
        teacherName: parsed.data.teacherName,
        teacherUserId: numericUserId,
        classRange: parsed.data.classRange,
        subjectFocus: parsed.data.subjectFocus,
        cityState: parsed.data.cityState,
      })
      .returning();

    res.status(201).json({ batch });
  } catch {
    res.status(500).json({ error: 'Failed to create school batch' });
  }
});

const joinBatchSchema = z.object({
  batchCode: z.string().trim().min(4).max(24),
  classLabel: z.string().trim().min(2).max(30).default('Class 8'),
});

router.post('/school-batches/join', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const body = sanitizeInput(req.body);
    const parsed = joinBatchSchema.safeParse(body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid batch code' });
      return;
    }

    const normalizedCode = parsed.data.batchCode.toUpperCase();
    const batchRows = await pgDb
      .select()
      .from(schoolBatches)
      .where(eq(schoolBatches.batchCode, normalizedCode))
      .limit(1);

    const batch = batchRows[0];
    if (!batch) {
      res.status(404).json({ error: `School batch code "${normalizedCode}" not found.` });
      return;
    }

    const numericUserId = Number(req.user!.userId);
    const user = await db.users.findById(req.user!.userId);
    const studentName = user?.name || req.user!.name || 'Student';
    const memberKey = `${batch.id}::${numericUserId}`;

    const existingMember = await pgDb
      .select()
      .from(schoolBatchMembers)
      .where(eq(schoolBatchMembers.memberKey, memberKey))
      .limit(1);

    if (existingMember[0]) {
      await pgDb
        .update(schoolBatchMembers)
        .set({ classLabel: parsed.data.classLabel, studentName })
        .where(eq(schoolBatchMembers.id, existingMember[0].id));
    } else {
      await pgDb.insert(schoolBatchMembers).values({
        batchId: batch.id,
        userId: numericUserId,
        studentName,
        classLabel: parsed.data.classLabel,
        memberKey,
      });
    }

    res.json({ joined: true, batch });
  } catch {
    res.status(500).json({ error: 'Failed to join school batch' });
  }
});

router.get('/school-batches/my', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const numericUserId = Number(req.user!.userId);
    const [createdBatches, myMemberships, allUsers, allAttempts] = await Promise.all([
      pgDb
        .select()
        .from(schoolBatches)
        .where(eq(schoolBatches.teacherUserId, numericUserId))
        .orderBy(desc(schoolBatches.id)),
      pgDb
        .select()
        .from(schoolBatchMembers)
        .where(eq(schoolBatchMembers.userId, numericUserId))
        .orderBy(desc(schoolBatchMembers.id)),
      db.users.listAll(),
      db.attempts.findAllSubmitted(),
    ]);

    const userById = new Map(allUsers.map((u) => [Number(u._id), u]));
    const attemptsByUserId = new Map<string, IAttempt[]>();
    for (const a of allAttempts) {
      const arr = attemptsByUserId.get(a.userId) || [];
      arr.push(a);
      attemptsByUserId.set(a.userId, arr);
    }

    const buildRoster = async (batchId: number) => {
      const members = await pgDb
        .select()
        .from(schoolBatchMembers)
        .where(eq(schoolBatchMembers.batchId, batchId));

      return members
        .map((m) => {
          const u = userById.get(m.userId);
          const uidStr = String(m.userId);
          const userAttempts = attemptsByUserId.get(uidStr) || [];
          const avgAccuracy =
            userAttempts.length > 0
              ? Math.round(userAttempts.reduce((s, a) => s + a.accuracy, 0) / userAttempts.length)
              : 0;
          const totalCorrect = userAttempts.reduce((s, a) => s + a.correctCount, 0);
          return {
            memberId: m.id,
            userId: m.userId,
            studentName: u?.name || m.studentName,
            state: u?.state || 'India',
            classLabel: m.classLabel,
            xp: u?.xp ?? 0,
            attemptsCount: userAttempts.length,
            avgAccuracy,
            totalCorrect,
            joinedAt: m.joinedAt instanceof Date ? m.joinedAt.toISOString() : String(m.joinedAt),
          };
        })
        .sort((a, b) => b.xp - a.xp || b.avgAccuracy - a.avgAccuracy);
    };

    const teachingBatches = await Promise.all(
      createdBatches.map(async (b) => {
        const roster = await buildRoster(b.id);
        return {
          ...b,
          createdAt: b.createdAt instanceof Date ? b.createdAt.toISOString() : String(b.createdAt),
          membersCount: roster.length,
          roster,
        };
      })
    );

    const joinedBatchIds = Array.from(new Set(myMemberships.map((m) => m.batchId)));
    const allBatchesList =
      joinedBatchIds.length > 0 ? await pgDb.select().from(schoolBatches) : [];
    const batchById = new Map(allBatchesList.map((b) => [b.id, b]));

    const joinedBatches = await Promise.all(
      myMemberships
        .map((m) => {
          const b = batchById.get(m.batchId);
          return b ? { membership: m, batch: b } : null;
        })
        .filter((x): x is NonNullable<typeof x> => Boolean(x))
        .map(async ({ membership, batch }) => {
          const roster = await buildRoster(batch.id);
          return {
            ...batch,
            createdAt: batch.createdAt instanceof Date ? batch.createdAt.toISOString() : String(batch.createdAt),
            myClassLabel: membership.classLabel,
            membersCount: roster.length,
            roster,
          };
        })
    );

    res.json({ teachingBatches, joinedBatches });
  } catch {
    res.status(500).json({ error: 'Failed to load school batches' });
  }
});

// 6. Free All-India Scholarship & Exam Alerts Directory (Public)
router.get('/scholarship-alerts', async (req, res) => {
  try {
    await ensureScholarshipAlertsSeeded();
    const category = typeof req.query.category === 'string' ? req.query.category.trim() : '';
    const rows = await pgDb
      .select()
      .from(scholarshipAlerts)
      .where(
        category && category !== 'All'
          ? and(eq(scholarshipAlerts.isActive, true), eq(scholarshipAlerts.category, category))
          : eq(scholarshipAlerts.isActive, true)
      )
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

export default router;
