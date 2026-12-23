import { describe, expect, it } from "vitest";
import { standingFromCounts, standingOf, summarizeScores } from "./stats";

describe("summarizeScores", () => {
  it("bins, averages and finds the median", () => {
    const s = summarizeScores([0, 40, 60, 210, 500], 500, 50);
    expect(s.players).toBe(5);
    expect(s.average).toBe(162);
    expect(s.median).toBe(60);
    expect(s.best).toBe(500);
    expect(s.bins).toHaveLength(11);
    expect(s.bins[0]).toEqual({ from: 0, to: 50, count: 2 });
    expect(s.bins[1]!.count).toBe(1);
    expect(s.bins[4]!.count).toBe(1);
    expect(s.bins[10]).toEqual({ from: 500, to: 550, count: 1 });
  });

  it("handles no scores", () => {
    const s = summarizeScores([], 500);
    expect(s).toMatchObject({ players: 0, average: 0, median: 0, best: 0 });
    expect(s.bins.every((b) => b.count === 0)).toBe(true);
  });

  it("extends the range for scores above the expected maximum", () => {
    expect(summarizeScores([560], 500, 50).bins.at(-1)).toEqual({ from: 550, to: 600, count: 1 });
  });
});

describe("standingOf", () => {
  it("ranks with ties and reports percentiles", () => {
    const scores = [100, 200, 200, 300, 400];
    expect(standingOf(400, scores)).toEqual({ rank: 1, beatPercent: 100, topPercent: 20 });
    expect(standingOf(200, scores)).toEqual({ rank: 3, beatPercent: 25, topPercent: 60 });
    expect(standingOf(100, scores)).toEqual({ rank: 5, beatPercent: 0, topPercent: 100 });
  });

  it("treats a lone player as top", () => {
    expect(standingOf(50, [50])).toEqual({ rank: 1, beatPercent: 100, topPercent: 100 });
  });
});

describe("standingFromCounts", () => {
  it("matches standingOf", () => {
    const scores = [50, 120, 120, 300, 500];
    for (const s of scores) {
      const above = scores.filter((x) => x > s).length;
      const below = scores.filter((x) => x < s).length;
      expect(standingFromCounts(above, below, scores.length)).toEqual(standingOf(s, scores));
    }
  });
});
