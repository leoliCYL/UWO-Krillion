import { describe, expect, it } from "vitest";
import { recalibratedTier } from "./recalibrate";

describe("recalibratedTier", () => {
  it("keeps the prior when there is no data", () => {
    expect(recalibratedTier("canter", 0, 0)).toBe("canter");
    expect(recalibratedTier("herd", 0, 0)).toBe("herd");
  });

  it("moves toward observed share with enough data", () => {
    // Author thought it was rare, but 30% of 1,000 players said it.
    expect(recalibratedTier("darkhorse", 300, 1000)).toBe("herd");
    // Author thought it was common, but nobody said it.
    expect(recalibratedTier("herd", 0, 2000)).toBe("darkhorse");
  });

  it("resists small samples", () => {
    // 1 of 5 guesses is 20%, but that is not enough evidence to leave Dark Horse for Herd.
    expect(recalibratedTier("darkhorse", 1, 5)).not.toBe("herd");
  });

  it("validates counts", () => {
    expect(() => recalibratedTier("herd", 5, 2)).toThrow();
    expect(() => recalibratedTier("herd", -1, 2)).toThrow();
  });
});
