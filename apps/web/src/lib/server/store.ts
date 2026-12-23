/**
 * Where results, names, round timers and leaderboards live: Postgres when
 * DATABASE_URL is set, otherwise an in-memory store (local development,
 * previews). The memory store is per server process and empties on restart.
 *
 * Built for many concurrent players:
 * - every locked-in answer updates small running totals (daily_scores,
 *   player_totals) in the same transaction, so boards never scan guesses;
 * - shared reads (top 25, histogram, answer shares) are cached per instance
 *   for a few seconds, with concurrent callers sharing one query;
 * - "your rank" is three indexed counts, not a scan of every score.
 */
import { createHash, randomInt } from "node:crypto";
import {
  normalize,
  standingFromCounts,
  summarizeScores,
  type ScoreSummary,
  type Standing,
  type TierId,
} from "@goose/core";
import { cached, invalidate } from "./cache";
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

export class NameTakenError extends Error {
  constructor() {
    super("That name is taken. Try another!");
  }
}

const ANON = "Anonymous goose";
/** How long shared boards and stats may be stale. */
const BOARD_TTL_MS = 10_000;
const SHARE_TTL_MS = 30_000;

// ---------- memory backend ----------

interface MemoryState {
  names: Map<string, string>;
  /** key: `${playerId}|${day}|${promptId}` */
  results: Map<string, FinalResult & { playerId: string; day: string; promptId: string }>;
  /** key: `${playerId}|${day}|${promptId}` -> epoch ms */
  starts: Map<string, number>;
  /** claim hash -> player id */
  claims: Map<string, string>;
}

declare global {
  var __gooseMemory: MemoryState | undefined;
}

function memory(): MemoryState {
  globalThis.__gooseMemory ??= {
    names: new Map(),
    results: new Map(),
    starts: new Map(),
    claims: new Map(),
  };
  // Older dev processes may hold a state from before these maps existed.
  globalThis.__gooseMemory.starts ??= new Map();
  globalThis.__gooseMemory.claims ??= new Map();
  return globalThis.__gooseMemory;
}

function memoryDayTotals(day: string, minAnswered: number): PlayerTotal[] {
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
    .map(([playerId, t]) => ({ playerId, name: mem.names.get(playerId) ?? ANON, score: t.score }));
}

export function rankTotals<T extends PlayerTotal>(totals: T[]): (T & { rank: number })[] {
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

// ---------- results ----------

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
 * Lock in a daily result and update the running totals, atomically. Returns
 * false if the player already had a result for this prompt (two tabs racing);
 * the caller then reads the original back.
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
    results.set(key, {
      ...args.result,
      playerId: args.playerId,
      day: args.day,
      promptId: args.promptId,
    });
    return true;
  }
  const { playerId, day, promptId, result } = args;
  const inserted = await sql.begin(async (tx) => {
    await tx`INSERT INTO players (id) VALUES (${playerId}) ON CONFLICT (id) DO NOTHING`;
    const rows = await tx`
      INSERT INTO guesses (player_id, mode, day, prompt_id, raw_input, answer_id, tier, points)
      VALUES (${playerId}, 'daily', ${day}::date, ${promptId}, ${args.rawInput.slice(0, 200)},
              ${result.answerId}, ${result.tier}, ${result.points})
      ON CONFLICT (player_id, day, prompt_id) WHERE mode = 'daily' AND player_id IS NOT NULL
      DO NOTHING
      RETURNING id`;
    if (rows.length === 0) return false;
    // xmax = 0 means the row was inserted, not updated: the player's first answer today.
    const [day0] = await tx<{ first: boolean }[]>`
      INSERT INTO daily_scores (day, player_id, score, answered)
      VALUES (${day}::date, ${playerId}, ${result.points}, 1)
      ON CONFLICT (day, player_id) DO UPDATE
        SET score = daily_scores.score + EXCLUDED.score,
            answered = daily_scores.answered + 1,
            updated_at = now()
      RETURNING (xmax = 0) AS first`;
    await tx`
      INSERT INTO player_totals (player_id, total, days)
      VALUES (${playerId}, ${result.points}, ${day0?.first ? 1 : 0})
      ON CONFLICT (player_id) DO UPDATE
        SET total = player_totals.total + EXCLUDED.total,
            days = player_totals.days + EXCLUDED.days,
            updated_at = now()`;
    return true;
  });
  return inserted;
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

/**
 * How many players locked in each answer for a prompt today, and how many
 * finished the prompt at all (timeouts included). Cached for 30 seconds.
 */
export async function answerShares(
  day: string,
  promptId: string,
): Promise<{ total: number; picks: Map<string, number> }> {
  return cached(`shares:${day}:${promptId}`, SHARE_TTL_MS, async () => {
    const sql = getSql();
    const picks = new Map<string, number>();
    let total = 0;
    if (!sql) {
      for (const r of memory().results.values()) {
        if (r.day !== day || r.promptId !== promptId) continue;
        total++;
        if (r.answerId) picks.set(r.answerId, (picks.get(r.answerId) ?? 0) + 1);
      }
      return { total, picks };
    }
    const rows = await sql<{ answer_id: string | null; n: number }[]>`
      SELECT answer_id, count(*)::int AS n FROM guesses
      WHERE mode = 'daily' AND day = ${day}::date AND prompt_id = ${promptId}
      GROUP BY answer_id`;
    for (const r of rows) {
      total += r.n;
      if (r.answer_id) picks.set(r.answer_id, r.n);
    }
    return { total, picks };
  });
}

// ---------- round timers ----------

/**
 * Record when a player opened a prompt and return that time (epoch ms). Only
 * the first call counts, so reopening a round never buys more time.
 */
export async function startRound(playerId: string, day: string, promptId: string): Promise<number> {
  const sql = getSql();
  if (!sql) {
    const key = `${playerId}|${day}|${promptId}`;
    const starts = memory().starts;
    if (!starts.has(key)) starts.set(key, Date.now());
    return starts.get(key)!;
  }
  const rows = await sql<{ started_at: Date }[]>`
    WITH p AS (
      INSERT INTO players (id) VALUES (${playerId}) ON CONFLICT (id) DO NOTHING
    ), ins AS (
      -- The foreign key is checked at the end of the statement, after p has run.
      INSERT INTO round_starts (player_id, day, prompt_id)
      VALUES (${playerId}, ${day}::date, ${promptId})
      ON CONFLICT (player_id, day, prompt_id) DO NOTHING
      RETURNING started_at
    )
    SELECT started_at FROM ins
    UNION ALL
    SELECT started_at FROM round_starts
    WHERE player_id = ${playerId} AND day = ${day}::date AND prompt_id = ${promptId}
    LIMIT 1`;
  return rows[0] ? rows[0].started_at.getTime() : Date.now();
}

/** When the player opened this prompt, or null if they never did. */
export async function roundStartedAt(
  playerId: string,
  day: string,
  promptId: string,
): Promise<number | null> {
  const sql = getSql();
  if (!sql) return memory().starts.get(`${playerId}|${day}|${promptId}`) ?? null;
  const rows = await sql<{ started_at: Date }[]>`
    SELECT started_at FROM round_starts
    WHERE player_id = ${playerId} AND day = ${day}::date AND prompt_id = ${promptId}`;
  return rows[0]?.started_at.getTime() ?? null;
}

// ---------- names and goose codes ----------

export async function getPlayerName(playerId: string): Promise<string | null> {
  const sql = getSql();
  if (!sql) return memory().names.get(playerId) ?? null;
  const rows = await sql<{ display_name: string | null }[]>`
    SELECT display_name FROM players WHERE id = ${playerId}`;
  return rows[0]?.display_name ?? null;
}

/** Set a display name. Names are unique ignoring case; throws NameTakenError. */
export async function setPlayerName(playerId: string, name: string): Promise<void> {
  const sql = getSql();
  if (!sql) {
    const mem = memory();
    for (const [id, other] of mem.names) {
      if (id !== playerId && other.toLowerCase() === name.toLowerCase()) throw new NameTakenError();
    }
    mem.names.set(playerId, name);
  } else {
    try {
      await sql`
        INSERT INTO players (id, display_name, name_updated_at) VALUES (${playerId}, ${name}, now())
        ON CONFLICT (id) DO UPDATE SET display_name = EXCLUDED.display_name, name_updated_at = now()`;
    } catch (error) {
      if ((error as { code?: string }).code === "23505") throw new NameTakenError();
      throw error;
    }
  }
  invalidate("board:");
}

const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; // no 0/O, 1/I/L

function normalizeCode(code: string): string {
  return code.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

function hashCode(code: string): string {
  return createHash("sha256")
    .update(`goose-code:${normalizeCode(code)}`)
    .digest("hex");
}

/**
 * Make a fresh goose code for moving this player to another device. Only a
 * hash is stored, and making a new code retires the old one.
 */
export async function issueGooseCode(playerId: string): Promise<string> {
  const raw = Array.from({ length: 10 }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join(
    "",
  );
  const code = `${raw.slice(0, 5)}-${raw.slice(5)}`;
  const hash = hashCode(code);
  const sql = getSql();
  if (!sql) {
    const claims = memory().claims;
    for (const [h, id] of claims) if (id === playerId) claims.delete(h);
    claims.set(hash, playerId);
    return code;
  }
  await sql`
    INSERT INTO players (id, claim_hash) VALUES (${playerId}, ${hash})
    ON CONFLICT (id) DO UPDATE SET claim_hash = EXCLUDED.claim_hash`;
  return code;
}

/**
 * Use up a goose code: return the player it belongs to and retire it in the
 * same statement, so a code works once and two devices can't race for it.
 */
export async function claimGooseCode(code: string): Promise<string | null> {
  if (normalizeCode(code).length !== 10) return null;
  const hash = hashCode(code);
  const sql = getSql();
  if (!sql) {
    const claims = memory().claims;
    const id = claims.get(hash) ?? null;
    claims.delete(hash);
    return id;
  }
  const rows = await sql<{ id: string }[]>`
    UPDATE players SET claim_hash = NULL WHERE claim_hash = ${hash} RETURNING id`;
  return rows[0]?.id ?? null;
}

// ---------- boards and stats ----------

/** Today's top finished runs. Cached briefly and shared by everyone. */
export async function dayTop(day: string, minAnswered: number, limit: number) {
  return cached(`board:day:${day}:${minAnswered}:${limit}`, BOARD_TTL_MS, async () => {
    const sql = getSql();
    if (!sql) {
      const ranked = rankTotals(memoryDayTotals(day, minAnswered));
      return { top: ranked.slice(0, limit), players: ranked.length };
    }
    const [rows, count] = await Promise.all([
      sql<{ player_id: string; name: string | null; score: number }[]>`
        SELECT d.player_id, p.display_name AS name, d.score
        FROM daily_scores d JOIN players p ON p.id = d.player_id
        WHERE d.day = ${day}::date AND d.answered >= ${minAnswered}
        ORDER BY d.score DESC, p.display_name NULLS LAST
        LIMIT ${limit}`,
      sql<{ n: number }[]>`
        SELECT count(*)::int AS n FROM daily_scores
        WHERE day = ${day}::date AND answered >= ${minAnswered}`,
    ]);
    const top = rankTotals(
      rows.map((r) => ({ playerId: r.player_id, name: r.name ?? ANON, score: r.score })),
    );
    return { top, players: count[0]?.n ?? 0 };
  });
}

/** Today's histogram, average, median and best. Cached briefly and shared by everyone. */
export async function dayStats(
  day: string,
  minAnswered: number,
  maxScore: number,
  binSize: number,
): Promise<ScoreSummary> {
  return cached(`board:stats:${day}:${minAnswered}:${binSize}`, BOARD_TTL_MS, async () => {
    const sql = getSql();
    if (!sql) {
      return summarizeScores(
        memoryDayTotals(day, minAnswered).map((t) => t.score),
        maxScore,
        binSize,
      );
    }
    const [agg] = await sql<
      { n: number; avg: number | null; median: number | null; best: number | null }[]
    >`
      SELECT count(*)::int AS n, avg(score)::float AS avg,
             percentile_cont(0.5) WITHIN GROUP (ORDER BY score)::float AS median,
             max(score)::int AS best
      FROM daily_scores WHERE day = ${day}::date AND answered >= ${minAnswered}`;
    const binRows = await sql<{ bin: number; n: number }[]>`
      SELECT (score / ${binSize})::int AS bin, count(*)::int AS n
      FROM daily_scores WHERE day = ${day}::date AND answered >= ${minAnswered}
      GROUP BY 1`;
    const summary = summarizeScores([], Math.max(maxScore, agg?.best ?? 0), binSize);
    for (const r of binRows) {
      const bin = summary.bins[Math.min(summary.bins.length - 1, Math.max(0, r.bin))];
      if (bin) bin.count += r.n;
    }
    return {
      ...summary,
      players: agg?.n ?? 0,
      average: Math.round(agg?.avg ?? 0),
      median: Math.round(agg?.median ?? 0),
      best: agg?.best ?? 0,
    };
  });
}

/** One player's finished run today and where it ranks, or null if unfinished. */
export async function dayStanding(
  day: string,
  minAnswered: number,
  playerId: string,
): Promise<(Standing & { score: number; name: string }) | null> {
  const sql = getSql();
  if (!sql) {
    const totals = memoryDayTotals(day, minAnswered);
    const mine = totals.find((t) => t.playerId === playerId);
    if (!mine) return null;
    const above = totals.filter((t) => t.score > mine.score).length;
    const below = totals.filter((t) => t.score < mine.score).length;
    return {
      score: mine.score,
      name: mine.name,
      ...standingFromCounts(above, below, totals.length),
    };
  }
  const rows = await sql<
    { score: number; name: string | null; above: number; below: number; n: number }[]
  >`
    WITH me AS (
      SELECT d.score, p.display_name AS name FROM daily_scores d JOIN players p ON p.id = d.player_id
      WHERE d.day = ${day}::date AND d.player_id = ${playerId} AND d.answered >= ${minAnswered}
    )
    SELECT me.score, me.name,
      (SELECT count(*)::int FROM daily_scores d WHERE d.day = ${day}::date
         AND d.answered >= ${minAnswered} AND d.score > me.score) AS above,
      (SELECT count(*)::int FROM daily_scores d WHERE d.day = ${day}::date
         AND d.answered >= ${minAnswered} AND d.score < me.score) AS below,
      (SELECT count(*)::int FROM daily_scores d WHERE d.day = ${day}::date
         AND d.answered >= ${minAnswered}) AS n
    FROM me`;
  const row = rows[0];
  if (!row) return null;
  return {
    score: row.score,
    name: row.name ?? ANON,
    ...standingFromCounts(row.above, row.below, row.n),
  };
}

/** The all-time board: top `limit` totals (cached) plus the given player's own row. */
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
  const shared = await cached(`board:all:${limit}`, BOARD_TTL_MS, async () => {
    const [rows, count] = await Promise.all([
      sql<{ player_id: string; name: string | null; total: number; days: number }[]>`
        SELECT t.player_id, p.display_name AS name, t.total::int AS total, t.days
        FROM player_totals t JOIN players p ON p.id = t.player_id
        ORDER BY t.total DESC, p.display_name NULLS LAST
        LIMIT ${limit}`,
      sql<{ n: number }[]>`SELECT count(*)::int AS n FROM player_totals`,
    ]);
    const top = rankTotals(
      rows.map((r) => ({
        playerId: r.player_id,
        name: r.name ?? ANON,
        score: r.total,
        days: r.days,
      })),
    );
    return { top, players: count[0]?.n ?? 0 };
  });
  let you: RankedTotal | null = shared.top.find((r) => r.playerId === playerId) ?? null;
  if (!you && playerId) {
    const rows = await sql<{ name: string | null; total: number; days: number; above: number }[]>`
      SELECT p.display_name AS name, t.total::int AS total, t.days,
        (SELECT count(*)::int FROM player_totals o WHERE o.total > t.total) AS above
      FROM player_totals t JOIN players p ON p.id = t.player_id
      WHERE t.player_id = ${playerId}`;
    const r = rows[0];
    if (r)
      you = { playerId, name: r.name ?? ANON, score: r.total, days: r.days, rank: r.above + 1 };
  }
  return { ...shared, you };
}
