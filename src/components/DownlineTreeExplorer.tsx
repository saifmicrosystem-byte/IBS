import { useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Copy,
  Check,
  GitBranch,
  Layers,
  Network,
  Search,
  Sparkles,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { getReferralLevelTitle } from '../lib/referralLevels';
import type { AccountTier, DownlineLevelGroup, DownlineMemberNode } from '../types';

export interface DownlineRootSummary {
  id: number;
  name: string;
  referralCode?: string;
  accountTier: AccountTier;
  currentRankTitle: string;
  directReferralsCount: number;
  totalTeamSize: number;
  teamPaidVolumeInr: number;
  state?: string;
}

interface DownlineTreeExplorerProps {
  rootUser: DownlineRootSummary;
  teamByLevel: DownlineLevelGroup[];
  downlineNodes?: DownlineMemberNode[];
  maxCommissionLevels: number;
  isReferralUnlocked: boolean;
  incomeBreakdown?: {
    activeDownlineIncomeInr: number;
    deletedOrLegacyIncomeInr: number;
    totalReferralEarnedInr: number;
  };
  loading?: boolean;
  onUnlockClick?: () => void;
  initialViewMode?: 'levels' | 'tree';
}

type ViewMode = 'levels' | 'tree';
type TreeStyle = 'branch' | 'chart';
type TierFilter = 'all' | 'associate' | 'student' | 'none';

function formatTierLabel(tier?: AccountTier): string {
  if (tier === 'associate') return 'Official Associate (₹100)';
  if (tier === 'student') return 'Student (₹30–₹50)';
  return 'Free Account';
}

function formatTierShort(tier?: AccountTier): string {
  if (tier === 'associate') return 'Associate ₹100';
  if (tier === 'student') return 'Student';
  return 'Free';
}

function getTierTextColor(tier?: AccountTier): string {
  if (tier === 'associate') return 'text-[#4ade80]';
  if (tier === 'student') return 'text-[#7dd3fc]';
  return 'text-[#94a3b8]';
}

function getLevelAccentHex(level: number): string {
  if (level === 1) return '#38bdf8';
  if (level === 2) return '#c084fc';
  if (level === 3) return '#fbbf24';
  if (level === 4) return '#4ade80';
  return '#93c5fd';
}

function formatShortDate(raw: string): string {
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: '2-digit',
  });
}

export function DownlineTreeExplorer({
  rootUser,
  teamByLevel,
  downlineNodes,
  maxCommissionLevels,
  isReferralUnlocked,
  incomeBreakdown,
  loading = false,
  onUnlockClick,
  initialViewMode = 'levels',
}: DownlineTreeExplorerProps) {
  const [viewMode, setViewMode] = useState<ViewMode>(initialViewMode);
  const [treeStyle, setTreeStyle] = useState<TreeStyle>('branch');
  const [selectedLevelFilter, setSelectedLevelFilter] = useState<number | 'all'>('all');
  const [tierFilter, setTierFilter] = useState<TierFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedMemberId, setSelectedMemberId] = useState<number | null>(null);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  // Build normalized flat list of nodes (with fallback to teamByLevel if downlineNodes omitted)
  const allNodes = useMemo<DownlineMemberNode[]>(() => {
    if (downlineNodes && downlineNodes.length > 0) {
      return downlineNodes;
    }
    const merged: DownlineMemberNode[] = [];
    for (const grp of teamByLevel) {
      for (const m of grp.members) {
        merged.push({
          ...m,
          level: m.level || grp.level,
          parentUserId: m.parentUserId || rootUser.id,
          parentName: m.parentName || rootUser.name,
        });
      }
    }
    return merged;
  }, [downlineNodes, teamByLevel, rootUser.id, rootUser.name]);

  const nodeById = useMemo(() => {
    const map = new Map<number, DownlineMemberNode>();
    for (const n of allNodes) {
      map.set(n.id, n);
    }
    return map;
  }, [allNodes]);

  const childrenByParentId = useMemo(() => {
    const map = new Map<number, DownlineMemberNode[]>();
    for (const n of allNodes) {
      const pid = n.level === 1 ? rootUser.id : n.parentUserId;
      const arr = map.get(pid) || [];
      arr.push(n);
      map.set(pid, arr);
    }
    return map;
  }, [allNodes, rootUser.id]);

  // Expansion state for Tree Genealogy View (0 / rootUser.id always expanded by default, plus L1 nodes if team <= 30)
  const [expandedIds, setExpandedIds] = useState<Set<number>>(() => new Set([rootUser.id]));

  useEffect(() => {
    // Auto-expand root and Level 1 parents when data first arrives and team isn't huge
    setExpandedIds((prev) => {
      const next = new Set(prev);
      next.add(rootUser.id);
      if (allNodes.length <= 40) {
        for (const n of allNodes) {
          if (n.level <= 2 && (childrenByParentId.get(n.id)?.length ?? 0) > 0) {
            next.add(n.id);
          }
        }
      }
      return next;
    });
  }, [rootUser.id, allNodes, childrenByParentId]);

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const matchingNodeIds = useMemo(() => {
    const set = new Set<number>();
    if (!normalizedQuery && tierFilter === 'all') return set;
    for (const n of allNodes) {
      const matchesTier = tierFilter === 'all' || (n.accountTier ?? 'none') === tierFilter;
      const matchesQuery =
        !normalizedQuery ||
        n.name.toLowerCase().includes(normalizedQuery) ||
        String(n.id) === normalizedQuery.replace(/^#/, '') ||
        (n.referralCode || '').toLowerCase().includes(normalizedQuery) ||
        (n.state || '').toLowerCase().includes(normalizedQuery) ||
        (n.institution || '').toLowerCase().includes(normalizedQuery) ||
        (n.parentName || '').toLowerCase().includes(normalizedQuery);
      if (matchesTier && matchesQuery) {
        set.add(n.id);
      }
    }
    return set;
  }, [allNodes, normalizedQuery, tierFilter]);

  const filteredMembers = useMemo(() => {
    return allNodes.filter((n) => {
      if (selectedLevelFilter !== 'all' && n.level !== selectedLevelFilter) return false;
      if (tierFilter !== 'all' && (n.accountTier ?? 'none') !== tierFilter) return false;
      if (!normalizedQuery) return true;
      return matchingNodeIds.has(n.id);
    });
  }, [allNodes, selectedLevelFilter, tierFilter, normalizedQuery, matchingNodeIds]);

  const summaryStats = useMemo(() => {
    let activePaid = 0;
    let associates = 0;
    let students = 0;
    let maxDepth = 0;
    for (const n of allNodes) {
      if ((n.accountTier ?? 'none') !== 'none') activePaid += 1;
      if (n.accountTier === 'associate') associates += 1;
      if (n.accountTier === 'student') students += 1;
      if (n.level > maxDepth) maxDepth = n.level;
    }
    return {
      total: allNodes.length || rootUser.totalTeamSize,
      directs: rootUser.directReferralsCount,
      indirects: Math.max(0, (allNodes.length || rootUser.totalTeamSize) - rootUser.directReferralsCount),
      activePaid,
      associates,
      students,
      maxDepth,
    };
  }, [allNodes, rootUser.directReferralsCount, rootUser.totalTeamSize]);

  const selectedMember = useMemo(
    () => (selectedMemberId !== null ? nodeById.get(selectedMemberId) ?? null : null),
    [selectedMemberId, nodeById]
  );

  function expandPathToMember(memberId: number) {
    const next = new Set(expandedIds);
    next.add(rootUser.id);
    let cursor = nodeById.get(memberId);
    let safety = 0;
    while (cursor && safety < 25) {
      safety += 1;
      const pid = cursor.level === 1 ? rootUser.id : cursor.parentUserId;
      next.add(pid);
      if (pid === rootUser.id) break;
      cursor = nodeById.get(pid);
    }
    next.add(memberId);
    setExpandedIds(next);
  }

  function handleFocusMemberInTree(member: DownlineMemberNode) {
    expandPathToMember(member.id);
    setSelectedMemberId(member.id);
    setViewMode('tree');
  }

  function handleExpandAll() {
    const next = new Set<number>([rootUser.id]);
    for (const n of allNodes) {
      if ((childrenByParentId.get(n.id)?.length ?? 0) > 0) {
        next.add(n.id);
      }
    }
    setExpandedIds(next);
  }

  function handleCollapseAll() {
    setExpandedIds(new Set([rootUser.id]));
  }

  function toggleNodeExpanded(nodeId: number) {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(nodeId)) {
        next.delete(nodeId);
      } else {
        next.add(nodeId);
      }
      return next;
    });
  }

  async function handleCopyCode(code: string) {
    if (!code) return;
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(code);
      window.setTimeout(() => setCopiedCode(null), 1600);
    } catch {
      // ignore clipboard restrictions
    }
  }

  const rootChildren = childrenByParentId.get(rootUser.id) || [];

  // Recursive Branch Tree Renderer (Vertical Indented Genealogy with Crisp CSS Connector Lines)
  function renderBranchNode(node: DownlineMemberNode, depthGuard = 0): ReactNode {
    const kids = childrenByParentId.get(node.id) || [];
    const hasKids = kids.length > 0 && depthGuard < 20;
    const isExpanded = expandedIds.has(node.id);
    const isSelected = selectedMemberId === node.id;
    const isMatched = (normalizedQuery !== '' || tierFilter !== 'all') && matchingNodeIds.has(node.id);
    const accent = getLevelAccentHex(node.level);

    return (
      <li key={node.id} className="relative pl-4 sm:pl-6 pt-2">
        {/* Horizontal branch arm */}
        <span
          aria-hidden="true"
          className="absolute left-0 top-[26px] w-4 sm:w-5 h-px bg-[#5a84ff]/45"
        />

        <div
          className={`rounded-xl border transition-colors p-2.5 sm:p-3 ${
            isSelected
              ? 'border-[#ffd34d] bg-[#16288a]/85 shadow-[0_0_14px_rgba(255,211,77,0.22)]'
              : isMatched
              ? 'border-[#38bdf8] bg-[#0e227d]/80'
              : 'border-[#4d76ff]/35 bg-[#091558]/80 hover:border-[#6e96ff]/70'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              {hasKids ? (
                <button
                  type="button"
                  onClick={() => toggleNodeExpanded(node.id)}
                  aria-label={isExpanded ? `Collapse ${node.name}'s team` : `Expand ${node.name}'s team`}
                  className="w-7 h-7 rounded-lg bg-[#14278c] border border-[#5a9bff]/50 text-[#ffd34d] flex items-center justify-center shrink-0 hover:brightness-115 cursor-pointer"
                >
                  {isExpanded ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                </button>
              ) : (
                <span
                  aria-hidden="true"
                  className="w-7 h-7 rounded-lg bg-[#0d1a66] border border-[#3d6bff]/25 flex items-center justify-center shrink-0 text-[10px] font-mono font-bold text-[#93c5fd]"
                >
                  L{node.level}
                </span>
              )}

              <button
                type="button"
                onClick={() => setSelectedMemberId(isSelected ? null : node.id)}
                className="text-left min-w-0 cursor-pointer"
              >
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                  <span className="text-xs sm:text-sm font-extrabold text-white truncate">
                    {node.name}
                  </span>
                  <span
                    className="text-[10.5px] font-mono font-bold tabular-nums"
                    style={{ color: accent }}
                  >
                    L{node.level} · #{node.id}
                  </span>
                  <span className={`text-[10.5px] font-bold ${getTierTextColor(node.accountTier)}`}>
                    {formatTierShort(node.accountTier)}
                  </span>
                </div>
                <p className="text-[10.5px] text-[#b9c3ff] truncate">
                  Under {node.parentName} · {node.state}
                  {node.institution ? ` · ${node.institution}` : ''}
                  {node.currentRankTitle && node.currentRankTitle !== 'Member' ? ` · ${node.currentRankTitle}` : ''}
                </p>
              </button>
            </div>

            <div className="flex items-center gap-3 text-right font-mono tabular-nums shrink-0 ml-auto">
              <div>
                <p className="text-xs font-extrabold text-[#4ade80]">
                  ₹{node.paidInr.toLocaleString('en-IN')}
                </p>
                <p className="text-[9.5px] text-[#93c5fd]">
                  Self {node.highestPackageInr ? `(₹${node.highestPackageInr} pkg)` : 'Paid'}
                  {(node.earnedForYouInr ?? 0) > 0 ? ` · +₹${node.earnedForYouInr} earned` : ''}
                </p>
              </div>
              <div>
                <p className="text-xs font-extrabold text-[#ffd34d]">
                  {node.directsCount ?? kids.length} dir · {node.subTeamSize ?? 0} team
                </p>
                <p className="text-[9.5px] text-[#cbd5ff]">
                  Vol ₹{(node.subTeamPaidInr ?? 0).toLocaleString('en-IN')}
                </p>
              </div>
              {hasKids && (
                <button
                  type="button"
                  onClick={() => toggleNodeExpanded(node.id)}
                  className="text-[10px] font-mono font-bold text-[#7dd3fc] hover:text-white px-2 py-1 rounded bg-[#0d1c7a] border border-[#3d6bff]/40 cursor-pointer"
                >
                  {isExpanded ? `Hide ${kids.length}` : `+${kids.length}`}
                </button>
              )}
            </div>
          </div>
        </div>

        {hasKids && isExpanded && (
          <ul className="relative ml-3 sm:ml-4 border-l border-[#5a84ff]/45 space-y-0.5">
            {kids.map((child) => renderBranchNode(child, depthGuard + 1))}
          </ul>
        )}
      </li>
    );
  }

  // Recursive Top-Down Visual Org Chart Renderer
  function renderOrgChartNode(node: DownlineMemberNode, depthGuard = 0): ReactNode {
    const kids = childrenByParentId.get(node.id) || [];
    const hasKids = kids.length > 0 && depthGuard < 12;
    const isExpanded = expandedIds.has(node.id);
    const isSelected = selectedMemberId === node.id;
    const accent = getLevelAccentHex(node.level);

    return (
      <div key={node.id} className="flex flex-col items-center relative px-1.5">
        {/* Node Card */}
        <div
          className={`w-[168px] rounded-xl border p-2 text-left transition-colors ${
            isSelected
              ? 'border-[#ffd34d] bg-[#16288a] shadow-[0_0_14px_rgba(255,211,77,0.3)]'
              : 'border-[#5a84ff]/55 bg-[#0b1868] hover:border-[#ffd34d]/70'
          }`}
        >
          <button
            type="button"
            onClick={() => setSelectedMemberId(isSelected ? null : node.id)}
            className="w-full text-left cursor-pointer space-y-1"
          >
            <div className="flex items-center justify-between gap-1">
              <span className="text-[10px] font-mono font-black tabular-nums" style={{ color: accent }}>
                L{node.level} · #{node.id}
              </span>
              <span className={`text-[10px] font-bold ${getTierTextColor(node.accountTier)}`}>
                {formatTierShort(node.accountTier)}
              </span>
            </div>
            <p className="text-xs font-extrabold text-white truncate">{node.name}</p>
            <p className="text-[10px] text-[#93c5fd] truncate">{node.state}</p>
            <div className="pt-1 border-t border-white/10 flex items-center justify-between font-mono text-[10px] tabular-nums">
              <span className="text-[#4ade80] font-bold">
                ₹{node.paidInr.toLocaleString('en-IN')}
                {(node.earnedForYouInr ?? 0) > 0 ? ` (+₹${node.earnedForYouInr})` : ''}
              </span>
              <span className="text-[#ffd34d] font-bold">
                {node.directsCount ?? kids.length}d / {node.subTeamSize ?? 0}t
              </span>
            </div>
          </button>

          {hasKids && (
            <button
              type="button"
              onClick={() => toggleNodeExpanded(node.id)}
              className="mt-1.5 w-full py-1 rounded-lg bg-[#14278c] hover:bg-[#1b33ab] border border-[#5a9bff]/45 text-[10px] font-mono font-bold text-[#ffd34d] flex items-center justify-center gap-1 cursor-pointer"
            >
              {isExpanded ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
              <span>{isExpanded ? `Hide (${kids.length})` : `Show (${kids.length})`}</span>
            </button>
          )}
        </div>

        {/* Children Connectors & Row */}
        {hasKids && isExpanded && (
          <>
            <div aria-hidden="true" className="w-px h-4 bg-[#5a84ff]/65" />
            <div className="flex items-start justify-center relative">
              {kids.map((child, idx) => {
                const isFirst = idx === 0;
                const isLast = idx === kids.length - 1;
                return (
                  <div key={child.id} className="flex flex-col items-center relative pt-4">
                    {/* Vertical line down to child */}
                    <div aria-hidden="true" className="absolute top-0 left-1/2 -translate-x-1/2 w-px h-4 bg-[#5a84ff]/65" />
                    {/* Horizontal sibling connector */}
                    {kids.length > 1 && (
                      <div
                        aria-hidden="true"
                        className="absolute top-0 h-px bg-[#5a84ff]/65"
                        style={{
                          left: isFirst ? '50%' : '0',
                          right: isLast ? '50%' : '0',
                        }}
                      />
                    )}
                    {renderOrgChartNode(child, depthGuard + 1)}
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>
    );
  }

  return (
    <section className="space-y-3" aria-label="Downline Network and Tree Genealogy">
      {/* Header & Summary Strip */}
      <div className="ibs-lb-tbl">
        <div className="ibs-lb-th px-3.5 sm:px-5 py-3 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2 min-w-0">
            <Network className="w-4 h-4 sm:w-5 sm:h-5 text-[#ffd34d] shrink-0" />
            <div className="min-w-0">
              <h2 className="text-xs sm:text-base font-extrabold text-white leading-tight">
                My Downline Network &amp; Tree Genealogy
              </h2>
              <p className="text-[10.5px] sm:text-xs text-[#bfdbfe]">
                Level-wise team breakdown, member packages &amp; interactive genealogy tree
              </p>
            </div>
          </div>

          {/* View Mode Switcher */}
          <div className="inline-flex rounded-xl bg-[#070f4a] border border-[#4d76ff]/45 p-1 gap-1 shrink-0">
            <button
              type="button"
              onClick={() => setViewMode('levels')}
              className={`min-h-[36px] px-3 py-1 rounded-lg text-[11px] sm:text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                viewMode === 'levels'
                  ? 'bg-[#ffd34d] text-[#050a3a]'
                  : 'text-[#dbeafe] hover:bg-white/10'
              }`}
            >
              <Layers className="w-3.5 h-3.5 shrink-0" />
              <span>Level Detail</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('tree')}
              className={`min-h-[36px] px-3 py-1 rounded-lg text-[11px] sm:text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                viewMode === 'tree'
                  ? 'bg-[#ffd34d] text-[#050a3a]'
                  : 'text-[#dbeafe] hover:bg-white/10'
              }`}
            >
              <GitBranch className="w-3.5 h-3.5 shrink-0" />
              <span>Tree Genealogy</span>
            </button>
          </div>
        </div>

        {/* Team Overview Metrics */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 p-3 sm:p-4 border-b border-[#6e96ff]/25">
          <div className="ibs-ref-winbox border-[#2d9bff]/60 p-2.5 text-left">
            <p className="text-[10px] text-[#9fc5ff] font-semibold">Total Downline</p>
            <p className="text-base sm:text-xl font-extrabold text-white tabular-nums">
              {summaryStats.total.toLocaleString('en-IN')}
            </p>
            <p className="text-[10px] text-[#cbd5ff] tabular-nums">
              Across {summaryStats.maxDepth || maxCommissionLevels} levels
            </p>
          </div>

          <div className="ibs-ref-winbox border-[#22c55e]/60 p-2.5 text-left">
            <p className="text-[10px] text-[#86efac] font-semibold">Level 1 · Directs</p>
            <p className="text-base sm:text-xl font-extrabold text-[#4ade80] tabular-nums">
              {summaryStats.directs.toLocaleString('en-IN')}
            </p>
            <p className="text-[10px] text-[#dcfce7] tabular-nums">
              +{summaryStats.indirects.toLocaleString('en-IN')} deeper levels
            </p>
          </div>

          <div className="ibs-ref-winbox border-[#a855f7]/60 p-2.5 text-left">
            <p className="text-[10px] text-[#e9d5ff] font-semibold">Paid Members</p>
            <p className="text-base sm:text-xl font-extrabold text-white tabular-nums">
              {summaryStats.activePaid.toLocaleString('en-IN')}
            </p>
            <p className="text-[10px] text-[#e9d5ff] tabular-nums">
              {summaryStats.associates} Assoc · {summaryStats.students} Student
            </p>
          </div>

          <div className="ibs-ref-winbox border-[#f59e0b]/60 p-2.5 text-left">
            <p className="text-[10px] text-[#fde68a] font-semibold">Team Paid Volume</p>
            <p className="text-base sm:text-xl font-extrabold text-[#ffd34d] tabular-nums">
              ₹{rootUser.teamPaidVolumeInr.toLocaleString('en-IN')}
            </p>
            <p className="text-[10px] text-[#fde68a]">Verified exam entries</p>
          </div>

          <div className="col-span-2 sm:col-span-1 ibs-ref-winbox border-[#38bdf8]/50 p-2.5 text-left">
            <p className="text-[10px] text-[#7dd3fc] font-semibold">Your Status</p>
            <p className="text-xs sm:text-sm font-extrabold text-white truncate mt-0.5">
              {rootUser.currentRankTitle || 'Member'}
            </p>
            <p className={`text-[10px] font-bold truncate ${getTierTextColor(rootUser.accountTier)}`}>
              {formatTierShort(rootUser.accountTier)}
            </p>
          </div>
        </div>

        {incomeBreakdown && incomeBreakdown.deletedOrLegacyIncomeInr > 0 && (
          <div className="px-3 sm:px-4 py-2 border-b border-[#6e96ff]/25 bg-[#091559]/75 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#fde68a]">
            <span>
              Income Reconciliation: <strong className="text-[#4ade80]">₹{incomeBreakdown.activeDownlineIncomeInr.toLocaleString('en-IN')}</strong> from active downline members shown below +{' '}
              <strong className="text-[#ffd34d]">₹{incomeBreakdown.deletedOrLegacyIncomeInr.toLocaleString('en-IN')}</strong> from previously removed/deleted accounts or admin credits ={' '}
              <strong className="text-white">₹{incomeBreakdown.totalReferralEarnedInr.toLocaleString('en-IN')}</strong> total referral income.
            </span>
          </div>
        )}

        {/* Level Distribution Strip (Kitne log kis level me hai) */}
        <div className="p-3 sm:p-4 space-y-2.5 border-b border-[#6e96ff]/25">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-[11px] sm:text-xs font-bold text-[#dbeafe]">
              Members by Level (Click any level to filter)
            </p>
            <span className="text-[10.5px] font-mono text-[#93c5fd] tabular-nums">
              {teamByLevel.length} level{teamByLevel.length === 1 ? '' : 's'} shown
            </span>
          </div>

          <div className="flex flex-wrap gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={() => {
                setSelectedLevelFilter('all');
                setViewMode('levels');
              }}
              className={`min-h-[40px] px-3 py-1.5 rounded-xl border text-left transition-colors cursor-pointer ${
                selectedLevelFilter === 'all' && viewMode === 'levels'
                  ? 'border-[#ffd34d] bg-[#16288a] text-white'
                  : 'border-[#4d76ff]/40 bg-[#08124d] text-[#cbd5ff] hover:border-[#6e96ff]'
              }`}
            >
              <span className="block text-[11px] font-extrabold text-[#ffd34d]">
                All Levels ({allNodes.length})
              </span>
              <span className="block text-[10px] font-mono text-[#bfdbfe] tabular-nums">
                ₹{rootUser.teamPaidVolumeInr.toLocaleString('en-IN')} vol
              </span>
            </button>

            {teamByLevel.map((lvlGroup) => {
              const count = lvlGroup.members.length;
              const levelPaid =
                lvlGroup.totalPaidInr ??
                lvlGroup.members.reduce((sum, item) => sum + item.paidInr, 0);
              const activePaid =
                lvlGroup.activeMembersCount ??
                lvlGroup.members.filter((item) => (item.accountTier ?? 'none') !== 'none').length;
              const isActiveTab = selectedLevelFilter === lvlGroup.level && viewMode === 'levels';

              return (
                <button
                  key={lvlGroup.level}
                  type="button"
                  onClick={() => {
                    setSelectedLevelFilter(lvlGroup.level);
                    setViewMode('levels');
                  }}
                  className={`min-h-[40px] px-3 py-1.5 rounded-xl border text-left transition-colors cursor-pointer ${
                    isActiveTab
                      ? 'border-[#ffd34d] bg-[#16288a] text-white'
                      : 'border-[#4d76ff]/40 bg-[#08124d] text-[#cbd5ff] hover:border-[#6e96ff]'
                  }`}
                >
                  <div className="flex items-center gap-1.5">
                    <span
                      className="text-[11px] font-extrabold tabular-nums"
                      style={{ color: getLevelAccentHex(lvlGroup.level) }}
                    >
                      {getReferralLevelTitle(lvlGroup.level)} ({count})
                    </span>
                    <span className="text-[10px] font-mono text-[#ffd34d] tabular-nums">
                      {lvlGroup.isCommissionActive !== false && lvlGroup.percent > 0
                        ? `${lvlGroup.percent}%`
                        : 'Tree'}
                    </span>
                  </div>
                  <span className="block text-[10px] font-mono text-[#bfdbfe] tabular-nums">
                    {activePaid} paid · ₹{levelPaid.toLocaleString('en-IN')}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Search & Filter Toolbar */}
        <div className="p-3 sm:p-4 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5 border-b border-[#6e96ff]/25">
          <div className="relative flex-1 min-w-0">
            <Search className="w-4 h-4 text-[#93c5fd] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search member by name, #ID, state, college, sponsor or referral code..."
              className="w-full min-h-[40px] pl-9 pr-8 py-1.5 rounded-xl bg-[#070f4a] border border-[#4d76ff]/45 text-xs text-white placeholder-[#93c5fd]/70 focus:outline-none focus:border-[#ffd34d]"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#93c5fd] hover:text-white cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            {(
              [
                { id: 'all', label: 'All Tiers' },
                { id: 'associate', label: 'Associate ₹100' },
                { id: 'student', label: 'Student ₹30–50' },
                { id: 'none', label: 'Free' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setTierFilter(opt.id)}
                className={`min-h-[36px] px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer ${
                  tierFilter === opt.id
                    ? 'bg-[#ffd34d] border-[#ffd34d] text-[#050a3a]'
                    : 'bg-[#070f4a] border-[#4d76ff]/40 text-[#cbd5ff] hover:border-[#6e96ff]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Loading or Empty State */}
        {loading && allNodes.length === 0 ? (
          <div className="py-10 px-4 text-center text-xs sm:text-sm text-[#bfdbfe]">
            Loading your downline network and genealogy tree...
          </div>
        ) : allNodes.length === 0 ? (
          <div className="py-8 px-4 text-center space-y-3">
            <Users className="w-8 h-8 text-[#ffd34d] mx-auto" />
            <p className="text-sm font-extrabold text-white">No Downline Members Yet</p>
            <p className="text-xs text-[#cbd5ff] max-w-md mx-auto">
              {isReferralUnlocked
                ? `Share your referral code ${rootUser.referralCode || ''} with friends. Every joiner appears here with their level, sponsor, paid package, and genealogy branch.`
                : 'Complete any ₹30, ₹50, or ₹100 package to unlock your referral link and start building your downline network.'}
            </p>
            {!isReferralUnlocked && onUnlockClick && (
              <button
                type="button"
                onClick={onUnlockClick}
                className="ibs-ref-join-3 min-h-[44px] px-5 py-2 rounded-full text-xs sm:text-sm font-extrabold cursor-pointer"
              >
                Unlock Referral Link →
              </button>
            )}
          </div>
        ) : viewMode === 'levels' ? (
          /* MODE 1: LEVEL-BY-LEVEL FULL DETAIL TABLE & CARDS */
          <div>
            {filteredMembers.length === 0 ? (
              <div className="py-8 px-4 text-center text-xs text-[#bfdbfe]">
                No members match the selected level or search filter.
              </div>
            ) : (
              <>
                {/* Desktop Structured Table */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-[#6e96ff]/30 bg-[#060d42] text-[11px] font-mono uppercase text-[#93c5fd]">
                        <th className="py-2.5 px-4">Member</th>
                        <th className="py-2.5 px-3">Level &amp; Sponsor</th>
                        <th className="py-2.5 px-3">Account Tier &amp; Rank</th>
                        <th className="py-2.5 px-3 text-right">Self Paid</th>
                        <th className="py-2.5 px-3 text-right">Sub-Team</th>
                        <th className="py-2.5 px-3">Location &amp; Code</th>
                        <th className="py-2.5 px-4 text-right">Genealogy</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#6e96ff]/25 text-xs">
                      {filteredMembers.map((member) => {
                        const isSelected = selectedMemberId === member.id;
                        return (
                          <tr
                            key={member.id}
                            onClick={() => setSelectedMemberId(isSelected ? null : member.id)}
                            className={`cursor-pointer transition-colors ${
                              isSelected ? 'bg-[#16288a]/75' : 'hover:bg-white/[0.04]'
                            }`}
                          >
                            <td className="py-2.5 px-4">
                              <p className="font-bold text-white">{member.name}</p>
                              <p className="text-[10.5px] font-mono text-[#93c5fd] tabular-nums">
                                #{member.id} · Joined {formatShortDate(member.joinedAt)}
                              </p>
                            </td>
                            <td className="py-2.5 px-3">
                              <p
                                className="font-bold tabular-nums"
                                style={{ color: getLevelAccentHex(member.level) }}
                              >
                                {getReferralLevelTitle(member.level)}
                              </p>
                              <p className="text-[10.5px] text-[#cbd5ff] truncate max-w-[160px]">
                                Under {member.parentName}
                              </p>
                            </td>
                            <td className="py-2.5 px-3">
                              <p className={`font-bold ${getTierTextColor(member.accountTier)}`}>
                                {formatTierLabel(member.accountTier)}
                              </p>
                              <p className="text-[10.5px] text-[#fde68a]">
                                Rank: {member.currentRankTitle || 'Member'}
                              </p>
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                              <p className="font-extrabold text-[#4ade80]">
                                ₹{member.paidInr.toLocaleString('en-IN')}
                              </p>
                              <p className="text-[10px] text-[#93c5fd]">
                                {member.paidOrdersCount ?? 0} order{(member.paidOrdersCount ?? 0) === 1 ? '' : 's'}
                                {member.highestPackageInr ? ` · Max ₹${member.highestPackageInr}` : ''}
                              </p>
                              {(member.earnedForYouInr ?? 0) > 0 && (
                                <p className="text-[10px] font-bold text-[#ffd34d]">
                                  Your Income: +₹{member.earnedForYouInr}
                                </p>
                              )}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                              <p className="font-extrabold text-[#ffd34d]">
                                {member.directsCount ?? 0} dir · {member.subTeamSize ?? 0} total
                              </p>
                              <p className="text-[10px] text-[#cbd5ff]">
                                Vol ₹{(member.subTeamPaidInr ?? 0).toLocaleString('en-IN')}
                              </p>
                            </td>
                            <td className="py-2.5 px-3">
                              <p className="text-white truncate max-w-[160px]">
                                {member.state}
                                {member.institution ? ` · ${member.institution}` : ''}
                              </p>
                              <p className="text-[10.5px] font-mono text-[#7dd3fc]">
                                {member.referralCode || 'Code Not Unlocked'}
                              </p>
                            </td>
                            <td className="py-2.5 px-4 text-right" onClick={(e) => e.stopPropagation()}>
                              <button
                                type="button"
                                onClick={() => handleFocusMemberInTree(member)}
                                className="min-h-[32px] px-2.5 py-1 rounded-lg bg-[#14278c] hover:bg-[#1b33ab] border border-[#5a9bff]/45 text-[11px] font-bold text-[#ffd34d] inline-flex items-center gap-1 cursor-pointer"
                              >
                                <GitBranch className="w-3 h-3" />
                                <span>Tree</span>
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Mobile Compact Detail Cards */}
                <div className="md:hidden divide-y divide-[#6e96ff]/25">
                  {filteredMembers.map((member) => {
                    const isSelected = selectedMemberId === member.id;
                    return (
                      <div
                        key={member.id}
                        onClick={() => setSelectedMemberId(isSelected ? null : member.id)}
                        className={`p-3 space-y-2 cursor-pointer ${
                          isSelected ? 'bg-[#16288a]/75' : 'hover:bg-white/[0.04]'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                              <p className="text-xs font-extrabold text-white truncate">{member.name}</p>
                              <span
                                className="text-[10.5px] font-mono font-bold tabular-nums"
                                style={{ color: getLevelAccentHex(member.level) }}
                              >
                                L{member.level} · #{member.id}
                              </span>
                            </div>
                            <p className="text-[10.5px] text-[#b9c3ff] truncate">
                              Under {member.parentName} · {member.state}
                              {member.institution ? ` · ${member.institution}` : ''}
                            </p>
                          </div>
                          <div className="text-right font-mono tabular-nums shrink-0">
                            <p className="text-xs font-extrabold text-[#4ade80]">
                              ₹{member.paidInr.toLocaleString('en-IN')}
                            </p>
                            <p className="text-[10px] text-[#93c5fd]">
                              {member.highestPackageInr ? `Max ₹${member.highestPackageInr}` : 'Self Paid'}
                            </p>
                            {(member.earnedForYouInr ?? 0) > 0 && (
                              <p className="text-[10px] font-bold text-[#ffd34d]">
                                +₹{member.earnedForYouInr} income
                              </p>
                            )}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 text-[10.5px] pt-1 border-t border-white/10">
                          <div className="space-x-2">
                            <span className={`font-bold ${getTierTextColor(member.accountTier)}`}>
                              {formatTierShort(member.accountTier)}
                            </span>
                            <span className="text-[#fde68a]">{member.currentRankTitle || 'Member'}</span>
                            <span className="font-mono text-[#ffd34d] tabular-nums">
                              {member.directsCount ?? 0}d / {member.subTeamSize ?? 0}t
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleFocusMemberInTree(member);
                            }}
                            className="px-2 py-1 rounded-lg bg-[#14278c] border border-[#5a9bff]/45 text-[10px] font-bold text-[#ffd34d] inline-flex items-center gap-1 cursor-pointer"
                          >
                            <GitBranch className="w-3 h-3" />
                            <span>View Tree</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        ) : (
          /* MODE 2: INTERACTIVE TREE GENEALOGY VIEW */
          <div className="p-3 sm:p-4 space-y-3">
            {/* Tree Controls */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex rounded-lg bg-[#070f4a] border border-[#4d76ff]/40 p-0.5 gap-0.5">
                <button
                  type="button"
                  onClick={() => setTreeStyle('branch')}
                  className={`min-h-[34px] px-2.5 py-1 rounded-md text-[11px] font-bold cursor-pointer ${
                    treeStyle === 'branch'
                      ? 'bg-[#2d9bff] text-white'
                      : 'text-[#cbd5ff] hover:bg-white/10'
                  }`}
                >
                  Branch Outline
                </button>
                <button
                  type="button"
                  onClick={() => setTreeStyle('chart')}
                  className={`min-h-[34px] px-2.5 py-1 rounded-md text-[11px] font-bold cursor-pointer ${
                    treeStyle === 'chart'
                      ? 'bg-[#2d9bff] text-white'
                      : 'text-[#cbd5ff] hover:bg-white/10'
                  }`}
                >
                  Visual Tree Chart
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleExpandAll}
                  className="min-h-[34px] px-2.5 py-1 rounded-lg bg-[#0c1b70] border border-[#4d76ff]/45 text-[11px] font-bold text-[#7dd3fc] hover:text-white cursor-pointer"
                >
                  Expand All
                </button>
                <button
                  type="button"
                  onClick={handleCollapseAll}
                  className="min-h-[34px] px-2.5 py-1 rounded-lg bg-[#0c1b70] border border-[#4d76ff]/45 text-[11px] font-bold text-[#cbd5ff] hover:text-white cursor-pointer"
                >
                  Collapse All
                </button>
              </div>
            </div>

            {treeStyle === 'branch' ? (
              /* Vertical Connected Branch Tree */
              <div className="rounded-xl bg-[#060e47]/80 border border-[#4d76ff]/35 p-3 sm:p-4">
                {/* Root User Card */}
                <div className="rounded-xl border border-[#ffd34d]/75 bg-gradient-to-r from-[#172c94] to-[#0f1f73] p-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-8 h-8 rounded-lg bg-[#ffd34d] text-[#050a3a] font-black text-xs flex items-center justify-center shrink-0">
                      YOU
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs sm:text-sm font-extrabold text-white truncate">
                        {rootUser.name} <span className="font-mono text-[#ffd34d]">#{rootUser.id}</span>
                      </p>
                      <p className="text-[10.5px] text-[#dbeafe] truncate">
                        {formatTierLabel(rootUser.accountTier)} · {rootUser.currentRankTitle}
                        {rootUser.referralCode ? ` · ${rootUser.referralCode}` : ''}
                      </p>
                    </div>
                  </div>
                  <div className="text-right font-mono tabular-nums shrink-0">
                    <p className="text-xs font-extrabold text-[#ffd34d]">
                      {rootUser.directReferralsCount} Direct · {summaryStats.total} Team
                    </p>
                    <p className="text-[10px] text-[#4ade80]">
                      Team Vol ₹{rootUser.teamPaidVolumeInr.toLocaleString('en-IN')}
                    </p>
                  </div>
                </div>

                {rootChildren.length > 0 && (
                  <ul className="relative ml-3 sm:ml-5 border-l border-[#5a84ff]/55 space-y-0.5 pt-1">
                    {rootChildren.map((child) => renderBranchNode(child, 1))}
                  </ul>
                )}
              </div>
            ) : (
              /* Top-Down Visual Genealogy Org Chart */
              <div className="rounded-xl bg-[#060e47]/80 border border-[#4d76ff]/35 p-4 overflow-x-auto">
                <div className="min-w-max flex flex-col items-center">
                  {/* Root Org Card */}
                  <div className="w-[210px] rounded-xl border-2 border-[#ffd34d] bg-gradient-to-b from-[#172c94] to-[#0d1c7a] p-2.5 text-center shadow-[0_0_16px_rgba(255,211,77,0.22)]">
                    <p className="text-[10px] font-mono font-black uppercase text-[#ffd34d]">
                      YOU · ROOT #{rootUser.id}
                    </p>
                    <p className="text-xs font-extrabold text-white truncate mt-0.5">
                      {rootUser.name}
                    </p>
                    <p className="text-[10px] text-[#cbd5ff] truncate">
                      {formatTierShort(rootUser.accountTier)} · {rootUser.currentRankTitle}
                    </p>
                    <div className="mt-1.5 pt-1 border-t border-white/15 flex items-center justify-between font-mono text-[10px] tabular-nums">
                      <span className="text-[#4ade80] font-bold">
                        ₹{rootUser.teamPaidVolumeInr.toLocaleString('en-IN')}
                      </span>
                      <span className="text-[#ffd34d] font-bold">
                        {rootChildren.length}d / {summaryStats.total}t
                      </span>
                    </div>
                  </div>

                  {rootChildren.length > 0 && (
                    <>
                      <div aria-hidden="true" className="w-px h-5 bg-[#ffd34d]/75" />
                      <div className="flex items-start justify-center relative">
                        {rootChildren.map((child, idx) => {
                          const isFirst = idx === 0;
                          const isLast = idx === rootChildren.length - 1;
                          return (
                            <div key={child.id} className="flex flex-col items-center relative pt-4">
                              <div
                                aria-hidden="true"
                                className="absolute top-0 left-1/2 -translate-x-1/2 w-px h-4 bg-[#5a84ff]/65"
                              />
                              {rootChildren.length > 1 && (
                                <div
                                  aria-hidden="true"
                                  className="absolute top-0 h-px bg-[#5a84ff]/65"
                                  style={{
                                    left: isFirst ? '50%' : '0',
                                    right: isLast ? '50%' : '0',
                                  }}
                                />
                              )}
                              {renderOrgChartNode(child, 1)}
                            </div>
                          );
                        })}
                      </div>
                    </>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Selected Member Full Detail Inspector Drawer/Card */}
      {selectedMember && (
        <div className="ibs-lb-tbl p-3.5 sm:p-4 space-y-3 border-[#ffd34d]/75">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-[#14278c] border border-[#ffd34d]/60 flex items-center justify-center shrink-0">
                <UserCheck className="w-4 h-4 text-[#ffd34d]" />
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-sm sm:text-base font-extrabold text-white truncate">
                    {selectedMember.name}
                  </h3>
                  <span
                    className="text-xs font-mono font-bold tabular-nums"
                    style={{ color: getLevelAccentHex(selectedMember.level) }}
                  >
                    {getReferralLevelTitle(selectedMember.level)} · #{selectedMember.id}
                  </span>
                </div>
                <p className="text-[11px] text-[#cbd5ff]">
                  Sponsored by <strong className="text-white">{selectedMember.parentName}</strong> · Joined{' '}
                  {formatShortDate(selectedMember.joinedAt)}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {viewMode === 'levels' && (
                <button
                  type="button"
                  onClick={() => handleFocusMemberInTree(selectedMember)}
                  className="min-h-[34px] px-3 py-1 rounded-lg bg-[#ffd34d] text-[#050a3a] text-[11px] font-extrabold inline-flex items-center gap-1 cursor-pointer"
                >
                  <GitBranch className="w-3.5 h-3.5" />
                  <span>Open in Tree</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setSelectedMemberId(null)}
                aria-label="Close member inspector"
                className="min-h-[34px] w-8 rounded-lg bg-[#0a165e] border border-[#4d76ff]/40 text-[#cbd5ff] hover:text-white flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
            <div className="stage-subcard p-2.5">
              <p className="text-[10px] text-[#93c5fd]">Account Tier &amp; Rank</p>
              <p className={`font-extrabold mt-0.5 ${getTierTextColor(selectedMember.accountTier)}`}>
                {formatTierLabel(selectedMember.accountTier)}
              </p>
              <p className="text-[10.5px] text-[#fde68a] flex items-center gap-1 mt-0.5">
                <Sparkles className="w-3 h-3 shrink-0" />
                <span>{selectedMember.currentRankTitle || 'Member'}</span>
              </p>
            </div>

            <div className="stage-subcard p-2.5 font-mono tabular-nums">
              <p className="text-[10px] font-sans text-[#93c5fd]">Self Paid &amp; Your Income</p>
              <p className="text-sm font-extrabold text-[#4ade80] mt-0.5">
                ₹{selectedMember.paidInr.toLocaleString('en-IN')}
              </p>
              <p className="text-[10px] text-[#cbd5ff]">
                {selectedMember.paidOrdersCount ?? 0} order{(selectedMember.paidOrdersCount ?? 0) === 1 ? '' : 's'} · Max ₹
                {(selectedMember.highestPackageInr ?? 0).toLocaleString('en-IN')}
              </p>
              <p className="text-[10px] font-bold text-[#ffd34d] mt-0.5">
                Your Income: +₹{(selectedMember.earnedForYouInr ?? 0).toLocaleString('en-IN')}
              </p>
            </div>

            <div className="stage-subcard p-2.5 font-mono tabular-nums">
              <p className="text-[10px] font-sans text-[#93c5fd]">Sub-Team Under Member</p>
              <p className="text-sm font-extrabold text-[#ffd34d] mt-0.5">
                {selectedMember.directsCount ?? 0} Direct · {selectedMember.subTeamSize ?? 0} Team
              </p>
              <p className="text-[10px] text-[#cbd5ff]">
                Team Vol: ₹{(selectedMember.subTeamPaidInr ?? 0).toLocaleString('en-IN')}
              </p>
            </div>

            <div className="stage-subcard p-2.5">
              <p className="text-[10px] text-[#93c5fd]">Location &amp; Referral Code</p>
              <p className="font-bold text-white truncate mt-0.5">
                {selectedMember.state}
                {selectedMember.institution ? ` · ${selectedMember.institution}` : ''}
              </p>
              <div className="flex items-center gap-1.5 mt-0.5">
                <span className="font-mono text-[11px] text-[#7dd3fc]">
                  {selectedMember.referralCode || 'Locked'}
                </span>
                {selectedMember.referralCode && (
                  <button
                    type="button"
                    onClick={() => void handleCopyCode(selectedMember.referralCode || '')}
                    className="text-[#ffd34d] hover:text-white cursor-pointer"
                    title="Copy member referral code"
                  >
                    {copiedCode === selectedMember.referralCode ? (
                      <Check className="w-3.5 h-3.5 text-[#4ade80]" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
