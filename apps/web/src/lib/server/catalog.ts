import {
  buildMatcher,
  dailyKey,
  isTierId,
  pickDailyPromptIds,
  type AnswerSet,
  type Matcher,
} from "@darkhorse/core";
import { bundle } from "@darkhorse/core/bundle";
import { getSql } from "./db";

export interface Catalog {
  sets: Map<string, AnswerSet>;
  matchers: Map<string, Matcher>;
}

const CACHE_MS = 5 * 60 * 1000;
let cached: { catalog: Catalog; expires: number } | undefined;

function fromSets(sets: AnswerSet[]): Catalog {
  return {
    sets: new Map(sets.map((s) => [s.id, s])),
    matchers: new Map(sets.map((s) => [s.id, buildMatcher(s)])),
  };
}

async function loadFromDatabase(): Promise<AnswerSet[] | null> {
  const sql = getSql();
  if (!sql) return null;
  const rows = await sql<
    {
      prompt_id: string;
      prompt: string;
      category: string;
      id: string;
      display: string;
      aliases: string[];
      tier: string;
    }[]
  >`
    SELECT p.id AS prompt_id, p.prompt, p.category, a.id, a.display, a.aliases, a.tier::text AS tier
    FROM prompts p
    JOIN answers a ON a.prompt_id = p.id
    WHERE p.active AND a.active
    ORDER BY p.id, a.created_at, a.id`;
  const sets = new Map<string, AnswerSet>();
  for (const r of rows) {
    if (!isTierId(r.tier)) continue;
    let set = sets.get(r.prompt_id);
    if (!set) {
      set = { id: r.prompt_id, prompt: r.prompt, category: r.category, answers: [] };
      sets.set(r.prompt_id, set);
    }
    set.answers.push({ id: r.id, display: r.display, aliases: r.aliases, tier: r.tier });
  }
  return [...sets.values()];
}

/**
 * Answer sets with live tiers. Reads Postgres when configured (so play-data
 * recalibration takes effect), otherwise the compiled bundle. Cached in
 * memory for a few minutes per server instance.
 */
export async function getCatalog(): Promise<Catalog> {
  if (cached && cached.expires > Date.now()) return cached.catalog;
  let sets = await loadFromDatabase();
  if (!sets || sets.length === 0) sets = bundle.prompts;
  const catalog = fromSets(sets);
  cached = { catalog, expires: Date.now() + CACHE_MS };
  return catalog;
}

/** Prompt ids for a day: a curated row in daily_sets if present, else the rotation. */
export async function getDailyPromptIds(day: string, catalog: Catalog): Promise<string[]> {
  const sql = getSql();
  if (sql) {
    const rows = await sql<{ prompt_ids: string[] }[]>`
      SELECT prompt_ids FROM daily_sets WHERE day = ${day}::date`;
    const curated = rows[0]?.prompt_ids.filter((id) => catalog.sets.has(id));
    if (curated && curated.length > 0) return curated;
  }
  return pickDailyPromptIds([...catalog.sets.keys()], day);
}

/** Days a guess may be submitted for: today, and yesterday for runs started before midnight. */
export function playableDays(now: Date = new Date()): string[] {
  const today = dailyKey(now);
  const yesterday = dailyKey(new Date(now.getTime() - 24 * 60 * 60 * 1000));
  return yesterday === today ? [today] : [today, yesterday];
}
