export interface FastestCard {
  id: string;
  rank?: number;
  name: string;
  institution: string;
  timeMs: number;
  isDemo?: boolean;
  isMe?: boolean;
}

interface DemoSeed {
  id: string;
  name: string;
  state: string;
  /** Per-question response speeds in milliseconds (rounded to ms) */
  timesMs: number[];
}

export const DEMO_CONTESTANTS: DemoSeed[] = [
  { id: 'demo-aman', name: 'Aman', state: 'Assam', timesMs: [1384, 3842, 2415, 4920, 2910] },
  { id: 'demo-rahul', name: 'Rahul', state: 'Odisha', timesMs: [2148, 2915, 3190, 5210, 1745] },
  { id: 'demo-suresh', name: 'Suresh', state: 'Telangana', timesMs: [2895, 5610, 3820, 4430, 5420] },
  { id: 'demo-vikram', name: 'Vikram', state: 'Maharashtra', timesMs: [3412, 3490, 4280, 1895, 3360] },
  { id: 'demo-rohit', name: 'Rohit', state: 'Uttar Pradesh', timesMs: [4065, 4875, 1960, 3980, 4985] },
  { id: 'demo-pooja', name: 'Pooja', state: 'West Bengal', timesMs: [4690, 4290, 5140, 3540, 2630] },
  { id: 'demo-priya', name: 'Priya', state: 'Bihar', timesMs: [5340, 1785, 4695, 3190, 2295] },
  { id: 'demo-anjali', name: 'Anjali', state: 'Gujarat', timesMs: [6125, 2360, 2890, 4120, 2040] },
  { id: 'demo-neha', name: 'Neha', state: 'Tamil Nadu', timesMs: [6890, 3210, 5840, 2560, 5910] },
  { id: 'demo-meena', name: 'Meena', state: 'Karnataka', timesMs: [7645, 3620, 5490, 2840, 3720] },
];

export interface RealParticipantSeed {
  name: string;
  institution: string;
  baseTimeMs: number;
}

/**
 * Generates up to 10 fastest contestants for a given question index,
 * strictly sorted in ascending order of millisecond response time.
 */
export function buildQuestionFastestFeed(
  questionIdx: number,
  realParticipants: RealParticipantSeed[] = [],
  minDelayMs = 0
): FastestCard[] {
  const cards: FastestCard[] = [];
  const shiftCardTime = (rawMs: number) =>
    minDelayMs > 0
      ? Math.max(minDelayMs + 150, Math.min(minDelayMs + 12500, minDelayMs + rawMs - 900))
      : rawMs;

  // Include live/real contestants with slight deterministic per-question ms offset
  realParticipants.slice(0, 6).forEach((p, idx) => {
    const jitter = ((questionIdx * 437 + idx * 719) % 1900) - 650;
    const ms = Math.max(1150, Math.min(9800, Math.round(p.baseTimeMs + jitter)));
    cards.push({
      id: `real-${idx}-${p.name}`,
      name: p.name,
      institution: p.institution || 'Scholar',
      timeMs: shiftCardTime(ms),
      isDemo: false,
    });
  });

  // Fill with demo contestants so there are always at least 10 (5 Left + 5 Right)
  DEMO_CONTESTANTS.forEach((d, idx) => {
    const baseMs = d.timesMs[questionIdx % d.timesMs.length];
    const cycleShift = questionIdx >= d.timesMs.length ? ((questionIdx * 313 + idx * 179) % 620) - 240 : 0;
    const rawMs = Math.max(1050, baseMs + cycleShift);
    cards.push({
      id: `${d.id}-q${questionIdx}`,
      name: d.name,
      institution: d.state,
      timeMs: shiftCardTime(rawMs),
      isDemo: true,
    });
  });

  return cards.sort((a, b) => a.timeMs - b.timeMs).slice(0, 10);
}

export function formatSecondsMillis(ms: number): string {
  return `${(Math.max(0, ms) / 1000).toFixed(3)}s`;
}
