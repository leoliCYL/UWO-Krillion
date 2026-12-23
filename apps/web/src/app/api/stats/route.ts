import { dailyKey, standingOf, summarizeScores, TIERS } from "@goose/core";
import { NextResponse } from "next/server";
import type { StatsResponse } from "@/lib/api-types";
import { getCatalog, getDailyPromptIds } from "@/lib/server/catalog";
import { existingPlayerId } from "@/lib/server/request-player";
import { dayTotals } from "@/lib/server/store";

export const dynamic = "force-dynamic";

/** How today's finished climbs are spread out, and where yours sits. */
export async function GET() {
  const day = dailyKey();
  const catalog = await getCatalog();
  const promptCount = (await getDailyPromptIds(day, catalog)).length;
  const totals = await dayTotals(day, promptCount);
  const scores = totals.map((t) => t.score);
  const maxScore = promptCount * Math.max(...TIERS.map((t) => t.points));
  const summary = summarizeScores(scores, maxScore, 50);
  const me = await existingPlayerId();
  const mine = totals.find((t) => t.playerId === me);
  const body: StatsResponse = {
    day,
    promptCount,
    ...summary,
    you: mine ? { score: mine.score, ...standingOf(mine.score, scores) } : null,
  };
  return NextResponse.json(body, { headers: { "Cache-Control": "no-store" } });
}
