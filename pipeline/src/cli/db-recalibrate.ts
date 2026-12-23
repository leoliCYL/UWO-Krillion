/**
 * Re-tier answers from real play data (run nightly, e.g. from a cron job).
 * For each prompt with enough correct guesses, every unlocked answer's tier is
 * recomputed from the share of players who named it, smoothed toward its
 * content tier. Pass --dry-run to print changes without writing them.
 */
import { isTierId, type TierId } from "@darkhorse/core";
import { connect } from "../db";
import { MIN_GUESSES, recalibratedTier } from "../recalibrate";

const dryRun = process.argv.includes("--dry-run");
const sql = connect();

interface Row {
  prompt_id: string;
  id: string;
  prior_tier: string;
  tier: string;
  picks: number;
  total: number;
}

try {
  const rows = await sql<Row[]>`
    WITH counts AS (
      SELECT prompt_id, answer_id, count(*)::int AS picks
      FROM guesses
      WHERE answer_id IS NOT NULL
      GROUP BY prompt_id, answer_id
    ),
    totals AS (
      SELECT prompt_id, sum(picks)::int AS total FROM counts GROUP BY prompt_id
    )
    SELECT a.prompt_id, a.id, a.prior_tier::text, a.tier::text,
           coalesce(c.picks, 0) AS picks, t.total
    FROM answers a
    JOIN totals t ON t.prompt_id = a.prompt_id
    LEFT JOIN counts c ON c.prompt_id = a.prompt_id AND c.answer_id = a.id
    WHERE a.active AND NOT a.locked AND t.total >= ${MIN_GUESSES}
    ORDER BY a.prompt_id, a.id`;

  const changes: { prompt_id: string; id: string; from: TierId; to: TierId }[] = [];
  for (const row of rows) {
    if (!isTierId(row.prior_tier) || !isTierId(row.tier))
      throw new Error(`Bad tier on ${row.prompt_id}/${row.id}`);
    const next = recalibratedTier(row.prior_tier, row.picks, row.total);
    if (next !== row.tier)
      changes.push({ prompt_id: row.prompt_id, id: row.id, from: row.tier, to: next });
  }

  for (const c of changes) console.log(`${c.prompt_id}/${c.id}: ${c.from} -> ${c.to}`);
  if (!dryRun && changes.length > 0) {
    await sql.begin(async (tx) => {
      for (const c of changes) {
        await tx`UPDATE answers SET tier = ${c.to}, updated_at = now()
                 WHERE prompt_id = ${c.prompt_id} AND id = ${c.id}`;
      }
    });
  }
  console.log(`${changes.length} tier change(s)${dryRun ? " (dry run, nothing written)" : ""}.`);
} finally {
  await sql.end();
}
