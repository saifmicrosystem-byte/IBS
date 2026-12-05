import { Router } from 'express';
import { AuthenticatedRequest, optionalAuth, requireAuth } from '../middleware/auth.js';
import { db } from '../repositories/dataStore.js';
import { batchLobbyManager } from '../services/lobbyService.js';

const router = Router();

function getPreviewUserId(req: AuthenticatedRequest): string {
  if (req.user) return req.user.userId;
  const raw = typeof req.headers['x-preview-id'] === 'string' ? req.headers['x-preview-id'] : '';
  const safe = raw.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 40);
  return `guest-${safe || 'preview'}`;
}

async function resolveLobbyActor(req: AuthenticatedRequest): Promise<{
  userId: string;
  userName: string;
  state: string;
}> {
  const user = await db.users.findById(req.user!.userId);
  return {
    userId: req.user!.userId,
    userName: user?.name || req.user!.name,
    state: user?.state || user?.institution || 'India',
  };
}

router.get('/:contestId', optionalAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const contest = await db.contests.findById(req.params.contestId);
    if (!contest) {
      res.status(404).json({ error: 'Scholarship package not found' });
      return;
    }
    const actorId = getPreviewUserId(req);
    const lobby = batchLobbyManager.getWaitingSnapshot(contest._id, actorId);
    res.json({ lobby });
  } catch {
    res.status(500).json({ error: 'Failed to load batch lobby state' });
  }
});

router.post('/:contestId/join', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const contest = await db.contests.findById(req.params.contestId);
    if (!contest) {
      res.status(404).json({ error: 'Scholarship package not found' });
      return;
    }

    const approvedPayment = await db.payments.findPaidRegistration(req.user!.userId, contest._id);
    if (!approvedPayment) {
      res.status(403).json({
        error: 'Payment must be verified & approved by Admin before you can enter this scholarship exam.',
      });
      return;
    }

    const actor = await resolveLobbyActor(req);
    const lobby = batchLobbyManager.joinLobby(contest._id, actor);
    res.json({ lobby });
  } catch {
    res.status(500).json({ error: 'Failed to join 60-second batch lobby' });
  }
});

router.post('/:contestId/instant-start', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const contest = await db.contests.findById(req.params.contestId);
    if (!contest) {
      res.status(404).json({ error: 'Scholarship package not found' });
      return;
    }

    const approvedPayment = await db.payments.findPaidRegistration(req.user!.userId, contest._id);
    if (!approvedPayment) {
      res.status(403).json({
        error: 'Payment must be verified & approved by Admin before you can enter this scholarship exam.',
      });
      return;
    }

    const actor = await resolveLobbyActor(req);
    const lobby = batchLobbyManager.triggerInstantFallback(contest._id, actor);
    res.json({ lobby });
  } catch {
    res.status(500).json({ error: 'Failed to trigger instant fallback start' });
  }
});

router.post('/:contestId/leave', optionalAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const actorId = getPreviewUserId(req);
    const lobby = batchLobbyManager.leaveLobby(req.params.contestId, actorId);
    res.json({ lobby });
  } catch {
    res.status(500).json({ error: 'Failed to leave batch lobby' });
  }
});

export default router;
