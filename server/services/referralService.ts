import crypto from 'crypto';
import { and, desc, eq, gte, inArray, ne, or, sql } from 'drizzle-orm';
import { pgDb } from '../../src/db/index.ts';
import {
  giftClaims,
  payments,
  referralCommissions,
  referralSettings,
  users,
  withdrawalRequests,
  type RankRewardTierRecord,
  type StudentGiftTierRecord,
} from '../../src/db/schema.ts';
import { getReferralLevelTitle } from '../../src/lib/referralLevels.ts';

export const DEFAULT_LEVEL_PERCENTS = [5, 7, 10];
export const DEFAULT_SPONSOR_PERCENT = 5;
export const DEFAULT_INCOME_SHARE_PERCENTS = [6, 6, 6];

export const DEFAULT_STUDENT_REWARD_PKG30_INR = 5;
export const DEFAULT_STUDENT_REWARD_PKG50_INR = 8;
export const DEFAULT_STUDENT_REWARD_PKG100_INR = 15;

export const DEFAULT_STUDENT_GIFT_CATALOG: StudentGiftTierRecord[] = [
  {
    id: 'gift_exam_pass',
    title: 'Free ₹50 Exam Pass / Topper E-Notes',
    description: 'Instant digital pass for ₹50 Gold Scholarship Contest or Topper E-Notes PDF',
    costInr: 50,
    badge: 'Digital',
    enabled: true,
  },
  {
    id: 'gift_study_kit',
    title: 'IBS Branded Diary & Pen Study Kit',
    description: 'Official IBS A5 hardcover study diary and smooth gel pen combo',
    costInr: 150,
    badge: 'Kit',
    enabled: true,
  },
  {
    id: 'gift_desk_lamp',
    title: 'LED Study Desk Lamp / Prep Book Pack',
    description: 'Rechargeable eye-care study lamp or Class 5–12 exam prep book set',
    costInr: 350,
    badge: 'Study',
    enabled: true,
  },
  {
    id: 'gift_backpack',
    title: 'Premium College Backpack / Neckband',
    description: 'Durable student laptop backpack or wireless audio neckband',
    costInr: 700,
    badge: 'Gear',
    enabled: true,
  },
  {
    id: 'gift_smartwatch',
    title: 'Student Smartwatch / Bluetooth Headphones',
    description: 'Smart fitness watch or over-ear wireless Bluetooth headphones',
    costInr: 1500,
    badge: 'Mega',
    enabled: true,
  },
];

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
            'income_share_percents',
            'student_referral_enabled',
            'student_reward_pkg30_paise',
            'student_reward_pkg50_paise',
            'student_reward_pkg100_paise',
            'student_gifts_enabled',
            'student_gift_catalog',
            'withdrawals_enabled',
            'min_withdrawal_inr',
            'max_withdrawal_inr',
            'withdrawal_charge_bps',
            'withdrawal_note'
          );
      `);
      const colNames = new Set(
        (existingCols.rows || []).map((r) => String((r as { column_name?: string }).column_name || ''))
      );
      const hadGiftCol = colNames.has('student_gift_catalog');

      if (colNames.size < 16) {
        await pgDb.execute(sql`
          ALTER TABLE referral_settings
            ADD COLUMN IF NOT EXISTS sponsor_enabled boolean NOT NULL DEFAULT true,
            ADD COLUMN IF NOT EXISTS sponsor_percent_bps integer NOT NULL DEFAULT 500,
            ADD COLUMN IF NOT EXISTS income_share_enabled boolean NOT NULL DEFAULT true,
            ADD COLUMN IF NOT EXISTS income_share_max_levels integer NOT NULL DEFAULT 3,
            ADD COLUMN IF NOT EXISTS income_share_percents jsonb NOT NULL DEFAULT '[6, 6, 6]'::jsonb,
            ADD COLUMN IF NOT EXISTS student_referral_enabled boolean NOT NULL DEFAULT true,
            ADD COLUMN IF NOT EXISTS student_reward_pkg30_paise integer NOT NULL DEFAULT 500,
            ADD COLUMN IF NOT EXISTS student_reward_pkg50_paise integer NOT NULL DEFAULT 800,
            ADD COLUMN IF NOT EXISTS student_reward_pkg100_paise integer NOT NULL DEFAULT 1500,
            ADD COLUMN IF NOT EXISTS student_gifts_enabled boolean NOT NULL DEFAULT true,
            ADD COLUMN IF NOT EXISTS student_gift_catalog jsonb NOT NULL DEFAULT '[]'::jsonb,
            ADD COLUMN IF NOT EXISTS withdrawals_enabled boolean NOT NULL DEFAULT true,
            ADD COLUMN IF NOT EXISTS min_withdrawal_inr integer NOT NULL DEFAULT 50,
            ADD COLUMN IF NOT EXISTS max_withdrawal_inr integer NOT NULL DEFAULT 50000,
            ADD COLUMN IF NOT EXISTS withdrawal_charge_bps integer NOT NULL DEFAULT 0,
            ADD COLUMN IF NOT EXISTS withdrawal_note text NOT NULL DEFAULT '';
        `);
      }

      const existingWithdrawCols = await pgDb.execute(sql`
        SELECT column_name
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = 'withdrawal_requests'
          AND column_name IN ('charge_percent_bps', 'admin_charge_paise', 'net_amount_paise');
      `);
      if ((existingWithdrawCols.rows || []).length < 3) {
        await pgDb.execute(sql`
          ALTER TABLE withdrawal_requests
            ADD COLUMN IF NOT EXISTS charge_percent_bps integer NOT NULL DEFAULT 0,
            ADD COLUMN IF NOT EXISTS admin_charge_paise integer NOT NULL DEFAULT 0,
            ADD COLUMN IF NOT EXISTS net_amount_paise integer NOT NULL DEFAULT 0;
        `);
      }

      if (!hadGiftCol) {
        const defaultCatalogJson = JSON.stringify(DEFAULT_STUDENT_GIFT_CATALOG);
        await pgDb.execute(sql`
          UPDATE referral_settings
          SET student_gift_catalog = ${defaultCatalogJson}::jsonb
          WHERE student_gift_catalog = '[]'::jsonb OR student_gift_catalog IS NULL;
        `);
      }

      const existingGiftTable = await pgDb.execute(sql`
        SELECT 1
        FROM information_schema.tables
        WHERE table_schema = 'public'
          AND table_name = 'gift_claims'
        LIMIT 1;
      `);

      if ((existingGiftTable.rows || []).length === 0) {
        await pgDb.execute(sql`
          CREATE TABLE IF NOT EXISTS gift_claims (
            id serial PRIMARY KEY,
            user_id integer NOT NULL,
            user_name text NOT NULL,
            user_email text NOT NULL,
            gift_id text NOT NULL,
            gift_title text NOT NULL,
            cost_paise integer NOT NULL,
            recipient_name text NOT NULL,
            phone text NOT NULL,
            delivery_address text NOT NULL,
            status text NOT NULL DEFAULT 'pending',
            dispatch_ref text NOT NULL DEFAULT '',
            admin_note text NOT NULL DEFAULT '',
            reviewed_by text NOT NULL DEFAULT '',
            created_at timestamp NOT NULL DEFAULT now(),
            reviewed_at timestamp
          );
        `);
      }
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

export type AccountTier = 'none' | 'student' | 'associate';
export const STUDENT_UNLOCK_MIN_PACKAGE_PAISE = 3000; // ₹30
export const REFERRAL_UNLOCK_MIN_PACKAGE_INR = 100;
export const ASSOCIATE_UNLOCK_MIN_PACKAGE_PAISE = 10000; // ₹100

const COMMISSION_PROOF_ENTRY_TYPES = [
  'sponsor_income',
  'referral_commission',
  'student_referral_reward',
] as const;

function computePaymentEffectivePackagePaise(row: {
  amountInr: number;
  bonusUsedPaise?: number | null;
  gateway?: string | null;
}): number {
  const gateway = String(row.gateway || '').trim().toLowerCase();
  if (gateway === 'free_test') return 0;
  const cashPaidPaise = Math.max(0, Number(row.amountInr) || 0) * 100;
  if (gateway === 'wallet_bonus') {
    return cashPaidPaise;
  }
  const bonusUsedPaise = Math.max(0, Number(row.bonusUsedPaise) || 0);
  return cashPaidPaise + bonusUsedPaise;
}

function extractCommissionOrderKey(paymentOrderId: string | null | undefined, txKey: string): string {
  const rawOrder = String(paymentOrderId || '').trim();
  if (rawOrder) return rawOrder;
  const rawTx = String(txKey || '').trim();
  if (rawTx.startsWith('sponsor_')) return rawTx.slice('sponsor_'.length);
  if (rawTx.startsWith('stu_ref_')) return rawTx.slice('stu_ref_'.length);
  const commMatch = /^comm_(.+)_L\d+$/.exec(rawTx);
  if (commMatch?.[1]) return commMatch[1];
  return `tx_${rawTx}`;
}

function tierFromPackagePaise(maxPaise: number): AccountTier {
  if (maxPaise >= ASSOCIATE_UNLOCK_MIN_PACKAGE_PAISE) return 'associate';
  if (maxPaise >= STUDENT_UNLOCK_MIN_PACKAGE_PAISE) return 'student';
  return 'none';
}

export async function getUserAccountTier(user: {
  id: number;
  uid?: string | null;
  email?: string | null;
}): Promise<AccountTier> {
  const userKeys = Array.from(
    new Set([String(user.id), String(user.uid || '').trim()].filter((k) => k.length > 0))
  );
  const cleanEmail = String(user.email || '').trim().toLowerCase();

  let resolvedEmail = cleanEmail;
  if (!resolvedEmail && user.id) {
    const [row] = await pgDb
      .select({ email: users.email })
      .from(users)
      .where(eq(users.id, user.id))
      .limit(1);
    resolvedEmail = String(row?.email || '').trim().toLowerCase();
  }

  const identityCond =
    userKeys.length > 0 && resolvedEmail
      ? or(
          inArray(payments.userId, userKeys),
          sql`lower(trim(${payments.userEmail})) = ${resolvedEmail}`
        )
      : userKeys.length > 0
      ? inArray(payments.userId, userKeys)
      : resolvedEmail
      ? sql`lower(trim(${payments.userEmail})) = ${resolvedEmail}`
      : null;

  const [payRows, commRows] = await Promise.all([
    identityCond
      ? pgDb
          .select({
            amountInr: payments.amountInr,
            bonusUsedPaise: payments.bonusUsedPaise,
            gateway: payments.gateway,
          })
          .from(payments)
          .where(
            and(
              identityCond,
              eq(sql`lower(trim(${payments.status}))`, 'paid'),
              ne(sql`coalesce(${payments.gateway}, '')`, 'free_test')
            )
          )
      : Promise.resolve([]),
    pgDb
      .select({
        maxBasePaise: sql<number>`coalesce(max(${referralCommissions.baseAmountPaise}), 0)::bigint`,
      })
      .from(referralCommissions)
      .where(
        and(
          eq(referralCommissions.sourceUserId, user.id),
          inArray(referralCommissions.entryType, [...COMMISSION_PROOF_ENTRY_TYPES]),
          gte(referralCommissions.amountPaise, 1)
        )
      ),
  ]);

  let maxPaise = Number(commRows[0]?.maxBasePaise || 0);
  for (const r of payRows) {
    const val = computePaymentEffectivePackagePaise(r);
    if (val > maxPaise) maxPaise = val;
  }
  return tierFromPackagePaise(maxPaise);
}

export async function getAllUserAccountTiersMap(): Promise<Map<string, AccountTier>> {
  const [allUsers, paidRows, commRows] = await Promise.all([
    pgDb
      .select({
        id: users.id,
        uid: users.uid,
        email: users.email,
      })
      .from(users),
    pgDb
      .select({
        userId: payments.userId,
        userEmail: payments.userEmail,
        amountInr: payments.amountInr,
        bonusUsedPaise: payments.bonusUsedPaise,
        gateway: payments.gateway,
      })
      .from(payments)
      .where(
        and(
          eq(sql`lower(trim(${payments.status}))`, 'paid'),
          ne(sql`coalesce(${payments.gateway}, '')`, 'free_test')
        )
      ),
    pgDb
      .select({
        sourceUserId: referralCommissions.sourceUserId,
        baseAmountPaise: referralCommissions.baseAmountPaise,
      })
      .from(referralCommissions)
      .where(
        and(
          inArray(referralCommissions.entryType, [...COMMISSION_PROOF_ENTRY_TYPES]),
          gte(referralCommissions.amountPaise, 1)
        )
      ),
  ]);

  const usersById = new Map<number, { id: number; uid: string; email: string }>();
  const userIdByUid = new Map<string, number>();
  const userIdByEmail = new Map<string, number>();

  for (const u of allUsers) {
    usersById.set(u.id, u);
    const trimmedUid = String(u.uid || '').trim();
    if (trimmedUid) userIdByUid.set(trimmedUid, u.id);
    const cleanEmail = String(u.email || '').trim().toLowerCase();
    if (cleanEmail) userIdByEmail.set(cleanEmail, u.id);
  }

  const maxPkgByCanonicalId = new Map<number, number>();
  const maxPkgByRawKey = new Map<string, number>();

  const bumpPkg = (canonicalId: number | null, rawKey: string, valPaise: number) => {
    if (valPaise <= 0) return;
    if (canonicalId !== null) {
      const prev = maxPkgByCanonicalId.get(canonicalId) || 0;
      if (valPaise > prev) maxPkgByCanonicalId.set(canonicalId, valPaise);
    } else if (rawKey) {
      const prev = maxPkgByRawKey.get(rawKey) || 0;
      if (valPaise > prev) maxPkgByRawKey.set(rawKey, valPaise);
    }
  };

  for (const r of paidRows) {
    const trimmedUserId = String(r.userId || '').trim();
    const cleanEmail = String(r.userEmail || '').trim().toLowerCase();
    let canonicalId: number | null = null;
    if (/^\d+$/.test(trimmedUserId)) {
      const numId = Number(trimmedUserId);
      if (usersById.has(numId)) canonicalId = numId;
    }
    if (canonicalId === null && trimmedUserId && userIdByUid.has(trimmedUserId)) {
      canonicalId = userIdByUid.get(trimmedUserId)!;
    }
    if (canonicalId === null && cleanEmail && userIdByEmail.has(cleanEmail)) {
      canonicalId = userIdByEmail.get(cleanEmail)!;
    }
    bumpPkg(canonicalId, trimmedUserId, computePaymentEffectivePackagePaise(r));
  }

  for (const c of commRows) {
    if (usersById.has(c.sourceUserId)) {
      bumpPkg(c.sourceUserId, '', Math.max(0, Number(c.baseAmountPaise) || 0));
    }
  }

  const map = new Map<string, AccountTier>();
  for (const [id, maxPaise] of maxPkgByCanonicalId.entries()) {
    const tier = tierFromPackagePaise(maxPaise);
    if (tier === 'none') continue;
    map.set(String(id), tier);
    const u = usersById.get(id);
    const trimmedUid = u ? String(u.uid || '').trim() : '';
    if (trimmedUid) {
      map.set(trimmedUid, tier);
    }
  }
  for (const [rawKey, maxPaise] of maxPkgByRawKey.entries()) {
    const tier = tierFromPackagePaise(maxPaise);
    if (tier === 'none') continue;
    const prev = map.get(rawKey);
    if (!prev || prev === 'none' || (prev === 'student' && tier === 'associate')) {
      map.set(rawKey, tier);
    }
  }
  return map;
}

export async function hasUnlocked100PackageReferral(user: {
  id: number;
  uid?: string | null;
}): Promise<boolean> {
  return (await getUserAccountTier(user)) === 'associate';
}

export async function getUserReferralAccess(userIdOrUid: string): Promise<{
  unlocked: boolean;
  accountTier: AccountTier;
  referralCode: string;
}> {
  const user = await resolveNumericUser(userIdOrUid);
  if (!user) {
    return { unlocked: false, accountTier: 'none', referralCode: '' };
  }
  const accountTier = await getUserAccountTier(user);
  if (accountTier === 'none') {
    return { unlocked: false, accountTier: 'none', referralCode: '' };
  }
  const referralCode = await ensureUserReferralCode(user.id);
  return { unlocked: true, accountTier, referralCode };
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
  studentReferralEnabled: boolean;
  studentRewardPkg30Inr: number;
  studentRewardPkg50Inr: number;
  studentRewardPkg100Inr: number;
  studentGiftsEnabled: boolean;
  studentGiftCatalog: StudentGiftTierRecord[];
  withdrawalsEnabled: boolean;
  minWithdrawalInr: number;
  maxWithdrawalInr: number;
  withdrawalChargePercent: number;
  withdrawalNote: string;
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
  const pkg30Paise = Number.isFinite(Number(row.studentRewardPkg30Paise)) ? Number(row.studentRewardPkg30Paise) : 500;
  const pkg50Paise = Number.isFinite(Number(row.studentRewardPkg50Paise)) ? Number(row.studentRewardPkg50Paise) : 800;
  const pkg100Paise = Number.isFinite(Number(row.studentRewardPkg100Paise)) ? Number(row.studentRewardPkg100Paise) : 1500;
  const minWithdrawalInr = Math.max(1, Math.min(100000, Math.round(Number(row.minWithdrawalInr) || 50)));
  const maxWithdrawalInr = Math.max(
    minWithdrawalInr,
    Math.min(500000, Math.round(Number(row.maxWithdrawalInr) || 50000))
  );
  const rawChargeBps = Number.isFinite(Number(row.withdrawalChargeBps)) ? Number(row.withdrawalChargeBps) : 0;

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
    studentReferralEnabled: row.studentReferralEnabled !== false,
    studentRewardPkg30Inr: Math.max(0, Number((pkg30Paise / 100).toFixed(2))),
    studentRewardPkg50Inr: Math.max(0, Number((pkg50Paise / 100).toFixed(2))),
    studentRewardPkg100Inr: Math.max(0, Number((pkg100Paise / 100).toFixed(2))),
    studentGiftsEnabled: row.studentGiftsEnabled !== false,
    studentGiftCatalog: Array.isArray(row.studentGiftCatalog)
      ? row.studentGiftCatalog
      : DEFAULT_STUDENT_GIFT_CATALOG,
    withdrawalsEnabled: row.withdrawalsEnabled !== false,
    minWithdrawalInr,
    maxWithdrawalInr,
    withdrawalChargePercent: Math.max(0, Math.min(50, Number((rawChargeBps / 100).toFixed(2)))),
    withdrawalNote: String(row.withdrawalNote || '').trim(),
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
      studentReferralEnabled: true,
      studentRewardPkg30Paise: DEFAULT_STUDENT_REWARD_PKG30_INR * 100,
      studentRewardPkg50Paise: DEFAULT_STUDENT_REWARD_PKG50_INR * 100,
      studentRewardPkg100Paise: DEFAULT_STUDENT_REWARD_PKG100_INR * 100,
      studentGiftsEnabled: true,
      studentGiftCatalog: DEFAULT_STUDENT_GIFT_CATALOG,
      withdrawalsEnabled: true,
      minWithdrawalInr: 50,
      maxWithdrawalInr: 50000,
      withdrawalChargeBps: 0,
      withdrawalNote: '',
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
  studentReferralEnabled?: boolean;
  studentRewardPkg30Inr?: number;
  studentRewardPkg50Inr?: number;
  studentRewardPkg100Inr?: number;
  studentGiftsEnabled?: boolean;
  studentGiftCatalog?: StudentGiftTierRecord[];
  withdrawalsEnabled?: boolean;
  minWithdrawalInr?: number;
  maxWithdrawalInr?: number;
  withdrawalChargePercent?: number;
  withdrawalNote?: string;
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

  const studentReferralEnabled =
    input.studentReferralEnabled !== undefined ? Boolean(input.studentReferralEnabled) : current.studentReferralEnabled;
  const studentRewardPkg30Paise = Math.max(
    0,
    Math.min(50000, Math.round((Number(input.studentRewardPkg30Inr ?? current.studentRewardPkg30Inr) || 0) * 100))
  );
  const studentRewardPkg50Paise = Math.max(
    0,
    Math.min(50000, Math.round((Number(input.studentRewardPkg50Inr ?? current.studentRewardPkg50Inr) || 0) * 100))
  );
  const studentRewardPkg100Paise = Math.max(
    0,
    Math.min(50000, Math.round((Number(input.studentRewardPkg100Inr ?? current.studentRewardPkg100Inr) || 0) * 100))
  );

  const studentGiftsEnabled =
    input.studentGiftsEnabled !== undefined ? Boolean(input.studentGiftsEnabled) : current.studentGiftsEnabled;
  const rawGifts = Array.isArray(input.studentGiftCatalog)
    ? input.studentGiftCatalog
    : current.studentGiftCatalog;
  const cleanGifts: StudentGiftTierRecord[] = rawGifts.slice(0, 50).map((g, idx) => ({
    id: (g.id || `gift_${idx + 1}`).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 40) || `gift_${idx + 1}`,
    title: String(g.title || `Student Gift ${idx + 1}`).trim().slice(0, 80),
    description: String(g.description || '').trim().slice(0, 200),
    costInr: Math.max(1, Math.min(1000000, Math.round(Number(g.costInr) || 50))),
    badge: String(g.badge || 'Gift').trim().slice(0, 24),
    enabled: Boolean(g.enabled),
  }));

  const withdrawalsEnabled =
    input.withdrawalsEnabled !== undefined ? Boolean(input.withdrawalsEnabled) : current.withdrawalsEnabled;
  const rawMinW = input.minWithdrawalInr !== undefined ? Number(input.minWithdrawalInr) : current.minWithdrawalInr;
  const minWithdrawalInr = Math.max(1, Math.min(100000, Math.round(Number.isFinite(rawMinW) ? rawMinW : 50)));
  const rawMaxW = input.maxWithdrawalInr !== undefined ? Number(input.maxWithdrawalInr) : current.maxWithdrawalInr;
  const maxWithdrawalInr = Math.max(1, Math.min(500000, Math.round(Number.isFinite(rawMaxW) ? rawMaxW : 50000)));
  if (maxWithdrawalInr < minWithdrawalInr) {
    throw new Error(`Maximum withdrawal (₹${maxWithdrawalInr}) must be >= Minimum withdrawal (₹${minWithdrawalInr})`);
  }
  const rawChargePct =
    input.withdrawalChargePercent !== undefined ? Number(input.withdrawalChargePercent) : current.withdrawalChargePercent;
  const withdrawalChargePercent = Math.max(
    0,
    Math.min(50, Math.round((Number.isFinite(rawChargePct) ? rawChargePct : 0) * 100) / 100)
  );
  const withdrawalChargeBps = Math.round(withdrawalChargePercent * 100);
  const withdrawalNote =
    input.withdrawalNote !== undefined ? String(input.withdrawalNote || '').trim().slice(0, 240) : current.withdrawalNote;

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
      studentReferralEnabled,
      studentRewardPkg30Paise,
      studentRewardPkg50Paise,
      studentRewardPkg100Paise,
      studentGiftsEnabled,
      studentGiftCatalog: cleanGifts,
      withdrawalsEnabled,
      minWithdrawalInr,
      maxWithdrawalInr,
      withdrawalChargeBps,
      withdrawalNote,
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

  const userKeys = Array.from(
    new Set([String(targetUser.id), String(targetUser.uid || '').trim()].filter((k) => k.length > 0))
  );
  const cleanEmail = String(targetUser.email || '').trim().toLowerCase();
  const [existingPaid, existingComm] = await Promise.all([
    pgDb
      .select({ id: payments.id })
      .from(payments)
      .where(
        and(
          cleanEmail
            ? or(
                inArray(payments.userId, userKeys),
                sql`lower(trim(${payments.userEmail})) = ${cleanEmail}`
              )
            : inArray(payments.userId, userKeys),
          eq(sql`lower(trim(${payments.status}))`, 'paid')
        )
      )
      .limit(1),
    pgDb
      .select({ id: referralCommissions.id })
      .from(referralCommissions)
      .where(
        and(
          eq(referralCommissions.sourceUserId, targetUser.id),
          inArray(referralCommissions.entryType, [...COMMISSION_PROOF_ENTRY_TYPES]),
          gte(referralCommissions.amountPaise, 1)
        )
      )
      .limit(1),
  ]);
  if (existingPaid.length > 0 || existingComm.length > 0) {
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

  const sponsorTier = await getUserAccountTier(sponsor);
  if (sponsorTier === 'none') {
    return {
      bound: false,
      reason: 'This referral code is not active yet. Purchase any package (₹30, ₹50, or ₹100) to activate referrals.',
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
  paidOrdersByUserKey: Map<string, number>;
  maxPackagePaiseByUserKey: Map<string, number>;
}> {
  const [allUsers, paidPaymentRows, commissionProofRows] = await Promise.all([
    pgDb.select().from(users),
    pgDb
      .select({
        userId: payments.userId,
        userEmail: payments.userEmail,
        orderId: payments.orderId,
        amountInr: payments.amountInr,
        bonusUsedPaise: payments.bonusUsedPaise,
        gateway: payments.gateway,
      })
      .from(payments)
      .where(eq(sql`lower(trim(${payments.status}))`, 'paid')),
    pgDb
      .select({
        sourceUserId: referralCommissions.sourceUserId,
        paymentOrderId: referralCommissions.paymentOrderId,
        baseAmountPaise: referralCommissions.baseAmountPaise,
        txKey: referralCommissions.txKey,
      })
      .from(referralCommissions)
      .where(
        and(
          inArray(referralCommissions.entryType, [...COMMISSION_PROOF_ENTRY_TYPES]),
          gte(referralCommissions.amountPaise, 1)
        )
      ),
  ]);

  const usersById = new Map<number, typeof users.$inferSelect>();
  const userIdByUid = new Map<string, number>();
  const userIdByEmail = new Map<string, number>();
  const childrenByParent = new Map<number, number[]>();

  for (const u of allUsers) {
    usersById.set(u.id, u);
    const trimmedUid = String(u.uid || '').trim();
    if (trimmedUid) userIdByUid.set(trimmedUid, u.id);
    const cleanEmail = String(u.email || '').trim().toLowerCase();
    if (cleanEmail) userIdByEmail.set(cleanEmail, u.id);
    if (u.referredByUserId) {
      const list = childrenByParent.get(u.referredByUserId) || [];
      list.push(u.id);
      childrenByParent.set(u.referredByUserId, list);
    }
  }

  const resolveCanonicalUserId = (
    rawUserId?: string | null,
    rawEmail?: string | null
  ): number | null => {
    const trimmedId = String(rawUserId || '').trim();
    if (trimmedId) {
      if (/^\d+$/.test(trimmedId)) {
        const num = Number(trimmedId);
        if (usersById.has(num)) return num;
      }
      if (userIdByUid.has(trimmedId)) {
        return userIdByUid.get(trimmedId)!;
      }
    }
    const cleanEmail = String(rawEmail || '').trim().toLowerCase();
    if (cleanEmail && userIdByEmail.has(cleanEmail)) {
      return userIdByEmail.get(cleanEmail)!;
    }
    return null;
  };

  const paidByUserKey = new Map<string, number>();
  const paidOrdersByUserKey = new Map<string, number>();
  const maxPackagePaiseByUserKey = new Map<string, number>();
  const seenOrderIdsByUserId = new Map<number, Set<string>>();

  for (const p of paidPaymentRows) {
    const canonicalId = resolveCanonicalUserId(p.userId, p.userEmail);
    const key = canonicalId !== null ? String(canonicalId) : String(p.userId || '').trim();
    if (!key) continue;

    const cashPaidPaise = Math.max(0, Number(p.amountInr) || 0) * 100;
    const pkgPaise = computePaymentEffectivePackagePaise(p);

    paidByUserKey.set(key, (paidByUserKey.get(key) || 0) + cashPaidPaise);
    paidOrdersByUserKey.set(key, (paidOrdersByUserKey.get(key) || 0) + 1);
    maxPackagePaiseByUserKey.set(
      key,
      Math.max(maxPackagePaiseByUserKey.get(key) || 0, pkgPaise)
    );

    if (canonicalId !== null && p.orderId) {
      let seen = seenOrderIdsByUserId.get(canonicalId);
      if (!seen) {
        seen = new Set<string>();
        seenOrderIdsByUserId.set(canonicalId, seen);
      }
      seen.add(String(p.orderId).trim());
    }
  }

  // Fallback reconciliation from referral_commissions for any paid order whose payment row had UID drift/missing link
  const missingOrdersByUser = new Map<number, Map<string, number>>();
  for (const c of commissionProofRows) {
    if (!usersById.has(c.sourceUserId)) continue;
    const orderKey = extractCommissionOrderKey(c.paymentOrderId, c.txKey);
    if (seenOrderIdsByUserId.get(c.sourceUserId)?.has(orderKey)) continue;

    const basePaise = Math.max(0, Number(c.baseAmountPaise) || 0);
    if (basePaise <= 0) continue;

    let orderMap = missingOrdersByUser.get(c.sourceUserId);
    if (!orderMap) {
      orderMap = new Map<string, number>();
      missingOrdersByUser.set(c.sourceUserId, orderMap);
    }
    orderMap.set(orderKey, Math.max(orderMap.get(orderKey) || 0, basePaise));
  }

  for (const [sourceUserId, orderMap] of missingOrdersByUser.entries()) {
    const key = String(sourceUserId);
    for (const basePaise of orderMap.values()) {
      paidByUserKey.set(key, (paidByUserKey.get(key) || 0) + basePaise);
      paidOrdersByUserKey.set(key, (paidOrdersByUserKey.get(key) || 0) + 1);
      maxPackagePaiseByUserKey.set(
        key,
        Math.max(maxPackagePaiseByUserKey.get(key) || 0, basePaise)
      );
    }
  }

  void maxDisplayLevels;
  return {
    usersById,
    childrenByParent,
    paidByUserKey,
    paidOrdersByUserKey,
    maxPackagePaiseByUserKey,
  };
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
        teamPaidVolumePaise += paidByUserKey.get(String(member.id)) || 0;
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

function resolveTierFromMap(
  user: { id: number; uid?: string | null },
  tierMap: Map<string, AccountTier>
): AccountTier {
  const byId = tierMap.get(String(user.id)) || 'none';
  const byUid = user.uid ? tierMap.get(user.uid) || 'none' : 'none';
  if (byId === 'associate' || byUid === 'associate') return 'associate';
  if (byId === 'student' || byUid === 'student') return 'student';
  return 'none';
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

  const tiersMap = await getAllUserAccountTiersMap();
  let creditsIssued = 0;
  let totalDistributedPaise = 0;

  await pgDb.transaction(async (tx) => {
    for (const node of uplineChain) {
      // Only Official Associates (₹100 package) earn cash Team Income Share
      if (resolveTierFromMap(node.user, tiersMap) !== 'associate') continue;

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

  const [{ usersById, childrenByParent, paidByUserKey }, tiersMap] = await Promise.all([
    computeDownlineMetricsMap(),
    getAllUserAccountTiersMap(),
  ]);
  const sortedTiers = [...settings.rankTiers].filter((t) => t.enabled);

  for (const ancestorId of ancestorIds) {
    const ancestor = usersById.get(ancestorId);
    if (!ancestor) continue;

    // Only Official Associates (₹100 package) earn cash Rank Milestone Rewards
    if (resolveTierFromMap(ancestor, tiersMap) !== 'associate') continue;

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
  packageFeeInr?: number;
}): Promise<void> {
  if (!payment || payment.amountInr <= 0) return;

  const payer = await resolveNumericUser(payment.userId);
  if (!payer) return;

  const settings = await getOrCreateReferralSettings();
  const baseAmountPaise = Math.round(payment.amountInr * 100);
  const effectivePackageFeeInr = Math.max(payment.packageFeeInr ?? 0, payment.amountInr);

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

  const tiersMap = await getAllUserAccountTiersMap();
  const creditedForIncomeShare: Array<{
    txKey: string;
    earnerUserId: number;
    earnerName: string;
    amountPaise: number;
    contestTitle: string;
  }> = [];

  await pgDb.transaction(async (tx) => {
    const directNode = uplineChain[0];
    if (directNode) {
      const directSponsor = directNode.user;
      const directTier = resolveTierFromMap(directSponsor, tiersMap);

      if (directTier === 'associate') {
        // 1A. Official Associate (₹100) Direct Sponsor Cash Income -> walletBalancePaise
        if (settings.sponsorEnabled && settings.sponsorPercent > 0) {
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
      } else if (directTier === 'student' && settings.studentReferralEnabled) {
        // 1B. Student Referrer (₹30 / ₹50) Fixed Reward Coins -> bonusBalancePaise (Re-Entry & Gifts ONLY)
        const rewardInr =
          effectivePackageFeeInr >= 80
            ? settings.studentRewardPkg100Inr
            : effectivePackageFeeInr >= 40
            ? settings.studentRewardPkg50Inr
            : settings.studentRewardPkg30Inr;
        const rewardPaise = Math.round(rewardInr * 100);

        if (rewardPaise > 0) {
          const studentTxKey = `stu_ref_${payment.orderId}`;
          const insertedStu = await tx
            .insert(referralCommissions)
            .values({
              txKey: studentTxKey,
              beneficiaryUserId: directSponsor.id,
              beneficiaryName: directSponsor.name,
              sourceUserId: payer.id,
              sourceUserName: payer.name,
              contestId: payment.contestId,
              contestTitle: payment.contestTitle,
              paymentOrderId: payment.orderId,
              entryType: 'student_referral_reward',
              level: 1,
              percentBps: 0,
              baseAmountPaise,
              amountPaise: rewardPaise,
              note: `Student Referral Reward (+₹${rewardInr.toFixed(0)} Bonus Coins for Re-Entry & Gifts) on ${payer.name}'s ₹${effectivePackageFeeInr} package`,
            })
            .onConflictDoNothing({ target: referralCommissions.txKey })
            .returning({ id: referralCommissions.id });

          if (insertedStu.length > 0) {
            await tx
              .update(users)
              .set({
                bonusBalancePaise: sql`${users.bonusBalancePaise} + ${rewardPaise}`,
              })
              .where(eq(users.id, directSponsor.id));
          }
        }
      }
    }

    // 2. Multi-Level Associate Commissions (Official Associates ₹100 ONLY)
    if (settings.enabled) {
      for (const node of uplineChain) {
        if (node.level > settings.maxLevels) break;
        if (resolveTierFromMap(node.user, tiersMap) !== 'associate') continue;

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

  // 3. Distribute 3-Level Team Income Share (Official Associates ONLY) on each member's cash income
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

  const accountTier = await getUserAccountTier(user);
  const referralUnlocked = accountTier !== 'none';
  const isAssociate = accountTier === 'associate';
  const isStudentTier = accountTier === 'student';
  const canWithdraw = isAssociate;
  const referralCode = referralUnlocked ? await ensureUserReferralCode(user.id) : '';
  const settings = await getOrCreateReferralSettings();
  const {
    usersById,
    childrenByParent,
    paidByUserKey,
    paidOrdersByUserKey,
    maxPackagePaiseByUserKey,
  } = await computeDownlineMetricsMap();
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

  const getMemberOwnPaidPaise = (m: typeof users.$inferSelect): number => {
    return paidByUserKey.get(String(m.id)) || 0;
  };

  const getMemberPaidOrdersCount = (m: typeof users.$inferSelect): number => {
    return paidOrdersByUserKey.get(String(m.id)) || 0;
  };

  const getMemberMaxPackagePaise = (m: typeof users.$inferSelect): number => {
    return maxPackagePaiseByUserKey.get(String(m.id)) || 0;
  };

  const hasAnyPaidOrder = getMemberPaidOrdersCount(user) > 0;

  const getMemberTierFromMaxPaise = (maxPkgPaise: number): AccountTier => {
    return tierFromPackagePaise(maxPkgPaise);
  };

  // Pre-compute subtree stats (cycle-safe memoization) for every member inside this user's downline
  const subtreeStatsMemo = new Map<number, { subTeamSize: number; subTeamPaidPaise: number }>();
  const allowedDownlineIds = new Set<number>([user.id]);
  for (const ids of metrics.downlineByLevel.values()) {
    for (const id of ids) allowedDownlineIds.add(id);
  }

  const computeSubtreeStats = (
    nodeId: number,
    pathVisited: Set<number>
  ): { subTeamSize: number; subTeamPaidPaise: number } => {
    const cached = subtreeStatsMemo.get(nodeId);
    if (cached) return cached;
    const childIds = childrenByParent.get(nodeId) || [];
    let subTeamSize = 0;
    let subTeamPaidPaise = 0;
    for (const cid of childIds) {
      if (pathVisited.has(cid) || !allowedDownlineIds.has(cid)) continue;
      const childUser = usersById.get(cid);
      if (!childUser) continue;
      pathVisited.add(cid);
      const childSub = computeSubtreeStats(cid, pathVisited);
      subTeamSize += 1 + childSub.subTeamSize;
      subTeamPaidPaise += getMemberOwnPaidPaise(childUser) + childSub.subTeamPaidPaise;
    }
    const result = { subTeamSize, subTeamPaidPaise };
    subtreeStatsMemo.set(nodeId, result);
    return result;
  };

  const beneficiaryPositiveRows = await pgDb
    .select({
      sourceUserId: referralCommissions.sourceUserId,
      entryType: referralCommissions.entryType,
      amountPaise: referralCommissions.amountPaise,
    })
    .from(referralCommissions)
    .where(
      and(
        eq(referralCommissions.beneficiaryUserId, user.id),
        gte(referralCommissions.amountPaise, 1)
      )
    );

  const earnedBySourceUserId = new Map<number, number>();
  let activeDownlineCashPaise = 0;

  for (const row of beneficiaryPositiveRows) {
    if (
      row.entryType === 'sponsor_income' ||
      row.entryType === 'referral_commission' ||
      row.entryType === 'income_override' ||
      row.entryType === 'student_referral_reward'
    ) {
      earnedBySourceUserId.set(
        row.sourceUserId,
        (earnedBySourceUserId.get(row.sourceUserId) || 0) + (Number(row.amountPaise) || 0)
      );
    }
    if (
      (row.entryType === 'sponsor_income' ||
        row.entryType === 'referral_commission' ||
        row.entryType === 'income_override') &&
      row.sourceUserId !== user.id &&
      allowedDownlineIds.has(row.sourceUserId)
    ) {
      activeDownlineCashPaise += Number(row.amountPaise) || 0;
    }
  }

  interface DownlineNodePayload {
    id: number;
    parentUserId: number;
    parentName: string;
    level: number;
    name: string;
    state: string;
    institution: string;
    referralCode: string;
    accountTier: AccountTier;
    currentRankTitle: string;
    directsCount: number;
    subTeamSize: number;
    paidInr: number;
    earnedForYouInr: number;
    subTeamPaidInr: number;
    highestPackageInr: number;
    paidOrdersCount: number;
    joinedAt: string;
  }

  const maxPopulatedLevel = Math.max(
    settings.maxLevels,
    ...Array.from(metrics.downlineByLevel.keys()),
    0
  );

  const teamByLevel: Array<{
    level: number;
    percent: number;
    isCommissionActive: boolean;
    totalPaidInr: number;
    totalEarnedForYouInr: number;
    activeMembersCount: number;
    associateCount: number;
    studentCount: number;
    members: DownlineNodePayload[];
  }> = [];

  const downlineNodes: DownlineNodePayload[] = [];

  for (let lvl = 1; lvl <= maxPopulatedLevel; lvl++) {
    const ids = metrics.downlineByLevel.get(lvl) || [];
    if (lvl > settings.maxLevels && ids.length === 0) continue;

    const members: DownlineNodePayload[] = ids
      .map((id) => usersById.get(id))
      .filter((m): m is NonNullable<typeof m> => Boolean(m))
      .map((m) => {
        const ownPaidPaise = getMemberOwnPaidPaise(m);
        const maxPkgPaise = getMemberMaxPackagePaise(m);
        const memberTier = getMemberTierFromMaxPaise(maxPkgPaise);
        const ordersCount = getMemberPaidOrdersCount(m);
        const subtree = computeSubtreeStats(m.id, new Set<number>([user.id, m.id]));
        const parentId = m.referredByUserId ?? user.id;
        const parentUser = usersById.get(parentId);
        const directKids = (childrenByParent.get(m.id) || []).filter((cid) =>
          allowedDownlineIds.has(cid)
        ).length;
        const earnedForYouPaise = earnedBySourceUserId.get(m.id) || 0;

        const node: DownlineNodePayload = {
          id: m.id,
          parentUserId: parentId,
          parentName: parentUser?.name || user.name,
          level: lvl,
          name: m.name,
          state: m.state || 'India',
          institution: m.institution || '',
          referralCode: m.referralCode || '',
          accountTier: memberTier,
          currentRankTitle: m.currentRankTitle || 'Member',
          directsCount: directKids,
          subTeamSize: subtree.subTeamSize,
          paidInr: Math.round(ownPaidPaise / 100),
          earnedForYouInr: Number((earnedForYouPaise / 100).toFixed(2)),
          subTeamPaidInr: Math.round(subtree.subTeamPaidPaise / 100),
          highestPackageInr: Math.round(maxPkgPaise / 100),
          paidOrdersCount: ordersCount,
          joinedAt: m.createdAt instanceof Date ? m.createdAt.toISOString() : String(m.createdAt),
        };
        downlineNodes.push(node);
        return node;
      });

    const isCommissionActive = lvl <= settings.maxLevels;
    teamByLevel.push({
      level: lvl,
      percent: isCommissionActive ? Number(settings.levelPercents[lvl - 1] ?? 0) : 0,
      isCommissionActive,
      totalPaidInr: members.reduce((sum, item) => sum + item.paidInr, 0),
      totalEarnedForYouInr: Number(
        members.reduce((sum, item) => sum + item.earnedForYouInr, 0).toFixed(2)
      ),
      activeMembersCount: members.filter((item) => item.accountTier !== 'none').length,
      associateCount: members.filter((item) => item.accountTier === 'associate').length,
      studentCount: members.filter((item) => item.accountTier === 'student').length,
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
      isAssociate &&
      (unlockedRankKeys.has(tier.title) ||
        (metrics.directs >= tier.minDirects &&
          metrics.teamSize >= tier.minTeamSize &&
          teamPaidVolumeInr >= tier.minPaidVolumeInr)),
  }));

  const [userWithdrawals, userGiftClaims] = await Promise.all([
    pgDb
      .select()
      .from(withdrawalRequests)
      .where(eq(withdrawalRequests.userId, user.id))
      .orderBy(desc(withdrawalRequests.createdAt))
      .limit(30),
    listUserGiftClaims(String(user.id)),
  ]);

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

  const [studentRewardTotalsRow] = await pgDb
    .select({
      totalPaise: sql<number>`coalesce(sum(${referralCommissions.amountPaise}), 0)::bigint`,
    })
    .from(referralCommissions)
    .where(
      and(
        eq(referralCommissions.beneficiaryUserId, user.id),
        eq(referralCommissions.entryType, 'student_referral_reward')
      )
    );

  const totalReferralEarnedInr = Number((user.totalReferralEarnedPaise / 100).toFixed(2));
  const activeDownlineIncomeInr = Number((activeDownlineCashPaise / 100).toFixed(2));
  const deletedOrLegacyIncomePaise = Math.max(0, user.totalReferralEarnedPaise - activeDownlineCashPaise);
  const deletedOrLegacyIncomeInr = Number((deletedOrLegacyIncomePaise / 100).toFixed(2));

  return {
    rootUserId: user.id,
    accountTier,
    isAssociate,
    isStudentTier,
    canWithdraw,
    referralUnlocked,
    referralCode,
    walletBalanceInr: Number((user.walletBalancePaise / 100).toFixed(2)),
    bonusBalanceInr: Number(((user.bonusBalancePaise ?? 0) / 100).toFixed(2)),
    checkinDaysCount: user.checkinDaysCount ?? 0,
    totalReferralEarnedInr,
    incomeBreakdown: {
      activeDownlineIncomeInr,
      deletedOrLegacyIncomeInr,
      totalReferralEarnedInr,
    },
    totalRankRewardInr: Number((user.totalRankRewardPaise / 100).toFixed(2)),
    totalStudentRewardEarnedInr: Number(((Number(studentRewardTotalsRow?.totalPaise) || 0) / 100).toFixed(2)),
    thisMonthEarningInr: Number(((Number(monthlyPrimaryRow?.totalPaise) || 0) / 100).toFixed(2)),
    totalIncomeShareEarnedInr: Number(((Number(incomeShareTotalsRow?.totalPaise) || 0) / 100).toFixed(2)),
    currentRankTitle: user.currentRankTitle || 'Member',
    directReferralsCount: metrics.directs,
    totalTeamSize: metrics.teamSize,
    teamPaidVolumeInr,
    sponsor,
    canBindReferralOnce: !user.referredByUserId && !hasAnyPaidOrder,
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
      studentReferralEnabled: settings.studentReferralEnabled,
      studentRewardPkg30Inr: settings.studentRewardPkg30Inr,
      studentRewardPkg50Inr: settings.studentRewardPkg50Inr,
      studentRewardPkg100Inr: settings.studentRewardPkg100Inr,
      studentGiftsEnabled: settings.studentGiftsEnabled,
      withdrawalsEnabled: settings.withdrawalsEnabled,
      minWithdrawalInr: settings.minWithdrawalInr,
      maxWithdrawalInr: settings.maxWithdrawalInr,
      withdrawalChargePercent: settings.withdrawalChargePercent,
      withdrawalNote: settings.withdrawalNote,
    },
    studentGifts: settings.studentGiftsEnabled
      ? settings.studentGiftCatalog.filter((g) => g.enabled)
      : [],
    giftClaims: userGiftClaims,
    teamByLevel,
    downlineNodes,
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
  const [{ usersById, childrenByParent, paidByUserKey }, tiersMap, allGiftClaims] = await Promise.all([
    computeDownlineMetricsMap(),
    getAllUserAccountTiersMap(),
    listAllGiftClaims(),
  ]);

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
      totalStudentRewardPaise: sql<number>`coalesce(sum(case when ${referralCommissions.entryType} = 'student_referral_reward' then ${referralCommissions.amountPaise} else 0 end), 0)::bigint`,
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
        accountTier: resolveTierFromMap(u, tiersMap),
        referralCode: u.referralCode || '',
        currentRankTitle: u.currentRankTitle || 'Member',
        directs: m.directs,
        teamSize: m.teamSize,
        teamPaidInr: Math.round(m.teamPaidVolumePaise / 100),
        walletBalanceInr: Number((u.walletBalancePaise / 100).toFixed(2)),
        bonusBalanceInr: Number(((u.bonusBalancePaise ?? 0) / 100).toFixed(2)),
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
      studentReferralEnabled: settings.studentReferralEnabled,
      studentRewardPkg30Inr: settings.studentRewardPkg30Inr,
      studentRewardPkg50Inr: settings.studentRewardPkg50Inr,
      studentRewardPkg100Inr: settings.studentRewardPkg100Inr,
      studentGiftsEnabled: settings.studentGiftsEnabled,
      studentGiftCatalog: settings.studentGiftCatalog,
      withdrawalsEnabled: settings.withdrawalsEnabled,
      minWithdrawalInr: settings.minWithdrawalInr,
      maxWithdrawalInr: settings.maxWithdrawalInr,
      withdrawalChargePercent: settings.withdrawalChargePercent,
      withdrawalNote: settings.withdrawalNote,
    },
    metrics: {
      totalReferralPaidInr: Number(((Number(totals?.totalReferralPaise) || 0) / 100).toFixed(2)),
      totalIncomeSharePaidInr: Number(((Number(totals?.totalIncomeSharePaise) || 0) / 100).toFixed(2)),
      totalRankPaidInr: Number(((Number(totals?.totalRankPaise) || 0) / 100).toFixed(2)),
      totalAdjustmentInr: Number(((Number(totals?.totalAdjustmentPaise) || 0) / 100).toFixed(2)),
      totalStudentRewardPaidInr: Number(((Number(totals?.totalStudentRewardPaise) || 0) / 100).toFixed(2)),
      pendingGiftClaimsCount: allGiftClaims.filter((c) => c.status === 'pending').length,
      referredUsersCount: Array.from(usersById.values()).filter((u) => Boolean(u.referredByUserId)).length,
    },
    leaders,
    giftClaims: allGiftClaims,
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
  const amountPaise = Number(row.amountPaise) || 0;
  const chargePercentBps = Math.max(0, Number(row.chargePercentBps) || 0);
  const adminChargePaise = Math.max(0, Number(row.adminChargePaise) || 0);
  const rawNetPaise = Number(row.netAmountPaise) || 0;
  const netAmountPaise =
    rawNetPaise > 0
      ? rawNetPaise
      : chargePercentBps === 0 && adminChargePaise === 0
      ? amountPaise
      : Math.max(0, amountPaise - adminChargePaise);

  return {
    id: String(row.id),
    userId: String(row.userId),
    userName: row.userName,
    userEmail: row.userEmail,
    amountInr: Number((amountPaise / 100).toFixed(2)),
    chargePercent: Number((chargePercentBps / 100).toFixed(2)),
    adminChargeInr: Number((adminChargePaise / 100).toFixed(2)),
    netAmountInr: Number((netAmountPaise / 100).toFixed(2)),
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
  const settings = await getOrCreateReferralSettings();
  if (!settings.withdrawalsEnabled) {
    throw new Error(
      settings.withdrawalNote || 'Wallet withdrawals are temporarily paused by Admin. Please try again shortly.'
    );
  }

  const user = await resolveNumericUser(params.userIdOrUid);
  if (!user) {
    throw new Error('User account not found');
  }

  const tier = await getUserAccountTier(user);
  if (tier !== 'associate') {
    throw new Error(
      'Cash withdrawal is unlocked exclusively for Official Associates (₹100 Package). Upgrade to ₹100 to withdraw to UPI or Bank, or use your Reward Coins for contest re-entry & gifts.'
    );
  }

  const roundedInr = Math.round(Number(params.amountInr));
  if (!Number.isFinite(roundedInr) || roundedInr < settings.minWithdrawalInr) {
    throw new Error(`Minimum withdrawal amount is ₹${settings.minWithdrawalInr.toLocaleString('en-IN')}`);
  }
  if (roundedInr > settings.maxWithdrawalInr) {
    throw new Error(`Maximum withdrawal per request is ₹${settings.maxWithdrawalInr.toLocaleString('en-IN')}`);
  }

  const amountPaise = Math.round(roundedInr * 100);
  const chargePercentBps = Math.max(0, Math.round(settings.withdrawalChargePercent * 100));
  const adminChargePaise = Math.round((amountPaise * chargePercentBps) / 10000);
  const netAmountPaise = Math.max(0, amountPaise - adminChargePaise);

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
        chargePercentBps,
        adminChargePaise,
        netAmountPaise,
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

    const feeSummary =
      adminChargePaise > 0
        ? ` · Admin Charge ${settings.withdrawalChargePercent}% (₹${(adminChargePaise / 100).toFixed(2)}) · Net Payout ₹${(netAmountPaise / 100).toFixed(2)}`
        : '';

    await tx.insert(referralCommissions).values({
      txKey: `wdr_req_${inserted.id}`,
      beneficiaryUserId: user.id,
      beneficiaryName: user.name,
      sourceUserId: user.id,
      sourceUserName: user.name,
      contestTitle: 'Wallet Withdrawal Request',
      entryType: 'withdrawal_request',
      level: 0,
      percentBps: chargePercentBps,
      baseAmountPaise: netAmountPaise,
      amountPaise: -amountPaise,
      note: `Withdrawal request #${inserted.id} via ${destLabel}${feeSummary} (Pending Admin Payout)`,
    });

    return {
      withdrawal: mapWithdrawalRow(inserted),
      walletBalanceInr: Number((debitedUser.walletBalancePaise / 100).toFixed(2)),
    };
  });

  return created;
}

export async function listUserWithdrawals(userIdOrUid: string) {
  await ensureReferralSchemaReady();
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
  await ensureReferralSchemaReady();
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
  await ensureReferralSchemaReady();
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

function mapGiftClaimRow(row: typeof giftClaims.$inferSelect) {
  return {
    id: String(row.id),
    userId: String(row.userId),
    userName: row.userName,
    userEmail: row.userEmail,
    giftId: row.giftId,
    giftTitle: row.giftTitle,
    costInr: Number((row.costPaise / 100).toFixed(2)),
    recipientName: row.recipientName,
    phone: row.phone,
    deliveryAddress: row.deliveryAddress,
    status: row.status as 'pending' | 'approved' | 'rejected',
    dispatchRef: row.dispatchRef || undefined,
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

export async function claimStudentGift(params: {
  userIdOrUid: string;
  giftId: string;
  recipientName: string;
  phone: string;
  deliveryAddress: string;
}) {
  await ensureReferralSchemaReady();
  const user = await resolveNumericUser(params.userIdOrUid);
  if (!user) {
    throw new Error('User account not found');
  }

  const tier = await getUserAccountTier(user);
  if (tier === 'none') {
    throw new Error('Purchase any scholarship package (₹30, ₹50, or ₹100) before claiming referral gifts.');
  }

  const settings = await getOrCreateReferralSettings();
  if (!settings.studentGiftsEnabled) {
    throw new Error('Student gift redemptions are currently paused by Admin.');
  }

  const gift = settings.studentGiftCatalog.find((g) => g.id === params.giftId && g.enabled);
  if (!gift) {
    throw new Error('Selected gift is currently unavailable.');
  }

  const costPaise = Math.round(gift.costInr * 100);
  if (!Number.isFinite(costPaise) || costPaise < 100) {
    throw new Error('Invalid gift cost configured.');
  }

  const created = await pgDb.transaction(async (tx) => {
    const [debitedUser] = await tx
      .update(users)
      .set({
        bonusBalancePaise: sql`${users.bonusBalancePaise} - ${costPaise}`,
      })
      .where(and(eq(users.id, user.id), gte(users.bonusBalancePaise, costPaise)))
      .returning({
        id: users.id,
        bonusBalancePaise: users.bonusBalancePaise,
      });

    if (!debitedUser) {
      throw new Error(`Insufficient Reward & Bonus Coins. You need ₹${gift.costInr} to claim ${gift.title}.`);
    }

    const [inserted] = await tx
      .insert(giftClaims)
      .values({
        userId: user.id,
        userName: user.name,
        userEmail: user.email,
        giftId: gift.id,
        giftTitle: gift.title,
        costPaise,
        recipientName: params.recipientName.trim(),
        phone: params.phone.trim(),
        deliveryAddress: params.deliveryAddress.trim(),
        status: 'pending',
      })
      .returning();

    await tx.insert(referralCommissions).values({
      txKey: `gift_claim_${inserted.id}`,
      beneficiaryUserId: user.id,
      beneficiaryName: user.name,
      sourceUserId: user.id,
      sourceUserName: user.name,
      contestTitle: gift.title,
      entryType: 'gift_claim',
      level: 0,
      percentBps: 0,
      baseAmountPaise: costPaise,
      amountPaise: -costPaise,
      note: `Claimed Student Gift: ${gift.title} (-₹${gift.costInr} Reward Coins · Pending Dispatch)`,
    });

    return {
      claim: mapGiftClaimRow(inserted),
      bonusBalanceInr: Number((debitedUser.bonusBalancePaise / 100).toFixed(2)),
    };
  });

  return created;
}

export async function listUserGiftClaims(userIdOrUid: string) {
  await ensureReferralSchemaReady();
  const user = await resolveNumericUser(userIdOrUid);
  if (!user) return [];
  const rows = await pgDb
    .select()
    .from(giftClaims)
    .where(eq(giftClaims.userId, user.id))
    .orderBy(desc(giftClaims.createdAt))
    .limit(50);
  return rows.map(mapGiftClaimRow);
}

export async function listAllGiftClaims() {
  await ensureReferralSchemaReady();
  const rows = await pgDb
    .select()
    .from(giftClaims)
    .orderBy(desc(giftClaims.createdAt))
    .limit(150);

  const priority: Record<string, number> = { pending: 0, approved: 1, rejected: 2 };
  return rows
    .map(mapGiftClaimRow)
    .sort((a, b) => (priority[a.status] ?? 9) - (priority[b.status] ?? 9));
}

export async function approveGiftClaim(params: {
  id: string;
  adminEmail: string;
  dispatchRef?: string;
  adminNote?: string;
}) {
  await ensureReferralSchemaReady();
  const numId = Number(params.id);
  if (!Number.isInteger(numId) || numId <= 0) {
    throw new Error('Invalid gift claim ID');
  }

  const [updated] = await pgDb
    .update(giftClaims)
    .set({
      status: 'approved',
      dispatchRef: (params.dispatchRef || '').trim(),
      adminNote: (params.adminNote || 'Gift approved & dispatched').trim(),
      reviewedBy: params.adminEmail,
      reviewedAt: new Date(),
    })
    .where(and(eq(giftClaims.id, numId), eq(giftClaims.status, 'pending')))
    .returning();

  if (!updated) {
    throw new Error('Gift claim not found or already processed');
  }

  return mapGiftClaimRow(updated);
}

export async function rejectGiftClaim(params: {
  id: string;
  adminEmail: string;
  adminNote?: string;
}) {
  await ensureReferralSchemaReady();
  const numId = Number(params.id);
  if (!Number.isInteger(numId) || numId <= 0) {
    throw new Error('Invalid gift claim ID');
  }

  const reason =
    (params.adminNote || '').trim() ||
    'Delivery details could not be verified. Reward Coins refunded to your bonus wallet.';

  const updated = await pgDb.transaction(async (tx) => {
    const [rejected] = await tx
      .update(giftClaims)
      .set({
        status: 'rejected',
        adminNote: reason,
        reviewedBy: params.adminEmail,
        reviewedAt: new Date(),
      })
      .where(and(eq(giftClaims.id, numId), eq(giftClaims.status, 'pending')))
      .returning();

    if (!rejected) {
      throw new Error('Gift claim not found or already processed');
    }

    const [refundInserted] = await tx
      .insert(referralCommissions)
      .values({
        txKey: `gift_ref_${rejected.id}`,
        beneficiaryUserId: rejected.userId,
        beneficiaryName: rejected.userName,
        sourceUserId: rejected.userId,
        sourceUserName: 'IBS Admin',
        contestTitle: rejected.giftTitle,
        entryType: 'gift_refund',
        level: 0,
        percentBps: 0,
        baseAmountPaise: rejected.costPaise,
        amountPaise: rejected.costPaise,
        note: `Refund for rejected gift claim #${rejected.id} (${rejected.giftTitle}): ${reason}`,
      })
      .onConflictDoNothing({ target: referralCommissions.txKey })
      .returning({ id: referralCommissions.id });

    if (refundInserted) {
      await tx
        .update(users)
        .set({
          bonusBalancePaise: sql`${users.bonusBalancePaise} + ${rejected.costPaise}`,
        })
        .where(eq(users.id, rejected.userId));
    }

    return rejected;
  });

  return mapGiftClaimRow(updated);
}


