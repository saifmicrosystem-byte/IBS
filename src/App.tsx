import { useCallback, useEffect, useState } from 'react';
import { signOut } from 'firebase/auth';
import { auth } from './lib/firebase';
import { api, createRealtimeConnection, getAuthToken, setAdminToken, setAuthToken } from './lib/api';
import { Navbar } from './components/Navbar';
import { AuthModal } from './components/AuthModal';
import { CameraCheckModal } from './components/CameraCheckModal';
import { ContestPaymentPage } from './components/ContestPaymentPage';
import { OverviewPage } from './components/OverviewPage';
import { PracticeArena, type AcademicLaunchRequest } from './components/PracticeArena';
import { AcademicPage } from './components/AcademicPage';
import { ScholarshipContests } from './components/ScholarshipContests';
import { LeaderboardPage } from './components/LeaderboardPage';
import { RewardsReferralPage } from './components/RewardsReferralPage';
import { AnalyticsPage } from './components/AnalyticsPage';
import { AdminDashboard } from './components/AdminDashboard';
import { StudyHubPage, type StudyHubTab } from './components/StudyHubPage';
import { CertificateVerifierModal } from './components/CredentialModals';
import type { LangCode } from './lib/i18n';
import type { StageTierTheme } from './components/StageEmblem';
import type { AppView, BatchLobbySnapshot, Contest, PlatformStats, UserProfile } from './types';

function checkIsAdminRoute(): boolean {
  if (typeof window === 'undefined') return false;
  const p = window.location.pathname.toLowerCase();
  return p === '/admin' || p.startsWith('/admin/') || window.location.hash.toLowerCase() === '#admin';
}

export default function App() {
  const [isAdminRoute, setIsAdminRoute] = useState<boolean>(checkIsAdminRoute);
  const [view, setView] = useState<AppView>('overview');
  const [lang, setLang] = useState<LangCode>('hi');
  const [selectedState, setSelectedState] = useState('');
  const [user, setUser] = useState<UserProfile | null>(null);
  const [adminUser, setAdminUser] = useState<UserProfile | null>(null);
  const [contests, setContests] = useState<Contest[]>([]);
  const [stats, setStats] = useState<PlatformStats | null>(null);

  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [cameraModalOpen, setCameraModalOpen] = useState(false);
  const [selectedContestId, setSelectedContestId] = useState<string | null>(null);
  const [pendingContestFee, setPendingContestFee] = useState<number | null>(null);
  const [leaderboardContestId, setLeaderboardContestId] = useState<string | undefined>(undefined);
  const [initialReferralCode] = useState<string>(() => {
    if (typeof window === 'undefined') return '';
    const refParam = new URLSearchParams(window.location.search).get('ref') || '';
    return refParam.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 20);
  });

  const [initialBatchCode] = useState<string>(() => {
    if (typeof window === 'undefined') return '';
    const batchParam = new URLSearchParams(window.location.search).get('batch') || '';
    return batchParam.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 20);
  });
  const [certVerifyCode, setCertVerifyCode] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    const certParam = new URLSearchParams(window.location.search).get('cert') || '';
    const cleaned = certParam.trim().toUpperCase().slice(0, 64);
    return cleaned || null;
  });
  const [studyHubTab, setStudyHubTab] = useState<StudyHubTab>(() =>
    typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('batch')
      ? 'batches'
      : 'revision'
  );

  const [stageActive, setStageActive] = useState(false);
  const [stageTier, setStageTier] = useState<StageTierTheme | undefined>(undefined);
  const [academicLaunch, setAcademicLaunch] = useState<AcademicLaunchRequest | null>(null);

  useEffect(() => {
    if (initialBatchCode) {
      setView('studyhub');
    }
  }, [initialBatchCode]);

  const [wsConnected, setWsConnected] = useState(false);
  const [realtimeTick, setRealtimeTick] = useState(0);
  const [latestLobbyEvent, setLatestLobbyEvent] = useState<BatchLobbySnapshot | null>(null);

  const refreshCatalog = useCallback(async () => {
    try {
      const [cRes, sRes] = await Promise.all([api.contests.list(), api.analytics.platform()]);
      setContests(cRes.contests);
      setStats(sRes);
      return cRes.contests;
    } catch {
      return [];
    }
  }, []);

  const refreshProfile = useCallback(async () => {
    if (!user) return;
    try {
      const res = await api.auth.me();
      setUser(res.user);
    } catch {
      // ignore
    }
  }, [user]);

  useEffect(() => {
    const token = getAuthToken();
    if (!token) return;
    let cancelled = false;
    void api.auth
      .me()
      .then((res) => {
        if (cancelled) return;
        setUser(res.user);
        if (res.user.state) {
          setSelectedState(res.user.state);
        }
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        const status = (err as { status?: number })?.status;
        if (status === 401 || status === 404) {
          setAuthToken(null);
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    void refreshCatalog();
  }, [refreshCatalog, user?.id]);

  useEffect(() => {
    const disconnect = createRealtimeConnection(
      (msg) => {
        if (
          msg.type === 'leaderboard:updated' ||
          msg.type === 'analytics:updated' ||
          msg.type === 'contest:enrolled' ||
          msg.type === 'payment:updated'
        ) {
          setRealtimeTick((t) => t + 1);
          void refreshCatalog();
        } else if (msg.type === 'lobby:updated' || msg.type === 'lobby:started') {
          setLatestLobbyEvent(msg.payload as unknown as BatchLobbySnapshot);
        }
      },
      (connected) => setWsConnected(connected)
    );
    return disconnect;
  }, [refreshCatalog]);

  useEffect(() => {
    if (realtimeTick === 0 || !user?.id) return;
    void api.auth
      .me()
      .then((res) => setUser(res.user))
      .catch(() => undefined);
  }, [realtimeTick, user?.id]);

  const handleStageModeChange = useCallback((active: boolean, tier?: StageTierTheme) => {
    setStageActive(active);
    setStageTier(tier);
  }, []);

  useEffect(() => {
    const syncRoute = () => setIsAdminRoute(checkIsAdminRoute());
    window.addEventListener('popstate', syncRoute);
    window.addEventListener('hashchange', syncRoute);
    return () => {
      window.removeEventListener('popstate', syncRoute);
      window.removeEventListener('hashchange', syncRoute);
    };
  }, []);

  function handleLogout() {
    setAuthToken(null);
    setUser(null);
    if (view === 'exam' || view === 'payment') {
      setView('overview');
    }
    void signOut(auth).catch(() => {});
    void refreshCatalog();
  }

  function handleAdminLogout() {
    setAdminToken(null);
    setAdminUser(null);
  }

  function handleExitAdminPortal() {
    window.history.pushState({}, '', '/');
    setIsAdminRoute(false);
  }

  async function handleSelectContestDirect(clickedContest: Contest) {
    let target = clickedContest;
    if (clickedContest._id.startsWith('preview-')) {
      const latest = await refreshCatalog();
      const matched = latest.find((c) => c.entryFeeInr === clickedContest.entryFeeInr) ?? latest[0];
      if (!matched) return;
      target = matched;
    }

    setSelectedContestId(target._id);
    if (user && target.isPaid) {
      setView('exam');
    } else {
      setView('payment');
    }
  }

  async function handleOpen100PackagePayment() {
    const pool = contests.length > 0 ? contests : await refreshCatalog();
    const pkg100 =
      pool.find((c) => c.entryFeeInr >= 100) ??
      pool[pool.length - 1];
    if (pkg100) {
      await handleSelectContestDirect(pkg100);
    }
  }

  const selectedContest =
    (selectedContestId ? contests.find((c) => c._id === selectedContestId) : null) ??
    contests[0] ??
    null;

  const tierClass = stageActive ? `stage-quiz-active ${stageTier ? `stage-${stageTier}` : ''}` : '';

  if (isAdminRoute) {
    return (
      <div className="min-h-[100dvh] stage-shell flex flex-col text-white">
        <main className="relative z-10 flex-1">
          <AdminDashboard
            user={adminUser}
            onAdminAuthenticated={(authenticatedAdmin) => {
              setAdminUser(authenticatedAdmin);
            }}
            onAdminLogout={handleAdminLogout}
            onExitPortal={handleExitAdminPortal}
            onDataChanged={() => {
              void refreshCatalog();
            }}
          />
        </main>
      </div>
    );
  }

  return (
    <div className={`stage-shell ${tierClass} flex flex-col text-white`}>
      {!stageActive && (
        <Navbar
          currentView={view}
          onNavigate={setView}
          onSelectContest={(c) => void handleSelectContestDirect(c)}
          user={user}
          contests={contests}
          onOpenAuth={() => setAuthModalOpen(true)}
          onOpenCameraCheck={() => setCameraModalOpen(true)}
          onLogout={handleLogout}
        />
      )}

      <main className={`relative z-10 flex-1 ${!stageActive ? 'pb-24' : ''}`}>
        {view === 'overview' && (
          <OverviewPage
            stats={stats}
            contests={contests}
            user={user}
            lang={lang}
            selectedState={selectedState}
            lastRealtimeTick={realtimeTick}
            onChangeLang={setLang}
            onChangeState={setSelectedState}
            onNavigate={setView}
            onOpenStudyHub={(tab) => {
              setStudyHubTab(tab);
              setView('studyhub');
            }}
            onSelectContest={(c) => void handleSelectContestDirect(c)}
            onOpenAuth={() => setAuthModalOpen(true)}
            onOpenCameraCheck={() => setCameraModalOpen(true)}
            onAuthenticated={(authenticatedUser) => {
              setUser(authenticatedUser);
            }}
            onRefreshProfile={() => {
              void refreshProfile();
            }}
          />
        )}

        {view === 'practice' && (
          <PracticeArena
            user={user}
            lang={lang}
            selectedState={selectedState}
            academicLaunch={academicLaunch}
            onOpenAcademic={() => setView('academic')}
            onChangeLang={setLang}
            onOpenAuth={() => setAuthModalOpen(true)}
            onPracticeCompleted={() => {
              void refreshProfile();
              void refreshCatalog();
            }}
            onStageModeChange={handleStageModeChange}
            onViewLeaderboard={() => setView('leaderboard')}
          />
        )}

        {view === 'academic' && (
          <AcademicPage
            lang={lang}
            initialSelection={academicLaunch?.selection ?? null}
            onChangeLang={setLang}
            onBackToPractice={() => setView('practice')}
            onStartAcademicPractice={(payload) => {
              setAcademicLaunch({
                selection: payload.selection,
                difficulty: payload.difficulty,
                questionCount: payload.questionCount,
                nonce: Date.now(),
              });
              setView('practice');
            }}
          />
        )}

        {view === 'studyhub' && (
          <StudyHubPage
            user={user}
            initialTab={studyHubTab}
            initialBatchCode={initialBatchCode}
            onOpenAuth={() => setAuthModalOpen(true)}
            onGoPractice={() => setView('practice')}
            onOpenAcademic={() => setView('academic')}
            onBack={() => setView('overview')}
          />
        )}

        {view === 'payment' && selectedContest && (
          <ContestPaymentPage
            contest={selectedContest}
            user={user}
            lastRealtimeTick={realtimeTick}
            onBack={() => setView('overview')}
            onOpenAuth={() => {
              setPendingContestFee(selectedContest.entryFeeInr);
              setAuthModalOpen(true);
            }}
            onPaymentUpdated={() => {
              void refreshCatalog();
              void refreshProfile();
            }}
            onEnterApprovedExam={(approvedContest) => {
              setSelectedContestId(approvedContest._id);
              setView('exam');
            }}
          />
        )}

        {view === 'exam' && selectedContest && (
          <ScholarshipContests
            contest={selectedContest}
            user={user}
            lang={lang}
            selectedState={selectedState}
            onChangeLang={setLang}
            wsConnected={wsConnected}
            latestLobbyEvent={latestLobbyEvent}
            onOpenAuth={() => {
              setPendingContestFee(selectedContest.entryFeeInr);
              setAuthModalOpen(true);
            }}
            onOpenCameraCheck={() => setCameraModalOpen(true)}
            onRequirePayment={(targetContest) => {
              setSelectedContestId(targetContest._id);
              setView('payment');
            }}
            onBackToHome={() => setView('overview')}
            onExamCompleted={() => {
              void refreshProfile();
              void refreshCatalog();
            }}
            onViewLeaderboard={(contestId) => {
              setLeaderboardContestId(contestId);
              setView('leaderboard');
            }}
            onStageModeChange={handleStageModeChange}
          />
        )}

        {view === 'leaderboard' && (
          <LeaderboardPage
            contests={contests}
            user={user}
            initialContestId={leaderboardContestId}
            lang={lang}
            wsConnected={wsConnected}
            lastRealtimeTick={realtimeTick}
            onImproveScore={() => setView('practice')}
            onEnterContest={(c) => void handleSelectContestDirect(c)}
            onOpenAuth={() => setAuthModalOpen(true)}
            onBack={() => setView('overview')}
          />
        )}

        {view === 'rewards' && (
          <RewardsReferralPage
            user={user}
            onOpenAuth={() => setAuthModalOpen(true)}
            onProfileUpdated={() => {
              void refreshProfile();
            }}
            onUnlock100Package={() => void handleOpen100PackagePayment()}
            lastRealtimeTick={realtimeTick}
          />
        )}

        {view === 'analytics' && (
          <AnalyticsPage
            user={user}
            contests={contests}
            onOpenAuth={() => setAuthModalOpen(true)}
            onGoPractice={() => setView('practice')}
            onOpenRewards={() => setView('rewards')}
            onUnlock100Package={() => void handleOpen100PackagePayment()}
            onProfileUpdated={() => {
              void refreshProfile();
            }}
            onEnterExamHall={(contestId) => {
              setSelectedContestId(contestId);
              void refreshCatalog();
              setView('exam');
            }}
            onViewLeaderboard={(contestId) => {
              setLeaderboardContestId(contestId);
              setView('leaderboard');
            }}
            onOpenStudyHub={() => {
              setStudyHubTab('revision');
              setView('studyhub');
            }}
            onLogout={handleLogout}
            lastRealtimeTick={realtimeTick}
          />
        )}
      </main>

      <AuthModal
        open={authModalOpen}
        selectedState={selectedState}
        initialReferralCode={initialReferralCode}
        onStateSelected={setSelectedState}
        onClose={() => {
          setAuthModalOpen(false);
          setPendingContestFee(null);
        }}
        onAuthenticated={async (authenticatedUser) => {
          setUser(authenticatedUser);
          const refreshed = await refreshCatalog();
          if (pendingContestFee !== null) {
            const matched = refreshed.find((c) => c.entryFeeInr === pendingContestFee);
            setPendingContestFee(null);
            if (matched) {
              setSelectedContestId(matched._id);
              setView(matched.isPaid ? 'exam' : 'payment');
            }
          }
        }}
      />

      <CameraCheckModal
        open={cameraModalOpen}
        lang={lang}
        onClose={() => setCameraModalOpen(false)}
      />

      <CertificateVerifierModal
        certCode={certVerifyCode}
        onClose={() => setCertVerifyCode(null)}
      />
    </div>
  );
}
