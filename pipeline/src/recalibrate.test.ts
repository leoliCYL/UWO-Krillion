import { describe, expect, it } from "vitest";
import { recalibratePrompt, recalibratedTier, type AnswerStats } from "./recalibrate";

describe("recalibratedTier", () => {
  it("keeps the prior when there is no data", () => {
    expect(recalibratedTier("rare", 0, 0)).toBe("rare");
    expect(recalibratedTier("common", 0, 0)).toBe("common");
  });

  it("moves toward observed share with enough data", () => {
    // Author thought it was rare, but 30% of 1,000 players said it.
    expect(recalibratedTier("legendary", 300, 1000)).toBe("common");
    // Author thought it was common, but nobody said it.
    expect(recalibratedTier("common", 0, 2000)).toBe("legendary");
  });

  it("resists small samples", () => {
    // 1 of 5 guesses is 20%, but that is not enough evidence to leave Legendary for Common.
    expect(recalibratedTier("legendary", 1, 5)).not.toBe("common");
  });

  it("validates counts", () => {
    expect(() => recalibratedTier("common", 5, 2)).toThrow();
    expect(() => recalibratedTier("common", -1, 2)).toThrow();
  });
});

describe("recalibratePrompt", () => {
  const a = (id: string, priorTier: AnswerStats["priorTier"], picks: number, locked = false) => ({
    id,
    priorTier,
    tier: priorTier,
    locked,
    picks,
  });

  it("keeps exactly one Legendary as data arrives", () => {
    // Nobody named either rare answer, so both would compute as Legendary.
    const tiers = recalibratePrompt(
      [a("tims", "common", 600), a("spoke", "common", 400), a("x", "rare", 0), a("y", "epic", 0)],
      1000,
    );
    expect(tiers.filter((t) => t === "legendary")).toHaveLength(1);
    expect(tiers[3]).toBe("legendary"); // the rarer prior wins the tie-break on share
  });

  it("respects a locked Legendary", () => {
    const tiers = recalibratePrompt(
      [a("tims", "common", 999), a("gem", "legendary", 1, true), a("z", "rare", 0)],
      1000,
    );
    expect(tiers).toEqual(["common", "legendary", "epic"]);
  });
});
