/** Checks on the real content in content/prompts. */
import { buildMatcher, type MatchResult } from "@darkhorse/core";
import { describe, expect, it } from "vitest";
import { loadAndCompile } from "./load";

const { bundle } = await loadAndCompile();
const matcherFor = (id: string) => {
  const set = bundle.prompts.find((p) => p.id === id);
  if (!set) throw new Error(`missing prompt ${id}`);
  return buildMatcher(set);
};
const idOf = (r: MatchResult) => (r.kind === "exact" || r.kind === "fuzzy" ? r.answer.id : r.kind);

describe("content", () => {
  it("compiles", () => {
    expect(bundle.prompts.length).toBeGreaterThanOrEqual(5);
  });

  it.each([
    ["campus-buildings", "weldon", "db-weldon-library"],
    ["campus-buildings", "DB Weldon", "db-weldon-library"],
    ["campus-buildings", "the ucc", "university-community-centre"],
    ["campus-buildings", "Midlesex", "middlesex-college"],
    ["campus-buildings", "chemistry", "chemistry-building"],
    ["campus-buildings", "Natural Science Centre", "natural-sciences-centre"],
    ["campus-buildings", "natural sciences center", "natural-sciences-centre"],
    ["residences", "Sauga", "saugeen-maitland-hall"],
    ["residences", "med syd", "medway-sydenham-hall"],
    ["faculties", "kings", "kings-university-college"],
    ["faculties", "King's", "kings-university-college"],
    ["faculties", "schulich", "schulich-school-of-medicine-and-dentistry"],
    ["mustangs-sports", "track & field", "track-and-field"],
    ["mustangs-sports", "feild hockey", "field-hockey"],
    ["london-spots", "bud gardens", "canada-life-place"],
    ["london-spots", "the thames", "thames-river"],
    ["majors", "MOS", "management-and-organizational-studies"],
    ["majors", "psych", "psychology"],
    ["majors", "comp sci", "computer-science"],
  ])("%s: %j -> %s", (promptId, input, expected) => {
    expect(idOf(matcherFor(promptId).match(input))).toBe(expected);
  });

  it.each([
    ["campus-buildings", "Hogwarts"],
    ["residences", "Huron Hall Residence Tower"],
    ["mustangs-sports", "Quidditch"],
  ])("%s: %j is not accepted", (promptId, input) => {
    expect(idOf(matcherFor(promptId).match(input))).toBe("none");
  });
});
