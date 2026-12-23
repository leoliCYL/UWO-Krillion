/**
 * Where results, names and leaderboards live: Postgres when DATABASE_URL is
 * set, otherwise an in-memory store (local development, previews). The
 * memory store is per server process and empties on restart.
 */
import { normalize, type TierId } from "@goose/core";
import { getSql } from "./db";

export interface FinalResult {
  answerId: string | null;
  tier: TierId | null;
  points: number;
}

export interface PlayerTotal {
  playerId: string;
  name: string;
  score: number;
}

export interface RankedTotal extends PlayerTotal {
  rank: number;
  /** Days played (all-time board). */
  days?: number;
}

const ANON = "Anonymous goose";

// ---------- memory backend ----------

interface MemoryState {
  names: Map<string, string>;
  /** key: `${playerId}|${day}|${promptId}` */
  results: Map<string, FinalResult & { playerId: string; day: string }>;
}

declare global {
  var __gooseMemory: MemoryState | undefined;
}

function memory(): MemoryState {
  globalThis.__gooseMemory ??= { names: new Map(), results: new Map() };
  return globalThis.__gooseMemory;
}

function rankTotals<T extends PlayerTotal>(totals: T[]): (T & { rank: number })[] {
  const sorted = [...totals].sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
  let rank = 0;
  let last = Number.NaN;
  return sorted.map((t, i) => {
    if (t.score !== last) {
      rank = i + 1;
      last = t.score;
    }
    return { ...t, rank };
  });
}

// ---------- public API ----------

/** The player's locked-in result for a daily prompt, if any. */
export async function findDailyResult(
  playerId: string,
  day: string,
  promptId: string,
): Promise<FinalResult | null> {
  const sql = getSql();
  if (!sql) {
    const r = memory().results.get(`${playerId}|${day}|${promptId}`);
    return r ? { answerId: r.answerId, tier: r.tier, points: r.points } : null;
  }
  const rows = await sql<{ answer_id: string | null; tier: TierId | null; points: number }[]>`
    SELECT answer_id, tier::text AS tier, points FROM guesses
    WHERE mode = 'daily' AND player_id = ${playerId} AND day = ${day}::date AND prompt_id = ${promptId}
    LIMIT 1`;
  const row = rows[0];
  return row ? { answerId: row.answer_id, tier: row.tier, points: row.points } : null;
}

/**
 * Lock in a daily result. Returns false if the player already had one for
 * this prompt (a race between two tabs); the caller then reads it back.
 */
export async function recordDailyResult(args: {
  playerId: string;
  day: string;
  promptId: string;
  rawInput: string;
  result: FinalResult;
}): Promise<boolean> {
  const sql = getSql();
  if (!sql) {
    const key = `${args.playerId}|${args.day}|${args.promptId}`;
    const results = memory().results;
    if (results.has(key)) return false;
    results.set(key, { ...args.result, playerId: args.playerId, day: args.day });
    return true;
  }
  await sql`INSERT INTO players (id) VALUES (${args.playerId}) ON CONFLICT (id) DO NOTHING`;
  const inserted = await sql`
    INSERT INTO guesses (player_id, mode, day, prompt_id, raw_input, answer_id, tier, points)
    VALUES (${args.playerId}, 'daily', ${args.day}::date, ${args.promptId}, ${args.rawInput.slice(0, 200)},
            ${args.result.answerId}, ${args.result.tier}, ${args.result.points})
    ON CONFLICT (player_id, day, prompt_id) WHERE mode = 'daily' AND player_id IS NOT NULL
    DO NOTHING
    RETURNING id`;
  return inserted.length > 0;
}

/** Count a wrong guess so curators can spot missing answers. Best effort; Postgres only. */
export async function recordMiss(promptId: string, rawInput: string): Promise<void> {
  const sql = getSql();
  const key = normalize(rawInput).slice(0, 200);
  if (!sql || !key) return;
  await sql`
    INSERT INTO missed_inputs (prompt_id, normalized) VALUES (${promptId}, ${key})
    ON CONFLICT (prompt_id, normalized)
    DO UPDATE SET attempts = missed_inputs.attempts + 1, last_seen = now()`;
}

export async function getPlayerName(playerId: string): Promise<string | null> {
  const sql = getSql();
  if (!sql) return memory().names.get(playerId) ?? null;
  const rows = await sql<{ display_name: string | null }[]>`
    SELECT display_name FROM players WHERE id = ${playerId}`;
  return rows[0]?.display_name ?? null;
}

export async function setPlayerName(playerId: string, name: string): Promise<void> {
  const sql = getSql();
  if (!sql) {
    memory().names.set(playerId, name);
    return;
  }
  await sql`
    INSERT INTO players (id, display_name, name_updated_at) VALUES (${playerId}, ${name}, now())
    ON CONFLICT (id) DO UPDATE SET display_name = EXCLUDED.display_name, name_updated_at = now()`;
}

/** Each player's total for a day, counting only runs with at least `minAnswered` prompts done. */
export async function dayTotals(day: string, minAnswered: number): Promise<PlayerTotal[]> {
  const sql = getSql();
  if (!sql) {
    const mem = memory();
    const byPlayer = new Map<string, { score: number; answered: number }>();
    for (const r of mem.results.values()) {
      if (r.day !== day) continue;
      const t = byPlayer.get(r.playerId) ?? { score: 0, answered: 0 };
      t.score += r.points;
      t.answered++;
      byPlayer.set(r.playerId, t);
    }
    return [...byPlayer]
      .filter(([, t]) => t.answered >= minAnswered)
      .map(([playerId, t]) => ({
        playerId,
        name: mem.names.get(playerId) ?? ANON,
        score: t.score,
      }));
  }
  const rows = await sql<{ player_id: string; name: string | null; score: number }[]>`
    SELECT g.player_id, p.display_name AS name, sum(g.points)::int AS score
    FROM guesses g JOIN players p ON p.id = g.player_id
    WHERE g.mode = 'daily' AND g.day = ${day}::date
    GROUP BY g.player_id, p.display_name
    HAVING count(*) >= ${minAnswered}`;
  return rows.map((r) => ({ playerId: r.player_id, name: r.name ?? ANON, score: r.score }));
}

/** The all-time board: top `limit` totals plus the given player's own row. */
export async function allTimeBoard(
  limit: number,
  playerId: string | null,
): Promise<{ top: RankedTotal[]; you: RankedTotal | null; players: number }> {
  const sql = getSql();
  if (!sql) {
    const mem = memory();
    const totals = new Map<string, { score: number; days: Set<string> }>();
    for (const r of mem.results.values()) {
      const t = totals.get(r.playerId) ?? { score: 0, days: new Set<string>() };
      t.score += r.points;
      t.days.add(r.day);
      totals.set(r.playerId, t);
    }
    const ranked = rankTotals(
      [...totals].map(([id, t]) => ({
        playerId: id,
        name: mem.names.get(id) ?? ANON,
        score: t.score,
        days: t.days.size,
      })),
    );
    return {
      top: ranked.slice(0, limit),
      you: ranked.find((r) => r.playerId === playerId) ?? null,
      players: ranked.length,
    };
  }
  const rows = await sql<
    {
      player_id: string;
      name: string | null;
      score: number;
      days: number;
      rank: number;
      players: number;
    }[]
  >`
    WITH totals AS (
      SELECT g.player_id, sum(g.points)::int AS score, count(DISTINCT g.day)::int AS days
      FROM guesses g WHERE g.mode = 'daily' AND g.player_id IS NOT NULL
      GROUP BY g.player_id
    ), ranked AS (
      SELECT t.*, rank() OVER (ORDER BY t.score DESC)::int AS rank, count(*) OVER ()::int AS players
      FROM totals t
    )
    SELECT r.player_id, p.display_name AS name, r.score, r.days, r.rank, r.players
    FROM ranked r JOIN players p ON p.id = r.player_id
    WHERE r.rank <= ${limit} OR r.player_id = ${playerId ?? "00000000-0000-0000-0000-000000000000"}
    ORDER BY r.rank, p.display_name`;
  const mapped = rows.map((r) => ({
    playerId: r.player_id,
    name: r.name ?? ANON,
    score: r.score,
    days: r.days,
    rank: r.rank,
  }));
  return {
    top: mapped.filter((r) => r.rank <= limit).slice(0, limit),
    you: mapped.find((r) => r.playerId === playerId) ?? null,
    players: rows[0]?.players ?? 0,
  };
}

export { rankTotals };
