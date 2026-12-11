import crypto from 'crypto';
import { and, desc, eq, gte, inArray, ne, sql } from 'drizzle-orm';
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
export const DEFAULT_SPONSOR_PERCENT = 5;
export const DEFAULT_INCOME_SHARE_PERCENTS = [6, 6, 6];

let schemaReadyPromise: Promise<void> | null = null;

async function ensureReferralSchemaReady(): Promise<void> {
  if (!schemaReadyPromise) {
    schemaReadyPromise = (async () => {
      const existingCols = await pgDb.execute(sql`
        SELECT column_name
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = 'referral_settings'
          AND column_name IN (
            'sponsor_enabled',
            'sponsor_percent_bps',
            'income_share_enabled',
            'income_share_max_levels',
            'income_share_percents'
          );
      `);
      if ((existingCols.rows?.length ?? 0) >= 5) {
        return;
      }
      await pgDb.execute(sql`
        ALTER TABLE referral_settings
          ADD COLUMN IF NOT EXISTS sponsor_enabled boolean NOT NULL DEFAULT true,
          ADD COLUMN IF NOT EXISTS sponsor_percent_bps integer NOT NULL DEFAULT 500,
          ADD COLUMN IF NOT EXISTS income_share_enabled boolean NOT NULL DEFAULT true,
          ADD COLUMN IF NOT EXISTS income_share_max_levels integer NOT NULL DEFAULT 3,
          ADD COLUMN IF NOT EXISTS income_share_percents jsonb NOT NULL DEFAULT '[6, 6, 6]'::jsonb;
      `);
    })().catch((err) => {
      schemaReadyPromise = null;
      throw err;
    });
  }
  await schemaReadyPromise;
}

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

export const REFERRAL_UNLOCK_MIN_PACKAGE_INR = 100;

export async function hasUnlocked100PackageReferral(user: {
  id: number;
  uid?: string | null;
}): Promise<boolean> {
  const userKeys = Array.from(
    new Set([String(user.id), user.uid || ''].filter((k) => k.length > 0))
  );
  if (userKeys.length === 0) return false;

  const rows = await pgDb
    .select({ id: payments.id })
    .from(payments)
    .where(
      and(
        inArray(payments.userId, userKeys),
        eq(payments.status, 'paid'),
        gte(payments.amountInr, REFERRAL_UNLOCK_MIN_PACKAGE_INR),
        ne(payments.gateway, 'free_test')
      )
    )
    .limit(1);

  return rows.length > 0;
}

export async function getUserReferralAccess(userIdOrUid: string): Promise<{
  unlocked: boolean;
  referralCode: string;
}> {
  const user = await resolveNumericUser(userIdOrUid);
  if (!user) {
    return { unlocked: false, referralCode: '' };
  }
  const unlocked = await hasUnlocked100PackageReferral(user);
  if (!unlocked) {
    return { unlocked: false, referralCode: '' };
  }
  const referralCode = await ensureUserReferralCode(user.id);
  return { unlocked: true, referralCode };
}

export interface FormattedReferralSettings {
  id: number;
  enabled: boolean;
  maxLevels: number;
  levelPercents: number[];
  sponsorEnabled: boolean;
  sponsorPercent: number;
  incomeShareEnabled: boolean;
  incomeShareMaxLevels: number;
  incomeSharePercents: number[];
  rankRewardsEnabled: boolean;
  rankTiers: RankRewardTierRecord[];
}

function normalizePercentArray(raw: unknown, count: number, fallbackList: number[], defaultTail: number): number[] {
  const arr = Array.isArray(raw) ? raw : [];
  const out: number[] = [];
  for (let i = 0; i < count; i++) {
    const val = Number(arr[i] ?? fallbackList[i] ?? defaultTail);
    const clamped = Number.isFinite(val) ? Math.max(0, Math.min(50, Math.round(val * 100) / 100)) : defaultTail;
    out.push(clamped);
  }
  return out;
}

function formatReferralSettings(row: typeof referralSettings.$inferSelect): FormattedReferralSettings {
  const maxLevels = Math.max(1, Math.min(50, Number(row.maxLevels) || 3));
  const incomeShareMaxLevels = Math.max(1, Math.min(50, Number(row.incomeShareMaxLevels) || 3));
  const rawSponsorBps = Number.isFinite(Number(row.sponsorPercentBps)) ? Number(row.sponsorPercentBps) : 500;
  return {
    id: row.id,
    enabled: Boolean(row.enabled),
    maxLevels,
    levelPercents: normalizePercentArray(row.levelPercents, maxLevels, DEFAULT_LEVEL_PERCENTS, 1),
    sponsorEnabled: row.sponsorEnabled !== false,
    sponsorPercent: Math.max(0, Math.min(50, Number((rawSponsorBps / 100).toFixed(2)))),
    incomeShareEnabled: row.incomeShareEnabled !== false,
    incomeShareMaxLevels,
    incomeSharePercents: normalizePercentArray(
      row.incomeSharePercents,
      incomeShareMaxLevels,
      DEFAULT_INCOME_SHARE_PERCENTS,
      6
    ),
    rankRewardsEnabled: Boolean(row.rankRewardsEnabled),
    rankTiers: Array.isArray(row.rankTiers) ? row.rankTiers : DEFAULT_RANK_TIERS,
  };
}

export async function getOrCreateReferralSettings(): Promise<FormattedReferralSettings> {
  await ensureReferralSchemaReady();
  const [row] = await pgDb.select().from(referralSettings).limit(1);
  if (row) {
    return formatReferralSettings(row);
  }
  const [inserted] = await pgDb
    .insert(referralSettings)
    .values({
      enabled: true,
      maxLevels: 3,
      levelPercents: DEFAULT_LEVEL_PERCENTS,
      sponsorEnabled: true,
      sponsorPercentBps: DEFAULT_SPONSOR_PERCENT * 100,
      incomeShareEnabled: true,
      incomeShareMaxLevels: 3,
      incomeSharePercents: DEFAULT_INCOME_SHARE_PERCENTS,
      rankRewardsEnabled: true,
      rankTiers: DEFAULT_RANK_TIERS,
    })
    .returning();
  return formatReferralSettings(inserted);
}

export async function updateReferralSettings(input: {
  enabled: boolean;
  maxLevels: number;
  levelPercents: number[];
  sponsorEnabled?: boolean;
  sponsorPercent?: number;
  incomeShareEnabled?: boolean;
  incomeShareMaxLevels?: number;
  incomeSharePercents?: number[];
  rankRewardsEnabled: boolean;
  rankTiers: RankRewardTierRecord[];
}): Promise<FormattedReferralSettings> {
  const current = await getOrCreateReferralSettings();
  const maxLevels = Math.max(1, Math.min(50, Math.round(input.maxLevels)));
  const sponsorEnabled = input.sponsorEnabled !== undefined ? Boolean(input.sponsorEnabled) : current.sponsorEnabled;
  const rawSponsorPct = input.sponsorPercent !== undefined ? Number(input.sponsorPercent) : current.sponsorPercent;
  const sponsorPercent = Math.max(0, Math.min(50, Math.round((Number.isFinite(rawSponsorPct) ? rawSponsorPct : 0) * 100) / 100));
  const sponsorPercentBps = Math.round(sponsorPercent * 100);

  const normalizedPercents: number[] = [];
  for (let i = 0; i < maxLevels; i++) {
    const rawVal = Number(input.levelPercents[i] ?? (i === 0 ? 5 : Math.max(0.25, 5 - i)));
    const clamped = Math.max(0, Math.min(50, Math.round((Number.isFinite(rawVal) ? rawVal : 0) * 100) / 100));
    normalizedPercents.push(clamped);
  }

  const totalEntryPct = (sponsorEnabled ? sponsorPercent : 0) + normalizedPercents.reduce((sum, v) => sum + v, 0);
  if (totalEntryPct > 80) {
    throw new Error(`Combined Sponsor + Level commission (${totalEntryPct.toFixed(2)}%) cannot exceed 80% of entry fee`);
  }

  const incomeShareEnabled =
    input.incomeShareEnabled !== undefined ? Boolean(input.incomeShareEnabled) : current.incomeShareEnabled;
  const incomeShareMaxLevels = Math.max(
    1,
    Math.min(50, Math.round(input.incomeShareMaxLevels ?? current.incomeShareMaxLevels))
  );
  const rawShareArr = Array.isArray(input.incomeSharePercents)
    ? input.incomeSharePercents
    : current.incomeSharePercents;
  const normalizedIncomeSharePercents: number[] = [];
  for (let i = 0; i < incomeShareMaxLevels; i++) {
    const rawVal = Number(rawShareArr[i] ?? 6);
    const clamped = Math.max(0, Math.min(50, Math.round((Number.isFinite(rawVal) ? rawVal : 0) * 100) / 100));
    normalizedIncomeSharePercents.push(clamped);
  }

  const totalIncomeSharePct = normalizedIncomeSharePercents.reduce((sum, v) => sum + v, 0);
  if (totalIncomeSharePct > 80) {
    throw new Error(`Combined Team Income Share (${totalIncomeSharePct.toFixed(2)}%) cannot exceed 80%`);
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
      sponsorEnabled,
      sponsorPercentBps,
      incomeShareEnabled,
      incomeShareMaxLevels,
      incomeSharePercents: normalizedIncomeSharePercents,
      rankRewardsEnabled: Boolean(input.rankRewardsEnabled),
      rankTiers: cleanTiers,
      updatedAt: new Date(),
    })
    .where(eq(referralSettings.id, current.id))
    .returning();

  return formatReferralSettings(updated);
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

  const sponsorUnlocked = await hasUnlocked100PackageReferral(sponsor);
  if (!sponsorUnlocked) {
    return {
      bound: false,
      reason: 'This referral code is not active yet. Only ₹100 package members can refer others.',
    };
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

export async function distributeIncomeShareForEarning(params: {
  sourceTxKey: string;
  earnerUserId: number;
  earnerName: string;
  amountPaise: number;
  contestTitle?: string;
  settings?: FormattedReferralSettings;
}): Promise<{ creditsIssued: number; totalDistributedPaise: number }> {
  if (!params.sourceTxKey || params.amountPaise <= 0) {
    return { creditsIssued: 0, totalDistributedPaise: 0 };
  }
  const settings = params.settings ?? (await getOrCreateReferralSettings());
  if (!settings.incomeShareEnabled || settings.incomeShareMaxLevels < 1) {
    return { creditsIssued: 0, totalDistributedPaise: 0 };
  }

  const [earner] = await pgDb
    .select({ id: users.id, name: users.name, referredByUserId: users.referredByUserId })
    .from(users)
    .where(eq(users.id, params.earnerUserId))
    .limit(1);

  if (!earner || !earner.referredByUserId) {
    return { creditsIssued: 0, totalDistributedPaise: 0 };
  }

  const uplineChain: Array<{ level: number; user: typeof users.$inferSelect }> = [];
  const visited = new Set<number>([earner.id]);
  let cursorId: number | null = earner.referredByUserId;

  for (let level = 1; level <= settings.incomeShareMaxLevels && cursorId; level++) {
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

  if (uplineChain.length === 0) {
    return { creditsIssued: 0, totalDistributedPaise: 0 };
  }

  let creditsIssued = 0;
  let totalDistributedPaise = 0;

  await pgDb.transaction(async (tx) => {
    for (const node of uplineChain) {
      const pct = Number(settings.incomeSharePercents[node.level - 1] ?? 0);
      if (!Number.isFinite(pct) || pct <= 0) continue;

      const percentBps = Math.round(pct * 100);
      const sharePaise = Math.round((params.amountPaise * percentBps) / 10000);
      if (sharePaise <= 0) continue;

      const txKey = `inc_${params.sourceTxKey}_L${node.level}`;
      const inserted = await tx
        .insert(referralCommissions)
        .values({
          txKey,
          beneficiaryUserId: node.user.id,
          beneficiaryName: node.user.name,
          sourceUserId: earner.id,
          sourceUserName: params.earnerName || earner.name,
          contestTitle: params.contestTitle || 'Monthly Team Income Share',
          entryType: 'income_override',
          level: node.level,
          percentBps,
          baseAmountPaise: params.amountPaise,
          amountPaise: sharePaise,
          note: `Team Income Share Level ${node.level} (${pct}%) on ${params.earnerName || earner.name}'s ₹${(params.amountPaise / 100).toFixed(2)} earning`,
        })
        .onConflictDoNothing({ target: referralCommissions.txKey })
        .returning({ id: referralCommissions.id });

      if (inserted.length > 0) {
        creditsIssued += 1;
        totalDistributedPaise += sharePaise;
        await tx
          .update(users)
          .set({
            walletBalancePaise: sql`${users.walletBalancePaise} + ${sharePaise}`,
            totalReferralEarnedPaise: sql`${users.totalReferralEarnedPaise} + ${sharePaise}`,
          })
          .where(eq(users.id, node.user.id));
      }
    }
  });

  return { creditsIssued, totalDistributedPaise };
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
    const newlyUnlocked: Array<{ txKey: string; rewardPaise: number; title: string }> = [];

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

      const wasInserted = await pgDb.transaction(async (tx) => {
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
          return true;
        }
        return false;
      });

      if (wasInserted) {
        newlyUnlocked.push({ txKey, rewardPaise, title: tier.title });
      }
    }

    if (highestQualifiedTitle && highestQualifiedTitle !== ancestor.currentRankTitle) {
      await pgDb
        .update(users)
        .set({ currentRankTitle: highestQualifiedTitle })
        .where(eq(users.id, ancestorId));
    }

    for (const unlocked of newlyUnlocked) {
      await distributeIncomeShareForEarning({
        sourceTxKey: unlocked.txKey,
        earnerUserId: ancestorId,
        earnerName: ancestor.name,
        amountPaise: unlocked.rewardPaise,
        contestTitle: `${unlocked.title} Milestone`,
        settings,
      });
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

  const maxWalk = Math.max(settings.maxLevels, settings.incomeShareMaxLevels, 60);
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

  const creditedForIncomeShare: Array<{
    txKey: string;
    earnerUserId: number;
    earnerName: string;
    amountPaise: number;
    contestTitle: string;
  }> = [];

  await pgDb.transaction(async (tx) => {
    // 1. Direct Sponsor Income (e.g. 5% to immediate sponsor)
    if (settings.sponsorEnabled && settings.sponsorPercent > 0 && uplineChain[0]) {
      const directSponsor = uplineChain[0].user;
      const sponsorPct = settings.sponsorPercent;
      const sponsorBps = Math.round(sponsorPct * 100);
      const sponsorPaise = Math.round((baseAmountPaise * sponsorBps) / 10000);
      if (sponsorPaise > 0) {
        const sponsorTxKey = `sponsor_${payment.orderId}`;
        const insertedSponsor = await tx
          .insert(referralCommissions)
          .values({
            txKey: sponsorTxKey,
            beneficiaryUserId: directSponsor.id,
            beneficiaryName: directSponsor.name,
            sourceUserId: payer.id,
            sourceUserName: payer.name,
            contestId: payment.contestId,
            contestTitle: payment.contestTitle,
            paymentOrderId: payment.orderId,
            entryType: 'sponsor_income',
            level: 1,
            percentBps: sponsorBps,
            baseAmountPaise,
            amountPaise: sponsorPaise,
            note: `Sponsor Income (${sponsorPct}%) on ${payer.name}'s ₹${payment.amountInr} quiz entry`,
          })
          .onConflictDoNothing({ target: referralCommissions.txKey })
          .returning({ id: referralCommissions.id });

        if (insertedSponsor.length > 0) {
          await tx
            .update(users)
            .set({
              walletBalancePaise: sql`${users.walletBalancePaise} + ${sponsorPaise}`,
              totalReferralEarnedPaise: sql`${users.totalReferralEarnedPaise} + ${sponsorPaise}`,
            })
            .where(eq(users.id, directSponsor.id));

          creditedForIncomeShare.push({
            txKey: sponsorTxKey,
            earnerUserId: directSponsor.id,
            earnerName: directSponsor.name,
            amountPaise: sponsorPaise,
            contestTitle: payment.contestTitle,
          });
        }
      }
    }

    // 2. Multi-Level Ambassador Commissions (Level 1: 5%, Level 2: 7%, Level 3: 10%, etc.)
    if (settings.enabled) {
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

          creditedForIncomeShare.push({
            txKey,
            earnerUserId: node.user.id,
            earnerName: node.user.name,
            amountPaise,
            contestTitle: payment.contestTitle,
          });
        }
      }
    }
  });

  // 3. Distribute 3-Level Team Income Share (e.g. 6% x 3 levels) on each member's earned income
  for (const item of creditedForIncomeShare) {
    await distributeIncomeShareForEarning({
      sourceTxKey: item.txKey,
      earnerUserId: item.earnerUserId,
      earnerName: item.earnerName,
      amountPaise: item.amountPaise,
      contestTitle: item.contestTitle,
      settings,
    });
  }

  await evaluateRankRewardsForAncestors(uplineChain.map((n) => n.user.id));
}

export async function getUserReferralDashboard(userIdOrUid: string) {
  const user = await resolveNumericUser(userIdOrUid);
  if (!user) {
    throw new Error('User not found');
  }

  const referralUnlocked = await hasUnlocked100PackageReferral(user);
  const referralCode = referralUnlocked ? await ensureUserReferralCode(user.id) : '';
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

  const istNow = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
  }).format(new Date());
  const currentMonthKey = istNow.slice(0, 7);

  const [monthlyPrimaryRow] = await pgDb
    .select({
      totalPaise: sql<number>`coalesce(sum(${referralCommissions.amountPaise}), 0)::bigint`,
    })
    .from(referralCommissions)
    .where(
      and(
        eq(referralCommissions.beneficiaryUserId, user.id),
        inArray(referralCommissions.entryType, ['sponsor_income', 'referral_commission', 'rank_reward', 'admin_adjustment']),
        gte(referralCommissions.amountPaise, 1),
        sql`to_char(${referralCommissions.createdAt} AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM') = ${currentMonthKey}`
      )
    );

  const [incomeShareTotalsRow] = await pgDb
    .select({
      totalPaise: sql<number>`coalesce(sum(${referralCommissions.amountPaise}), 0)::bigint`,
    })
    .from(referralCommissions)
    .where(
      and(
        eq(referralCommissions.beneficiaryUserId, user.id),
        eq(referralCommissions.entryType, 'income_override')
      )
    );

  return {
    referralUnlocked,
    referralCode,
    walletBalanceInr: Number((user.walletBalancePaise / 100).toFixed(2)),
    bonusBalanceInr: Number(((user.bonusBalancePaise ?? 0) / 100).toFixed(2)),
    checkinDaysCount: user.checkinDaysCount ?? 0,
    totalReferralEarnedInr: Number((user.totalReferralEarnedPaise / 100).toFixed(2)),
    totalRankRewardInr: Number((user.totalRankRewardPaise / 100).toFixed(2)),
    thisMonthEarningInr: Number(((Number(monthlyPrimaryRow?.totalPaise) || 0) / 100).toFixed(2)),
    totalIncomeShareEarnedInr: Number(((Number(incomeShareTotalsRow?.totalPaise) || 0) / 100).toFixed(2)),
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
      sponsorEnabled: settings.sponsorEnabled,
      sponsorPercent: settings.sponsorPercent,
      incomeShareEnabled: settings.incomeShareEnabled,
      incomeShareMaxLevels: settings.incomeShareMaxLevels,
      incomeSharePercents: settings.incomeSharePercents,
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
      totalReferralPaise: sql<number>`coalesce(sum(case when ${referralCommissions.entryType} in ('referral_commission', 'sponsor_income') then ${referralCommissions.amountPaise} else 0 end), 0)::bigint`,
      totalIncomeSharePaise: sql<number>`coalesce(sum(case when ${referralCommissions.entryType} = 'income_override' then ${referralCommissions.amountPaise} else 0 end), 0)::bigint`,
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
      sponsorEnabled: settings.sponsorEnabled,
      sponsorPercent: settings.sponsorPercent,
      incomeShareEnabled: settings.incomeShareEnabled,
      incomeShareMaxLevels: settings.incomeShareMaxLevels,
      incomeSharePercents: settings.incomeSharePercents,
      rankRewardsEnabled: settings.rankRewardsEnabled,
      rankTiers: settings.rankTiers,
    },
    metrics: {
      totalReferralPaidInr: Number(((Number(totals?.totalReferralPaise) || 0) / 100).toFixed(2)),
      totalIncomeSharePaidInr: Number(((Number(totals?.totalIncomeSharePaise) || 0) / 100).toFixed(2)),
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

  if (amountPaise > 0) {
    await distributeIncomeShareForEarning({
      sourceTxKey: txKey,
      earnerUserId: target.id,
      earnerName: target.name,
      amountPaise,
      contestTitle: params.rankTitle || 'Monthly / Wallet Bonus Earning',
    });
  }

  return { ok: true, txKey };
}

export async function settleMonthlyIncomeShare(monthKeyInput?: string): Promise<{
  month: string;
  processedSourceEntries: number;
  creditsIssued: number;
  totalDistributedInr: number;
}> {
  const settings = await getOrCreateReferralSettings();
  const defaultMonth = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
  })
    .format(new Date())
    .slice(0, 7);

  const month =
    monthKeyInput && /^\d{4}-\d{2}$/.test(monthKeyInput.trim())
      ? monthKeyInput.trim()
      : defaultMonth;

  const sourceRows = await pgDb
    .select()
    .from(referralCommissions)
    .where(
      and(
        inArray(referralCommissions.entryType, [
          'sponsor_income',
          'referral_commission',
          'rank_reward',
          'admin_adjustment',
        ]),
        gte(referralCommissions.amountPaise, 1),
        sql`to_char(${referralCommissions.createdAt} AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM') = ${month}`
      )
    );

  let creditsIssued = 0;
  let totalDistributedPaise = 0;

  for (const row of sourceRows) {
    const res = await distributeIncomeShareForEarning({
      sourceTxKey: row.txKey,
      earnerUserId: row.beneficiaryUserId,
      earnerName: row.beneficiaryName,
      amountPaise: row.amountPaise,
      contestTitle: row.contestTitle || `Monthly Income (${month})`,
      settings,
    });
    creditsIssued += res.creditsIssued;
    totalDistributedPaise += res.totalDistributedPaise;
  }

  return {
    month,
    processedSourceEntries: sourceRows.length,
    creditsIssued,
    totalDistributedInr: Number((totalDistributedPaise / 100).toFixed(2)),
  };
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

