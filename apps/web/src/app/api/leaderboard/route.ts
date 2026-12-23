import { dailyKey } from "@goose/core";
import { NextResponse } from "next/server";
import type { LeaderboardEntry, LeaderboardResponse } from "@/lib/api-types";
import { getCatalog, getDailyPromptIds } from "@/lib/server/catalog";
import { existingPlayerId } from "@/lib/server/request-player";
import { allTimeBoard, dayStanding, dayTop, type RankedTotal } from "@/lib/server/store";

export const dynamic = "force-dynamic";

const LIMIT = 25;

/**
 * Today's finished climbs, or all-time total metres. ?scope=today|all
 * The top of the board is cached and shared; only your own row is per request.
 */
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
    const promptCount = (await getDailyPromptIds(day, await getCatalog())).length;
    const board = await dayTop(day, promptCount, LIMIT);
    let you = board.top.find((r) => r.playerId === me) ?? null;
    if (!you && me) {
      const standing = await dayStanding(day, promptCount, me);
      if (standing)
        you = { playerId: me, name: standing.name, score: standing.score, rank: standing.rank };
    }
    body = {
      scope,
      day,
      players: board.players,
      entries: board.top.map(toEntry),
      you: you ? toEntry(you) : null,
    };
  }
  return NextResponse.json(body, { headers: { "Cache-Control": "private, no-store" } });
}
