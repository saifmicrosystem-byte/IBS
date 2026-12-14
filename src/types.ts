export type UserRole = 'student' | 'admin';

export type AccountTier = 'none' | 'student' | 'associate';

export type AdminPermissionKey =
  | 'questions'
  | 'contests'
  | 'leaderboards'
  | 'deposits'
  | 'withdrawals'
  | 'payment_settings'
  | 'referrals'
  | 'reports'
  | 'promoters'
  | 'studyhub'
  | 'students'
  | 'overview';

export interface UserProfile {
  id: string;
  name: string;
  email: string;
  phone?: string;
  role: UserRole;
  state?: string;
  institution?: string;
  xp: number;
  streakDays: number;
  referralCode?: string;
  referralUnlocked?: boolean;
  accountTier?: AccountTier;
  walletBalanceInr?: number;
  bonusBalanceInr?: number;
  checkinDaysCount?: number;
  lastCheckinDateIst?: string;
  currentRankTitle?: string;
  isPromoter?: boolean;
  adminType?: 'super_admin' | 'sub_admin';
  adminPermissions?: AdminPermissionKey[];
  adminRoleLabel?: string;
}

export type DifficultyLevel = 'beginner' | 'intermediate' | 'advanced';
export type QuestionMode = 'practice' | 'scholarship' | 'both';
export type ContestStatus = 'upcoming' | 'live' | 'completed';

export interface QuizQuestion {
  _id: string;
  prompt: string;
  options: string[];
  subject: string;
  topic: string;
  difficulty: DifficultyLevel;
  marks: number;
  negativeMarks: number;
  correctOptionIndex?: number;
  explanation?: string;
  mode?: QuestionMode;
}

export interface PrizeTier {
  rankRange: string;
  label: string;
  amountInr: number;
}

export interface Contest {
  _id: string;
  title: string;
  subtitle: string;
  subject: string;
  entryFeeInr: number;
  prizePoolInr: number;
  durationMinutes: number;
  questionIds: string[];
  questionCount: number;
  roundsCount?: number;
  questionsPerRound?: number;
  marksPerQuestion: number;
  negativeMarking: number;
  maxSeats: number;
  enrolledCount: number;
  startsAt: string;
  endsAt: string;
  liveExamAt?: string | null;
  liveExamNotice?: string;
  status: ContestStatus;
  prizeBreakdown: PrizeTier[];
  isEnrolled?: boolean;
  isPaid?: boolean;
  isPromoterAccess?: boolean;
  paymentStatus?: 'none' | 'pending_approval' | 'paid' | 'rejected';
  latestPayment?: {
    _id: string;
    orderId: string;
    utrNumber?: string;
    payerUpiId?: string;
    status: string;
    reviewNote?: string;
    amountInr: number;
    createdAt: string;
    utrSubmittedAt?: string;
    paidAt?: string;
  } | null;
  hasSubmitted?: boolean;
  attemptsCount?: number;
  paidCount?: number;
  unusedTickets?: number;
  userScore?: number | null;
  userLevel?: number;
  userQualifiedNextLevel?: boolean;
  activeBatchNumber?: number;
  activeBatchFilledCount?: number;
  totalPaidParticipants?: number;
}

export interface LobbyParticipant {
  userId: string;
  userName: string;
  state: string;
  joinedAt: string;
  seatNumber: number;
}

export interface BatchLobbySnapshot {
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
  participants: LobbyParticipant[];
}

export interface BreakdownItem {
  questionId: string;
  prompt: string;
  options: string[];
  selectedOptionIndex: number | null;
  correctOptionIndex: number;
  isCorrect: boolean;
  marksAwarded: number;
  timeSpentSec: number;
  subject: string;
  topic: string;
  explanation: string;
}

export interface QuizResult {
  attemptId: string | null;
  score: number;
  maxScore: number;
  accuracy: number;
  correctCount: number;
  wrongCount: number;
  skippedCount: number;
  timeTakenSec: number;
  timeTakenMs?: number;
  level?: number;
  batchNumber?: number;
  batchFilledCount?: number;
  batchComplete?: boolean;
  qualifiedNextLevel?: boolean;
  scholarshipAwardInr?: number;
  rank?: number;
  xpEarned: number;
  breakdown: BreakdownItem[];
}

export interface ContestLeaderboardEntry {
  rank: number;
  attemptId: string;
  userId: string;
  userName: string;
  institution: string;
  score: number;
  maxScore: number;
  accuracy: number;
  timeTakenSec: number;
  timeTakenMs?: number;
  scholarshipAwardInr: number;
  submittedAt?: string;
}

export interface BatchLeaderboardEntry {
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

export interface ContestBatchLeaderboardResponse {
  contest: {
    _id: string;
    title: string;
    entryFeeInr: number;
    prizePoolInr: number;
    questionCount: number;
  };
  batchSize: number;
  topShortlistCount?: number;
  qualifiersCount: number;
  isFinalLevel?: boolean;
  level: number;
  availableLevels: number[];
  batchNumber: number;
  totalBatches: number;
  filledCount: number;
  batchComplete: boolean;
  totalPaidParticipants: number;
  batchSummaries: BatchSummaryInfo[];
  entries: BatchLeaderboardEntry[];
}

export interface GlobalLeaderEntry {
  rank: number;
  userId: string;
  name: string;
  institution: string;
  xp: number;
  attempts: number;
  scholarshipCount: number;
  avgAccuracy: number;
}

export interface GlobalBatchLeaderboardResponse {
  batchSize: number;
  topShortlistCount?: number;
  qualifiersCount: number;
  isFinalLevel?: boolean;
  availableLevels?: number[];
  level: number;
  batchNumber: number;
  totalBatches: number;
  filledCount: number;
  batchComplete: boolean;
  totalPaidParticipants: number;
  batchSummaries: BatchSummaryInfo[];
  entries: BatchLeaderboardEntry[];
  leaders: GlobalLeaderEntry[];
  liveConnections: number;
  totalSubmissions: number;
}

export interface AnalyticsData {
  summary: {
    xp: number;
    globalRank: number;
    totalLearners: number;
    totalAttempts: number;
    scholarshipAttempts: number;
    practiceAttempts: number;
    avgAccuracy: number;
    avgTimePerQuestion: number;
  };
  subjectBreakdown: Array<{
    subject: string;
    accuracy: number;
    questionsSolved: number;
    avgTimeSec: number;
  }>;
  trend: Array<{
    index: number;
    label: string;
    accuracy: number;
    scorePct: number;
    mode: 'practice' | 'scholarship';
    submittedAt: string;
  }>;
  recentAttempts: Array<{
    _id: string;
    mode: 'practice' | 'scholarship';
    title: string;
    subject: string;
    score: number;
    maxScore: number;
    accuracy: number;
    correctCount: number;
    wrongCount: number;
    timeTakenSec: number;
    submittedAt: string;
  }>;
  scholarshipStatuses?: UserScholarshipStatus[];
}

export interface UserScholarshipStatus {
  contestId: string;
  contestTitle: string;
  entryFeeInr: number;
  prizePoolInr: number;
  level: number;
  batchNumber: number;
  batchSize: number;
  filledCount: number;
  batchComplete: boolean;
  rank: number | null;
  score: number | null;
  maxScore: number | null;
  isTop10: boolean;
  isWinner: boolean;
  isGrandFinalist: boolean;
  scholarshipAwardInr: number;
  canEnterExam: boolean;
  nextLevelToEnter: number;
  unusedPaidTickets: number;
  paymentStatus: 'none' | 'pending_approval' | 'paid' | 'rejected';
  liveExamAt: string | null;
  liveExamNotice: string;
}

export interface PaymentRecord {
  _id: string;
  userId: string;
  userName: string;
  userEmail: string;
  contestId: string;
  contestTitle: string;
  orderId: string;
  paymentId?: string;
  signature?: string;
  utrNumber?: string;
  payerUpiId?: string;
  utrSubmittedAt?: string;
  approvedBy?: string;
  reviewNote?: string;
  amountInr: number;
  bonusUsedPaise?: number;
  currency: string;
  method: string;
  gateway: string;
  status: 'created' | 'pending_approval' | 'paid' | 'rejected' | 'failed';
  createdAt: string;
  paidAt?: string;
}

export interface PaymentSettings {
  upiId: string;
  payeeName: string;
  bankName?: string;
  accountHolder?: string;
  accountNumber?: string;
  ifscCode?: string;
  instructions: string;
  updatedAt?: string;
}

export interface PlatformStats {
  questionCount: number;
  contestCount: number;
  totalPrizePool: number;
  attemptsCount: number;
  usersCount: number;
  liveConnections: number;
}

export interface RankRewardTier {
  id: string;
  title: string;
  minDirects: number;
  minTeamSize: number;
  minPaidVolumeInr: number;
  rewardInr: number;
  badge: string;
  enabled: boolean;
  unlocked?: boolean;
}

export interface StudentGiftTier {
  id: string;
  title: string;
  description: string;
  costInr: number;
  badge: string;
  enabled: boolean;
}

export interface GiftClaimRequest {
  id: string;
  userId: string;
  userName: string;
  userEmail: string;
  giftId: string;
  giftTitle: string;
  costInr: number;
  recipientName: string;
  phone: string;
  deliveryAddress: string;
  status: 'pending' | 'approved' | 'rejected';
  dispatchRef?: string;
  adminNote?: string;
  reviewedBy?: string;
  createdAt: string;
  reviewedAt?: string;
}

export interface ReferralSettingsConfig {
  enabled: boolean;
  maxLevels: number;
  levelPercents: number[];
  sponsorEnabled: boolean;
  sponsorPercent: number;
  incomeShareEnabled: boolean;
  incomeShareMaxLevels: number;
  incomeSharePercents: number[];
  rankRewardsEnabled: boolean;
  rankTiers: RankRewardTier[];
  studentReferralEnabled: boolean;
  studentRewardPkg30Inr: number;
  studentRewardPkg50Inr: number;
  studentRewardPkg100Inr: number;
  studentGiftsEnabled: boolean;
  studentGiftCatalog: StudentGiftTier[];
  withdrawalsEnabled: boolean;
  minWithdrawalInr: number;
  maxWithdrawalInr: number;
  withdrawalChargePercent: number;
  withdrawalNote: string;
}

export interface ReferralLedgerEntry {
  id: string;
  entryType: 'referral_commission' | 'rank_reward' | 'admin_adjustment' | string;
  beneficiaryName?: string;
  sourceUserName: string;
  contestTitle: string;
  level: number;
  percent: number;
  baseAmountInr?: number;
  amountInr: number;
  rankTitle?: string;
  note: string;
  createdAt: string;
}

export interface WithdrawalRequest {
  id: string;
  userId: string;
  userName: string;
  userEmail: string;
  amountInr: number;
  chargePercent?: number;
  adminChargeInr?: number;
  netAmountInr?: number;
  payoutMethod: 'upi' | 'bank';
  upiId?: string;
  bankName?: string;
  accountHolder?: string;
  accountNumber?: string;
  ifscCode?: string;
  status: 'pending' | 'approved' | 'rejected';
  payoutReference?: string;
  adminNote?: string;
  reviewedBy?: string;
  createdAt: string;
  reviewedAt?: string;
}

export interface DownlineMemberNode {
  id: number;
  parentUserId: number;
  parentName: string;
  level: number;
  name: string;
  state: string;
  institution?: string;
  referralCode?: string;
  accountTier?: AccountTier;
  currentRankTitle?: string;
  directsCount?: number;
  subTeamSize?: number;
  paidInr: number;
  earnedForYouInr?: number;
  subTeamPaidInr?: number;
  highestPackageInr?: number;
  paidOrdersCount?: number;
  joinedAt: string;
}

export interface DownlineLevelGroup {
  level: number;
  percent: number;
  isCommissionActive?: boolean;
  totalPaidInr?: number;
  totalEarnedForYouInr?: number;
  activeMembersCount?: number;
  associateCount?: number;
  studentCount?: number;
  members: DownlineMemberNode[];
}

export interface ReferralDashboardData {
  rootUserId?: number;
  referralUnlocked: boolean;
  accountTier: AccountTier;
  isAssociate: boolean;
  isStudentTier: boolean;
  canWithdraw: boolean;
  referralCode: string;
  walletBalanceInr: number;
  bonusBalanceInr?: number;
  totalStudentRewardEarnedInr?: number;
  checkinDaysCount?: number;
  totalReferralEarnedInr: number;
  incomeBreakdown?: {
    activeDownlineIncomeInr: number;
    deletedOrLegacyIncomeInr: number;
    totalReferralEarnedInr: number;
  };
  totalRankRewardInr: number;
  currentRankTitle: string;
  directReferralsCount: number;
  totalTeamSize: number;
  teamPaidVolumeInr: number;
  sponsor: { name: string; referralCode: string } | null;
  canBindReferralOnce: boolean;
  config: {
    enabled: boolean;
    maxLevels: number;
    levelPercents: number[];
    sponsorEnabled: boolean;
    sponsorPercent: number;
    incomeShareEnabled: boolean;
    incomeShareMaxLevels: number;
    incomeSharePercents: number[];
    rankRewardsEnabled: boolean;
    studentReferralEnabled: boolean;
    studentRewardPkg30Inr: number;
    studentRewardPkg50Inr: number;
    studentRewardPkg100Inr: number;
    studentGiftsEnabled: boolean;
    withdrawalsEnabled: boolean;
    minWithdrawalInr: number;
    maxWithdrawalInr: number;
    withdrawalChargePercent: number;
    withdrawalNote: string;
  };
  studentGifts?: StudentGiftTier[];
  giftClaims?: GiftClaimRequest[];
  thisMonthEarningInr?: number;
  totalIncomeShareEarnedInr?: number;
  teamByLevel: DownlineLevelGroup[];
  downlineNodes?: DownlineMemberNode[];
  rankRoadmap: RankRewardTier[];
  withdrawals?: WithdrawalRequest[];
  ledger: ReferralLedgerEntry[];
}

export interface AdminReferralOverviewData {
  settings: ReferralSettingsConfig;
  metrics: {
    totalReferralPaidInr: number;
    totalIncomeSharePaidInr: number;
    totalRankPaidInr: number;
    totalStudentRewardPaidInr: number;
    pendingGiftClaimsCount: number;
    totalAdjustmentInr: number;
    referredUsersCount: number;
  };
  leaders: Array<{
    userId: string;
    name: string;
    email: string;
    referralCode: string;
    accountTier: AccountTier;
    currentRankTitle: string;
    directs: number;
    teamSize: number;
    teamPaidInr: number;
    walletBalanceInr: number;
    bonusBalanceInr: number;
    totalEarnedInr: number;
  }>;
  giftClaims: GiftClaimRequest[];
  ledger: ReferralLedgerEntry[];
}

export interface AdminTransactionReportRow {
  id: string;
  dateIst: string;
  timeIst: string;
  effectiveIso: string;
  userId: string;
  userName: string;
  userEmail: string;
  contestId: string;
  contestTitle: string;
  packageFeeInr: number;
  amountInr: number;
  isFreeTest: boolean;
  utrNumber: string;
  payerUpiId: string;
  method: string;
  gateway: string;
  status: string;
  approvedBy: string;
  orderId: string;
}

export interface AdminDailyReportBucket {
  date: string;
  pkg30Paid: number;
  pkg30Free: number;
  pkg30AmountInr: number;
  pkg50Paid: number;
  pkg50Free: number;
  pkg50AmountInr: number;
  pkg100Paid: number;
  pkg100Free: number;
  pkg100AmountInr: number;
  otherPaid: number;
  otherFree: number;
  otherAmountInr: number;
  totalPaidEntries: number;
  totalFreeTestEntries: number;
  totalJoined: number;
  uniqueUsers: number;
  totalAmountInr: number;
}

export interface AdminTransactionReportData {
  filters: {
    from: string | null;
    to: string | null;
    packageFee: number | null;
    status: string;
    includeFreeTest: boolean;
  };
  totals: {
    totalTransactions: number;
    totalPaidEntries: number;
    totalFreeTestEntries: number;
    totalUniqueUsers: number;
    totalRevenueInr: number;
  };
  summaryByPackage: Array<{
    packageFeeInr: number;
    label: string;
    paidEntries: number;
    freeTestEntries: number;
    totalEntries: number;
    uniqueUsers: number;
    totalAmountInr: number;
  }>;
  dailyRows: AdminDailyReportBucket[];
  transactions: AdminTransactionReportRow[];
}

export interface CheckinSlot {
  day: number;
  rewardInr: number;
  status: 'claimed' | 'claimable' | 'upcoming' | 'locked';
}

export interface DailyCheckinStatus {
  maxDays: number;
  rewardPerDayInr: number;
  completedDays: number;
  checkedInToday: boolean;
  canClaimToday: boolean;
  reachedMax: boolean;
  nextClaimDay: number | null;
  todayIst: string;
  bonusBalanceInr: number;
  withdrawableBalanceInr: number;
  totalWalletInr: number;
  windowStartDay: number;
  windowEndDay: number;
  slots: CheckinSlot[];
}

export interface CertificateData {
  certCode: string;
  attemptId: string;
  holderName: string;
  state: string;
  institution: string;
  mode: 'practice' | 'scholarship' | string;
  title: string;
  subject: string;
  score: number;
  maxScore: number;
  accuracy: number;
  correctCount: number;
  totalQuestions: number;
  level: number;
  batchNumber: number;
  rank: number | null;
  scholarshipAwardInr: number;
  qualifiedNextLevel: boolean;
  issuedAt: string;
}

export interface AdmitCardData {
  ticketNo: string;
  candidateName: string;
  candidateEmail: string;
  state: string;
  institution: string;
  contestId: string;
  contestTitle: string;
  subject: string;
  entryFeeInr: number;
  prizePoolInr: number;
  level: number;
  batchNumber: number;
  seatNumber: number;
  durationMinutes: number;
  questionCount: number;
  liveExamAt: string | null;
  liveExamNotice: string;
  paymentOrderId: string;
  issuedAt: string;
  statusLabel: string;
}

export interface MistakeNotebookItem {
  questionId: string;
  prompt: string;
  options: string[];
  correctOptionIndex: number;
  selectedOptionIndex: number | null;
  explanation: string;
  subject: string;
  topic: string;
  difficulty: DifficultyLevel;
  wrongCount: number;
  lastMissedAt: string;
  sourceTitle: string;
  status: 'active' | 'mastered';
  personalNote: string;
}

export interface WinnersWallEntry {
  attemptId: string;
  certCode: string;
  userName: string;
  state: string;
  institution: string;
  contestId: string;
  contestTitle: string;
  entryFeeInr: number;
  level: number;
  batchNumber: number;
  batchFilled: number;
  batchSize: number;
  batchComplete: boolean;
  rank: number;
  score: number;
  maxScore: number;
  accuracy: number;
  qualifiedNextLevel: boolean;
  scholarshipAwardInr: number;
  submittedAt: string;
}

export interface SchoolBatchStudentRow {
  memberId: number;
  userId: number;
  studentName: string;
  state: string;
  classLabel: string;
  xp: number;
  attemptsCount: number;
  avgAccuracy: number;
  totalCorrect: number;
  joinedAt: string;
}

export interface SchoolBatchRecord {
  id: number;
  batchCode: string;
  schoolName: string;
  teacherName: string;
  teacherUserId: number;
  classRange: string;
  subjectFocus: string;
  cityState: string;
  createdAt: string;
  membersCount: number;
  myClassLabel?: string;
  roster: SchoolBatchStudentRow[];
}

export interface ScholarshipAlertItem {
  id: number;
  title: string;
  organizer: string;
  eligibleClasses: string;
  benefitSummary: string;
  deadlineText: string;
  category: 'Government' | 'Olympiad' | 'Merit Exam' | string;
  applyUrl: string;
  highlights: string;
  isActive: boolean;
  createdAt: string;
}

export interface PromoterRecord {
  id: number;
  userId: string | null;
  email: string;
  phone: string;
  label: string;
  isActive: boolean;
  addedBy: string;
  createdAt: string;
  matchedUserName?: string;
  matchedUserEmail?: string;
  matchedUserPhone?: string;
}

export interface SubAdminRecord {
  id: number;
  name: string;
  email: string;
  roleLabel: string;
  permissions: AdminPermissionKey[];
  isActive: boolean;
  addedBy: string;
  lastLoginAt: string | null;
  createdAt: string;
}

export interface AdminStudentUserRecord {
  id: string;
  name: string;
  email: string;
  phone: string;
  state: string;
  institution: string;
  referralCode: string;
  walletBalanceInr: number;
  bonusBalanceInr: number;
  hasPassword: boolean;
  createdAt: string;
}

export interface AdminLeaderboardLevelSummary {
  level: number;
  batchSize: number;
  totalParticipants: number;
  totalBatches: number;
  completedBatches: number;
  activeBatchNumber: number;
  activeBatchFilledCount: number;
}

export interface AdminContestLeaderboardSummary {
  contest: {
    _id: string;
    title: string;
    subtitle: string;
    subject: string;
    entryFeeInr: number;
    prizePoolInr: number;
    questionCount: number;
    durationMinutes: number;
    status: ContestStatus;
    startsAt: string;
    liveExamAt: string | null;
    liveExamNotice: string;
  };
  totalAllLevels: number;
  levels: AdminLeaderboardLevelSummary[];
}

export interface AdminLeaderboardEntry extends BatchLeaderboardEntry {
  userEmail?: string;
  userPhone?: string;
  userState?: string;
}

export interface AdminLeaderboardsResponse {
  contests: AdminContestLeaderboardSummary[];
  selected: (Omit<ContestBatchLeaderboardResponse, 'entries'> & {
    entries: AdminLeaderboardEntry[];
  }) | null;
}

export type AppView =
  | 'overview'
  | 'practice'
  | 'academic'
  | 'studyhub'
  | 'payment'
  | 'exam'
  | 'leaderboard'
  | 'rewards'
  | 'analytics';
