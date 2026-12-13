import { Router } from 'express';
import { db } from '../repositories/dataStore.js';
import { AuthenticatedRequest, optionalAuth } from '../middleware/auth.js';
import {
  buildContestBatchLeaderboardPayload,
  LEADERBOARD_BATCH_SIZE,
  reconcileContestBatchesAndQualifiers,
} from '../services/batchLeaderboardService.js';

const router = Router();

router.get('/', optionalAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const contests = await db.contests.findAll();
    const userId = req.user?.userId;

    const enriched = await Promise.all(
      contests.map(async (contest) => {
        let isPaid = false;
        let isPromoterAccess = false;
        let paymentStatus: 'none' | 'pending_approval' | 'paid' | 'rejected' = 'none';
        let latestPayment = null;
        let hasSubmitted = false;
        let userScore: number | null = null;
        let userLevel = 1;
        let userQualifiedNextLevel = false;
        let attemptsCount = 0;
        let paidCount = 0;
        let unusedTickets = 0;

        const paidLevel1 = await reconcileContestBatchesAndQualifiers(contest._id, 1);
        const totalPaidParticipants = paidLevel1.length;
        const activeBatchNumber = Math.max(1, Math.ceil(totalPaidParticipants / LEADERBOARD_BATCH_SIZE));
        const activeBatchFilledCount =
          totalPaidParticipants === 0
            ? 0
            : totalPaidParticipants % LEADERBOARD_BATCH_SIZE === 0
            ? LEADERBOARD_BATCH_SIZE
            : totalPaidParticipants % LEADERBOARD_BATCH_SIZE;

        if (userId) {
          const entryState = await db.payments.getUserContestEntryState(userId, contest._id);
          isPaid = entryState.canEnterExam;
          isPromoterAccess = entryState.isPromoterAccess;
          paymentStatus = entryState.paymentStatus;
          attemptsCount = entryState.attemptsCompletedCount;
          paidCount = entryState.paidCount;
          unusedTickets = entryState.unusedPaidTickets;
          userQualifiedNextLevel = entryState.hasNextLevelUnlock;

          if (entryState.latestPayment) {
            const lp = entryState.latestPayment;
            latestPayment = {
              _id: lp._id,
              orderId: lp.orderId,
              utrNumber: lp.utrNumber,
              payerUpiId: lp.payerUpiId,
              status: lp.status,
              reviewNote: lp.reviewNote,
              amountInr: lp.amountInr,
              createdAt: lp.createdAt,
              utrSubmittedAt: lp.utrSubmittedAt,
              paidAt: lp.paidAt,
            };
          }

          if (entryState.latestSubmittedAttempt) {
            userScore = entryState.latestSubmittedAttempt.score;
            userLevel = entryState.hasNextLevelUnlock
              ? entryState.nextLevelToUnlock - 1
              : entryState.latestSubmittedAttempt.level ?? 1;
          }

          hasSubmitted = false;
        }

        return {
          ...contest,
          isEnrolled: isPaid,
          isPaid,
          isPromoterAccess,
          paymentStatus,
          latestPayment,
          hasSubmitted,
          attemptsCount,
          paidCount,
          unusedTickets,
          userScore,
          userLevel,
          userQualifiedNextLevel,
          activeBatchNumber,
          activeBatchFilledCount,
          totalPaidParticipants,
        };
      })
    );

    enriched.sort((a, b) => a.entryFeeInr - b.entryFeeInr);
    res.json({ contests: enriched });
  } catch {
    res.status(500).json({ error: 'Failed to load contests' });
  }
});

router.get('/:id/leaderboard', async (req, res) => {
  try {
    const contest = await db.contests.findById(req.params.id);
    if (!contest) {
      res.status(404).json({ error: 'Contest not found' });
      return;
    }

    const requestedBatch = typeof req.query.batch === 'string' ? parseInt(req.query.batch, 10) : undefined;
    const requestedLevel = typeof req.query.level === 'string' ? parseInt(req.query.level, 10) : 1;

    const payload = await buildContestBatchLeaderboardPayload({
      contest,
      level: Number.isFinite(requestedLevel) && requestedLevel >= 1 ? requestedLevel : 1,
      requestedBatch: Number.isFinite(requestedBatch) ? requestedBatch : undefined,
    });

    res.json(payload);
  } catch {
    res.status(500).json({ error: 'Failed to load contest leaderboard' });
  }
});

export default router;
