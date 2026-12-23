import { describe, expect, it } from "vitest";
import { ContentError, compileContent, serializeBundle } from "./compile";
import { SourcePromptSchema, type SourcePrompt } from "./schema";
import { parseZipfTable } from "./wordfreq";

const prompt = (overrides: Partial<SourcePrompt> = {}): SourcePrompt =>
  SourcePromptSchema.parse({
    id: "test",
    prompt: "Name a building",
    category: "Campus",
    answers: [
      { display: "Chemistry Building", tier: "rare" },
      { display: "Physics and Astronomy Building", aliases: ["P&A"], tier: "rare" },
      { display: "Western Student Recreation Centre", aliases: ["WSRC"], tier: "uncommon" },
      { display: "Middlesex College", aliases: ["MC"], tier: "common" },
      { display: "Thames Hall", tier: "legendary" },
    ],
    ...overrides,
  });

describe("compileContent", () => {
  it("requires exactly one Legendary in a manual prompt", () => {
    const none = prompt({
      answers: prompt().answers.map((a) => ({
        ...a,
        tier: a.tier === "legendary" ? "epic" : a.tier,
      })),
    });
    expect(() => compileContent({ prompts: [none] })).toThrow(/exactly one Legendary.*has 0/);
    const two = prompt({
      answers: prompt().answers.map((a) => ({ ...a, tier: "legendary" as const })),
    });
    expect(() => compileContent({ prompts: [two] })).toThrow(/exactly one Legendary.*has 5/);
  });

  it("grades a popularity prompt by share and keeps one Legendary", () => {
    const p = SourcePromptSchema.parse({
      id: "food",
      prompt: "Name a place to eat",
      category: "Food",
      rarity: "popularity",
      popularitySource: "Review counts",
      answers: [
        { display: "Tim Hortons", popularity: 900 },
        { display: "Starbucks", popularity: 700 },
        { display: "Subway", popularity: 300 },
        { display: "Kaiju Ramen", popularity: 40 },
        { display: "Founders Cafe", popularity: 2 },
        { display: "Chambers Cafe", popularity: 1 },
      ],
    });
    const tiers = compileContent({ prompts: [p] }).bundle.prompts[0]!.answers.map((a) => a.tier);
    // 900/1943 = 46% common, 300/1943 = 15% common, 40/1943 = 2% rare, 2/1943 = 0.1% -> Epic.
    expect(tiers).toEqual(["common", "common", "common", "rare", "epic", "legendary"]);
  });

  it("rejects a popularity prompt with missing numbers", () => {
    expect(() =>
      SourcePromptSchema.parse({
        id: "x",
        prompt: "x",
        category: "x",
        rarity: "popularity",
        popularitySource: "x",
        answers: ["a", "b", "c", "d", "e"].map((display) => ({ display })),
      }),
    ).toThrow(/popularity number/);
  });

  it("slugs ids and keeps author tiers", () => {
    const { bundle } = compileContent({ prompts: [prompt()] });
    const answers = bundle.prompts[0]!.answers;
    expect(answers.map((a) => a.id)).toEqual([
      "chemistry-building",
      "physics-and-astronomy-building",
      "western-student-recreation-centre",
      "middlesex-college",
      "thames-hall",
    ]);
    expect(answers[3]!.tier).toBe("common");
  });

  it("adds safe generated aliases", () => {
    const { bundle } = compileContent({ prompts: [prompt()] });
    const byId = new Map(bundle.prompts[0]!.answers.map((a) => [a.id, a]));
    expect(byId.get("chemistry-building")!.aliases).toContain("Chemistry");
    expect(byId.get("western-student-recreation-centre")!.aliases).toContain(
      "Student Recreation Centre",
    );
  });

  it("skips a generated alias that would collide with another answer", () => {
    const p = prompt({
      answers: [
        { display: "Music Building", aliases: [], tier: "rare", locked: false },
        { display: "Faculty of Music", aliases: ["Music"], tier: "rare", locked: false },
        { display: "A1", aliases: [], tier: "common", locked: false },
        { display: "B2", aliases: [], tier: "common", locked: false },
        { display: "C3", aliases: [], tier: "legendary", locked: false },
      ],
    });
    const { bundle } = compileContent({ prompts: [p] });
    expect(bundle.prompts[0]!.answers[0]!.aliases).toEqual([]);
  });

  it("rejects authored aliases that point at two answers", () => {
    const p = prompt({
      answers: [
        ...prompt().answers,
        { display: "Middlesex Hall", aliases: ["MC"], tier: "common", locked: false },
      ],
    });
    expect(() => compileContent({ prompts: [p] })).toThrow(ContentError);
  });

  it("rejects duplicate ids", () => {
    const p = prompt({
      answers: [
        ...prompt().answers,
        { display: "Thames Hall!", aliases: [], tier: "common", locked: false },
      ],
    });
    expect(() => compileContent({ prompts: [p] })).toThrow(/duplicate answer id "thames-hall"/);
  });

  it("requires a tier from somewhere", () => {
    const p = prompt();
    p.answers[0] = { ...p.answers[0]!, tier: undefined };
    expect(() => compileContent({ prompts: [p] })).toThrow(/has no tier/);
    const { prompts } = compileContent({
      prompts: [p],
      estimates: new Map([
        [
          "test",
          {
            promptId: "test",
            model: "m",
            generatedAt: "",
            shares: { "chemistry-building": 0.001 },
          },
        ],
      ]),
    });
    // 0.1% would be Legendary, but the author already picked Thames Hall for that slot.
    expect(prompts[0]!.answers[0]).toMatchObject({ tier: "epic", tierSource: "llm" });
  });

  it("uses word frequency for wordfreq prompts but respects locks", () => {
    const p = SourcePromptSchema.parse({
      id: "majors",
      prompt: "Name a major",
      category: "Academics",
      rarity: "wordfreq",
      answers: [
        { display: "Psychology", tier: "rare" },
        { display: "Biology", tier: "rare" },
        { display: "History", tier: "rare" },
        { display: "Linguistics", tier: "rare" },
        { display: "Actuarial Science", tier: "common", locked: true },
        { display: "Pharmacology", tier: "rare" },
        { display: "Geography", tier: "rare" },
        { display: "Anthropology", tier: "rare" },
        { display: "Physics", tier: "rare" },
        { display: "Classics", tier: "rare" },
      ],
    });
    const zipf = parseZipfTable(
      [
        "history\t5.5",
        "physics\t4.8",
        "biology\t4.6",
        "psychology\t4.5",
        "geography\t4.3",
        "classics\t4.0",
        "anthropology\t3.6",
        "linguistics\t3.4",
        "pharmacology\t3.0",
        "actuarial science\t2.0",
      ].join("\n"),
    );
    const { prompts } = compileContent({ prompts: [p], zipf });
    const tiers = Object.fromEntries(
      prompts[0]!.answers.map((a) => [a.id, [a.tier, a.tierSource]]),
    );
    expect(tiers["history"]).toEqual(["common", "wordfreq"]);
    expect(tiers["pharmacology"]).toEqual(["legendary", "wordfreq"]);
    expect(tiers["actuarial-science"]).toEqual(["common", "locked"]);
  });

  it("falls back to author tiers when word frequency is incomplete", () => {
    const p = prompt({ rarity: "wordfreq" });
    const { prompts, warnings } = compileContent({
      prompts: [p],
      zipf: parseZipfTable("thames hall\t3"),
    });
    expect(prompts[0]!.answers.every((a) => a.tierSource === "author")).toBe(true);
    expect(warnings).toHaveLength(1);
  });

  it("leaves inactive prompts out of the bundle", () => {
    const { bundle, prompts } = compileContent({ prompts: [prompt({ active: false })] });
    expect(bundle.prompts).toEqual([]);
    expect(prompts).toHaveLength(1);
  });

  it("produces a stable hash and serialization", () => {
    const a = compileContent({ prompts: [prompt()] }).bundle;
    const b = compileContent({ prompts: [prompt()] }).bundle;
    expect(a.contentHash).toBe(b.contentHash);
    expect(JSON.parse(serializeBundle(a))).toEqual(a);
  });
});
