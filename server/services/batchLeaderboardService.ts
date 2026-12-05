import { db } from '../repositories/dataStore.js';
import type { IAttempt, IContest } from '../models/schemas.js';

export const LEADERBOARD_BATCH_SIZE = 100;
export const NEXT_LEVEL_QUALIFIERS_COUNT = 10;

export function getAttemptTimeMs(attempt: IAttempt): number {
  if (typeof attempt.timeTakenMs === 'number' && attempt.timeTakenMs > 0) {
    return attempt.timeTakenMs;
  }
  return Math.max(1000, (attempt.timeTakenSec || 1) * 1000);
}

/**
 * Authoritative ranking comparator:
 * 1. Highest score (accuracy + negative marking net score)
 * 2. Highest number of correct answers
 * 3. Fastest completion time in milliseconds
 * 4. Earlier submission ID tie-breaker
 */
export function compareAttemptRank(a: IAttempt, b: IAttempt): number {
  if (b.score !== a.score) return b.score - a.score;
  if (b.correctCount !== a.correctCount) return b.correctCount - a.correctCount;
  const timeDiff = getAttemptTimeMs(a) - getAttemptTimeMs(b);
  if (timeDiff !== 0) return timeDiff;
  return Number(a._id) - Number(b._id);
}

export function computeAwardInr(contest: IContest, rank: number, qualified: boolean): number {
  if (!qualified) return 0;
  if (rank === 1 && contest.prizeBreakdown[0]) return contest.prizeBreakdown[0].amountInr;
  if (rank === 2 && contest.prizeBreakdown[1]) return contest.prizeBreakdown[1].amountInr;
  if (rank === 3 && contest.prizeBreakdown[2]) return contest.prizeBreakdown[2].amountInr;
  if (rank <= NEXT_LEVEL_QUALIFIERS_COUNT && contest.prizeBreakdown[3]) {
    return Math.round(contest.prizeBreakdown[3].amountInr / 7);
  }
  return 0;
}

export async function reconcileContestBatchesAndQualifiers(
  contestId: string,
  level = 1
): Promise<IAttempt[]> {
  const paidAttempts = await db.attempts.findPaidSubmittedByContest(contestId, level);
  if (paidAttempts.length === 0) return [];

  const totalBatches = Math.ceil(paidAttempts.length / LEADERBOARD_BATCH_SIZE);

  for (let batchIdx = 0; batchIdx < totalBatches; batchIdx++) {
    const batchNumber = batchIdx + 1;
    const start = batchIdx * LEADERBOARD_BATCH_SIZE;
    const slice = paidAttempts.slice(start, start + LEADERBOARD_BATCH_SIZE);
    const isBatchComplete = slice.length === LEADERBOARD_BATCH_SIZE;

    const qualifierIds = new Set<string>();
    if (isBatchComplete) {
      const sorted = [...slice].sort(compareAttemptRank);
      for (const winner of sorted.slice(0, NEXT_LEVEL_QUALIFIERS_COUNT)) {
        qualifierIds.add(winner._id);
      }
    }

    for (const attempt of slice) {
      const shouldQualify = isBatchComplete && qualifierIds.has(attempt._id);
      if (
        (attempt.batchNumber ?? 1) !== batchNumber ||
        Boolean(attempt.qualifiedNextLevel) !== shouldQualify
      ) {
        await db.attempts.update(attempt._id, {
          batchNumber,
          qualifiedNextLevel: shouldQualify,
        });
        attempt.batchNumber = batchNumber;
        attempt.qualifiedNextLevel = shouldQualify;
      }
    }
  }

  return paidAttempts;
}

export interface BatchLeaderboardRow {
  slotNumber: number;
  rank: number;
  attemptId: string;
  userId: string;
  userName: string;
  institution: string;
  contestId?: string;
  contestTitle?: string;
  score: number;
  maxScore: number;
  correctCount: number;
  wrongCount: number;
  totalQuestions: number;
  accuracy: number;
  timeTakenSec: number;
  timeTakenMs: number;
  batchNumber: number;
  level: number;
  qualifiedNextLevel: boolean;
  isProvisionalTopTen: boolean;
  scholarshipAwardInr: number;
  submittedAt?: string;
}

export interface BatchSummaryInfo {
  batchNumber: number;
  filledCount: number;
  isComplete: boolean;
}

export async function buildContestBatchLeaderboardPayload(params: {
  contest: IContest;
  level?: number;
  requestedBatch?: number;
}) {
  const level = Math.max(1, params.level || 1);
  const allPaid = await reconcileContestBatchesAndQualifiers(params.contest._id, level);

  const totalBatches = Math.max(1, Math.ceil(allPaid.length / LEADERBOARD_BATCH_SIZE));
  const activeBatchNumber =
    params.requestedBatch && params.requestedBatch >= 1
      ? Math.min(totalBatches, params.requestedBatch)
      : totalBatches;

  const batchSummaries: BatchSummaryInfo[] = [];
  for (let b = 1; b <= totalBatches; b++) {
    const start = (b - 1) * LEADERBOARD_BATCH_SIZE;
    const count = allPaid.slice(start, start + LEADERBOARD_BATCH_SIZE).length;
    batchSummaries.push({
      batchNumber: b,
      filledCount: count,
      isComplete: count === LEADERBOARD_BATCH_SIZE,
    });
  }

  const startIdx = (activeBatchNumber - 1) * LEADERBOARD_BATCH_SIZE;
  const batchSlice = allPaid.slice(startIdx, startIdx + LEADERBOARD_BATCH_SIZE);
  const batchComplete = batchSlice.length === LEADERBOARD_BATCH_SIZE;

  const rankedOrder = [...batchSlice].sort(compareAttemptRank);
  const rankByAttemptId = new Map<string, number>();
  rankedOrder.forEach((a, idx) => {
    rankByAttemptId.set(a._id, idx + 1);
  });

  const entries: BatchLeaderboardRow[] = batchSlice.map((attempt, idx) => {
    const batchRank = rankByAttemptId.get(attempt._id) ?? idx + 1;
    const qualified = batchComplete && batchRank <= NEXT_LEVEL_QUALIFIERS_COUNT;
    const timeTakenMs = getAttemptTimeMs(attempt);

    return {
      slotNumber: idx + 1,
      rank: batchRank,
      attemptId: attempt._id,
      userId: attempt.userId,
      userName: attempt.userName,
      institution: attempt.userInstitution || 'Independent Scholar',
      contestId: attempt.contestId,
      contestTitle: attempt.contestTitle || params.contest.title,
      score: attempt.score,
      maxScore: attempt.maxScore,
      correctCount: attempt.correctCount,
      wrongCount: attempt.wrongCount,
      totalQuestions: attempt.questionIds.length || params.contest.questionCount || 5,
      accuracy: attempt.accuracy,
      timeTakenSec: attempt.timeTakenSec,
      timeTakenMs,
      batchNumber: activeBatchNumber,
      level,
      qualifiedNextLevel: qualified,
      isProvisionalTopTen: batchRank <= NEXT_LEVEL_QUALIFIERS_COUNT,
      scholarshipAwardInr: computeAwardInr(params.contest, batchRank, qualified),
      submittedAt: attempt.submittedAt,
    };
  });

  // Also check which levels exist for this contest so UI can show Level tabs if Level 2+ started
  const allLevel2 = await db.attempts.findPaidSubmittedByContest(params.contest._id, 2);
  const availableLevels = allLevel2.length > 0 ? [1, 2] : [1];

  return {
    contest: {
      _id: params.contest._id,
      title: params.contest.title,
      entryFeeInr: params.contest.entryFeeInr,
      prizePoolInr: params.contest.prizePoolInr,
      questionCount: params.contest.questionCount,
    },
    batchSize: LEADERBOARD_BATCH_SIZE,
    qualifiersCount: NEXT_LEVEL_QUALIFIERS_COUNT,
    level,
    availableLevels,
    batchNumber: activeBatchNumber,
    totalBatches,
    filledCount: batchSlice.length,
    batchComplete,
    totalPaidParticipants: allPaid.length,
    batchSummaries,
    entries,
  };
}

export async function buildOverallBatchLeaderboardPayload(params: {
  contests: IContest[];
  level?: number;
  requestedBatch?: number;
}) {
  const level = Math.max(1, params.level || 1);
  const allPaid = await db.attempts.findAllPaidSubmitted(level);
  const contestById = new Map(params.contests.map((c) => [c._id, c]));

  const totalBatches = Math.max(1, Math.ceil(allPaid.length / LEADERBOARD_BATCH_SIZE));
  const activeBatchNumber =
    params.requestedBatch && params.requestedBatch >= 1
      ? Math.min(totalBatches, params.requestedBatch)
      : totalBatches;

  const batchSummaries: BatchSummaryInfo[] = [];
  for (let b = 1; b <= totalBatches; b++) {
    const start = (b - 1) * LEADERBOARD_BATCH_SIZE;
    const count = allPaid.slice(start, start + LEADERBOARD_BATCH_SIZE).length;
    batchSummaries.push({
      batchNumber: b,
      filledCount: count,
      isComplete: count === LEADERBOARD_BATCH_SIZE,
    });
  }

  const startIdx = (activeBatchNumber - 1) * LEADERBOARD_BATCH_SIZE;
  const batchSlice = allPaid.slice(startIdx, startIdx + LEADERBOARD_BATCH_SIZE);
  const batchComplete = batchSlice.length === LEADERBOARD_BATCH_SIZE;

  const rankedOrder = [...batchSlice].sort(compareAttemptRank);
  const rankByAttemptId = new Map<string, number>();
  rankedOrder.forEach((a, idx) => {
    rankByAttemptId.set(a._id, idx + 1);
  });

  const entries: BatchLeaderboardRow[] = batchSlice.map((attempt, idx) => {
    const batchRank = rankByAttemptId.get(attempt._id) ?? idx + 1;
    const qualified = batchComplete && batchRank <= NEXT_LEVEL_QUALIFIERS_COUNT;
    const contest = attempt.contestId ? contestById.get(attempt.contestId) : undefined;
    const timeTakenMs = getAttemptTimeMs(attempt);

    return {
      slotNumber: idx + 1,
      rank: batchRank,
      attemptId: attempt._id,
      userId: attempt.userId,
      userName: attempt.userName,
      institution: attempt.userInstitution || 'Independent Scholar',
      contestId: attempt.contestId,
      contestTitle: attempt.contestTitle || contest?.title || 'Scholarship Contest',
      score: attempt.score,
      maxScore: attempt.maxScore,
      correctCount: attempt.correctCount,
      wrongCount: attempt.wrongCount,
      totalQuestions: attempt.questionIds.length || contest?.questionCount || 5,
      accuracy: attempt.accuracy,
      timeTakenSec: attempt.timeTakenSec,
      timeTakenMs,
      batchNumber: activeBatchNumber,
      level,
      qualifiedNextLevel: qualified,
      isProvisionalTopTen: batchRank <= NEXT_LEVEL_QUALIFIERS_COUNT,
      scholarshipAwardInr: contest ? computeAwardInr(contest, batchRank, qualified) : 0,
      submittedAt: attempt.submittedAt,
    };
  });

  return {
    batchSize: LEADERBOARD_BATCH_SIZE,
    qualifiersCount: NEXT_LEVEL_QUALIFIERS_COUNT,
    level,
    batchNumber: activeBatchNumber,
    totalBatches,
    filledCount: batchSlice.length,
    batchComplete,
    totalPaidParticipants: allPaid.length,
    batchSummaries,
    entries,
  };
}
