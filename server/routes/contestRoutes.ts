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
        let paymentStatus: 'none' | 'pending_approval' | 'paid' | 'rejected' = 'none';
        let latestPayment = null;
        let hasSubmitted = false;
        let userScore: number | null = null;
        let userLevel = 1;
        let userQualifiedNextLevel = false;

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
          const [userAttempts, latestPay] = await Promise.all([
            db.attempts.findUserContestAttempts(userId, contest._id),
            db.payments.findLatestByUserAndContest(userId, contest._id),
          ]);
          if (latestPay) {
            latestPayment = {
              _id: latestPay._id,
              orderId: latestPay.orderId,
              utrNumber: latestPay.utrNumber,
              payerUpiId: latestPay.payerUpiId,
              status: latestPay.status,
              reviewNote: latestPay.reviewNote,
              amountInr: latestPay.amountInr,
              createdAt: latestPay.createdAt,
              utrSubmittedAt: latestPay.utrSubmittedAt,
              paidAt: latestPay.paidAt,
            };
            if (latestPay.status === 'paid') {
              isPaid = true;
              paymentStatus = 'paid';
            } else if (latestPay.status === 'pending_approval') {
              paymentStatus = 'pending_approval';
            } else if (latestPay.status === 'rejected') {
              paymentStatus = 'rejected';
            }
          }

          const submittedAttempts = userAttempts.filter((a) => a.status === 'submitted');
          const latestSubmitted = submittedAttempts[submittedAttempts.length - 1] ?? null;
          if (latestSubmitted) {
            userScore = latestSubmitted.score;
            userLevel = latestSubmitted.level ?? 1;
            userQualifiedNextLevel = Boolean(latestSubmitted.qualifiedNextLevel);
            // If user qualified for Next Level and hasn't submitted the next level yet, allow entering Next Level!
            hasSubmitted = !userQualifiedNextLevel;
          }
        }

        return {
          ...contest,
          isEnrolled: isPaid,
          isPaid,
          paymentStatus,
          latestPayment,
          hasSubmitted,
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
