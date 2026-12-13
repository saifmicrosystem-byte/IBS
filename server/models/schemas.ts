export type UserRole = 'student' | 'admin';
export type DifficultyLevel = 'beginner' | 'intermediate' | 'advanced';
export type QuestionMode = 'practice' | 'scholarship' | 'both';
export type ContestStatus = 'upcoming' | 'live' | 'completed';
export type PaymentStatus = 'created' | 'pending_approval' | 'paid' | 'rejected' | 'failed';

export interface IUser {
  _id: string;
  uid?: string;
  name: string;
  email: string;
  phone?: string;
  passwordHash: string;
  role: UserRole;
  state?: string;
  institution?: string;
  xp: number;
  streakDays: number;
  referralCode?: string;
  walletBalancePaise?: number;
  bonusBalancePaise?: number;
  checkinDaysCount?: number;
  lastCheckinDateIst?: string;
  currentRankTitle?: string;
  createdAt: string;
}

export interface IQuestion {
  _id: string;
  prompt: string;
  options: string[];
  correctOptionIndex: number;
  explanation: string;
  subject: string;
  topic: string;
  difficulty: DifficultyLevel;
  mode: QuestionMode;
  marks: number;
  negativeMarks: number;
  createdBy?: string;
  createdAt: string;
}

export interface IPrizeTier {
  rankRange: string;
  label: string;
  amountInr: number;
}

export interface IContest {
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
  prizeBreakdown: IPrizeTier[];
  createdAt: string;
}

export interface IAttemptAnswer {
  questionId: string;
  selectedOptionIndex: number | null;
  correctOptionIndex: number;
  isCorrect: boolean;
  marksAwarded: number;
  timeSpentSec: number;
  subject: string;
  topic: string;
}

export interface IAttempt {
  _id: string;
  userId: string;
  userName: string;
  userInstitution?: string;
  mode: 'practice' | 'scholarship';
  contestId?: string;
  contestTitle?: string;
  subject: string;
  questionIds: string[];
  answers: IAttemptAnswer[];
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
  qualifiedNextLevel?: boolean;
  status: 'in_progress' | 'submitted';
  startedAt: string;
  submittedAt?: string;
}

export interface IPayment {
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
  currency: 'INR';
  method: string;
  gateway: 'razorpay' | 'sandbox_hmac' | 'manual_upi' | 'free_test' | 'wallet_bonus';
  status: PaymentStatus;
  createdAt: string;
  paidAt?: string;
}

export interface IPaymentSettings {
  upiId: string;
  payeeName: string;
  bankName: string;
  accountHolder: string;
  accountNumber: string;
  ifscCode: string;
  instructions: string;
  updatedAt: string;
}

export interface IAdminBootstrap {
  _id: string;
  adminEmail: string;
  passcodeHash: string;
  claimedAt: string;
}
