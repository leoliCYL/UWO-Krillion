import { createHash } from "node:crypto";
import {
  answerKeys,
  compact,
  findKeyCollisions,
  normalize,
  tierFromShare,
  withOneLegendary,
  TIER_IDS,
  type Answer,
  type AnswerSet,
  type CompiledBundle,
  type TierId,
} from "@goose/core";
import type { EstimateFile, SourcePrompt } from "./schema";
import { slugify } from "./slug";
import { tiersFromZipf, type ZipfTable } from "./wordfreq";

export type TierSource = "locked" | "wordfreq" | "popularity" | "author" | "llm";

export interface CompiledAnswer extends Answer {
  locked: boolean;
  tierSource: TierSource;
}

export interface CompiledPrompt extends AnswerSet {
  active: boolean;
  answers: CompiledAnswer[];
}

export interface CompileInput {
  prompts: SourcePrompt[];
  zipf?: ZipfTable;
  estimates?: Map<string, EstimateFile>;
}

export interface CompileResult {
  bundle: CompiledBundle;
  /** Full detail (lock flags, tier sources, inactive prompts) for seeding the database. */
  prompts: CompiledPrompt[];
  warnings: string[];
}

export class ContentError extends Error {
  constructor(public readonly problems: string[]) {
    super(`Content has ${problems.length} problem(s):\n  - ${problems.join("\n  - ")}`);
  }
}

/** Suffixes players often drop: "Chemistry Building" -> "Chemistry". */
const DROPPABLE_SUFFIXES = [" building"];
/** Prefixes players often drop: "Western Student Recreation Centre" -> "Student Recreation Centre". */
const DROPPABLE_PREFIXES = ["western "];

function generatedAliases(display: string): string[] {
  const key = display.toLowerCase().trim();
  const out: string[] = [];
  for (const suffix of DROPPABLE_SUFFIXES) {
    if (key.endsWith(suffix) && key.length > suffix.length)
      out.push(display.slice(0, -suffix.length));
  }
  for (const prefix of DROPPABLE_PREFIXES) {
    if (key.startsWith(prefix) && key.length > prefix.length)
      out.push(display.slice(prefix.length));
  }
  return out;
}

export function compileContent({ prompts, zipf, estimates }: CompileInput): CompileResult {
  const problems: string[] = [];
  const warnings: string[] = [];
  const seenPromptIds = new Set<string>();
  const compiled: CompiledPrompt[] = [];

  for (const source of [...prompts].sort((a, b) => a.id.localeCompare(b.id))) {
    const where = `prompt "${source.id}"`;
    if (seenPromptIds.has(source.id)) problems.push(`${where}: duplicate prompt id`);
    seenPromptIds.add(source.id);

    // 1. Ids and authored aliases.
    const ids = new Set<string>();
    const answers: CompiledAnswer[] = [];
    for (const a of source.answers) {
      const id = a.id ?? slugify(a.display);
      if (!id) problems.push(`${where}: answer "${a.display}" has no letters or digits`);
      if (ids.has(id)) problems.push(`${where}: duplicate answer id "${id}"`);
      ids.add(id);
      const aliases = [...new Set(a.aliases.map((s) => s.trim()))].filter(
        (alias) => slugify(alias) !== slugify(a.display),
      );
      answers.push({
        id,
        display: a.display.trim(),
        aliases,
        tier: a.tier ?? "rare",
        locked: a.locked,
        tierSource: "author",
      });
    }

    const authoredSet: AnswerSet = {
      id: source.id,
      prompt: source.prompt,
      category: source.category,
      answers,
    };
    for (const c of findKeyCollisions(authoredSet)) {
      problems.push(`${where}: "${c.key}" matches more than one answer (${c.answers.join(", ")})`);
    }

    // 2. Generated aliases, kept only when they don't collide with anything.
    const owner = new Map<string, string>();
    for (const answer of answers) {
      for (const key of answerKeys(answer)) {
        owner.set(key, answer.id);
        owner.set(compact(key), answer.id);
      }
    }
    for (const answer of answers) {
      for (const alias of generatedAliases(answer.display)) {
        const key = normalize(alias);
        const holders = [owner.get(key), owner.get(compact(key))].filter(Boolean);
        if (holders.some((h) => h !== answer.id)) continue;
        if (holders.length === 0) {
          answer.aliases.push(alias);
          owner.set(key, answer.id);
          owner.set(compact(key), answer.id);
        }
      }
    }

    // 3. Tiers.
    const sourceById = new Map(source.answers.map((a, i) => [answers[i]!.id, a]));
    const wordfreqTiers =
      source.rarity === "wordfreq" && zipf
        ? tiersFromZipf(
            answers.map((a) => a.display),
            zipf,
          )
        : null;
    if (source.rarity === "wordfreq" && !wordfreqTiers) {
      warnings.push(
        `${where}: rarity is "wordfreq" but wordfreq.tsv is missing terms; run \`npm run wordfreq -w @goose/pipeline\`. Using author tiers.`,
      );
    }
    const estimate = estimates?.get(source.id);
    const totalPopularity = source.answers.reduce((sum, a) => sum + (a.popularity ?? 0), 0);
    if (source.rarity === "popularity" && totalPopularity <= 0) {
      problems.push(`${where}: popularity numbers add up to 0`);
    }

    answers.forEach((answer, i) => {
      const src = sourceById.get(answer.id)!;
      let tier: TierId | undefined;
      let tierSource: TierSource;
      if (src.locked) {
        tier = src.tier;
        tierSource = "locked";
      } else if (source.rarity === "popularity" && totalPopularity > 0) {
        tier = tierFromShare((src.popularity ?? 0) / totalPopularity);
        tierSource = "popularity";
      } else if (wordfreqTiers) {
        tier = wordfreqTiers[i];
        tierSource = "wordfreq";
      } else if (src.tier) {
        tier = src.tier;
        tierSource = "author";
      } else if (estimate && estimate.shares[answer.id] !== undefined) {
        tier = tierFromShare(estimate.shares[answer.id]!);
        tierSource = "llm";
      } else {
        problems.push(
          `${where}: answer "${answer.display}" has no tier. Add one, or run \`npm run llm:estimate -w @goose/pipeline -- ${source.id}\`.`,
        );
        tierSource = "author";
      }
      answer.tier = tier ?? "rare";
      answer.tierSource = tierSource;
    });

    // 4. Exactly one Legendary. Authors pick it by hand; data-driven tiers get the rarest answer.
    if (source.rarity === "manual") {
      // The author's Legendary wins; estimated answers top out at Epic beside it.
      if (answers.some((a) => a.tier === "legendary" && a.tierSource !== "llm")) {
        for (const a of answers)
          if (a.tierSource === "llm" && a.tier === "legendary") a.tier = "epic";
      }
      const legendaries = answers.filter((a) => a.tier === "legendary");
      if (legendaries.length !== 1) {
        problems.push(
          `${where}: needs exactly one Legendary answer, has ${legendaries.length}` +
            (legendaries.length > 1 ? ` (${legendaries.map((a) => a.display).join(", ")})` : ""),
        );
      }
    } else {
      const fixed = withOneLegendary(
        answers.map((a, i) => ({
          tier: a.tier,
          locked: a.locked,
          // Rarer = lower. Popularity is direct; otherwise rank by tier, later answers rarer.
          score:
            source.rarity === "popularity"
              ? (source.answers[i]!.popularity ?? 0)
              : (TIER_IDS.length - TIER_IDS.indexOf(a.tier)) * 10_000 - i,
        })),
      );
      answers.forEach((a, i) => (a.tier = fixed[i]!));
    }

    compiled.push({ ...authoredSet, active: source.active, answers });
  }

  if (problems.length > 0) throw new ContentError(problems);

  const live: AnswerSet[] = compiled
    .filter((p) => p.active)
    .map((p) => ({
      id: p.id,
      prompt: p.prompt,
      category: p.category,
      answers: p.answers.map(({ id, display, aliases, tier }) => ({ id, display, aliases, tier })),
    }));
  const contentHash = createHash("sha256").update(JSON.stringify(live)).digest("hex");
  return { bundle: { version: 1, contentHash, prompts: live }, prompts: compiled, warnings };
}

/** Stable, diff-friendly serialization: one answer per line. */
export function serializeBundle(bundle: CompiledBundle): string {
  const lines: string[] = [];
  lines.push("{");
  lines.push(`  "version": ${bundle.version},`);
  lines.push(`  "contentHash": ${JSON.stringify(bundle.contentHash)},`);
  lines.push(`  "prompts": [`);
  bundle.prompts.forEach((p, pi) => {
    lines.push("    {");
    lines.push(`      "id": ${JSON.stringify(p.id)},`);
    lines.push(`      "prompt": ${JSON.stringify(p.prompt)},`);
    lines.push(`      "category": ${JSON.stringify(p.category)},`);
    lines.push(`      "answers": [`);
    p.answers.forEach((a, ai) => {
      const comma = ai < p.answers.length - 1 ? "," : "";
      lines.push(`        ${JSON.stringify(a)}${comma}`);
    });
    lines.push("      ]");
    lines.push(`    }${pi < bundle.prompts.length - 1 ? "," : ""}`);
  });
  lines.push("  ]");
  lines.push("}");
  return `${lines.join("\n")}\n`;
}
