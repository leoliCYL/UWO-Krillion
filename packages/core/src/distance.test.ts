import { describe, expect, it } from "vitest";
import { osaDistance } from "./distance";

describe("osaDistance", () => {
  it.each([
    ["", "", 0],
    ["abc", "", 3],
    ["", "abc", 3],
    ["weldon", "weldon", 0],
    ["weldon", "wledon", 1], // transposition
    ["weldon", "weldn", 1], // deletion
    ["weldon", "weldoon", 1], // insertion
    ["weldon", "waldon", 1], // substitution
    ["kitten", "sitting", 3],
    ["ca", "abc", 3], // OSA (not full Damerau) distance
  ])("%j vs %j = %i", (a, b, expected) => {
    expect(osaDistance(a, b)).toBe(expected);
    expect(osaDistance(b, a)).toBe(expected);
  });

  it("returns max + 1 when the distance exceeds max", () => {
    expect(osaDistance("middlesex", "medicine", 2)).toBe(3);
    expect(osaDistance("abcdefgh", "a", 2)).toBe(3);
  });

  it("returns the exact distance when within max", () => {
    expect(osaDistance("weldon", "wledon", 2)).toBe(1);
    expect(osaDistance("thames", "thmaes", 1)).toBe(1);
  });
});
