import { checkDisplayName } from "@goose/core";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { z } from "zod";
import type { ApiError, PlayerResponse } from "@/lib/api-types";
import { PLAYER_COOKIE, playerCookieOptions, resolvePlayerId } from "@/lib/server/player";
import { existingPlayerId } from "@/lib/server/request-player";
import { getPlayerName, setPlayerName } from "@/lib/server/store";

export const dynamic = "force-dynamic";

/** Your display name, if you've set one. */
export async function GET() {
  const id = await existingPlayerId();
  const body: PlayerResponse = { name: id ? await getPlayerName(id) : null };
  return NextResponse.json(body, { headers: { "Cache-Control": "no-store" } });
}

const BodySchema = z.object({ name: z.string().max(200) });

/** Set the name shown on leaderboards. Creates your guest id if needed. */
export async function POST(request: Request) {
  const parsed = BodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success)
    return NextResponse.json<ApiError>({ error: "Invalid request" }, { status: 400 });
  const checked = checkDisplayName(parsed.data.name);
  if (!checked.ok) return NextResponse.json<ApiError>({ error: checked.reason }, { status: 422 });

  const cookieStore = await cookies();
  const player = resolvePlayerId(cookieStore.get(PLAYER_COOKIE)?.value);
  await setPlayerName(player.id, checked.name);
  const response = NextResponse.json<PlayerResponse>(
    { name: checked.name },
    { headers: { "Cache-Control": "no-store" } },
  );
  if (player.isNew) response.cookies.set(PLAYER_COOKIE, player.id, playerCookieOptions);
  return response;
}
