import crypto from 'crypto';
import { and, desc, eq, gte, inArray, sql } from 'drizzle-orm';
import { pgDb } from '../../src/db/index.ts';
import {
  payments,
  referralCommissions,
  referralSettings,
  users,
  withdrawalRequests,
  type RankRewardTierRecord,
} from '../../src/db/schema.ts';
import { getReferralLevelTitle } from '../../src/lib/referralLevels.ts';

export const DEFAULT_LEVEL_PERCENTS = [5, 7, 10];

export const DEFAULT_RANK_TIERS: RankRewardTierRecord[] = [
  {
    id: 'rank_bronze',
    title: 'Bronze Mentor',
    minDirects: 3,
    minTeamSize: 5,
    minPaidVolumeInr: 100,
    rewardInr: 50,
    badge: 'Bronze',
    enabled: true,
  },
  {
    id: 'rank_silver',
    title: 'Silver Captain',
    minDirects: 5,
    minTeamSize: 15,
    minPaidVolumeInr: 500,
    rewardInr: 250,
    badge: 'Silver',
    enabled: true,
  },
  {
    id: 'rank_gold',
    title: 'Gold Leader',
    minDirects: 10,
    minTeamSize: 40,
    minPaidVolumeInr: 1500,
    rewardInr: 1000,
    badge: 'Gold',
    enabled: true,
  },
  {
    id: 'rank_platinum',
    title: 'Platinum Star',
    minDirects: 20,
    minTeamSize: 100,
    minPaidVolumeInr: 5000,
    rewardInr: 3500,
    badge: 'Platinum',
    enabled: true,
  },
  {
    id: 'rank_diamond',
    title: 'Diamond Ambassador',
    minDirects: 35,
    minTeamSize: 250,
    minPaidVolumeInr: 15000,
    rewardInr: 12000,
    badge: 'Diamond',
    enabled: true,
  },
];

function parseNumericUserId(raw: string | number): number | null {
  if (typeof raw === 'number') {
    return Number.isInteger(raw) && raw > 0 ? raw : null;
  }
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 ? n : null;
}

export async function resolveNumericUser(userIdOrUid: string): Promise<typeof users.$inferSelect | null> {
  const numId = parseNumericUserId(userIdOrUid);
  if (numId !== null) {
    const [row] = await pgDb.select().from(users).where(eq(users.id, numId)).limit(1);
    if (row) return row;
  }
  const [byUid] = await pgDb.select().from(users).where(eq(users.uid, userIdOrUid)).limit(1);
  return byUid ?? null;
}

export async function generateUniqueReferralCode(): Promise<string> {
  for (let attempt = 0; attempt < 8; attempt++) {
    const code = `IBS${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const existing = await pgDb
      .select({ id: users.id })
      .from(users)
      .where(eq(users.referralCode, code))
      .limit(1);
    if (existing.length === 0) {
      return code;
    }
  }
  return `IBS${Date.now().toString(36).toUpperCase().slice(-6)}`;
}

export async function ensureUserReferralCode(userId: number): Promise<string> {
  const [existing] = await pgDb
    .select({ referralCode: users.referralCode })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);

  if (existing?.referralCode) {
    return existing.referralCode;
  }

  const code = await generateUniqueReferralCode();
  const [updated] = await pgDb
    .update(users)
    .set({ referralCode: code })
    .where(eq(users.id, userId))
    .returning({ referralCode: users.referralCode });
  return updated?.referralCode || code;
}

export async function getOrCreateReferralSettings() {
  const [row] = await pgDb.select().from(referralSettings).limit(1);
  if (row) {
    return row;
  }
  const [inserted] = await pgDb
    .insert(referralSettings)
    .values({
      enabled: true,
      maxLevels: 3,
      levelPercents: DEFAULT_LEVEL_PERCENTS,
      rankRewardsEnabled: true,
      rankTiers: DEFAULT_RANK_TIERS,
    })
    .returning();
  return inserted;
}

export async function updateReferralSettings(input: {
  enabled: boolean;
  maxLevels: number;
  levelPercents: number[];
  rankRewardsEnabled: boolean;
  rankTiers: RankRewardTierRecord[];
}) {
  const current = await getOrCreateReferralSettings();
  const maxLevels = Math.max(1, Math.min(50, Math.round(input.maxLevels)));

  const normalizedPercents: number[] = [];
  for (let i = 0; i < maxLevels; i++) {
    const rawVal = Number(input.levelPercents[i] ?? (i === 0 ? 10 : Math.max(0.25, 5 - i)));
    const clamped = Math.max(0, Math.min(50, Math.round(rawVal * 100) / 100));
    normalizedPercents.push(clamped);
  }

  const totalPct = normalizedPercents.reduce((sum, v) => sum + v, 0);
  if (totalPct > 80) {
    throw new Error(`Combined multi-level commission (${totalPct}%) cannot exceed 80% of entry fee`);
  }

  const cleanTiers: RankRewardTierRecord[] = input.rankTiers
    .slice(0, 50)
    .map((t, idx) => ({
      id: (t.id || `rank_${idx + 1}`).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 40) || `rank_${idx + 1}`,
      title: String(t.title || `Rank ${idx + 1}`).trim().slice(0, 60),
      minDirects: Math.max(0, Math.round(Number(t.minDirects) || 0)),
      minTeamSize: Math.max(0, Math.round(Number(t.minTeamSize) || 0)),
      minPaidVolumeInr: Math.max(0, Math.round(Number(t.minPaidVolumeInr) || 0)),
      rewardInr: Math.max(0, Math.round(Number(t.rewardInr) || 0)),
      badge: String(t.badge || 'Star').trim().slice(0, 24),
      enabled: Boolean(t.enabled),
    }));

  const [updated] = await pgDb
    .update(referralSettings)
    .set({
      enabled: Boolean(input.enabled),
      maxLevels,
      levelPercents: normalizedPercents,
      rankRewardsEnabled: Boolean(input.rankRewardsEnabled),
      rankTiers: cleanTiers,
      updatedAt: new Date(),
    })
    .where(eq(referralSettings.id, current.id))
    .returning();

  return updated;
}

export async function bindReferralByCode(
  targetUserId: number,
  rawCode?: string
): Promise<{ bound: boolean; sponsorName?: string; reason?: string }> {
  const code = (rawCode || '').trim().toUpperCase();
  if (!code) {
    return { bound: false };
  }

  const [targetUser] = await pgDb
    .select()
    .from(users)
    .where(eq(users.id, targetUserId))
    .limit(1);

  if (!targetUser) {
    return { bound: false, reason: 'Account not found' };
  }
  if (targetUser.referredByUserId) {
    return { bound: false, reason: 'A sponsor is already linked to this account' };
  }

  const existingPaid = await pgDb
    .select({ id: payments.id })
    .from(payments)
    .where(and(inArray(payments.userId, [String(targetUser.id), targetUser.uid]), eq(payments.status, 'paid')))
    .limit(1);
  if (existingPaid.length > 0) {
    return { bound: false, reason: 'Sponsor code can only be linked before your first paid quiz entry' };
  }

  const [sponsor] = await pgDb
    .select()
    .from(users)
    .where(eq(users.referralCode, code))
    .limit(1);

  if (!sponsor) {
    return { bound: false, reason: 'Referral code not found' };
  }
  if (sponsor.id === targetUserId) {
    return { bound: false, reason: 'You cannot refer your own account' };
  }

  // Prevent referral cycles by walking up the sponsor's upline
  const visited = new Set<number>([targetUserId]);
  const uplineIds: number[] = [];
  let cursorId: number | null = sponsor.id;
  for (let hop = 0; hop < 60 && cursorId; hop++) {
    if (visited.has(cursorId)) {
      return { bound: false, reason: 'Circular referral link is not permitted' };
    }
    visited.add(cursorId);
    uplineIds.push(cursorId);
    const [node] = await pgDb
      .select({ referredByUserId: users.referredByUserId })
      .from(users)
      .where(eq(users.id, cursorId))
      .limit(1);
    cursorId = node?.referredByUserId ?? null;
  }

  await pgDb.transaction(async (tx) => {
    const [updatedTarget] = await tx
      .update(users)
      .set({ referredByUserId: sponsor.id })
      .where(and(eq(users.id, targetUserId), sql`${users.referredByUserId} IS NULL`))
      .returning({ id: users.id });

    if (updatedTarget) {
      await tx
        .update(users)
        .set({ directReferralsCount: sql`${users.directReferralsCount} + 1` })
        .where(eq(users.id, sponsor.id));
    }
  });

  // Re-evaluate rank milestones for the sponsor upline chain
  await evaluateRankRewardsForAncestors(uplineIds).catch((err) => {
    console.warn('[Referral] Post-bind rank check failed:', err);
  });

  return { bound: true, sponsorName: sponsor.name };
}

interface TeamTreeMetrics {
  teamSize: number;
  directs: number;
  teamPaidVolumePaise: number;
  downlineByLevel: Map<number, number[]>;
}

async function computeDownlineMetricsMap(maxDisplayLevels = 20): Promise<{
  usersById: Map<number, typeof users.$inferSelect>;
  childrenByParent: Map<number, number[]>;
  paidByUserKey: Map<string, number>;
}> {
  const allUsers = await pgDb.select().from(users);
  const usersById = new Map<number, typeof users.$inferSelect>();
  const childrenByParent = new Map<number, number[]>();

  for (const u of allUsers) {
    usersById.set(u.id, u);
    if (u.referredByUserId) {
      const list = childrenByParent.get(u.referredByUserId) || [];
      list.push(u.id);
      childrenByParent.set(u.referredByUserId, list);
    }
  }

  const paidRows = await pgDb
    .select({
      userId: payments.userId,
      totalInr: sql<number>`coalesce(sum(${payments.amountInr}), 0)::int`,
    })
    .from(payments)
    .where(eq(payments.status, 'paid'))
    .groupBy(payments.userId);

  const paidByUserKey = new Map<string, number>();
  for (const p of paidRows) {
    paidByUserKey.set(p.userId, (Number(p.totalInr) || 0) * 100);
  }

  void maxDisplayLevels;
  return { usersById, childrenByParent, paidByUserKey };
}

function measureUserTeam(
  rootUserId: number,
  usersById: Map<number, typeof users.$inferSelect>,
  childrenByParent: Map<number, number[]>,
  paidByUserKey: Map<string, number>,
  maxLevelsCap = 30
): TeamTreeMetrics {
  const downlineByLevel = new Map<number, number[]>();
  const visited = new Set<number>([rootUserId]);
  let frontier = childrenByParent.get(rootUserId) || [];
  let teamSize = 0;
  let teamPaidVolumePaise = 0;

  for (let lvl = 1; lvl <= maxLevelsCap && frontier.length > 0; lvl++) {
    const nextFrontier: number[] = [];
    const levelIds: number[] = [];
    for (const memberId of frontier) {
      if (visited.has(memberId)) continue;
      visited.add(memberId);
      levelIds.push(memberId);
      teamSize += 1;

      const member = usersById.get(memberId);
      if (member) {
        const bySerial = paidByUserKey.get(String(member.id)) || 0;
        const byUid = member.uid ? paidByUserKey.get(member.uid) || 0 : 0;
        teamPaidVolumePaise += bySerial + byUid;
      }

      const kids = childrenByParent.get(memberId);
      if (kids && kids.length > 0) {
        nextFrontier.push(...kids);
      }
    }
    if (levelIds.length > 0) {
      downlineByLevel.set(lvl, levelIds);
    }
    frontier = nextFrontier;
  }

  return {
    teamSize,
    directs: (childrenByParent.get(rootUserId) || []).length,
    teamPaidVolumePaise,
    downlineByLevel,
  };
}

export async function evaluateRankRewardsForAncestors(ancestorIds: number[]): Promise<void> {
  if (ancestorIds.length === 0) return;
  const settings = await getOrCreateReferralSettings();
  if (!settings.rankRewardsEnabled || settings.rankTiers.length === 0) return;

  const { usersById, childrenByParent, paidByUserKey } = await computeDownlineMetricsMap();
  const sortedTiers = [...settings.rankTiers].filter((t) => t.enabled);

  for (const ancestorId of ancestorIds) {
    const ancestor = usersById.get(ancestorId);
    if (!ancestor) continue;

    const metrics = measureUserTeam(ancestorId, usersById, childrenByParent, paidByUserKey, 60);
    const teamPaidInr = Math.floor(metrics.teamPaidVolumePaise / 100);

    let highestQualifiedTitle: string | null = null;

    for (const tier of sortedTiers) {
      const qualifies =
        metrics.directs >= tier.minDirects &&
        metrics.teamSize >= tier.minTeamSize &&
        teamPaidInr >= tier.minPaidVolumeInr;

      if (!qualifies) continue;
      highestQualifiedTitle = tier.title;

      if (tier.rewardInr <= 0) continue;
      const rewardPaise = tier.rewardInr * 100;
      const txKey = `rank_${ancestorId}_${tier.id}`;

      await pgDb.transaction(async (tx) => {
        const inserted = await tx
          .insert(referralCommissions)
          .values({
            txKey,
            beneficiaryUserId: ancestorId,
            beneficiaryName: ancestor.name,
            sourceUserId: ancestorId,
            sourceUserName: ancestor.name,
            contestTitle: `${tier.title} Milestone`,
            entryType: 'rank_reward',
            level: 0,
            percentBps: 0,
            baseAmountPaise: metrics.teamPaidVolumePaise,
            amountPaise: rewardPaise,
            rankTitle: tier.title,
            note: `Unlocked ${tier.title} (${metrics.directs} directs, ${metrics.teamSize} team, ₹${teamPaidInr} team volume)`,
          })
          .onConflictDoNothing({ target: referralCommissions.txKey })
          .returning({ id: referralCommissions.id });

        if (inserted.length > 0) {
          await tx
            .update(users)
            .set({
              walletBalancePaise: sql`${users.walletBalancePaise} + ${rewardPaise}`,
              totalRankRewardPaise: sql`${users.totalRankRewardPaise} + ${rewardPaise}`,
              currentRankTitle: tier.title,
            })
            .where(eq(users.id, ancestorId));
        }
      });
    }

    if (highestQualifiedTitle && highestQualifiedTitle !== ancestor.currentRankTitle) {
      await pgDb
        .update(users)
        .set({ currentRankTitle: highestQualifiedTitle })
        .where(eq(users.id, ancestorId));
    }
  }
}

export async function distributeReferralRewardsForPayment(payment: {
  userId: string;
  contestId: string;
  contestTitle: string;
  orderId: string;
  amountInr: number;
}): Promise<void> {
  if (!payment || payment.amountInr <= 0) return;

  const payer = await resolveNumericUser(payment.userId);
  if (!payer) return;

  const settings = await getOrCreateReferralSettings();
  const baseAmountPaise = Math.round(payment.amountInr * 100);

  // Collect upline chain (guarded against cycles)
  const uplineChain: Array<{ level: number; user: typeof users.$inferSelect }> = [];
  const visited = new Set<number>([payer.id]);
  let cursorId = payer.referredByUserId;

  const maxWalk = Math.max(settings.maxLevels, 60);
  for (let level = 1; level <= maxWalk && cursorId; level++) {
    if (visited.has(cursorId)) break;
    visited.add(cursorId);

    const [uplineUser] = await pgDb
      .select()
      .from(users)
      .where(eq(users.id, cursorId))
      .limit(1);

    if (!uplineUser) break;
    uplineChain.push({ level, user: uplineUser });
    cursorId = uplineUser.referredByUserId;
  }

  if (uplineChain.length === 0) return;

  if (settings.enabled) {
    await pgDb.transaction(async (tx) => {
      for (const node of uplineChain) {
        if (node.level > settings.maxLevels) break;
        const pct = Number(settings.levelPercents[node.level - 1] ?? 0);
        if (!Number.isFinite(pct) || pct <= 0) continue;

        const percentBps = Math.round(pct * 100);
        const amountPaise = Math.round((baseAmountPaise * percentBps) / 10000);
        if (amountPaise <= 0) continue;

        const txKey = `comm_${payment.orderId}_L${node.level}`;
        const inserted = await tx
          .insert(referralCommissions)
          .values({
            txKey,
            beneficiaryUserId: node.user.id,
            beneficiaryName: node.user.name,
            sourceUserId: payer.id,
            sourceUserName: payer.name,
            contestId: payment.contestId,
            contestTitle: payment.contestTitle,
            paymentOrderId: payment.orderId,
            entryType: 'referral_commission',
            level: node.level,
            percentBps,
            baseAmountPaise,
            amountPaise,
            note: `${getReferralLevelTitle(node.level)} (${pct}%) commission on ${payer.name}'s ₹${payment.amountInr} quiz entry`,
          })
          .onConflictDoNothing({ target: referralCommissions.txKey })
          .returning({ id: referralCommissions.id });

        if (inserted.length > 0) {
          await tx
            .update(users)
            .set({
              walletBalancePaise: sql`${users.walletBalancePaise} + ${amountPaise}`,
              totalReferralEarnedPaise: sql`${users.totalReferralEarnedPaise} + ${amountPaise}`,
            })
            .where(eq(users.id, node.user.id));
        }
      }
    });
  }

  await evaluateRankRewardsForAncestors(uplineChain.map((n) => n.user.id));
}

export async function getUserReferralDashboard(userIdOrUid: string) {
  const user = await resolveNumericUser(userIdOrUid);
  if (!user) {
    throw new Error('User not found');
  }

  const referralCode = await ensureUserReferralCode(user.id);
  const settings = await getOrCreateReferralSettings();
  const { usersById, childrenByParent, paidByUserKey } = await computeDownlineMetricsMap();
  const metrics = measureUserTeam(user.id, usersById, childrenByParent, paidByUserKey, Math.max(settings.maxLevels, 20));

  let sponsor: { name: string; referralCode: string } | null = null;
  if (user.referredByUserId) {
    const sp = usersById.get(user.referredByUserId);
    if (sp) {
      sponsor = {
        name: sp.name,
        referralCode: sp.referralCode || '',
      };
    }
  }

  const existingPaidOrders = await pgDb
    .select({ id: payments.id })
    .from(payments)
    .where(and(inArray(payments.userId, [String(user.id), user.uid]), eq(payments.status, 'paid')))
    .limit(1);

  const teamByLevel: Array<{
    level: number;
    percent: number;
    members: Array<{
      id: number;
      name: string;
      state: string;
      paidInr: number;
      joinedAt: string;
    }>;
  }> = [];

  for (let lvl = 1; lvl <= settings.maxLevels; lvl++) {
    const ids = metrics.downlineByLevel.get(lvl) || [];
    const members = ids
      .map((id) => usersById.get(id))
      .filter((m): m is NonNullable<typeof m> => Boolean(m))
      .map((m) => {
        const paidPaise =
          (paidByUserKey.get(String(m.id)) || 0) + (m.uid ? paidByUserKey.get(m.uid) || 0 : 0);
        return {
          id: m.id,
          name: m.name,
          state: m.state || 'India',
          paidInr: Math.round(paidPaise / 100),
          joinedAt: m.createdAt instanceof Date ? m.createdAt.toISOString() : String(m.createdAt),
        };
      });

    teamByLevel.push({
      level: lvl,
      percent: Number(settings.levelPercents[lvl - 1] ?? 0),
      members,
    });
  }

  const ledgerRows = await pgDb
    .select()
    .from(referralCommissions)
    .where(eq(referralCommissions.beneficiaryUserId, user.id))
    .orderBy(desc(referralCommissions.createdAt))
    .limit(50);

  const unlockedRankKeys = new Set(
    ledgerRows.filter((r) => r.entryType === 'rank_reward').map((r) => r.rankTitle || '')
  );

  const teamPaidVolumeInr = Math.round(metrics.teamPaidVolumePaise / 100);
  const rankRoadmap = settings.rankTiers.map((tier) => ({
    ...tier,
    unlocked:
      unlockedRankKeys.has(tier.title) ||
      (metrics.directs >= tier.minDirects &&
        metrics.teamSize >= tier.minTeamSize &&
        teamPaidVolumeInr >= tier.minPaidVolumeInr),
  }));

  const userWithdrawals = await pgDb
    .select()
    .from(withdrawalRequests)
    .where(eq(withdrawalRequests.userId, user.id))
    .orderBy(desc(withdrawalRequests.createdAt))
    .limit(30);

  return {
    referralCode,
    walletBalanceInr: Number((user.walletBalancePaise / 100).toFixed(2)),
    totalReferralEarnedInr: Number((user.totalReferralEarnedPaise / 100).toFixed(2)),
    totalRankRewardInr: Number((user.totalRankRewardPaise / 100).toFixed(2)),
    currentRankTitle: user.currentRankTitle || 'Member',
    directReferralsCount: metrics.directs,
    totalTeamSize: metrics.teamSize,
    teamPaidVolumeInr,
    sponsor,
    canBindReferralOnce: !user.referredByUserId && existingPaidOrders.length === 0,
    config: {
      enabled: settings.enabled,
      maxLevels: settings.maxLevels,
      levelPercents: settings.levelPercents,
      rankRewardsEnabled: settings.rankRewardsEnabled,
    },
    teamByLevel,
    rankRoadmap,
    withdrawals: userWithdrawals.map(mapWithdrawalRow),
    ledger: ledgerRows.map((row) => ({
      id: String(row.id),
      entryType: row.entryType,
      sourceUserName: row.sourceUserName,
      contestTitle: row.contestTitle,
      level: row.level,
      percent: Number((row.percentBps / 100).toFixed(2)),
      baseAmountInr: Number((row.baseAmountPaise / 100).toFixed(2)),
      amountInr: Number((row.amountPaise / 100).toFixed(2)),
      rankTitle: row.rankTitle || undefined,
      note: row.note,
      createdAt: row.createdAt instanceof Date ? row.createdAt.toISOString() : String(row.createdAt),
    })),
  };
}

export async function getAdminReferralOverview() {
  const settings = await getOrCreateReferralSettings();
  const { usersById, childrenByParent, paidByUserKey } = await computeDownlineMetricsMap();

  const allLedger = await pgDb
    .select()
    .from(referralCommissions)
    .orderBy(desc(referralCommissions.createdAt))
    .limit(60);

  const [totals] = await pgDb
    .select({
      totalReferralPaise: sql<number>`coalesce(sum(case when ${referralCommissions.entryType} = 'referral_commission' then ${referralCommissions.amountPaise} else 0 end), 0)::bigint`,
      totalRankPaise: sql<number>`coalesce(sum(case when ${referralCommissions.entryType} = 'rank_reward' then ${referralCommissions.amountPaise} else 0 end), 0)::bigint`,
      totalAdjustmentPaise: sql<number>`coalesce(sum(case when ${referralCommissions.entryType} = 'admin_adjustment' then ${referralCommissions.amountPaise} else 0 end), 0)::bigint`,
    })
    .from(referralCommissions);

  const leaders = Array.from(usersById.values())
    .filter((u) => u.role !== 'admin')
    .map((u) => {
      const m = measureUserTeam(u.id, usersById, childrenByParent, paidByUserKey, settings.maxLevels);
      return {
        userId: String(u.id),
        name: u.name,
        email: u.email,
        referralCode: u.referralCode || '',
        currentRankTitle: u.currentRankTitle || 'Member',
        directs: m.directs,
        teamSize: m.teamSize,
        teamPaidInr: Math.round(m.teamPaidVolumePaise / 100),
        walletBalanceInr: Number((u.walletBalancePaise / 100).toFixed(2)),
        totalEarnedInr: Number(
          ((u.totalReferralEarnedPaise + u.totalRankRewardPaise) / 100).toFixed(2)
        ),
      };
    })
    .sort((a, b) => b.totalEarnedInr - a.totalEarnedInr || b.teamSize - a.teamSize)
    .slice(0, 30);

  return {
    settings: {
      enabled: settings.enabled,
      maxLevels: settings.maxLevels,
      levelPercents: settings.levelPercents,
      rankRewardsEnabled: settings.rankRewardsEnabled,
      rankTiers: settings.rankTiers,
    },
    metrics: {
      totalReferralPaidInr: Number(((Number(totals?.totalReferralPaise) || 0) / 100).toFixed(2)),
      totalRankPaidInr: Number(((Number(totals?.totalRankPaise) || 0) / 100).toFixed(2)),
      totalAdjustmentInr: Number(((Number(totals?.totalAdjustmentPaise) || 0) / 100).toFixed(2)),
      referredUsersCount: Array.from(usersById.values()).filter((u) => Boolean(u.referredByUserId)).length,
    },
    leaders,
    ledger: allLedger.map((row) => ({
      id: String(row.id),
      beneficiaryName: row.beneficiaryName,
      sourceUserName: row.sourceUserName,
      entryType: row.entryType,
      level: row.level,
      percent: Number((row.percentBps / 100).toFixed(2)),
      amountInr: Number((row.amountPaise / 100).toFixed(2)),
      contestTitle: row.contestTitle,
      rankTitle: row.rankTitle || undefined,
      note: row.note,
      createdAt: row.createdAt instanceof Date ? row.createdAt.toISOString() : String(row.createdAt),
    })),
  };
}

export async function adminGrantManualReward(params: {
  targetUserId: string;
  amountInr: number;
  entryType: 'rank_reward' | 'admin_adjustment';
  rankTitle?: string;
  note: string;
}) {
  const target = await resolveNumericUser(params.targetUserId);
  if (!target) {
    throw new Error('Target scholar not found');
  }
  const amountPaise = Math.round(params.amountInr * 100);
  if (amountPaise === 0) {
    throw new Error('Amount must be non-zero');
  }
  if (target.walletBalancePaise + amountPaise < 0) {
    throw new Error('Wallet balance cannot go below ₹0');
  }

  const txKey = `adm_${target.id}_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
  await pgDb.transaction(async (tx) => {
    await tx.insert(referralCommissions).values({
      txKey,
      beneficiaryUserId: target.id,
      beneficiaryName: target.name,
      sourceUserId: target.id,
      sourceUserName: 'IBS Admin',
      contestTitle: params.rankTitle || 'Admin Adjustment',
      entryType: params.entryType,
      level: 0,
      percentBps: 0,
      baseAmountPaise: 0,
      amountPaise,
      rankTitle: params.rankTitle || null,
      note: params.note,
    });

    await tx
      .update(users)
      .set({
        walletBalancePaise: sql`${users.walletBalancePaise} + ${amountPaise}`,
        ...(params.entryType === 'rank_reward'
          ? {
              totalRankRewardPaise: sql`${users.totalRankRewardPaise} + ${amountPaise}`,
              ...(params.rankTitle ? { currentRankTitle: params.rankTitle } : {}),
            }
          : {}),
      })
      .where(eq(users.id, target.id));
  });

  return { ok: true, txKey };
}

function mapWithdrawalRow(row: typeof withdrawalRequests.$inferSelect) {
  return {
    id: String(row.id),
    userId: String(row.userId),
    userName: row.userName,
    userEmail: row.userEmail,
    amountInr: Number((row.amountPaise / 100).toFixed(2)),
    payoutMethod: row.payoutMethod as 'upi' | 'bank',
    upiId: row.upiId || undefined,
    bankName: row.bankName || undefined,
    accountHolder: row.accountHolder || undefined,
    accountNumber: row.accountNumber || undefined,
    ifscCode: row.ifscCode || undefined,
    status: row.status as 'pending' | 'approved' | 'rejected',
    payoutReference: row.payoutReference || undefined,
    adminNote: row.adminNote || undefined,
    reviewedBy: row.reviewedBy || undefined,
    createdAt: row.createdAt instanceof Date ? row.createdAt.toISOString() : String(row.createdAt),
    reviewedAt: row.reviewedAt
      ? row.reviewedAt instanceof Date
        ? row.reviewedAt.toISOString()
        : String(row.reviewedAt)
      : undefined,
  };
}

export async function createWithdrawalRequest(params: {
  userIdOrUid: string;
  amountInr: number;
  payoutMethod: 'upi' | 'bank';
  upiId?: string;
  bankName?: string;
  accountHolder?: string;
  accountNumber?: string;
  ifscCode?: string;
}) {
  const user = await resolveNumericUser(params.userIdOrUid);
  if (!user) {
    throw new Error('User account not found');
  }

  const amountPaise = Math.round(params.amountInr * 100);
  if (!Number.isFinite(amountPaise) || amountPaise < 5000) {
    throw new Error('Minimum withdrawal amount is ₹50');
  }

  const created = await pgDb.transaction(async (tx) => {
    const [debitedUser] = await tx
      .update(users)
      .set({
        walletBalancePaise: sql`${users.walletBalancePaise} - ${amountPaise}`,
      })
      .where(and(eq(users.id, user.id), gte(users.walletBalancePaise, amountPaise)))
      .returning({
        id: users.id,
        walletBalancePaise: users.walletBalancePaise,
      });

    if (!debitedUser) {
      throw new Error('Insufficient wallet balance for this withdrawal amount');
    }

    const [inserted] = await tx
      .insert(withdrawalRequests)
      .values({
        userId: user.id,
        userName: user.name,
        userEmail: user.email,
        amountPaise,
        payoutMethod: params.payoutMethod,
        upiId: (params.upiId || '').trim(),
        bankName: (params.bankName || '').trim(),
        accountHolder: (params.accountHolder || '').trim(),
        accountNumber: (params.accountNumber || '').trim(),
        ifscCode: (params.ifscCode || '').trim().toUpperCase(),
        status: 'pending',
      })
      .returning();

    const destLabel =
      params.payoutMethod === 'upi'
        ? `UPI (${(params.upiId || '').trim()})`
        : `Bank A/C ${(params.accountNumber || '').trim().slice(-4)}`;

    await tx.insert(referralCommissions).values({
      txKey: `wdr_req_${inserted.id}`,
      beneficiaryUserId: user.id,
      beneficiaryName: user.name,
      sourceUserId: user.id,
      sourceUserName: user.name,
      contestTitle: 'Wallet Withdrawal Request',
      entryType: 'withdrawal_request',
      level: 0,
      percentBps: 0,
      baseAmountPaise: amountPaise,
      amountPaise: -amountPaise,
      note: `Withdrawal request #${inserted.id} via ${destLabel} (Pending Admin Payout)`,
    });

    return {
      withdrawal: mapWithdrawalRow(inserted),
      walletBalanceInr: Number((debitedUser.walletBalancePaise / 100).toFixed(2)),
    };
  });

  return created;
}

export async function listUserWithdrawals(userIdOrUid: string) {
  const user = await resolveNumericUser(userIdOrUid);
  if (!user) return [];
  const rows = await pgDb
    .select()
    .from(withdrawalRequests)
    .where(eq(withdrawalRequests.userId, user.id))
    .orderBy(desc(withdrawalRequests.createdAt))
    .limit(50);
  return rows.map(mapWithdrawalRow);
}

export async function listAllWithdrawals() {
  const rows = await pgDb
    .select()
    .from(withdrawalRequests)
    .orderBy(desc(withdrawalRequests.createdAt))
    .limit(120);

  const priority: Record<string, number> = { pending: 0, approved: 1, rejected: 2 };
  return rows
    .map(mapWithdrawalRow)
    .sort((a, b) => (priority[a.status] ?? 9) - (priority[b.status] ?? 9));
}

export async function approveWithdrawalRequest(params: {
  id: string;
  adminEmail: string;
  payoutReference?: string;
  adminNote?: string;
}) {
  const numId = Number(params.id);
  if (!Number.isInteger(numId) || numId <= 0) {
    throw new Error('Invalid withdrawal request ID');
  }

  const [updated] = await pgDb
    .update(withdrawalRequests)
    .set({
      status: 'approved',
      payoutReference: (params.payoutReference || '').trim(),
      adminNote: (params.adminNote || 'Payout sent successfully').trim(),
      reviewedBy: params.adminEmail,
      reviewedAt: new Date(),
    })
    .where(and(eq(withdrawalRequests.id, numId), eq(withdrawalRequests.status, 'pending')))
    .returning();

  if (!updated) {
    throw new Error('Withdrawal request not found or already processed');
  }

  return mapWithdrawalRow(updated);
}

export async function rejectWithdrawalRequest(params: {
  id: string;
  adminEmail: string;
  adminNote?: string;
}) {
  const numId = Number(params.id);
  if (!Number.isInteger(numId) || numId <= 0) {
    throw new Error('Invalid withdrawal request ID');
  }

  const reason =
    (params.adminNote || '').trim() ||
    'Payout details could not be verified. Amount refunded to your wallet.';

  const updated = await pgDb.transaction(async (tx) => {
    const [rejected] = await tx
      .update(withdrawalRequests)
      .set({
        status: 'rejected',
        adminNote: reason,
        reviewedBy: params.adminEmail,
        reviewedAt: new Date(),
      })
      .where(and(eq(withdrawalRequests.id, numId), eq(withdrawalRequests.status, 'pending')))
      .returning();

    if (!rejected) {
      throw new Error('Withdrawal request not found or already processed');
    }

    const [refundInserted] = await tx
      .insert(referralCommissions)
      .values({
        txKey: `wdr_ref_${rejected.id}`,
        beneficiaryUserId: rejected.userId,
        beneficiaryName: rejected.userName,
        sourceUserId: rejected.userId,
        sourceUserName: 'IBS Admin',
        contestTitle: 'Withdrawal Refund',
        entryType: 'withdrawal_refund',
        level: 0,
        percentBps: 0,
        baseAmountPaise: rejected.amountPaise,
        amountPaise: rejected.amountPaise,
        note: `Refund for rejected withdrawal #${rejected.id}: ${reason}`,
      })
      .onConflictDoNothing({ target: referralCommissions.txKey })
      .returning({ id: referralCommissions.id });

    if (refundInserted) {
      await tx
        .update(users)
        .set({
          walletBalancePaise: sql`${users.walletBalancePaise} + ${rejected.amountPaise}`,
        })
        .where(eq(users.id, rejected.userId));
    }

    return rejected;
  });

  return mapWithdrawalRow(updated);
}

