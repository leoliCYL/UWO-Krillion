import { dailyKey, TIERS } from "@goose/core";
import { NextResponse } from "next/server";
import type { StatsResponse } from "@/lib/api-types";
import { getCatalog, getDailyPromptIds } from "@/lib/server/catalog";
import { existingPlayerId } from "@/lib/server/request-player";
import { dayStanding, dayStats } from "@/lib/server/store";

export const dynamic = "force-dynamic";

/** How today's finished climbs are spread out (cached, shared), and where yours sits. */
export async function GET() {
  const day = dailyKey();
  const promptCount = (await getDailyPromptIds(day, await getCatalog())).length;
  const maxScore = promptCount * Math.max(...TIERS.map((t) => t.points));
  const me = await existingPlayerId();
  const [summary, mine] = await Promise.all([
    dayStats(day, promptCount, maxScore, 50),
    me ? dayStanding(day, promptCount, me) : Promise.resolve(null),
  ]);
  const body: StatsResponse = {
    day,
    promptCount,
    ...summary,
    // The cached summary can lag a few seconds; never show fewer players than your rank.
    players: Math.max(summary.players, mine?.rank ?? 0),
    you: mine
      ? {
          score: mine.score,
          rank: mine.rank,
          beatPercent: mine.beatPercent,
          topPercent: mine.topPercent,
        }
      : null,
  };
  return NextResponse.json(body, { headers: { "Cache-Control": "private, no-store" } });
}
