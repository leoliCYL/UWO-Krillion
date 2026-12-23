import { NextResponse } from "next/server";
import { getSql } from "@/lib/server/db";

export const dynamic = "force-dynamic";

/** For uptime checks and load balancers: is the app up, and can it reach Postgres? */
export async function GET() {
  const sql = getSql();
  if (!sql) return NextResponse.json({ ok: true, db: "none" });
  const started = Date.now();
  try {
    await sql`SELECT 1`;
    return NextResponse.json(
      { ok: true, db: "up", dbMs: Date.now() - started },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return NextResponse.json({ ok: false, db: "down" }, { status: 503 });
  }
}
