import crypto from 'crypto';
import { realtimeHub } from './realtimeService.js';

export interface ServerLobbyParticipant {
  userId: string;
  userName: string;
  state: string;
  joinedAt: string;
  seatNumber: number;
}

export interface ServerLobbySnapshot {
  lobbyId: string;
  contestId: string;
  batchNumber: number;
  status: 'waiting' | 'live';
  maxPlayers: number;
  countdownDurationSec: number;
  remainingSec: number;
  createdAt: string;
  countdownEndsAt: string;
  startedAt: string | null;
  launchReason: 'waiting' | 'room_full' | 'timer_elapsed' | 'instant_fallback';
  participants: ServerLobbyParticipant[];
}

interface InternalLobby {
  lobbyId: string;
  contestId: string;
  batchNumber: number;
  status: 'waiting' | 'live';
  maxPlayers: number;
  countdownDurationSec: number;
  createdAtMs: number;
  countdownEndsAtMs: number;
  startedAtMs: number | null;
  launchReason: 'waiting' | 'room_full' | 'timer_elapsed' | 'instant_fallback';
  participants: ServerLobbyParticipant[];
  timer?: ReturnType<typeof setTimeout>;
}

const MAX_BATCH_PLAYERS = 10;
const COUNTDOWN_DURATION_SEC = 60;

class BatchLobbyManager {
  private activeWaitingByContest = new Map<string, InternalLobby>();
  private lobbiesById = new Map<string, InternalLobby>();
  private batchCounterByContest = new Map<string, number>();

  private toSnapshot(lobby: InternalLobby): ServerLobbySnapshot {
    const now = Date.now();
    const remainingSec =
      lobby.status === 'live'
        ? 0
        : Math.max(0, Math.ceil((lobby.countdownEndsAtMs - now) / 1000));

    return {
      lobbyId: lobby.lobbyId,
      contestId: lobby.contestId,
      batchNumber: lobby.batchNumber,
      status: lobby.status,
      maxPlayers: lobby.maxPlayers,
      countdownDurationSec: lobby.countdownDurationSec,
      remainingSec,
      createdAt: new Date(lobby.createdAtMs).toISOString(),
      countdownEndsAt: new Date(lobby.countdownEndsAtMs).toISOString(),
      startedAt: lobby.startedAtMs ? new Date(lobby.startedAtMs).toISOString() : null,
      launchReason: lobby.launchReason,
      participants: lobby.participants.map((p) => ({ ...p })),
    };
  }

  private clearTimer(lobby: InternalLobby): void {
    if (lobby.timer) {
      clearTimeout(lobby.timer);
      lobby.timer = undefined;
    }
  }

  private promoteLobbyToLive(
    lobby: InternalLobby,
    reason: 'room_full' | 'timer_elapsed'
  ): ServerLobbySnapshot {
    if (lobby.status === 'live') {
      return this.toSnapshot(lobby);
    }

    this.clearTimer(lobby);
    lobby.status = 'live';
    lobby.startedAtMs = Date.now();
    lobby.launchReason = reason;

    if (this.activeWaitingByContest.get(lobby.contestId)?.lobbyId === lobby.lobbyId) {
      this.activeWaitingByContest.delete(lobby.contestId);
    }

    const snap = this.toSnapshot(lobby);
    realtimeHub.broadcast('lobby:started', snap);
    return snap;
  }

  private createWaitingLobby(contestId: string): InternalLobby {
    const nextNum = (this.batchCounterByContest.get(contestId) ?? 0) + 1;
    this.batchCounterByContest.set(contestId, nextNum);

    const now = Date.now();
    const lobby: InternalLobby = {
      lobbyId: `batch_${crypto.randomBytes(6).toString('hex')}`,
      contestId,
      batchNumber: nextNum,
      status: 'waiting',
      maxPlayers: MAX_BATCH_PLAYERS,
      countdownDurationSec: COUNTDOWN_DURATION_SEC,
      createdAtMs: now,
      countdownEndsAtMs: now + COUNTDOWN_DURATION_SEC * 1000,
      startedAtMs: null,
      launchReason: 'waiting',
      participants: [],
    };

    lobby.timer = setTimeout(() => {
      if (lobby.participants.length > 0 && lobby.status === 'waiting') {
        this.promoteLobbyToLive(lobby, 'timer_elapsed');
      } else {
        this.activeWaitingByContest.delete(contestId);
      }
    }, COUNTDOWN_DURATION_SEC * 1000);

    this.activeWaitingByContest.set(contestId, lobby);
    this.lobbiesById.set(lobby.lobbyId, lobby);
    return lobby;
  }

  getWaitingSnapshot(contestId: string, userId?: string): ServerLobbySnapshot | null {
    const existing = this.activeWaitingByContest.get(contestId);
    if (existing) {
      return this.toSnapshot(existing);
    }
    if (userId) {
      // Check if user's latest lobby already transitioned to live recently (last 2 minutes)
      const now = Date.now();
      for (const lobby of this.lobbiesById.values()) {
        if (
          lobby.contestId === contestId &&
          lobby.status === 'live' &&
          lobby.startedAtMs &&
          now - lobby.startedAtMs < 120000 &&
          lobby.participants.some((p) => p.userId === userId)
        ) {
          return this.toSnapshot(lobby);
        }
      }
    }
    return null;
  }

  getById(lobbyId: string): ServerLobbySnapshot | null {
    const lobby = this.lobbiesById.get(lobbyId);
    return lobby ? this.toSnapshot(lobby) : null;
  }

  joinLobby(
    contestId: string,
    participant: { userId: string; userName: string; state?: string }
  ): ServerLobbySnapshot {
    let lobby = this.activeWaitingByContest.get(contestId);
    if (!lobby || lobby.status !== 'waiting') {
      lobby = this.createWaitingLobby(contestId);
    }

    const existing = lobby.participants.find((p) => p.userId === participant.userId);
    if (!existing) {
      lobby.participants.push({
        userId: participant.userId,
        userName: participant.userName,
        state: participant.state?.trim() || 'India',
        joinedAt: new Date().toISOString(),
        seatNumber: lobby.participants.length + 1,
      });
    }

    if (lobby.participants.length >= lobby.maxPlayers) {
      return this.promoteLobbyToLive(lobby, 'room_full');
    }

    const snap = this.toSnapshot(lobby);
    realtimeHub.broadcast('lobby:updated', snap);
    return snap;
  }

  leaveLobby(contestId: string, userId: string): ServerLobbySnapshot | null {
    const lobby = this.activeWaitingByContest.get(contestId);
    if (!lobby || lobby.status !== 'waiting') {
      return null;
    }

    const before = lobby.participants.length;
    lobby.participants = lobby.participants
      .filter((p) => p.userId !== userId)
      .map((p, idx) => ({ ...p, seatNumber: idx + 1 }));

    if (lobby.participants.length === 0) {
      this.clearTimer(lobby);
      this.activeWaitingByContest.delete(contestId);
      return null;
    }

    if (lobby.participants.length !== before) {
      const snap = this.toSnapshot(lobby);
      realtimeHub.broadcast('lobby:updated', snap);
      return snap;
    }

    return this.toSnapshot(lobby);
  }

  triggerInstantFallback(
    contestId: string,
    participant: { userId: string; userName: string; state?: string }
  ): ServerLobbySnapshot {
    this.leaveLobby(contestId, participant.userId);
    const now = Date.now();
    const nextNum = (this.batchCounterByContest.get(contestId) ?? 0) + 1;
    this.batchCounterByContest.set(contestId, nextNum);

    const instantLobby: InternalLobby = {
      lobbyId: `instant_${crypto.randomBytes(6).toString('hex')}`,
      contestId,
      batchNumber: nextNum,
      status: 'live',
      maxPlayers: MAX_BATCH_PLAYERS,
      countdownDurationSec: COUNTDOWN_DURATION_SEC,
      createdAtMs: now,
      countdownEndsAtMs: now,
      startedAtMs: now,
      launchReason: 'instant_fallback',
      participants: [
        {
          userId: participant.userId,
          userName: participant.userName,
          state: participant.state?.trim() || 'India',
          joinedAt: new Date(now).toISOString(),
          seatNumber: 1,
        },
      ],
    };

    this.lobbiesById.set(instantLobby.lobbyId, instantLobby);
    return this.toSnapshot(instantLobby);
  }
}

export const batchLobbyManager = new BatchLobbyManager();
