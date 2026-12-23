import { ROUND_SECONDS } from "@goose/core";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { z } from "zod";
import type { RoundResponse } from "@/lib/api-types";
import { getCatalog, getDailyPromptIds, playableDays } from "@/lib/server/catalog";
import { PLAYER_COOKIE, playerCookieOptions, resolvePlayerId } from "@/lib/server/player";
import { LIMITS } from "@/lib/server/rate-limit";
import { clientIp, jsonError, limited } from "@/lib/server/request";
import { startRound } from "@/lib/server/store";

export const dynamic = "force-dynamic";

const BodySchema = z.object({ day: z.string(), promptId: z.string().max(100) });

/**
 * Open a prompt. The server records when you first opened it and that clock
 * decides when time is up; opening it again never resets the timer.
 */
export async function POST(request: Request) {
  const parsed = BodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return jsonError("Invalid request", 400);
  const { day, promptId } = parsed.data;
  if (!playableDays().includes(day)) return jsonError("That day's run is closed", 409);
  const catalog = await getCatalog();
  if (!(await getDailyPromptIds(day, catalog)).includes(promptId))
    return jsonError("Not one of that day's prompts", 404);

  const player = resolvePlayerId((await cookies()).get(PLAYER_COOKIE)?.value);
  const blocked = player.isNew
    ? await limited(`new:${clientIp(request)}`, LIMITS.newPlayer)
    : await limited(`round:${player.id}`, LIMITS.round);
  if (blocked) return blocked;

  const startedAt = await startRound(player.id, day, promptId);
  const body: RoundResponse = {
    startedAt,
    remainingMs: Math.max(0, startedAt + ROUND_SECONDS * 1000 - Date.now()),
    roundSeconds: ROUND_SECONDS,
  };
  const response = NextResponse.json(body, { headers: { "Cache-Control": "no-store" } });
  if (player.isNew) response.cookies.set(PLAYER_COOKIE, player.id, playerCookieOptions);
  return response;
}
