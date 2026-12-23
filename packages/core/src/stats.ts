/** Score distribution maths for the post-game "where do you stand" chart. */

export interface ScoreBin {
  /** Inclusive lower edge, in metres. */
  from: number;
  /** Exclusive upper edge. */
  to: number;
  count: number;
}

export interface ScoreSummary {
  players: number;
  average: number;
  median: number;
  best: number;
  bins: ScoreBin[];
}

/** Bucket scores from 0 to maxScore (inclusive) into equal bins. */
export function summarizeScores(
  scores: readonly number[],
  maxScore: number,
  binSize = 50,
): ScoreSummary {
  if (binSize <= 0) throw new Error("binSize must be positive");
  const top = Math.max(maxScore, ...scores, 0);
  const binCount = Math.floor(top / binSize) + 1;
  const bins: ScoreBin[] = Array.from({ length: binCount }, (_, i) => ({
    from: i * binSize,
    to: (i + 1) * binSize,
    count: 0,
  }));
  for (const s of scores)
    bins[Math.min(binCount - 1, Math.max(0, Math.floor(s / binSize)))]!.count++;
  const sorted = [...scores].sort((a, b) => a - b);
  const n = sorted.length;
  const median =
    n === 0 ? 0 : n % 2 ? sorted[(n - 1) / 2]! : (sorted[n / 2 - 1]! + sorted[n / 2]!) / 2;
  return {
    players: n,
    average: n === 0 ? 0 : Math.round(sorted.reduce((a, b) => a + b, 0) / n),
    median: Math.round(median),
    best: n === 0 ? 0 : sorted[n - 1]!,
    bins,
  };
}

export interface Standing {
  /** 1 = best. Ties share a rank. */
  rank: number;
  /** Share of the other players this score beat, 0-100. */
  beatPercent: number;
  /** "Top X%" figure, 1-100. */
  topPercent: number;
}

/** Where one score sits among all scores (which should include it). */
export function standingOf(score: number, scores: readonly number[]): Standing {
  const above = scores.filter((s) => s > score).length;
  const below = scores.filter((s) => s < score).length;
  return standingFromCounts(above, below, scores.length);
}

/**
 * The same standing from counts alone, so a database can answer with three
 * indexed counts instead of shipping every score: players above you, players
 * below you, and players in total (including you).
 */
export function standingFromCounts(above: number, below: number, total: number): Standing {
  const others = Math.max(0, total - 1);
  return {
    rank: above + 1,
    beatPercent: others === 0 ? 100 : Math.round((below / others) * 100),
    topPercent: total === 0 ? 100 : Math.max(1, Math.ceil(((above + 1) / total) * 100)),
  };
}
