import { db } from '../repositories/dataStore.js';
import type { IAttempt, IContest } from '../models/schemas.js';

export const MAX_TOURNAMENT_LEVEL = 4;
export const LEADERBOARD_BATCH_SIZE = 100;
export const NEXT_LEVEL_BATCH_SIZE = 10;
export const TOP_SHORTLIST_COUNT = 10;
export const NEXT_LEVEL_QUALIFIERS_COUNT = 1;

export function getBatchSizeForLevel(level = 1): number {
  return level >= 2 ? NEXT_LEVEL_BATCH_SIZE : LEADERBOARD_BATCH_SIZE;
}

export function getQualifiersCountForLevel(level = 1): number {
  return level >= MAX_TOURNAMENT_LEVEL ? 0 : NEXT_LEVEL_QUALIFIERS_COUNT;
}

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

export function computeAwardInr(
  contest: IContest,
  rank: number,
  batchComplete: boolean,
  level = 1
): number {
  if (!batchComplete || level < MAX_TOURNAMENT_LEVEL) return 0;
  if (rank === 1 && contest.prizeBreakdown[0]) return contest.prizeBreakdown[0].amountInr;
  if (rank === 2 && contest.prizeBreakdown[1]) return contest.prizeBreakdown[1].amountInr;
  if (rank === 3 && contest.prizeBreakdown[2]) return contest.prizeBreakdown[2].amountInr;
  if (rank <= TOP_SHORTLIST_COUNT && contest.prizeBreakdown[3]) {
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

  const batchSize = getBatchSizeForLevel(level);
  const qualifiersCount = getQualifiersCountForLevel(level);
  const totalBatches = Math.ceil(paidAttempts.length / batchSize);

  for (let batchIdx = 0; batchIdx < totalBatches; batchIdx++) {
    const batchNumber = batchIdx + 1;
    const start = batchIdx * batchSize;
    const slice = paidAttempts.slice(start, start + batchSize);
    const isBatchComplete = slice.length === batchSize;

    const qualifierIds = new Set<string>();
    if (isBatchComplete && qualifiersCount > 0) {
      const sorted = [...slice].sort(compareAttemptRank);
      for (const winner of sorted.slice(0, qualifiersCount)) {
        qualifierIds.add(winner._id);
      }
    }

    for (const attempt of slice) {
      const shouldQualify = isBatchComplete && qualifiersCount > 0 && qualifierIds.has(attempt._id);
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
  const level = Math.max(1, Math.min(MAX_TOURNAMENT_LEVEL, params.level || 1));
  const batchSize = getBatchSizeForLevel(level);
  const qualifiersCount = getQualifiersCountForLevel(level);
  const isFinalLevel = level >= MAX_TOURNAMENT_LEVEL;
  const allPaid = await reconcileContestBatchesAndQualifiers(params.contest._id, level);

  const totalBatches = Math.max(1, Math.ceil(allPaid.length / batchSize));
  const activeBatchNumber =
    params.requestedBatch && params.requestedBatch >= 1
      ? Math.min(totalBatches, params.requestedBatch)
      : totalBatches;

  const batchSummaries: BatchSummaryInfo[] = [];
  for (let b = 1; b <= totalBatches; b++) {
    const start = (b - 1) * batchSize;
    const count = allPaid.slice(start, start + batchSize).length;
    batchSummaries.push({
      batchNumber: b,
      filledCount: count,
      isComplete: count === batchSize,
    });
  }

  const startIdx = (activeBatchNumber - 1) * batchSize;
  const batchSlice = allPaid.slice(startIdx, startIdx + batchSize);
  const batchComplete = batchSlice.length === batchSize;

  const rankedOrder = [...batchSlice].sort(compareAttemptRank);
  const rankByAttemptId = new Map<string, number>();
  rankedOrder.forEach((a, idx) => {
    rankByAttemptId.set(a._id, idx + 1);
  });

  const entries: BatchLeaderboardRow[] = batchSlice.map((attempt, idx) => {
    const batchRank = rankByAttemptId.get(attempt._id) ?? idx + 1;
    const qualified = batchComplete && qualifiersCount > 0 && batchRank <= qualifiersCount;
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
      isProvisionalTopTen: batchRank <= TOP_SHORTLIST_COUNT,
      scholarshipAwardInr: computeAwardInr(params.contest, batchRank, batchComplete, level),
      submittedAt: attempt.submittedAt,
    };
  });

  const availableLevels = [1, 2, 3, 4];

  return {
    contest: {
      _id: params.contest._id,
      title: params.contest.title,
      entryFeeInr: params.contest.entryFeeInr,
      prizePoolInr: params.contest.prizePoolInr,
      questionCount: params.contest.questionCount,
    },
    batchSize,
    topShortlistCount: TOP_SHORTLIST_COUNT,
    qualifiersCount,
    isFinalLevel,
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
  const level = Math.max(1, Math.min(MAX_TOURNAMENT_LEVEL, params.level || 1));
  const batchSize = getBatchSizeForLevel(level);
  const qualifiersCount = getQualifiersCountForLevel(level);
  const isFinalLevel = level >= MAX_TOURNAMENT_LEVEL;
  const allPaid = await db.attempts.findAllPaidSubmitted(level);
  const contestById = new Map(params.contests.map((c) => [c._id, c]));

  const totalBatches = Math.max(1, Math.ceil(allPaid.length / batchSize));
  const activeBatchNumber =
    params.requestedBatch && params.requestedBatch >= 1
      ? Math.min(totalBatches, params.requestedBatch)
      : totalBatches;

  const batchSummaries: BatchSummaryInfo[] = [];
  for (let b = 1; b <= totalBatches; b++) {
    const start = (b - 1) * batchSize;
    const count = allPaid.slice(start, start + batchSize).length;
    batchSummaries.push({
      batchNumber: b,
      filledCount: count,
      isComplete: count === batchSize,
    });
  }

  const startIdx = (activeBatchNumber - 1) * batchSize;
  const batchSlice = allPaid.slice(startIdx, startIdx + batchSize);
  const batchComplete = batchSlice.length === batchSize;

  const rankedOrder = [...batchSlice].sort(compareAttemptRank);
  const rankByAttemptId = new Map<string, number>();
  rankedOrder.forEach((a, idx) => {
    rankByAttemptId.set(a._id, idx + 1);
  });

  const entries: BatchLeaderboardRow[] = batchSlice.map((attempt, idx) => {
    const batchRank = rankByAttemptId.get(attempt._id) ?? idx + 1;
    const qualified = batchComplete && qualifiersCount > 0 && batchRank <= qualifiersCount;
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
      isProvisionalTopTen: batchRank <= TOP_SHORTLIST_COUNT,
      scholarshipAwardInr: contest ? computeAwardInr(contest, batchRank, batchComplete, level) : 0,
      submittedAt: attempt.submittedAt,
    };
  });

  return {
    batchSize,
    topShortlistCount: TOP_SHORTLIST_COUNT,
    qualifiersCount,
    isFinalLevel,
    availableLevels: [1, 2, 3, 4],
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
