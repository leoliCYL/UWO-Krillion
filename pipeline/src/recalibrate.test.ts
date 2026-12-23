import { describe, expect, it } from "vitest";
import { recalibratedTier } from "./recalibrate";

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
