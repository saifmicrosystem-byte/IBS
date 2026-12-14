import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Award,
  Bell,
  Calendar,
  CheckCircle2,
  Download,
  Edit3,
  Eye,
  EyeOff,
  FileSpreadsheet,
  Gift,
  KeyRound,
  LogOut,
  Package,
  Plus,
  QrCode,
  RefreshCw,
  School,
  Search,
  Shield,
  Sparkles,
  Ticket,
  Trash2,
  Trophy,
  Truck,
  Upload,
  Users,
  Volume2,
  XCircle,
} from 'lucide-react';
import { api, setAdminToken } from '../lib/api';
import { LANG_LABELS, type LangCode } from '../lib/i18n';
import { getReferralLevelTitle } from '../lib/referralLevels';
import type {
  AdminLeaderboardsResponse,
  AdminPermissionKey,
  AdminReferralOverviewData,
  AdminStudentUserRecord,
  AdminTransactionReportData,
  Contest,
  DifficultyLevel,
  PaymentRecord,
  PaymentSettings,
  PromoterRecord,
  QuestionMode,
  QuizQuestion,
  ReferralSettingsConfig,
  ScholarshipAlertItem,
  SchoolBatchRecord,
  SubAdminRecord,
  UserProfile,
  WithdrawalRequest,
} from '../types';

interface AdminDashboardProps {
  user: UserProfile | null;
  onAdminAuthenticated: (user: UserProfile) => void;
  onAdminLogout: () => void;
  onExitPortal: () => void;
  onDataChanged: () => void;
}

const SUBJECT_OPTIONS = [
  'Quantitative Aptitude',
  'Computer Science & AI',
  'Logical Reasoning',
  'General Science',
];

const ADMIN_PERMISSION_META: Array<{
  key: AdminPermissionKey;
  label: string;
  desc: string;
}> = [
  { key: 'deposits', label: 'Deposit Approvals', desc: 'Approve or reject student UPI/UTR payment entries' },
  { key: 'withdrawals', label: 'Withdrawal Payouts', desc: 'Approve/mark paid or reject & refund withdrawal requests' },
  { key: 'payment_settings', label: 'UPI & Bank Settings', desc: 'Edit official UPI ID, QR & bank account details' },
  { key: 'questions', label: 'Questions & Answers', desc: 'Add, edit, bulk import, delete questions & voice cache' },
  { key: 'contests', label: 'Contests & Exam Time', desc: 'Create contests, toggle Live/Upcoming & set exam dates' },
  { key: 'leaderboards', label: 'Leaderboards & Counts', desc: 'Inspect all 3 contests L1-L4 ranks & export CSV' },
  { key: 'referrals', label: 'Referrals & Gifts', desc: 'Manage referral commissions, rank tiers & gift claims' },
  { key: 'reports', label: 'Daily Reports', desc: 'View financial & entry reports and export CSV' },
  { key: 'promoters', label: 'Promoter Passes', desc: 'Grant or pause unlimited free paid exam hall passes' },
  { key: 'studyhub', label: 'Alerts & Batches', desc: 'Manage scholarship alerts and school batches' },
  { key: 'students', label: 'Students & Passwords', desc: 'Search students and reset user login passwords' },
  { key: 'overview', label: 'Dashboard Metrics', desc: 'View total revenue, seats, and live telemetry cards' },
];

const SUB_ADMIN_PRESETS: Array<{
  id: string;
  label: string;
  roleTitle: string;
  permissions: AdminPermissionKey[];
}> = [
  {
    id: 'deposits_only',
    label: 'Deposit Approver',
    roleTitle: 'Deposit Approval Officer',
    permissions: ['deposits'],
  },
  {
    id: 'withdrawals_only',
    label: 'Withdrawal Payouts',
    roleTitle: 'Withdrawal Payout Officer',
    permissions: ['withdrawals'],
  },
  {
    id: 'payments_both',
    label: 'Deposit + Withdrawal',
    roleTitle: 'Finance & Payout Manager',
    permissions: ['deposits', 'withdrawals', 'reports'],
  },
  {
    id: 'questions_only',
    label: 'Question Setter',
    roleTitle: 'Academic Question Editor',
    permissions: ['questions'],
  },
  {
    id: 'contests_lb',
    label: 'Contests & Leaderboards',
    roleTitle: 'Exam & Leaderboard Controller',
    permissions: ['contests', 'leaderboards'],
  },
];

export function AdminDashboard({
  user,
  onAdminAuthenticated,
  onAdminLogout,
  onExitPortal,
  onDataChanged,
}: AdminDashboardProps) {
  const [adminStatus, setAdminStatus] = useState<{
    envPasscodeConfigured: boolean;
    claimed: boolean;
    needsFirstRunSetup: boolean;
  } | null>(null);
  const [loginMode, setLoginMode] = useState<'super_admin' | 'sub_admin'>('super_admin');
  const [subLoginEmail, setSubLoginEmail] = useState('');
  const [claimEmail, setClaimEmail] = useState('');
  const [passcode, setPasscode] = useState('');
  const [showAdminPasscode, setShowAdminPasscode] = useState(false);
  const [authError, setAuthError] = useState('');
  const [authLoading, setAuthLoading] = useState(false);

  const [tab, setTab] = useState<'questions' | 'contests' | 'leaderboards' | 'payments' | 'referrals' | 'promoters' | 'reports' | 'studyhub' | 'students' | 'subadmins' | 'overview'>('questions');
  const [overview, setOverview] = useState<{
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
  } | null>(null);

  const [questions, setQuestions] = useState<QuizQuestion[]>([]);
  const [contests, setContests] = useState<Contest[]>([]);
  const [scheduleDraftById, setScheduleDraftById] = useState<
    Record<string, { liveExamAt: string; liveExamNotice: string }>
  >({});
  const [savingScheduleId, setSavingScheduleId] = useState<string | null>(null);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [paySettings, setPaySettings] = useState<PaymentSettings>({
    upiId: '',
    payeeName: "India's Best Scholarship",
    bankName: '',
    accountHolder: '',
    accountNumber: '',
    ifscCode: '',
    instructions: '',
  });
  const [savingPaySettings, setSavingPaySettings] = useState(false);
  const [payFilter, setPayFilter] = useState<'all' | 'pending_approval' | 'paid' | 'rejected'>('all');
  const [reviewNoteById, setReviewNoteById] = useState<Record<string, string>>({});
  const [processingPayId, setProcessingPayId] = useState<string | null>(null);
  const [withdrawals, setWithdrawals] = useState<WithdrawalRequest[]>([]);
  const [withdrawFilter, setWithdrawFilter] = useState<'all' | 'pending' | 'approved' | 'rejected'>('all');
  const [payoutRefById, setPayoutRefById] = useState<Record<string, string>>({});
  const [payoutNoteById, setPayoutNoteById] = useState<Record<string, string>>({});
  const [processingWithdrawId, setProcessingWithdrawId] = useState<string | null>(null);

  const [searchQ, setSearchQ] = useState('');
  const [filterSub, setFilterSub] = useState('all');
  const [filterMode, setFilterMode] = useState<'all' | QuestionMode>('all');

  const [editingQ, setEditingQ] = useState<QuizQuestion | null>(null);
  const [showQForm, setShowQForm] = useState(false);
  const [qPrompt, setQPrompt] = useState('');
  const [qOpt0, setQOpt0] = useState('');
  const [qOpt1, setQOpt1] = useState('');
  const [qOpt2, setQOpt2] = useState('');
  const [qOpt3, setQOpt3] = useState('');
  const [qCorrect, setQCorrect] = useState(0);
  const [qExplanation, setQExplanation] = useState('');
  const [qSubject, setQSubject] = useState(SUBJECT_OPTIONS[0]);
  const [qTopic, setQTopic] = useState('');
  const [qDifficulty, setQDifficulty] = useState<DifficultyLevel>('intermediate');
  const [qMode, setQMode] = useState<QuestionMode>('both');

  const [showBulkModal, setShowBulkModal] = useState(false);
  const [bulkJson, setBulkJson] = useState('');

  const [showContestForm, setShowContestForm] = useState(false);
  const [cTitle, setCTitle] = useState('');
  const [cSubtitle, setCSubtitle] = useState('');
  const [cSubject, setCSubject] = useState('All Subjects');
  const [cFee, setCFee] = useState(25);
  const [cPool, setCPool] = useState(25000);
  const [cDuration, setCDuration] = useState(3);
  const [cCount, setCCount] = useState(5);
  const [cStatus, setCStatus] = useState<'live' | 'upcoming'>('live');

  const [actionError, setActionError] = useState('');
  const [actionMsg, setActionMsg] = useState('');
  const [ttsStats, setTtsStats] = useState<{
    geminiKeyConfigured: boolean;
    totalClips: number;
    totalBytes: number;
    byLang: Array<{ lang: string; clips: number; bytes: number }>;
  } | null>(null);
  const [ttsContestId, setTtsContestId] = useState('');
  const [ttsLang, setTtsLang] = useState<LangCode>('hi');
  const [ttsGenerating, setTtsGenerating] = useState(false);

  const [referralOverview, setReferralOverview] = useState<AdminReferralOverviewData | null>(null);
  const [refDraft, setRefDraft] = useState<ReferralSettingsConfig | null>(null);
  const [refSaving, setRefSaving] = useState(false);
  const [incomeShareMonth, setIncomeShareMonth] = useState(() =>
    new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
    })
      .format(new Date())
      .slice(0, 7)
  );
  const [settlingIncomeShare, setSettlingIncomeShare] = useState(false);
  const [manualUserId, setManualUserId] = useState('');
  const [manualAmount, setManualAmount] = useState(50);
  const [manualType, setManualType] = useState<'rank_reward' | 'admin_adjustment'>('rank_reward');
  const [manualRankTitle, setManualRankTitle] = useState('');
  const [manualNote, setManualNote] = useState('');
  const [giftClaimFilter, setGiftClaimFilter] = useState<'all' | 'pending' | 'approved' | 'rejected'>('all');
  const [giftDispatchRefById, setGiftDispatchRefById] = useState<Record<string, string>>({});
  const [giftNoteById, setGiftNoteById] = useState<Record<string, string>>({});
  const [processingGiftClaimId, setProcessingGiftClaimId] = useState<string | null>(null);

  const [reportFrom, setReportFrom] = useState('');
  const [reportTo, setReportTo] = useState('');
  const [reportPkg, setReportPkg] = useState<'all' | '30' | '50' | '100'>('all');
  const [reportStatus, setReportStatus] = useState<'paid' | 'all' | 'pending_approval' | 'rejected'>('paid');
  const [reportIncludeFree, setReportIncludeFree] = useState(true);
  const [reportData, setReportData] = useState<AdminTransactionReportData | null>(null);
  const [reportLoading, setReportLoading] = useState(false);

  const [adminAlerts, setAdminAlerts] = useState<ScholarshipAlertItem[]>([]);
  const [adminBatches, setAdminBatches] = useState<Array<Omit<SchoolBatchRecord, 'roster'>>>([]);
  const [alTitle, setAlTitle] = useState('');
  const [alOrganizer, setAlOrganizer] = useState('');
  const [alClasses, setAlClasses] = useState('Class 5 to Class 12');
  const [alBenefit, setAlBenefit] = useState('');
  const [alDeadline, setAlDeadline] = useState('');
  const [alCategory, setAlCategory] = useState<'Government' | 'Olympiad' | 'Merit Exam'>('Government');
  const [alUrl, setAlUrl] = useState('https://scholarships.gov.in/');
  const [alHighlights, setAlHighlights] = useState('');
  const [savingAlert, setSavingAlert] = useState(false);

  const [promotersList, setPromotersList] = useState<PromoterRecord[]>([]);
  const [promoIdentifier, setPromoIdentifier] = useState('');
  const [promoLabel, setPromoLabel] = useState('');
  const [savingPromo, setSavingPromo] = useState(false);

  const [lbData, setLbData] = useState<AdminLeaderboardsResponse | null>(null);
  const [lbContestId, setLbContestId] = useState('');
  const [lbLevel, setLbLevel] = useState(1);
  const [lbBatch, setLbBatch] = useState<number | undefined>(undefined);
  const [lbSearch, setLbSearch] = useState('');
  const [lbLoading, setLbLoading] = useState(false);

  const [subAdminsList, setSubAdminsList] = useState<SubAdminRecord[]>([]);
  const [saName, setSaName] = useState('');
  const [saEmail, setSaEmail] = useState('');
  const [saPasscode, setSaPasscode] = useState('');
  const [showSaPasscode, setShowSaPasscode] = useState(false);
  const [saRoleLabel, setSaRoleLabel] = useState('Deposit Approval Officer');
  const [saPerms, setSaPerms] = useState<AdminPermissionKey[]>(['deposits']);
  const [savingSa, setSavingSa] = useState(false);
  const [editingSa, setEditingSa] = useState<SubAdminRecord | null>(null);
  const [editSaName, setEditSaName] = useState('');
  const [editSaRoleLabel, setEditSaRoleLabel] = useState('');
  const [editSaPerms, setEditSaPerms] = useState<AdminPermissionKey[]>([]);
  const [editSaPasscode, setEditSaPasscode] = useState('');
  const [showEditSaPasscode, setShowEditSaPasscode] = useState(false);

  const [studentUsers, setStudentUsers] = useState<AdminStudentUserRecord[]>([]);
  const [studentTotalCount, setStudentTotalCount] = useState(0);
  const [studentSearch, setStudentSearch] = useState('');
  const [studentLoading, setStudentLoading] = useState(false);
  const [resetTargetUser, setResetTargetUser] = useState<AdminStudentUserRecord | null>(null);
  const [resetNewPassword, setResetNewPassword] = useState('');
  const [resetConfirmPassword, setResetConfirmPassword] = useState('');
  const [showResetPwd, setShowResetPwd] = useState(false);
  const [savingStudentPwd, setSavingStudentPwd] = useState(false);
  const [deleteTargetUser, setDeleteTargetUser] = useState<AdminStudentUserRecord | null>(null);
  const [deletingUser, setDeletingUser] = useState(false);
  const [promoteTargetUser, setPromoteTargetUser] = useState<AdminStudentUserRecord | null>(null);
  const [promoteRoleLabel, setPromoteRoleLabel] = useState('Deposit Approval Officer');
  const [promotePerms, setPromotePerms] = useState<AdminPermissionKey[]>(['deposits']);
  const [promoteUseExistingPwd, setPromoteUseExistingPwd] = useState(true);
  const [promotePasscode, setPromotePasscode] = useState('');
  const [showPromotePasscode, setShowPromotePasscode] = useState(false);
  const [promotingUser, setPromotingUser] = useState(false);

  const isAdmin = user?.role === 'admin';
  const isSuperAdmin = isAdmin && (user?.adminType ?? 'super_admin') === 'super_admin';
  const hasPerm = useCallback(
    (perm: AdminPermissionKey): boolean => {
      if (!isAdmin) return false;
      if (isSuperAdmin) return true;
      return Boolean(user?.adminPermissions?.includes(perm));
    },
    [isAdmin, isSuperAdmin, user?.adminPermissions]
  );

  useEffect(() => {
    if (!isAdmin) {
      api.auth
        .adminStatus()
        .then(setAdminStatus)
        .catch(() => setAdminStatus({ envPasscodeConfigured: false, claimed: false, needsFirstRunSetup: true }));
    }
  }, [isAdmin]);

  const loadAdminData = useCallback(async () => {
    if (!isAdmin) return;
    try {
      const canOv = hasPerm('overview');
      const canQ = hasPerm('questions');
      const canContests = hasPerm('contests') || hasPerm('leaderboards') || canQ;
      const canPay = hasPerm('deposits') || hasPerm('payment_settings');
      const canWithdraw = hasPerm('withdrawals');
      const canRef = hasPerm('referrals');
      const canAlerts = hasPerm('studyhub');
      const canPromo = hasPerm('promoters');

      const [ovRes, qRes, cRes, pRes, ttsRes, refRes, wRes, alertsRes, batchesRes, promoRes, subRes] =
        await Promise.all([
          canOv ? api.admin.overview().catch(() => null) : Promise.resolve(null),
          canQ
            ? api.admin.listQuestions({ subject: filterSub, mode: filterMode, search: searchQ }).catch(() => ({ questions: [] }))
            : Promise.resolve({ questions: [] }),
          canContests ? api.admin.listContests().catch(() => ({ contests: [] })) : Promise.resolve({ contests: [] }),
          canPay
            ? api.admin.listPayments().catch(() => ({
                payments: [] as PaymentRecord[],
                settings: {
                  upiId: '',
                  payeeName: "India's Best Scholarship",
                  bankName: '',
                  accountHolder: '',
                  accountNumber: '',
                  ifscCode: '',
                  instructions: '',
                } as PaymentSettings,
              }))
            : Promise.resolve({
                payments: [] as PaymentRecord[],
                settings: {
                  upiId: '',
                  payeeName: "India's Best Scholarship",
                  bankName: '',
                  accountHolder: '',
                  accountNumber: '',
                  ifscCode: '',
                  instructions: '',
                } as PaymentSettings,
              }),
          canQ ? api.admin.ttsCacheStats().catch(() => null) : Promise.resolve(null),
          canRef ? api.admin.referralOverview().catch(() => null) : Promise.resolve(null),
          canWithdraw ? api.admin.listWithdrawals().catch(() => ({ withdrawals: [] })) : Promise.resolve({ withdrawals: [] }),
          canAlerts ? api.admin.scholarshipAlerts().catch(() => ({ alerts: [] })) : Promise.resolve({ alerts: [] }),
          canAlerts ? api.admin.schoolBatches().catch(() => ({ batches: [] })) : Promise.resolve({ batches: [] }),
          canPromo ? api.admin.promoters().catch(() => ({ promoters: [] })) : Promise.resolve({ promoters: [] }),
          isSuperAdmin ? api.admin.subAdmins().catch(() => ({ subAdmins: [] })) : Promise.resolve({ subAdmins: [] }),
        ]);

      setAdminAlerts(alertsRes.alerts);
      setAdminBatches(batchesRes.batches);
      setPromotersList(promoRes.promoters);
      setSubAdminsList(subRes.subAdmins);
      if (ovRes) setOverview(ovRes);
      setQuestions(qRes.questions);
      setContests(cRes.contests);
      setScheduleDraftById(() => {
        const next: Record<string, { liveExamAt: string; liveExamNotice: string }> = {};
        for (const c of cRes.contests) {
          let localVal = '';
          const rawDate = c.liveExamAt || c.startsAt;
          if (rawDate) {
            const d = new Date(rawDate);
            if (!Number.isNaN(d.getTime())) {
              const ist = new Date(d.getTime() + 5.5 * 3600 * 1000);
              localVal = ist.toISOString().slice(0, 16);
            }
          }
          next[c._id] = {
            liveExamAt: localVal,
            liveExamNotice:
              c.liveExamNotice ||
              'Next Level Live Exam runs daily at 8:00 PM IST. Join Exam Hall 10 minutes before start time.',
          };
        }
        return next;
      });
      setPayments(pRes.payments);
      if (wRes) setWithdrawals(wRes.withdrawals);
      setPaySettings({
        upiId: pRes.settings.upiId || '',
        payeeName: pRes.settings.payeeName || "India's Best Scholarship",
        bankName: pRes.settings.bankName || '',
        accountHolder: pRes.settings.accountHolder || '',
        accountNumber: pRes.settings.accountNumber || '',
        ifscCode: pRes.settings.ifscCode || '',
        instructions: pRes.settings.instructions || '',
        updatedAt: pRes.settings.updatedAt,
      });
      if (ttsRes) setTtsStats(ttsRes);
      if (refRes) {
        setReferralOverview(refRes);
        setRefDraft(refRes.settings);
        if (refRes.leaders.length > 0) {
          setManualUserId((prev) => prev || refRes.leaders[0].userId);
        }
      }
      if (cRes.contests.length > 0) {
        setTtsContestId((prev) => prev || cRes.contests[0]._id);
      }
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to load admin console');
    }
  }, [isAdmin, isSuperAdmin, hasPerm, filterSub, filterMode, searchQ]);

  const loadTransactionReport = useCallback(async () => {
    if (!isAdmin || !hasPerm('reports')) return;
    setReportLoading(true);
    try {
      const res = await api.admin.transactionReport({
        from: reportFrom || undefined,
        to: reportTo || undefined,
        packageFee: reportPkg,
        status: reportStatus,
        includeFreeTest: reportIncludeFree,
      });
      setReportData(res);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to load daily transaction report');
    } finally {
      setReportLoading(false);
    }
  }, [isAdmin, hasPerm, reportFrom, reportTo, reportPkg, reportStatus, reportIncludeFree]);

  const loadAdminLeaderboards = useCallback(async () => {
    if (!isAdmin || !hasPerm('leaderboards')) return;
    setLbLoading(true);
    try {
      const res = await api.admin.leaderboards({
        contestId: lbContestId || undefined,
        level: lbLevel,
        batch: lbBatch,
      });
      setLbData(res);
      if (!lbContestId && res.contests.length > 0) {
        setLbContestId(res.contests[0].contest._id);
      }
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to load leaderboards');
    } finally {
      setLbLoading(false);
    }
  }, [isAdmin, hasPerm, lbContestId, lbLevel, lbBatch]);

  const loadStudentsList = useCallback(async () => {
    if (!isAdmin || !hasPerm('students')) return;
    setStudentLoading(true);
    try {
      const res = await api.admin.listUsers(studentSearch);
      setStudentUsers(res.users);
      setStudentTotalCount(res.totalCount);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to load student accounts');
    } finally {
      setStudentLoading(false);
    }
  }, [isAdmin, hasPerm, studentSearch]);

  useEffect(() => {
    void loadAdminData();
  }, [loadAdminData]);

  useEffect(() => {
    void loadTransactionReport();
  }, [loadTransactionReport]);

  useEffect(() => {
    void loadAdminLeaderboards();
  }, [loadAdminLeaderboards]);

  useEffect(() => {
    void loadStudentsList();
  }, [loadStudentsList]);

  async function handleAdminAuth(e: FormEvent) {
    e.preventDefault();
    setAuthError('');
    setAuthLoading(true);
    try {
      if (loginMode === 'sub_admin') {
        const res = await api.auth.adminLogin({
          loginMode: 'sub_admin',
          adminEmail: subLoginEmail.trim(),
          passcode,
        });
        setAdminToken(res.token);
        onAdminAuthenticated(res.user);
      } else if (adminStatus?.needsFirstRunSetup) {
        const res = await api.auth.adminClaim({ adminEmail: claimEmail, passcode });
        setAdminToken(res.token);
        onAdminAuthenticated(res.user);
      } else {
        const res = await api.auth.adminLogin({ loginMode: 'super_admin', passcode });
        setAdminToken(res.token);
        onAdminAuthenticated(res.user);
      }
      setPasscode('');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Admin authentication failed');
    } finally {
      setAuthLoading(false);
    }
  }

  function openNewQuestion() {
    setEditingQ(null);
    setQPrompt('');
    setQOpt0('');
    setQOpt1('');
    setQOpt2('');
    setQOpt3('');
    setQCorrect(0);
    setQExplanation('');
    setQSubject(SUBJECT_OPTIONS[0]);
    setQTopic('');
    setQDifficulty('intermediate');
    setQMode('both');
    setShowQForm(true);
  }

  function openEditQuestion(q: QuizQuestion) {
    setEditingQ(q);
    setQPrompt(q.prompt);
    setQOpt0(q.options[0] || '');
    setQOpt1(q.options[1] || '');
    setQOpt2(q.options[2] || '');
    setQOpt3(q.options[3] || '');
    setQCorrect(q.correctOptionIndex ?? 0);
    setQExplanation(q.explanation || '');
    setQSubject(q.subject);
    setQTopic(q.topic);
    setQDifficulty(q.difficulty);
    setQMode(q.mode || 'both');
    setShowQForm(true);
  }

  async function saveQuestion(e: FormEvent) {
    e.preventDefault();
    setActionError('');
    setActionMsg('');
    try {
      const payload = {
        prompt: qPrompt,
        options: [qOpt0, qOpt1, qOpt2, qOpt3],
        correctOptionIndex: Number(qCorrect),
        explanation: qExplanation,
        subject: qSubject,
        topic: qTopic,
        difficulty: qDifficulty,
        mode: qMode,
        marks: 4,
        negativeMarks: 1,
      };
      if (editingQ) {
        await api.admin.updateQuestion(editingQ._id, payload);
        setActionMsg('Question updated in question bank.');
      } else {
        await api.admin.createQuestion(payload);
        setActionMsg('New question added to question bank.');
      }
      setShowQForm(false);
      await loadAdminData();
      onDataChanged();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to save question');
    }
  }

  async function removeQuestion(id: string) {
    setActionError('');
    try {
      await api.admin.deleteQuestion(id);
      setActionMsg('Question deleted.');
      await loadAdminData();
      onDataChanged();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to delete question');
    }
  }

  async function handleBulkImport(e: FormEvent) {
    e.preventDefault();
    setActionError('');
    try {
      const parsed = JSON.parse(bulkJson);
      const arr = Array.isArray(parsed) ? parsed : parsed.questions;
      const res = await api.admin.bulkQuestions(arr);
      setActionMsg(`Imported ${res.count} questions into question bank.`);
      setShowBulkModal(false);
      setBulkJson('');
      await loadAdminData();
      onDataChanged();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Invalid JSON format for bulk import');
    }
  }

  async function createContest(e: FormEvent) {
    e.preventDefault();
    setActionError('');
    try {
      await api.admin.createContest({
        title: cTitle,
        subtitle: cSubtitle,
        subject: cSubject,
        entryFeeInr: Number(cFee),
        prizePoolInr: Number(cPool),
        durationMinutes: Number(cDuration),
        questionCount: Number(cCount),
        marksPerQuestion: 4,
        negativeMarking: 1,
        maxSeats: 500,
        status: cStatus,
      });
      setShowContestForm(false);
      setCTitle('');
      setCSubtitle('');
      setActionMsg('Scholarship contest published.');
      await loadAdminData();
      onDataChanged();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to create contest');
    }
  }

  async function toggleContestStatus(contest: Contest) {
    const next = contest.status === 'live' ? 'upcoming' : 'live';
    await api.admin.updateContest(contest._id, { status: next });
    await loadAdminData();
    onDataChanged();
  }

  async function saveContestSchedule(contestId: string) {
    const draft = scheduleDraftById[contestId];
    if (!draft) return;
    setActionError('');
    setActionMsg('');
    setSavingScheduleId(contestId);
    try {
      const isoIst = draft.liveExamAt ? `${draft.liveExamAt}:00+05:30` : null;
      await api.admin.updateContest(contestId, {
        liveExamAt: isoIst,
        liveExamNotice: draft.liveExamNotice.trim(),
      });
      setActionMsg('Live Exam Date, Time & Account Alert Message updated for all users.');
      await Promise.all([loadAdminData(), loadAdminLeaderboards()]);
      onDataChanged();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to save schedule');
    } finally {
      setSavingScheduleId(null);
    }
  }

  async function removeContest(id: string) {
    await api.admin.deleteContest(id);
    await loadAdminData();
    onDataChanged();
  }

  async function handlePregenerateVoices() {
    if (!ttsContestId) return;
    setActionError('');
    setActionMsg('');
    setTtsGenerating(true);
    try {
      const res = await api.admin.pregenerateVoices({
        contestId: ttsContestId,
        lang: ttsLang,
      });
      setTtsStats(res.stats);
      setActionMsg(
        `Voice cache ready for "${res.contestTitle}" (${LANG_LABELS[res.lang]}): ${res.summary.newlyGenerated} generated, ${res.summary.alreadyCached} already saved${res.summary.failed > 0 ? `, ${res.summary.failed} failed` : ''}.`
      );
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to pre-generate contest voices');
    } finally {
      setTtsGenerating(false);
    }
  }

  function handleMaxLevelsChange(nextLevelsRaw: number) {
    if (!refDraft) return;
    const nextLevels = Math.max(1, Math.min(50, Math.round(nextLevelsRaw || 1)));
    const nextPercents = [...refDraft.levelPercents];
    while (nextPercents.length < nextLevels) {
      const prevLast = nextPercents[nextPercents.length - 1] ?? 1;
      nextPercents.push(Math.max(0.25, Math.round((prevLast / 2) * 100) / 100));
    }
    setRefDraft({
      ...refDraft,
      maxLevels: nextLevels,
      levelPercents: nextPercents.slice(0, nextLevels),
    });
  }

  function handleIncomeShareLevelsChange(nextLevelsRaw: number) {
    if (!refDraft) return;
    const nextLevels = Math.max(1, Math.min(50, Math.round(nextLevelsRaw || 1)));
    const nextPercents = [...(refDraft.incomeSharePercents || [6, 6, 6])];
    while (nextPercents.length < nextLevels) {
      const prevLast = nextPercents[nextPercents.length - 1] ?? 6;
      nextPercents.push(prevLast);
    }
    setRefDraft({
      ...refDraft,
      incomeShareMaxLevels: nextLevels,
      incomeSharePercents: nextPercents.slice(0, nextLevels),
    });
  }

  async function saveReferralConfig(e: FormEvent) {
    e.preventDefault();
    if (!refDraft) return;
    setActionError('');
    setActionMsg('');
    setRefSaving(true);
    try {
      await api.admin.updateReferralSettings(refDraft);
      setActionMsg(
        `Referral & Withdrawal settings saved: Sponsor ${refDraft.sponsorEnabled ? `${refDraft.sponsorPercent}%` : 'OFF'}, ${refDraft.maxLevels} levels, Withdrawals ${refDraft.withdrawalsEnabled !== false ? `ON (Min ₹${refDraft.minWithdrawalInr ?? 50}, Max ₹${refDraft.maxWithdrawalInr ?? 50000}, Admin Charge ${refDraft.withdrawalChargePercent ?? 0}%)` : 'PAUSED'}.`
      );
      await loadAdminData();
      onDataChanged();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to save referral settings');
    } finally {
      setRefSaving(false);
    }
  }

  async function handleSettleIncomeShare() {
    setActionError('');
    setActionMsg('');
    setSettlingIncomeShare(true);
    try {
      const res = await api.admin.settleMonthlyIncomeShare(incomeShareMonth || undefined);
      setActionMsg(
        `Monthly Team Income Share (${res.month}) checked: ${res.processedSourceEntries} earnings scanned, ${res.creditsIssued} new upline share credits (₹${res.totalDistributedInr.toFixed(2)}) issued.`
      );
      await loadAdminData();
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Failed to run monthly team income share settlement'
      );
    } finally {
      setSettlingIncomeShare(false);
    }
  }

  async function submitManualReward(e: FormEvent) {
    e.preventDefault();
    if (!manualUserId) return;
    setActionError('');
    setActionMsg('');
    try {
      await api.admin.grantManualReward({
        targetUserId: manualUserId,
        amountInr: Number(manualAmount),
        entryType: manualType,
        rankTitle: manualRankTitle.trim() || undefined,
        note: manualNote.trim() || 'Admin manual reward adjustment',
      });
      setActionMsg('Manual reward / wallet adjustment applied.');
      setManualNote('');
      setManualRankTitle('');
      await loadAdminData();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to apply adjustment');
    }
  }

  async function savePaymentSettings(e: FormEvent) {
    e.preventDefault();
    setActionError('');
    setActionMsg('');
    setSavingPaySettings(true);
    try {
      const res = await api.admin.updatePaymentSettings({
        upiId: paySettings.upiId,
        payeeName: paySettings.payeeName,
        bankName: paySettings.bankName || '',
        accountHolder: paySettings.accountHolder || '',
        accountNumber: paySettings.accountNumber || '',
        ifscCode: paySettings.ifscCode || '',
        instructions: paySettings.instructions,
      });
      setPaySettings(res.settings);
      setActionMsg(`Official deposit details saved (UPI: ${res.settings.upiId}).`);
      onDataChanged();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to save deposit settings');
    } finally {
      setSavingPaySettings(false);
    }
  }

  async function handleApprovePayment(paymentId: string) {
    setActionError('');
    setActionMsg('');
    setProcessingPayId(paymentId);
    try {
      const note = (reviewNoteById[paymentId] || '').trim() || undefined;
      const res = await api.admin.approvePayment(paymentId, note);
      setActionMsg(
        `Approved ₹${res.payment.amountInr} payment for ${res.payment.userName} (UTR ${res.payment.utrNumber ?? res.payment.orderId}). Contest seat unlocked.`
      );
      setReviewNoteById((prev) => {
        const copy = { ...prev };
        delete copy[paymentId];
        return copy;
      });
      await Promise.all([loadAdminData(), loadTransactionReport()]);
      onDataChanged();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to approve payment');
    } finally {
      setProcessingPayId(null);
    }
  }

  async function handleRejectPayment(paymentId: string) {
    setActionError('');
    setActionMsg('');
    setProcessingPayId(paymentId);
    try {
      const note =
        (reviewNoteById[paymentId] || '').trim() ||
        'UTR could not be verified in UPI statement. Please check and submit again.';
      const res = await api.admin.rejectPayment(paymentId, note);
      setActionMsg(`Rejected payment for ${res.payment.userName}. User can resubmit UTR.`);
      setReviewNoteById((prev) => {
        const copy = { ...prev };
        delete copy[paymentId];
        return copy;
      });
      await Promise.all([loadAdminData(), loadTransactionReport()]);
      onDataChanged();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to reject payment');
    } finally {
      setProcessingPayId(null);
    }
  }

  async function handleApproveWithdrawal(id: string) {
    setActionError('');
    setActionMsg('');
    setProcessingWithdrawId(id);
    try {
      const payoutReference = (payoutRefById[id] || '').trim() || undefined;
      const adminNote = (payoutNoteById[id] || '').trim() || undefined;
      const res = await api.admin.approveWithdrawal(id, { payoutReference, adminNote });
      const netPaid = res.withdrawal.netAmountInr ?? res.withdrawal.amountInr;
      const feeTaken = res.withdrawal.adminChargeInr ?? 0;
      setActionMsg(
        `Marked ₹${netPaid} net payout (Requested ₹${res.withdrawal.amountInr}${feeTaken > 0 ? `, Charge ₹${feeTaken}` : ''}) as Paid for ${res.withdrawal.userName}${
          res.withdrawal.payoutReference ? ` (Ref: ${res.withdrawal.payoutReference})` : ''
        }.`
      );
      await loadAdminData();
      onDataChanged();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to approve withdrawal');
    } finally {
      setProcessingWithdrawId(null);
    }
  }

  async function handleRejectWithdrawal(id: string) {
    setActionError('');
    setActionMsg('');
    setProcessingWithdrawId(id);
    try {
      const adminNote =
        (payoutNoteById[id] || '').trim() ||
        'Payout details could not be verified. Amount refunded to wallet.';
      const res = await api.admin.rejectWithdrawal(id, adminNote);
      setActionMsg(
        `Rejected withdrawal for ${res.withdrawal.userName} and refunded ₹${res.withdrawal.amountInr} to wallet.`
      );
      await loadAdminData();
      onDataChanged();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to reject withdrawal');
    } finally {
      setProcessingWithdrawId(null);
    }
  }

  async function handleApproveGiftClaim(id: string) {
    setActionError('');
    setActionMsg('');
    setProcessingGiftClaimId(id);
    try {
      const dispatchRef = (giftDispatchRefById[id] || '').trim() || undefined;
      const adminNote = (giftNoteById[id] || '').trim() || undefined;
      const res = await api.admin.approveGiftClaim(id, { dispatchRef, adminNote });
      setActionMsg(
        `Approved & Dispatched "${res.giftClaim.giftTitle}" for ${res.giftClaim.userName}${
          res.giftClaim.dispatchRef ? ` (Ref: ${res.giftClaim.dispatchRef})` : ''
        }.`
      );
      await loadAdminData();
      onDataChanged();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to approve gift claim');
    } finally {
      setProcessingGiftClaimId(null);
    }
  }

  async function handleRejectGiftClaim(id: string) {
    setActionError('');
    setActionMsg('');
    setProcessingGiftClaimId(id);
    try {
      const adminNote =
        (giftNoteById[id] || '').trim() ||
        'Gift claim could not be fulfilled. Reward Coins refunded to Student Bonus Wallet.';
      const res = await api.admin.rejectGiftClaim(id, adminNote);
      setActionMsg(
        `Rejected gift claim "${res.giftClaim.giftTitle}" for ${res.giftClaim.userName} and refunded ₹${res.giftClaim.costInr} Coins to Bonus Wallet.`
      );
      await loadAdminData();
      onDataChanged();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to reject gift claim');
    } finally {
      setProcessingGiftClaimId(null);
    }
  }

  async function handleCreateAlert(e: FormEvent) {
    e.preventDefault();
    setActionError('');
    setActionMsg('');
    setSavingAlert(true);
    try {
      await api.admin.createScholarshipAlert({
        title: alTitle.trim(),
        organizer: alOrganizer.trim(),
        eligibleClasses: alClasses.trim(),
        benefitSummary: alBenefit.trim(),
        deadlineText: alDeadline.trim(),
        category: alCategory,
        applyUrl: alUrl.trim(),
        highlights: alHighlights.trim(),
        isActive: true,
      });
      setAlTitle('');
      setAlOrganizer('');
      setAlBenefit('');
      setAlDeadline('');
      setAlHighlights('');
      setActionMsg('Scholarship alert published to Student Alerts Hub.');
      await loadAdminData();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to create scholarship alert');
    } finally {
      setSavingAlert(false);
    }
  }

  async function handleToggleAlertActive(alert: ScholarshipAlertItem) {
    setActionError('');
    setActionMsg('');
    try {
      await api.admin.updateScholarshipAlert(alert.id, { isActive: !alert.isActive });
      setActionMsg(`${alert.title} is now ${!alert.isActive ? 'Active' : 'Paused'}.`);
      await loadAdminData();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to update alert status');
    }
  }

  async function handleDeleteAlert(id: number) {
    setActionError('');
    setActionMsg('');
    try {
      await api.admin.deleteScholarshipAlert(id);
      setActionMsg('Scholarship alert deleted.');
      await loadAdminData();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to delete alert');
    }
  }

  async function handleAddPromoter(e: FormEvent) {
    e.preventDefault();
    setActionError('');
    setActionMsg('');
    if (!promoIdentifier.trim()) return;
    setSavingPromo(true);
    try {
      const res = await api.admin.addPromoter({
        identifier: promoIdentifier.trim(),
        label: promoLabel.trim() || undefined,
      });
      setPromotersList(res.promoters);
      setPromoIdentifier('');
      setPromoLabel('');
      setActionMsg('Promoter added! Unko ab kisi bhi paid exam hall me free entry mil jayegi.');
      onDataChanged();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to add promoter');
    } finally {
      setSavingPromo(false);
    }
  }

  async function handleTogglePromoter(promo: PromoterRecord) {
    setActionError('');
    setActionMsg('');
    try {
      const res = await api.admin.togglePromoter(promo.id, !promo.isActive);
      setPromotersList(res.promoters);
      setActionMsg(
        `${promo.email || promo.phone} promoter pass is now ${!promo.isActive ? 'ACTIVE' : 'PAUSED'}.`
      );
      onDataChanged();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to update promoter status');
    }
  }

  async function handleDeletePromoter(id: number) {
    setActionError('');
    setActionMsg('');
    try {
      const res = await api.admin.deletePromoter(id);
      setPromotersList(res.promoters);
      setActionMsg('Promoter removed from free exam pass list.');
      onDataChanged();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to remove promoter');
    }
  }

  function toggleSaPerm(perm: AdminPermissionKey, target: AdminPermissionKey[], setter: (next: AdminPermissionKey[]) => void) {
    if (target.includes(perm)) {
      setter(target.filter((p) => p !== perm));
    } else {
      setter([...target, perm]);
    }
  }

  async function handleCreateSubAdmin(e: FormEvent) {
    e.preventDefault();
    setActionError('');
    setActionMsg('');
    if (saPerms.length === 0) {
      setActionError('Kam se kam 1 permission select karein.');
      return;
    }
    setSavingSa(true);
    try {
      const res = await api.admin.createSubAdmin({
        name: saName.trim(),
        email: saEmail.trim(),
        passcode: saPasscode,
        roleLabel: saRoleLabel.trim() || 'Staff Admin',
        permissions: saPerms,
      });
      setSubAdminsList(res.subAdmins);
      setSaName('');
      setSaEmail('');
      setSaPasscode('');
      setActionMsg(`Sub-Admin "${res.subAdmin.name}" (${res.subAdmin.roleLabel}) ban gaya! Ab wo apne Email aur Passcode se /admin me login kar sakte hain.`);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to create sub-admin');
    } finally {
      setSavingSa(false);
    }
  }

  async function handleToggleSubAdminActive(sa: SubAdminRecord) {
    setActionError('');
    setActionMsg('');
    try {
      const res = await api.admin.updateSubAdmin(sa.id, { isActive: !sa.isActive });
      setSubAdminsList(res.subAdmins);
      setActionMsg(`${sa.name} (${sa.email}) ab ${!sa.isActive ? 'ACTIVE' : 'PAUSED'} hai.`);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to update sub-admin status');
    }
  }

  async function handleSaveEditSubAdmin(e: FormEvent) {
    e.preventDefault();
    if (!editingSa) return;
    if (editSaPerms.length === 0) {
      setActionError('Kam se kam 1 permission select karein.');
      return;
    }
    setActionError('');
    setActionMsg('');
    setSavingSa(true);
    try {
      const res = await api.admin.updateSubAdmin(editingSa.id, {
        name: editSaName.trim(),
        roleLabel: editSaRoleLabel.trim() || 'Staff Admin',
        permissions: editSaPerms,
        ...(editSaPasscode.trim().length >= 6 ? { newPasscode: editSaPasscode } : {}),
      });
      setSubAdminsList(res.subAdmins);
      setEditingSa(null);
      setEditSaPasscode('');
      setActionMsg(`Sub-Admin "${res.subAdmin.name}" ke permissions update ho gaye.`);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to update sub-admin');
    } finally {
      setSavingSa(false);
    }
  }

  async function handleDeleteSubAdmin(sa: SubAdminRecord) {
    setActionError('');
    setActionMsg('');
    try {
      const res = await api.admin.deleteSubAdmin(sa.id);
      setSubAdminsList(res.subAdmins);
      setActionMsg(`Sub-Admin "${sa.name}" hata diya gaya.`);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to delete sub-admin');
    }
  }

  async function handleResetStudentPassword(e: FormEvent) {
    e.preventDefault();
    if (!resetTargetUser) return;
    if (resetNewPassword.length < 6) {
      setActionError('Naya password kam se kam 6 characters ka hona chahiye.');
      return;
    }
    if (resetNewPassword !== resetConfirmPassword) {
      setActionError('Dono password match nahi kar rahe. Dobara check karein.');
      return;
    }
    setActionError('');
    setActionMsg('');
    setSavingStudentPwd(true);
    try {
      const res = await api.admin.resetUserPassword(resetTargetUser.id, resetNewPassword);
      setStudentUsers((prev) =>
        prev.map((u) => (u.id === resetTargetUser.id ? { ...u, hasPassword: true } : u))
      );
      setActionMsg(
        `${res.user.name} (${res.user.phone || res.user.email}) ka login password successfully change ho gaya.`
      );
      setResetTargetUser(null);
      setResetNewPassword('');
      setResetConfirmPassword('');
      setShowResetPwd(false);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to update student password');
    } finally {
      setSavingStudentPwd(false);
    }
  }

  async function handleDeleteStudentUser() {
    if (!deleteTargetUser) return;
    setActionError('');
    setActionMsg('');
    setDeletingUser(true);
    try {
      const res = await api.admin.deleteUser(deleteTargetUser.id);
      setStudentUsers((prev) => prev.filter((u) => u.id !== deleteTargetUser.id));
      setStudentTotalCount((prev) => Math.max(0, prev - 1));
      if (Array.isArray(res.subAdmins)) {
        setSubAdminsList(res.subAdmins);
      }
      setActionMsg(`User "${deleteTargetUser.name}" (${deleteTargetUser.email}) aur unka saara record delete ho gaya.`);
      setDeleteTargetUser(null);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to delete user');
    } finally {
      setDeletingUser(false);
    }
  }

  async function handlePromoteUserToSubAdmin(e: FormEvent) {
    e.preventDefault();
    if (!promoteTargetUser) return;
    if (promotePerms.length === 0) {
      setActionError('Kam se kam 1 limited permission select karein.');
      return;
    }
    const useExisting = promoteTargetUser.hasPassword && promoteUseExistingPwd;
    if (!useExisting && promotePasscode.length < 6) {
      setActionError('Sub-Admin passcode kam se kam 6 characters ka hona chahiye.');
      return;
    }
    setActionError('');
    setActionMsg('');
    setPromotingUser(true);
    try {
      const res = await api.admin.makeUserSubAdmin(promoteTargetUser.id, {
        roleLabel: promoteRoleLabel.trim() || 'Staff Admin',
        permissions: promotePerms,
        useExistingPassword: useExisting,
        ...(useExisting ? {} : { passcode: promotePasscode }),
      });
      setSubAdminsList(res.subAdmins);
      setActionMsg(
        `"${res.subAdmin.name}" ab Sub-Admin (${res.subAdmin.roleLabel}) ban gaye hain! Ab wo /admin me Sub-Admin (Staff) se login karke sirf di gayi powers use kar sakte hain.`
      );
      setPromoteTargetUser(null);
      setPromotePasscode('');
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to promote user to Sub-Admin');
    } finally {
      setPromotingUser(false);
    }
  }

  function getIstTodayStr(offsetDays = 0): string {
    const dt = new Date(Date.now() + offsetDays * 86400000);
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(dt);
    const map: Record<string, string> = {};
    for (const p of parts) {
      if (p.type !== 'literal') map[p.type] = p.value;
    }
    return `${map.year}-${map.month}-${map.day}`;
  }

  function applyReportPreset(preset: 'today' | 'yesterday' | '7d' | '30d' | 'all') {
    if (preset === 'today') {
      const d = getIstTodayStr(0);
      setReportFrom(d);
      setReportTo(d);
    } else if (preset === 'yesterday') {
      const d = getIstTodayStr(-1);
      setReportFrom(d);
      setReportTo(d);
    } else if (preset === '7d') {
      setReportFrom(getIstTodayStr(-6));
      setReportTo(getIstTodayStr(0));
    } else if (preset === '30d') {
      setReportFrom(getIstTodayStr(-29));
      setReportTo(getIstTodayStr(0));
    } else {
      setReportFrom('');
      setReportTo('');
    }
  }

  function escapeCsvCell(val: string | number | boolean | null | undefined): string {
    let str = val === null || val === undefined ? '' : String(val);
    if (/^[=+\-@\t\r]/.test(str)) {
      str = `'${str}`;
    }
    if (/[",\r\n]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  }

  function triggerCsvDownload(filename: string, headers: string[], rows: Array<Array<string | number>>) {
    const lines = [
      headers.map(escapeCsvCell).join(','),
      ...rows.map((r) => r.map(escapeCsvCell).join(',')),
    ];
    const csvContent = `\uFEFF${lines.join('\r\n')}`;
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  function downloadDailySummaryCsv() {
    if (!reportData) return;
    const rangeTag = `${reportFrom || 'start'}_to_${reportTo || 'all'}`;
    const headers = [
      'Date (IST)',
      'Rs.30 Paid Joined',
      'Rs.30 Free Test',
      'Rs.30 Collection (INR)',
      'Rs.50 Paid Joined',
      'Rs.50 Free Test',
      'Rs.50 Collection (INR)',
      'Rs.100 Paid Joined',
      'Rs.100 Free Test',
      'Rs.100 Collection (INR)',
      'Total Paid Joined',
      'Total Free Test',
      'Unique Users',
      'Total Entries',
      'Total Collection (INR)',
    ];
    const rows: Array<Array<string | number>> = reportData.dailyRows.map((d) => [
      d.date,
      d.pkg30Paid,
      d.pkg30Free,
      d.pkg30AmountInr,
      d.pkg50Paid,
      d.pkg50Free,
      d.pkg50AmountInr,
      d.pkg100Paid,
      d.pkg100Free,
      d.pkg100AmountInr,
      d.totalPaidEntries,
      d.totalFreeTestEntries,
      d.uniqueUsers,
      d.totalJoined,
      d.totalAmountInr,
    ]);
    const p30 = reportData.summaryByPackage.find((p) => p.packageFeeInr === 30);
    const p50 = reportData.summaryByPackage.find((p) => p.packageFeeInr === 50);
    const p100 = reportData.summaryByPackage.find((p) => p.packageFeeInr === 100);
    rows.push([
      'GRAND TOTAL',
      p30?.paidEntries ?? 0,
      p30?.freeTestEntries ?? 0,
      p30?.totalAmountInr ?? 0,
      p50?.paidEntries ?? 0,
      p50?.freeTestEntries ?? 0,
      p50?.totalAmountInr ?? 0,
      p100?.paidEntries ?? 0,
      p100?.freeTestEntries ?? 0,
      p100?.totalAmountInr ?? 0,
      reportData.totals.totalPaidEntries,
      reportData.totals.totalFreeTestEntries,
      reportData.totals.totalUniqueUsers,
      reportData.totals.totalTransactions,
      reportData.totals.totalRevenueInr,
    ]);
    triggerCsvDownload(`IBS_Daily_Summary_${rangeTag}.csv`, headers, rows);
  }

  function downloadDetailedTransactionsCsv(onlyDate?: string) {
    if (!reportData) return;
    const list = onlyDate
      ? reportData.transactions.filter((t) => t.dateIst === onlyDate)
      : reportData.transactions;
    const tag = onlyDate || `${reportFrom || 'start'}_to_${reportTo || 'all'}`;
    const headers = [
      'Date (IST)',
      'Time (IST)',
      'Student Name',
      'Email',
      'User ID',
      'Package Fee (INR)',
      'Contest Title',
      'Entry Type',
      'Amount Paid (INR)',
      'Status',
      'UTR / Reference No',
      'Payer UPI ID',
      'Payment Method',
      'Order ID',
      'Approved By',
    ];
    const rows = list.map((t) => [
      t.dateIst,
      t.timeIst,
      t.userName,
      t.userEmail,
      t.userId,
      t.packageFeeInr,
      t.contestTitle,
      t.isFreeTest ? 'Free Test (₹0)' : 'Paid Exam Fee',
      t.amountInr,
      t.status,
      t.utrNumber,
      t.payerUpiId,
      t.method,
      t.orderId,
      t.approvedBy,
    ]);
    triggerCsvDownload(`IBS_Transactions_${tag}.csv`, headers, rows);
  }

  const availableTabs = useMemo(() => {
    const list: Array<{ id: typeof tab; label: string }> = [];
    if (hasPerm('questions')) {
      list.push({ id: 'questions', label: 'Questions & Answers' });
    }
    if (hasPerm('contests')) {
      list.push({ id: 'contests', label: 'Contests' });
    }
    if (hasPerm('leaderboards')) {
      const totalLb =
        lbData?.contests.reduce((sum, item) => sum + item.totalAllLevels, 0) ?? 0;
      list.push({
        id: 'leaderboards',
        label: totalLb > 0 ? `🏆 Leaderboards (${totalLb})` : '🏆 Leaderboards',
      });
    }
    if (hasPerm('referrals')) {
      const pendingGifts = referralOverview?.metrics.pendingGiftClaimsCount ?? 0;
      list.push({
        id: 'referrals',
        label: pendingGifts > 0 ? `Referrals & Rewards (${pendingGifts})` : 'Referrals & Level Rewards',
      });
    }
    if (hasPerm('deposits') || hasPerm('withdrawals') || hasPerm('payment_settings')) {
      const pendingCount =
        (hasPerm('deposits') ? payments.filter((p) => p.status === 'pending_approval').length : 0) +
        (hasPerm('withdrawals') ? withdrawals.filter((w) => w.status === 'pending').length : 0);
      const baseLabel =
        hasPerm('deposits') && !hasPerm('withdrawals')
          ? 'Deposit Approvals'
          : !hasPerm('deposits') && hasPerm('withdrawals')
          ? 'Withdrawal Payouts'
          : 'Deposit & Payouts';
      list.push({
        id: 'payments',
        label: pendingCount > 0 ? `${baseLabel} (${pendingCount})` : baseLabel,
      });
    }
    if (hasPerm('reports')) {
      list.push({ id: 'reports', label: '📊 Daily Reports' });
    }
    if (hasPerm('promoters')) {
      list.push({
        id: 'promoters',
        label: `🎟 Promoters (${promotersList.filter((p) => p.isActive).length})`,
      });
    }
    if (hasPerm('studyhub')) {
      list.push({ id: 'studyhub', label: '🔔 Alerts & Batches' });
    }
    if (hasPerm('students')) {
      list.push({
        id: 'students',
        label: studentTotalCount > 0 ? `👤 Students (${studentTotalCount})` : '👤 Students',
      });
    }
    if (isSuperAdmin) {
      list.push({
        id: 'subadmins',
        label: `🛡 Sub-Admins (${subAdminsList.filter((s) => s.isActive).length})`,
      });
    }
    if (hasPerm('overview')) {
      list.push({ id: 'overview', label: 'Metrics' });
    }
    return list;
  }, [hasPerm, isSuperAdmin, lbData, referralOverview, payments, withdrawals, promotersList, studentTotalCount, subAdminsList]);

  useEffect(() => {
    if (!isAdmin || availableTabs.length === 0) return;
    if (!availableTabs.some((t) => t.id === tab)) {
      setTab(availableTabs[0].id);
    }
  }, [isAdmin, availableTabs, tab]);

  const isolatedHeader = (
    <header className="sticky top-0 z-30 border-b border-[#f5c542]/35 bg-[#050a3a]/90 backdrop-blur-md">
      <div className="max-w-5xl mx-auto px-3.5 sm:px-6 h-14 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg stage-crest flex items-center justify-center shrink-0">
            <Shield className="w-4 h-4 text-[#ffd45a]" />
          </div>
          <div className="min-w-0">
            <p className="font-display text-sm font-black text-white truncate">
              IBS · Isolated Admin Portal
            </p>
            <p className="text-[10px] text-[#ffd45a] truncate">
              {isAdmin && user
                ? `${isSuperAdmin ? 'Super Admin' : `Sub-Admin · ${user.adminRoleLabel || 'Staff'}`} · ${user.email}`
                : 'Restricted Administrator Zone'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {isAdmin && (
            <button
              type="button"
              onClick={onAdminLogout}
              className="stage-btn min-h-[36px] px-3 py-1.5 text-xs inline-flex items-center gap-1.5"
            >
              <LogOut className="w-3.5 h-3.5 text-[#ffd45a]" />
              Sign Out
            </button>
          )}
          <button
            type="button"
            onClick={onExitPortal}
            className="stage-btn-gold min-h-[36px] px-3 py-1.5 text-xs inline-flex items-center gap-1.5"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Student App
          </button>
        </div>
      </div>
    </header>
  );

  if (!isAdmin) {
    return (
      <>
        {isolatedHeader}
        <div className="max-w-md mx-auto px-3.5 py-10">
          <div className="stage-card p-6 space-y-5">
            <div className="text-center space-y-2">
              <div className="w-12 h-12 rounded-full stage-crest flex items-center justify-center mx-auto">
                <Shield className="w-5 h-5 text-[#ffd45a]" />
              </div>
              <h1 className="stage-heading font-display text-2xl font-black">
                ⚙ {loginMode === 'sub_admin' ? 'Sub-Admin Login' : adminStatus?.needsFirstRunSetup ? 'Claim Admin Panel' : 'Admin Panel'}
              </h1>
              <p className="text-xs text-[#b9c3ff]">
                {loginMode === 'sub_admin'
                  ? 'Sign in with your assigned Sub-Admin Email & Passcode.'
                  : adminStatus?.needsFirstRunSetup
                  ? 'First-run setup: set your administrator email and secure passcode.'
                  : 'Enter Super Admin passcode to unlock full administrator controls.'}
              </p>
            </div>

            <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-black/30 border border-white/15">
              <button
                type="button"
                onClick={() => {
                  setLoginMode('super_admin');
                  setAuthError('');
                }}
                className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                  loginMode === 'super_admin'
                    ? 'bg-[#f5c542] text-[#241300]'
                    : 'text-[#cbd5ff] hover:text-white'
                }`}
              >
                Super Admin
              </button>
              <button
                type="button"
                onClick={() => {
                  setLoginMode('sub_admin');
                  setAuthError('');
                }}
                className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                  loginMode === 'sub_admin'
                    ? 'bg-[#f5c542] text-[#241300]'
                    : 'text-[#cbd5ff] hover:text-white'
                }`}
              >
                Sub-Admin (Staff)
              </button>
            </div>

            {authError && (
              <div className="p-3 rounded-xl bg-[#e03144]/25 border border-[#e03144] text-xs text-white font-semibold">
                {authError}
              </div>
            )}

            <form onSubmit={handleAdminAuth} className="space-y-3.5">
              {loginMode === 'sub_admin' && (
                <div>
                  <label className="block text-xs font-bold text-[#ffd45a] mb-1">
                    Sub-Admin Email
                  </label>
                  <input
                    type="email"
                    required
                    value={subLoginEmail}
                    onChange={(e) => setSubLoginEmail(e.target.value)}
                    placeholder="staff@institute.com"
                    className="stage-input w-full px-3.5 py-3 text-sm"
                  />
                </div>
              )}

              {loginMode === 'super_admin' && adminStatus?.needsFirstRunSetup && (
                <div>
                  <label className="block text-xs font-bold text-[#ffd45a] mb-1">
                    Administrator Email
                  </label>
                  <input
                    type="email"
                    required
                    value={claimEmail}
                    onChange={(e) => setClaimEmail(e.target.value)}
                    placeholder="admin@institute.edu"
                    className="stage-input w-full px-3.5 py-3 text-sm"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-[#ffd45a] mb-1">
                  {loginMode === 'sub_admin'
                    ? 'Sub-Admin Passcode'
                    : adminStatus?.needsFirstRunSetup
                    ? 'Create Admin Passcode'
                    : 'Super Admin Passcode'}
                </label>
                <div className="relative">
                  <input
                    type={showAdminPasscode ? 'text' : 'password'}
                    required
                    minLength={6}
                    value={passcode}
                    onChange={(e) => setPasscode(e.target.value)}
                    placeholder="Minimum 6 characters"
                    className="stage-input w-full pl-3.5 pr-11 py-3 text-sm"
                  />
                  <button
                    type="button"
                    onClick={() => setShowAdminPasscode((prev) => !prev)}
                    aria-label={showAdminPasscode ? 'Hide passcode' : 'Show passcode'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-[#b9c3ff] hover:text-white cursor-pointer"
                  >
                    {showAdminPasscode ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={authLoading}
                className="stage-btn-gold w-full min-h-[48px] py-3 px-4 text-sm disabled:opacity-60"
              >
                {authLoading
                  ? 'Verifying...'
                  : loginMode === 'sub_admin'
                  ? 'Sign In as Sub-Admin'
                  : adminStatus?.needsFirstRunSetup
                  ? 'Initialize Admin Access'
                  : 'Unlock Admin Panel'}
              </button>
            </form>
          </div>
        </div>
      </>
    );
  }

  return (
    <>
      {isolatedHeader}
      <div className="max-w-[720px] lg:max-w-5xl mx-auto px-3.5 sm:px-6 py-6 space-y-5">
      <div className="stage-card p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="stage-heading font-display text-2xl sm:text-3xl font-black mt-0.5">
              ⚙ {isSuperAdmin ? 'Admin Console' : `${user?.adminRoleLabel || 'Sub-Admin'} Console`}
            </h1>
            {!isSuperAdmin && user?.adminPermissions && (
              <p className="text-[11px] text-[#93c5fd] mt-0.5">
                Granted Roles:{' '}
                {user.adminPermissions
                  .map((p) => ADMIN_PERMISSION_META.find((m) => m.key === p)?.label || p)
                  .join(' · ')}
              </p>
            )}
          </div>

          <div className="flex gap-2 overflow-x-auto pb-1">
            {availableTabs.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`flex-none min-h-[40px] px-3.5 py-1.5 rounded-full border text-xs font-bold whitespace-nowrap ${
                  tab === item.id
                    ? 'stage-btn-gold'
                    : 'bg-white/10 border-[#f5c542]/45 text-white'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        {hasPerm('overview') && (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="stage-subcard p-3.5">
              <p className="text-[11px] text-[#b9c3ff]">Revenue</p>
              <p className="font-mono text-xl font-black text-[#4ade80] tabular-nums mt-0.5">
                ₹{(overview?.metrics.totalRevenueInr ?? 0).toLocaleString('en-IN')}
              </p>
            </div>
            <div className="stage-subcard p-3.5">
              <p className="text-[11px] text-[#b9c3ff]">Paid Seats</p>
              <p className="font-mono text-xl font-black text-white tabular-nums mt-0.5">
                {overview?.metrics.paidRegistrations ?? 0}
              </p>
            </div>
            <div className="stage-subcard p-3.5">
              <p className="text-[11px] text-[#b9c3ff]">Questions</p>
              <p className="font-mono text-xl font-black text-[#ffd45a] tabular-nums mt-0.5">
                {overview?.metrics.totalQuestions ?? questions.length}
              </p>
            </div>
            <div className="stage-subcard p-3.5">
              <p className="text-[11px] text-[#b9c3ff]">Live Contests</p>
              <p className="font-mono text-xl font-black text-[#38bdf8] tabular-nums mt-0.5">
                {overview?.metrics.liveContests ?? 0}/{overview?.metrics.totalContests ?? 0}
              </p>
            </div>
          </div>
        )}
      </div>

      {actionError && (
        <div className="p-3.5 rounded-xl bg-[#e03144]/30 border border-[#e03144] text-xs text-white font-semibold">
          {actionError}
        </div>
      )}
      {actionMsg && (
        <div className="p-3.5 rounded-xl bg-[#1faa59]/30 border border-[#4ade80] text-xs text-white font-semibold">
          {actionMsg}
        </div>
      )}

      {tab === 'questions' && (
        <div className="stage-card p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative flex-1 sm:flex-none">
                <Search className="w-4 h-4 text-[#b9c3ff] absolute left-3 top-3" />
                <input
                  type="text"
                  value={searchQ}
                  onChange={(e) => setSearchQ(e.target.value)}
                  placeholder="Search questions..."
                  className="stage-input pl-9 pr-3 py-2 text-xs w-full sm:w-52 min-h-[40px]"
                />
              </div>
              <select
                value={filterSub}
                onChange={(e) => setFilterSub(e.target.value)}
                className="stage-input px-3 py-2 text-xs min-h-[40px]"
              >
                <option value="all">All Subjects</option>
                {SUBJECT_OPTIONS.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
              <select
                value={filterMode}
                onChange={(e) => setFilterMode(e.target.value as 'all' | QuestionMode)}
                className="stage-input px-3 py-2 text-xs min-h-[40px]"
              >
                <option value="all">All Modes</option>
                <option value="scholarship">Paid Contest Q&amp;A</option>
                <option value="practice">Free Practice Q&amp;A</option>
                <option value="both">Both Modes</option>
              </select>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowBulkModal(true)}
                className="stage-btn min-h-[40px] px-3.5 py-2 text-xs inline-flex items-center gap-1.5"
              >
                <Upload className="w-3.5 h-3.5" />
                Bulk JSON
              </button>
              <button
                type="button"
                onClick={openNewQuestion}
                className="stage-btn-gold min-h-[40px] px-4 py-2 text-xs inline-flex items-center gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Question
              </button>
            </div>
          </div>

          <div className="space-y-2.5">
            {questions.map((q) => (
              <div
                key={q._id}
                className="stage-subcard p-4 flex flex-col sm:flex-row sm:items-start justify-between gap-3"
              >
                <div className="space-y-2 min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-mono text-[#ffd45a]">
                    <span>{q.subject}</span>
                    <span>·</span>
                    <span>{q.topic}</span>
                    <span>·</span>
                    <span className="capitalize">{q.difficulty}</span>
                    <span>·</span>
                    <span className="uppercase text-[#7dd3fc]">{q.mode || 'both'}</span>
                  </div>
                  <p className="text-sm font-bold text-white">{q.prompt}</p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs">
                    {q.options.map((opt, idx) => {
                      const isCorrect = idx === (q.correctOptionIndex ?? 0);
                      return (
                        <div
                          key={idx}
                          className={`px-2.5 py-1.5 rounded-lg border ${
                            isCorrect
                              ? 'bg-[#1faa59]/20 border-[#4ade80]/70 text-[#4ade80] font-bold'
                              : 'bg-white/5 border-white/10 text-[#cbd5ff]'
                          }`}
                        >
                          {String.fromCharCode(65 + idx)}. {opt}
                          {isCorrect ? ' ✓' : ''}
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => openEditQuestion(q)}
                    aria-label="Edit question"
                    className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl bg-white/10 border border-[#f5c542]/40 text-white hover:bg-white/20"
                  >
                    <Edit3 className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => removeQuestion(q._id)}
                    aria-label="Delete question"
                    className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl bg-[#e03144]/20 border border-[#e03144]/60 text-[#ff7b8a] hover:bg-[#e03144]/35"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'contests' && (
        <div className="stage-card p-5 space-y-4">
          <div className="stage-subcard p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-0.5">
                <h3 className="stage-heading font-display text-sm font-black inline-flex items-center gap-1.5">
                  <Volume2 className="w-4 h-4 text-[#ffd45a]" />
                  Permanent Cloud SQL Voice Cache (Charon Anchor TTS)
                </h3>
                <p className="text-xs text-[#cbd5ff]">
                  Cached clips in PostgreSQL:{' '}
                  <strong className="text-[#4ade80] font-mono tabular-nums">
                    {ttsStats?.totalClips ?? 0}
                  </strong>{' '}
                  ({((ttsStats?.totalBytes ?? 0) / (1024 * 1024)).toFixed(2)} MB) — reused across all students at zero repeat AI cost.
                </p>
              </div>
              {ttsStats && !ttsStats.geminiKeyConfigured && (
                <span className="text-[11px] font-mono text-[#ffd45a]">
                  Set GEMINI_API_KEY in Settings &gt; Secrets to generate new clips
                </span>
              )}
            </div>

            {contests.length > 0 && (
              <div className="flex flex-wrap items-center gap-2.5">
                <select
                  value={ttsContestId}
                  onChange={(e) => setTtsContestId(e.target.value)}
                  className="stage-input flex-1 min-w-[200px] px-3 py-2 text-xs"
                >
                  {contests.map((c) => (
                    <option key={c._id} value={c._id}>
                      {c.title} (₹{c.entryFeeInr} · {c.questionCount} Qs)
                    </option>
                  ))}
                </select>

                <select
                  value={ttsLang}
                  onChange={(e) => setTtsLang(e.target.value as LangCode)}
                  className="stage-input px-3 py-2 text-xs"
                >
                  {(Object.keys(LANG_LABELS) as LangCode[]).map((code) => (
                    <option key={code} value={code}>
                      {LANG_LABELS[code]}
                    </option>
                  ))}
                </select>

                <button
                  type="button"
                  disabled={ttsGenerating || !ttsContestId}
                  onClick={handlePregenerateVoices}
                  className="stage-btn-gold min-h-[40px] px-4 py-2 text-xs inline-flex items-center gap-1.5 disabled:opacity-60"
                >
                  <Volume2 className="w-3.5 h-3.5" />
                  {ttsGenerating ? 'Pre-Generating Audio...' : 'Pre-Generate Contest Voices'}
                </button>
              </div>
            )}
          </div>

          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => setShowContestForm((prev) => !prev)}
              className="stage-btn-gold min-h-[42px] px-4 py-2 text-xs inline-flex items-center gap-1.5"
            >
              <Plus className="w-3.5 h-3.5" />
              Create Scholarship Contest
            </button>
          </div>

          {showContestForm && (
            <form onSubmit={createContest} className="stage-subcard p-4 space-y-3">
              <h3 className="stage-heading font-display text-base font-black">New Scholarship Contest</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  required
                  value={cTitle}
                  onChange={(e) => setCTitle(e.target.value)}
                  placeholder="Contest Title"
                  className="stage-input px-3 py-2.5 text-sm"
                />
                <select
                  value={cSubject}
                  onChange={(e) => setCSubject(e.target.value)}
                  className="stage-input px-3 py-2.5 text-sm"
                >
                  <option value="All Subjects">All Subjects</option>
                  {SUBJECT_OPTIONS.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
              <input
                type="text"
                required
                value={cSubtitle}
                onChange={(e) => setCSubtitle(e.target.value)}
                placeholder="Subtitle / Rules Summary"
                className="stage-input w-full px-3 py-2.5 text-sm"
              />
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                <input
                  type="number"
                  min={0}
                  value={cFee}
                  onChange={(e) => setCFee(Number(e.target.value))}
                  placeholder="Fee ₹"
                  className="stage-input px-3 py-2 text-sm font-mono"
                />
                <input
                  type="number"
                  min={0}
                  value={cPool}
                  onChange={(e) => setCPool(Number(e.target.value))}
                  placeholder="Pool ₹"
                  className="stage-input px-3 py-2 text-sm font-mono"
                />
                <input
                  type="number"
                  min={3}
                  value={cDuration}
                  onChange={(e) => setCDuration(Number(e.target.value))}
                  placeholder="Min"
                  className="stage-input px-3 py-2 text-sm font-mono"
                />
                <input
                  type="number"
                  min={3}
                  value={cCount}
                  onChange={(e) => setCCount(Number(e.target.value))}
                  placeholder="Qs"
                  className="stage-input px-3 py-2 text-sm font-mono"
                />
                <select
                  value={cStatus}
                  onChange={(e) => setCStatus(e.target.value as 'live' | 'upcoming')}
                  className="stage-input px-3 py-2 text-sm"
                >
                  <option value="live">Live</option>
                  <option value="upcoming">Upcoming</option>
                </select>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowContestForm(false)}
                  className="stage-btn min-h-[40px] px-4 py-2 text-xs"
                >
                  Cancel
                </button>
                <button type="submit" className="stage-btn-gold min-h-[40px] px-5 py-2 text-xs">
                  Publish Contest
                </button>
              </div>
            </form>
          )}

          <div className="space-y-3">
            {contests.map((c) => {
              const sched = scheduleDraftById[c._id] ?? {
                liveExamAt: '',
                liveExamNotice: c.liveExamNotice || '',
              };
              return (
                <div key={c._id} className="stage-subcard p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="text-[11px] font-mono text-[#ffd45a]">
                        {c.status.toUpperCase()} · {c.subject} · {c.questionCount} Qs · {c.durationMinutes}m
                      </p>
                      <h3 className="font-display text-base font-bold text-white">{c.title}</h3>
                      <p className="text-xs font-mono text-[#4ade80] tabular-nums">
                        Fee ₹{c.entryFeeInr} · Pool ₹{c.prizePoolInr.toLocaleString('en-IN')} · {c.enrolledCount} Enrolled
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => toggleContestStatus(c)}
                        className="stage-btn min-h-[40px] px-3 py-1.5 text-xs"
                      >
                        Set {c.status === 'live' ? 'Upcoming' : 'Live'}
                      </button>
                      <button
                        type="button"
                        onClick={() => removeContest(c._id)}
                        aria-label="Delete contest"
                        className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl bg-[#e03144]/20 border border-[#e03144]/60 text-[#ff7b8a]"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {/* Live Exam Date/Time & Account Alert Message Editor */}
                  <div className="pt-2.5 border-t border-white/10 grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
                    <div className="sm:col-span-4 space-y-1">
                      <label className="text-[10.5px] font-bold text-[#ffd45a] inline-flex items-center gap-1">
                        <Calendar className="w-3 h-3" />
                        Live Exam Date &amp; Time (IST)
                      </label>
                      <input
                        type="datetime-local"
                        value={sched.liveExamAt}
                        onChange={(e) =>
                          setScheduleDraftById((prev) => ({
                            ...prev,
                            [c._id]: { ...sched, liveExamAt: e.target.value },
                          }))
                        }
                        className="stage-input w-full px-2.5 py-2 text-xs font-mono"
                      />
                    </div>
                    <div className="sm:col-span-6 space-y-1">
                      <label className="text-[10.5px] font-bold text-[#93c5fd] block">
                        Schedule Alert Message (Shown in User Account)
                      </label>
                      <input
                        type="text"
                        value={sched.liveExamNotice}
                        onChange={(e) =>
                          setScheduleDraftById((prev) => ({
                            ...prev,
                            [c._id]: { ...sched, liveExamNotice: e.target.value },
                          }))
                        }
                        placeholder="e.g. Level 2 Live Exam on 15 Dec at 8:00 PM IST..."
                        className="stage-input w-full px-3 py-2 text-xs"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <button
                        type="button"
                        disabled={savingScheduleId === c._id}
                        onClick={() => void saveContestSchedule(c._id)}
                        className="stage-btn-gold w-full min-h-[38px] px-3 py-2 text-xs font-bold disabled:opacity-60"
                      >
                        {savingScheduleId === c._id ? 'Saving...' : 'Save Time'}
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {tab === 'leaderboards' && (() => {
        const summaries = lbData?.contests ?? [];
        const selectedPayload = lbData?.selected ?? null;
        const activeSummary =
          summaries.find((s) => s.contest._id === (lbContestId || selectedPayload?.contest._id)) ??
          summaries[0] ??
          null;
        const activeContestObj =
          contests.find((c) => c._id === activeSummary?.contest._id) ?? null;

        const activeSched = activeSummary
          ? scheduleDraftById[activeSummary.contest._id] ?? {
              liveExamAt: '',
              liveExamNotice: activeSummary.contest.liveExamNotice || '',
            }
          : { liveExamAt: '', liveExamNotice: '' };

        const queryText = lbSearch.trim().toLowerCase();
        const rawEntries = selectedPayload?.entries ?? [];
        const filteredEntries = queryText
          ? rawEntries.filter(
              (row) =>
                row.userName.toLowerCase().includes(queryText) ||
                (row.userEmail || '').toLowerCase().includes(queryText) ||
                (row.userPhone || '').toLowerCase().includes(queryText) ||
                (row.userState || '').toLowerCase().includes(queryText) ||
                row.institution.toLowerCase().includes(queryText)
            )
          : rawEntries;

        const formatIstDateTime = (iso: string | null | undefined) => {
          if (!iso) return 'Not Scheduled Yet';
          const d = new Date(iso);
          if (Number.isNaN(d.getTime())) return 'Not Scheduled Yet';
          return (
            new Intl.DateTimeFormat('en-IN', {
              timeZone: 'Asia/Kolkata',
              day: '2-digit',
              month: 'short',
              year: 'numeric',
              hour: '2-digit',
              minute: '2-digit',
              hour12: true,
            }).format(d) + ' IST'
          );
        };

        const formatMsShort = (ms: number, fallbackSec?: number) => {
          const sec = ms > 0 ? ms / 1000 : Math.max(0, fallbackSec ?? 0);
          const m = Math.floor(sec / 60);
          const rem = sec - m * 60;
          return `${m}:${rem < 10 ? '0' : ''}${rem.toFixed(2)}`;
        };

        const exportLeaderboardCsv = () => {
          if (!selectedPayload || filteredEntries.length === 0) return;
          const headers = [
            'Contest',
            'Entry Fee (INR)',
            'Level',
            'Batch #',
            'Rank',
            'Slot #',
            'Student Name',
            'Email',
            'Mobile',
            'State',
            'Score',
            'Max Score',
            'Correct',
            'Total Questions',
            'Accuracy (%)',
            'Time (mm:ss.ms)',
            'Status',
            'Prize (INR)',
            'Submitted (IST)',
          ];
          const rows = filteredEntries.map((row) => [
            selectedPayload.contest.title,
            selectedPayload.contest.entryFeeInr,
            `L${selectedPayload.level}`,
            selectedPayload.batchNumber,
            row.rank,
            row.slotNumber,
            row.userName,
            row.userEmail || '',
            row.userPhone || '',
            row.userState || '',
            row.score,
            row.maxScore,
            row.correctCount,
            row.totalQuestions,
            row.accuracy,
            formatMsShort(row.timeTakenMs, row.timeTakenSec),
            selectedPayload.isFinalLevel
              ? selectedPayload.batchComplete && row.rank <= 10
                ? `Finalist Rank #${row.rank}`
                : 'In Finale'
              : row.qualifiedNextLevel
              ? `Winner -> L${selectedPayload.level + 1}`
              : row.isProvisionalTopTen
              ? 'Top 10'
              : selectedPayload.batchComplete
              ? 'Not Advancing'
              : 'In Race',
            row.scholarshipAwardInr || 0,
            row.submittedAt ? formatIstDateTime(row.submittedAt) : '',
          ]);
          const feeTag = selectedPayload.contest.entryFeeInr;
          triggerCsvDownload(
            `IBS_Leaderboard_Rs${feeTag}_L${selectedPayload.level}_Batch${selectedPayload.batchNumber}.csv`,
            headers,
            rows
          );
        };

        return (
          <div className="space-y-4">
            {/* 1. Three-Contest Overview & Count Selector Cards */}
            <div className="stage-card p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="stage-heading font-display text-lg font-black inline-flex items-center gap-2">
                    <Trophy className="w-5 h-5 text-[#ffd45a]" />
                    All Contests Leaderboard &amp; Participant Counts
                  </h2>
                  <p className="text-xs text-[#b9c3ff]">
                    Select any contest (₹30, ₹50, ₹100) to inspect Level 1–4 counts, batch rankings, and schedule its next exam date.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void loadAdminLeaderboards()}
                  disabled={lbLoading}
                  className="stage-btn min-h-[38px] px-3.5 py-1.5 text-xs inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-60"
                >
                  <RefreshCw className={`w-3.5 h-3.5 text-[#ffd45a] ${lbLoading ? 'animate-spin' : ''}`} />
                  {lbLoading ? 'Refreshing...' : 'Refresh Counts'}
                </button>
              </div>

              {summaries.length === 0 ? (
                <div className="stage-subcard p-6 text-center text-xs text-[#b9c3ff]">
                  {lbLoading ? 'Loading contests and leaderboard counts...' : 'No contests configured yet.'}
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  {summaries.map((item) => {
                    const isSelected = activeSummary?.contest._id === item.contest._id;
                    const l1 = item.levels.find((l) => l.level === 1);
                    return (
                      <div
                        key={item.contest._id}
                        role="button"
                        tabIndex={0}
                        onClick={() => {
                          setLbContestId(item.contest._id);
                          setLbLevel(1);
                          setLbBatch(undefined);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setLbContestId(item.contest._id);
                            setLbLevel(1);
                            setLbBatch(undefined);
                          }
                        }}
                        className={`rounded-2xl p-4 text-left transition-colors cursor-pointer border space-y-3 ${
                          isSelected
                            ? 'bg-[#0e1e7a] border-[#ffd45a] ring-1 ring-[#ffd45a]/60'
                            : 'bg-[#070f4e]/85 border-white/15 hover:border-[#7eb8ff]/60'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-[11px] font-mono text-[#ffd45a] tabular-nums">
                              ₹{item.contest.entryFeeInr} Contest · {item.contest.status.toUpperCase()}
                            </p>
                            <h3 className="font-display text-sm font-bold text-white truncate mt-0.5">
                              {item.contest.title}
                            </h3>
                          </div>
                          <div className="text-right shrink-0">
                            <p className="font-mono text-xl font-black text-[#4ade80] tabular-nums leading-none">
                              {item.totalAllLevels}
                            </p>
                            <p className="text-[10px] text-[#b9c3ff] mt-0.5">Total Entries</p>
                          </div>
                        </div>

                        {/* L1 - L4 Participant Counts */}
                        <div className="grid grid-cols-4 gap-1.5 pt-2 border-t border-white/10">
                          {item.levels.map((lvlItem) => {
                            const activeCell = isSelected && lbLevel === lvlItem.level;
                            return (
                              <button
                                key={lvlItem.level}
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setLbContestId(item.contest._id);
                                  setLbLevel(lvlItem.level);
                                  setLbBatch(undefined);
                                }}
                                className={`rounded-lg px-2 py-1.5 text-center border transition-colors ${
                                  activeCell
                                    ? 'bg-[#ffd45a] border-[#fff3b0] text-[#241300]'
                                    : 'bg-black/25 border-white/10 text-white hover:border-[#7eb8ff]/60'
                                }`}
                              >
                                <p className="text-[10px] font-bold">L{lvlItem.level}</p>
                                <p className="font-mono text-xs font-black tabular-nums">
                                  {lvlItem.totalParticipants}
                                </p>
                              </button>
                            );
                          })}
                        </div>

                        <div className="pt-1 text-[11px] text-[#cbd5ff] flex flex-wrap items-center justify-between gap-1">
                          <span className="font-mono tabular-nums">
                            Batch #{l1?.activeBatchNumber ?? 1}: {l1?.activeBatchFilledCount ?? 0}/{l1?.batchSize ?? 100}
                          </span>
                          <span className="truncate text-[#ffd45a]">
                            {item.contest.liveExamAt
                              ? formatIstDateTime(item.contest.liveExamAt)
                              : 'Next date not set'}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* 2. Next Exam Date & Time Scheduler for Selected Contest */}
            {activeSummary && (
              <div className="stage-card p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-[11px] font-mono text-[#ffd45a]">
                      SCHEDULE NEXT EXAM · ₹{activeSummary.contest.entryFeeInr} CONTEST
                    </p>
                    <h3 className="font-display text-base font-bold text-white">
                      {activeSummary.contest.title}
                    </h3>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-[#93c5fd] font-mono">
                      Current: {formatIstDateTime(activeSummary.contest.liveExamAt)}
                    </span>
                    {activeContestObj && (
                      <button
                        type="button"
                        onClick={() => void toggleContestStatus(activeContestObj).then(() => loadAdminLeaderboards())}
                        className="stage-btn min-h-[36px] px-3 py-1 text-xs whitespace-nowrap"
                      >
                        Set {activeContestObj.status === 'live' ? 'Upcoming' : 'Live'}
                      </button>
                    )}
                  </div>
                </div>

                <div className="pt-2.5 border-t border-white/10 grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
                  <div className="sm:col-span-4 space-y-1">
                    <label className="text-[11px] font-bold text-[#ffd45a] inline-flex items-center gap-1">
                      <Calendar className="w-3.5 h-3.5" />
                      Next Exam Date &amp; Time (IST)
                    </label>
                    <input
                      type="datetime-local"
                      value={activeSched.liveExamAt}
                      onChange={(e) =>
                        setScheduleDraftById((prev) => ({
                          ...prev,
                          [activeSummary.contest._id]: {
                            ...activeSched,
                            liveExamAt: e.target.value,
                          },
                        }))
                      }
                      className="stage-input w-full px-3 py-2 text-xs font-mono"
                    />
                  </div>
                  <div className="sm:col-span-6 space-y-1">
                    <label className="text-[11px] font-bold text-[#93c5fd] block">
                      Schedule Alert Message (Shown in User Account &amp; Admit Card)
                    </label>
                    <input
                      type="text"
                      value={activeSched.liveExamNotice}
                      onChange={(e) =>
                        setScheduleDraftById((prev) => ({
                          ...prev,
                          [activeSummary.contest._id]: {
                            ...activeSched,
                            liveExamNotice: e.target.value,
                          },
                        }))
                      }
                      placeholder="e.g. Level 2 Live Exam on 15 Dec at 8:00 PM IST..."
                      className="stage-input w-full px-3 py-2 text-xs"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <button
                      type="button"
                      disabled={savingScheduleId === activeSummary.contest._id}
                      onClick={() => void saveContestSchedule(activeSummary.contest._id)}
                      className="stage-btn-gold w-full min-h-[38px] px-3 py-2 text-xs font-bold whitespace-nowrap disabled:opacity-60"
                    >
                      {savingScheduleId === activeSummary.contest._id ? 'Saving...' : 'Save Exam Date'}
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* 3. Level & Batch Leaderboard Standings Table */}
            {activeSummary && (
              <div className="stage-card p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {[1, 2, 3, 4].map((lvl) => {
                      const lvlStats = activeSummary.levels.find((l) => l.level === lvl);
                      const count = lvlStats?.totalParticipants ?? 0;
                      const lbl =
                        lvl === 1
                          ? `L1 · 100→1 (${count})`
                          : lvl >= 4
                          ? `L4 · Finale (${count})`
                          : `L${lvl} · 10→1 (${count})`;
                      return (
                        <button
                          key={lvl}
                          type="button"
                          onClick={() => {
                            setLbLevel(lvl);
                            setLbBatch(undefined);
                          }}
                          className={`min-h-[36px] px-3 py-1 rounded-full text-xs font-bold border whitespace-nowrap transition-colors ${
                            lbLevel === lvl
                              ? 'bg-[#1faa59] border-[#5dffa0] text-white'
                              : 'bg-[#0c1a72] border-[#3d6bff] text-[#dbe4ff] hover:border-[#7eb8ff]'
                          }`}
                        >
                          {lbl}
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-[#93c5fd] absolute left-2.5 top-2.5" />
                      <input
                        type="text"
                        value={lbSearch}
                        onChange={(e) => setLbSearch(e.target.value)}
                        placeholder="Search name, email, mobile..."
                        className="stage-input min-h-[36px] pl-8 pr-3 py-1.5 text-xs w-52 sm:w-60"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={exportLeaderboardCsv}
                      disabled={filteredEntries.length === 0}
                      className="stage-btn min-h-[36px] px-3 py-1.5 text-xs inline-flex items-center gap-1.5 whitespace-nowrap disabled:opacity-50"
                    >
                      <Download className="w-3.5 h-3.5 text-[#ffd45a]" />
                      Export CSV
                    </button>
                  </div>
                </div>

                {/* Batch Switcher when multiple batches exist */}
                {selectedPayload && selectedPayload.batchSummaries.length > 1 && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    {selectedPayload.batchSummaries.map((b) => (
                      <button
                        key={b.batchNumber}
                        type="button"
                        onClick={() => setLbBatch(b.batchNumber)}
                        className={`min-h-[34px] px-3 py-1 rounded-full text-xs font-bold border whitespace-nowrap ${
                          selectedPayload.batchNumber === b.batchNumber
                            ? 'bg-[#ffd34d] border-[#fff3b0] text-[#241300]'
                            : 'bg-[#0c1a72] border-[#3d6bff] text-[#dbe4ff]'
                        }`}
                      >
                        Batch #{b.batchNumber} ({b.filledCount}/{selectedPayload.batchSize}
                        {b.isComplete ? ' ✔' : ''})
                      </button>
                    ))}
                  </div>
                )}

                {selectedPayload && (
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#cbd5ff] border-b border-white/10 pb-2.5">
                    <span className="inline-flex items-center gap-1.5">
                      <Users className="w-3.5 h-3.5 text-[#ffd45a]" />
                      <span>
                        <strong className="text-white">
                          Level {selectedPayload.level} · Batch #{selectedPayload.batchNumber}
                        </strong>{' '}
                        ·{' '}
                        <span className="font-mono tabular-nums text-[#ffd45a]">
                          {selectedPayload.filledCount}/{selectedPayload.batchSize}
                        </span>{' '}
                        slots filled ·{' '}
                        {selectedPayload.batchComplete
                          ? 'Batch Complete'
                          : `${selectedPayload.batchSize - selectedPayload.filledCount} slots open`}
                      </span>
                    </span>
                    <span className="font-mono tabular-nums text-[#93c5fd]">
                      Total Paid/Promoter Entries in Level {selectedPayload.level}:{' '}
                      <strong className="text-white">{selectedPayload.totalPaidParticipants}</strong>
                    </span>
                  </div>
                )}

                {lbLoading && !selectedPayload ? (
                  <div className="py-10 text-center text-xs text-[#b9c3ff]">
                    Loading leaderboard standings...
                  </div>
                ) : filteredEntries.length === 0 ? (
                  <div className="stage-subcard py-10 px-4 text-center space-y-1.5">
                    <p className="text-sm font-bold text-white">
                      {rawEntries.length === 0
                        ? `No participants in Level ${selectedPayload?.level ?? lbLevel} Batch #${selectedPayload?.batchNumber ?? 1} yet.`
                        : 'No participants match your search query.'}
                    </p>
                    <p className="text-xs text-[#93c5fd]">
                      {rawEntries.length === 0
                        ? 'As soon as paid or promoter students complete this exam level, their scores, ranks, and timestamps appear here automatically.'
                        : 'Clear or adjust the search box to see all ranked entries.'}
                    </p>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-white/15 text-[#93c5fd] text-[11px]">
                          <th className="py-2.5 px-2.5 font-bold">Rank</th>
                          <th className="py-2.5 px-2.5 font-bold">Slot</th>
                          <th className="py-2.5 px-2.5 font-bold">Student Details</th>
                          <th className="py-2.5 px-2.5 font-bold text-right">Score</th>
                          <th className="py-2.5 px-2.5 font-bold text-right">Time</th>
                          <th className="py-2.5 px-2.5 font-bold">Qualification</th>
                          <th className="py-2.5 px-2.5 font-bold text-right">Submitted (IST)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/10">
                        {filteredEntries.map((row) => {
                          const isTop = row.rank === 1;
                          return (
                            <tr
                              key={row.attemptId}
                              className={`hover:bg-white/5 transition-colors ${
                                isTop ? 'bg-[#14532d]/30' : ''
                              }`}
                            >
                              <td className="py-2.5 px-2.5 font-mono font-black text-sm tabular-nums text-[#ffd45a] whitespace-nowrap">
                                #{row.rank}
                              </td>
                              <td className="py-2.5 px-2.5 font-mono tabular-nums text-[#cbd5ff] whitespace-nowrap">
                                #{row.slotNumber}
                              </td>
                              <td className="py-2.5 px-2.5 min-w-[180px]">
                                <p className="font-bold text-white truncate">{row.userName}</p>
                                <p className="text-[11px] text-[#93c5fd] font-mono truncate">
                                  {[row.userPhone, row.userEmail, row.userState]
                                    .filter(Boolean)
                                    .join(' · ') || row.institution}
                                </p>
                              </td>
                              <td className="py-2.5 px-2.5 text-right font-mono tabular-nums whitespace-nowrap">
                                <span className="font-bold text-white">
                                  {row.score}/{row.maxScore}
                                </span>
                                <span className="block text-[10.5px] text-[#4ade80]">
                                  {row.correctCount}/{row.totalQuestions} · {row.accuracy}%
                                </span>
                              </td>
                              <td className="py-2.5 px-2.5 text-right font-mono font-bold tabular-nums text-[#ffd45a] whitespace-nowrap">
                                {formatMsShort(row.timeTakenMs, row.timeTakenSec)}
                              </td>
                              <td className="py-2.5 px-2.5 whitespace-nowrap">
                                {selectedPayload?.isFinalLevel ? (
                                  selectedPayload.batchComplete && row.scholarshipAwardInr > 0 ? (
                                    <span className="font-bold text-[#4ade80] font-mono tabular-nums">
                                      Prize ₹{row.scholarshipAwardInr.toLocaleString('en-IN')}
                                    </span>
                                  ) : (
                                    <span className="text-[#93c5fd]">Rank #{row.rank} Finalist</span>
                                  )
                                ) : row.qualifiedNextLevel ? (
                                  <span className="font-bold text-[#4ade80]">
                                    Winner → Level {(selectedPayload?.level ?? 1) + 1}
                                  </span>
                                ) : row.isProvisionalTopTen ? (
                                  <span className="text-[#ffd45a] font-semibold">Top 10 Shortlist</span>
                                ) : selectedPayload?.batchComplete ? (
                                  <span className="text-[#ff8a98]">Not advancing</span>
                                ) : (
                                  <span className="text-[#cbd5ff]">In Race</span>
                                )}
                              </td>
                              <td className="py-2.5 px-2.5 text-right font-mono text-[11px] text-[#cbd5ff] tabular-nums whitespace-nowrap">
                                {row.submittedAt ? formatIstDateTime(row.submittedAt) : '—'}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
          </div>
        );
      })()}

      {tab === 'payments' && (() => {
        const pendingCount = payments.filter((p) => p.status === 'pending_approval').length;
        const paidCount = payments.filter((p) => p.status === 'paid').length;
        const rejectedCount = payments.filter((p) => p.status === 'rejected').length;
        const filteredPayments =
          payFilter === 'all' ? payments : payments.filter((p) => p.status === payFilter);

        return (
          <div className="space-y-4">
            {/* Official Deposit Details (UPI, Auto QR & Bank Transfer) */}
            {hasPerm('payment_settings') && (
            <form onSubmit={savePaymentSettings} className="stage-card p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="stage-heading font-display text-base font-black inline-flex items-center gap-2">
                    <QrCode className="w-4 h-4 text-[#ffd45a]" />
                    Official Deposit Details (UPI, QR &amp; Bank Account)
                  </h2>
                  <p className="text-xs text-[#b9c3ff]">
                    Students see these exact UPI QR, copyable UPI ID, and optional Bank Deposit details on ₹30, ₹50, and ₹100 checkout pages.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-mono text-[#ffd45a] mb-1">
                    Official UPI ID *
                  </label>
                  <input
                    type="text"
                    required
                    value={paySettings.upiId}
                    onChange={(e) => setPaySettings({ ...paySettings, upiId: e.target.value })}
                    placeholder="e.g. ibsscholarship@upi"
                    className="stage-input w-full px-3.5 py-2.5 text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-mono text-[#ffd45a] mb-1">
                    Payee / Account Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={paySettings.payeeName}
                    onChange={(e) => setPaySettings({ ...paySettings, payeeName: e.target.value })}
                    placeholder="India's Best Scholarship"
                    className="stage-input w-full px-3.5 py-2.5 text-sm"
                  />
                </div>
              </div>

              <div className="stage-subcard p-3.5 space-y-3">
                <p className="text-xs font-bold text-[#7dd3fc]">
                  Optional Bank Account Deposit Details (IMPS / NEFT)
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-mono text-[#b9c3ff] mb-1">
                      Bank Name
                    </label>
                    <input
                      type="text"
                      value={paySettings.bankName || ''}
                      onChange={(e) => setPaySettings({ ...paySettings, bankName: e.target.value })}
                      placeholder="e.g. State Bank of India"
                      className="stage-input w-full px-3 py-2 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-mono text-[#b9c3ff] mb-1">
                      Account Holder Name
                    </label>
                    <input
                      type="text"
                      value={paySettings.accountHolder || ''}
                      onChange={(e) => setPaySettings({ ...paySettings, accountHolder: e.target.value })}
                      placeholder="e.g. India's Best Scholarship"
                      className="stage-input w-full px-3 py-2 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-mono text-[#b9c3ff] mb-1">
                      Bank Account Number
                    </label>
                    <input
                      type="text"
                      value={paySettings.accountNumber || ''}
                      onChange={(e) => setPaySettings({ ...paySettings, accountNumber: e.target.value })}
                      placeholder="e.g. 384920194820"
                      className="stage-input w-full px-3 py-2 text-xs font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-mono text-[#b9c3ff] mb-1">
                      IFSC Code
                    </label>
                    <input
                      type="text"
                      value={paySettings.ifscCode || ''}
                      onChange={(e) => setPaySettings({ ...paySettings, ifscCode: e.target.value.toUpperCase() })}
                      placeholder="e.g. SBIN0001234"
                      className="stage-input w-full px-3 py-2 text-xs font-mono uppercase"
                    />
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-mono text-[#b9c3ff] mb-1">
                  Deposit Instructions Shown to Students
                </label>
                <input
                  type="text"
                  required
                  value={paySettings.instructions}
                  onChange={(e) => setPaySettings({ ...paySettings, instructions: e.target.value })}
                  placeholder="Scan QR or copy UPI ID, pay exact fee, and submit your 12-digit UTR for Admin approval."
                  className="stage-input w-full px-3.5 py-2.5 text-xs"
                />
              </div>

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={savingPaySettings}
                  className="stage-btn-gold min-h-[42px] px-5 py-2 text-xs font-black disabled:opacity-60"
                >
                  {savingPaySettings ? 'Saving Deposit Details...' : 'Save Official Deposit Details'}
                </button>
              </div>
            </form>
            )}

            {/* UTR Payment Verification & Approval Queue */}
            {hasPerm('deposits') && (
            <div className="stage-card p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="stage-heading font-display text-base font-black">
                  UTR Payment Verification Queue
                </h2>
                <div className="flex flex-wrap items-center gap-1.5 bg-black/25 p-1 rounded-xl border border-white/10">
                  {(
                    [
                      { id: 'all', label: `All (${payments.length})` },
                      { id: 'pending_approval', label: `Pending (${pendingCount})` },
                      { id: 'paid', label: `Approved (${paidCount})` },
                      { id: 'rejected', label: `Rejected (${rejectedCount})` },
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setPayFilter(f.id)}
                      className={`min-h-[34px] px-3 py-1 text-xs font-bold rounded-lg whitespace-nowrap transition-colors ${
                        payFilter === f.id
                          ? 'bg-[#f5c542] text-[#2a1a00]'
                          : 'text-[#cbd5ff] hover:text-white'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>

              {filteredPayments.length === 0 ? (
                <p className="py-8 text-center text-xs text-[#b9c3ff]">
                  No payment requests in this filter.
                </p>
              ) : (
                <div className="space-y-3">
                  {filteredPayments.map((p) => {
                    const isPending = p.status === 'pending_approval';
                    const isPaid = p.status === 'paid';
                    const isRejected = p.status === 'rejected';
                    const canReview = isPending || isRejected;
                    const busy = processingPayId === p._id;

                    return (
                      <div key={p._id} className="stage-subcard p-4 space-y-3">
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <p className="text-sm font-bold text-white truncate">{p.userName}</p>
                              {p.userEmail && (
                                <span className="text-[11px] font-mono text-[#b9c3ff] truncate">
                                  ({p.userEmail})
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-[#cbd5ff] truncate">
                              {p.contestTitle} · Order {p.orderId}
                            </p>
                            <div className="flex flex-wrap items-center gap-2 text-xs font-mono pt-0.5">
                              <span className="px-2.5 py-1 rounded-lg bg-[#050a3a]/80 border border-[#ffd45a]/40 text-[#ffd45a] font-black">
                                UTR: {p.utrNumber || 'Not submitted'}
                              </span>
                              {p.payerUpiId && (
                                <span className="text-[#b9c3ff]">From: {p.payerUpiId}</span>
                              )}
                              {p.utrSubmittedAt && (
                                <span className="text-[#94a3b8]">
                                  Submitted {new Date(p.utrSubmittedAt).toLocaleString()}
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="text-right font-mono tabular-nums shrink-0">
                            <p className="text-lg font-black text-[#ffd45a]">
                              ₹{p.amountInr.toLocaleString('en-IN')}
                            </p>
                            <p
                              className={`text-[11px] font-extrabold uppercase ${
                                isPaid
                                  ? 'text-[#4ade80]'
                                  : isRejected
                                  ? 'text-[#ff7b8a]'
                                  : 'text-[#ffd45a]'
                              }`}
                            >
                              {p.status.replace('_', ' ')}
                            </p>
                          </div>
                        </div>

                        {canReview ? (
                          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-2 border-t border-white/10">
                            <input
                              type="text"
                              value={reviewNoteById[p._id] ?? ''}
                              onChange={(e) =>
                                setReviewNoteById((prev) => ({ ...prev, [p._id]: e.target.value }))
                              }
                              placeholder="Optional note (or reason if rejecting)"
                              className="stage-input flex-1 px-3 py-2 text-xs"
                            />
                            <div className="flex items-center gap-2 shrink-0">
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleApprovePayment(p._id)}
                                className="min-h-[38px] px-4 py-1.5 rounded-xl bg-[#1faa59] hover:bg-[#16914b] text-white text-xs font-extrabold inline-flex items-center gap-1.5 disabled:opacity-60"
                              >
                                <CheckCircle2 className="w-4 h-4" />
                                {busy ? 'Processing...' : 'Approve'}
                              </button>
                              <button
                                type="button"
                                disabled={busy || isRejected}
                                onClick={() => handleRejectPayment(p._id)}
                                className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[#e03144]/25 border border-[#e03144]/70 text-[#ff7b8a] hover:bg-[#e03144]/40 text-xs font-extrabold inline-flex items-center gap-1.5 disabled:opacity-50"
                              >
                                <XCircle className="w-4 h-4" />
                                Reject
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/10 text-[11px] font-mono text-[#b9c3ff]">
                            <span>
                              {isPaid
                                ? `Approved by ${p.approvedBy || 'Admin'}${
                                    p.paidAt ? ` · ${new Date(p.paidAt).toLocaleString()}` : ''
                                  }`
                                : 'Awaiting UTR submission'}
                            </span>
                            {p.reviewNote && <span className="text-[#cbd5ff]">Note: {p.reviewNote}</span>}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
            )}

            {/* Wallet Withdrawal Requests (Payout Queue) */}
            {hasPerm('withdrawals') && (() => {
              const wPending = withdrawals.filter((w) => w.status === 'pending').length;
              const wApproved = withdrawals.filter((w) => w.status === 'approved').length;
              const wRejected = withdrawals.filter((w) => w.status === 'rejected').length;
              const filteredWithdrawals =
                withdrawFilter === 'all'
                  ? withdrawals
                  : withdrawals.filter((w) => w.status === withdrawFilter);

              return (
                <div className="stage-card p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2 className="stage-heading font-display text-base font-black">
                        Wallet Withdrawal Requests (Payout Queue)
                      </h2>
                      <p className="text-xs text-[#b9c3ff]">
                        Transfer payout to member&apos;s UPI or Bank Account, enter Payout UTR/Ref, and click Paid — or Reject to auto-refund their wallet.
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 bg-black/25 p-1 rounded-xl border border-white/10">
                      {(
                        [
                          { id: 'all', label: `All (${withdrawals.length})` },
                          { id: 'pending', label: `Pending (${wPending})` },
                          { id: 'approved', label: `Paid (${wApproved})` },
                          { id: 'rejected', label: `Rejected (${wRejected})` },
                        ] as const
                      ).map((f) => (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => setWithdrawFilter(f.id)}
                          className={`min-h-[34px] px-3 py-1 text-xs font-bold rounded-lg whitespace-nowrap transition-colors ${
                            withdrawFilter === f.id
                              ? 'bg-[#f5c542] text-[#2a1a00]'
                              : 'text-[#cbd5ff] hover:text-white'
                          }`}
                        >
                          {f.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {filteredWithdrawals.length === 0 ? (
                    <p className="py-8 text-center text-xs text-[#b9c3ff]">
                      No withdrawal requests in this filter.
                    </p>
                  ) : (
                    <div className="space-y-3">
                      {filteredWithdrawals.map((w) => {
                        const busy = processingWithdrawId === w.id;
                        const isPending = w.status === 'pending';
                        return (
                          <div key={w.id} className="stage-subcard p-4 space-y-3">
                            <div className="flex flex-wrap items-start justify-between gap-3">
                              <div className="min-w-0 space-y-1">
                                <div className="flex flex-wrap items-center gap-2">
                                  <p className="text-sm font-bold text-white truncate">
                                    {w.userName}
                                  </p>
                                  <span className="text-[11px] font-mono text-[#b9c3ff] truncate">
                                    ({w.userEmail})
                                  </span>
                                </div>
                                <p className="text-xs font-mono text-[#7dd3fc]">
                                  {w.payoutMethod === 'upi'
                                    ? `UPI ID: ${w.upiId}`
                                    : `Bank: ${w.bankName || 'Bank'} · Holder: ${w.accountHolder} · A/C: ${w.accountNumber} · IFSC: ${w.ifscCode}`}
                                </p>
                                <p className="text-[11px] font-mono text-[#94a3b8]">
                                  Requested {new Date(w.createdAt).toLocaleString()}
                                </p>
                              </div>

                              <div className="text-right font-mono tabular-nums shrink-0 space-y-0.5">
                                <p className="text-lg font-black text-[#4ade80]">
                                  Send Net: ₹{(w.netAmountInr ?? w.amountInr).toLocaleString('en-IN')}
                                </p>
                                <p className="text-[11px] text-[#cbd5ff]">
                                  Req ₹{w.amountInr.toLocaleString('en-IN')}
                                  {(w.adminChargeInr ?? 0) > 0
                                    ? ` · Fee ${w.chargePercent ?? 0}% (-₹${w.adminChargeInr})`
                                    : ' · 0% Fee'}
                                </p>
                                <p
                                  className={`text-[11px] font-extrabold uppercase ${
                                    w.status === 'approved'
                                      ? 'text-[#4ade80]'
                                      : w.status === 'rejected'
                                      ? 'text-[#ff7b8a]'
                                      : 'text-[#ffd45a]'
                                  }`}
                                >
                                  {w.status === 'approved' ? 'PAID' : w.status}
                                </p>
                              </div>
                            </div>

                            {isPending ? (
                              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-2 border-t border-white/10">
                                <input
                                  type="text"
                                  value={payoutRefById[w.id] ?? ''}
                                  onChange={(e) =>
                                    setPayoutRefById((prev) => ({
                                      ...prev,
                                      [w.id]: e.target.value,
                                    }))
                                  }
                                  placeholder="Payout UTR / IMPS Ref (optional)"
                                  className="stage-input sm:w-56 px-3 py-2 text-xs font-mono"
                                />
                                <input
                                  type="text"
                                  value={payoutNoteById[w.id] ?? ''}
                                  onChange={(e) =>
                                    setPayoutNoteById((prev) => ({
                                      ...prev,
                                      [w.id]: e.target.value,
                                    }))
                                  }
                                  placeholder="Note (or rejection reason)"
                                  className="stage-input flex-1 px-3 py-2 text-xs"
                                />
                                <div className="flex items-center gap-2 shrink-0">
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => handleApproveWithdrawal(w.id)}
                                    className="min-h-[38px] px-4 py-1.5 rounded-xl bg-[#1faa59] hover:bg-[#16914b] text-white text-xs font-extrabold inline-flex items-center gap-1.5 disabled:opacity-60"
                                  >
                                    <CheckCircle2 className="w-4 h-4" />
                                    {busy ? 'Processing...' : 'Mark Paid'}
                                  </button>
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => handleRejectWithdrawal(w.id)}
                                    className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[#e03144]/25 border border-[#e03144]/70 text-[#ff7b8a] hover:bg-[#e03144]/40 text-xs font-extrabold inline-flex items-center gap-1.5 disabled:opacity-50"
                                  >
                                    <XCircle className="w-4 h-4" />
                                    Reject &amp; Refund
                                  </button>
                                </div>
                              </div>
                            ) : (
                              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/10 text-[11px] font-mono text-[#b9c3ff]">
                                <span>
                                  {w.status === 'approved'
                                    ? `Paid by ${w.reviewedBy || 'Admin'}${
                                        w.payoutReference ? ` · Ref: ${w.payoutReference}` : ''
                                      }`
                                    : `Rejected & Refunded by ${w.reviewedBy || 'Admin'}`}
                                </span>
                                {w.adminNote && <span className="text-[#cbd5ff]">Note: {w.adminNote}</span>}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })()}
          </div>
        );
      })()}

      {tab === 'referrals' && refDraft && (
        <div className="space-y-4">
          {/* Metrics Strip */}
          <div className="stage-card p-5 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            <div className="stage-subcard p-3.5">
              <p className="text-[11px] text-[#b9c3ff]">Sponsor + Level Paid</p>
              <p className="font-mono text-xl font-black text-[#ffd45a] tabular-nums mt-0.5">
                ₹{(referralOverview?.metrics.totalReferralPaidInr ?? 0).toLocaleString('en-IN')}
              </p>
            </div>
            <div className="stage-subcard p-3.5">
              <p className="text-[11px] text-[#b9c3ff]">Team Income Share</p>
              <p className="font-mono text-xl font-black text-[#c084fc] tabular-nums mt-0.5">
                ₹{(referralOverview?.metrics.totalIncomeSharePaidInr ?? 0).toLocaleString('en-IN')}
              </p>
            </div>
            <div className="stage-subcard p-3.5">
              <p className="text-[11px] text-[#b9c3ff]">Rank Rewards Paid</p>
              <p className="font-mono text-xl font-black text-[#4ade80] tabular-nums mt-0.5">
                ₹{(referralOverview?.metrics.totalRankPaidInr ?? 0).toLocaleString('en-IN')}
              </p>
            </div>
            <div className="stage-subcard p-3.5">
              <p className="text-[11px] text-[#b9c3ff]">Student Coins Paid</p>
              <p className="font-mono text-xl font-black text-[#7dd3fc] tabular-nums mt-0.5">
                ₹{(referralOverview?.metrics.totalStudentRewardPaidInr ?? 0).toLocaleString('en-IN')}
              </p>
            </div>
            <div className="stage-subcard p-3.5">
              <p className="text-[11px] text-[#b9c3ff]">Pending Gift Claims</p>
              <p className="font-mono text-xl font-black text-[#f472b6] tabular-nums mt-0.5">
                {referralOverview?.metrics.pendingGiftClaimsCount ?? 0}
              </p>
            </div>
            <div className="stage-subcard p-3.5">
              <p className="text-[11px] text-[#b9c3ff]">Referred Members</p>
              <p className="font-mono text-xl font-black text-white tabular-nums mt-0.5">
                {referralOverview?.metrics.referredUsersCount ?? 0}
              </p>
              <p className="text-[10px] font-mono text-[#38bdf8] mt-0.5">
                SP {refDraft.sponsorEnabled ? `${refDraft.sponsorPercent}%` : 'OFF'} · {refDraft.maxLevels}L
              </p>
            </div>
          </div>

          {/* Commission Levels, Sponsor Income, Monthly Team Share & Rank Rewards Master Settings */}
          <form onSubmit={saveReferralConfig} className="stage-card p-5 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="stage-heading font-display text-base font-black inline-flex items-center gap-2">
                  <Gift className="w-4 h-4 text-[#ffd45a]" />
                  Full Referral, Sponsor &amp; Team Income Plan (Admin Controlled)
                </h2>
                <p className="text-xs text-[#b9c3ff]">
                  Control Sponsor Income %, Multi-Level Commission % (expandable up to 50 levels), and Monthly Team Earning Share % anytime.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3 text-xs">
                <label className="inline-flex items-center gap-2 cursor-pointer font-bold text-white">
                  <input
                    type="checkbox"
                    checked={refDraft.enabled}
                    onChange={(e) => setRefDraft({ ...refDraft, enabled: e.target.checked })}
                    className="accent-[#f5c542] w-4 h-4"
                  />
                  <span>Referral Income ON</span>
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer font-bold text-white">
                  <input
                    type="checkbox"
                    checked={refDraft.rankRewardsEnabled}
                    onChange={(e) =>
                      setRefDraft({ ...refDraft, rankRewardsEnabled: e.target.checked })
                    }
                    className="accent-[#4ade80] w-4 h-4"
                  />
                  <span>Auto Level Rewards ON</span>
                </label>
              </div>
            </div>

            {/* Direct Sponsor Income Control */}
            <div className="stage-subcard p-4 space-y-3 border-[#38bdf8]/40">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-xs sm:text-sm font-extrabold text-[#7dd3fc]">
                    1. Direct Sponsor Income (Paid to Immediate Referrer)
                  </h3>
                  <p className="text-[11px] text-[#b9c3ff]">
                    Awarded directly to the immediate sponsor alongside Level 1–{refDraft.maxLevels} commission whenever a referred user buys a package.
                  </p>
                </div>
                <label className="inline-flex items-center gap-2 cursor-pointer text-xs font-bold text-white">
                  <input
                    type="checkbox"
                    checked={refDraft.sponsorEnabled}
                    onChange={(e) =>
                      setRefDraft({ ...refDraft, sponsorEnabled: e.target.checked })
                    }
                    className="accent-[#38bdf8] w-4 h-4"
                  />
                  <span>Sponsor Income ON</span>
                </label>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-center">
                <div className="space-y-1">
                  <label className="block text-[11px] font-mono text-[#7dd3fc]">
                    Sponsor Income (%)
                  </label>
                  <input
                    type="number"
                    step="0.25"
                    min={0}
                    max={50}
                    value={refDraft.sponsorPercent}
                    onChange={(e) =>
                      setRefDraft({ ...refDraft, sponsorPercent: Number(e.target.value) })
                    }
                    className="stage-input w-full px-3 py-2 text-sm font-mono font-bold"
                  />
                </div>
                <div className="sm:col-span-2 text-xs text-[#cbd5ff]">
                  Default is <strong className="text-[#ffd45a]">5%</strong>. Example: On ₹100 payment, direct sponsor receives ₹
                  {refDraft.sponsorEnabled ? refDraft.sponsorPercent : 0} Sponsor Income + ₹
                  {refDraft.levelPercents[0] ?? 0} Level 1 Commission.
                </div>
              </div>
            </div>

            {/* Multi-Level Package Commission Control */}
            <div className="stage-subcard p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-bold text-[#ffd45a]">2. Level Income Max Levels:</span>
                  <button
                    type="button"
                    onClick={() => handleMaxLevelsChange(refDraft.maxLevels - 1)}
                    className="stage-btn min-w-[34px] min-h-[34px] px-2.5 text-sm font-black"
                  >
                    −
                  </button>
                  <input
                    type="number"
                    min={1}
                    max={50}
                    value={refDraft.maxLevels}
                    onChange={(e) => handleMaxLevelsChange(Number(e.target.value))}
                    className="stage-input w-16 px-2 py-1.5 text-center font-mono text-sm font-black"
                  />
                  <button
                    type="button"
                    onClick={() => handleMaxLevelsChange(refDraft.maxLevels + 1)}
                    className="stage-btn min-w-[34px] min-h-[34px] px-2.5 text-sm font-black"
                  >
                    +
                  </button>
                  <button
                    type="button"
                    onClick={() => handleMaxLevelsChange(refDraft.maxLevels + 1)}
                    className="stage-btn-gold min-h-[34px] px-3 py-1 text-xs font-bold inline-flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add Level {Math.min(50, refDraft.maxLevels + 1)}
                  </button>
                </div>
                <span className="text-xs font-mono text-[#4ade80] tabular-nums">
                  Sponsor + Levels Total:{' '}
                  {(
                    (refDraft.sponsorEnabled ? Number(refDraft.sponsorPercent || 0) : 0) +
                    refDraft.levelPercents
                      .slice(0, refDraft.maxLevels)
                      .reduce((s, v) => s + Number(v || 0), 0)
                  ).toFixed(2)}
                  % (Max 80%)
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                {refDraft.levelPercents.slice(0, refDraft.maxLevels).map((pct, idx) => (
                  <div key={idx} className="space-y-1">
                    <label className="block text-[11px] font-mono text-[#cbd5ff]">
                      Level {idx + 1} · {getReferralLevelTitle(idx + 1)} (%)
                    </label>
                    <input
                      type="number"
                      step="0.25"
                      min={0}
                      max={50}
                      value={pct}
                      onChange={(e) => {
                        const updated = [...refDraft.levelPercents];
                        updated[idx] = Number(e.target.value);
                        setRefDraft({ ...refDraft, levelPercents: updated });
                      }}
                      className="stage-input w-full px-3 py-2 text-sm font-mono font-bold"
                    />
                  </div>
                ))}
              </div>
            </div>

            {/* Income Plan 2: Team Monthly Income Share (6% x 3 Levels Default) */}
            <div className="stage-subcard p-4 space-y-3 border-[#c084fc]/45">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-xs sm:text-sm font-extrabold text-[#e9d5ff]">
                    3. Team Earning Share / Monthly Royalty Income (Income on Team Income)
                  </h3>
                  <p className="text-[11px] text-[#b9c3ff]">
                    When any member (User B) earns ₹100 in a month, these percentages distribute up B&apos;s upline chain (User A = Level 1, A&apos;s upline = Level 2, etc.).
                  </p>
                </div>
                <label className="inline-flex items-center gap-2 cursor-pointer text-xs font-bold text-white">
                  <input
                    type="checkbox"
                    checked={refDraft.incomeShareEnabled}
                    onChange={(e) =>
                      setRefDraft({ ...refDraft, incomeShareEnabled: e.target.checked })
                    }
                    className="accent-[#c084fc] w-4 h-4"
                  />
                  <span>Team Income Share ON</span>
                </label>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-bold text-[#e9d5ff]">Share Levels:</span>
                  <button
                    type="button"
                    onClick={() => handleIncomeShareLevelsChange(refDraft.incomeShareMaxLevels - 1)}
                    className="stage-btn min-w-[34px] min-h-[34px] px-2.5 text-sm font-black"
                  >
                    −
                  </button>
                  <input
                    type="number"
                    min={1}
                    max={50}
                    value={refDraft.incomeShareMaxLevels}
                    onChange={(e) => handleIncomeShareLevelsChange(Number(e.target.value))}
                    className="stage-input w-16 px-2 py-1.5 text-center font-mono text-sm font-black"
                  />
                  <button
                    type="button"
                    onClick={() => handleIncomeShareLevelsChange(refDraft.incomeShareMaxLevels + 1)}
                    className="stage-btn min-w-[34px] min-h-[34px] px-2.5 text-sm font-black"
                  >
                    +
                  </button>
                  <button
                    type="button"
                    onClick={() => handleIncomeShareLevelsChange(refDraft.incomeShareMaxLevels + 1)}
                    className="stage-btn min-h-[34px] px-3 py-1 text-xs font-bold inline-flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add Share Level {Math.min(50, refDraft.incomeShareMaxLevels + 1)}
                  </button>
                </div>
                <span className="text-xs font-mono text-[#e9d5ff] tabular-nums">
                  Total Share Distributed:{' '}
                  {(refDraft.incomeSharePercents || [])
                    .slice(0, refDraft.incomeShareMaxLevels)
                    .reduce((s, v) => s + Number(v || 0), 0)
                    .toFixed(2)}
                  % (Max 80%)
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                {(refDraft.incomeSharePercents || [])
                  .slice(0, refDraft.incomeShareMaxLevels)
                  .map((pct, idx) => (
                    <div key={idx} className="space-y-1">
                      <label className="block text-[11px] font-mono text-[#e9d5ff]">
                        Share Level {idx + 1} (%)
                      </label>
                      <input
                        type="number"
                        step="0.25"
                        min={0}
                        max={50}
                        value={pct}
                        onChange={(e) => {
                          const updated = [...refDraft.incomeSharePercents];
                          updated[idx] = Number(e.target.value);
                          setRefDraft({ ...refDraft, incomeSharePercents: updated });
                        }}
                        className="stage-input w-full px-3 py-2 text-sm font-mono font-bold"
                      />
                    </div>
                  ))}
              </div>
            </div>

            {/* Level & Rank Milestone Rewards Editor */}
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="stage-heading font-display text-sm font-black inline-flex items-center gap-1.5">
                    <Award className="w-4 h-4 text-[#ffd45a]" />
                    Level &amp; Rank Milestone Rewards
                  </h3>
                  <p className="text-[11px] text-[#b9c3ff]">
                    Add automatic bonus rewards unlocked as members grow their team level, directs, and paid volume.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setRefDraft({
                      ...refDraft,
                      rankTiers: [
                        ...refDraft.rankTiers,
                        {
                          id: `rank_${Date.now().toString(36)}`,
                          title: `Level ${refDraft.rankTiers.length + 1} Reward`,
                          minDirects: 5,
                          minTeamSize: 20,
                          minPaidVolumeInr: 1000,
                          rewardInr: 500,
                          badge: 'Gold',
                          enabled: true,
                        },
                      ],
                    })
                  }
                  className="stage-btn-gold min-h-[38px] px-3.5 py-1.5 text-xs font-bold inline-flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add Level Reward
                </button>
              </div>

              <div className="space-y-2.5">
                {refDraft.rankTiers.map((tier, idx) => (
                  <div
                    key={tier.id}
                    className="stage-subcard p-3.5 grid grid-cols-2 sm:grid-cols-6 gap-2 items-end"
                  >
                    <div className="col-span-2 sm:col-span-1">
                      <label className="block text-[10px] font-mono text-[#b9c3ff] mb-1">Title</label>
                      <input
                        type="text"
                        value={tier.title}
                        onChange={(e) => {
                          const next = [...refDraft.rankTiers];
                          next[idx] = { ...tier, title: e.target.value };
                          setRefDraft({ ...refDraft, rankTiers: next });
                        }}
                        className="stage-input w-full px-2.5 py-1.5 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-mono text-[#b9c3ff] mb-1">
                        Min Directs
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={tier.minDirects}
                        onChange={(e) => {
                          const next = [...refDraft.rankTiers];
                          next[idx] = { ...tier, minDirects: Number(e.target.value) };
                          setRefDraft({ ...refDraft, rankTiers: next });
                        }}
                        className="stage-input w-full px-2.5 py-1.5 text-xs font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-mono text-[#b9c3ff] mb-1">
                        Min Team
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={tier.minTeamSize}
                        onChange={(e) => {
                          const next = [...refDraft.rankTiers];
                          next[idx] = { ...tier, minTeamSize: Number(e.target.value) };
                          setRefDraft({ ...refDraft, rankTiers: next });
                        }}
                        className="stage-input w-full px-2.5 py-1.5 text-xs font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-mono text-[#b9c3ff] mb-1">
                        Team Vol ₹
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={tier.minPaidVolumeInr}
                        onChange={(e) => {
                          const next = [...refDraft.rankTiers];
                          next[idx] = { ...tier, minPaidVolumeInr: Number(e.target.value) };
                          setRefDraft({ ...refDraft, rankTiers: next });
                        }}
                        className="stage-input w-full px-2.5 py-1.5 text-xs font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-mono text-[#ffd45a] mb-1">
                        Reward ₹
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={tier.rewardInr}
                        onChange={(e) => {
                          const next = [...refDraft.rankTiers];
                          next[idx] = { ...tier, rewardInr: Number(e.target.value) };
                          setRefDraft({ ...refDraft, rankTiers: next });
                        }}
                        className="stage-input w-full px-2.5 py-1.5 text-xs font-mono font-bold"
                      />
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <label className="inline-flex items-center gap-1.5 text-[11px] font-bold text-white cursor-pointer">
                        <input
                          type="checkbox"
                          checked={tier.enabled}
                          onChange={(e) => {
                            const next = [...refDraft.rankTiers];
                            next[idx] = { ...tier, enabled: e.target.checked };
                            setRefDraft({ ...refDraft, rankTiers: next });
                          }}
                          className="accent-[#4ade80]"
                        />
                        <span>Active</span>
                      </label>
                      <button
                        type="button"
                        aria-label="Remove rank tier"
                        onClick={() => {
                          const next = refDraft.rankTiers.filter((_, i) => i !== idx);
                          setRefDraft({ ...refDraft, rankTiers: next });
                        }}
                        className="min-w-[34px] min-h-[34px] flex items-center justify-center rounded-lg bg-[#e03144]/20 border border-[#e03144]/50 text-[#ff7b8a]"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* 4. Student Referral Rewards (₹30 / ₹50 Package Tier) */}
            <div className="stage-subcard p-4 space-y-3 border-[#4ade80]/40">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-xs sm:text-sm font-extrabold text-[#4ade80] inline-flex items-center gap-1.5">
                    <Sparkles className="w-4 h-4" />
                    4. Student Referral Rewards (₹30 / ₹50 Packages → Reward &amp; Bonus Wallet)
                  </h3>
                  <p className="text-[11px] text-[#b9c3ff]">
                    Students on ₹30 or ₹50 packages unlock a Student Referral Link and earn fixed Reward Coins (usable for Contest Re-Entry &amp; Student Gifts only — withdrawal stays locked until ₹100 Official Associate upgrade).
                  </p>
                </div>
                <label className="inline-flex items-center gap-2 cursor-pointer text-xs font-bold text-white">
                  <input
                    type="checkbox"
                    checked={refDraft.studentReferralEnabled}
                    onChange={(e) =>
                      setRefDraft({ ...refDraft, studentReferralEnabled: e.target.checked })
                    }
                    className="accent-[#4ade80] w-4 h-4"
                  />
                  <span>Student Referrals ON</span>
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <label className="block text-[11px] font-mono text-[#7dd3fc]">
                    Friend joins ₹30 Package → Coins (₹)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={500}
                    step="1"
                    value={refDraft.studentRewardPkg30Inr}
                    onChange={(e) =>
                      setRefDraft({ ...refDraft, studentRewardPkg30Inr: Number(e.target.value) })
                    }
                    className="stage-input w-full px-3 py-2 text-sm font-mono font-bold"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-[11px] font-mono text-[#7dd3fc]">
                    Friend joins ₹50 Package → Coins (₹)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={500}
                    step="1"
                    value={refDraft.studentRewardPkg50Inr}
                    onChange={(e) =>
                      setRefDraft({ ...refDraft, studentRewardPkg50Inr: Number(e.target.value) })
                    }
                    className="stage-input w-full px-3 py-2 text-sm font-mono font-bold"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-[11px] font-mono text-[#ffd45a]">
                    Friend joins ₹100 Package → Coins (₹)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={500}
                    step="1"
                    value={refDraft.studentRewardPkg100Inr}
                    onChange={(e) =>
                      setRefDraft({ ...refDraft, studentRewardPkg100Inr: Number(e.target.value) })
                    }
                    className="stage-input w-full px-3 py-2 text-sm font-mono font-bold"
                  />
                </div>
              </div>
            </div>

            {/* 5. Student Gift Catalog Manager (Full Admin Control) */}
            <div className="stage-subcard p-4 space-y-3 border-[#f5c542]/45">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-xs sm:text-sm font-extrabold text-[#ffd45a] inline-flex items-center gap-1.5">
                    <Package className="w-4 h-4" />
                    5. Student Gift Store Catalog (Claimable via Reward &amp; Bonus Coins)
                  </h3>
                  <p className="text-[11px] text-[#b9c3ff]">
                    Add, edit, disable, or change coin prices of gifts anytime. Remember to click Save Complete Plan below after editing.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <label className="inline-flex items-center gap-2 cursor-pointer text-xs font-bold text-white">
                    <input
                      type="checkbox"
                      checked={refDraft.studentGiftsEnabled}
                      onChange={(e) =>
                        setRefDraft({ ...refDraft, studentGiftsEnabled: e.target.checked })
                      }
                      className="accent-[#ffd45a] w-4 h-4"
                    />
                    <span>Gift Store ON</span>
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      setRefDraft({
                        ...refDraft,
                        studentGiftCatalog: [
                          ...(refDraft.studentGiftCatalog || []),
                          {
                            id: `gift_${Date.now().toString(36)}`,
                            title: 'New Student Reward Gift',
                            description: 'Study voucher or physical educational reward',
                            costInr: 100,
                            badge: 'Popular',
                            enabled: true,
                          },
                        ],
                      })
                    }
                    className="stage-btn-gold min-h-[36px] px-3.5 py-1.5 text-xs font-bold inline-flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add Gift
                  </button>
                </div>
              </div>

              <div className="space-y-2.5">
                {(refDraft.studentGiftCatalog || []).map((gift, idx) => (
                  <div
                    key={gift.id}
                    className="p-3 rounded-xl bg-black/25 border border-white/10 grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end"
                  >
                    <div className="sm:col-span-3">
                      <label className="block text-[10px] font-mono text-[#b9c3ff] mb-1">
                        Gift Title
                      </label>
                      <input
                        type="text"
                        value={gift.title}
                        onChange={(e) => {
                          const next = [...refDraft.studentGiftCatalog];
                          next[idx] = { ...gift, title: e.target.value };
                          setRefDraft({ ...refDraft, studentGiftCatalog: next });
                        }}
                        className="stage-input w-full px-2.5 py-1.5 text-xs font-bold"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-[10px] font-mono text-[#b9c3ff] mb-1">
                        Badge
                      </label>
                      <input
                        type="text"
                        value={gift.badge}
                        onChange={(e) => {
                          const next = [...refDraft.studentGiftCatalog];
                          next[idx] = { ...gift, badge: e.target.value };
                          setRefDraft({ ...refDraft, studentGiftCatalog: next });
                        }}
                        className="stage-input w-full px-2.5 py-1.5 text-xs"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-[10px] font-mono text-[#ffd45a] mb-1">
                        Coins Cost ₹
                      </label>
                      <input
                        type="number"
                        min={1}
                        step="1"
                        value={gift.costInr}
                        onChange={(e) => {
                          const next = [...refDraft.studentGiftCatalog];
                          next[idx] = { ...gift, costInr: Number(e.target.value) };
                          setRefDraft({ ...refDraft, studentGiftCatalog: next });
                        }}
                        className="stage-input w-full px-2.5 py-1.5 text-xs font-mono font-bold"
                      />
                    </div>
                    <div className="sm:col-span-3">
                      <label className="block text-[10px] font-mono text-[#b9c3ff] mb-1">
                        Description
                      </label>
                      <input
                        type="text"
                        value={gift.description}
                        onChange={(e) => {
                          const next = [...refDraft.studentGiftCatalog];
                          next[idx] = { ...gift, description: e.target.value };
                          setRefDraft({ ...refDraft, studentGiftCatalog: next });
                        }}
                        className="stage-input w-full px-2.5 py-1.5 text-xs"
                      />
                    </div>
                    <div className="sm:col-span-2 flex items-center justify-between gap-2">
                      <label className="inline-flex items-center gap-1.5 text-[11px] font-bold text-white cursor-pointer">
                        <input
                          type="checkbox"
                          checked={gift.enabled}
                          onChange={(e) => {
                            const next = [...refDraft.studentGiftCatalog];
                            next[idx] = { ...gift, enabled: e.target.checked };
                            setRefDraft({ ...refDraft, studentGiftCatalog: next });
                          }}
                          className="accent-[#4ade80]"
                        />
                        <span>Active</span>
                      </label>
                      <button
                        type="button"
                        aria-label="Remove gift item"
                        onClick={() => {
                          const next = refDraft.studentGiftCatalog.filter((_, i) => i !== idx);
                          setRefDraft({ ...refDraft, studentGiftCatalog: next });
                        }}
                        className="min-w-[34px] min-h-[34px] flex items-center justify-center rounded-lg bg-[#e03144]/20 border border-[#e03144]/50 text-[#ff7b8a]"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* 6. Wallet Withdrawal Limits & Admin Charge (%) */}
            <div className="stage-subcard p-4 space-y-3 border-[#38bdf8]/45">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-xs sm:text-sm font-extrabold text-[#7dd3fc]">
                    6. Wallet Withdrawal Rules, Limits &amp; Admin Charge (%)
                  </h3>
                  <p className="text-[11px] text-[#b9c3ff]">
                    Set minimum/maximum withdrawal amounts and optional admin processing fee (%). Users see exact rules and net payout before submitting.
                  </p>
                </div>
                <label className="inline-flex items-center gap-2 cursor-pointer text-xs font-bold text-white">
                  <input
                    type="checkbox"
                    checked={refDraft.withdrawalsEnabled !== false}
                    onChange={(e) =>
                      setRefDraft({ ...refDraft, withdrawalsEnabled: e.target.checked })
                    }
                    className="accent-[#4ade80] w-4 h-4"
                  />
                  <span>Withdrawals Enabled</span>
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <label className="block text-[11px] font-mono text-[#ffd45a]">
                    Minimum Withdrawal (₹)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={100000}
                    step="1"
                    value={refDraft.minWithdrawalInr ?? 50}
                    onChange={(e) =>
                      setRefDraft({ ...refDraft, minWithdrawalInr: Number(e.target.value) })
                    }
                    className="stage-input w-full px-3 py-2 text-sm font-mono font-bold tabular-nums"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-[11px] font-mono text-[#7dd3fc]">
                    Maximum Withdrawal (₹)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={500000}
                    step="1"
                    value={refDraft.maxWithdrawalInr ?? 50000}
                    onChange={(e) =>
                      setRefDraft({ ...refDraft, maxWithdrawalInr: Number(e.target.value) })
                    }
                    className="stage-input w-full px-3 py-2 text-sm font-mono font-bold tabular-nums"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-[11px] font-mono text-[#4ade80]">
                    Admin Charge / Fee (%)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={50}
                    step="0.5"
                    value={refDraft.withdrawalChargePercent ?? 0}
                    onChange={(e) =>
                      setRefDraft({ ...refDraft, withdrawalChargePercent: Number(e.target.value) })
                    }
                    className="stage-input w-full px-3 py-2 text-sm font-mono font-bold tabular-nums"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="block text-[11px] font-mono text-[#b9c3ff]">
                  User Withdrawal Notice / Rule (optional — shown inside User Wallet)
                </label>
                <input
                  type="text"
                  maxLength={240}
                  value={refDraft.withdrawalNote ?? ''}
                  onChange={(e) =>
                    setRefDraft({ ...refDraft, withdrawalNote: e.target.value })
                  }
                  placeholder="e.g. Payouts processed within 24 hours to verified UPI or Bank account."
                  className="stage-input w-full px-3 py-2 text-xs"
                />
              </div>

              <div className="rounded-xl bg-black/25 border border-white/10 px-3 py-2 text-[11px] font-mono text-[#dbeafe] tabular-nums">
                Preview on ₹100 withdrawal: Admin Charge ({refDraft.withdrawalChargePercent ?? 0}%) = ₹
                {(((refDraft.withdrawalChargePercent ?? 0) * 100) / 100).toFixed(2)} · User Receives Net = ₹
                {(100 - ((refDraft.withdrawalChargePercent ?? 0) * 100) / 100).toFixed(2)}
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={refSaving}
                className="stage-btn-gold min-h-[44px] px-6 py-2.5 text-xs font-black disabled:opacity-60"
              >
                {refSaving ? 'Saving Plan...' : 'Save Complete Referral, Withdrawal & Gift Plan'}
              </button>
            </div>
          </form>

          {/* Monthly Team Income Share Catch-Up Settlement */}
          <div className="stage-card p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="stage-heading font-display text-sm font-black">
                Monthly Team Income Share Settlement / Catch-Up (IST)
              </h3>
              <p className="text-xs text-[#b9c3ff]">
                Team Income Share credits automatically in real time as members earn. Use this anytime to scan and settle any unshared earnings for a month (idempotent — zero duplicates).
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <input
                type="month"
                value={incomeShareMonth}
                onChange={(e) => setIncomeShareMonth(e.target.value)}
                aria-label="Settlement month"
                className="stage-input px-3 py-2 text-xs font-mono"
              />
              <button
                type="button"
                disabled={settlingIncomeShare}
                onClick={() => void handleSettleIncomeShare()}
                className="stage-btn min-h-[40px] px-4 py-2 text-xs font-bold disabled:opacity-60"
              >
                {settlingIncomeShare ? 'Settling...' : 'Run Monthly Settlement'}
              </button>
            </div>
          </div>

          {/* Manual Level / Rank Reward / Wallet Adjustment */}
          {referralOverview && referralOverview.leaders.length > 0 && (
            <form onSubmit={submitManualReward} className="stage-card p-5 space-y-3">
              <h3 className="stage-heading font-display text-sm font-black">
                Grant Direct Level Reward / Wallet Bonus
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-5 gap-2.5">
                <select
                  value={manualUserId}
                  onChange={(e) => setManualUserId(e.target.value)}
                  className="stage-input sm:col-span-2 px-3 py-2 text-xs"
                >
                  {referralOverview.leaders.map((l) => (
                    <option key={l.userId} value={l.userId}>
                      {l.name} ({l.referralCode}) · ₹{l.walletBalanceInr}
                    </option>
                  ))}
                </select>
                <select
                  value={manualType}
                  onChange={(e) =>
                    setManualType(e.target.value as 'rank_reward' | 'admin_adjustment')
                  }
                  className="stage-input px-3 py-2 text-xs"
                >
                  <option value="rank_reward">Rank Bonus</option>
                  <option value="admin_adjustment">Wallet Adjustment</option>
                </select>
                <input
                  type="number"
                  required
                  value={manualAmount}
                  onChange={(e) => setManualAmount(Number(e.target.value))}
                  placeholder="Amount ₹"
                  className="stage-input px-3 py-2 text-xs font-mono"
                />
                <input
                  type="text"
                  value={manualRankTitle}
                  onChange={(e) => setManualRankTitle(e.target.value)}
                  placeholder="Rank Title (Optional)"
                  className="stage-input px-3 py-2 text-xs"
                />
              </div>
              <div className="flex flex-wrap items-center gap-2.5">
                <input
                  type="text"
                  required
                  value={manualNote}
                  onChange={(e) => setManualNote(e.target.value)}
                  placeholder="Reason / Note (e.g. Monthly Top Leader Rank Bonus)"
                  className="stage-input flex-1 min-w-[200px] px-3 py-2 text-xs"
                />
                <button type="submit" className="stage-btn-gold min-h-[40px] px-4 py-2 text-xs">
                  Apply to Wallet
                </button>
              </div>
            </form>
          )}

          {/* Student Gift Claims Queue */}
          {referralOverview && (() => {
            const allClaims = referralOverview.giftClaims || [];
            const filteredClaims =
              giftClaimFilter === 'all'
                ? allClaims
                : allClaims.filter((c) => c.status === giftClaimFilter);
            const pendingCount = allClaims.filter((c) => c.status === 'pending').length;

            return (
              <div className="stage-card p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="stage-heading font-display text-sm font-black inline-flex items-center gap-2">
                      <Truck className="w-4 h-4 text-[#ffd45a]" />
                      Student Gift Claims Queue ({pendingCount} Pending)
                    </h3>
                    <p className="text-[11px] text-[#b9c3ff]">
                      Approve &amp; enter courier/voucher tracking reference, or Reject to automatically refund Reward Coins back to the student&apos;s Bonus Wallet.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                    {(
                      [
                        { id: 'all', label: `All (${allClaims.length})` },
                        { id: 'pending', label: `Pending (${pendingCount})` },
                        {
                          id: 'approved',
                          label: `Dispatched (${allClaims.filter((c) => c.status === 'approved').length})`,
                        },
                        {
                          id: 'rejected',
                          label: `Rejected (${allClaims.filter((c) => c.status === 'rejected').length})`,
                        },
                      ] as const
                    ).map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setGiftClaimFilter(f.id)}
                        className={`px-3 py-1.5 rounded-full font-bold border ${
                          giftClaimFilter === f.id
                            ? 'stage-btn-gold'
                            : 'bg-white/10 border-white/15 text-white'
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                </div>

                {filteredClaims.length === 0 ? (
                  <p className="py-6 text-center text-xs text-[#b9c3ff]">
                    No student gift claim requests in this filter.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {filteredClaims.map((g) => {
                      const busy = processingGiftClaimId === g.id;
                      const isPending = g.status === 'pending';
                      return (
                        <div key={g.id} className="stage-subcard p-4 space-y-3">
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div className="min-w-0 space-y-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <p className="text-sm font-black text-[#ffd45a]">
                                  {g.giftTitle}
                                </p>
                                <span className="text-xs font-bold text-white">
                                  · {g.userName}
                                </span>
                                <span className="text-[11px] font-mono text-[#b9c3ff]">
                                  ({g.userEmail})
                                </span>
                              </div>
                              <p className="text-xs text-[#cbd5ff]">
                                Recipient: <strong className="text-white">{g.recipientName}</strong> · Phone:{' '}
                                <span className="font-mono text-[#7dd3fc]">{g.phone}</span>
                              </p>
                              <p className="text-xs text-[#b9c3ff] break-words">
                                Address / Delivery Note: {g.deliveryAddress}
                              </p>
                              <p className="text-[11px] font-mono text-[#94a3b8]">
                                Requested {new Date(g.createdAt).toLocaleString()}
                              </p>
                            </div>

                            <div className="text-right font-mono tabular-nums shrink-0">
                              <p className="text-lg font-black text-[#4ade80]">
                                ₹{g.costInr.toLocaleString('en-IN')} Coins
                              </p>
                              <p
                                className={`text-[11px] font-extrabold uppercase ${
                                  g.status === 'approved'
                                    ? 'text-[#4ade80]'
                                    : g.status === 'rejected'
                                    ? 'text-[#ff7b8a]'
                                    : 'text-[#ffd45a]'
                                }`}
                              >
                                {g.status === 'approved' ? 'DISPATCHED' : g.status}
                              </p>
                            </div>
                          </div>

                          {isPending ? (
                            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-2 border-t border-white/10">
                              <input
                                type="text"
                                value={giftDispatchRefById[g.id] ?? ''}
                                onChange={(e) =>
                                  setGiftDispatchRefById((prev) => ({
                                    ...prev,
                                    [g.id]: e.target.value,
                                  }))
                                }
                                placeholder="Courier AWB / Voucher Code (optional)"
                                className="stage-input sm:w-60 px-3 py-2 text-xs font-mono"
                              />
                              <input
                                type="text"
                                value={giftNoteById[g.id] ?? ''}
                                onChange={(e) =>
                                  setGiftNoteById((prev) => ({
                                    ...prev,
                                    [g.id]: e.target.value,
                                  }))
                                }
                                placeholder="Admin note (or rejection reason)"
                                className="stage-input flex-1 px-3 py-2 text-xs"
                              />
                              <div className="flex items-center gap-2 shrink-0">
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => handleApproveGiftClaim(g.id)}
                                  className="min-h-[38px] px-4 py-1.5 rounded-xl bg-[#1faa59] hover:bg-[#16914b] text-white text-xs font-extrabold inline-flex items-center gap-1.5 disabled:opacity-60"
                                >
                                  <CheckCircle2 className="w-4 h-4" />
                                  {busy ? 'Processing...' : 'Approve & Dispatch'}
                                </button>
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => handleRejectGiftClaim(g.id)}
                                  className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[#e03144]/25 border border-[#e03144]/70 text-[#ff7b8a] hover:bg-[#e03144]/40 text-xs font-extrabold inline-flex items-center gap-1.5 disabled:opacity-50"
                                >
                                  <XCircle className="w-4 h-4" />
                                  Reject &amp; Refund Coins
                                </button>
                              </div>
                            </div>
                          ) : (
                            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/10 text-[11px] font-mono text-[#b9c3ff]">
                              <span>
                                {g.status === 'approved'
                                  ? `Dispatched by ${g.reviewedBy || 'Admin'}${
                                      g.dispatchRef ? ` · Ref: ${g.dispatchRef}` : ''
                                    }`
                                  : `Rejected & Coins Refunded by ${g.reviewedBy || 'Admin'}`}
                              </span>
                              {g.adminNote && <span className="text-[#cbd5ff]">Note: {g.adminNote}</span>}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })()}

          {/* Top Team Leaders & Commission Ledger */}
          {referralOverview && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="stage-card p-5 space-y-3">
                <h3 className="stage-heading font-display text-sm font-black">
                  Team Leaders &amp; Tier Status ({referralOverview.leaders.length})
                </h3>
                <div className="space-y-2 max-h-80 overflow-y-auto">
                  {referralOverview.leaders.map((l) => (
                    <div
                      key={l.userId}
                      className="stage-subcard p-3 flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <p className="font-bold text-white truncate">
                            {l.name}{' '}
                            <span className="font-mono text-[#ffd45a]">({l.referralCode})</span>
                          </p>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase ${
                              l.accountTier === 'associate'
                                ? 'bg-[#f5c542]/20 text-[#ffd45a] border border-[#f5c542]/50'
                                : l.accountTier === 'student'
                                ? 'bg-[#38bdf8]/20 text-[#7dd3fc] border border-[#38bdf8]/40'
                                : 'bg-white/10 text-[#94a3b8] border border-white/15'
                            }`}
                          >
                            {l.accountTier === 'associate'
                              ? 'Associate (₹100)'
                              : l.accountTier === 'student'
                              ? 'Student (₹30/50)'
                              : 'Free'}
                          </span>
                        </div>
                        <p className="text-[11px] text-[#b9c3ff] truncate mt-0.5">
                          {l.currentRankTitle} · Directs {l.directs} · Team {l.teamSize} · Vol ₹
                          {l.teamPaidInr}
                        </p>
                      </div>
                      <div className="text-right font-mono shrink-0 tabular-nums">
                        <p className="font-black text-[#4ade80]">Cash ₹{l.walletBalanceInr}</p>
                        <p className="text-[10px] text-[#7dd3fc]">Coins ₹{l.bonusBalanceInr}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="stage-card p-5 space-y-3">
                <h3 className="stage-heading font-display text-sm font-black">
                  Recent Commission, Student Reward &amp; Gift Ledger
                </h3>
                {referralOverview.ledger.length === 0 ? (
                  <p className="text-xs text-[#b9c3ff] py-4">No commissions distributed yet.</p>
                ) : (
                  <div className="space-y-2 max-h-80 overflow-y-auto">
                    {referralOverview.ledger.map((row) => (
                      <div
                        key={row.id}
                        className="stage-subcard p-3 flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="font-bold text-white truncate">
                            {row.beneficiaryName} ·{' '}
                            {row.entryType === 'student_referral_reward'
                              ? 'Student Referral Coins'
                              : row.entryType === 'gift_claim'
                              ? 'Student Gift Claim'
                              : row.entryType === 'gift_refund'
                              ? 'Gift Claim Refunded'
                              : row.entryType === 'sponsor_income'
                              ? `Sponsor Income (${row.percent}%)`
                              : row.entryType === 'income_override'
                              ? `Team Income Share L${row.level} (${row.percent}%)`
                              : row.entryType === 'rank_reward'
                              ? `Rank ${row.rankTitle}`
                              : row.entryType === 'admin_adjustment'
                              ? 'Admin Adj'
                              : row.entryType === 'withdrawal_request'
                              ? 'Withdrawal Requested'
                              : row.entryType === 'withdrawal_refund'
                              ? 'Withdrawal Refunded'
                              : `${getReferralLevelTitle(row.level)} (${row.percent}%)`}
                          </p>
                          <p className="text-[11px] text-[#b9c3ff] truncate">{row.note}</p>
                        </div>
                        <span
                          className={`font-mono font-black shrink-0 tabular-nums ${
                            row.amountInr >= 0 ? 'text-[#4ade80]' : 'text-[#ff7b8a]'
                          }`}
                        >
                          {row.amountInr >= 0 ? '+' : ''}₹{row.amountInr.toFixed(2)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {tab === 'reports' && (
        <div className="space-y-4">
          {/* Filters & Quick Export Header */}
          <div className="stage-card p-5 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="stage-heading font-display text-lg font-black inline-flex items-center gap-2">
                  <FileSpreadsheet className="w-5 h-5 text-[#ffd45a]" />
                  Daily Transaction &amp; Contest Join Report (IST)
                </h2>
                <p className="text-xs text-[#b9c3ff] mt-0.5">
                  Track date-wise user entries and revenue across ₹30, ₹50, and ₹100 contests, filter records, and export Excel/CSV reports.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={!reportData || reportData.dailyRows.length === 0}
                  onClick={downloadDailySummaryCsv}
                  className="stage-btn-gold min-h-[40px] px-4 py-2 text-xs font-black inline-flex items-center gap-1.5 disabled:opacity-50"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Date-Wise Summary CSV</span>
                </button>
                <button
                  type="button"
                  disabled={!reportData || reportData.transactions.length === 0}
                  onClick={() => downloadDetailedTransactionsCsv()}
                  className="min-h-[40px] px-4 py-2 rounded-full bg-gradient-to-b from-[#22c55e] to-[#15803d] border border-[#86efac] text-white text-xs font-black inline-flex items-center gap-1.5 hover:brightness-105 disabled:opacity-50"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>All Transactions CSV</span>
                </button>
              </div>
            </div>

            {/* Quick Date Presets */}
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-mono text-[#ffd45a] inline-flex items-center gap-1 mr-1">
                <Calendar className="w-3.5 h-3.5" />
                Quick Range:
              </span>
              {(
                [
                  { id: 'today', label: 'Today' },
                  { id: 'yesterday', label: 'Yesterday' },
                  { id: '7d', label: 'Last 7 Days' },
                  { id: '30d', label: 'Last 30 Days' },
                  { id: 'all', label: 'All Time' },
                ] as const
              ).map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => applyReportPreset(p.id)}
                  className="px-3 py-1 rounded-full bg-white/10 hover:bg-white/20 border border-white/15 text-[11px] font-bold text-white"
                >
                  {p.label}
                </button>
              ))}
            </div>

            {/* Custom Date & Package Filters */}
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
              <div>
                <label className="block text-[10px] font-mono text-[#b9c3ff] mb-1">From Date</label>
                <input
                  type="date"
                  value={reportFrom}
                  onChange={(e) => setReportFrom(e.target.value)}
                  className="stage-input w-full px-2.5 py-2 text-xs font-mono"
                />
              </div>
              <div>
                <label className="block text-[10px] font-mono text-[#b9c3ff] mb-1">To Date</label>
                <input
                  type="date"
                  value={reportTo}
                  onChange={(e) => setReportTo(e.target.value)}
                  className="stage-input w-full px-2.5 py-2 text-xs font-mono"
                />
              </div>
              <div>
                <label className="block text-[10px] font-mono text-[#b9c3ff] mb-1">Contest Package</label>
                <select
                  value={reportPkg}
                  onChange={(e) => setReportPkg(e.target.value as 'all' | '30' | '50' | '100')}
                  className="stage-input w-full px-2.5 py-2 text-xs"
                >
                  <option value="all">All (₹30, ₹50, ₹100)</option>
                  <option value="30">₹30 Silver Package</option>
                  <option value="50">₹50 Gold Package</option>
                  <option value="100">₹100 Diamond Package</option>
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-mono text-[#b9c3ff] mb-1">Payment Status</label>
                <select
                  value={reportStatus}
                  onChange={(e) =>
                    setReportStatus(e.target.value as 'paid' | 'all' | 'pending_approval' | 'rejected')
                  }
                  className="stage-input w-full px-2.5 py-2 text-xs"
                >
                  <option value="paid">Approved / Paid Only</option>
                  <option value="all">All Statuses</option>
                  <option value="pending_approval">Pending Approval</option>
                  <option value="rejected">Rejected</option>
                </select>
              </div>
              <div className="flex items-end">
                <label className="w-full min-h-[36px] px-3 py-2 rounded-xl bg-white/5 border border-white/15 flex items-center gap-2 text-xs text-white cursor-pointer">
                  <input
                    type="checkbox"
                    checked={reportIncludeFree}
                    onChange={(e) => setReportIncludeFree(e.target.checked)}
                    className="accent-[#4ade80]"
                  />
                  <span>Include ₹0 Free Test</span>
                </label>
              </div>
            </div>
          </div>

          {/* Package-Wise Totals Cards (₹30, ₹50, ₹100) */}
          {reportData && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                {reportData.summaryByPackage.map((pkg) => (
                  <div key={pkg.packageFeeInr} className="stage-card p-4 space-y-1.5">
                    <p className="text-xs font-mono font-bold text-[#ffd45a]">{pkg.label}</p>
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="font-mono text-2xl font-black text-white tabular-nums">
                        {pkg.totalEntries}
                      </span>
                      <span className="text-[11px] font-mono text-[#7dd3fc] tabular-nums">
                        {pkg.uniqueUsers} Users
                      </span>
                    </div>
                    <div className="text-[11px] font-mono text-[#cbd5ff] flex items-center justify-between pt-1 border-t border-white/10 tabular-nums">
                      <span>
                        Paid: <strong className="text-[#4ade80]">{pkg.paidEntries}</strong>
                        {pkg.freeTestEntries > 0 ? ` · Free: ${pkg.freeTestEntries}` : ''}
                      </span>
                      <span className="text-[#4ade80] font-black">
                        ₹{pkg.totalAmountInr.toLocaleString('en-IN')}
                      </span>
                    </div>
                  </div>
                ))}

                <div className="stage-card p-4 space-y-1.5 border-[#4ade80]/50">
                  <p className="text-xs font-mono font-bold text-[#4ade80]">GRAND TOTAL</p>
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="font-mono text-2xl font-black text-[#ffd45a] tabular-nums">
                      ₹{reportData.totals.totalRevenueInr.toLocaleString('en-IN')}
                    </span>
                    <span className="text-[11px] font-mono text-[#cbd5ff] tabular-nums">
                      {reportData.totals.totalUniqueUsers} Users
                    </span>
                  </div>
                  <div className="text-[11px] font-mono text-[#cbd5ff] pt-1 border-t border-white/10 tabular-nums">
                    Paid: <strong className="text-white">{reportData.totals.totalPaidEntries}</strong> · Free:{' '}
                    {reportData.totals.totalFreeTestEntries} · Total: {reportData.totals.totalTransactions}
                  </div>
                </div>
              </div>

              {/* Date-Wise Breakdown Table */}
              <div className="stage-card p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="stage-heading font-display text-base font-black">
                    Date-Wise Join Summary ({reportData.dailyRows.length} Days)
                  </h3>
                  {reportLoading && (
                    <span className="text-xs font-mono text-[#ffd45a]">Refreshing...</span>
                  )}
                </div>

                {reportData.dailyRows.length === 0 ? (
                  <p className="py-8 text-center text-xs text-[#b9c3ff]">
                    No transactions found for the selected date range and filters.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs font-mono tabular-nums border-collapse">
                      <thead>
                        <tr className="border-b border-white/15 text-[#ffd45a]">
                          <th className="py-2 pr-3">Date (IST)</th>
                          <th className="py-2 px-2">₹30 Joined</th>
                          <th className="py-2 px-2">₹50 Joined</th>
                          <th className="py-2 px-2">₹100 Joined</th>
                          <th className="py-2 px-2">Total Joined</th>
                          <th className="py-2 px-2">Revenue (₹)</th>
                          <th className="py-2 pl-2 text-right">Export</th>
                        </tr>
                      </thead>
                      <tbody>
                        {reportData.dailyRows.map((d) => (
                          <tr key={d.date} className="border-b border-white/10 hover:bg-white/5">
                            <td className="py-2.5 pr-3 font-bold text-white whitespace-nowrap">{d.date}</td>
                            <td className="py-2.5 px-2 whitespace-nowrap">
                              <span className="text-white font-bold">{d.pkg30Paid + d.pkg30Free}</span>
                              {d.pkg30Free > 0 && (
                                <span className="text-[10px] text-[#94a3b8]"> ({d.pkg30Paid}P/{d.pkg30Free}F)</span>
                              )}
                              <span className="block text-[10px] text-[#4ade80]">₹{d.pkg30AmountInr.toLocaleString('en-IN')}</span>
                            </td>
                            <td className="py-2.5 px-2 whitespace-nowrap">
                              <span className="text-white font-bold">{d.pkg50Paid + d.pkg50Free}</span>
                              {d.pkg50Free > 0 && (
                                <span className="text-[10px] text-[#94a3b8]"> ({d.pkg50Paid}P/{d.pkg50Free}F)</span>
                              )}
                              <span className="block text-[10px] text-[#4ade80]">₹{d.pkg50AmountInr.toLocaleString('en-IN')}</span>
                            </td>
                            <td className="py-2.5 px-2 whitespace-nowrap">
                              <span className="text-white font-bold">{d.pkg100Paid + d.pkg100Free}</span>
                              {d.pkg100Free > 0 && (
                                <span className="text-[10px] text-[#94a3b8]"> ({d.pkg100Paid}P/{d.pkg100Free}F)</span>
                              )}
                              <span className="block text-[10px] text-[#4ade80]">₹{d.pkg100AmountInr.toLocaleString('en-IN')}</span>
                            </td>
                            <td className="py-2.5 px-2 whitespace-nowrap">
                              <span className="font-bold text-[#7dd3fc]">{d.totalJoined}</span>
                              <span className="block text-[10px] text-[#b9c3ff]">{d.uniqueUsers} Users</span>
                            </td>
                            <td className="py-2.5 px-2 font-black text-[#ffd45a] whitespace-nowrap">
                              ₹{d.totalAmountInr.toLocaleString('en-IN')}
                            </td>
                            <td className="py-2.5 pl-2 text-right whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => downloadDetailedTransactionsCsv(d.date)}
                                className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 border border-[#ffd45a]/40 text-[#ffd45a] text-[11px] font-bold inline-flex items-center gap-1"
                              >
                                <Download className="w-3 h-3" />
                                CSV
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* Detailed Transactions Table */}
              <div className="stage-card p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="stage-heading font-display text-base font-black">
                    Detailed Transactions ({reportData.transactions.length})
                  </h3>
                  <button
                    type="button"
                    disabled={reportData.transactions.length === 0}
                    onClick={() => downloadDetailedTransactionsCsv()}
                    className="stage-btn min-h-[34px] px-3 py-1 text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-50"
                  >
                    <Download className="w-3.5 h-3.5 text-[#ffd45a]" />
                    Download Excel/CSV
                  </button>
                </div>

                {reportData.transactions.length === 0 ? (
                  <p className="py-6 text-center text-xs text-[#b9c3ff]">No matching transactions.</p>
                ) : (
                  <div className="overflow-x-auto max-h-[420px] overflow-y-auto">
                    <table className="w-full text-left text-xs font-mono tabular-nums border-collapse">
                      <thead className="sticky top-0 bg-[#0a1250] z-10">
                        <tr className="border-b border-white/15 text-[#ffd45a]">
                          <th className="py-2 pr-3">Date &amp; Time</th>
                          <th className="py-2 px-2">Student</th>
                          <th className="py-2 px-2">Package</th>
                          <th className="py-2 px-2">UTR / Ref</th>
                          <th className="py-2 px-2">Amount</th>
                          <th className="py-2 pl-2">Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {reportData.transactions.map((t) => (
                          <tr key={t.id} className="border-b border-white/10 hover:bg-white/5">
                            <td className="py-2 pr-3 whitespace-nowrap">
                              <span className="text-white font-bold">{t.dateIst}</span>
                              <span className="block text-[10px] text-[#94a3b8]">{t.timeIst} IST</span>
                            </td>
                            <td className="py-2 px-2">
                              <span className="text-white font-bold block truncate max-w-[160px]">{t.userName}</span>
                              <span className="text-[10px] text-[#b9c3ff] block truncate max-w-[160px]">{t.userEmail}</span>
                            </td>
                            <td className="py-2 px-2 whitespace-nowrap">
                              <span className="text-[#7dd3fc] font-bold">₹{t.packageFeeInr}</span>
                              <span className="block text-[10px] text-[#94a3b8]">
                                {t.isFreeTest ? 'Free Test' : 'Paid Exam Fee'}
                              </span>
                            </td>
                            <td className="py-2 px-2 whitespace-nowrap text-[#cbd5ff]">
                              {t.utrNumber || t.orderId}
                            </td>
                            <td className="py-2 px-2 font-black text-[#4ade80] whitespace-nowrap">
                              ₹{t.amountInr.toLocaleString('en-IN')}
                            </td>
                            <td className="py-2 pl-2 whitespace-nowrap">
                              <span
                                className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                                  t.status === 'paid'
                                    ? 'bg-[#1faa59]/25 text-[#4ade80]'
                                    : t.status === 'rejected'
                                    ? 'bg-[#e03144]/25 text-[#ff7b8a]'
                                    : 'bg-[#f5c542]/20 text-[#ffd45a]'
                                }`}
                              >
                                {t.status}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      )}

      {tab === 'studyhub' && (
        <div className="space-y-4">
          <form onSubmit={handleCreateAlert} className="stage-card p-5 space-y-3">
            <div className="flex items-center gap-2">
              <Bell className="w-4 h-4 text-[#ffd45a]" />
              <h2 className="stage-heading font-display text-lg font-black">
                Add All-India Scholarship / Olympiad Alert
              </h2>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <input
                type="text"
                required
                value={alTitle}
                onChange={(e) => setAlTitle(e.target.value)}
                placeholder="Scholarship Title (e.g. NTSE / State Merit Exam)"
                className="stage-input px-3 py-2 text-xs"
              />
              <input
                type="text"
                required
                value={alOrganizer}
                onChange={(e) => setAlOrganizer(e.target.value)}
                placeholder="Organizer (e.g. NCERT / Ministry of Education)"
                className="stage-input px-3 py-2 text-xs"
              />
              <input
                type="text"
                required
                value={alClasses}
                onChange={(e) => setAlClasses(e.target.value)}
                placeholder="Eligible Classes (e.g. Class 5 to Class 12)"
                className="stage-input px-3 py-2 text-xs"
              />
              <input
                type="text"
                required
                value={alBenefit}
                onChange={(e) => setAlBenefit(e.target.value)}
                placeholder="Benefit (e.g. ₹12,000 / year stipend)"
                className="stage-input px-3 py-2 text-xs"
              />
              <input
                type="text"
                required
                value={alDeadline}
                onChange={(e) => setAlDeadline(e.target.value)}
                placeholder="Application Window (e.g. Oct – Nov 2026)"
                className="stage-input px-3 py-2 text-xs"
              />
              <select
                value={alCategory}
                onChange={(e) => setAlCategory(e.target.value as 'Government' | 'Olympiad' | 'Merit Exam')}
                className="stage-input px-3 py-2 text-xs"
              >
                <option value="Government">Government</option>
                <option value="Olympiad">Olympiad</option>
                <option value="Merit Exam">Merit Exam</option>
              </select>
            </div>

            <input
              type="url"
              required
              value={alUrl}
              onChange={(e) => setAlUrl(e.target.value)}
              placeholder="Official Apply Portal URL (https://...)"
              className="stage-input w-full px-3 py-2 text-xs"
            />
            <input
              type="text"
              value={alHighlights}
              onChange={(e) => setAlHighlights(e.target.value)}
              placeholder="Exam pattern / eligibility highlights (optional)"
              className="stage-input w-full px-3 py-2 text-xs"
            />

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={savingAlert}
                className="stage-btn-gold min-h-[42px] px-5 py-2 text-xs font-black disabled:opacity-60"
              >
                {savingAlert ? 'Publishing...' : 'Publish Scholarship Alert'}
              </button>
            </div>
          </form>

          {/* Existing Alerts List */}
          <div className="stage-card p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="stage-heading font-display text-base sm:text-lg font-black">
                Active &amp; Scheduled Scholarship Alerts ({adminAlerts.length})
              </h2>
            </div>
            {adminAlerts.length === 0 ? (
              <p className="text-xs text-[#b9c3ff]">No scholarship alerts created yet.</p>
            ) : (
              <div className="space-y-2">
                {adminAlerts.map((al) => (
                  <div
                    key={al.id}
                    className="stage-subcard p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <p className="text-xs font-bold text-[#ffd45a]">
                        {al.category} · {al.eligibleClasses} · {al.isActive ? 'ACTIVE' : 'PAUSED'}
                      </p>
                      <p className="text-xs sm:text-sm font-extrabold text-white truncate">
                        {al.title}
                      </p>
                      <p className="text-[11px] text-[#b9c3ff] truncate">
                        {al.organizer} · {al.benefitSummary} · {al.deadlineText}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => void handleToggleAlertActive(al)}
                        className="stage-btn min-h-[36px] px-3 py-1 text-[11px] font-bold"
                      >
                        {al.isActive ? 'Pause' : 'Activate'}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteAlert(al.id)}
                        aria-label={`Delete ${al.title}`}
                        className="min-h-[36px] px-3 py-1 rounded-full bg-[#e03144]/25 border border-[#e03144] text-[#ffb3bc] text-[11px] font-bold inline-flex items-center gap-1"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Delete</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Registered School & Coaching Batches */}
          <div className="stage-card p-5 space-y-3">
            <div className="flex items-center gap-2">
              <School className="w-4 h-4 text-[#7dd3fc]" />
              <h2 className="stage-heading font-display text-base sm:text-lg font-black">
                School &amp; Coaching Batches ({adminBatches.length})
              </h2>
            </div>
            {adminBatches.length === 0 ? (
              <p className="text-xs text-[#b9c3ff]">No teacher/school batches created yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-white/15 text-[11px] text-[#93c5fd]">
                      <th className="py-2 pr-3">Code</th>
                      <th className="py-2 pr-3">School / Institute</th>
                      <th className="py-2 pr-3">Mentor</th>
                      <th className="py-2 pr-3">Classes</th>
                      <th className="py-2 pr-3">Location</th>
                      <th className="py-2 text-right">Students</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/10 tabular-nums">
                    {adminBatches.map((b) => (
                      <tr key={b.id}>
                        <td className="py-2 pr-3 font-mono font-bold text-[#ffd45a]">
                          {b.batchCode}
                        </td>
                        <td className="py-2 pr-3 font-semibold text-white">{b.schoolName}</td>
                        <td className="py-2 pr-3 text-[#bfdbfe]">{b.teacherName}</td>
                        <td className="py-2 pr-3 text-[#bfdbfe]">{b.classRange}</td>
                        <td className="py-2 pr-3 text-[#93c5fd]">{b.cityState}</td>
                        <td className="py-2 text-right font-mono font-bold text-[#4ade80]">
                          {b.membersCount}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {tab === 'promoters' && (
        <div className="space-y-4">
          <form onSubmit={handleAddPromoter} className="stage-card p-5 space-y-3.5">
            <div className="flex items-center gap-2">
              <Ticket className="w-5 h-5 text-[#ffd45a]" />
              <div>
                <h2 className="stage-heading font-display text-lg font-black">
                  Add Promoter (Unlimited Free Paid Exam Hall Pass)
                </h2>
                <p className="text-xs text-[#b9c3ff]">
                  Promoter ka Email ya Mobile Number add karein — wo bina entry fee diye kisi bhi paid Exam Hall me directly entry kar sakenge (chahe pehle se registered ho ya baad me register kare).
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <input
                type="text"
                required
                value={promoIdentifier}
                onChange={(e) => setPromoIdentifier(e.target.value)}
                placeholder="Email or 10-digit Mobile (e.g. 9876543210)"
                className="stage-input px-3.5 py-2.5 text-sm sm:col-span-2"
              />
              <input
                type="text"
                value={promoLabel}
                onChange={(e) => setPromoLabel(e.target.value)}
                placeholder="Note / Role (Optional, e.g. Ranchi Head)"
                className="stage-input px-3.5 py-2.5 text-sm"
              />
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={savingPromo}
                className="stage-btn-gold min-h-[44px] px-5 py-2 text-xs font-black inline-flex items-center gap-1.5 disabled:opacity-60"
              >
                <Plus className="w-4 h-4" />
                <span>{savingPromo ? 'Adding...' : 'Add Promoter Pass'}</span>
              </button>
            </div>
          </form>

          <div className="stage-card p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="stage-heading font-display text-base sm:text-lg font-black">
                Active &amp; Saved Promoters ({promotersList.length})
              </h2>
              <span className="text-[11px] font-mono text-[#4ade80]">
                Active: {promotersList.filter((p) => p.isActive).length}
              </span>
            </div>

            {promotersList.length === 0 ? (
              <p className="text-xs text-[#b9c3ff]">
                Abhi koi promoter add nahi hai. Upar Email ya Mobile daal kar jitne chahe promoters add karein.
              </p>
            ) : (
              <div className="space-y-2.5">
                {promotersList.map((p) => (
                  <div
                    key={p.id}
                    className="stage-subcard p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                            p.isActive
                              ? 'bg-[#1faa59]/25 text-[#4ade80] border border-[#4ade80]/40'
                              : 'bg-white/10 text-[#94a3b8] border border-white/15'
                          }`}
                        >
                          {p.isActive ? 'ACTIVE PASS' : 'PAUSED'}
                        </span>
                        {p.label && (
                          <span className="text-xs font-bold text-[#ffd45a]">{p.label}</span>
                        )}
                        {p.matchedUserName ? (
                          <span className="text-[11px] font-semibold text-[#7dd3fc]">
                            Linked Account: {p.matchedUserName}
                          </span>
                        ) : (
                          <span className="text-[11px] text-[#b9c3ff]/80">
                            Will auto-activate on signup/login
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-white font-mono">
                        {(p.email || p.matchedUserEmail) && (
                          <span>Email: {p.email || p.matchedUserEmail}</span>
                        )}
                        {(p.phone || p.matchedUserPhone) && (
                          <span>Mobile: +91 {p.phone || p.matchedUserPhone}</span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => void handleTogglePromoter(p)}
                        className="stage-btn min-h-[38px] px-3 py-1.5 text-xs font-bold"
                      >
                        {p.isActive ? 'Pause' : 'Activate'}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeletePromoter(p.id)}
                        className="min-h-[38px] px-3 py-1.5 rounded-full bg-[#e03144]/25 border border-[#e03144] text-[#ffb3bc] text-xs font-bold inline-flex items-center gap-1"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Remove</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {tab === 'subadmins' && isSuperAdmin && (
        <div className="space-y-4">
          <form onSubmit={handleCreateSubAdmin} className="stage-card p-5 space-y-4">
            <div className="flex items-start gap-2.5">
              <Shield className="w-5 h-5 text-[#ffd45a] shrink-0 mt-0.5" />
              <div>
                <h2 className="stage-heading font-display text-lg font-black">
                  Create Role-Based Sub-Admin
                </h2>
                <p className="text-xs text-[#b9c3ff]">
                  Alag-alag kaam ke liye alag Sub-Admin banayein (jaise sirf Deposit Approve, sirf Withdrawal Payout, ya sirf Question Answer set karna). Har Sub-Admin ko sirf wahi tabs dikhenge jo aap allow karenge.
                </p>
              </div>
            </div>

            {/* Quick Role Presets */}
            <div className="space-y-1.5">
              <p className="text-[11px] font-bold text-[#ffd45a]">Quick Role Presets:</p>
              <div className="flex flex-wrap gap-1.5">
                {SUB_ADMIN_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => {
                      setSaRoleLabel(preset.roleTitle);
                      setSaPerms([...preset.permissions]);
                    }}
                    className="stage-btn min-h-[34px] px-3 py-1 text-xs font-bold whitespace-nowrap"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              <input
                type="text"
                required
                value={saName}
                onChange={(e) => setSaName(e.target.value)}
                placeholder="Staff Full Name *"
                className="stage-input px-3.5 py-2.5 text-sm"
              />
              <input
                type="email"
                required
                value={saEmail}
                onChange={(e) => setSaEmail(e.target.value)}
                placeholder="Login Email *"
                className="stage-input px-3.5 py-2.5 text-sm"
              />
              <div className="relative">
                <input
                  type={showSaPasscode ? 'text' : 'password'}
                  required
                  minLength={6}
                  value={saPasscode}
                  onChange={(e) => setSaPasscode(e.target.value)}
                  placeholder="Passcode (min 6 chars) *"
                  className="stage-input w-full pl-3.5 pr-10 py-2.5 text-sm"
                />
                <button
                  type="button"
                  onClick={() => setShowSaPasscode((prev) => !prev)}
                  aria-label={showSaPasscode ? 'Hide passcode' : 'Show passcode'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#b9c3ff] hover:text-white cursor-pointer"
                >
                  {showSaPasscode ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              <input
                type="text"
                required
                value={saRoleLabel}
                onChange={(e) => setSaRoleLabel(e.target.value)}
                placeholder="Role Title (e.g. Deposit Manager)"
                className="stage-input px-3.5 py-2.5 text-sm"
              />
            </div>

            <div className="space-y-2">
              <p className="text-[11px] font-bold text-[#93c5fd]">
                Select Permissions ({saPerms.length} selected):
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                {ADMIN_PERMISSION_META.map((perm) => {
                  const checked = saPerms.includes(perm.key);
                  return (
                    <label
                      key={perm.key}
                      className={`rounded-xl p-2.5 border cursor-pointer flex items-start gap-2.5 transition-colors ${
                        checked
                          ? 'bg-[#0e1e7a] border-[#ffd45a]'
                          : 'bg-black/20 border-white/10 hover:border-white/30'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleSaPerm(perm.key, saPerms, setSaPerms)}
                        className="mt-0.5 accent-[#ffd45a]"
                      />
                      <span className="min-w-0">
                        <span className="block text-xs font-bold text-white">{perm.label}</span>
                        <span className="block text-[10.5px] text-[#b9c3ff]">{perm.desc}</span>
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={savingSa}
                className="stage-btn-gold min-h-[44px] px-5 py-2 text-xs font-black inline-flex items-center gap-1.5 disabled:opacity-60"
              >
                <Plus className="w-4 h-4" />
                <span>{savingSa ? 'Creating...' : 'Create Sub-Admin'}</span>
              </button>
            </div>
          </form>

          {/* Existing Sub-Admins List */}
          <div className="stage-card p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="stage-heading font-display text-base sm:text-lg font-black">
                Configured Sub-Admins ({subAdminsList.length})
              </h2>
              <span className="text-[11px] font-mono text-[#4ade80] tabular-nums">
                Active: {subAdminsList.filter((s) => s.isActive).length}
              </span>
            </div>

            {subAdminsList.length === 0 ? (
              <div className="stage-subcard p-6 text-center text-xs text-[#b9c3ff]">
                Abhi koi Sub-Admin nahi bana hai. Upar form se alag-alag role ke liye Sub-Admins banayein.
              </div>
            ) : (
              <div className="space-y-3">
                {subAdminsList.map((sa) => (
                  <div key={sa.id} className="stage-subcard p-4 space-y-2.5">
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2.5">
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span
                            className={`font-extrabold uppercase ${
                              sa.isActive ? 'text-[#4ade80]' : 'text-[#94a3b8]'
                            }`}
                          >
                            {sa.isActive ? 'ACTIVE' : 'PAUSED'}
                          </span>
                          <span aria-hidden="true" className="text-white/30">·</span>
                          <span className="font-bold text-[#ffd45a]">{sa.roleLabel}</span>
                          {sa.lastLoginAt && (
                            <>
                              <span aria-hidden="true" className="text-white/30">·</span>
                              <span className="font-mono text-[10.5px] text-[#93c5fd]">
                                Last Login: {new Date(sa.lastLoginAt).toLocaleString()}
                              </span>
                            </>
                          )}
                        </div>
                        <p className="text-sm font-bold text-white truncate">
                          {sa.name}{' '}
                          <span className="text-xs font-mono font-normal text-[#cbd5ff]">
                            ({sa.email})
                          </span>
                        </p>
                        <p className="text-[11px] text-[#bfdbfe]">
                          Permissions:{' '}
                          <span className="text-white font-semibold">
                            {sa.permissions
                              .map((p) => ADMIN_PERMISSION_META.find((m) => m.key === p)?.label || p)
                              .join(' · ')}
                          </span>
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingSa(sa);
                            setEditSaName(sa.name);
                            setEditSaRoleLabel(sa.roleLabel);
                            setEditSaPerms([...sa.permissions]);
                            setEditSaPasscode('');
                          }}
                          className="stage-btn min-h-[36px] px-3 py-1 text-xs font-bold inline-flex items-center gap-1"
                        >
                          <Edit3 className="w-3.5 h-3.5 text-[#ffd45a]" />
                          Edit Roles
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleToggleSubAdminActive(sa)}
                          className="stage-btn min-h-[36px] px-3 py-1 text-xs font-bold"
                        >
                          {sa.isActive ? 'Pause' : 'Activate'}
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteSubAdmin(sa)}
                          className="min-h-[36px] px-3 py-1 rounded-full bg-[#e03144]/25 border border-[#e03144] text-[#ffb3bc] text-xs font-bold inline-flex items-center gap-1"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          Remove
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {editingSa && (
            <div className="fixed inset-0 z-50 bg-[#050a3a]/85 backdrop-blur-sm flex items-center justify-center p-4">
              <form
                onSubmit={handleSaveEditSubAdmin}
                className="stage-card w-full max-w-2xl max-h-[90dvh] overflow-y-auto p-5 space-y-4"
              >
                <h3 className="stage-heading font-display text-lg font-black">
                  Edit Sub-Admin · {editingSa.email}
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <input
                    type="text"
                    required
                    value={editSaName}
                    onChange={(e) => setEditSaName(e.target.value)}
                    placeholder="Staff Name"
                    className="stage-input px-3 py-2 text-sm"
                  />
                  <input
                    type="text"
                    required
                    value={editSaRoleLabel}
                    onChange={(e) => setEditSaRoleLabel(e.target.value)}
                    placeholder="Role Title"
                    className="stage-input px-3 py-2 text-sm"
                  />
                  <div className="relative">
                    <input
                      type={showEditSaPasscode ? 'text' : 'password'}
                      minLength={6}
                      value={editSaPasscode}
                      onChange={(e) => setEditSaPasscode(e.target.value)}
                      placeholder="New Passcode (optional)"
                      className="stage-input w-full pl-3 pr-10 py-2 text-sm"
                    />
                    <button
                      type="button"
                      onClick={() => setShowEditSaPasscode((prev) => !prev)}
                      aria-label={showEditSaPasscode ? 'Hide passcode' : 'Show passcode'}
                      className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-[#b9c3ff] hover:text-white cursor-pointer"
                    >
                      {showEditSaPasscode ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {ADMIN_PERMISSION_META.map((perm) => {
                    const checked = editSaPerms.includes(perm.key);
                    return (
                      <label
                        key={perm.key}
                        className={`rounded-xl p-2.5 border cursor-pointer flex items-start gap-2.5 ${
                          checked
                            ? 'bg-[#0e1e7a] border-[#ffd45a]'
                            : 'bg-black/20 border-white/10'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleSaPerm(perm.key, editSaPerms, setEditSaPerms)}
                          className="mt-0.5 accent-[#ffd45a]"
                        />
                        <span className="min-w-0">
                          <span className="block text-xs font-bold text-white">{perm.label}</span>
                          <span className="block text-[10.5px] text-[#b9c3ff]">{perm.desc}</span>
                        </span>
                      </label>
                    );
                  })}
                </div>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setEditingSa(null)}
                    className="stage-btn min-h-[40px] px-4 py-2 text-xs"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={savingSa}
                    className="stage-btn-gold min-h-[40px] px-5 py-2 text-xs font-black disabled:opacity-60"
                  >
                    {savingSa ? 'Saving...' : 'Save Permissions'}
                  </button>
                </div>
              </form>
            </div>
          )}
        </div>
      )}

      {tab === 'students' && (
        <div className="stage-card p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="stage-heading font-display text-lg font-black flex items-center gap-2">
                <Users className="w-5 h-5 text-[#ffd45a]" />
                Student Directory &amp; Password Reset
              </h2>
              <p className="text-xs text-[#cbd5ff]">
                Kisi bhi user ko search karke unka password change karein, account delete karein, ya unhe limited powers ke saath Sub-Admin banayein.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void loadStudentsList()}
              disabled={studentLoading}
              className="stage-btn min-h-[38px] px-3.5 py-1.5 text-xs inline-flex items-center gap-1.5 self-start sm:self-auto"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${studentLoading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="w-4 h-4 text-[#b9c3ff] absolute left-3 top-3" />
              <input
                type="text"
                value={studentSearch}
                onChange={(e) => setStudentSearch(e.target.value)}
                placeholder="Search by Name, Email, 10-digit Mobile, or Referral Code..."
                className="stage-input pl-9 pr-3 py-2 text-xs w-full min-h-[40px]"
              />
            </div>
            <span className="text-xs font-mono text-[#ffd45a] px-3 py-2 rounded-xl bg-white/5 border border-white/10">
              Showing {studentUsers.length} of {studentTotalCount} students
            </span>
          </div>

          {studentUsers.length === 0 ? (
            <div className="stage-subcard p-6 text-center text-xs text-[#b9c3ff]">
              {studentLoading ? 'Loading student accounts...' : 'Koi matching student account nahi mila.'}
            </div>
          ) : (
            <div className="space-y-2.5">
              {studentUsers.map((st) => {
                const matchedSubAdmin = subAdminsList.find(
                  (sa) => sa.email.toLowerCase() === st.email.toLowerCase()
                );
                return (
                  <div
                    key={st.id}
                    className="stage-subcard p-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-black text-white">{st.name}</span>
                        <span className="text-[11px] font-mono text-[#b9c3ff]">ID #{st.id}</span>
                        {matchedSubAdmin && (
                          <span
                            className={`text-[10px] font-extrabold px-2 py-0.5 rounded border ${
                              matchedSubAdmin.isActive
                                ? 'bg-[#6366f1]/30 border-[#818cf8] text-[#e0e7ff]'
                                : 'bg-[#f59e0b]/20 border-[#fbbf24]/50 text-[#fde68a]'
                            }`}
                          >
                            🛡 Sub-Admin: {matchedSubAdmin.roleLabel}
                            {!matchedSubAdmin.isActive ? ' (Paused)' : ''}
                          </span>
                        )}
                        {st.hasPassword ? (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-[#1faa59]/25 border border-[#4ade80]/50 text-[#86efac]">
                            Password Set
                          </span>
                        ) : (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-[#f59e0b]/20 border border-[#fbbf24]/50 text-[#fde68a]">
                            Google Only (No Password)
                          </span>
                        )}
                        {st.referralCode && (
                          <span className="text-[10px] font-mono text-[#7dd3fc]">
                            Ref: {st.referralCode}
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-[#cbd5ff]">
                        <span>{st.email}</span>
                        {st.phone && <span className="font-mono text-[#ffd45a]">{st.phone}</span>}
                        {st.state && <span className="text-[#93c5fd]">{st.state}</span>}
                      </div>
                      <div className="text-[11px] text-[#93c5fd] font-mono">
                        Cash Wallet: ₹{st.walletBalanceInr.toFixed(2)} · Bonus Coins: ₹{st.bonusBalanceInr.toFixed(2)}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setResetTargetUser(st);
                          setResetNewPassword('');
                          setResetConfirmPassword('');
                          setShowResetPwd(false);
                          setActionError('');
                        }}
                        className="stage-btn-gold min-h-[38px] px-3 py-2 text-xs font-extrabold inline-flex items-center justify-center gap-1.5"
                      >
                        <KeyRound className="w-3.5 h-3.5" />
                        Password
                      </button>

                      {isSuperAdmin && (
                        <>
                          {matchedSubAdmin ? (
                            <button
                              type="button"
                              onClick={() => {
                                setEditingSa(matchedSubAdmin);
                                setEditSaName(matchedSubAdmin.name);
                                setEditSaRoleLabel(matchedSubAdmin.roleLabel);
                                setEditSaPerms(matchedSubAdmin.permissions);
                                setEditSaPasscode('');
                                setTab('subadmins');
                              }}
                              className="stage-btn min-h-[38px] px-3 py-2 text-xs font-bold inline-flex items-center justify-center gap-1.5"
                            >
                              <Shield className="w-3.5 h-3.5 text-[#ffd45a]" />
                              Edit Sub-Admin
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                setPromoteTargetUser(st);
                                setPromoteRoleLabel('Deposit Approval Officer');
                                setPromotePerms(['deposits']);
                                setPromoteUseExistingPwd(st.hasPassword);
                                setPromotePasscode('');
                                setActionError('');
                              }}
                              className="stage-btn min-h-[38px] px-3 py-2 text-xs font-bold inline-flex items-center justify-center gap-1.5 border-[#818cf8]/60"
                            >
                              <Shield className="w-3.5 h-3.5 text-[#93c5fd]" />
                              Make Sub-Admin
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => {
                              setDeleteTargetUser(st);
                              setActionError('');
                            }}
                            aria-label={`Delete ${st.name}`}
                            className="min-h-[38px] px-3 py-2 rounded-xl bg-[#e03144]/20 border border-[#e03144]/60 text-[#ff8a98] hover:bg-[#e03144]/35 text-xs font-bold inline-flex items-center justify-center gap-1.5"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            Delete
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {resetTargetUser && (
            <div className="fixed inset-0 z-50 bg-[#050a3a]/85 backdrop-blur-sm flex items-center justify-center p-4">
              <form
                onSubmit={handleResetStudentPassword}
                className="stage-card w-full max-w-md p-5 space-y-4"
              >
                <div>
                  <h3 className="stage-heading font-display text-lg font-black flex items-center gap-2">
                    <KeyRound className="w-5 h-5 text-[#ffd45a]" />
                    Set New Student Password
                  </h3>
                  <p className="text-xs text-[#cbd5ff] mt-1">
                    Student: <strong className="text-white">{resetTargetUser.name}</strong>
                    <br />
                    Login ID: <span className="font-mono text-[#ffd45a]">{resetTargetUser.email}</span>
                    {resetTargetUser.phone ? ` / ${resetTargetUser.phone}` : ''}
                  </p>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-[#ffd45a] mb-1">
                    New Password (min 6 characters)
                  </label>
                  <div className="relative">
                    <input
                      type={showResetPwd ? 'text' : 'password'}
                      required
                      minLength={6}
                      maxLength={100}
                      value={resetNewPassword}
                      onChange={(e) => setResetNewPassword(e.target.value)}
                      placeholder="Enter new password"
                      className="stage-input w-full pl-3 pr-10 py-2.5 text-sm"
                    />
                    <button
                      type="button"
                      onClick={() => setShowResetPwd((v) => !v)}
                      aria-label={showResetPwd ? 'Hide password' : 'Show password'}
                      className="absolute right-2.5 top-2.5 text-[#cbd5ff] hover:text-white p-1"
                    >
                      {showResetPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-[#ffd45a] mb-1">
                    Confirm New Password
                  </label>
                  <input
                    type={showResetPwd ? 'text' : 'password'}
                    required
                    minLength={6}
                    maxLength={100}
                    value={resetConfirmPassword}
                    onChange={(e) => setResetConfirmPassword(e.target.value)}
                    placeholder="Re-enter new password"
                    className="stage-input w-full px-3 py-2.5 text-sm"
                  />
                </div>

                <div className="flex justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setResetTargetUser(null);
                      setResetNewPassword('');
                      setResetConfirmPassword('');
                    }}
                    className="stage-btn min-h-[40px] px-4 py-2 text-xs"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={savingStudentPwd}
                    className="stage-btn-gold min-h-[40px] px-5 py-2 text-xs font-black disabled:opacity-60"
                  >
                    {savingStudentPwd ? 'Updating...' : 'Update Password'}
                  </button>
                </div>
              </form>
            </div>
          )}

          {promoteTargetUser && (
            <div className="fixed inset-0 z-50 bg-[#050a3a]/85 backdrop-blur-sm flex items-center justify-center p-4">
              <form
                onSubmit={handlePromoteUserToSubAdmin}
                className="stage-card w-full max-w-2xl max-h-[90dvh] overflow-y-auto p-5 space-y-4"
              >
                <div>
                  <h3 className="stage-heading font-display text-lg font-black flex items-center gap-2">
                    <Shield className="w-5 h-5 text-[#ffd45a]" />
                    Make User Sub-Admin (Limited Powers)
                  </h3>
                  <p className="text-xs text-[#cbd5ff] mt-1">
                    User: <strong className="text-white">{promoteTargetUser.name}</strong> ·{' '}
                    <span className="font-mono text-[#ffd45a]">{promoteTargetUser.email}</span>
                  </p>
                </div>

                <div>
                  <p className="text-[11px] font-bold text-[#ffd45a] mb-1.5">Quick Role Presets</p>
                  <div className="flex flex-wrap gap-1.5">
                    {SUB_ADMIN_PRESETS.map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => {
                          setPromoteRoleLabel(preset.roleTitle);
                          setPromotePerms(preset.permissions);
                        }}
                        className="min-h-[34px] px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 border border-white/15 text-[11px] font-bold text-white"
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-[#ffd45a] mb-1">
                    Role Title (Sub-Admin Ko Kya Naam Dikhe)
                  </label>
                  <input
                    type="text"
                    required
                    value={promoteRoleLabel}
                    onChange={(e) => setPromoteRoleLabel(e.target.value)}
                    placeholder="e.g. Deposit Approval Officer"
                    className="stage-input w-full px-3 py-2 text-sm"
                  />
                </div>

                <div className="space-y-2">
                  <p className="text-[11px] font-bold text-[#ffd45a]">
                    Limited Powers Select Karein ({promotePerms.length} selected)
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {ADMIN_PERMISSION_META.map((perm) => {
                      const checked = promotePerms.includes(perm.key);
                      return (
                        <label
                          key={perm.key}
                          className={`rounded-xl p-2.5 border cursor-pointer flex items-start gap-2.5 ${
                            checked
                              ? 'bg-[#0e1e7a] border-[#ffd45a]'
                              : 'bg-black/20 border-white/10'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleSaPerm(perm.key, promotePerms, setPromotePerms)}
                            className="mt-0.5 accent-[#ffd45a]"
                          />
                          <span className="min-w-0">
                            <span className="block text-xs font-bold text-white">{perm.label}</span>
                            <span className="block text-[10.5px] text-[#b9c3ff]">{perm.desc}</span>
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </div>

                <div className="stage-subcard p-3 space-y-2.5">
                  {promoteTargetUser.hasPassword && (
                    <label className="flex items-center gap-2 text-xs text-white font-semibold cursor-pointer">
                      <input
                        type="checkbox"
                        checked={promoteUseExistingPwd}
                        onChange={(e) => setPromoteUseExistingPwd(e.target.checked)}
                        className="accent-[#ffd45a]"
                      />
                      User ka existing login password hi Sub-Admin passcode ke roop me use karein
                    </label>
                  )}

                  {(!promoteTargetUser.hasPassword || !promoteUseExistingPwd) && (
                    <div>
                      <label className="block text-[11px] font-bold text-[#ffd45a] mb-1">
                        Set Sub-Admin Passcode (min 6 characters)
                      </label>
                      <div className="relative">
                        <input
                          type={showPromotePasscode ? 'text' : 'password'}
                          required
                          minLength={6}
                          maxLength={100}
                          value={promotePasscode}
                          onChange={(e) => setPromotePasscode(e.target.value)}
                          placeholder="Staff passcode for /admin login"
                          className="stage-input w-full pl-3 pr-10 py-2 text-sm"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPromotePasscode((prev) => !prev)}
                          aria-label={showPromotePasscode ? 'Hide passcode' : 'Show passcode'}
                          className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-[#b9c3ff] hover:text-white cursor-pointer"
                        >
                          {showPromotePasscode ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setPromoteTargetUser(null);
                      setPromotePasscode('');
                    }}
                    className="stage-btn min-h-[40px] px-4 py-2 text-xs"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={promotingUser}
                    className="stage-btn-gold min-h-[40px] px-5 py-2 text-xs font-black disabled:opacity-60"
                  >
                    {promotingUser ? 'Assigning...' : 'Confirm Sub-Admin'}
                  </button>
                </div>
              </form>
            </div>
          )}

          {deleteTargetUser && (
            <div className="fixed inset-0 z-50 bg-[#050a3a]/85 backdrop-blur-sm flex items-center justify-center p-4">
              <div className="stage-card w-full max-w-md p-5 space-y-4 border-[#e03144]">
                <div className="space-y-1.5">
                  <h3 className="font-display text-lg font-black text-[#ff8a98] flex items-center gap-2">
                    <Trash2 className="w-5 h-5" />
                    Delete User Account?
                  </h3>
                  <p className="text-xs text-[#cbd5ff]">
                    Aap <strong className="text-white">{deleteTargetUser.name}</strong> (
                    <span className="font-mono text-[#ffd45a]">{deleteTargetUser.email}</span>
                    {deleteTargetUser.phone ? ` · ${deleteTargetUser.phone}` : ''}) ko permanently delete karne ja rahe hain.
                  </p>
                  <p className="text-[11px] text-[#fca5a5] bg-[#e03144]/15 border border-[#e03144]/40 rounded-lg p-2.5">
                    Iske saath unke exam attempts, payments, wallet history, aur agar wo Sub-Admin hain to unka Sub-Admin access bhi remove ho jayega. Ye action undo nahi ho sakta.
                  </p>
                </div>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setDeleteTargetUser(null)}
                    disabled={deletingUser}
                    className="stage-btn min-h-[40px] px-4 py-2 text-xs"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDeleteStudentUser()}
                    disabled={deletingUser}
                    className="min-h-[40px] px-5 py-2 rounded-xl bg-[#e03144] hover:bg-[#c81e32] text-white text-xs font-black disabled:opacity-60"
                  >
                    {deletingUser ? 'Deleting...' : 'Yes, Delete User'}
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {tab === 'overview' && overview && (
        <div className="stage-card p-5 grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="stage-subcard p-4">
            <p className="text-xs text-[#b9c3ff]">Registered Scholars</p>
            <p className="font-mono text-2xl font-black text-white tabular-nums mt-1">
              {overview.metrics.totalStudents}
            </p>
          </div>
          <div className="stage-subcard p-4">
            <p className="text-xs text-[#b9c3ff]">Total Submissions</p>
            <p className="font-mono text-2xl font-black text-[#ffd45a] tabular-nums mt-1">
              {overview.metrics.totalSubmissions}
            </p>
          </div>
          <div className="stage-subcard p-4">
            <p className="text-xs text-[#b9c3ff]">Live WebSocket Clients</p>
            <p className="font-mono text-2xl font-black text-[#4ade80] tabular-nums mt-1">
              {overview.metrics.activeWebSocketClients}
            </p>
          </div>
        </div>
      )}

      {/* Question Add/Edit Modal */}
      {showQForm && (
        <div className="fixed inset-0 z-50 bg-[#050a3a]/85 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={saveQuestion}
            className="stage-card w-full max-w-xl max-h-[90dvh] overflow-y-auto p-5 space-y-3.5"
          >
            <h2 className="stage-heading font-display text-lg font-black">
              {editingQ ? 'Edit Question' : 'Add New Question'}
            </h2>
            <textarea
              required
              rows={3}
              value={qPrompt}
              onChange={(e) => setQPrompt(e.target.value)}
              placeholder="Question prompt"
              className="stage-input w-full px-3.5 py-2.5 text-sm"
            />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {[
                { label: 'Option A', val: qOpt0, set: setQOpt0 },
                { label: 'Option B', val: qOpt1, set: setQOpt1 },
                { label: 'Option C', val: qOpt2, set: setQOpt2 },
                { label: 'Option D', val: qOpt3, set: setQOpt3 },
              ].map((o, idx) => (
                <input
                  key={idx}
                  type="text"
                  required
                  value={o.val}
                  onChange={(e) => o.set(e.target.value)}
                  placeholder={o.label}
                  className="stage-input px-3 py-2 text-sm"
                />
              ))}
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <select
                value={qCorrect}
                onChange={(e) => setQCorrect(Number(e.target.value))}
                className="stage-input px-3 py-2 text-xs"
              >
                <option value={0}>Correct: A</option>
                <option value={1}>Correct: B</option>
                <option value={2}>Correct: C</option>
                <option value={3}>Correct: D</option>
              </select>
              <select
                value={qSubject}
                onChange={(e) => setQSubject(e.target.value)}
                className="stage-input px-3 py-2 text-xs"
              >
                {SUBJECT_OPTIONS.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
              <select
                value={qDifficulty}
                onChange={(e) => setQDifficulty(e.target.value as DifficultyLevel)}
                className="stage-input px-3 py-2 text-xs"
              >
                <option value="beginner">Beginner</option>
                <option value="intermediate">Intermediate</option>
                <option value="advanced">Advanced</option>
              </select>
              <select
                value={qMode}
                onChange={(e) => setQMode(e.target.value as QuestionMode)}
                className="stage-input px-3 py-2 text-xs"
              >
                <option value="both">Both</option>
                <option value="practice">Practice</option>
                <option value="scholarship">Scholarship</option>
              </select>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <input
                type="text"
                required
                value={qTopic}
                onChange={(e) => setQTopic(e.target.value)}
                placeholder="Topic"
                className="stage-input px-3 py-2 text-sm"
              />
              <input
                type="text"
                required
                value={qExplanation}
                onChange={(e) => setQExplanation(e.target.value)}
                placeholder="Explanation"
                className="stage-input px-3 py-2 text-sm"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowQForm(false)}
                className="stage-btn min-h-[42px] px-4 py-2 text-xs"
              >
                Cancel
              </button>
              <button type="submit" className="stage-btn-gold min-h-[42px] px-5 py-2 text-xs">
                {editingQ ? 'Save Changes' : 'Create Question'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Bulk JSON Modal */}
      {showBulkModal && (
        <div className="fixed inset-0 z-50 bg-[#050a3a]/85 backdrop-blur-sm flex items-center justify-center p-4">
          <form onSubmit={handleBulkImport} className="stage-card w-full max-w-xl p-5 space-y-3.5">
            <h2 className="stage-heading font-display text-lg font-black">Bulk JSON Import</h2>
            <textarea
              required
              rows={7}
              value={bulkJson}
              onChange={(e) => setBulkJson(e.target.value)}
              placeholder='[{"prompt":"...","options":["A","B","C","D"],"correctOptionIndex":0,"explanation":"...","subject":"Quantitative Aptitude","topic":"Algebra","difficulty":"intermediate","mode":"both"}]'
              className="stage-input w-full p-3 text-xs font-mono"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowBulkModal(false)}
                className="stage-btn min-h-[42px] px-4 py-2 text-xs"
              >
                Cancel
              </button>
              <button type="submit" className="stage-btn-gold min-h-[42px] px-5 py-2 text-xs">
                Import Questions
              </button>
            </div>
          </form>
        </div>
      )}
      </div>
    </>
  );
}
