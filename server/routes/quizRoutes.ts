import { Router } from 'express';
import { z } from 'zod';
import { db } from '../repositories/dataStore.js';
import { AuthenticatedRequest, optionalAuth, requireAuth, sanitizeInput } from '../middleware/auth.js';
import { realtimeHub } from '../services/realtimeService.js';
import {
  getLastTtsError,
  hasInstantQuestionTranslation,
  normalizeLangCode,
  synthesizeMaleAnchorSpeech,
  translateQuestionsBatch,
} from '../services/geminiLangService.js';
import {
  buildOverallBatchLeaderboardPayload,
  compareAttemptRank,
  computeAwardInr,
  getBatchSizeForLevel,
  reconcileContestBatchesAndQualifiers,
  TOP_SHORTLIST_COUNT,
} from '../services/batchLeaderboardService.js';
import { getOrPopulateAcademicQuestions } from '../services/academicQuestionService.js';
import type { AcademicBoardId, AcademicClassLevel } from '../../src/lib/academicCatalog.js';

const router = Router();

const langSchema = z.enum(['en', 'hi', 'bn', 'as', 'or', 'ta', 'te', 'sat']).optional().default('hi');

const academicFilterSchema = z.object({
  classLevel: z.number().int().min(5).max(12),
  board: z.enum(['NCERT', 'CBSE', 'ICSE_ISC', 'STATE_BOARD']),
  subject: z.string().trim().min(1).max(120),
});

const practiceStartSchema = z.object({
  subject: z.string().trim().default('all'),
  difficulty: z.string().trim().default('all'),
  count: z.number().int().min(3).max(50).default(15),
  excludeIds: z.array(z.string()).max(200).optional(),
  lang: langSchema,
  academic: academicFilterSchema.optional(),
});

const answerInputSchema = z.object({
  questionId: z.string().min(1),
  selectedOptionIndex: z.number().int().min(0).max(3).nullable(),
  timeSpentSec: z.number().min(0).max(3600).default(15),
});

const practiceSubmitSchema = z.object({
  subject: z.string().trim().default('Mixed Practice'),
  answers: z.array(answerInputSchema).min(1),
  totalTimeSec: z.number().min(1).max(7200).default(60),
  lang: langSchema,
});

const checkQuestionSchema = z.object({
  questionId: z.string().min(1),
  selectedOptionIndex: z.number().int().min(0).max(3).nullable().optional(),
  lang: langSchema,
});

// Public / Free Practice Mode (supports Unlimited batched questions)
router.post('/practice/start', async (req, res) => {
  try {
    const body = sanitizeInput(req.body);
    const parsed = practiceStartSchema.safeParse(body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid practice parameters' });
      return;
    }

    let pool;
    let resolvedSubject = parsed.data.subject;
    if (parsed.data.academic) {
      const academicRes = await getOrPopulateAcademicQuestions({
        classLevel: parsed.data.academic.classLevel as AcademicClassLevel,
        board: parsed.data.academic.board as AcademicBoardId,
        subject: parsed.data.academic.subject,
        difficulty: parsed.data.difficulty,
        neededCount: parsed.data.count,
        excludeIds: parsed.data.excludeIds,
      });
      pool = academicRes.pool;
      resolvedSubject = academicRes.subjectKey;
    } else {
      pool = await db.questions.find({
        subject: parsed.data.subject,
        difficulty: parsed.data.difficulty,
        mode: 'practice',
      });
    }

    const excludeList = parsed.data.excludeIds ?? [];
    const excludeSet = new Set(excludeList);
    const unseen = pool.filter((q) => !excludeSet.has(q._id)).sort(() => Math.random() - 0.5);

    let selected = unseen.slice(0, parsed.data.count);
    if (selected.length < parsed.data.count && pool.length > 0) {
      const recentTail = new Set(excludeList.slice(-Math.min(5, Math.max(0, pool.length - 1))));
      const pickedIds = new Set(selected.map((q) => q._id));
      const refillPool = pool
        .filter((q) => !pickedIds.has(q._id) && !recentTail.has(q._id))
        .sort(() => Math.random() - 0.5);
      selected = [...selected, ...refillPool].slice(0, parsed.data.count);
      if (selected.length < parsed.data.count) {
        const remaining = pool.filter((q) => !selected.some((s) => s._id === q._id)).sort(() => Math.random() - 0.5);
        selected = [...selected, ...remaining].slice(0, parsed.data.count);
      }
    }

    const sanitizedBase = selected.map((q) => ({
      _id: q._id,
      prompt: q.prompt,
      options: q.options,
      subject: q.subject,
      topic: q.topic,
      difficulty: q.difficulty,
      marks: q.marks,
      negativeMarks: 0, // Practice mode has zero negative penalty
    }));

    const sanitized = await translateQuestionsBatch(sanitizedBase, parsed.data.lang);

    // If general practice (not a specific Academic syllabus) has items that failed translation due to API quota,
    // replace any untranslated items with questions that DO have verified translations for parsed.data.lang
    let finalQuestions = sanitized;
    if (!parsed.data.academic) {
      const targetIsEn = parsed.data.lang === 'en';
      const matchesTargetScript = (q: { prompt: string }) =>
        targetIsEn ? !/[\u0900-\u0DFF]/.test(q.prompt) : /[\u0900-\u0DFF]/.test(q.prompt);

      const mismatchedCount = sanitized.filter((q) => !matchesTargetScript(q)).length;
      if (mismatchedCount > 0) {
        const instantCandidates = pool.filter(
          (q) =>
            hasInstantQuestionTranslation(q.prompt, parsed.data.lang) &&
            !selected.some((s) => s._id === q._id)
        );
        if (instantCandidates.length > 0) {
          const fallbackPool = await translateQuestionsBatch(
            instantCandidates
              .sort(() => Math.random() - 0.5)
              .slice(0, mismatchedCount)
              .map((q) => ({
                _id: q._id,
                prompt: q.prompt,
                options: q.options,
                subject: q.subject,
                topic: q.topic,
                difficulty: q.difficulty,
                marks: q.marks,
                negativeMarks: 0,
              })),
            parsed.data.lang,
            { skipRemoteLlm: true }
          );
          let fbIdx = 0;
          finalQuestions = sanitized.map((q) => {
            if (matchesTargetScript(q)) return q;
            const replacement = fallbackPool[fbIdx++];
            return replacement ?? q;
          });
        }
      }
    }

    res.json({
      questions: finalQuestions,
      totalAvailable: pool.length,
      subjectKey: resolvedSubject,
      lang: parsed.data.lang,
    });
  } catch {
    res.status(500).json({ error: 'Failed to generate practice quiz' });
  }
});

router.post('/practice/check-question', async (req, res) => {
  try {
    const body = sanitizeInput(req.body);
    const parsed = checkQuestionSchema.safeParse(body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid check request' });
      return;
    }
    const questions = await db.questions.findByIds([parsed.data.questionId]);
    const q = questions[0];
    if (!q) {
      res.status(404).json({ error: 'Question not found' });
      return;
    }
    const selected = parsed.data.selectedOptionIndex ?? null;
    const isCorrect = selected !== null && selected === q.correctOptionIndex;
    const [localized] = await translateQuestionsBatch([q], parsed.data.lang, { skipRemoteLlm: true });
    res.json({
      questionId: q._id,
      isCorrect,
      correctOptionIndex: q.correctOptionIndex,
      explanation: localized?.explanation ?? q.explanation,
    });
  } catch {
    res.status(500).json({ error: 'Failed to verify answer' });
  }
});

router.post('/practice/submit', optionalAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const body = sanitizeInput(req.body);
    const parsed = practiceSubmitSchema.safeParse(body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid practice submission payload' });
      return;
    }

    const questionIds = parsed.data.answers.map((a) => a.questionId);
    const dbQuestions = await db.questions.findByIds(questionIds);
    const qMap = new Map(dbQuestions.map((q) => [q._id, q]));

    let score = 0;
    let maxScore = 0;
    let correctCount = 0;
    let wrongCount = 0;
    let skippedCount = 0;

    const evaluated = parsed.data.answers.map((ans) => {
      const q = qMap.get(ans.questionId);
      if (!q) {
        return {
          questionId: ans.questionId,
          selectedOptionIndex: ans.selectedOptionIndex,
          correctOptionIndex: 0,
          isCorrect: false,
          marksAwarded: 0,
          timeSpentSec: ans.timeSpentSec,
          subject: parsed.data.subject,
          topic: 'General',
          explanation: '',
          prompt: '',
          options: [],
        };
      }
      maxScore += q.marks;
      const isSkipped = ans.selectedOptionIndex === null;
      const isCorrect = !isSkipped && ans.selectedOptionIndex === q.correctOptionIndex;
      let marksAwarded = 0;
      if (isSkipped) {
        skippedCount += 1;
      } else if (isCorrect) {
        correctCount += 1;
        marksAwarded = q.marks;
        score += q.marks;
      } else {
        wrongCount += 1;
      }

      return {
        questionId: q._id,
        selectedOptionIndex: ans.selectedOptionIndex,
        correctOptionIndex: q.correctOptionIndex,
        isCorrect,
        marksAwarded,
        timeSpentSec: ans.timeSpentSec,
        subject: q.subject,
        topic: q.topic,
        explanation: q.explanation,
        prompt: q.prompt,
        options: q.options,
      };
    });

    const totalAnswered = correctCount + wrongCount;
    const accuracy = totalAnswered > 0 ? Math.round((correctCount / evaluated.length) * 100) : 0;

    let savedAttemptId: string | null = null;
    let xpEarned = correctCount * 25 + 15;

    if (req.user) {
      const user = await db.users.findById(req.user.userId);
      const attempt = await db.attempts.create({
        userId: req.user.userId,
        userName: user?.name || req.user.name,
        userInstitution: user?.institution || '',
        mode: 'practice',
        subject: parsed.data.subject,
        questionIds,
        answers: evaluated.map(({ explanation: _e, prompt: _p, options: _o, ...rest }) => rest),
        score,
        maxScore,
        accuracy,
        correctCount,
        wrongCount,
        skippedCount,
        timeTakenSec: parsed.data.totalTimeSec,
        status: 'submitted',
        startedAt: new Date(Date.now() - parsed.data.totalTimeSec * 1000).toISOString(),
        submittedAt: new Date().toISOString(),
      });
      savedAttemptId = attempt._id;
      await db.users.incrementXp(req.user.userId, xpEarned);
      realtimeHub.broadcast('analytics:updated', { userId: req.user.userId, mode: 'practice' });
    }

    const localizedBreakdown = await translateQuestionsBatch(evaluated, parsed.data.lang);

    res.json({
      attemptId: savedAttemptId,
      score,
      maxScore,
      accuracy,
      correctCount,
      wrongCount,
      skippedCount,
      timeTakenSec: parsed.data.totalTimeSec,
      xpEarned: req.user ? xpEarned : 0,
      breakdown: localizedBreakdown,
    });
  } catch {
    res.status(500).json({ error: 'Failed to grade practice session' });
  }
});

function getExamActorId(req: AuthenticatedRequest): string {
  if (req.user) return req.user.userId;
  const raw = typeof req.headers['x-preview-id'] === 'string' ? req.headers['x-preview-id'] : '';
  const safe = raw.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 40);
  return `guest-${safe || 'preview'}`;
}

// Scholarship Exam Engine (Strictly Gated by Admin-Approved Payment)
router.post('/exams/:contestId/start', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const contest = await db.contests.findById(req.params.contestId);
    if (!contest) {
      res.status(404).json({ error: 'Scholarship contest not found' });
      return;
    }

    const actorUserId = req.user!.userId;
    let entryState = await db.payments.getUserContestEntryState(actorUserId, contest._id);
    if (!entryState.canEnterExam) {
      res.status(403).json({
        error: 'Your payment is not approved yet or your previous entry is finished. Complete a new payment to participate again.',
      });
      return;
    }

    const userAttempts = await db.attempts.findUserContestAttempts(actorUserId, contest._id);
    const inProgressAttempt = entryState.inProgressAttempt;
    const submittedAttempts = userAttempts.filter((a) => a.status === 'submitted');

    let targetLevel = 1;
    let questions: Awaited<ReturnType<typeof db.questions.findByIds>> = [];
    let questionIds: string[] = [];

    if (inProgressAttempt) {
      targetLevel = inProgressAttempt.level ?? 1;
      const resumed = await db.questions.findByIds(inProgressAttempt.questionIds);
      const resumedById = new Map(resumed.map((q) => [q._id, q]));
      questions = inProgressAttempt.questionIds
        .map((id) => resumedById.get(id))
        .filter((q): q is NonNullable<typeof q> => Boolean(q));
      questionIds = questions.map((q) => q._id);
    } else {
      const latestSubmitted = entryState.latestSubmittedAttempt;
      if (latestSubmitted) {
        await reconcileContestBatchesAndQualifiers(contest._id, latestSubmitted.level ?? 1);
        entryState = await db.payments.getUserContestEntryState(actorUserId, contest._id);
      }

      if (entryState.hasNextLevelUnlock) {
        targetLevel = entryState.nextLevelToUnlock;
      } else if (entryState.unusedPaidTickets > 0 || entryState.isPromoterAccess) {
        targetLevel = 1;
      } else {
        res.status(403).json({
          error: 'No active paid entry remaining. Complete a new payment to enter this contest again.',
        });
        return;
      }

      const targetCount = Math.max(1, Math.min(50, contest.questionCount || 5));
      const seenQuestionIds = new Set(submittedAttempts.flatMap((a) => a.questionIds));

      const uniqueBankIds = Array.from(new Set(contest.questionIds));
      let pool = await db.questions.findByIds(uniqueBankIds);
      if (pool.length < targetCount) {
        const fallbackPool = await db.questions.find({
          subject: contest.subject === 'All Subjects' ? 'all' : contest.subject,
          mode: 'scholarship',
        });
        const mergedMap = new Map(pool.map((q) => [q._id, q]));
        for (const fq of fallbackPool) {
          if (!mergedMap.has(fq._id)) mergedMap.set(fq._id, fq);
        }
        pool = Array.from(mergedMap.values());
      }

      const unseen = pool.filter((q) => !seenQuestionIds.has(q._id)).sort(() => Math.random() - 0.5);
      questions = unseen.slice(0, targetCount);
      if (questions.length < targetCount) {
        const pickedIds = new Set(questions.map((q) => q._id));
        const refill = pool.filter((q) => !pickedIds.has(q._id)).sort(() => Math.random() - 0.5);
        questions = [...questions, ...refill].slice(0, targetCount);
      }
      questionIds = questions.map((q) => q._id);
    }

    let attempt = inProgressAttempt;
    if (!attempt) {
      const user = req.user ? await db.users.findById(req.user.userId) : null;
      attempt = await db.attempts.create({
        userId: actorUserId,
        userName: user?.name || req.user?.name || 'Scholar',
        userInstitution: user?.institution || '',
        mode: 'scholarship',
        contestId: contest._id,
        contestTitle: contest.title,
        subject: contest.subject,
        questionIds,
        answers: [],
        score: 0,
        maxScore: questions.length * contest.marksPerQuestion,
        accuracy: 0,
        correctCount: 0,
        wrongCount: 0,
        skippedCount: 0,
        timeTakenSec: 0,
        timeTakenMs: 0,
        level: targetLevel,
        batchNumber: 1,
        qualifiedNextLevel: false,
        status: 'in_progress',
        startedAt: new Date().toISOString(),
      });
    }

    const body = sanitizeInput(req.body || {});
    const targetLang = normalizeLangCode((body as { lang?: unknown })?.lang);

    // Never expose correctOptionIndex or explanation during an active scholarship exam
    const examQuestionsBase = questions.map((q) => ({
      _id: q._id,
      prompt: q.prompt,
      options: q.options,
      subject: q.subject,
      topic: q.topic,
      difficulty: q.difficulty,
      marks: contest.marksPerQuestion,
      negativeMarks: contest.negativeMarking,
    }));

    const examQuestions = await translateQuestionsBatch(examQuestionsBase, targetLang);

    res.json({
      attemptId: attempt._id,
      level: targetLevel,
      contest: {
        _id: contest._id,
        title: contest.title,
        durationMinutes: contest.durationMinutes,
        marksPerQuestion: contest.marksPerQuestion,
        negativeMarking: contest.negativeMarking,
        prizePoolInr: contest.prizePoolInr,
        roundsCount: contest.roundsCount ?? 1,
        questionsPerRound: contest.questionsPerRound ?? examQuestions.length,
        level: targetLevel,
      },
      startedAt: attempt.startedAt,
      questions: examQuestions,
    });
  } catch {
    res.status(500).json({ error: 'Failed to launch scholarship exam' });
  }
});

router.post('/exams/:attemptId/submit', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const attempt = await db.attempts.findById(req.params.attemptId);
    if (!attempt) {
      res.status(404).json({ error: 'Exam attempt not found' });
      return;
    }
    const actorUserId = req.user!.userId;
    if (attempt.userId !== actorUserId) {
      res.status(403).json({ error: 'Forbidden' });
      return;
    }
    if (attempt.status === 'submitted') {
      res.status(409).json({ error: 'Exam attempt already submitted' });
      return;
    }

    const body = sanitizeInput(req.body);
    const submitSchema = z.object({
      answers: z.array(answerInputSchema),
      elapsedMs: z.number().finite().min(200).max(3600000).optional(),
      lang: langSchema,
    });
    const parsed = submitSchema.safeParse(body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid exam submission payload' });
      return;
    }

    const contest = attempt.contestId ? await db.contests.findById(attempt.contestId) : null;
    if (contest) {
      const entryState = await db.payments.getUserContestEntryState(actorUserId, contest._id);
      const attemptLevelCheck = attempt.level ?? 1;
      const hasSubmitRight =
        attemptLevelCheck === 1
          ? entryState.paidCount > entryState.submittedLevel1Count
          : entryState.paidCount > 0;
      if (!hasSubmitRight) {
        res.status(403).json({
          error: 'Verified paid entry is required to record this scholarship exam.',
        });
        return;
      }
    }

    const posMarks = contest?.marksPerQuestion ?? 4;
    const negMarks = contest?.negativeMarking ?? 1;

    const dbQuestions = await db.questions.findByIds(attempt.questionIds);
    const answerByQId = new Map(parsed.data.answers.map((a) => [a.questionId, a]));

    let score = 0;
    let correctCount = 0;
    let wrongCount = 0;
    let skippedCount = 0;

    const evaluated = dbQuestions.map((q) => {
      const provided = answerByQId.get(q._id);
      const selected = provided ? provided.selectedOptionIndex : null;
      const timeSpentSec = provided ? provided.timeSpentSec : 0;
      const isSkipped = selected === null || selected === undefined;
      const isCorrect = !isSkipped && selected === q.correctOptionIndex;

      let marksAwarded = 0;
      if (isSkipped) {
        skippedCount += 1;
      } else if (isCorrect) {
        correctCount += 1;
        marksAwarded = posMarks;
        score += posMarks;
      } else {
        wrongCount += 1;
        marksAwarded = -negMarks;
        score -= negMarks;
      }

      return {
        questionId: q._id,
        selectedOptionIndex: selected,
        correctOptionIndex: q.correctOptionIndex,
        isCorrect,
        marksAwarded,
        timeSpentSec,
        subject: q.subject,
        topic: q.topic,
        explanation: q.explanation,
        prompt: q.prompt,
        options: q.options,
      };
    });

    const maxScore = dbQuestions.length * posMarks;
    const accuracy = dbQuestions.length > 0 ? Math.round((correctCount / dbQuestions.length) * 100) : 0;
    const serverElapsedMs = Math.max(500, Date.now() - new Date(attempt.startedAt).getTime());
    const maxAllowedMs = ((contest?.durationMinutes ?? 5) * 60 + 90) * 1000;
    const candidateMs =
      typeof parsed.data.elapsedMs === 'number'
        ? Math.min(serverElapsedMs, maxAllowedMs, Math.max(500, Math.round(parsed.data.elapsedMs)))
        : Math.min(serverElapsedMs, maxAllowedMs);
    const timeTakenMs = Math.max(500, candidateMs);
    const timeTakenSec = Math.max(1, Math.round(timeTakenMs / 1000));

    const updated = await db.attempts.update(attempt._id, {
      answers: evaluated.map(({ explanation: _e, prompt: _p, options: _o, ...rest }) => rest),
      score,
      maxScore,
      accuracy,
      correctCount,
      wrongCount,
      skippedCount,
      timeTakenSec,
      timeTakenMs,
      status: 'submitted',
      submittedAt: new Date().toISOString(),
    });

    const xpEarned = Math.max(40, correctCount * 50 + 100);
    if (req.user) {
      await db.users.incrementXp(req.user.userId, xpEarned);
    }

    const attemptLevel = attempt.level ?? 1;
    let rank = 1;
    let batchNumber = 1;
    let batchFilledCount = 1;
    let batchComplete = false;
    let qualifiedNextLevel = false;
    let scholarshipAwardInr = 0;

    if (contest) {
      const levelBatchSize = getBatchSizeForLevel(attemptLevel);
      const allPaid = await reconcileContestBatchesAndQualifiers(contest._id, attemptLevel);
      const mine = allPaid.find((a) => a._id === attempt._id);
      batchNumber = mine?.batchNumber ?? Math.max(1, Math.ceil(allPaid.length / levelBatchSize));
      const sameBatch = allPaid.filter((a) => (a.batchNumber ?? 1) === batchNumber);
      batchFilledCount = sameBatch.length;
      batchComplete = batchFilledCount === levelBatchSize;
      const sortedBatch = [...sameBatch].sort(compareAttemptRank);
      const idx = sortedBatch.findIndex((s) => s._id === attempt._id);
      rank = idx >= 0 ? idx + 1 : Math.max(1, sameBatch.length);
      qualifiedNextLevel = Boolean(mine?.qualifiedNextLevel);
      scholarshipAwardInr = computeAwardInr(contest, rank, batchComplete, attemptLevel);

      realtimeHub.broadcast('leaderboard:updated', {
        contestId: contest._id,
        contestTitle: contest.title,
        level: attemptLevel,
        batchNumber,
        filledCount: batchFilledCount,
        batchComplete,
        topScore: sortedBatch[0]?.score ?? score,
        participantName: attempt.userName,
        rank,
      });
    }
    if (req.user) {
      realtimeHub.broadcast('analytics:updated', { userId: req.user.userId, mode: 'scholarship' });
    }

    const localizedBreakdown = await translateQuestionsBatch(evaluated, parsed.data.lang);

    res.json({
      attemptId: updated?._id || attempt._id,
      score,
      maxScore,
      accuracy,
      correctCount,
      wrongCount,
      skippedCount,
      timeTakenSec,
      timeTakenMs,
      level: attemptLevel,
      batchNumber,
      batchFilledCount,
      batchComplete,
      qualifiedNextLevel,
      scholarshipAwardInr,
      rank,
      xpEarned,
      breakdown: localizedBreakdown,
    });
  } catch {
    res.status(500).json({ error: 'Failed to submit scholarship exam' });
  }
});

// Reveal single question result after its countdown expires (used by KBC anchor flow)
router.post('/exams/:attemptId/reveal-question', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const attempt = await db.attempts.findById(req.params.attemptId);
    if (!attempt) {
      res.status(404).json({ error: 'Exam attempt not found' });
      return;
    }
    const actorUserId = req.user!.userId;
    if (attempt.userId !== actorUserId) {
      res.status(403).json({ error: 'Forbidden' });
      return;
    }

    const body = sanitizeInput(req.body);
    const schema = z.object({
      questionId: z.string().min(1),
      selectedOptionIndex: z.number().int().min(0).max(3).nullable().optional(),
      lang: langSchema,
    });
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid reveal request' });
      return;
    }

    if (!attempt.questionIds.includes(parsed.data.questionId)) {
      res.status(400).json({ error: 'Question does not belong to this attempt' });
      return;
    }

    const questions = await db.questions.findByIds([parsed.data.questionId]);
    const q = questions[0];
    if (!q) {
      res.status(404).json({ error: 'Question not found' });
      return;
    }

    const selected = parsed.data.selectedOptionIndex ?? null;
    const isCorrect = selected !== null && selected === q.correctOptionIndex;
    const [localized] = await translateQuestionsBatch([q], parsed.data.lang, { skipRemoteLlm: true });

    res.json({
      questionId: q._id,
      isCorrect,
      correctOptionIndex: q.correctOptionIndex,
      explanation: localized?.explanation ?? q.explanation,
    });
  } catch {
    res.status(500).json({ error: 'Failed to reveal question result' });
  }
});

// Translate a set of active question IDs when the scholar switches language mid-quiz
router.post('/questions/translate', async (req, res) => {
  try {
    const body = sanitizeInput(req.body);
    const schema = z.object({
      questionIds: z.array(z.string().min(1)).min(1).max(100),
      lang: langSchema,
    });
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid translation request' });
      return;
    }

    const dbQuestions = await db.questions.findByIds(parsed.data.questionIds);
    const byId = new Map(dbQuestions.map((q) => [q._id, q]));
    const ordered = parsed.data.questionIds
      .map((id) => byId.get(id))
      .filter((q): q is NonNullable<typeof q> => Boolean(q))
      .map((q) => ({
        _id: q._id,
        prompt: q.prompt,
        options: q.options,
      }));

    const translated = await translateQuestionsBatch(ordered, parsed.data.lang);
    res.json({ questions: translated, lang: parsed.data.lang });
  } catch {
    res.status(500).json({ error: 'Failed to translate questions' });
  }
});

// Bold Male Anchor Voice TTS endpoint powered by Gemini TTS (Charon)
router.post('/tts/speak', async (req, res) => {
  try {
    const body = sanitizeInput(req.body);
    const schema = z.object({
      text: z.string().trim().min(1).max(1800),
      lang: langSchema,
    });
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid speech synthesis payload' });
      return;
    }

    const ttsResult = await synthesizeMaleAnchorSpeech({
      text: parsed.data.text,
      lang: parsed.data.lang,
    });

    if (!ttsResult) {
      res.status(503).json({
        error: 'Server TTS unavailable; using browser speech engine',
        code: 'TTS_UNAVAILABLE',
      });
      return;
    }

    res.setHeader('Content-Type', 'audio/wav');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.setHeader('X-TTS-Source', ttsResult.source);
    res.send(ttsResult.buffer);
  } catch {
    res.status(500).json({ error: 'Speech synthesis failed' });
  }
});

// Real-Time Performance Analytics for Authenticated Learner
router.get('/analytics/me', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const userId = req.user!.userId;
    const user = await db.users.findById(userId);
    const attempts = await db.attempts.findByUser(userId);

    const totalAttempts = attempts.length;
    const avgAccuracy = totalAttempts > 0
      ? Math.round(attempts.reduce((acc, a) => acc + a.accuracy, 0) / totalAttempts)
      : 0;
    const avgTimePerQuestion = totalAttempts > 0
      ? Math.round(
          attempts.reduce((acc, a) => {
            const qLen = Math.max(1, a.questionIds.length);
            return acc + a.timeTakenSec / qLen;
          }, 0) / totalAttempts
        )
      : 0;

    // Subject mastery aggregation
    const subjectStats = new Map<string, { subject: string; attempts: number; correct: number; total: number; totalTime: number }>();
    for (const attempt of attempts) {
      if (attempt.answers.length > 0) {
        for (const ans of attempt.answers) {
          const cur = subjectStats.get(ans.subject) || {
            subject: ans.subject,
            attempts: 0,
            correct: 0,
            total: 0,
            totalTime: 0,
          };
          cur.total += 1;
          if (ans.isCorrect) cur.correct += 1;
          cur.totalTime += ans.timeSpentSec || 0;
          subjectStats.set(ans.subject, cur);
        }
      } else {
        const cur = subjectStats.get(attempt.subject) || {
          subject: attempt.subject,
          attempts: 0,
          correct: 0,
          total: 0,
          totalTime: 0,
        };
        cur.total += attempt.correctCount + attempt.wrongCount + attempt.skippedCount;
        cur.correct += attempt.correctCount;
        cur.totalTime += attempt.timeTakenSec;
        subjectStats.set(attempt.subject, cur);
      }
    }

    const subjectBreakdown = Array.from(subjectStats.values()).map((s) => ({
      subject: s.subject,
      accuracy: s.total > 0 ? Math.round((s.correct / s.total) * 100) : 0,
      questionsSolved: s.total,
      avgTimeSec: s.total > 0 ? Math.round(s.totalTime / s.total) : 0,
    }));

    const trend = [...attempts]
      .reverse()
      .slice(-10)
      .map((a, idx) => ({
        index: idx + 1,
        label: a.contestTitle ? a.contestTitle.slice(0, 18) : `${a.subject.slice(0, 14)}`,
        accuracy: a.accuracy,
        scorePct: a.maxScore > 0 ? Math.max(0, Math.round((a.score / a.maxScore) * 100)) : 0,
        mode: a.mode,
        submittedAt: a.submittedAt || a.startedAt,
      }));

    // Rank across all learners by XP
    const allUsers = await db.users.listAll();
    const globalRank = Math.max(1, allUsers.findIndex((u) => u._id === userId) + 1);

    // Per-contest tournament selection, Top-10 / Winner status, Exam Hall unlock, & Live Exam Schedule
    const allContests = (await db.contests.findAll()).sort((a, b) => a.entryFeeInr - b.entryFeeInr);
    const defaultNotice =
      'Next Level Live Exam runs daily at 8:00 PM IST. Join Exam Hall 10 minutes before start time.';

    const scholarshipStatusesRaw = await Promise.all(
      allContests.map(async (contest) => {
        const entryState = await db.payments.getUserContestEntryState(userId, contest._id);
        if (
          entryState.paidCount === 0 &&
          !entryState.canEnterExam &&
          entryState.attemptsCompletedCount === 0 &&
          entryState.paymentStatus === 'none'
        ) {
          return null;
        }

        const latest = entryState.latestSubmittedAttempt;
        if (!latest) {
          return {
            contestId: contest._id,
            contestTitle: contest.title,
            entryFeeInr: contest.entryFeeInr,
            prizePoolInr: contest.prizePoolInr,
            level: 1,
            batchNumber: 1,
            batchSize: getBatchSizeForLevel(1),
            filledCount: 0,
            batchComplete: false,
            rank: null,
            score: null,
            maxScore: null,
            isTop10: false,
            isWinner: false,
            isGrandFinalist: false,
            scholarshipAwardInr: 0,
            canEnterExam: entryState.canEnterExam,
            nextLevelToEnter: entryState.hasNextLevelUnlock ? entryState.nextLevelToUnlock : 1,
            unusedPaidTickets: entryState.unusedPaidTickets,
            paymentStatus: entryState.paymentStatus,
            liveExamAt: contest.liveExamAt || contest.startsAt || null,
            liveExamNotice: contest.liveExamNotice || defaultNotice,
          };
        }

        const level = latest.level ?? 1;
        const allPaid = await reconcileContestBatchesAndQualifiers(contest._id, level);
        const freshEntryState = await db.payments.getUserContestEntryState(userId, contest._id);
        const mine = allPaid.find((a) => a._id === latest._id);
        const batchNumber = mine?.batchNumber ?? latest.batchNumber ?? 1;
        const sameBatch = allPaid.filter((a) => (a.batchNumber ?? 1) === batchNumber);
        const batchSize = getBatchSizeForLevel(level);
        const filledCount = sameBatch.length;
        const batchComplete = filledCount === batchSize;
        const sortedBatch = [...sameBatch].sort(compareAttemptRank);
        const rankIdx = sortedBatch.findIndex((s) => s._id === latest._id);
        const rank = rankIdx >= 0 ? rankIdx + 1 : Math.max(1, sameBatch.length);
        const isTop10 = rank <= TOP_SHORTLIST_COUNT;
        const isWinner = Boolean(mine?.qualifiedNextLevel);
        const isGrandFinalist = level >= 4;
        const scholarshipAwardInr = computeAwardInr(contest, rank, batchComplete, level);

        return {
          contestId: contest._id,
          contestTitle: contest.title,
          entryFeeInr: contest.entryFeeInr,
          prizePoolInr: contest.prizePoolInr,
          level,
          batchNumber,
          batchSize,
          filledCount,
          batchComplete,
          rank,
          score: latest.score,
          maxScore: latest.maxScore,
          isTop10,
          isWinner,
          isGrandFinalist,
          scholarshipAwardInr,
          canEnterExam: freshEntryState.canEnterExam,
          nextLevelToEnter: freshEntryState.hasNextLevelUnlock ? freshEntryState.nextLevelToUnlock : 1,
          unusedPaidTickets: freshEntryState.unusedPaidTickets,
          paymentStatus: freshEntryState.paymentStatus,
          liveExamAt: contest.liveExamAt || contest.startsAt || null,
          liveExamNotice: contest.liveExamNotice || defaultNotice,
        };
      })
    );

    const scholarshipStatuses = scholarshipStatusesRaw.filter(
      (item): item is NonNullable<typeof item> => Boolean(item)
    );

    res.json({
      summary: {
        xp: user?.xp ?? 0,
        globalRank,
        totalLearners: allUsers.length,
        totalAttempts,
        scholarshipAttempts: attempts.filter((a) => a.mode === 'scholarship').length,
        practiceAttempts: attempts.filter((a) => a.mode === 'practice').length,
        avgAccuracy,
        avgTimePerQuestion,
      },
      subjectBreakdown,
      trend,
      recentAttempts: attempts.slice(0, 12).map((a) => ({
        _id: a._id,
        mode: a.mode,
        title: a.contestTitle || `${a.subject} Practice`,
        subject: a.subject,
        score: a.score,
        maxScore: a.maxScore,
        accuracy: a.accuracy,
        correctCount: a.correctCount,
        wrongCount: a.wrongCount,
        timeTakenSec: a.timeTakenSec,
        submittedAt: a.submittedAt || a.startedAt,
      })),
      scholarshipStatuses,
    });
  } catch {
    res.status(500).json({ error: 'Failed to compute learner analytics' });
  }
});

// Live Global Leaderboard & 100-User Paid Batch Overall Snapshot
router.get('/leaderboard/global', async (req, res) => {
  try {
    const requestedBatch = typeof req.query.batch === 'string' ? parseInt(req.query.batch, 10) : undefined;
    const requestedLevel = typeof req.query.level === 'string' ? parseInt(req.query.level, 10) : 1;
    const [users, attempts, contests] = await Promise.all([
      db.users.listAll(),
      db.attempts.findAllSubmitted(),
      db.contests.findAll(),
    ]);

    const batchPayload = await buildOverallBatchLeaderboardPayload({
      contests,
      level: Number.isFinite(requestedLevel) ? Math.min(4, Math.max(1, requestedLevel)) : 1,
      requestedBatch: Number.isFinite(requestedBatch) ? requestedBatch : undefined,
    });

    const statsByUser = new Map<string, { attempts: number; accuracySum: number; scholarshipCount: number }>();
    for (const a of attempts) {
      const cur = statsByUser.get(a.userId) || { attempts: 0, accuracySum: 0, scholarshipCount: 0 };
      cur.attempts += 1;
      cur.accuracySum += a.accuracy;
      if (a.mode === 'scholarship') cur.scholarshipCount += 1;
      statsByUser.set(a.userId, cur);
    }

    const leaders = users
      .filter((u) => u.role !== 'admin')
      .slice(0, 100)
      .map((u, idx) => {
        const st = statsByUser.get(u._id) || { attempts: 0, accuracySum: 0, scholarshipCount: 0 };
        return {
          rank: idx + 1,
          userId: u._id,
          name: u.name,
          institution: u.institution || 'Independent Scholar',
          xp: u.xp,
          attempts: st.attempts,
          scholarshipCount: st.scholarshipCount,
          avgAccuracy: st.attempts > 0 ? Math.round(st.accuracySum / st.attempts) : 0,
        };
      });

    res.json({
      ...batchPayload,
      leaders,
      liveConnections: realtimeHub.getActiveCount(),
      totalSubmissions: batchPayload.totalPaidParticipants,
    });
  } catch {
    res.status(500).json({ error: 'Failed to load global leaderboard' });
  }
});

router.get('/analytics/platform', async (_req, res) => {
  try {
    const [questionCount, contests, attemptsCount, usersCount] = await Promise.all([
      db.questions.count(),
      db.contests.findAll(),
      db.attempts.count(),
      db.users.count(),
    ]);
    const totalPrizePool = contests.reduce((sum, c) => sum + c.prizePoolInr, 0);
    res.json({
      questionCount,
      contestCount: contests.length,
      totalPrizePool,
      attemptsCount,
      usersCount,
      liveConnections: realtimeHub.getActiveCount(),
    });
  } catch {
    res.status(500).json({ error: 'Failed to load platform stats' });
  }
});

export default router;
