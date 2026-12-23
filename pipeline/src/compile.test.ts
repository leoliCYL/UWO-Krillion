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
      { display: "Chemistry Building", tier: "canter" },
      { display: "Physics and Astronomy Building", aliases: ["P&A"], tier: "canter" },
      { display: "Western Student Recreation Centre", aliases: ["WSRC"], tier: "trotter" },
      { display: "Middlesex College", aliases: ["MC"], tier: "herd" },
      { display: "Thames Hall", tier: "galloper" },
    ],
    ...overrides,
  });

describe("compileContent", () => {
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
    expect(answers[3]!.tier).toBe("herd");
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
        { display: "Music Building", aliases: [], tier: "canter", locked: false },
        { display: "Faculty of Music", aliases: ["Music"], tier: "canter", locked: false },
        { display: "A1", aliases: [], tier: "herd", locked: false },
        { display: "B2", aliases: [], tier: "herd", locked: false },
        { display: "C3", aliases: [], tier: "herd", locked: false },
      ],
    });
    const { bundle } = compileContent({ prompts: [p] });
    expect(bundle.prompts[0]!.answers[0]!.aliases).toEqual([]);
  });

  it("rejects authored aliases that point at two answers", () => {
    const p = prompt({
      answers: [
        ...prompt().answers,
        { display: "Middlesex Hall", aliases: ["MC"], tier: "herd", locked: false },
      ],
    });
    expect(() => compileContent({ prompts: [p] })).toThrow(ContentError);
  });

  it("rejects duplicate ids", () => {
    const p = prompt({
      answers: [
        ...prompt().answers,
        { display: "Thames Hall!", aliases: [], tier: "herd", locked: false },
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
    expect(prompts[0]!.answers[0]).toMatchObject({ tier: "darkhorse", tierSource: "llm" });
  });

  it("uses word frequency for wordfreq prompts but respects locks", () => {
    const p = SourcePromptSchema.parse({
      id: "majors",
      prompt: "Name a major",
      category: "Academics",
      rarity: "wordfreq",
      answers: [
        { display: "Psychology", tier: "canter" },
        { display: "Biology", tier: "canter" },
        { display: "History", tier: "canter" },
        { display: "Linguistics", tier: "canter" },
        { display: "Actuarial Science", tier: "herd", locked: true },
        { display: "Pharmacology", tier: "canter" },
        { display: "Geography", tier: "canter" },
        { display: "Anthropology", tier: "canter" },
        { display: "Physics", tier: "canter" },
        { display: "Classics", tier: "canter" },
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
    expect(tiers["history"]).toEqual(["herd", "wordfreq"]);
    expect(tiers["pharmacology"]).toEqual(["darkhorse", "wordfreq"]);
    expect(tiers["actuarial-science"]).toEqual(["herd", "locked"]);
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
