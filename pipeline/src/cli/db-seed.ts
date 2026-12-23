/**
 * Upsert compiled content into Postgres.
 * - New prompts/answers are inserted.
 * - Changed text/aliases are updated.
 * - An answer's live tier is reset to the content tier only when the content
 *   tier changed or the answer is locked; otherwise the recalibrated tier stays.
 * - Answers and prompts removed from content are deactivated, not deleted,
 *   so past guesses keep their references.
 */
import { connect } from "../db";
import { loadAndCompile } from "../load";

const { prompts, bundle } = await loadAndCompile();
const sql = connect();
try {
  await sql.begin(async (tx) => {
    for (const p of prompts) {
      await tx`
        INSERT INTO prompts (id, prompt, category, active, content_hash)
        VALUES (${p.id}, ${p.prompt}, ${p.category}, ${p.active}, ${bundle.contentHash})
        ON CONFLICT (id) DO UPDATE SET
          prompt = EXCLUDED.prompt,
          category = EXCLUDED.category,
          active = EXCLUDED.active,
          content_hash = EXCLUDED.content_hash,
          updated_at = now()`;
      for (const a of p.answers) {
        await tx`
          INSERT INTO answers (prompt_id, id, display, aliases, prior_tier, tier, locked, active)
          VALUES (${p.id}, ${a.id}, ${a.display}, ${a.aliases}, ${a.tier}, ${a.tier}, ${a.locked}, true)
          ON CONFLICT (prompt_id, id) DO UPDATE SET
            display = EXCLUDED.display,
            aliases = EXCLUDED.aliases,
            tier = CASE
              WHEN EXCLUDED.locked OR answers.prior_tier <> EXCLUDED.prior_tier THEN EXCLUDED.tier
              ELSE answers.tier
            END,
            prior_tier = EXCLUDED.prior_tier,
            locked = EXCLUDED.locked,
            active = true,
            updated_at = now()`;
      }
      const ids = p.answers.map((a) => a.id);
      await tx`UPDATE answers SET active = false, updated_at = now()
               WHERE prompt_id = ${p.id} AND active AND NOT (id = ANY(${ids}))`;
    }
    const promptIds = prompts.map((p) => p.id);
    await tx`UPDATE prompts SET active = false, updated_at = now()
             WHERE active AND NOT (id = ANY(${promptIds}))`;
  });
  const answers = prompts.reduce((n, p) => n + p.answers.length, 0);
  console.log(`Seeded ${prompts.length} prompts and ${answers} answers.`);
} finally {
  await sql.end();
}
