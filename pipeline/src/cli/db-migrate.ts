/** Apply db/migrations/*.sql in order, once each. */
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { connect } from "../db";
import { MIGRATIONS_DIR } from "../paths";

const sql = connect();
try {
  await sql`CREATE TABLE IF NOT EXISTS schema_migrations (
    name TEXT PRIMARY KEY,
    applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
  )`;
  const applied = new Set(
    (await sql<{ name: string }[]>`SELECT name FROM schema_migrations`).map((r) => r.name),
  );
  const files = (await readdir(MIGRATIONS_DIR)).filter((f) => f.endsWith(".sql")).sort();
  let count = 0;
  for (const file of files) {
    if (applied.has(file)) continue;
    const body = await readFile(path.join(MIGRATIONS_DIR, file), "utf8");
    await sql.begin(async (tx) => {
      await tx.unsafe(body);
      await tx`INSERT INTO schema_migrations (name) VALUES (${file})`;
    });
    console.log(`applied ${file}`);
    count++;
  }
  console.log(count === 0 ? "Database is up to date." : `Applied ${count} migration(s).`);
} finally {
  await sql.end();
}
