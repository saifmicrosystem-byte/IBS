export interface FastestCard {
  id: string;
  rank?: number;
  name: string;
  institution: string;
  timeMs: number;
  isDemo?: boolean;
  isMe?: boolean;
}

export interface RealParticipantSeed {
  name: string;
  institution: string;
  baseTimeMs: number;
}

/**
 * Generates up to 10 fastest real contestants for a given question index,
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

  realParticipants.slice(0, 10).forEach((p, idx) => {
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

  return cards.sort((a, b) => a.timeMs - b.timeMs).slice(0, 10);
}

export function formatSecondsMillis(ms: number): string {
  return `${(Math.max(0, ms) / 1000).toFixed(3)}s`;
}
