/** Checks on the real content in content/prompts. */
import { buildMatcher, type MatchResult } from "@goose/core";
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
    ["residences", "lambton", "lambton-hall"],
    ["residences", "Bayfeild Hall", "bayfield-hall"],
    ["residences", "clare", "clare-hall"],
    ["residences", "university drive res", "university-drive-residence"],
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
    ["campus-food", "timmies", "tim-hortons"],
    ["campus-food", "einsteins cafe", "einsteins-cafe"],
    ["campus-food", "grad club", "grad-club"],
    ["campus-food", "the wave", "wave"],
    ["campus-food", "the cove", "cove"],
    ["oua-football", "queens", "queens"],
    ["oua-football", "u of t", "toronto"],
    ["oua-football", "gee gees", "ottawa"],
    ["oua-football", "mac", "mcmaster"],
    ["western-stereotypes", "parents money", "rich-parents"],
    ["western-stereotypes", "canada goose", "canada-goose-jackets"],
    ["western-stereotypes", "goose", "geese"],
    ["western-stereotypes", "foco", "foco"],
    ["goose-encounters", "chases", "chases-you"],
    ["goose-encounters", "charges", "charges-at-you"],
    ["goose-encounters", "hissing", "hisses-at-you"],
    ["goose-encounters", "steals my food", "steals-your-food"],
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
