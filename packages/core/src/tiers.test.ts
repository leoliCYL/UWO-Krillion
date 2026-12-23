import { describe, expect, it } from "vitest";
import { TIERS, pointsFor, tierFromShare, withOneLegendary, type TierId } from "./tiers";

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

describe("withOneLegendary", () => {
  const c = (tier: TierId, score: number, locked = false) => ({ tier, score, locked });

  it("makes the lowest-scored answer the only Legendary", () => {
    expect(withOneLegendary([c("common", 900), c("rare", 40), c("epic", 3)])).toEqual([
      "common",
      "rare",
      "legendary",
    ]);
  });

  it("demotes extra Legendaries to Epic", () => {
    expect(withOneLegendary([c("legendary", 5), c("legendary", 2), c("common", 99)])).toEqual([
      "epic",
      "legendary",
      "common",
    ]);
  });

  it("prefers an existing Legendary on a tie", () => {
    expect(withOneLegendary([c("epic", 1), c("legendary", 1), c("epic", 1)])).toEqual([
      "epic",
      "legendary",
      "epic",
    ]);
  });

  it("lets a locked Legendary keep the slot", () => {
    expect(withOneLegendary([c("legendary", 50, true), c("epic", 1)])).toEqual([
      "legendary",
      "epic",
    ]);
  });

  it("never moves a locked answer", () => {
    expect(withOneLegendary([c("common", 0, true), c("rare", 9)])).toEqual(["common", "legendary"]);
  });

  it("handles an empty list", () => {
    expect(withOneLegendary([])).toEqual([]);
  });
});
