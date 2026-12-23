import postgres from "postgres";

declare global {
  var __gooseSql: postgres.Sql | undefined;
}

/** Shared Postgres client, or null when DATABASE_URL is not configured. */
export function getSql(): postgres.Sql | null {
  const url = process.env.DATABASE_URL;
  if (!url) return null;
  // Reuse one client per server instance (and across hot reloads in dev).
  // prepare: false keeps it compatible with Neon's pooled (PgBouncer) endpoint.
  globalThis.__gooseSql ??= postgres(url, { max: 5, prepare: false, idle_timeout: 20 });
  return globalThis.__gooseSql;
}
