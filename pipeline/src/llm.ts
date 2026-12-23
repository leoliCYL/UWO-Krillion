/**
 * Offline LLM assistance for content authors. Nothing here runs while people
 * play: these helpers draft data that a human reviews before it ships.
 *
 * Credentials: `ant auth login`, or set ANTHROPIC_API_KEY.
 */
import "./env";
import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import type { CompiledPrompt } from "./compile";

export const MODEL = "claude-opus-5-5";

const SYSTEM = `You help maintain a trivia game for students at Western University (London, Ontario, Canada).
Players answer prompts like "Name a building on Western's main campus"; rarer correct answers score more.
Be factual. Only include things you are confident exist and are commonly called by that name. When unsure, leave it out or mark it low confidence.`;

let client: Anthropic | undefined;
function getClient(): Anthropic {
  client ??= new Anthropic();
  return client;
}

/**
 * One structured-output request. Uses server-side refusal fallbacks
 * ("default" routing) so a policy decline is retried on a fallback model
 * within the same call instead of failing the pipeline run.
 */
async function structured<T>(
  schema: z.ZodType<T>,
  jsonSchema: Record<string, unknown>,
  prompt: string,
): Promise<T> {
  const response = await getClient().beta.messages.create({
    model: MODEL,
    max_tokens: 16000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    system: SYSTEM,
    output_config: { effort: "medium", format: { type: "json_schema", schema: jsonSchema } },
    messages: [{ role: "user", content: prompt }],
  });

  if (response.stop_reason === "refusal") {
    const details = response.stop_details;
    const category = details?.type === "refusal" ? details.category : null;
    throw new Error(`The model declined (${category ?? "no category"}).`);
  }
  if (response.stop_reason === "max_tokens") {
    throw new Error("The response hit max_tokens before finishing; try a smaller prompt.");
  }
  const text = response.content
    .flatMap((block) => (block.type === "text" ? [block.text] : []))
    .join("");
  return schema.parse(JSON.parse(text));
}

function describeAnswers(prompt: CompiledPrompt): string {
  return prompt.answers
    .map(
      (a) =>
        `- id=${a.id} | ${a.display}${a.aliases.length ? ` (also: ${a.aliases.join(", ")})` : ""}`,
    )
    .join("\n");
}

// --- Share estimates -------------------------------------------------------

const EstimateSchema = z.object({
  estimates: z.array(z.object({ id: z.string(), share: z.number().min(0) })),
});

const ESTIMATE_JSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["estimates"],
  properties: {
    estimates: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["id", "share"],
        properties: { id: { type: "string" }, share: { type: "number" } },
      },
    },
  },
};

/**
 * Estimate, for each answer, the share of Western students who would give it
 * as their single answer. Returns shares normalized to sum to 1.
 */
export async function estimateShares(prompt: CompiledPrompt): Promise<Record<string, number>> {
  const result = await structured(
    EstimateSchema,
    ESTIMATE_JSON_SCHEMA,
    `Prompt: "${prompt.prompt}"

Imagine 1,000 current Western students each get 25 seconds to give ONE answer to this prompt.
For every answer below, estimate the fraction of those students who would give it.
Familiar, high-traffic, first-year things are named most; obscure ones almost never.
The fractions should add up to about 1. Return every id exactly once.

Answers:
${describeAnswers(prompt)}`,
  );

  const known = new Set(prompt.answers.map((a) => a.id));
  const shares: Record<string, number> = {};
  for (const { id, share } of result.estimates) {
    if (known.has(id)) shares[id] = share;
  }
  const missing = [...known].filter((id) => shares[id] === undefined);
  if (missing.length > 0) throw new Error(`Model skipped answers: ${missing.join(", ")}`);
  const total = Object.values(shares).reduce((sum, s) => sum + s, 0);
  if (total <= 0) throw new Error("Model returned all-zero shares");
  for (const id of Object.keys(shares)) shares[id] = shares[id]! / total;
  return shares;
}

// --- Suggestions -----------------------------------------------------------

const SuggestionSchema = z.object({
  newAnswers: z.array(
    z.object({
      display: z.string(),
      aliases: z.array(z.string()),
      confidence: z.enum(["high", "medium", "low"]),
      note: z.string(),
    }),
  ),
  newAliases: z.array(z.object({ id: z.string(), aliases: z.array(z.string()) })),
  doubtful: z.array(z.object({ id: z.string(), reason: z.string() })),
});
export type Suggestions = z.infer<typeof SuggestionSchema>;

const SUGGESTION_JSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["newAnswers", "newAliases", "doubtful"],
  properties: {
    newAnswers: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["display", "aliases", "confidence", "note"],
        properties: {
          display: { type: "string" },
          aliases: { type: "array", items: { type: "string" } },
          confidence: { type: "string", enum: ["high", "medium", "low"] },
          note: { type: "string" },
        },
      },
    },
    newAliases: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["id", "aliases"],
        properties: {
          id: { type: "string" },
          aliases: { type: "array", items: { type: "string" } },
        },
      },
    },
    doubtful: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["id", "reason"],
        properties: { id: { type: "string" }, reason: { type: "string" } },
      },
    },
  },
};

/** Ask for missing answers, missing nicknames, and answers that look wrong. */
export async function suggestImprovements(prompt: CompiledPrompt): Promise<Suggestions> {
  return structured(
    SuggestionSchema,
    SUGGESTION_JSON_SCHEMA,
    `Prompt: "${prompt.prompt}"

Current accepted answers:
${describeAnswers(prompt)}

1. newAnswers: correct answers that are missing. Give the official name as display, plus nicknames or abbreviations students actually use. Say how confident you are and why in note.
2. newAliases: for existing ids, nicknames or abbreviations students commonly type that are not listed. Skip anything that could also mean a different answer.
3. doubtful: existing ids that may be wrong, renamed, closed, or not part of Western's main campus, with the reason.`,
  );
}
