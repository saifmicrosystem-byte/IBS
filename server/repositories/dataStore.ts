import crypto from 'crypto';
import { and, asc, count, desc, eq, inArray, or, sql } from 'drizzle-orm';
import { pgDb } from '../../src/db/index.ts';
import {
  adminBootstraps,
  attempts,
  contests,
  dailyCheckins,
  giftClaims,
  mistakeBookmarks,
  payments,
  paymentSettings,
  promoters,
  questions,
  referralCommissions,
  schoolBatchMembers,
  subAdmins,
  users,
  withdrawalRequests,
} from '../../src/db/schema.ts';
import { sanitizeAdminPermissions, type AdminPermissionKey } from '../config/adminPermissions.js';
import type {
  ContestStatus,
  DifficultyLevel,
  IAdminBootstrap,
  IAttempt,
  IContest,
  IPayment,
  IPaymentSettings,
  IQuestion,
  IUser,
  PaymentStatus,
  QuestionMode,
  UserRole,
} from '../models/schemas.js';

let seeded = false;
let seedingInProgress = false;
let seedPromise: Promise<void> | null = null;

async function ensureSeeded(): Promise<void> {
  if (seeded || seedingInProgress) return;
  if (seedPromise) {
    await seedPromise;
    return;
  }

  seedPromise = (async () => {
    seedingInProgress = true;
    try {
      const { seedInitialData } = await import('../services/seedService.js');
      await seedInitialData();
      seeded = true;
    } catch (error) {
      console.error('Lazy database seeding error:', error);
    } finally {
      seedingInProgress = false;
      seedPromise = null;
    }
  })();

  await seedPromise;
}

function parseSerialId(id: string): number | null {
  const num = Number(id);
  if (!Number.isInteger(num) || num <= 0) return null;
  return num;
}

function wrapDbError(context: string, error: unknown): Error {
  console.error(`Database query failed (${context}):`, error);
  return new Error('Database query failed. Please try again later.', { cause: error });
}

export function normalizePhoneNumber(input: string): string {
  const digits = String(input || '').replace(/\D/g, '');
  if (!digits) return '';
  let normalized = digits;
  if (normalized.length === 12 && normalized.startsWith('91')) {
    normalized = normalized.slice(2);
  } else if (normalized.length === 11 && normalized.startsWith('0')) {
    normalized = normalized.slice(1);
  }
  if (!/^[6-9]\d{9}$/.test(normalized)) {
    return '';
  }
  return normalized;
}

async function checkUserPromoterActive(userId: string): Promise<boolean> {
  try {
    const numId = parseSerialId(userId);
    let userRow: typeof users.$inferSelect | undefined;
    if (numId !== null) {
      const rows = await pgDb.select().from(users).where(eq(users.id, numId)).limit(1);
      userRow = rows[0];
    }
    if (!userRow) {
      const rows = await pgDb.select().from(users).where(eq(users.uid, userId)).limit(1);
      userRow = rows[0];
    }
    if (!userRow) return false;

    const conds = [eq(promoters.userId, String(userRow.id))];
    const normalizedEmail = userRow.email?.trim().toLowerCase();
    const normalizedPhone = userRow.phone?.trim();
    if (normalizedEmail) conds.push(eq(promoters.email, normalizedEmail));
    if (normalizedPhone) conds.push(eq(promoters.phone, normalizedPhone));

    const match = await pgDb
      .select({ id: promoters.id })
      .from(promoters)
      .where(and(eq(promoters.isActive, true), or(...conds)))
      .limit(1);
    return Boolean(match[0]);
  } catch (err) {
    console.warn('Promoter check failed:', err);
    return false;
  }
}

async function fetchActivePromoterUserIds(): Promise<string[]> {
  try {
    const activeRows = await pgDb
      .select()
      .from(promoters)
      .where(eq(promoters.isActive, true));
    if (activeRows.length === 0) return [];

    const promoUserIds = new Set(activeRows.map((p) => p.userId).filter((v): v is string => Boolean(v)));
    const promoEmails = new Set(activeRows.map((p) => p.email.trim().toLowerCase()).filter(Boolean));
    const promoPhones = new Set(activeRows.map((p) => p.phone.trim()).filter(Boolean));

    const allUsers = await pgDb
      .select({ id: users.id, email: users.email, phone: users.phone })
      .from(users);

    return allUsers
      .filter(
        (u) =>
          promoUserIds.has(String(u.id)) ||
          promoEmails.has(u.email.trim().toLowerCase()) ||
          (u.phone ? promoPhones.has(u.phone.trim()) : false)
      )
      .map((u) => String(u.id));
  } catch (err) {
    console.warn('Active promoter user lookup failed:', err);
    return [];
  }
}

function mapUser(row: typeof users.$inferSelect): IUser {
  return {
    _id: String(row.id),
    uid: row.uid,
    name: row.name,
    email: row.email,
    phone: row.phone || undefined,
    passwordHash: row.passwordHash,
    role: (row.role === 'admin' ? 'admin' : 'student') as UserRole,
    state: row.state || '',
    institution: row.institution || '',
    xp: row.xp,
    streakDays: row.streakDays,
    referralCode: row.referralCode || undefined,
    walletBalancePaise: row.walletBalancePaise ?? 0,
    bonusBalancePaise: row.bonusBalancePaise ?? 0,
    checkinDaysCount: row.checkinDaysCount ?? 0,
    lastCheckinDateIst: row.lastCheckinDateIst || '',
    currentRankTitle: row.currentRankTitle || 'Member',
    createdAt: row.createdAt instanceof Date ? row.createdAt.toISOString() : String(row.createdAt),
  };
}

function mapQuestion(row: typeof questions.$inferSelect): IQuestion {
  return {
    _id: String(row.id),
    prompt: row.prompt,
    options: Array.isArray(row.options) ? row.options : [],
    correctOptionIndex: row.correctOptionIndex,
    explanation: row.explanation,
    subject: row.subject,
    topic: row.topic,
    difficulty: (row.difficulty as DifficultyLevel) || 'intermediate',
    mode: (row.mode as QuestionMode) || 'both',
    marks: row.marks,
    negativeMarks: row.negativeMarks,
    createdBy: row.createdBy || undefined,
    createdAt: row.createdAt instanceof Date ? row.createdAt.toISOString() : String(row.createdAt),
  };
}

function mapContest(row: typeof contests.$inferSelect): IContest {
  return {
    _id: String(row.id),
    title: row.title,
    subtitle: row.subtitle,
    subject: row.subject,
    entryFeeInr: row.entryFeeInr,
    prizePoolInr: row.prizePoolInr,
    durationMinutes: row.durationMinutes,
    questionIds: Array.isArray(row.questionIds) ? row.questionIds : [],
    questionCount: row.questionCount,
    roundsCount: row.roundsCount,
    questionsPerRound: row.questionsPerRound,
    marksPerQuestion: row.marksPerQuestion,
    negativeMarking: row.negativeMarking,
    maxSeats: row.maxSeats,
    enrolledCount: row.enrolledCount,
    startsAt: row.startsAt,
    endsAt: row.endsAt,
    liveExamAt: row.liveExamAt || null,
    liveExamNotice:
      row.liveExamNotice ||
      'Next Level Live Exam runs daily at 8:00 PM IST. Join Exam Hall 10 minutes before start time.',
    status: (row.status as ContestStatus) || 'live',
    prizeBreakdown: Array.isArray(row.prizeBreakdown) ? row.prizeBreakdown : [],
    createdAt: row.createdAt instanceof Date ? row.createdAt.toISOString() : String(row.createdAt),
  };
}

function mapAttempt(row: typeof attempts.$inferSelect): IAttempt {
  return {
    _id: String(row.id),
    userId: row.userId,
    userName: row.userName,
    userInstitution: row.userInstitution || '',
    mode: row.mode === 'practice' ? 'practice' : 'scholarship',
    contestId: row.contestId || undefined,
    contestTitle: row.contestTitle || undefined,
    subject: row.subject,
    questionIds: Array.isArray(row.questionIds) ? row.questionIds : [],
    answers: Array.isArray(row.answers) ? row.answers : [],
    score: row.score,
    maxScore: row.maxScore,
    accuracy: row.accuracy,
    correctCount: row.correctCount,
    wrongCount: row.wrongCount,
    skippedCount: row.skippedCount,
    timeTakenSec: row.timeTakenSec,
    timeTakenMs: row.timeTakenMs || row.timeTakenSec * 1000,
    level: row.level ?? 1,
    batchNumber: row.batchNumber ?? 1,
    qualifiedNextLevel: Boolean(row.qualifiedNextLevel),
    status: row.status === 'submitted' ? 'submitted' : 'in_progress',
    startedAt: row.startedAt,
    submittedAt: row.submittedAt || undefined,
  };
}

function mapPayment(row: typeof payments.$inferSelect): IPayment {
  return {
    _id: String(row.id),
    userId: row.userId,
    userName: row.userName,
    userEmail: row.userEmail,
    contestId: row.contestId,
    contestTitle: row.contestTitle,
    orderId: row.orderId,
    paymentId: row.paymentId || undefined,
    signature: row.signature || undefined,
    utrNumber: row.utrNumber || undefined,
    payerUpiId: row.payerUpiId || undefined,
    utrSubmittedAt: row.utrSubmittedAt || undefined,
    approvedBy: row.approvedBy || undefined,
    reviewNote: row.reviewNote || undefined,
    amountInr: row.amountInr,
    bonusUsedPaise: row.bonusUsedPaise ?? 0,
    currency: 'INR',
    method: row.method,
    gateway:
      row.gateway === 'razorpay'
        ? 'razorpay'
        : row.gateway === 'manual_upi'
        ? 'manual_upi'
        : row.gateway === 'free_test'
        ? 'free_test'
        : row.gateway === 'wallet_bonus'
        ? 'wallet_bonus'
        : 'sandbox_hmac',
    status: (row.status as PaymentStatus) || 'created',
    createdAt: row.createdAt instanceof Date ? row.createdAt.toISOString() : String(row.createdAt),
    paidAt: row.paidAt || undefined,
  };
}

function mapAdminBootstrap(row: typeof adminBootstraps.$inferSelect): IAdminBootstrap {
  return {
    _id: String(row.id),
    adminEmail: row.adminEmail,
    passcodeHash: row.passcodeHash,
    claimedAt: row.claimedAt instanceof Date ? row.claimedAt.toISOString() : String(row.claimedAt),
  };
}

export function getDatabaseEngine(): 'postgresql' {
  return 'postgresql';
}

export const db = {
  users: {
    async findByEmail(email: string): Promise<IUser | null> {
      try {
        const normalized = email.trim().toLowerCase();
        const rows = await pgDb.select().from(users).where(eq(users.email, normalized)).limit(1);
        return rows[0] ? mapUser(rows[0]) : null;
      } catch (err) {
        throw wrapDbError('users.findByEmail', err);
      }
    },

    async findByPhone(phone: string): Promise<IUser | null> {
      try {
        const normalized = normalizePhoneNumber(phone);
        if (!normalized) return null;
        const rows = await pgDb.select().from(users).where(eq(users.phone, normalized)).limit(1);
        return rows[0] ? mapUser(rows[0]) : null;
      } catch (err) {
        throw wrapDbError('users.findByPhone', err);
      }
    },

    async findById(id: string): Promise<IUser | null> {
      try {
        const numId = parseSerialId(id);
        if (numId !== null) {
          const rows = await pgDb.select().from(users).where(eq(users.id, numId)).limit(1);
          if (rows[0]) return mapUser(rows[0]);
        }
        const byUid = await pgDb.select().from(users).where(eq(users.uid, id)).limit(1);
        return byUid[0] ? mapUser(byUid[0]) : null;
      } catch (err) {
        throw wrapDbError('users.findById', err);
      }
    },

    async create(data: Omit<IUser, '_id' | 'createdAt'>): Promise<IUser> {
      try {
        const uid = data.uid || `local_${crypto.randomUUID()}`;
        const referralCode = data.referralCode || `IBS${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
        const normalizedPhone = data.phone ? normalizePhoneNumber(data.phone) : '';
        const inserted = await pgDb
          .insert(users)
          .values({
            uid,
            name: data.name,
            email: data.email.trim().toLowerCase(),
            phone: normalizedPhone || null,
            passwordHash: data.passwordHash,
            role: data.role,
            state: data.state || '',
            institution: data.institution || '',
            xp: data.xp,
            streakDays: data.streakDays,
            referralCode,
          })
          .returning();
        return mapUser(inserted[0]);
      } catch (err) {
        throw wrapDbError('users.create', err);
      }
    },

    async incrementXp(id: string, xpDelta: number): Promise<void> {
      try {
        const numId = parseSerialId(id);
        if (numId === null) return;
        await pgDb
          .update(users)
          .set({ xp: sql`${users.xp} + ${xpDelta}` })
          .where(eq(users.id, numId));
      } catch (err) {
        throw wrapDbError('users.incrementXp', err);
      }
    },

    async count(): Promise<number> {
      await ensureSeeded();
      try {
        const res = await pgDb.select({ value: count() }).from(users);
        return Number(res[0]?.value ?? 0);
      } catch (err) {
        throw wrapDbError('users.count', err);
      }
    },

    async listAll(): Promise<IUser[]> {
      await ensureSeeded();
      try {
        const rows = await pgDb.select().from(users).orderBy(desc(users.xp));
        return rows.map(mapUser);
      } catch (err) {
        throw wrapDbError('users.listAll', err);
      }
    },

    async updatePasswordHash(id: string, passwordHash: string): Promise<IUser | null> {
      try {
        const numId = parseSerialId(id);
        if (numId === null) return null;
        const rows = await pgDb
          .update(users)
          .set({ passwordHash })
          .where(eq(users.id, numId))
          .returning();
        return rows[0] ? mapUser(rows[0]) : null;
      } catch (err) {
        throw wrapDbError('users.updatePasswordHash', err);
      }
    },

    async deleteById(id: string): Promise<{ deleted: boolean; deletedUser?: IUser }> {
      try {
        const numId = parseSerialId(id);
        if (numId === null) return { deleted: false };

        return await pgDb.transaction(async (tx) => {
          const existingRows = await tx.select().from(users).where(eq(users.id, numId)).limit(1);
          const target = existingRows[0];
          if (!target) return { deleted: false };

          const userKeys = Array.from(
            new Set([String(target.id), target.uid].filter((k) => Boolean(k)))
          );
          const cleanEmail = target.email.trim().toLowerCase();

          // Unlink downline referrals & decrement sponsor counter if applicable
          await tx
            .update(users)
            .set({ referredByUserId: null })
            .where(eq(users.referredByUserId, numId));

          if (target.referredByUserId) {
            await tx
              .update(users)
              .set({
                directReferralsCount: sql`GREATEST(0, ${users.directReferralsCount} - 1)`,
              })
              .where(eq(users.id, target.referredByUserId));
          }

          await tx.delete(attempts).where(inArray(attempts.userId, userKeys));
          await tx.delete(payments).where(inArray(payments.userId, userKeys));
          await tx.delete(mistakeBookmarks).where(inArray(mistakeBookmarks.userId, userKeys));
          await tx
            .delete(promoters)
            .where(or(inArray(promoters.userId, userKeys), eq(promoters.email, cleanEmail)));
          await tx.delete(subAdmins).where(eq(subAdmins.email, cleanEmail));
          await tx
            .delete(referralCommissions)
            .where(eq(referralCommissions.beneficiaryUserId, numId));
          await tx
            .update(referralCommissions)
            .set({
              sourceUserName: `${target.name} (Deleted #${numId})`,
            })
            .where(eq(referralCommissions.sourceUserId, numId));
          await tx.delete(withdrawalRequests).where(eq(withdrawalRequests.userId, numId));
          await tx.delete(dailyCheckins).where(eq(dailyCheckins.userId, numId));
          await tx.delete(giftClaims).where(eq(giftClaims.userId, numId));
          await tx.delete(schoolBatchMembers).where(eq(schoolBatchMembers.userId, numId));

          const [removed] = await tx.delete(users).where(eq(users.id, numId)).returning();
          return {
            deleted: Boolean(removed),
            deletedUser: removed ? mapUser(removed) : undefined,
          };
        });
      } catch (err) {
        throw wrapDbError('users.deleteById', err);
      }
    },
  },

  questions: {
    async count(): Promise<number> {
      await ensureSeeded();
      try {
        const res = await pgDb.select({ value: count() }).from(questions);
        return Number(res[0]?.value ?? 0);
      } catch (err) {
        throw wrapDbError('questions.count', err);
      }
    },

    async find(filter: { subject?: string; difficulty?: string; mode?: string; search?: string } = {}): Promise<IQuestion[]> {
      await ensureSeeded();
      try {
        const conditions = [];
        if (filter.subject && filter.subject !== 'all') {
          conditions.push(eq(questions.subject, filter.subject));
        }
        if (filter.difficulty && filter.difficulty !== 'all') {
          conditions.push(eq(questions.difficulty, filter.difficulty));
        }
        if (filter.mode && filter.mode !== 'all') {
          conditions.push(or(eq(questions.mode, filter.mode), eq(questions.mode, 'both'))!);
        }

        const query = conditions.length > 0
          ? pgDb.select().from(questions).where(and(...conditions)).orderBy(desc(questions.createdAt))
          : pgDb.select().from(questions).orderBy(desc(questions.createdAt));

        let list = (await query).map(mapQuestion);
        if (filter.search) {
          const s = filter.search.toLowerCase();
          list = list.filter(
            (q) =>
              q.prompt.toLowerCase().includes(s) ||
              q.topic.toLowerCase().includes(s) ||
              q.subject.toLowerCase().includes(s)
          );
        }
        return list;
      } catch (err) {
        throw wrapDbError('questions.find', err);
      }
    },

    async findByIds(ids: string[]): Promise<IQuestion[]> {
      await ensureSeeded();
      try {
        const numIds = ids.map(parseSerialId).filter((n): n is number => n !== null);
        if (numIds.length === 0) return [];
        const rows = await pgDb.select().from(questions).where(inArray(questions.id, numIds));
        return rows.map(mapQuestion);
      } catch (err) {
        throw wrapDbError('questions.findByIds', err);
      }
    },

    async create(data: Omit<IQuestion, '_id' | 'createdAt'>): Promise<IQuestion> {
      try {
        const inserted = await pgDb
          .insert(questions)
          .values({
            prompt: data.prompt,
            options: data.options,
            correctOptionIndex: data.correctOptionIndex,
            explanation: data.explanation,
            subject: data.subject,
            topic: data.topic,
            difficulty: data.difficulty,
            mode: data.mode,
            marks: data.marks,
            negativeMarks: data.negativeMarks,
            createdBy: data.createdBy || null,
          })
          .returning();
        return mapQuestion(inserted[0]);
      } catch (err) {
        throw wrapDbError('questions.create', err);
      }
    },

    async createMany(items: Omit<IQuestion, '_id' | 'createdAt'>[]): Promise<IQuestion[]> {
      if (items.length === 0) return [];
      try {
        const inserted = await pgDb
          .insert(questions)
          .values(
            items.map((item) => ({
              prompt: item.prompt,
              options: item.options,
              correctOptionIndex: item.correctOptionIndex,
              explanation: item.explanation,
              subject: item.subject,
              topic: item.topic,
              difficulty: item.difficulty,
              mode: item.mode,
              marks: item.marks,
              negativeMarks: item.negativeMarks,
              createdBy: item.createdBy || null,
            }))
          )
          .returning();
        return inserted.map(mapQuestion);
      } catch (err) {
        throw wrapDbError('questions.createMany', err);
      }
    },

    async update(id: string, patch: Partial<IQuestion>): Promise<IQuestion | null> {
      try {
        const numId = parseSerialId(id);
        if (numId === null) return null;
        const { _id: _omitId, createdAt: _omitCreatedAt, ...safePatch } = patch;
        const updated = await pgDb
          .update(questions)
          .set(safePatch)
          .where(eq(questions.id, numId))
          .returning();
        return updated[0] ? mapQuestion(updated[0]) : null;
      } catch (err) {
        throw wrapDbError('questions.update', err);
      }
    },

    async delete(id: string): Promise<boolean> {
      try {
        const numId = parseSerialId(id);
        if (numId === null) return false;
        const deleted = await pgDb.delete(questions).where(eq(questions.id, numId)).returning({ id: questions.id });
        return deleted.length > 0;
      } catch (err) {
        throw wrapDbError('questions.delete', err);
      }
    },
  },

  contests: {
    async count(): Promise<number> {
      await ensureSeeded();
      try {
        const res = await pgDb.select({ value: count() }).from(contests);
        return Number(res[0]?.value ?? 0);
      } catch (err) {
        throw wrapDbError('contests.count', err);
      }
    },

    async findAll(): Promise<IContest[]> {
      await ensureSeeded();
      try {
        const rows = await pgDb.select().from(contests).orderBy(desc(contests.createdAt));
        return rows.map(mapContest);
      } catch (err) {
        throw wrapDbError('contests.findAll', err);
      }
    },

    async findById(id: string): Promise<IContest | null> {
      await ensureSeeded();
      try {
        const numId = parseSerialId(id);
        if (numId === null) return null;
        const rows = await pgDb.select().from(contests).where(eq(contests.id, numId)).limit(1);
        return rows[0] ? mapContest(rows[0]) : null;
      } catch (err) {
        throw wrapDbError('contests.findById', err);
      }
    },

    async create(data: Omit<IContest, '_id' | 'createdAt'>): Promise<IContest> {
      try {
        const inserted = await pgDb
          .insert(contests)
          .values({
            title: data.title,
            subtitle: data.subtitle,
            subject: data.subject,
            entryFeeInr: data.entryFeeInr,
            prizePoolInr: data.prizePoolInr,
            durationMinutes: data.durationMinutes,
            questionIds: data.questionIds,
            questionCount: data.questionCount,
            roundsCount: data.roundsCount ?? 10,
            questionsPerRound: data.questionsPerRound ?? 5,
            marksPerQuestion: data.marksPerQuestion,
            negativeMarking: data.negativeMarking,
            maxSeats: data.maxSeats,
            enrolledCount: data.enrolledCount,
            startsAt: data.startsAt,
            endsAt: data.endsAt,
            liveExamAt: data.liveExamAt || null,
            liveExamNotice:
              data.liveExamNotice ||
              'Next Level Live Exam runs daily at 8:00 PM IST. Join Exam Hall 10 minutes before start time.',
            status: data.status,
            prizeBreakdown: data.prizeBreakdown,
          })
          .returning();
        return mapContest(inserted[0]);
      } catch (err) {
        throw wrapDbError('contests.create', err);
      }
    },

    async update(id: string, patch: Partial<IContest>): Promise<IContest | null> {
      try {
        const numId = parseSerialId(id);
        if (numId === null) return null;
        const { _id: _omitId, createdAt: _omitCreatedAt, ...safePatch } = patch;
        const updated = await pgDb
          .update(contests)
          .set(safePatch)
          .where(eq(contests.id, numId))
          .returning();
        return updated[0] ? mapContest(updated[0]) : null;
      } catch (err) {
        throw wrapDbError('contests.update', err);
      }
    },

    async incrementEnrolled(id: string): Promise<void> {
      try {
        const numId = parseSerialId(id);
        if (numId === null) return;
        await pgDb
          .update(contests)
          .set({ enrolledCount: sql`${contests.enrolledCount} + 1` })
          .where(eq(contests.id, numId));
      } catch (err) {
        throw wrapDbError('contests.incrementEnrolled', err);
      }
    },

    async delete(id: string): Promise<boolean> {
      try {
        const numId = parseSerialId(id);
        if (numId === null) return false;
        const deleted = await pgDb.delete(contests).where(eq(contests.id, numId)).returning({ id: contests.id });
        return deleted.length > 0;
      } catch (err) {
        throw wrapDbError('contests.delete', err);
      }
    },
  },

  attempts: {
    async create(data: Omit<IAttempt, '_id'>): Promise<IAttempt> {
      try {
        const inserted = await pgDb
          .insert(attempts)
          .values({
            userId: data.userId,
            userName: data.userName,
            userInstitution: data.userInstitution || '',
            mode: data.mode,
            contestId: data.contestId || null,
            contestTitle: data.contestTitle || null,
            subject: data.subject,
            questionIds: data.questionIds,
            answers: data.answers,
            score: data.score,
            maxScore: data.maxScore,
            accuracy: data.accuracy,
            correctCount: data.correctCount,
            wrongCount: data.wrongCount,
            skippedCount: data.skippedCount,
            timeTakenSec: data.timeTakenSec,
            timeTakenMs: data.timeTakenMs ?? data.timeTakenSec * 1000,
            level: data.level ?? 1,
            batchNumber: data.batchNumber ?? 1,
            qualifiedNextLevel: Boolean(data.qualifiedNextLevel),
            status: data.status,
            startedAt: data.startedAt,
            submittedAt: data.submittedAt || null,
          })
          .returning();
        return mapAttempt(inserted[0]);
      } catch (err) {
        throw wrapDbError('attempts.create', err);
      }
    },

    async findById(id: string): Promise<IAttempt | null> {
      try {
        const numId = parseSerialId(id);
        if (numId === null) return null;
        const rows = await pgDb.select().from(attempts).where(eq(attempts.id, numId)).limit(1);
        return rows[0] ? mapAttempt(rows[0]) : null;
      } catch (err) {
        throw wrapDbError('attempts.findById', err);
      }
    },

    async update(id: string, patch: Partial<IAttempt>): Promise<IAttempt | null> {
      try {
        const numId = parseSerialId(id);
        if (numId === null) return null;
        const { _id: _omitId, ...safePatch } = patch;
        const updated = await pgDb
          .update(attempts)
          .set(safePatch)
          .where(eq(attempts.id, numId))
          .returning();
        return updated[0] ? mapAttempt(updated[0]) : null;
      } catch (err) {
        throw wrapDbError('attempts.update', err);
      }
    },

    async findByUser(userId: string): Promise<IAttempt[]> {
      try {
        const rows = await pgDb
          .select()
          .from(attempts)
          .where(and(eq(attempts.userId, userId), eq(attempts.status, 'submitted')))
          .orderBy(desc(attempts.submittedAt));
        return rows.map(mapAttempt);
      } catch (err) {
        throw wrapDbError('attempts.findByUser', err);
      }
    },

    async findSubmittedByContest(contestId: string, level?: number): Promise<IAttempt[]> {
      await ensureSeeded();
      try {
        const conditions = [eq(attempts.contestId, contestId), eq(attempts.status, 'submitted')];
        if (typeof level === 'number') {
          conditions.push(eq(attempts.level, level));
        }
        const rows = await pgDb
          .select()
          .from(attempts)
          .where(and(...conditions))
          .orderBy(desc(attempts.score), desc(attempts.correctCount), asc(attempts.timeTakenMs), asc(attempts.id));
        return rows.map(mapAttempt);
      } catch (err) {
        throw wrapDbError('attempts.findSubmittedByContest', err);
      }
    },

    async findPaidSubmittedByContest(contestId: string, level = 1): Promise<IAttempt[]> {
      await ensureSeeded();
      try {
        const [paidRows, promoterUserIds] = await Promise.all([
          pgDb
            .select({ userId: payments.userId })
            .from(payments)
            .where(and(eq(payments.contestId, contestId), eq(payments.status, 'paid'))),
          fetchActivePromoterUserIds(),
        ]);
        const paidUserIds = Array.from(new Set([...paidRows.map((p) => p.userId), ...promoterUserIds]));
        if (paidUserIds.length === 0) return [];

        const rows = await pgDb
          .select()
          .from(attempts)
          .where(
            and(
              eq(attempts.contestId, contestId),
              eq(attempts.level, level),
              eq(attempts.status, 'submitted'),
              inArray(attempts.userId, paidUserIds)
            )
          )
          .orderBy(asc(attempts.submittedAt), asc(attempts.id));
        return rows.map(mapAttempt);
      } catch (err) {
        throw wrapDbError('attempts.findPaidSubmittedByContest', err);
      }
    },

    async findAllPaidSubmitted(level = 1): Promise<IAttempt[]> {
      await ensureSeeded();
      try {
        const paidRows = await pgDb
          .select({ userId: payments.userId, contestId: payments.contestId })
          .from(payments)
          .where(eq(payments.status, 'paid'));
        if (paidRows.length === 0) return [];
        const paidPairSet = new Set(paidRows.map((p) => `${p.userId}:${p.contestId}`));

        const rows = await pgDb
          .select()
          .from(attempts)
          .where(and(eq(attempts.mode, 'scholarship'), eq(attempts.level, level), eq(attempts.status, 'submitted')))
          .orderBy(asc(attempts.submittedAt), asc(attempts.id));
        return rows
          .filter((r) => r.contestId && paidPairSet.has(`${r.userId}:${r.contestId}`))
          .map(mapAttempt);
      } catch (err) {
        throw wrapDbError('attempts.findAllPaidSubmitted', err);
      }
    },

    async findAllSubmitted(): Promise<IAttempt[]> {
      await ensureSeeded();
      try {
        const rows = await pgDb
          .select()
          .from(attempts)
          .where(eq(attempts.status, 'submitted'))
          .orderBy(desc(attempts.submittedAt));
        return rows.map(mapAttempt);
      } catch (err) {
        throw wrapDbError('attempts.findAllSubmitted', err);
      }
    },

    async findUserContestAttempt(userId: string, contestId: string, level?: number): Promise<IAttempt | null> {
      try {
        const conditions = [eq(attempts.userId, userId), eq(attempts.contestId, contestId)];
        if (typeof level === 'number') {
          conditions.push(eq(attempts.level, level));
        }
        const rows = await pgDb
          .select()
          .from(attempts)
          .where(and(...conditions))
          .orderBy(desc(attempts.level), desc(attempts.id))
          .limit(1);
        return rows[0] ? mapAttempt(rows[0]) : null;
      } catch (err) {
        throw wrapDbError('attempts.findUserContestAttempt', err);
      }
    },

    async findUserContestAttempts(userId: string, contestId: string): Promise<IAttempt[]> {
      try {
        const rows = await pgDb
          .select()
          .from(attempts)
          .where(and(eq(attempts.userId, userId), eq(attempts.contestId, contestId)))
          .orderBy(asc(attempts.level), asc(attempts.id));
        return rows.map(mapAttempt);
      } catch (err) {
        throw wrapDbError('attempts.findUserContestAttempts', err);
      }
    },

    async count(): Promise<number> {
      await ensureSeeded();
      try {
        const res = await pgDb
          .select({ value: count() })
          .from(attempts)
          .where(eq(attempts.status, 'submitted'));
        return Number(res[0]?.value ?? 0);
      } catch (err) {
        throw wrapDbError('attempts.count', err);
      }
    },
  },

  payments: {
    async create(data: Omit<IPayment, '_id' | 'createdAt'>): Promise<IPayment> {
      try {
        const inserted = await pgDb
          .insert(payments)
          .values({
            userId: data.userId,
            userName: data.userName,
            userEmail: data.userEmail,
            contestId: data.contestId,
            contestTitle: data.contestTitle,
            orderId: data.orderId,
            paymentId: data.paymentId || null,
            signature: data.signature || null,
            utrNumber: data.utrNumber || null,
            payerUpiId: data.payerUpiId || null,
            utrSubmittedAt: data.utrSubmittedAt || null,
            approvedBy: data.approvedBy || null,
            reviewNote: data.reviewNote || null,
            amountInr: data.amountInr,
            bonusUsedPaise: data.bonusUsedPaise ?? 0,
            currency: data.currency,
            method: data.method,
            gateway: data.gateway,
            status: data.status,
            paidAt: data.paidAt || null,
          })
          .returning();
        return mapPayment(inserted[0]);
      } catch (err) {
        throw wrapDbError('payments.create', err);
      }
    },

    async findById(id: string): Promise<IPayment | null> {
      try {
        const numId = parseSerialId(id);
        if (numId === null) return null;
        const rows = await pgDb.select().from(payments).where(eq(payments.id, numId)).limit(1);
        return rows[0] ? mapPayment(rows[0]) : null;
      } catch (err) {
        throw wrapDbError('payments.findById', err);
      }
    },

    async findByOrderId(orderId: string): Promise<IPayment | null> {
      try {
        const rows = await pgDb.select().from(payments).where(eq(payments.orderId, orderId)).limit(1);
        return rows[0] ? mapPayment(rows[0]) : null;
      } catch (err) {
        throw wrapDbError('payments.findByOrderId', err);
      }
    },

    async findPaidRegistration(userId: string, contestId: string): Promise<IPayment | null> {
      try {
        const rows = await pgDb
          .select()
          .from(payments)
          .where(
            and(
              eq(payments.userId, userId),
              eq(payments.contestId, contestId),
              eq(payments.status, 'paid')
            )
          )
          .limit(1);
        return rows[0] ? mapPayment(rows[0]) : null;
      } catch (err) {
        throw wrapDbError('payments.findPaidRegistration', err);
      }
    },

    async findLatestByUserAndContest(userId: string, contestId: string): Promise<IPayment | null> {
      try {
        const rows = await pgDb
          .select()
          .from(payments)
          .where(and(eq(payments.userId, userId), eq(payments.contestId, contestId)))
          .orderBy(desc(payments.id));
        if (rows.length === 0) return null;
        const paid = rows.find((r) => r.status === 'paid');
        if (paid) return mapPayment(paid);
        const pending = rows.find((r) => r.status === 'pending_approval');
        if (pending) return mapPayment(pending);
        const nonCreated = rows.find((r) => r.status !== 'created');
        return mapPayment(nonCreated ?? rows[0]);
      } catch (err) {
        throw wrapDbError('payments.findLatestByUserAndContest', err);
      }
    },

    async getUserContestEntryState(userId: string, contestId: string): Promise<{
      paidCount: number;
      submittedLevel1Count: number;
      unusedPaidTickets: number;
      inProgressAttempt: IAttempt | null;
      hasNextLevelUnlock: boolean;
      nextLevelToUnlock: number;
      isPromoterAccess: boolean;
      canEnterExam: boolean;
      paymentStatus: 'none' | 'pending_approval' | 'paid' | 'rejected';
      activePaidPayment: IPayment | null;
      latestPayment: IPayment | null;
      attemptsCompletedCount: number;
      latestSubmittedAttempt: IAttempt | null;
    }> {
      try {
        const [payRows, attemptRows, isPromoterAccess] = await Promise.all([
          pgDb
            .select()
            .from(payments)
            .where(and(eq(payments.userId, userId), eq(payments.contestId, contestId)))
            .orderBy(desc(payments.id)),
          pgDb
            .select()
            .from(attempts)
            .where(and(eq(attempts.userId, userId), eq(attempts.contestId, contestId)))
            .orderBy(asc(attempts.id)),
          checkUserPromoterActive(userId),
        ]);

        const mappedPayments = payRows.map(mapPayment);
        const mappedAttempts = attemptRows.map(mapAttempt);

        const paidPayments = mappedPayments.filter((p) => p.status === 'paid');
        const submittedAttempts = mappedAttempts.filter((a) => a.status === 'submitted');
        const submittedLevel1Count = submittedAttempts.filter((a) => (a.level ?? 1) === 1).length;
        const inProgressAttempt = mappedAttempts.find((a) => a.status === 'in_progress') ?? null;

        const maxSubmittedLevel = Math.min(3, submittedAttempts.reduce((m, a) => Math.max(m, a.level ?? 1), 1));
        let hasNextLevelUnlock = false;
        let nextLevelToUnlock = 1;
        for (let lvl = maxSubmittedLevel; lvl >= 1; lvl--) {
          if (lvl >= 4) continue;
          const earnedNext = submittedAttempts.filter(
            (a) => (a.level ?? 1) === lvl && Boolean(a.qualifiedNextLevel)
          ).length;
          const usedNext = submittedAttempts.filter((a) => (a.level ?? 1) === lvl + 1).length;
          if (earnedNext > usedNext) {
            hasNextLevelUnlock = true;
            nextLevelToUnlock = lvl + 1;
            break;
          }
        }

        const paidCount = paidPayments.length;
        const unusedPaidTickets = Math.max(0, paidCount - submittedLevel1Count);
        const canEnterExam =
          unusedPaidTickets > 0 || Boolean(inProgressAttempt) || hasNextLevelUnlock || isPromoterAccess;
        const activePaidPayment = paidPayments[0] ?? null;

        let paymentStatus: 'none' | 'pending_approval' | 'paid' | 'rejected' = 'none';
        let latestPayment: IPayment | null = null;

        if (canEnterExam) {
          paymentStatus = 'paid';
          latestPayment = activePaidPayment;
        } else {
          const lastPaidId = activePaidPayment ? Number(activePaidPayment._id) : 0;
          const newerPayments = mappedPayments.filter((p) => Number(p._id) > lastPaidId);
          const pending = newerPayments.find((p) => p.status === 'pending_approval') ?? null;
          const rejected = newerPayments.find((p) => p.status === 'rejected') ?? null;
          if (pending) {
            paymentStatus = 'pending_approval';
            latestPayment = pending;
          } else if (rejected) {
            paymentStatus = 'rejected';
            latestPayment = rejected;
          }
        }

        const latestSubmittedAttempt =
          submittedAttempts.length > 0 ? submittedAttempts[submittedAttempts.length - 1] : null;

        return {
          paidCount,
          submittedLevel1Count,
          unusedPaidTickets,
          inProgressAttempt,
          hasNextLevelUnlock,
          nextLevelToUnlock,
          isPromoterAccess,
          canEnterExam,
          paymentStatus,
          activePaidPayment,
          latestPayment,
          attemptsCompletedCount: submittedAttempts.length,
          latestSubmittedAttempt,
        };
      } catch (err) {
        throw wrapDbError('payments.getUserContestEntryState', err);
      }
    },

    async findActiveByUtr(utrNumber: string): Promise<IPayment | null> {
      try {
        const normalized = utrNumber.trim().toUpperCase();
        const rows = await pgDb
          .select()
          .from(payments)
          .where(
            and(
              eq(payments.utrNumber, normalized),
              inArray(payments.status, ['pending_approval', 'paid'])
            )
          )
          .limit(1);
        return rows[0] ? mapPayment(rows[0]) : null;
      } catch (err) {
        throw wrapDbError('payments.findActiveByUtr', err);
      }
    },

    async submitManualUtr(params: {
      userId: string;
      userName: string;
      userEmail: string;
      contestId: string;
      contestTitle: string;
      amountInr: number;
      utrNumber: string;
      payerUpiId?: string;
    }): Promise<IPayment> {
      try {
        const nowIso = new Date().toISOString();
        const normalizedUtr = params.utrNumber.trim().toUpperCase();
        const orderId = `utr_${params.contestId}_${Date.now().toString(36)}_${crypto.randomBytes(2).toString('hex')}`;
        const inserted = await pgDb
          .insert(payments)
          .values({
            userId: params.userId,
            userName: params.userName,
            userEmail: params.userEmail,
            contestId: params.contestId,
            contestTitle: params.contestTitle,
            orderId,
            paymentId: normalizedUtr,
            utrNumber: normalizedUtr,
            payerUpiId: params.payerUpiId?.trim() || null,
            utrSubmittedAt: nowIso,
            reviewNote: null,
            amountInr: params.amountInr,
            currency: 'INR',
            method: 'UPI / QR (UTR)',
            gateway: 'manual_upi',
            status: 'pending_approval',
          })
          .returning();
        return mapPayment(inserted[0]);
      } catch (err) {
        throw wrapDbError('payments.submitManualUtr', err);
      }
    },

    async approvePending(id: string, adminEmail: string, reviewNote?: string): Promise<IPayment | null> {
      try {
        const numId = parseSerialId(id);
        if (numId === null) return null;
        const paidAt = new Date().toISOString();
        const updated = await pgDb
          .update(payments)
          .set({
            status: 'paid',
            paidAt,
            approvedBy: adminEmail,
            reviewNote: reviewNote?.trim() || 'Verified & approved by Admin',
          })
          .where(
            and(
              eq(payments.id, numId),
              inArray(payments.status, ['pending_approval', 'created', 'rejected'])
            )
          )
          .returning();
        return updated[0] ? mapPayment(updated[0]) : null;
      } catch (err) {
        throw wrapDbError('payments.approvePending', err);
      }
    },

    async rejectPending(id: string, adminEmail: string, reviewNote?: string): Promise<IPayment | null> {
      try {
        const numId = parseSerialId(id);
        if (numId === null) return null;
        const rejectedRow = await pgDb.transaction(async (tx) => {
          const updated = await tx
            .update(payments)
            .set({
              status: 'rejected',
              approvedBy: adminEmail,
              reviewNote: reviewNote?.trim() || 'UTR not matched in UPI statement. Please verify and resubmit.',
            })
            .where(
              and(
                eq(payments.id, numId),
                inArray(payments.status, ['pending_approval', 'created'])
              )
            )
            .returning();

          const row = updated[0];
          if (!row) return null;

          if ((row.bonusUsedPaise ?? 0) > 0) {
            const numericUid = Number(row.userId);
            if (Number.isInteger(numericUid) && numericUid > 0) {
              const [refundRow] = await tx
                .insert(referralCommissions)
                .values({
                  txKey: `utr_bonus_ref_${row.id}`,
                  beneficiaryUserId: numericUid,
                  beneficiaryName: row.userName,
                  sourceUserId: numericUid,
                  sourceUserName: 'IBS Admin',
                  contestId: row.contestId,
                  contestTitle: row.contestTitle,
                  paymentOrderId: row.orderId,
                  entryType: 'contest_bonus_refund',
                  level: 0,
                  percentBps: 0,
                  baseAmountPaise: row.bonusUsedPaise,
                  amountPaise: row.bonusUsedPaise,
                  note: `Refunded ₹${(row.bonusUsedPaise / 100).toFixed(0)} Check-in Bonus Coins after UTR rejection`,
                })
                .onConflictDoNothing({ target: referralCommissions.txKey })
                .returning({ id: referralCommissions.id });

              if (refundRow) {
                await tx
                  .update(users)
                  .set({
                    bonusBalancePaise: sql`${users.bonusBalancePaise} + ${row.bonusUsedPaise}`,
                  })
                  .where(eq(users.id, numericUid));
              }
            }
          }

          return row;
        });
        return rejectedRow ? mapPayment(rejectedRow) : null;
      } catch (err) {
        throw wrapDbError('payments.rejectPending', err);
      }
    },

    async findByUser(userId: string): Promise<IPayment[]> {
      try {
        const trimmed = String(userId || '').trim();
        const numId = parseSerialId(trimmed);
        const userRows =
          numId !== null
            ? await pgDb.select({ id: users.id, uid: users.uid, email: users.email }).from(users).where(eq(users.id, numId)).limit(1)
            : await pgDb.select({ id: users.id, uid: users.uid, email: users.email }).from(users).where(eq(users.uid, trimmed)).limit(1);

        const matchedUser = userRows[0];
        if (!matchedUser) {
          const rows = await pgDb
            .select()
            .from(payments)
            .where(eq(payments.userId, trimmed))
            .orderBy(desc(payments.createdAt));
          return rows.map(mapPayment);
        }

        const keys = Array.from(
          new Set([trimmed, String(matchedUser.id), String(matchedUser.uid || '').trim()].filter((k) => k.length > 0))
        );
        const cleanEmail = String(matchedUser.email || '').trim().toLowerCase();
        const rows = await pgDb
          .select()
          .from(payments)
          .where(
            cleanEmail
              ? or(
                  inArray(payments.userId, keys),
                  sql`lower(trim(${payments.userEmail})) = ${cleanEmail}`
                )
              : inArray(payments.userId, keys)
          )
          .orderBy(desc(payments.createdAt));
        return rows.map(mapPayment);
      } catch (err) {
        throw wrapDbError('payments.findByUser', err);
      }
    },

    async listAll(): Promise<IPayment[]> {
      try {
        const rows = await pgDb.select().from(payments).orderBy(desc(payments.createdAt));
        return rows.map(mapPayment);
      } catch (err) {
        throw wrapDbError('payments.listAll', err);
      }
    },

    async markPaid(
      orderId: string,
      paymentId: string,
      signature: string,
      method: string
    ): Promise<IPayment | null> {
      try {
        const paidAt = new Date().toISOString();
        const updated = await pgDb
          .update(payments)
          .set({ status: 'paid', paymentId, signature, method, paidAt })
          .where(eq(payments.orderId, orderId))
          .returning();
        return updated[0] ? mapPayment(updated[0]) : null;
      } catch (err) {
        throw wrapDbError('payments.markPaid', err);
      }
    },
  },

  paymentSettings: {
    async getOrCreate(): Promise<IPaymentSettings> {
      try {
        const [existing] = await pgDb.select().from(paymentSettings).limit(1);
        if (existing) {
          return {
            upiId: existing.upiId,
            payeeName: existing.payeeName,
            bankName: existing.bankName || '',
            accountHolder: existing.accountHolder || '',
            accountNumber: existing.accountNumber || '',
            ifscCode: existing.ifscCode || '',
            instructions: existing.instructions,
            updatedAt:
              existing.updatedAt instanceof Date
                ? existing.updatedAt.toISOString()
                : String(existing.updatedAt),
          };
        }
        const [inserted] = await pgDb
          .insert(paymentSettings)
          .values({
            upiId: 'indianbest@upi',
            payeeName: "India's Best Scholarship",
            bankName: '',
            accountHolder: '',
            accountNumber: '',
            ifscCode: '',
            instructions:
              'Scan QR or copy UPI ID, complete exact exam fee payment, and enter your 12-digit UTR number for Admin verification.',
          })
          .returning();
        return {
          upiId: inserted.upiId,
          payeeName: inserted.payeeName,
          bankName: inserted.bankName || '',
          accountHolder: inserted.accountHolder || '',
          accountNumber: inserted.accountNumber || '',
          ifscCode: inserted.ifscCode || '',
          instructions: inserted.instructions,
          updatedAt:
            inserted.updatedAt instanceof Date
              ? inserted.updatedAt.toISOString()
              : String(inserted.updatedAt),
        };
      } catch (err) {
        throw wrapDbError('paymentSettings.getOrCreate', err);
      }
    },

    async update(input: {
      upiId: string;
      payeeName: string;
      bankName?: string;
      accountHolder?: string;
      accountNumber?: string;
      ifscCode?: string;
      instructions: string;
    }): Promise<IPaymentSettings> {
      try {
        const current = await this.getOrCreate();
        void current;
        const [row] = await pgDb.select().from(paymentSettings).limit(1);
        const [updated] = await pgDb
          .update(paymentSettings)
          .set({
            upiId: input.upiId.trim(),
            payeeName: input.payeeName.trim(),
            bankName: (input.bankName ?? '').trim(),
            accountHolder: (input.accountHolder ?? '').trim(),
            accountNumber: (input.accountNumber ?? '').trim(),
            ifscCode: (input.ifscCode ?? '').trim().toUpperCase(),
            instructions: input.instructions.trim(),
            updatedAt: new Date(),
          })
          .where(eq(paymentSettings.id, row.id))
          .returning();
        return {
          upiId: updated.upiId,
          payeeName: updated.payeeName,
          bankName: updated.bankName || '',
          accountHolder: updated.accountHolder || '',
          accountNumber: updated.accountNumber || '',
          ifscCode: updated.ifscCode || '',
          instructions: updated.instructions,
          updatedAt:
            updated.updatedAt instanceof Date
              ? updated.updatedAt.toISOString()
              : String(updated.updatedAt),
        };
      } catch (err) {
        throw wrapDbError('paymentSettings.update', err);
      }
    },
  },

  adminBootstrap: {
    async get(): Promise<IAdminBootstrap | null> {
      try {
        const rows = await pgDb.select().from(adminBootstraps).limit(1);
        return rows[0] ? mapAdminBootstrap(rows[0]) : null;
      } catch (err) {
        throw wrapDbError('adminBootstrap.get', err);
      }
    },

    async createOnce(adminEmail: string, passcodeHash: string): Promise<IAdminBootstrap | null> {
      try {
        const existing = await pgDb.select().from(adminBootstraps).limit(1);
        if (existing[0]) return null;
        const inserted = await pgDb
          .insert(adminBootstraps)
          .values({
            adminEmail,
            passcodeHash,
          })
          .returning();
        return mapAdminBootstrap(inserted[0]);
      } catch (err) {
        throw wrapDbError('adminBootstrap.createOnce', err);
      }
    },
  },

  promoters: {
    async isUserPromoter(userId: string): Promise<boolean> {
      return checkUserPromoterActive(userId);
    },

    async listAll() {
      try {
        const [promoRows, userRows] = await Promise.all([
          pgDb.select().from(promoters).orderBy(desc(promoters.id)),
          pgDb.select({ id: users.id, name: users.name, email: users.email, phone: users.phone }).from(users),
        ]);

        const byId = new Map(userRows.map((u) => [String(u.id), u]));
        const byEmail = new Map(userRows.map((u) => [u.email.trim().toLowerCase(), u]));
        const byPhone = new Map(
          userRows.filter((u) => Boolean(u.phone)).map((u) => [u.phone!.trim(), u])
        );

        return promoRows.map((row) => {
          const matched =
            (row.userId ? byId.get(row.userId) : undefined) ||
            (row.email ? byEmail.get(row.email.trim().toLowerCase()) : undefined) ||
            (row.phone ? byPhone.get(row.phone.trim()) : undefined);
          return {
            id: row.id,
            userId: row.userId || (matched ? String(matched.id) : null),
            email: row.email || '',
            phone: row.phone || '',
            label: row.label || '',
            isActive: Boolean(row.isActive),
            addedBy: row.addedBy || 'admin',
            createdAt: row.createdAt instanceof Date ? row.createdAt.toISOString() : String(row.createdAt),
            matchedUserName: matched?.name,
            matchedUserEmail: matched?.email,
            matchedUserPhone: matched?.phone || undefined,
          };
        });
      } catch (err) {
        throw wrapDbError('promoters.listAll', err);
      }
    },

    async createOrEnable(input: {
      email?: string;
      phone?: string;
      label?: string;
      addedBy?: string;
    }) {
      try {
        const cleanEmail = (input.email || '').trim().toLowerCase();
        const cleanPhone = input.phone ? normalizePhoneNumber(input.phone) : '';
        const cleanLabel = (input.label || '').trim().slice(0, 100);

        let matchedUser: typeof users.$inferSelect | undefined;
        if (cleanEmail) {
          const r = await pgDb.select().from(users).where(eq(users.email, cleanEmail)).limit(1);
          matchedUser = r[0];
        }
        if (!matchedUser && cleanPhone) {
          const r = await pgDb.select().from(users).where(eq(users.phone, cleanPhone)).limit(1);
          matchedUser = r[0];
        }

        const resolvedEmail = cleanEmail || matchedUser?.email?.toLowerCase() || '';
        const resolvedPhone = cleanPhone || matchedUser?.phone || '';
        const resolvedUserId = matchedUser ? String(matchedUser.id) : null;

        const matchConds = [];
        if (resolvedEmail) matchConds.push(eq(promoters.email, resolvedEmail));
        if (resolvedPhone) matchConds.push(eq(promoters.phone, resolvedPhone));
        if (resolvedUserId) matchConds.push(eq(promoters.userId, resolvedUserId));

        if (matchConds.length > 0) {
          const existing = await pgDb
            .select()
            .from(promoters)
            .where(or(...matchConds))
            .limit(1);

          if (existing[0]) {
            const [updated] = await pgDb
              .update(promoters)
              .set({
                userId: resolvedUserId || existing[0].userId,
                email: resolvedEmail || existing[0].email,
                phone: resolvedPhone || existing[0].phone,
                label: cleanLabel || existing[0].label,
                isActive: true,
              })
              .where(eq(promoters.id, existing[0].id))
              .returning();
            return updated;
          }
        }

        const [inserted] = await pgDb
          .insert(promoters)
          .values({
            userId: resolvedUserId,
            email: resolvedEmail,
            phone: resolvedPhone,
            label: cleanLabel,
            isActive: true,
            addedBy: input.addedBy || 'admin',
          })
          .returning();
        return inserted;
      } catch (err) {
        throw wrapDbError('promoters.createOrEnable', err);
      }
    },

    async toggleActive(id: number, isActive: boolean) {
      try {
        const [updated] = await pgDb
          .update(promoters)
          .set({ isActive })
          .where(eq(promoters.id, id))
          .returning();
        return updated || null;
      } catch (err) {
        throw wrapDbError('promoters.toggleActive', err);
      }
    },

    async delete(id: number): Promise<boolean> {
      try {
        const deleted = await pgDb
          .delete(promoters)
          .where(eq(promoters.id, id))
          .returning({ id: promoters.id });
        return deleted.length > 0;
      } catch (err) {
        throw wrapDbError('promoters.delete', err);
      }
    },
  },

  subAdmins: {
    async listAll() {
      try {
        const rows = await pgDb.select().from(subAdmins).orderBy(desc(subAdmins.id));
        return rows.map((r) => ({
          id: r.id,
          name: r.name,
          email: r.email,
          roleLabel: r.roleLabel,
          permissions: sanitizeAdminPermissions(r.permissions),
          isActive: r.isActive,
          addedBy: r.addedBy,
          lastLoginAt: r.lastLoginAt instanceof Date ? r.lastLoginAt.toISOString() : r.lastLoginAt ? String(r.lastLoginAt) : null,
          createdAt: r.createdAt instanceof Date ? r.createdAt.toISOString() : String(r.createdAt),
        }));
      } catch (err) {
        throw wrapDbError('subAdmins.listAll', err);
      }
    },

    async findByEmail(email: string) {
      try {
        const clean = email.trim().toLowerCase();
        if (!clean) return null;
        const rows = await pgDb.select().from(subAdmins).where(eq(subAdmins.email, clean)).limit(1);
        return rows[0] || null;
      } catch (err) {
        throw wrapDbError('subAdmins.findByEmail', err);
      }
    },

    async findById(id: number) {
      try {
        const rows = await pgDb.select().from(subAdmins).where(eq(subAdmins.id, id)).limit(1);
        return rows[0] || null;
      } catch (err) {
        throw wrapDbError('subAdmins.findById', err);
      }
    },

    async create(input: {
      name: string;
      email: string;
      passcodeHash: string;
      roleLabel: string;
      permissions: AdminPermissionKey[];
      addedBy: string;
    }) {
      try {
        const cleanEmail = input.email.trim().toLowerCase();
        const [created] = await pgDb
          .insert(subAdmins)
          .values({
            name: input.name.trim(),
            email: cleanEmail,
            passcodeHash: input.passcodeHash,
            roleLabel: input.roleLabel.trim() || 'Staff Admin',
            permissions: sanitizeAdminPermissions(input.permissions),
            isActive: true,
            addedBy: input.addedBy || 'admin',
          })
          .returning();
        return {
          id: created.id,
          name: created.name,
          email: created.email,
          roleLabel: created.roleLabel,
          permissions: sanitizeAdminPermissions(created.permissions),
          isActive: created.isActive,
          addedBy: created.addedBy,
          lastLoginAt: null as string | null,
          createdAt: created.createdAt instanceof Date ? created.createdAt.toISOString() : String(created.createdAt),
        };
      } catch (err) {
        throw wrapDbError('subAdmins.create', err);
      }
    },

    async update(
      id: number,
      patch: {
        name?: string;
        roleLabel?: string;
        permissions?: AdminPermissionKey[];
        isActive?: boolean;
        passcodeHash?: string;
      }
    ) {
      try {
        const updateData: Record<string, unknown> = {};
        if (typeof patch.name === 'string') updateData.name = patch.name.trim();
        if (typeof patch.roleLabel === 'string') updateData.roleLabel = patch.roleLabel.trim() || 'Staff Admin';
        if (Array.isArray(patch.permissions)) {
          updateData.permissions = sanitizeAdminPermissions(patch.permissions);
        }
        if (typeof patch.isActive === 'boolean') updateData.isActive = patch.isActive;
        if (typeof patch.passcodeHash === 'string' && patch.passcodeHash) {
          updateData.passcodeHash = patch.passcodeHash;
        }
        const [updated] = await pgDb
          .update(subAdmins)
          .set(updateData)
          .where(eq(subAdmins.id, id))
          .returning();
        if (!updated) return null;
        return {
          id: updated.id,
          name: updated.name,
          email: updated.email,
          roleLabel: updated.roleLabel,
          permissions: sanitizeAdminPermissions(updated.permissions),
          isActive: updated.isActive,
          addedBy: updated.addedBy,
          lastLoginAt: updated.lastLoginAt instanceof Date ? updated.lastLoginAt.toISOString() : updated.lastLoginAt ? String(updated.lastLoginAt) : null,
          createdAt: updated.createdAt instanceof Date ? updated.createdAt.toISOString() : String(updated.createdAt),
        };
      } catch (err) {
        throw wrapDbError('subAdmins.update', err);
      }
    },

    async touchLastLogin(id: number) {
      try {
        await pgDb
          .update(subAdmins)
          .set({ lastLoginAt: new Date() })
          .where(eq(subAdmins.id, id));
      } catch {
        // non-fatal
      }
    },

    async delete(id: number): Promise<boolean> {
      try {
        const deleted = await pgDb
          .delete(subAdmins)
          .where(eq(subAdmins.id, id))
          .returning({ id: subAdmins.id });
        return deleted.length > 0;
      } catch (err) {
        throw wrapDbError('subAdmins.delete', err);
      }
    },
  },
};
