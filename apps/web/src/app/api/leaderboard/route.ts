import { dailyKey } from "@goose/core";
import { NextResponse } from "next/server";
import type { LeaderboardEntry, LeaderboardResponse } from "@/lib/api-types";
import { getCatalog, getDailyPromptIds } from "@/lib/server/catalog";
import { existingPlayerId } from "@/lib/server/request-player";
import { allTimeBoard, dayTotals, rankTotals, type RankedTotal } from "@/lib/server/store";

export const dynamic = "force-dynamic";

const LIMIT = 25;

/** Today's finished climbs, or all-time total metres. ?scope=today|all */
export async function GET(request: Request) {
  const scope = new URL(request.url).searchParams.get("scope") === "all" ? "all" : "today";
  const day = dailyKey();
  const me = await existingPlayerId();
  const toEntry = (r: RankedTotal): LeaderboardEntry => ({
    rank: r.rank,
    name: r.name,
    score: r.score,
    isYou: r.playerId === me,
    ...(r.days !== undefined ? { days: r.days } : {}),
  });

  let body: LeaderboardResponse;
  if (scope === "all") {
    const board = await allTimeBoard(LIMIT, me);
    body = {
      scope,
      day,
      players: board.players,
      entries: board.top.map(toEntry),
      you: board.you ? toEntry(board.you) : null,
    };
  } else {
    const catalog = await getCatalog();
    const promptCount = (await getDailyPromptIds(day, catalog)).length;
    const ranked = rankTotals(await dayTotals(day, promptCount));
    const you = ranked.find((r) => r.playerId === me);
    body = {
      scope,
      day,
      players: ranked.length,
      entries: ranked.slice(0, LIMIT).map(toEntry),
      you: you ? toEntry(you) : null,
    };
  }
  return NextResponse.json(body, { headers: { "Cache-Control": "no-store" } });
}
