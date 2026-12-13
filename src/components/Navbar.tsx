import { useState } from 'react';
import { Camera, LogOut, X } from 'lucide-react';
import refCrestImg from '../assets/images/ref_crest.png';
import refBellImg from '../assets/images/ref_bell.png';
import refNavHomeImg from '../assets/images/ref_nav_home.png';
import refNavPracticeImg from '../assets/images/ref_nav_practice.png';
import refNavLeaderboardImg from '../assets/images/ref_nav_leaderboard.png';
import refNavRewardsImg from '../assets/images/ref_nav_rewards.png';
import refNavProfileImg from '../assets/images/ref_nav_profile.png';
import type { AppView, Contest, UserProfile } from '../types';

interface NavbarProps {
  currentView: AppView;
  onNavigate: (view: AppView) => void;
  onSelectContest?: (contest: Contest) => void;
  user: UserProfile | null;
  contests?: Contest[];
  onOpenAuth: () => void;
  onOpenCameraCheck?: () => void;
  onLogout: () => void;
}

const MENU_NAV: Array<{ id: AppView; label: string }> = [
  { id: 'overview', label: 'Home' },
  { id: 'practice', label: 'Free Practice' },
  { id: 'academic', label: 'Academic (Class 5–12)' },
  { id: 'studyhub', label: 'Study Hub · Alerts & Batches' },
  { id: 'leaderboard', label: 'Live Leaderboard' },
  { id: 'rewards', label: 'Refer & Rewards' },
  { id: 'analytics', label: 'Profile & Analytics' },
];

export function Navbar({
  currentView,
  onNavigate,
  onSelectContest,
  user,
  contests = [],
  onOpenAuth,
  onOpenCameraCheck,
  onLogout,
}: NavbarProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);

  const liveContests = contests.filter((c) => c.status === 'live');

  const bottomTabs = [
    {
      id: 'home',
      label: 'Home',
      icon: refNavHomeImg,
      active: currentView === 'overview' || currentView === 'payment' || currentView === 'exam',
      onClick: () => onNavigate('overview'),
    },
    {
      id: 'practice',
      label: 'Practice',
      icon: refNavPracticeImg,
      active: currentView === 'practice' || currentView === 'academic',
      onClick: () => onNavigate('practice'),
    },
    {
      id: 'leaderboard',
      label: 'Leaderboard',
      icon: refNavLeaderboardImg,
      active: currentView === 'leaderboard',
      onClick: () => onNavigate('leaderboard'),
    },
    {
      id: 'rewards',
      label: 'Rewards',
      icon: refNavRewardsImg,
      active: currentView === 'rewards',
      onClick: () => onNavigate('rewards'),
    },
    {
      id: 'profile',
      label: 'Profile',
      icon: refNavProfileImg,
      active: currentView === 'analytics',
      onClick: () => onNavigate('analytics'),
    },
  ];

  return (
    <>
      {/* Exact Reference Top Header: Blue Glowing Hamburger | IBS Crest + Title + Tricolor | Blue Glowing Bell */}
      <header className="sticky top-0 z-40 bg-[#050826]/92 backdrop-blur-md font-poppins">
        <div className="max-w-[540px] sm:max-w-3xl mx-auto px-2.5 sm:px-4 h-[72px] sm:h-[82px] flex items-center justify-between gap-2">
          {/* Left: Reference Rounded-Rect Menu Button */}
          <button
            type="button"
            aria-label={menuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            onClick={() => {
              setNotifOpen(false);
              setMenuOpen((prev) => !prev);
            }}
            className="ibs-ref-icon-btn w-[44px] h-[38px] sm:w-[54px] sm:h-[44px] grid place-items-center text-white shrink-0"
          >
            {menuOpen ? (
              <X className="w-5 h-5 text-white" />
            ) : (
              <span aria-hidden="true" className="ibs-ref-hamburger-bars block" />
            )}
          </button>

          {/* Center: Reference IBS Golden Crest + Title + Subtitle + Tricolor Underline */}
          <button
            type="button"
            onClick={() => {
              setMenuOpen(false);
              setNotifOpen(false);
              onNavigate('overview');
            }}
            className="flex items-center justify-center gap-2 sm:gap-3 min-w-0 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ffc83d] rounded-xl"
          >
            <img
              src={refCrestImg}
              alt="IBS Crest"
              referrerPolicy="no-referrer"
              className="w-[82px] h-[52px] sm:w-[110px] sm:h-[70px] object-contain shrink-0"
            />
            <div className="min-w-0 leading-[1.02]">
              <span className="block text-[17px] sm:text-[23px] font-extrabold text-white tracking-tight truncate">
                India&apos;s Best
              </span>
              <span className="block text-[17px] sm:text-[23px] font-extrabold text-white tracking-tight truncate">
                Scholarship
              </span>
              <span className="block text-[9.5px] sm:text-[12.5px] font-semibold text-[#ffc83d] truncate mt-0.5">
                The National Quiz Contest Platform
              </span>
              <span className="mt-1 flex h-[2.5px] w-full max-w-[148px] sm:max-w-[195px] overflow-hidden">
                <span className="flex-1 bg-[#ff9933]" />
                <span className="flex-1 bg-white" />
                <span className="flex-1 bg-[#138808]" />
              </span>
            </div>
          </button>

          {/* Right: Reference Rounded-Rect Bell Button with Red Dot */}
          <div className="relative shrink-0">
            <button
              type="button"
              aria-label="Live contest alerts"
              onClick={() => {
                setMenuOpen(false);
                setNotifOpen((prev) => !prev);
              }}
              className="ibs-ref-icon-btn relative w-[40px] h-[38px] sm:w-[46px] sm:h-[44px] grid place-items-center"
            >
              <img
                src={refBellImg}
                alt=""
                aria-hidden="true"
                referrerPolicy="no-referrer"
                className="w-[19px] h-[23px] sm:w-[22px] sm:h-[27px] object-contain"
              />
              {liveContests.length > 0 && (
                <span className="absolute right-1.5 top-1.5 w-2.5 h-2.5 rounded-full bg-[#ff3b3b]" />
              )}
            </button>

            {notifOpen && (
              <div className="absolute right-0 mt-2 w-72 stage-card p-3 z-50 space-y-2.5">
                <div className="flex items-center justify-between pb-2 border-b border-white/10">
                  <span className="text-xs font-bold text-[#ffc83d]">Live IBS Contests</span>
                  <span className="text-[11px] font-mono text-[#4ade80]">
                    {liveContests.length} Active
                  </span>
                </div>
                {liveContests.length === 0 ? (
                  <p className="text-xs text-[#cbd5ff]">No active alerts right now.</p>
                ) : (
                  <div className="space-y-1.5">
                    {liveContests.slice(0, 3).map((c) => (
                      <button
                        key={c._id}
                        type="button"
                        onClick={() => {
                          setNotifOpen(false);
                          if (onSelectContest) {
                            onSelectContest(c);
                          } else {
                            onNavigate('overview');
                          }
                        }}
                        className="w-full text-left p-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 transition-colors space-y-0.5"
                      >
                        <p className="text-xs font-bold text-white truncate">{c.title}</p>
                        <p className="text-[11px] font-mono text-[#ffc83d] tabular-nums">
                          Exam Fee ₹{c.entryFeeInr} · Win ₹{c.prizePoolInr.toLocaleString('en-IN')}
                        </p>
                        {c.liveExamNotice && (
                          <p className="text-[10px] text-[#bfdbfe] line-clamp-2">
                            📅 {c.liveExamNotice}
                          </p>
                        )}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Slide-Down Interactive Navigation & Scholar Drawer */}
        {menuOpen && (
          <div className="border-t border-[#4aa3ff]/35 bg-[#060a2e]/98 px-4 py-4 shadow-2xl">
            <div className="max-w-[540px] sm:max-w-3xl mx-auto space-y-3">
              {user && (
                <div className="flex items-center justify-between px-3 py-2 rounded-xl bg-white/5 border border-[#ffc83d]/30 text-xs">
                  <div>
                    <p className="font-bold text-white">{user.name}</p>
                    <p className="text-[#b9c3ff]">{user.email} · {user.state || 'India'}</p>
                  </div>
                  <span className="font-mono font-bold text-[#ffc83d] tabular-nums">
                    {user.xp.toLocaleString()} XP
                  </span>
                </div>
              )}

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {MENU_NAV.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      onNavigate(item.id);
                    }}
                    className={`min-h-[44px] px-3 py-2 rounded-xl text-left text-xs sm:text-sm font-bold transition-colors ${
                      currentView === item.id
                        ? 'bg-[#ffc83d] text-[#10104a]'
                        : 'bg-white/5 text-white hover:bg-white/10'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
                {onOpenCameraCheck && (
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      onOpenCameraCheck();
                    }}
                    className="min-h-[44px] px-3 py-2 rounded-xl text-left text-xs sm:text-sm font-bold bg-white/5 text-[#7dd3fc] hover:bg-white/10 flex items-center gap-1.5"
                  >
                    <Camera className="w-4 h-4 shrink-0" />
                    <span>Test Camera</span>
                  </button>
                )}
              </div>

              <div className="pt-1 flex justify-end">
                {!user ? (
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      onOpenAuth();
                    }}
                    className="stage-btn-gold min-h-[42px] px-5 py-2 text-xs sm:text-sm"
                  >
                    Sign In / Student Registration
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      onLogout();
                    }}
                    className="min-h-[42px] px-4 py-2 rounded-xl text-xs sm:text-sm font-bold bg-[#e03144]/25 text-[#ff8b99] hover:bg-[#e03144]/35 flex items-center gap-2"
                  >
                    <LogOut className="w-4 h-4" />
                    <span>Sign Out</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </header>

      {/* Exact Reference Bottom Navigation Bar */}
      <nav
        aria-label="Primary navigation"
        className="fixed bottom-1.5 inset-x-2 max-w-[540px] sm:max-w-3xl mx-auto z-40 ibs-ref-bar font-poppins overflow-hidden pb-[env(safe-area-inset-bottom,0px)]"
      >
        <div className="grid grid-cols-5 h-[60px] sm:h-[66px]">
          {bottomTabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={tab.onClick}
              className={`flex flex-col items-center justify-center gap-1 min-h-[44px] text-[10px] sm:text-xs font-semibold text-white transition-all ${
                tab.active ? 'ibs-ref-nav-active' : 'hover:bg-white/5'
              }`}
            >
              <img
                src={tab.icon}
                alt=""
                aria-hidden="true"
                referrerPolicy="no-referrer"
                className="w-[24px] h-[20px] sm:w-[28px] sm:h-[24px] object-contain"
              />
              <span className="truncate max-w-full px-0.5 leading-none">{tab.label}</span>
            </button>
          ))}
        </div>
      </nav>
    </>
  );
}
