import type { LangCode } from './i18n';
import type {
  AdminLeaderboardsResponse,
  AdminPermissionKey,
  AdminReferralOverviewData,
  AdminStudentUserRecord,
  AdminTransactionReportData,
  AdmitCardData,
  AnalyticsData,
  BatchLobbySnapshot,
  CertificateData,
  Contest,
  ContestBatchLeaderboardResponse,
  DailyCheckinStatus,
  GiftClaimRequest,
  GlobalBatchLeaderboardResponse,
  MistakeNotebookItem,
  PaymentRecord,
  PaymentSettings,
  PlatformStats,
  PromoterRecord,
  QuizQuestion,
  QuizResult,
  RankRewardTier,
  ReferralDashboardData,
  ReferralSettingsConfig,
  ScholarshipAlertItem,
  SchoolBatchRecord,
  StudentGiftTier,
  SubAdminRecord,
  UserProfile,
  WinnersWallEntry,
  WithdrawalRequest,
} from '../types';

// Persist student JWT token in localStorage so form/Google accounts stay signed in across reloads;
// keep admin token strictly isolated in JS memory.
const SCHOLAR_TOKEN_STORAGE_KEY = 'ibs_scholar_token';

function readStoredScholarToken(): string | null {
  try {
    if (typeof window === 'undefined') return null;
    const raw = window.localStorage.getItem(SCHOLAR_TOKEN_STORAGE_KEY);
    return raw && raw.trim() ? raw.trim() : null;
  } catch {
    return null;
  }
}

let memoryToken: string | null = readStoredScholarToken();
let adminMemoryToken: string | null = null;
const previewActorId: string =
  typeof window !== 'undefined' && typeof window.crypto?.randomUUID === 'function'
    ? window.crypto.randomUUID().slice(0, 16)
    : `pv${Date.now().toString(36)}`;

export function setAuthToken(token: string | null): void {
  const clean = token && token.trim() ? token.trim() : null;
  memoryToken = clean;
  try {
    if (typeof window !== 'undefined') {
      if (clean) {
        window.localStorage.setItem(SCHOLAR_TOKEN_STORAGE_KEY, clean);
      } else {
        window.localStorage.removeItem(SCHOLAR_TOKEN_STORAGE_KEY);
      }
    }
  } catch {
    // ignore storage restrictions
  }
}

export function getAuthToken(): string | null {
  return memoryToken;
}

export function setAdminToken(token: string | null): void {
  adminMemoryToken = token;
}

export function getAdminToken(): string | null {
  return adminMemoryToken;
}

async function requestWithToken<T>(
  path: string,
  token: string | null,
  options: RequestInit & { timeoutMs?: number } = {}
): Promise<T> {
  const { timeoutMs, ...fetchOpts } = options;
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-Preview-Id': previewActorId,
    ...(fetchOpts.headers as Record<string, string> | undefined),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const controller = typeof timeoutMs === 'number' && !fetchOpts.signal ? new AbortController() : null;
  const timerId = controller ? window.setTimeout(() => controller.abort(), timeoutMs) : undefined;
  try {
    const res = await fetch(path, {
      ...fetchOpts,
      headers,
      ...(controller ? { signal: controller.signal } : {}),
    });
    const data = (await res.json().catch(() => ({}))) as { error?: string } & T;
    if (!res.ok) {
      const err = new Error(data.error || `Request failed (${res.status})`) as Error & { status?: number };
      err.status = res.status;
      throw err;
    }
    return data;
  } finally {
    if (timerId !== undefined) window.clearTimeout(timerId);
  }
}

function request<T>(path: string, options: RequestInit & { timeoutMs?: number } = {}): Promise<T> {
  return requestWithToken<T>(path, memoryToken, options);
}

function adminRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  return requestWithToken<T>(path, adminMemoryToken, options);
}

export const api = {
  auth: {
    register(payload: {
      name: string;
      state: string;
      phone: string;
      email: string;
      password: string;
      institution?: string;
      referralCode?: string;
    }) {
      return request<{ token: string; user: UserProfile }>('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    },
    login(payload: { identifier: string; password: string }) {
      return request<{ token: string; user: UserProfile }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    },
    firebaseSync(payload?: { state?: string; institution?: string; referralCode?: string }) {
      return request<{ token?: string; user: UserProfile }>('/api/auth/firebase', {
        method: 'POST',
        body: JSON.stringify(payload || {}),
      });
    },
    me() {
      return request<{ user: UserProfile }>('/api/auth/me');
    },
    adminStatus() {
      return request<{ envPasscodeConfigured: boolean; claimed: boolean; needsFirstRunSetup: boolean }>('/api/auth/admin/status');
    },
    adminClaim(payload: { adminEmail: string; passcode: string }) {
      return request<{ token: string; user: UserProfile }>('/api/auth/admin/claim', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    },
    adminLogin(payload: { passcode: string; adminEmail?: string; loginMode?: 'super_admin' | 'sub_admin' }) {
      return request<{ token: string; user: UserProfile }>('/api/auth/admin/login', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    },
  },

  contests: {
    list() {
      return request<{ contests: Contest[] }>('/api/contests');
    },
    leaderboard(contestId: string, opts?: { batch?: number; level?: number }) {
      const qs = new URLSearchParams();
      if (opts?.batch && opts.batch >= 1) qs.set('batch', String(opts.batch));
      if (opts?.level && opts.level >= 1) qs.set('level', String(opts.level));
      const query = qs.toString();
      return request<ContestBatchLeaderboardResponse>(
        `/api/contests/${contestId}/leaderboard${query ? `?${query}` : ''}`
      );
    },
    globalLeaderboard(opts?: { batch?: number; level?: number }) {
      const qs = new URLSearchParams();
      if (opts?.batch && opts.batch >= 1) qs.set('batch', String(opts.batch));
      if (opts?.level && opts.level >= 1) qs.set('level', String(opts.level));
      const query = qs.toString();
      return request<GlobalBatchLeaderboardResponse>(
        `/api/leaderboard/global${query ? `?${query}` : ''}`
      );
    },
  },

  practice: {
    start(payload: {
      subject: string;
      difficulty: string;
      count: number;
      excludeIds?: string[];
      lang?: LangCode;
      academic?: {
        classLevel: 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12;
        board: 'NCERT' | 'CBSE' | 'ICSE_ISC' | 'STATE_BOARD';
        subject: string;
      };
    }) {
      return request<{ questions: QuizQuestion[]; totalAvailable: number; subjectKey?: string; lang?: LangCode }>(
        '/api/practice/start',
        {
          method: 'POST',
          body: JSON.stringify(payload),
        }
      );
    },
    checkQuestion(payload: { questionId: string; selectedOptionIndex: number | null; lang?: LangCode }) {
      return request<{ questionId: string; isCorrect: boolean; correctOptionIndex: number; explanation: string }>(
        '/api/practice/check-question',
        {
          method: 'POST',
          body: JSON.stringify(payload),
          timeoutMs: 2500,
        }
      );
    },
    submit(payload: {
      subject: string;
      answers: Array<{ questionId: string; selectedOptionIndex: number | null; timeSpentSec: number }>;
      totalTimeSec: number;
      lang?: LangCode;
    }) {
      return request<QuizResult>('/api/practice/submit', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    },
  },

  questions: {
    translate(questionIds: string[], lang: LangCode) {
      return request<{ questions: Array<{ _id: string; prompt: string; options: string[] }>; lang: LangCode }>(
        '/api/questions/translate',
        {
          method: 'POST',
          body: JSON.stringify({ questionIds, lang }),
        }
      );
    },
  },

  exams: {
    start(contestId: string, lang?: LangCode) {
      return request<{
        attemptId: string;
        level?: number;
        contest: {
          _id: string;
          title: string;
          durationMinutes: number;
          marksPerQuestion: number;
          negativeMarking: number;
          prizePoolInr: number;
          roundsCount?: number;
          questionsPerRound?: number;
          level?: number;
        };
        startedAt: string;
        questions: QuizQuestion[];
      }>(`/api/exams/${contestId}/start`, {
        method: 'POST',
        body: JSON.stringify({ lang: lang ?? 'hi' }),
      });
    },
    submit(
      attemptId: string,
      answers: Array<{ questionId: string; selectedOptionIndex: number | null; timeSpentSec: number }>,
      lang?: LangCode,
      elapsedMs?: number
    ) {
      return request<QuizResult>(`/api/exams/${attemptId}/submit`, {
        method: 'POST',
        body: JSON.stringify({
          answers,
          lang: lang ?? 'hi',
          ...(typeof elapsedMs === 'number' ? { elapsedMs } : {}),
        }),
      });
    },
    revealQuestion(
      attemptId: string,
      payload: { questionId: string; selectedOptionIndex: number | null; lang?: LangCode }
    ) {
      return request<{ questionId: string; isCorrect: boolean; correctOptionIndex: number; explanation: string }>(
        `/api/exams/${attemptId}/reveal-question`,
        {
          method: 'POST',
          body: JSON.stringify(payload),
          timeoutMs: 2500,
        }
      );
    },
  },

  lobbies: {
    get(contestId: string) {
      return request<{ lobby: BatchLobbySnapshot | null }>(`/api/lobbies/${contestId}`);
    },
    join(contestId: string) {
      return request<{ lobby: BatchLobbySnapshot }>(`/api/lobbies/${contestId}/join`, {
        method: 'POST',
      });
    },
    instantStart(contestId: string) {
      return request<{ lobby: BatchLobbySnapshot }>(`/api/lobbies/${contestId}/instant-start`, {
        method: 'POST',
      });
    },
    leave(contestId: string) {
      return request<{ lobby: BatchLobbySnapshot | null }>(`/api/lobbies/${contestId}/leave`, {
        method: 'POST',
      });
    },
  },

  payments: {
    upiConfig() {
      return request<{ settings: PaymentSettings; freeTestEnabled?: boolean }>('/api/payments/upi-config');
    },
    freeTestEntry(contestId: string) {
      return request<{ alreadyPaid: boolean; payment: PaymentRecord }>('/api/payments/free-test-entry', {
        method: 'POST',
        body: JSON.stringify({ contestId }),
      });
    },
    submitUtr(payload: {
      contestId: string;
      utrNumber: string;
      payerUpiId?: string;
      useBonusCoins?: boolean;
    }) {
      return request<{ alreadyPaid: boolean; payment: PaymentRecord }>('/api/payments/submit-utr', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    },
    payWithWallet(payload: { contestId: string; useWithdrawableToo?: boolean }) {
      return request<{
        alreadyPaid: boolean;
        payment: PaymentRecord | null;
        bonusUsedInr?: number;
        withdrawableUsedInr?: number;
        bonusBalanceInr?: number;
        walletBalanceInr?: number;
      }>('/api/payments/pay-with-wallet', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    },
    createOrder(contestId: string) {
      return request<{
        alreadyPaid: boolean;
        payment?: PaymentRecord;
        orderId?: string;
        amountInr?: number;
        amountPaise?: number;
        currency?: string;
        gateway?: 'razorpay' | 'sandbox_hmac';
        keyId?: string;
        contestTitle?: string;
      }>('/api/payments/create-order', {
        method: 'POST',
        body: JSON.stringify({ contestId }),
      });
    },
    verify(payload: { orderId: string; paymentId: string; signature: string; method: string }) {
      return request<{ verified: boolean; payment: PaymentRecord }>('/api/payments/verify', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    },
    contestStatus(contestId: string) {
      return request<{
        isPaid: boolean;
        paymentStatus: 'none' | 'pending_approval' | 'paid' | 'rejected';
        latestPayment: PaymentRecord | null;
        unusedPaidTickets: number;
        paidCount: number;
        attemptsCompletedCount: number;
      }>(`/api/payments/contest-status/${contestId}`);
    },
    myOrders() {
      return request<{ orders: PaymentRecord[] }>('/api/payments/my-orders');
    },
  },

  analytics: {
    me() {
      return request<AnalyticsData>('/api/analytics/me');
    },
    platform() {
      return request<PlatformStats>('/api/analytics/platform');
    },
  },

  admin: {
    overview() {
      return adminRequest<{
        metrics: {
          totalQuestions: number;
          totalContests: number;
          liveContests: number;
          totalStudents: number;
          totalSubmissions: number;
          paidRegistrations: number;
          totalRevenueInr: number;
          activeWebSocketClients: number;
        };
        recentPayments: PaymentRecord[];
      }>('/api/admin/overview');
    },
    listQuestions(params: { subject?: string; difficulty?: string; mode?: string; search?: string } = {}) {
      const qs = new URLSearchParams();
      if (params.subject) qs.set('subject', params.subject);
      if (params.difficulty) qs.set('difficulty', params.difficulty);
      if (params.mode) qs.set('mode', params.mode);
      if (params.search) qs.set('search', params.search);
      return adminRequest<{ questions: QuizQuestion[] }>(`/api/admin/questions?${qs.toString()}`);
    },
    createQuestion(payload: Omit<QuizQuestion, '_id'>) {
      return adminRequest<{ question: QuizQuestion }>('/api/admin/questions', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    },
    bulkQuestions(questions: Array<Omit<QuizQuestion, '_id'>>) {
      return adminRequest<{ count: number }>('/api/admin/questions/bulk', {
        method: 'POST',
        body: JSON.stringify({ questions }),
      });
    },
    updateQuestion(id: string, payload: Partial<QuizQuestion>) {
      return adminRequest<{ question: QuizQuestion }>(`/api/admin/questions/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });
    },
    deleteQuestion(id: string) {
      return adminRequest<{ deleted: boolean }>(`/api/admin/questions/${id}`, {
        method: 'DELETE',
      });
    },
    listContests() {
      return adminRequest<{ contests: Contest[] }>('/api/admin/contests');
    },
    createContest(payload: {
      title: string;
      subtitle: string;
      subject: string;
      entryFeeInr: number;
      prizePoolInr: number;
      durationMinutes: number;
      questionCount: number;
      marksPerQuestion: number;
      negativeMarking: number;
      maxSeats: number;
      status: 'upcoming' | 'live' | 'completed';
    }) {
      return adminRequest<{ contest: Contest }>('/api/admin/contests', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    },
    updateContest(id: string, payload: Partial<Contest>) {
      return adminRequest<{ contest: Contest }>(`/api/admin/contests/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });
    },
    deleteContest(id: string) {
      return adminRequest<{ deleted: boolean }>(`/api/admin/contests/${id}`, {
        method: 'DELETE',
      });
    },
    listPayments() {
      return adminRequest<{ payments: PaymentRecord[]; settings: PaymentSettings }>('/api/admin/payments');
    },
    updatePaymentSettings(payload: {
      upiId: string;
      payeeName: string;
      bankName?: string;
      accountHolder?: string;
      accountNumber?: string;
      ifscCode?: string;
      instructions: string;
    }) {
      return adminRequest<{ settings: PaymentSettings }>('/api/admin/payment-settings', {
        method: 'PUT',
        body: JSON.stringify(payload),
      });
    },
    approvePayment(id: string, reviewNote?: string) {
      return adminRequest<{ approved: boolean; payment: PaymentRecord }>(`/api/admin/payments/${id}/approve`, {
        method: 'POST',
        body: JSON.stringify({ reviewNote }),
      });
    },
    rejectPayment(id: string, reviewNote?: string) {
      return adminRequest<{ rejected: boolean; payment: PaymentRecord }>(`/api/admin/payments/${id}/reject`, {
        method: 'POST',
        body: JSON.stringify({ reviewNote }),
      });
    },
    ttsCacheStats() {
      return adminRequest<{
        geminiKeyConfigured: boolean;
        totalClips: number;
        totalBytes: number;
        byLang: Array<{ lang: string; clips: number; bytes: number }>;
      }>('/api/admin/tts-cache/stats');
    },
    pregenerateVoices(payload: { contestId: string; lang: LangCode }) {
      return adminRequest<{
        contestTitle: string;
        lang: LangCode;
        anchorCueMode: boolean;
        summary: {
          total: number;
          alreadyCached: number;
          newlyGenerated: number;
          failed: number;
        };
        stats: {
          geminiKeyConfigured: boolean;
          totalClips: number;
          totalBytes: number;
          byLang: Array<{ lang: string; clips: number; bytes: number }>;
        };
      }>('/api/admin/tts-cache/pregenerate', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    },
    referralOverview() {
      return adminRequest<AdminReferralOverviewData>('/api/admin/referrals');
    },
    updateReferralSettings(payload: ReferralSettingsConfig) {
      return adminRequest<{ settings: ReferralSettingsConfig }>('/api/admin/referrals/settings', {
        method: 'PUT',
        body: JSON.stringify(payload),
      });
    },
    grantManualReward(payload: {
      targetUserId: string;
      amountInr: number;
      entryType: 'rank_reward' | 'admin_adjustment';
      rankTitle?: string;
      note: string;
    }) {
      return adminRequest<{ ok: boolean; txKey: string }>('/api/admin/referrals/manual-reward', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    },
    settleMonthlyIncomeShare(month?: string) {
      return adminRequest<{
        month: string;
        processedSourceEntries: number;
        creditsIssued: number;
        totalDistributedInr: number;
      }>('/api/admin/referrals/settle-income-share', {
        method: 'POST',
        body: JSON.stringify(month ? { month } : {}),
      });
    },
    listWithdrawals() {
      return adminRequest<{ withdrawals: WithdrawalRequest[] }>('/api/admin/withdrawals');
    },
    approveWithdrawal(id: string, payload: { payoutReference?: string; adminNote?: string }) {
      return adminRequest<{ approved: boolean; withdrawal: WithdrawalRequest }>(
        `/api/admin/withdrawals/${id}/approve`,
        {
          method: 'POST',
          body: JSON.stringify(payload),
        }
      );
    },
    rejectWithdrawal(id: string, adminNote?: string) {
      return adminRequest<{ rejected: boolean; withdrawal: WithdrawalRequest }>(
        `/api/admin/withdrawals/${id}/reject`,
        {
          method: 'POST',
          body: JSON.stringify({ adminNote }),
        }
      );
    },
    listGiftClaims() {
      return adminRequest<{ giftClaims: GiftClaimRequest[] }>('/api/admin/gift-claims');
    },
    approveGiftClaim(id: string, payload: { dispatchRef?: string; adminNote?: string }) {
      return adminRequest<{ approved: boolean; giftClaim: GiftClaimRequest }>(
        `/api/admin/gift-claims/${id}/approve`,
        {
          method: 'POST',
          body: JSON.stringify(payload),
        }
      );
    },
    rejectGiftClaim(id: string, adminNote?: string) {
      return adminRequest<{ rejected: boolean; giftClaim: GiftClaimRequest }>(
        `/api/admin/gift-claims/${id}/reject`,
        {
          method: 'POST',
          body: JSON.stringify({ adminNote }),
        }
      );
    },
    transactionReport(params?: {
      from?: string;
      to?: string;
      packageFee?: string;
      status?: string;
      includeFreeTest?: boolean;
    }) {
      const qs = new URLSearchParams();
      if (params?.from) qs.set('from', params.from);
      if (params?.to) qs.set('to', params.to);
      if (params?.packageFee && params.packageFee !== 'all') qs.set('packageFee', params.packageFee);
      if (params?.status) qs.set('status', params.status);
      if (typeof params?.includeFreeTest === 'boolean') {
        qs.set('includeFreeTest', String(params.includeFreeTest));
      }
      const query = qs.toString();
      return adminRequest<AdminTransactionReportData>(
        `/api/admin/reports/transactions${query ? `?${query}` : ''}`
      );
    },
    scholarshipAlerts() {
      return adminRequest<{ alerts: ScholarshipAlertItem[] }>('/api/admin/scholarship-alerts');
    },
    createScholarshipAlert(payload: {
      title: string;
      organizer: string;
      eligibleClasses: string;
      benefitSummary: string;
      deadlineText: string;
      category: 'Government' | 'Olympiad' | 'Merit Exam';
      applyUrl: string;
      highlights?: string;
      isActive?: boolean;
    }) {
      return adminRequest<{ alert: ScholarshipAlertItem }>('/api/admin/scholarship-alerts', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    },
    updateScholarshipAlert(id: number, payload: Partial<ScholarshipAlertItem>) {
      return adminRequest<{ alert: ScholarshipAlertItem }>(`/api/admin/scholarship-alerts/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });
    },
    deleteScholarshipAlert(id: number) {
      return adminRequest<{ deleted: boolean }>(`/api/admin/scholarship-alerts/${id}`, {
        method: 'DELETE',
      });
    },
    schoolBatches() {
      return adminRequest<{
        batches: Array<Omit<SchoolBatchRecord, 'roster'>>;
      }>('/api/admin/school-batches');
    },
    promoters() {
      return adminRequest<{ promoters: PromoterRecord[] }>('/api/admin/promoters');
    },
    addPromoter(payload: { identifier: string; label?: string }) {
      return adminRequest<{ promoter: PromoterRecord; promoters: PromoterRecord[] }>(
        '/api/admin/promoters',
        {
          method: 'POST',
          body: JSON.stringify(payload),
        }
      );
    },
    togglePromoter(id: number, isActive: boolean) {
      return adminRequest<{ promoter: PromoterRecord; promoters: PromoterRecord[] }>(
        `/api/admin/promoters/${id}`,
        {
          method: 'PATCH',
          body: JSON.stringify({ isActive }),
        }
      );
    },
    deletePromoter(id: number) {
      return adminRequest<{ deleted: boolean; promoters: PromoterRecord[] }>(
        `/api/admin/promoters/${id}`,
        {
          method: 'DELETE',
        }
      );
    },
    leaderboards(params?: { contestId?: string; level?: number; batch?: number }) {
      const qs = new URLSearchParams();
      if (params?.contestId) qs.set('contestId', params.contestId);
      if (params?.level && params.level >= 1) qs.set('level', String(params.level));
      if (params?.batch && params.batch >= 1) qs.set('batch', String(params.batch));
      const query = qs.toString();
      return adminRequest<AdminLeaderboardsResponse>(
        `/api/admin/leaderboards${query ? `?${query}` : ''}`
      );
    },
    subAdmins() {
      return adminRequest<{ subAdmins: SubAdminRecord[] }>('/api/admin/sub-admins');
    },
    createSubAdmin(payload: {
      name: string;
      email: string;
      passcode: string;
      roleLabel: string;
      permissions: AdminPermissionKey[];
    }) {
      return adminRequest<{ subAdmin: SubAdminRecord; subAdmins: SubAdminRecord[] }>(
        '/api/admin/sub-admins',
        {
          method: 'POST',
          body: JSON.stringify(payload),
        }
      );
    },
    updateSubAdmin(
      id: number,
      payload: {
        name?: string;
        roleLabel?: string;
        permissions?: AdminPermissionKey[];
        isActive?: boolean;
        newPasscode?: string;
      }
    ) {
      return adminRequest<{ subAdmin: SubAdminRecord; subAdmins: SubAdminRecord[] }>(
        `/api/admin/sub-admins/${id}`,
        {
          method: 'PATCH',
          body: JSON.stringify(payload),
        }
      );
    },
    deleteSubAdmin(id: number) {
      return adminRequest<{ deleted: boolean; subAdmins: SubAdminRecord[] }>(
        `/api/admin/sub-admins/${id}`,
        {
          method: 'DELETE',
        }
      );
    },
    listUsers(search?: string) {
      const qs = search && search.trim() ? `?search=${encodeURIComponent(search.trim())}` : '';
      return adminRequest<{ totalCount: number; users: AdminStudentUserRecord[] }>(
        `/api/admin/users${qs}`
      );
    },
    resetUserPassword(userId: string, newPassword: string) {
      return adminRequest<{
        updated: boolean;
        user: { id: string; name: string; email: string; phone: string; hasPassword: boolean };
      }>(`/api/admin/users/${encodeURIComponent(userId)}/reset-password`, {
        method: 'POST',
        body: JSON.stringify({ newPassword }),
      });
    },
    deleteUser(userId: string) {
      return adminRequest<{
        deleted: boolean;
        deletedUserId: string;
        subAdmins: SubAdminRecord[];
      }>(`/api/admin/users/${encodeURIComponent(userId)}`, {
        method: 'DELETE',
      });
    },
    makeUserSubAdmin(
      userId: string,
      payload: {
        roleLabel: string;
        permissions: AdminPermissionKey[];
        passcode?: string;
        useExistingPassword?: boolean;
      }
    ) {
      return adminRequest<{ subAdmin: SubAdminRecord; subAdmins: SubAdminRecord[] }>(
        `/api/admin/users/${encodeURIComponent(userId)}/make-subadmin`,
        {
          method: 'POST',
          body: JSON.stringify(payload),
        }
      );
    },
  },

  studyHub: {
    verifyCertificate(certCode: string) {
      return request<{ valid: boolean; certificate?: CertificateData; error?: string }>(
        `/api/certificates/verify/${encodeURIComponent(certCode)}`
      );
    },
    getAttemptCertificate(attemptId: string) {
      return request<{ certificate: CertificateData }>(
        `/api/certificates/attempt/${encodeURIComponent(attemptId)}`
      );
    },
    getAdmitCard(contestId: string) {
      return request<{ admitCard: AdmitCardData }>(
        `/api/admit-card/${encodeURIComponent(contestId)}`
      );
    },
    getMistakes() {
      return request<{
        activeMistakes: MistakeNotebookItem[];
        masteredMistakes: MistakeNotebookItem[];
        counts: { active: number; mastered: number; total: number };
        subjects: string[];
      }>('/api/study/mistakes');
    },
    updateMistakeStatus(
      questionId: string,
      payload: { status?: 'active' | 'mastered'; personalNote?: string }
    ) {
      return request<{ item: unknown }>(`/api/study/mistakes/${encodeURIComponent(questionId)}`, {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    },
    getWinnersWall() {
      return request<{
        winners: WinnersWallEntry[];
        summary: {
          totalWinnersShown: number;
          totalQualifiedCount: number;
          totalScholarshipAttempts: number;
          totalPrizePoolInr: number;
        };
      }>('/api/winners/wall');
    },
    createSchoolBatch(payload: {
      schoolName: string;
      teacherName: string;
      classRange: string;
      subjectFocus: string;
      cityState: string;
    }) {
      return request<{ batch: SchoolBatchRecord }>('/api/school-batches', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    },
    joinSchoolBatch(payload: { batchCode: string; classLabel: string }) {
      return request<{ joined: boolean; batch: SchoolBatchRecord }>('/api/school-batches/join', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    },
    getMySchoolBatches() {
      return request<{
        teachingBatches: SchoolBatchRecord[];
        joinedBatches: SchoolBatchRecord[];
      }>('/api/school-batches/my');
    },
    getScholarshipAlerts(category?: string) {
      const qs = category && category !== 'All' ? `?category=${encodeURIComponent(category)}` : '';
      return request<{ alerts: ScholarshipAlertItem[] }>(`/api/scholarship-alerts${qs}`);
    },
  },

  referrals: {
    program() {
      return request<{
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
      }>('/api/referrals/program');
    },
    me() {
      return request<ReferralDashboardData>('/api/referrals/me');
    },
    bind(referralCode: string) {
      return request<{ bound: boolean; sponsorName?: string; dashboard: ReferralDashboardData }>(
        '/api/referrals/bind',
        {
          method: 'POST',
          body: JSON.stringify({ referralCode }),
        }
      );
    },
    withdrawals() {
      return request<{ withdrawals: WithdrawalRequest[] }>('/api/referrals/withdrawals');
    },
    withdraw(payload: {
      amountInr: number;
      payoutMethod: 'upi' | 'bank';
      upiId?: string;
      bankName?: string;
      accountHolder?: string;
      accountNumber?: string;
      ifscCode?: string;
    }) {
      return request<{ withdrawal: WithdrawalRequest; walletBalanceInr: number }>(
        '/api/referrals/withdraw',
        {
          method: 'POST',
          body: JSON.stringify(payload),
        }
      );
    },
    gifts() {
      return request<{
        studentGiftsEnabled: boolean;
        gifts: StudentGiftTier[];
        claims: GiftClaimRequest[];
      }>('/api/referrals/gifts');
    },
    claimGift(payload: {
      giftId: string;
      recipientName: string;
      phone: string;
      deliveryAddress: string;
    }) {
      return request<{ claim: GiftClaimRequest; bonusBalanceInr: number }>(
        '/api/referrals/gifts/claim',
        {
          method: 'POST',
          body: JSON.stringify(payload),
        }
      );
    },
    checkinStatus() {
      return request<DailyCheckinStatus>('/api/referrals/checkin');
    },
    claimCheckin() {
      return request<{
        claimed: boolean;
        claimedDay: number;
        rewardInr: number;
        status: DailyCheckinStatus;
      }>('/api/referrals/checkin/claim', {
        method: 'POST',
      });
    },
  },
};

export interface RealtimeMessage {
  type:
    | 'leaderboard:updated'
    | 'contest:enrolled'
    | 'payment:updated'
    | 'analytics:updated'
    | 'lobby:updated'
    | 'lobby:started'
    | 'connected';
  payload: Record<string, unknown>;
  timestamp: string;
}

export function createRealtimeConnection(
  onMessage: (msg: RealtimeMessage) => void,
  onStatusChange: (connected: boolean) => void
): () => void {
  let ws: WebSocket | null = null;
  let closedByCaller = false;
  let retryTimeout: number | undefined;

  function connect() {
    if (closedByCaller) return;
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    ws = new WebSocket(`${proto}//${window.location.host}/ws`);

    ws.onopen = () => onStatusChange(true);
    ws.onmessage = (event) => {
      try {
        const parsed = JSON.parse(event.data) as RealtimeMessage;
        onMessage(parsed);
      } catch {
        // ignore malformed frames
      }
    };
    ws.onclose = () => {
      onStatusChange(false);
      if (!closedByCaller) {
        retryTimeout = window.setTimeout(connect, 3500);
      }
    };
    ws.onerror = () => {
      onStatusChange(false);
    };
  }

  connect();

  return () => {
    closedByCaller = true;
    if (retryTimeout) window.clearTimeout(retryTimeout);
    if (ws) ws.close();
  };
}
