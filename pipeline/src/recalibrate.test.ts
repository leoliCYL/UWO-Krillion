import { describe, expect, it } from "vitest";
import { recalibratedTier } from "./recalibrate";

describe("recalibratedTier", () => {
  it("keeps the prior when there is no data", () => {
    expect(recalibratedTier("honk", 0, 0)).toBe("honk");
    expect(recalibratedTier("gaggle", 0, 0)).toBe("gaggle");
  });

  it("moves toward observed share with enough data", () => {
    // Author thought it was rare, but 30% of 1,000 players said it.
    expect(recalibratedTier("golden", 300, 1000)).toBe("gaggle");
    // Author thought it was common, but nobody said it.
    expect(recalibratedTier("gaggle", 0, 2000)).toBe("golden");
  });

  it("resists small samples", () => {
    // 1 of 5 guesses is 20%, but that is not enough evidence to leave Golden Goose for Gaggle.
    expect(recalibratedTier("golden", 1, 5)).not.toBe("gaggle");
  });

  it("validates counts", () => {
    expect(() => recalibratedTier("gaggle", 5, 2)).toThrow();
    expect(() => recalibratedTier("gaggle", -1, 2)).toThrow();
  });
});
