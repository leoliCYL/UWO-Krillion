import { describe, expect, it } from "vitest";
import { allowedEdits, buildMatcher, findKeyCollisions } from "./matcher";
import type { AnswerSet } from "./types";

const set: AnswerSet = {
  id: "test-buildings",
  prompt: "Name a building",
  category: "campus",
  answers: [
    { id: "middlesex-college", display: "Middlesex College", aliases: ["MC"], tier: "common" },
    { id: "university-college", display: "University College", aliases: ["UC"], tier: "common" },
    {
      id: "db-weldon-library",
      display: "D.B. Weldon Library",
      aliases: ["Weldon", "Weldon Library"],
      tier: "common",
    },
    { id: "thames-hall", display: "Thames Hall", aliases: [], tier: "rare" },
    { id: "talbot-college", display: "Talbot College", aliases: [], tier: "rare" },
    { id: "elgin-hall", display: "Elgin Hall", aliases: [], tier: "epic" },
    { id: "essex-hall", display: "Essex Hall", aliases: [], tier: "epic" },
  ],
};
const matcher = buildMatcher(set);

const answerId = (input: string) => {
  const result = matcher.match(input);
  return result.kind === "exact" || result.kind === "fuzzy" ? result.answer.id : result.kind;
};

describe("buildMatcher", () => {
  it("matches display names and aliases exactly, ignoring case and punctuation", () => {
    expect(matcher.match("middlesex college")).toMatchObject({ kind: "exact" });
    expect(answerId("MC")).toBe("middlesex-college");
    expect(answerId("db weldon library")).toBe("db-weldon-library");
    expect(answerId("The D. B. Weldon Library")).toBe("db-weldon-library");
    expect(answerId("weldon!")).toBe("db-weldon-library");
  });

  it("matches when spacing is wrong", () => {
    expect(matcher.match("Middle sex College")).toMatchObject({ kind: "exact" });
    expect(answerId("ThamesHall")).toBe("thames-hall");
  });

  it("forgives typos within the length budget", () => {
    expect(matcher.match("Midlesex Collge")).toMatchObject({
      kind: "fuzzy",
      answer: { id: "middlesex-college" },
      distance: 2,
    });
    expect(answerId("Wledon")).toBe("db-weldon-library");
    expect(answerId("Thames Hal")).toBe("thames-hall");
  });

  it("never fuzzes short answers", () => {
    expect(answerId("MX")).toBe("none");
    expect(answerId("U")).toBe("none");
  });

  it("rejects guesses that are too far away", () => {
    expect(answerId("Medical Sciences")).toBe("none");
    expect(answerId("Talbot Collage Building")).toBe("none");
  });

  it("refuses to pick between equally close answers", () => {
    // A clear winner is still credited: "exginhall" is 1 edit from Elgin, 4 from Essex.
    const result = matcher.match("Exgin Hall");
    expect(result).toMatchObject({ kind: "fuzzy", answer: { id: "elgin-hall" } });
    // A true tie is not: "parthhall" is 1 edit from both.
    const tie = buildMatcher({
      ...set,
      answers: [
        { id: "a", display: "Perth Hall", aliases: [], tier: "common" },
        { id: "b", display: "Porth Hall", aliases: [], tier: "common" },
      ],
    }).match("Parth Hall");
    expect(tie).toMatchObject({ kind: "ambiguous" });
  });

  it("validates input", () => {
    expect(matcher.match("   ")).toEqual({ kind: "invalid", reason: "empty" });
    expect(matcher.match("x".repeat(81))).toEqual({ kind: "invalid", reason: "too_long" });
  });
});

describe("numbers", () => {
  const years = buildMatcher({
    id: "years",
    prompt: "Name a year",
    category: "test",
    answers: [
      { id: "y2021", display: "2021", aliases: [], tier: "common" },
      { id: "y1994", display: "1994", aliases: [], tier: "rare" },
      { id: "route-13", display: "Route 13", aliases: [], tier: "rare" },
    ],
  });
  const kind = (input: string) => {
    const r = years.match(input);
    return r.kind === "exact" || r.kind === "fuzzy" ? r.answer.id : r.kind;
  };

  it("never forgives a wrong digit", () => {
    expect(kind("2021")).toBe("y2021");
    expect(kind("2027")).toBe("none");
    expect(kind("1949")).toBe("none");
    expect(kind("Route 31")).toBe("none");
  });

  it("still forgives letters around the digits", () => {
    expect(kind("Rout 13")).toBe("route-13");
  });
});

describe("allowedEdits", () => {
  it.each([
    [2, 0],
    [3, 0],
    [4, 1],
    [5, 1],
    [6, 2],
    [10, 2],
    [11, 3],
    [40, 3],
  ])("length %i -> %i edits", (length, edits) => {
    expect(allowedEdits(length)).toBe(edits);
  });
});

describe("findKeyCollisions", () => {
  it("reports aliases shared by two answers", () => {
    const collisions = findKeyCollisions({
      ...set,
      answers: [
        { id: "a", display: "Alumni Hall", aliases: ["Alumni"], tier: "common" },
        { id: "b", display: "Alumni Stadium", aliases: ["alumni"], tier: "common" },
      ],
    });
    expect(collisions).toEqual([{ key: "alumni", answers: ["a", "b"] }]);
  });

  it("is empty for a clean set", () => {
    expect(findKeyCollisions(set)).toEqual([]);
  });
});
