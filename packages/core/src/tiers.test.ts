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
    [0.5, "common"],
    [0.15, "common"],
    [0.1499, "uncommon"],
    [0.06, "uncommon"],
    [0.03, "rare"],
    [0.005, "epic"],
    [0.001, "legendary"],
    [0, "legendary"],
  ])("share %f -> %s", (share, tier) => {
    expect(tierFromShare(share)).toBe(tier);
  });

  it("rejects invalid shares", () => {
    expect(() => tierFromShare(-0.1)).toThrow();
    expect(() => tierFromShare(Number.NaN)).toThrow();
  });

  it("awards points by tier", () => {
    expect(pointsFor("common")).toBe(10);
    expect(pointsFor("uncommon")).toBe(25);
    expect(pointsFor("rare")).toBe(50);
    expect(pointsFor("epic")).toBe(75);
    expect(pointsFor("legendary")).toBe(100);
  });
});
