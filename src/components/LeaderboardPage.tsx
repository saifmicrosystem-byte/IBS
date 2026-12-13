import { FormEvent, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Award, QrCode, Search, ShieldCheck, Trophy } from 'lucide-react';
import refLbBannerImg from '../assets/images/ref_lb_banner.jpg';
import refLbTrophyTabImg from '../assets/images/ref_lb_trophy_tab.png';
import { api } from '../lib/api';
import { STAGE_I18N, type LangCode } from '../lib/i18n';
import { CertificateVerifierModal } from './CredentialModals';
import type {
  BatchLeaderboardEntry,
  BatchSummaryInfo,
  Contest,
  UserProfile,
  WinnersWallEntry,
} from '../types';

interface LeaderboardPageProps {
  contests: Contest[];
  user: UserProfile | null;
  initialContestId?: string;
  lang: LangCode;
  wsConnected: boolean;
  lastRealtimeTick: number;
  onImproveScore: () => void;
  onEnterContest?: (contest: Contest) => void;
  onOpenAuth: () => void;
  onBack: () => void;
}

type RowVisualState = 'idle' | 'r' | 'g' | 'fin' | 'win';

function fmtMs(ms: number, fallbackSec?: number): string {
  const sec = ms > 0 ? ms / 1000 : Math.max(0, fallbackSec ?? 0);
  const m = Math.floor(sec / 60);
  const rem = sec - m * 60;
  return `${m}:${rem < 10 ? '0' : ''}${rem.toFixed(2)}`;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

function formatContestTabLabel(contest: Contest): string {
  if (contest.entryFeeInr > 0) {
    return `₹${contest.entryFeeInr} Contest`;
  }
  return contest.title.length > 16 ? `${contest.title.slice(0, 15)}…` : contest.title;
}

export function LeaderboardPage({
  contests,
  user,
  initialContestId,
  lang,
  wsConnected,
  lastRealtimeTick,
  onImproveScore,
  onEnterContest,
  onOpenAuth,
  onBack,
}: LeaderboardPageProps) {
  const t = STAGE_I18N[lang];
  const [selectedContestId, setSelectedContestId] = useState<string>(initialContestId || '');
  const [selectedLevel, setSelectedLevel] = useState<number>(1);
  const [requestedBatch, setRequestedBatch] = useState<number | undefined>(undefined);

  const [entries, setEntries] = useState<BatchLeaderboardEntry[]>([]);
  const [batchSize, setBatchSize] = useState<number>(100);
  const [topShortlistCount, setTopShortlistCount] = useState<number>(10);
  const [qualifiersCount, setQualifiersCount] = useState<number>(1);
  const [isFinalLevel, setIsFinalLevel] = useState<boolean>(false);
  const [activeBatchNumber, setActiveBatchNumber] = useState<number>(1);
  const [filledCount, setFilledCount] = useState<number>(0);
  const [batchComplete, setBatchComplete] = useState<boolean>(false);
  const [totalPaidParticipants, setTotalPaidParticipants] = useState<number>(0);
  const [availableLevels, setAvailableLevels] = useState<number[]>([1, 2, 3, 4]);
  const [batchSummaries, setBatchSummaries] = useState<BatchSummaryInfo[]>([]);
  const [loading, setLoading] = useState<boolean>(true);

  // Animation states mirroring reference play() & FLIP reorder()
  const [rowVisuals, setRowVisuals] = useState<RowVisualState[]>([]);
  const [scanIndex, setScanIndex] = useState<number | null>(null);
  const [statusText, setStatusText] = useState<string>('Loading paid batch standings…');
  const [progressPct, setProgressPct] = useState<number>(0);
  const [qualVisible, setQualVisible] = useState<boolean>(false);
  const [sortedWinnersFirst, setSortedWinnersFirst] = useState<boolean>(false);

  const [lbMode, setLbMode] = useState<'batch' | 'wall'>('batch');
  const [winnersWall, setWinnersWall] = useState<WinnersWallEntry[]>([]);
  const [wallLoading, setWallLoading] = useState<boolean>(false);
  const [certLookupInput, setCertLookupInput] = useState<string>('');
  const [verifyCertCode, setVerifyCertCode] = useState<string | null>(null);

  const animRunRef = useRef<number>(0);
  const gridRef = useRef<HTMLElement | null>(null);
  const rowElMapRef = useRef<Map<string, HTMLDivElement>>(new Map());
  const prevTopsRef = useRef<Map<string, number> | null>(null);

  const sortedContests = useMemo(
    () => [...contests].sort((a, b) => a.entryFeeInr - b.entryFeeInr),
    [contests]
  );

  useEffect(() => {
    if (initialContestId) {
      setSelectedContestId(initialContestId);
      setRequestedBatch(undefined);
      setSelectedLevel(1);
    }
  }, [initialContestId]);

  const activeContestId = selectedContestId || sortedContests[0]?._id || '';
  const activeContest = sortedContests.find((c) => c._id === activeContestId) ?? sortedContests[0] ?? null;

  const loadBatchStandings = useCallback(async () => {
    if (!activeContestId) {
      setEntries([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const res = await api.contests.leaderboard(activeContestId, {
        batch: requestedBatch,
        level: selectedLevel,
      });
      setEntries(res.entries);
      setBatchSize(res.batchSize || (selectedLevel >= 2 ? 10 : 100));
      setTopShortlistCount(res.topShortlistCount || 10);
      setQualifiersCount(
        typeof res.qualifiersCount === 'number'
          ? res.qualifiersCount
          : selectedLevel >= 4
          ? 0
          : 1
      );
      setIsFinalLevel(Boolean(res.isFinalLevel ?? selectedLevel >= 4));
      setActiveBatchNumber(res.batchNumber || 1);
      setFilledCount(res.filledCount ?? res.entries.length);
      setBatchComplete(Boolean(res.batchComplete));
      setTotalPaidParticipants(res.totalPaidParticipants ?? res.entries.length);
      setAvailableLevels(res.availableLevels?.length ? res.availableLevels : [1, 2, 3, 4]);
      setBatchSummaries(res.batchSummaries || []);
    } catch {
      // ignore transient network errors
    } finally {
      setLoading(false);
    }
  }, [activeContestId, requestedBatch, selectedLevel]);

  useEffect(() => {
    void loadBatchStandings();
  }, [loadBatchStandings, lastRealtimeTick]);

  const loadWinnersWall = useCallback(async () => {
    setWallLoading(true);
    try {
      const res = await api.studyHub.getWinnersWall();
      setWinnersWall(res.winners);
    } catch {
      // ignore transient error
    } finally {
      setWallLoading(false);
    }
  }, []);

  useEffect(() => {
    if (lbMode === 'wall') {
      void loadWinnersWall();
    }
  }, [lbMode, loadWinnersWall, lastRealtimeTick]);

  function handleCertVerifySubmit(e: FormEvent) {
    e.preventDefault();
    const cleaned = certLookupInput.trim().toUpperCase();
    if (!cleaned) return;
    setVerifyCertCode(cleaned);
  }

  // Run reference 3-phase elimination animation when a 100-user batch is full,
  // or render live real-time fill progress while collecting up to 100 paid participants.
  const runBatchSequence = useCallback(async () => {
    const runId = ++animRunRef.current;
    const n = entries.length;
    setSortedWinnersFirst(false);

    if (loading && n === 0) {
      setStatusText('Loading paid participant batch…');
      setProgressPct(0);
      setQualVisible(false);
      setScanIndex(null);
      setRowVisuals([]);
      return;
    }

    if (!batchComplete) {
      setScanIndex(null);
      setQualVisible(false);
      setRowVisuals(Array.from({ length: n }, () => 'idle'));
      const pct = Math.min(99, Math.round((n / Math.max(1, batchSize)) * 100));
      setProgressPct(pct);
      if (isFinalLevel) {
        setStatusText(
          n === 0
            ? `🏆 0 / ${batchSize} Finalists Completed (Level 4 Finale #${activeBatchNumber}) — All 10 Finalists win Rank #1–#10 Prizes at ${batchSize}/${batchSize}`
            : `🏆 ${n} / ${batchSize} Finalists Completed (Level 4 Finale #${activeBatchNumber}) — ${batchSize - n} slots left before Rank #1–#10 Prizes unlock!`
        );
      } else if (selectedLevel === 1) {
        setStatusText(
          n === 0
            ? `⏳ 0 / ${batchSize} Paid Users Completed (Batch #${activeBatchNumber}) — Top ${topShortlistCount} shortlist & #1 Winner advances to Level 2`
            : `⏳ ${n} / ${batchSize} Paid Users Completed (Batch #${activeBatchNumber}) — ${batchSize - n} slots left before Top ${topShortlistCount} → #1 Winner selection`
        );
      } else {
        setStatusText(
          n === 0
            ? `⏳ 0 / ${batchSize} Winners Completed (Level ${selectedLevel} Batch #${activeBatchNumber}) — #1 Winner advances to Level ${selectedLevel + 1}`
            : `⏳ ${n} / ${batchSize} Winners Completed (Level ${selectedLevel} Batch #${activeBatchNumber}) — ${batchSize - n} slots left before #1 Winner advances to Level ${selectedLevel + 1}`
        );
      }
      return;
    }

    // Batch is complete: Levels 1-3 pick #1 Winner; Level 4 Grand Finale awards Rank #1-#10 Prizes!
    const byRankIndices = entries
      .map((_, i) => i)
      .sort((a, b) => entries[a].rank - entries[b].rank);
    const shortlistIndices = byRankIndices.slice(0, topShortlistCount);
    const finalWinnerCount = isFinalLevel ? Math.min(n, topShortlistCount) : qualifiersCount;
    const winIndices = byRankIndices.slice(0, finalWinnerCount);
    const loseIndicesReversed = byRankIndices.slice(topShortlistCount).reverse();
    const reduce =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    setQualVisible(false);
    setScanIndex(null);
    setRowVisuals(Array.from({ length: n }, () => 'idle'));
    setStatusText('Ready');
    setProgressPct(0);
    await sleep(300);
    if (runId !== animRunRef.current) return;

    if (!reduce) {
      // Phase 1: 3s scan across all participants with red/green flicker
      const t0 = performance.now();
      const dur = 3000;
      while (performance.now() - t0 < dur) {
        if (runId !== animRunRef.current) return;
        const pr = (performance.now() - t0) / dur;
        const ix = Math.min(n - 1, Math.floor(pr * n));
        setScanIndex(ix);
        setRowVisuals(Array.from({ length: n }, () => (Math.random() < 0.5 ? 'r' : 'g')));
        setStatusText(`🔍 Scanning ${ix + 1} / ${n} participants…`);
        setProgressPct(Math.round(pr * 100));
        await sleep(100);
      }

      // Phase 2: Lock out participants outside Top 10 (only needed when batch > 10, i.e., Level 1)
      const lockedSet = new Set<number>();
      let left = n;
      setScanIndex(null);
      for (let k = 0; k < loseIndicesReversed.length; k += 2) {
        if (runId !== animRunRef.current) return;
        const chunk = loseIndicesReversed.slice(k, k + 2);
        chunk.forEach((idx) => {
          lockedSet.add(idx);
          left -= 1;
        });
        setRowVisuals(
          Array.from({ length: n }, (_, i) => {
            if (lockedSet.has(i)) return 'fin';
            return Math.random() < 0.5 ? 'r' : 'g';
          })
        );
        setStatusText(`⏳ Shortlisting Top ${topShortlistCount} fastest accurate… ${left} still in the race`);
        setProgressPct(Math.round((left / n) * 100));
        await sleep(75);
      }

      // Phase 3: Top 10 suspense flicker -> finalize Level Winner or Grand Finale Ranks 1-10
      for (let f = 0; f < 7; f++) {
        if (runId !== animRunRef.current) return;
        const isRedTick = f % 2 === 0;
        setRowVisuals(
          Array.from({ length: n }, (_, i) => {
            if (shortlistIndices.includes(i)) return isRedTick ? 'r' : 'g';
            return 'fin';
          })
        );
        setStatusText(
          isFinalLevel
            ? `🏆 Ranking ${finalWinnerCount} Grand Finalists for Rank #1–#${finalWinnerCount} Prizes…`
            : `⏳ Top ${Math.min(n, topShortlistCount)} shortlisted — picking #1 Winner for Level ${selectedLevel + 1}…`
        );
        setProgressPct(Math.round((Math.max(1, finalWinnerCount) / n) * 100));
        await sleep(130);
      }
    }

    if (runId !== animRunRef.current) return;

    // Final State
    const winSet = new Set(winIndices);
    setScanIndex(null);
    setRowVisuals(Array.from({ length: n }, (_, i) => (winSet.has(i) ? 'win' : 'fin')));
    setStatusText(
      isFinalLevel
        ? `🏆 Level 4 Grand Finale Complete — All ${finalWinnerCount} Finalists awarded Rank #1–#${finalWinnerCount} Prizes!`
        : selectedLevel === 1
        ? `✅ Top ${topShortlistCount} Shortlisted — Rank #1 Winner advances to Level 2!`
        : `✅ Level ${selectedLevel} Batch #${activeBatchNumber} Complete — Rank #1 Winner advances to Level ${selectedLevel + 1}!`
    );
    setProgressPct(100);
    setQualVisible(true);
  }, [entries, loading, batchComplete, batchSize, activeBatchNumber, topShortlistCount, qualifiersCount, selectedLevel, isFinalLevel]);

  useEffect(() => {
    void runBatchSequence();
    return () => {
      animRunRef.current += 1;
    };
  }, [runBatchSequence]);

  const orderedIndices = useMemo(() => {
    const base = entries.map((_, i) => i);
    if (!sortedWinnersFirst) return base;
    return base.sort((a, b) => entries[a].rank - entries[b].rank || a - b);
  }, [entries, sortedWinnersFirst]);

  // FLIP smooth row reorder animation when toggling "Winners first" <-> "Original order"
  useLayoutEffect(() => {
    const prevTops = prevTopsRef.current;
    if (!prevTops) return;
    prevTopsRef.current = null;
    for (const [id, el] of rowElMapRef.current.entries()) {
      const oldTop = prevTops.get(id);
      if (oldTop === undefined) continue;
      const d = oldTop - el.getBoundingClientRect().top;
      if (d && typeof el.animate === 'function') {
        el.animate(
          [{ transform: `translateY(${d}px)` }, { transform: 'none' }],
          { duration: 750, easing: 'cubic-bezier(.2,.8,.2,1)' }
        );
      }
    }
  }, [orderedIndices]);

  function handleToggleSort() {
    const tops = new Map<string, number>();
    for (const [id, el] of rowElMapRef.current.entries()) {
      tops.set(id, el.getBoundingClientRect().top);
    }
    prevTopsRef.current = tops;
    setSortedWinnersFirst((prev) => !prev);
    gridRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function handleReplay() {
    window.scrollTo({ top: 0, behavior: 'smooth' });
    void runBatchSequence();
  }

  const topTenWinners = useMemo(
    () => [...entries].sort((a, b) => a.rank - b.rank).slice(0, topShortlistCount),
    [entries, topShortlistCount]
  );

  const userEntry = useMemo(
    () => (user ? entries.find((e) => e.userId === user.id) ?? null : null),
    [entries, user]
  );

  const userQualifiedInBatch = Boolean(
    userEntry && batchComplete && userEntry.qualifiedNextLevel
  );

  const launchNextLevelContest = useMemo(() => {
    if (!userQualifiedInBatch || !userEntry) return null;
    const cid = userEntry.contestId || activeContest?._id;
    return sortedContests.find((c) => c._id === cid) ?? activeContest ?? null;
  }, [userQualifiedInBatch, userEntry, activeContest, sortedContests]);

  return (
    <div className="font-poppins max-w-[540px] sm:max-w-3xl mx-auto px-2.5 sm:px-4 pt-1 pb-6 space-y-3">
      {/* 1. Reference Leaderboard Hero Banner */}
      <section className="-mx-2.5 sm:mx-0 sm:rounded-2xl overflow-hidden">
        <img
          src={refLbBannerImg}
          alt="Leaderboard — 100-User Batch Selection"
          referrerPolicy="no-referrer"
          className="w-full aspect-[1024/202] object-cover block"
        />
      </section>

      {/* Top Mode Switcher: Live Contest Batches vs Winners Wall & Certificate Verify */}
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => setLbMode('batch')}
          className={`ibs-lb-tab min-h-[42px] px-3 py-1.5 flex items-center justify-center gap-1.5 text-xs sm:text-sm font-bold whitespace-nowrap ${
            lbMode === 'batch' ? 'is-active' : ''
          }`}
        >
          <Trophy className="w-4 h-4 shrink-0" />
          <span>Live Batch Race</span>
        </button>
        <button
          type="button"
          onClick={() => setLbMode('wall')}
          className={`ibs-lb-tab min-h-[42px] px-3 py-1.5 flex items-center justify-center gap-1.5 text-xs sm:text-sm font-bold whitespace-nowrap ${
            lbMode === 'wall' ? 'is-active' : ''
          }`}
        >
          <Award className="w-4 h-4 shrink-0" />
          <span>Winners Wall &amp; Verify</span>
        </button>
      </div>

      {lbMode === 'wall' ? (
        <section className="space-y-3">
          {/* Public Certificate Verification Form */}
          <form onSubmit={handleCertVerifySubmit} className="ibs-ref-bar p-3.5 sm:p-4 space-y-2.5">
            <div className="flex items-center gap-2">
              <QrCode className="w-4 h-4 text-[#ffd34d] shrink-0" />
              <div className="min-w-0">
                <h2 className="text-sm font-extrabold text-white">
                  Verify Official IBS Certificate
                </h2>
                <p className="text-[11px] text-[#bfdbfe]">
                  Enter any Certificate ID (e.g. IBS-SCH-...) or click Verify on any merit winner below
                </p>
              </div>
            </div>
            <div className="flex gap-2">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-[#93c5fd] absolute left-3 top-3" />
                <input
                  type="text"
                  required
                  value={certLookupInput}
                  onChange={(e) => setCertLookupInput(e.target.value)}
                  placeholder="Enter Certificate Code (IBS-SCH-...)"
                  className="stage-input w-full min-h-[42px] pl-9 pr-3 py-2 text-xs font-mono uppercase"
                />
              </div>
              <button
                type="submit"
                className="stage-btn-gold min-h-[42px] px-4 py-2 text-xs font-black whitespace-nowrap shrink-0"
              >
                Verify ID
              </button>
            </div>
          </form>

          {/* Verified Merit Winners List */}
          <div className="ibs-lb-tbl p-4 space-y-2.5">
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-white/10">
              <h2 className="text-sm sm:text-base font-extrabold text-white flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-[#4ade80] shrink-0" />
                <span>Verified Scholarship Merit Wall</span>
              </h2>
              <span className="text-[11px] font-mono text-[#93c5fd] tabular-nums">
                {winnersWall.length} Verified
              </span>
            </div>

            {wallLoading ? (
              <div className="py-8 text-center text-xs text-[#bfdbfe]">
                Loading verified scholarship winners...
              </div>
            ) : winnersWall.length === 0 ? (
              <div className="py-8 text-center text-xs text-[#bfdbfe]">
                No verified scholarship contest submissions yet. Join any contest to feature your QR-verified rank!
              </div>
            ) : (
              <div className="space-y-2">
                {winnersWall.map((w) => (
                  <div
                    key={w.attemptId}
                    className="rounded-xl bg-[#050a3a]/80 border border-[#5a9bff]/45 p-3 flex flex-wrap items-center justify-between gap-2"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <p className="text-xs sm:text-sm font-extrabold text-white truncate">
                        {w.userName}{' '}
                        <span className="text-[11px] font-semibold text-[#ffd34d]">
                          · Level {w.level} Rank #{w.rank}
                        </span>
                      </p>
                      <p className="text-[11px] text-[#bfdbfe] truncate">
                        {w.contestTitle} · {w.state} · {w.score}/{w.maxScore} ({w.accuracy}%)
                      </p>
                      <p className="font-mono text-[10px] text-[#93c5fd]">{w.certCode}</p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {w.scholarshipAwardInr > 0 && (
                        <span className="font-mono text-xs sm:text-sm font-black text-[#4ade80] tabular-nums">
                          ₹{w.scholarshipAwardInr.toLocaleString('en-IN')}
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => setVerifyCertCode(w.certCode)}
                        className="stage-btn min-h-[34px] px-3 py-1 text-[11px] font-bold text-[#ffd34d] whitespace-nowrap"
                      >
                        Verify QR
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      ) : (
      <>

      {/* 2. Package Contest Tabs: ₹30 Contest | ₹50 Contest | ₹100 Contest */}
      <section aria-label="Leaderboard Contest Tabs" className="space-y-2">
        <div className="ibs-batch-tabs">
          {sortedContests.map((contest) => {
            const active = activeContestId === contest._id;
            return (
              <button
                key={contest._id}
                type="button"
                onClick={() => {
                  setSelectedContestId(contest._id);
                  setRequestedBatch(undefined);
                  setSelectedLevel(1);
                }}
                className={`ibs-batch-tab ${active ? 'is-active' : ''}`}
              >
                {active && (
                  <img
                    src={refLbTrophyTabImg}
                    alt=""
                    aria-hidden="true"
                    referrerPolicy="no-referrer"
                    className="w-4 h-4 object-contain mix-blend-lighten shrink-0"
                  />
                )}
                <span>{formatContestTabLabel(contest)}</span>
              </button>
            );
          })}
        </div>

        {/* Batch & Level Switchers when multiple batches or Next Level exist */}
        {(batchSummaries.length > 1 || availableLevels.length > 1) && (
          <div className="flex flex-wrap items-center justify-between gap-2 px-1">
            {batchSummaries.length > 1 && (
              <div className="flex flex-wrap items-center gap-1.5">
                {batchSummaries.map((b) => (
                  <button
                    key={b.batchNumber}
                    type="button"
                    onClick={() => setRequestedBatch(b.batchNumber)}
                    className={`min-h-[34px] px-3 py-1 rounded-full text-xs font-bold border transition-all ${
                      activeBatchNumber === b.batchNumber
                        ? 'bg-[#ffd34d] border-[#fff3b0] text-[#241300]'
                        : 'bg-[#0c1a72] border-[#3d6bff] text-[#dbe4ff] hover:border-[#7eb8ff]'
                    }`}
                  >
                    Batch #{b.batchNumber} ({b.filledCount}/{batchSize}
                    {b.isComplete ? ' ✔' : ''})
                  </button>
                ))}
              </div>
            )}

            {availableLevels.length > 1 && (
              <div className="flex flex-wrap items-center gap-1.5">
                {availableLevels.map((lvl) => {
                  const lbl =
                    lvl === 1
                      ? 'L1 · 100→10→1'
                      : lvl >= 4
                      ? 'L4 · Finale (10)'
                      : `L${lvl} · 10→1`;
                  return (
                    <button
                      key={lvl}
                      type="button"
                      onClick={() => {
                        setSelectedLevel(lvl);
                        setRequestedBatch(undefined);
                      }}
                      className={`min-h-[34px] px-3 py-1 rounded-full text-xs font-bold border transition-all ${
                        selectedLevel === lvl
                          ? 'bg-[#1faa59] border-[#5dffa0] text-white'
                          : 'bg-[#0c1a72] border-[#3d6bff] text-[#dbe4ff] hover:border-[#7eb8ff]'
                      }`}
                    >
                      {lbl}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </section>

      {/* 3. Reference Status Card (.status + #stx + .pbar + .legend) */}
      <section className="ibs-batch-status space-y-1.5">
        <div className="flex items-start justify-between gap-2">
          <div id="stx" aria-live="polite" className="text-sm sm:text-base font-bold text-white leading-snug">
            {statusText}
          </div>
          <span className="shrink-0 text-[10px] sm:text-xs font-mono font-bold px-2 py-0.5 rounded-full bg-white/10 border border-[#6e96ff]/50 text-[#ffd34d] tabular-nums">
            {filledCount}/{batchSize}
          </span>
        </div>

        <progress
          value={progressPct}
          max={100}
          aria-label="Tournament batch qualification progress"
          className="ibs-batch-progress"
        />

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="ibs-batch-legend">
            <span className="ibs-batch-legend-g">
              {isFinalLevel
                ? 'Rank #1–#10 Finalist Prize Winners'
                : selectedLevel === 1
                ? `Winner (#1 of Top ${topShortlistCount} → Level 2)`
                : `Winner (#1 of ${batchSize} → Level ${selectedLevel + 1})`}
            </span>
            {!isFinalLevel && <span className="ibs-batch-legend-r">Not advancing</span>}
          </div>
          <span className="text-[10.5px] font-mono text-[#93c5fd] tabular-nums">
            {wsConnected ? '● Live Sync' : '● Synced'} · Total Entries: {totalPaidParticipants}
          </span>
        </div>
      </section>

      {/* Your Position Strip (Real Authenticated User) */}
      {user ? (
        userEntry ? (
          <div
            className={`stage-subcard px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs ${
              userQualifiedInBatch
                ? 'border-[#5dffa0] bg-[#0b4d2a]/85 text-[#e9ffe0]'
                : 'border-[#6a5dff] bg-[#0e1a70]/90 text-white'
            }`}
          >
            <div className="flex items-center gap-2 min-w-0">
              <span className="font-bold text-[#ffd34d]">You (Slot #{userEntry.slotNumber}):</span>
              <span className="font-mono font-bold tabular-nums">
                Score {userEntry.score}/{userEntry.maxScore} · {fmtMs(userEntry.timeTakenMs, userEntry.timeTakenSec)} · Rank #{userEntry.rank}
                {isFinalLevel && batchComplete && userEntry.scholarshipAwardInr > 0
                  ? ` · Prize ₹${userEntry.scholarshipAwardInr.toLocaleString('en-IN')}`
                  : ''}
              </span>
            </div>
            {!isFinalLevel && userEntry.level < 4 && userQualifiedInBatch && launchNextLevelContest && onEnterContest && (
              <button
                type="button"
                onClick={() => onEnterContest(launchNextLevelContest)}
                className="stage-btn-gold min-h-[34px] px-3 py-1 text-xs font-black"
              >
                🚀 Enter Level {userEntry.level + 1} →
              </button>
            )}
          </div>
        ) : (
          <div className="stage-subcard px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-[#dbe4ff]">
              {selectedLevel === 1
                ? `Complete the 5-question paid exam to claim your slot inside Batch #${activeBatchNumber} (100 users max).`
                : isFinalLevel
                ? `Level 4 Grand Finale gathers 10 Level-3 Champions. All 10 Finalists receive Rank #1–#10 Scholarship Prizes!`
                : `Level ${selectedLevel} gathers 10 Level-${selectedLevel - 1} Winners. Rank #1 advances to Level ${selectedLevel + 1}!`}
            </span>
            {selectedLevel === 1 && activeContest && onEnterContest && (
              <button
                type="button"
                onClick={() => onEnterContest(activeContest)}
                className="stage-btn-gold min-h-[34px] px-3 py-1 text-xs font-bold"
              >
                Join Contest →
              </button>
            )}
          </div>
        )
      ) : (
        <div className="stage-subcard px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="text-[#dbe4ff]">Sign in to track your rank &amp; Next Level qualification.</span>
          <button type="button" onClick={onOpenAuth} className="stage-btn-gold min-h-[34px] px-3 py-1 text-xs font-bold">
            Sign In
          </button>
        </div>
      )}

      {/* 4. Top 10 / Grand Finale / Next-Level Winner Panel */}
      {qualVisible && batchComplete && topTenWinners.length > 0 && (
        <section aria-label="Tournament Winners Panel" className="ibs-batch-qual space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-[15px] font-bold text-[#b9ffd2]">
              {isFinalLevel
                ? `🏆 Level 4 Grand Finale — 10 Prize Winners (Batch #${activeBatchNumber})`
                : selectedLevel === 1
                ? `🏆 Top ${topShortlistCount} Shortlist · #1 Winner Advances to Level 2 (Batch #${activeBatchNumber})`
                : `🏆 Level ${selectedLevel} Standings · #1 Winner Advances to Level ${selectedLevel + 1} (Batch #${activeBatchNumber})`}
            </h2>
            {!isFinalLevel && selectedLevel < 4 && launchNextLevelContest && onEnterContest && (
              <button
                type="button"
                onClick={() => onEnterContest(launchNextLevelContest)}
                className="stage-btn-gold min-h-[36px] px-3.5 py-1 text-xs font-black"
              >
                🚀 Enter Level {selectedLevel + 1} Exam →
              </button>
            )}
          </div>

          <div className="space-y-1">
            {topTenWinners.map((winner, r) => {
              const isChampion = isFinalLevel ? true : winner.qualifiedNextLevel || r === 0;
              const isFirst = r === 0;
              const prizeInr = winner.scholarshipAwardInr ?? 0;
              return (
                <div
                  key={winner.attemptId}
                  className={`ibs-batch-qi ${
                    isFirst
                      ? 'ring-2 ring-[#ffd34d] bg-[#14532d]/90 rounded-xl px-2'
                      : isFinalLevel
                      ? 'bg-[#0e4429]/75 border border-[#4ade80]/30 rounded-xl px-2'
                      : 'opacity-90'
                  }`}
                >
                  <b className="ibs-batch-qi-rank">{r + 1}</b>
                  <span className="flex-1 text-[13px] font-semibold text-white truncate">
                    {winner.userName}
                    {user && winner.userId === user.id ? ' (You)' : ''}
                    <span
                      className={`ml-1.5 text-[10px] font-extrabold ${
                        isFirst || isFinalLevel ? 'text-[#ffd34d]' : 'text-[#93c5fd]'
                      }`}
                    >
                      {isFinalLevel
                        ? `· 🏆 Rank #${r + 1} Prize`
                        : isChampion
                        ? `· ✔ WINNER → Level ${selectedLevel + 1}`
                        : selectedLevel === 1
                        ? '· Top 10'
                        : `· Level ${selectedLevel}`}
                    </span>
                  </span>
                  <span className="text-[11px] font-mono text-[#b9ffd2] tabular-nums shrink-0">
                    {winner.correctCount}/{winner.totalQuestions} · {winner.score}pts
                  </span>
                  {isFinalLevel && prizeInr > 0 && (
                    <span className="text-[12px] font-mono font-black text-[#4ade80] tabular-nums shrink-0">
                      ₹{prizeInr.toLocaleString('en-IN')}
                    </span>
                  )}
                  <i className="not-italic text-[13px] font-bold text-[#ffd34d] tabular-nums shrink-0">
                    {fmtMs(winner.timeTakenMs, winner.timeTakenSec)}
                  </i>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* 5. Animated Participant Batch Grid (#grid) */}
      <section ref={gridRef} aria-label="Paid Participants Batch Grid" className="flex flex-col gap-1.5 my-3">
        {loading && entries.length === 0 ? (
          <div className="ibs-lb-tbl py-10 text-center text-xs sm:text-sm text-[#b9c3ff]">
            Loading real paid participant standings…
          </div>
        ) : entries.length === 0 ? (
          <div className="ibs-lb-tbl py-10 px-4 text-center space-y-3">
            <p className="text-sm font-bold text-white">
              0 / {batchSize} {isFinalLevel ? 'Finalists' : selectedLevel >= 2 ? `Level ${selectedLevel - 1} Winners` : 'Paid Participants'} in Level {selectedLevel} Batch #{activeBatchNumber} yet.
            </p>
            <p className="text-xs text-[#93c5fd] max-w-md mx-auto">
              {isFinalLevel
                ? `Once 10 Level-3 Champions complete Level 4 Grand Finale, all 10 Finalists receive their Rank #1–#10 Scholarship Prizes automatically!`
                : selectedLevel === 1
                ? `Every Admin-approved paid user gets 5 questions and joins this 100-slot batch. Once 100 paid users finish, Top 10 are shortlisted and Rank #1 Winner advances to Level 2!`
                : `10 Winners from Level ${selectedLevel - 1} form this Level ${selectedLevel} batch. Rank #1 Winner advances to Level ${selectedLevel + 1}!`}
            </p>
            {selectedLevel === 1 && activeContest && onEnterContest && (
              <button
                type="button"
                onClick={() => onEnterContest(activeContest)}
                className="stage-btn-gold min-h-[42px] px-5 py-2 text-xs font-black"
              >
                Enter ₹{activeContest.entryFeeInr} Contest &amp; Claim Slot #1 →
              </button>
            )}
          </div>
        ) : (
          orderedIndices.map((idx) => {
            const entry = entries[idx];
            const vis = rowVisuals[idx] ?? 'idle';
            const isScanning = scanIndex === idx;
            const isWin = vis === 'win';
            const isFin = vis === 'fin';
            const isRed = vis === 'r' || isFin;
            const isGreen = vis === 'g' || isWin;
            const isPendingWait = !batchComplete;
            const isSelf = Boolean(user && entry.userId === user.id);

            const rowClasses = [
              'ibs-batch-row',
              isRed ? 'is-red' : '',
              isGreen ? 'is-green' : '',
              isScanning ? 'is-scan' : '',
              isFin ? 'is-fin' : '',
              isWin ? 'is-win' : '',
              isPendingWait ? 'is-pending-st' : '',
              isSelf && !isRed && !isGreen ? 'ring-2 ring-[#ffd34d]' : '',
            ]
              .filter(Boolean)
              .join(' ');

            return (
              <div
                key={entry.attemptId}
                ref={(el) => {
                  if (el) {
                    rowElMapRef.current.set(entry.attemptId, el);
                  } else {
                    rowElMapRef.current.delete(entry.attemptId);
                  }
                }}
                className={rowClasses}
              >
                <span className={`ibs-batch-sn tabular-nums ${isWin ? 'is-rank' : ''}`}>
                  {isWin ? entry.rank : `#${entry.slotNumber}`}
                </span>

                <span className="ibs-batch-av" aria-hidden="true">
                  {entry.userName.trim().charAt(0).toUpperCase() || 'S'}
                </span>

                <div className="ibs-batch-nm">
                  <p className="text-[13px] font-semibold text-white truncate">
                    {entry.userName}
                    {isSelf && <span className="ml-1.5 text-[10px] font-bold text-[#ffd34d]">(You)</span>}
                  </p>
                  <p className="text-[10px] font-mono text-[#cbd5ff]/85 tabular-nums truncate">
                    {entry.correctCount}/{entry.totalQuestions} Correct · {entry.score} pts
                  </p>
                </div>

                <span className="ibs-batch-tm">{fmtMs(entry.timeTakenMs, entry.timeTakenSec)}</span>

                <span className="ibs-batch-st">
                  {isWin ? (
                    isFinalLevel ? (
                      <>
                        🏆 RANK #{entry.rank}
                        <small className="block text-[8.5px] font-extrabold text-[#ffd34d]">
                          ₹{(entry.scholarshipAwardInr ?? 0).toLocaleString('en-IN')}
                        </small>
                      </>
                    ) : (
                      <>
                        ✔ WINNER
                        <small className="block text-[8.5px] font-bold">Level {selectedLevel + 1} ➜</small>
                      </>
                    )
                  ) : isFin ? (
                    selectedLevel === 1 && entry.isProvisionalTopTen ? (
                      <>
                        ★ TOP {topShortlistCount}
                        <small className="block text-[8.5px] font-semibold">Finalist</small>
                      </>
                    ) : (
                      '✕ OUT'
                    )
                  ) : isPendingWait ? (
                    <>
                      Rank #{entry.rank}
                      <small className="block text-[8.5px] font-semibold">
                        {isFinalLevel
                          ? 'Prize Rank'
                          : selectedLevel === 1 && entry.isProvisionalTopTen
                          ? `In Top ${topShortlistCount}`
                          : 'In Race'}
                      </small>
                    </>
                  ) : null}
                </span>
              </div>
            );
          })
        )}

        {/* Open Batch Slots Notice when < batchSize Participants */}
        {!batchComplete && filledCount > 0 && (
          <div className="stage-subcard p-3.5 mt-1 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-[#cbd5ff]">
              <strong className="text-[#ffd34d] tabular-nums">{batchSize - filledCount} slots open</strong> in Level {selectedLevel} Batch #{activeBatchNumber}.{' '}
              {isFinalLevel
                ? `Rank #1–#10 Scholarship Prizes unlock automatically at ${batchSize}/${batchSize}!`
                : selectedLevel === 1
                ? `Top ${topShortlistCount} shortlist & #1 Winner selection triggers automatically at ${batchSize}/${batchSize}!`
                : `#1 Winner advances to Level ${selectedLevel + 1} automatically at ${batchSize}/${batchSize}!`}
            </span>
            {selectedLevel === 1 && activeContest && onEnterContest && (
              <button
                type="button"
                onClick={() => onEnterContest(activeContest)}
                className="stage-btn-gold min-h-[36px] px-3.5 py-1.5 text-xs font-bold"
              >
                Participate Now →
              </button>
            )}
          </div>
        )}
      </section>

      {/* 6. Reference Replay & FLIP Winners-First Controls */}
      {batchComplete && entries.length > 0 && (
        <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
          <button type="button" onClick={handleReplay} className="ibs-batch-ctrl-btn">
            🔄 Replay Selection
          </button>
          {qualVisible && (
            <button type="button" onClick={handleToggleSort} className="ibs-batch-ctrl-btn">
              {sortedWinnersFirst ? '↩ Original order' : '⬆ Winners first'}
            </button>
          )}
        </div>
      )}

      {/* Bottom Action Bar */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
        <button
          type="button"
          onClick={onImproveScore}
          className="ibs-lb-imp min-h-[44px] py-2.5 text-xs sm:text-sm font-bold text-white"
        >
          ⚡ Practice Free Quiz to Improve Speed →
        </button>
        <button
          type="button"
          onClick={onBack}
          className="stage-btn min-h-[44px] py-2.5 text-xs sm:text-sm"
        >
          {t.back}
        </button>
      </div>
      </>
      )}

      <CertificateVerifierModal
        certCode={verifyCertCode}
        onClose={() => setVerifyCertCode(null)}
      />
    </div>
  );
}
