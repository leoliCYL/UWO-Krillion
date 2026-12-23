import { TIER_IDS } from "@goose/core";
import { z } from "zod";

const nonEmpty = z.string().trim().min(1);

export const SourceAnswerSchema = z
  .object({
    display: nonEmpty,
    aliases: z.array(nonEmpty).default([]),
    /** The author's rarity estimate. Used unless a stronger signal (wordfreq) exists. */
    tier: z.enum(TIER_IDS).optional(),
    /**
     * Any consistent measure of how well known the answer is: Google review count,
     * residence beds, city population. Required when the prompt's rarity is "popularity".
     */
    popularity: z.number().nonnegative().optional(),
    /** Never change this answer's tier automatically (wordfreq or play data). */
    locked: z.boolean().default(false),
    /** Optional explicit id; defaults to a slug of `display`. Set it to keep stats when renaming. */
    id: z
      .string()
      .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/)
      .optional(),
  })
  .strict()
  .refine((a) => !a.locked || a.tier !== undefined, {
    message: "A locked answer needs a tier",
  });

export const SourcePromptSchema = z
  .object({
    id: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "ids are lowercase-kebab-case"),
    prompt: nonEmpty,
    category: nonEmpty,
    /**
     * manual   - tiers come from the author (and LLM estimates for gaps)
     * wordfreq   - tiers come from word-frequency data, author tiers are a fallback
     * popularity - tiers come from each answer's share of the prompt's total popularity
     *
     * Whatever the source, every prompt ends up with exactly one Legendary answer.
     */
    rarity: z.enum(["manual", "wordfreq", "popularity"]).default("manual"),
    /** Where popularity numbers came from, e.g. "Residence beds, residence.uwo.ca 2024-25". */
    popularitySource: nonEmpty.optional(),
    active: z.boolean().default(true),
    answers: z.array(SourceAnswerSchema).min(5, "A prompt needs at least 5 answers"),
  })
  .strict()
  .refine((p) => p.rarity !== "popularity" || p.popularitySource !== undefined, {
    message: 'A "popularity" prompt needs a popularitySource',
  })
  .refine((p) => p.rarity !== "popularity" || p.answers.every((a) => a.popularity !== undefined), {
    message: 'Every answer in a "popularity" prompt needs a popularity number',
  });

export type SourceAnswer = z.infer<typeof SourceAnswerSchema>;
export type SourcePrompt = z.infer<typeof SourcePromptSchema>;

/** content/estimates/<prompt-id>.json, written by `npm run llm:estimate`. */
export const EstimateFileSchema = z
  .object({
    promptId: z.string(),
    model: z.string(),
    generatedAt: z.string(),
    /** answer id -> estimated share of players naming it (0..1) */
    shares: z.record(z.string(), z.number().min(0).max(1)),
  })
  .strict();

export type EstimateFile = z.infer<typeof EstimateFileSchema>;
