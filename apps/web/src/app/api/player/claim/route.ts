import { NextResponse } from "next/server";
import { z } from "zod";
import type { PlayerResponse } from "@/lib/api-types";
import { PLAYER_COOKIE, playerCookieOptions } from "@/lib/server/player";
import { LIMITS } from "@/lib/server/rate-limit";
import { clientIp, jsonError, limited } from "@/lib/server/request";
import { getPlayerName, claimGooseCode } from "@/lib/server/store";

export const dynamic = "force-dynamic";

const BodySchema = z.object({ code: z.string().max(40) });

/** Become the goose a code belongs to, on this device. */
export async function POST(request: Request) {
  const parsed = BodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return jsonError("Invalid request", 400);
  // Per IP, so nobody can sit and guess other people's codes.
  const blocked = await limited(`claim:${clientIp(request)}`, LIMITS.claim);
  if (blocked) return blocked;
  const id = await claimGooseCode(parsed.data.code);
  if (!id)
    return jsonError(
      "That code doesn't match a goose, or it was already used. Check it, or make a new one.",
      404,
    );
  const body: PlayerResponse = { name: await getPlayerName(id) };
  const response = NextResponse.json(body, { headers: { "Cache-Control": "no-store" } });
  response.cookies.set(PLAYER_COOKIE, id, playerCookieOptions);
  return response;
}
