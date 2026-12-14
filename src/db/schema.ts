import { relations } from 'drizzle-orm';
import { boolean, integer, jsonb, pgTable, serial, text, timestamp } from 'drizzle-orm/pg-core';

export interface PrizeTierRecord {
  rankRange: string;
  label: string;
  amountInr: number;
}

export interface RankRewardTierRecord {
  id: string;
  title: string;
  minDirects: number;
  minTeamSize: number;
  minPaidVolumeInr: number;
  rewardInr: number;
  badge: string;
  enabled: boolean;
}

export interface StudentGiftTierRecord {
  id: string;
  title: string;
  description: string;
  costInr: number;
  badge: string;
  enabled: boolean;
}

export interface AttemptAnswerRecord {
  questionId: string;
  selectedOptionIndex: number | null;
  correctOptionIndex: number;
  isCorrect: boolean;
  marksAwarded: number;
  timeSpentSec: number;
  subject: string;
  topic: string;
}

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  name: text('name').notNull(),
  email: text('email').notNull().unique(),
  phone: text('phone'),
  passwordHash: text('password_hash').notNull().default(''),
  role: text('role').notNull().default('student'),
  state: text('state').notNull().default(''),
  institution: text('institution').notNull().default(''),
  xp: integer('xp').notNull().default(0),
  streakDays: integer('streak_days').notNull().default(1),
  referralCode: text('referral_code'),
  referredByUserId: integer('referred_by_user_id'),
  walletBalancePaise: integer('wallet_balance_paise').notNull().default(0),
  bonusBalancePaise: integer('bonus_balance_paise').notNull().default(0),
  checkinDaysCount: integer('checkin_days_count').notNull().default(0),
  lastCheckinDateIst: text('last_checkin_date_ist').notNull().default(''),
  totalReferralEarnedPaise: integer('total_referral_earned_paise').notNull().default(0),
  totalRankRewardPaise: integer('total_rank_reward_paise').notNull().default(0),
  directReferralsCount: integer('direct_referrals_count').notNull().default(0),
  currentRankTitle: text('current_rank_title').notNull().default('Member'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const questions = pgTable('questions', {
  id: serial('id').primaryKey(),
  prompt: text('prompt').notNull(),
  options: jsonb('options').$type<string[]>().notNull(),
  correctOptionIndex: integer('correct_option_index').notNull(),
  explanation: text('explanation').notNull(),
  subject: text('subject').notNull(),
  topic: text('topic').notNull(),
  difficulty: text('difficulty').notNull().default('intermediate'),
  mode: text('mode').notNull().default('both'),
  marks: integer('marks').notNull().default(4),
  negativeMarks: integer('negative_marks').notNull().default(1),
  createdBy: text('created_by'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const contests = pgTable('contests', {
  id: serial('id').primaryKey(),
  title: text('title').notNull(),
  subtitle: text('subtitle').notNull(),
  subject: text('subject').notNull(),
  entryFeeInr: integer('entry_fee_inr').notNull(),
  prizePoolInr: integer('prize_pool_inr').notNull(),
  durationMinutes: integer('duration_minutes').notNull(),
  questionIds: jsonb('question_ids').$type<string[]>().notNull().default([]),
  questionCount: integer('question_count').notNull(),
  roundsCount: integer('rounds_count').notNull().default(10),
  questionsPerRound: integer('questions_per_round').notNull().default(5),
  marksPerQuestion: integer('marks_per_question').notNull().default(4),
  negativeMarking: integer('negative_marking').notNull().default(1),
  maxSeats: integer('max_seats').notNull().default(500),
  enrolledCount: integer('enrolled_count').notNull().default(0),
  startsAt: text('starts_at').notNull(),
  endsAt: text('ends_at').notNull(),
  liveExamAt: text('live_exam_at'),
  liveExamNotice: text('live_exam_notice')
    .notNull()
    .default('Next Level Live Exam runs daily at 8:00 PM IST. Join Exam Hall 10 minutes before start time.'),
  status: text('status').notNull().default('live'),
  prizeBreakdown: jsonb('prize_breakdown').$type<PrizeTierRecord[]>().notNull().default([]),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const attempts = pgTable('attempts', {
  id: serial('id').primaryKey(),
  userId: text('user_id').notNull(),
  userName: text('user_name').notNull(),
  userInstitution: text('user_institution').notNull().default(''),
  mode: text('mode').notNull(),
  contestId: text('contest_id'),
  contestTitle: text('contest_title'),
  subject: text('subject').notNull(),
  questionIds: jsonb('question_ids').$type<string[]>().notNull().default([]),
  answers: jsonb('answers').$type<AttemptAnswerRecord[]>().notNull().default([]),
  score: integer('score').notNull().default(0),
  maxScore: integer('max_score').notNull().default(0),
  accuracy: integer('accuracy').notNull().default(0),
  correctCount: integer('correct_count').notNull().default(0),
  wrongCount: integer('wrong_count').notNull().default(0),
  skippedCount: integer('skipped_count').notNull().default(0),
  timeTakenSec: integer('time_taken_sec').notNull().default(0),
  timeTakenMs: integer('time_taken_ms').notNull().default(0),
  level: integer('level').notNull().default(1),
  batchNumber: integer('batch_number').notNull().default(1),
  qualifiedNextLevel: boolean('qualified_next_level').notNull().default(false),
  status: text('status').notNull().default('in_progress'),
  startedAt: text('started_at').notNull(),
  submittedAt: text('submitted_at'),
});

export const payments = pgTable('payments', {
  id: serial('id').primaryKey(),
  userId: text('user_id').notNull(),
  userName: text('user_name').notNull(),
  userEmail: text('user_email').notNull(),
  contestId: text('contest_id').notNull(),
  contestTitle: text('contest_title').notNull(),
  orderId: text('order_id').notNull().unique(),
  paymentId: text('payment_id'),
  signature: text('signature'),
  utrNumber: text('utr_number'),
  payerUpiId: text('payer_upi_id'),
  utrSubmittedAt: text('utr_submitted_at'),
  approvedBy: text('approved_by'),
  reviewNote: text('review_note'),
  amountInr: integer('amount_inr').notNull(),
  bonusUsedPaise: integer('bonus_used_paise').notNull().default(0),
  currency: text('currency').notNull().default('INR'),
  method: text('method').notNull().default('UPI / QR (UTR)'),
  gateway: text('gateway').notNull().default('manual_upi'),
  status: text('status').notNull().default('created'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  paidAt: text('paid_at'),
});

export const paymentSettings = pgTable('payment_settings', {
  id: serial('id').primaryKey(),
  upiId: text('upi_id').notNull().default('indianbest@upi'),
  payeeName: text('payee_name').notNull().default("India's Best Scholarship"),
  bankName: text('bank_name').notNull().default(''),
  accountHolder: text('account_holder').notNull().default(''),
  accountNumber: text('account_number').notNull().default(''),
  ifscCode: text('ifsc_code').notNull().default(''),
  instructions: text('instructions')
    .notNull()
    .default('Scan QR or copy UPI ID, complete exact exam fee payment, and enter your 12-digit UTR number for Admin verification.'),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const adminBootstraps = pgTable('admin_bootstraps', {
  id: serial('id').primaryKey(),
  adminEmail: text('admin_email').notNull(),
  passcodeHash: text('passcode_hash').notNull(),
  claimedAt: timestamp('claimed_at').defaultNow().notNull(),
});

export const ttsCache = pgTable('tts_cache', {
  id: serial('id').primaryKey(),
  cacheKey: text('cache_key').notNull().unique(),
  lang: text('lang').notNull(),
  voiceName: text('voice_name').notNull().default('Charon'),
  textPreview: text('text_preview').notNull().default(''),
  audioBase64: text('audio_base64').notNull(),
  byteLength: integer('byte_length').notNull().default(0),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const referralSettings = pgTable('referral_settings', {
  id: serial('id').primaryKey(),
  enabled: boolean('enabled').notNull().default(true),
  maxLevels: integer('max_levels').notNull().default(3),
  levelPercents: jsonb('level_percents').$type<number[]>().notNull(),
  sponsorEnabled: boolean('sponsor_enabled').notNull().default(true),
  sponsorPercentBps: integer('sponsor_percent_bps').notNull().default(500),
  incomeShareEnabled: boolean('income_share_enabled').notNull().default(true),
  incomeShareMaxLevels: integer('income_share_max_levels').notNull().default(3),
  incomeSharePercents: jsonb('income_share_percents').$type<number[]>().notNull().default([6, 6, 6]),
  rankRewardsEnabled: boolean('rank_rewards_enabled').notNull().default(true),
  rankTiers: jsonb('rank_tiers').$type<RankRewardTierRecord[]>().notNull(),
  studentReferralEnabled: boolean('student_referral_enabled').notNull().default(true),
  studentRewardPkg30Paise: integer('student_reward_pkg30_paise').notNull().default(500),
  studentRewardPkg50Paise: integer('student_reward_pkg50_paise').notNull().default(800),
  studentRewardPkg100Paise: integer('student_reward_pkg100_paise').notNull().default(1500),
  studentGiftsEnabled: boolean('student_gifts_enabled').notNull().default(true),
  studentGiftCatalog: jsonb('student_gift_catalog').$type<StudentGiftTierRecord[]>().notNull().default([]),
  withdrawalsEnabled: boolean('withdrawals_enabled').notNull().default(true),
  minWithdrawalInr: integer('min_withdrawal_inr').notNull().default(50),
  maxWithdrawalInr: integer('max_withdrawal_inr').notNull().default(50000),
  withdrawalChargeBps: integer('withdrawal_charge_bps').notNull().default(0),
  withdrawalNote: text('withdrawal_note').notNull().default(''),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const referralCommissions = pgTable('referral_commissions', {
  id: serial('id').primaryKey(),
  txKey: text('tx_key').notNull().unique(),
  beneficiaryUserId: integer('beneficiary_user_id').notNull(),
  beneficiaryName: text('beneficiary_name').notNull(),
  sourceUserId: integer('source_user_id').notNull(),
  sourceUserName: text('source_user_name').notNull(),
  contestId: text('contest_id'),
  contestTitle: text('contest_title').notNull().default(''),
  paymentOrderId: text('payment_order_id'),
  entryType: text('entry_type').notNull(), // 'referral_commission' | 'rank_reward' | 'admin_adjustment'
  level: integer('level').notNull().default(0),
  percentBps: integer('percent_bps').notNull().default(0),
  baseAmountPaise: integer('base_amount_paise').notNull().default(0),
  amountPaise: integer('amount_paise').notNull(),
  rankTitle: text('rank_title'),
  note: text('note').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const withdrawalRequests = pgTable('withdrawal_requests', {
  id: serial('id').primaryKey(),
  userId: integer('user_id').notNull(),
  userName: text('user_name').notNull(),
  userEmail: text('user_email').notNull(),
  amountPaise: integer('amount_paise').notNull(),
  chargePercentBps: integer('charge_percent_bps').notNull().default(0),
  adminChargePaise: integer('admin_charge_paise').notNull().default(0),
  netAmountPaise: integer('net_amount_paise').notNull().default(0),
  payoutMethod: text('payout_method').notNull().default('upi'), // 'upi' | 'bank'
  upiId: text('upi_id').notNull().default(''),
  bankName: text('bank_name').notNull().default(''),
  accountHolder: text('account_holder').notNull().default(''),
  accountNumber: text('account_number').notNull().default(''),
  ifscCode: text('ifsc_code').notNull().default(''),
  status: text('status').notNull().default('pending'), // 'pending' | 'approved' | 'rejected'
  payoutReference: text('payout_reference').notNull().default(''),
  adminNote: text('admin_note').notNull().default(''),
  reviewedBy: text('reviewed_by').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  reviewedAt: timestamp('reviewed_at'),
});

export const dailyCheckins = pgTable('daily_checkins', {
  id: serial('id').primaryKey(),
  userId: integer('user_id').notNull(),
  dayNumber: integer('day_number').notNull(),
  dateIst: text('date_ist').notNull(),
  rewardPaise: integer('reward_paise').notNull().default(100),
  txKey: text('tx_key').notNull().unique(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const giftClaims = pgTable('gift_claims', {
  id: serial('id').primaryKey(),
  userId: integer('user_id').notNull(),
  userName: text('user_name').notNull(),
  userEmail: text('user_email').notNull(),
  giftId: text('gift_id').notNull(),
  giftTitle: text('gift_title').notNull(),
  costPaise: integer('cost_paise').notNull(),
  recipientName: text('recipient_name').notNull(),
  phone: text('phone').notNull(),
  deliveryAddress: text('delivery_address').notNull(),
  status: text('status').notNull().default('pending'), // 'pending' | 'approved' | 'rejected'
  dispatchRef: text('dispatch_ref').notNull().default(''),
  adminNote: text('admin_note').notNull().default(''),
  reviewedBy: text('reviewed_by').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  reviewedAt: timestamp('reviewed_at'),
});

export const schoolBatches = pgTable('school_batches', {
  id: serial('id').primaryKey(),
  batchCode: text('batch_code').notNull().unique(),
  schoolName: text('school_name').notNull(),
  teacherName: text('teacher_name').notNull(),
  teacherUserId: integer('teacher_user_id').notNull(),
  classRange: text('class_range').notNull().default('Class 5–12'),
  subjectFocus: text('subject_focus').notNull().default('All Subjects'),
  cityState: text('city_state').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const schoolBatchMembers = pgTable('school_batch_members', {
  id: serial('id').primaryKey(),
  batchId: integer('batch_id').notNull(),
  userId: integer('user_id').notNull(),
  studentName: text('student_name').notNull(),
  classLabel: text('class_label').notNull().default('Class 8'),
  memberKey: text('member_key').notNull().unique(),
  joinedAt: timestamp('joined_at').defaultNow().notNull(),
});

export const scholarshipAlerts = pgTable('scholarship_alerts', {
  id: serial('id').primaryKey(),
  title: text('title').notNull(),
  organizer: text('organizer').notNull(),
  eligibleClasses: text('eligible_classes').notNull(),
  benefitSummary: text('benefit_summary').notNull(),
  deadlineText: text('deadline_text').notNull(),
  category: text('category').notNull().default('Government'), // 'Government' | 'Olympiad' | 'Merit Exam'
  applyUrl: text('apply_url').notNull(),
  highlights: text('highlights').notNull().default(''),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const mistakeBookmarks = pgTable('mistake_bookmarks', {
  id: serial('id').primaryKey(),
  userId: text('user_id').notNull(),
  questionId: text('question_id').notNull(),
  entryKey: text('entry_key').notNull().unique(),
  status: text('status').notNull().default('active'), // 'active' | 'mastered'
  personalNote: text('personal_note').notNull().default(''),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const promoters = pgTable('promoters', {
  id: serial('id').primaryKey(),
  userId: text('user_id'),
  email: text('email').notNull().default(''),
  phone: text('phone').notNull().default(''),
  label: text('label').notNull().default(''),
  isActive: boolean('is_active').notNull().default(true),
  addedBy: text('added_by').notNull().default('admin'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const subAdmins = pgTable('sub_admins', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  email: text('email').notNull().unique(),
  passcodeHash: text('passcode_hash').notNull(),
  roleLabel: text('role_label').notNull().default('Staff Admin'),
  permissions: jsonb('permissions').$type<string[]>().notNull().default([]),
  isActive: boolean('is_active').notNull().default(true),
  addedBy: text('added_by').notNull().default('admin'),
  lastLoginAt: timestamp('last_login_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const usersRelations = relations(users, ({ many }) => ({
  attempts: many(attempts),
  payments: many(payments),
}));

export const contestsRelations = relations(contests, ({ many }) => ({
  attempts: many(attempts),
  payments: many(payments),
}));

export const attemptsRelations = relations(attempts, ({ one }) => ({
  user: one(users, {
    fields: [attempts.userId],
    references: [users.uid],
  }),
}));

export const paymentsRelations = relations(payments, ({ one }) => ({
  user: one(users, {
    fields: [payments.userId],
    references: [users.uid],
  }),
}));
