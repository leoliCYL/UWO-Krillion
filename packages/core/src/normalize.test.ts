import { describe, expect, it } from "vitest";
import { compact, normalize } from "./normalize";

describe("normalize", () => {
  it.each([
    ["D.B. Weldon Library", "db weldon library"],
    ["  The   Spoke!! ", "spoke"],
    ["King's University College", "kings university college"],
    ["King’s", "kings"],
    ["Café Thames", "cafe thames"],
    ["Arts & Humanities", "arts and humanities"],
    ["FIMS+Nursing", "fims and nursing"],
    ["Natural Sciences Center", "natural sciences centre"],
    ["Medway-Sydenham Hall", "medway sydenham hall"],
    ["the", "the"],
    ["", ""],
    ["!!!", ""],
  ])("%j -> %j", (input, expected) => {
    expect(normalize(input)).toBe(expected);
  });

  it("removes spaces in compact form", () => {
    expect(compact(normalize("Middle Sex College"))).toBe("middlesexcollege");
  });
});
