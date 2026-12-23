import { describe, expect, it } from "vitest";
import { TIERS, pointsFor, tierFromShare } from "./tiers";

describe("tiers", () => {
  it("are ordered from most common to rarest with increasing points", () => {
    for (let i = 1; i < TIERS.length; i++) {
      expect(TIERS[i]!.points).toBeGreaterThan(TIERS[i - 1]!.points);
      expect(TIERS[i]!.minShare).toBeLessThan(TIERS[i - 1]!.minShare);
    }
  });

  it("place each tier's typical share inside that tier", () => {
    for (const tier of TIERS) expect(tierFromShare(tier.typicalShare)).toBe(tier.id);
  });

  it.each([
    [0.5, "gaggle"],
    [0.15, "gaggle"],
    [0.1499, "waddle"],
    [0.06, "waddle"],
    [0.03, "honk"],
    [0.005, "wingspan"],
    [0.001, "golden"],
    [0, "golden"],
  ])("share %f -> %s", (share, tier) => {
    expect(tierFromShare(share)).toBe(tier);
  });

  it("rejects invalid shares", () => {
    expect(() => tierFromShare(-0.1)).toThrow();
    expect(() => tierFromShare(Number.NaN)).toThrow();
  });

  it("awards points by tier", () => {
    expect(pointsFor("gaggle")).toBe(4);
    expect(pointsFor("golden")).toBe(100);
  });
});
