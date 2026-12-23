import { normalize, type TierId } from "@darkhorse/core";
import { getSql } from "./db";

export interface FinalResult {
  answerId: string | null;
  tier: TierId | null;
  points: number;
}

/** The player's locked-in result for a daily prompt, if any. */
export async function findDailyResult(
  playerId: string,
  day: string,
  promptId: string,
): Promise<FinalResult | null> {
  const sql = getSql();
  if (!sql) return null;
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
  if (!sql) return true;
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

/** Count a wrong guess so curators can spot missing answers. Best effort. */
export async function recordMiss(promptId: string, rawInput: string): Promise<void> {
  const sql = getSql();
  const key = normalize(rawInput).slice(0, 200);
  if (!sql || !key) return;
  await sql`
    INSERT INTO missed_inputs (prompt_id, normalized) VALUES (${promptId}, ${key})
    ON CONFLICT (prompt_id, normalized)
    DO UPDATE SET attempts = missed_inputs.attempts + 1, last_seen = now()`;
}
