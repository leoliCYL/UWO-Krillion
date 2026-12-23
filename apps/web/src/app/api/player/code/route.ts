import { NextResponse } from "next/server";
import type { GooseCodeResponse } from "@/lib/api-types";
import { LIMITS } from "@/lib/server/rate-limit";
import { existingPlayerId } from "@/lib/server/request-player";
import { jsonError, limited } from "@/lib/server/request";
import { getPlayerName, issueGooseCode } from "@/lib/server/store";

export const dynamic = "force-dynamic";

/**
 * A fresh goose code for playing on another device. Making a new one retires
 * the old one, and the code is never stored, only its hash.
 */
export async function POST() {
  const id = await existingPlayerId();
  if (!id || !(await getPlayerName(id))) return jsonError("Name your goose first", 409);
  const blocked = await limited(`code:${id}`, LIMITS.name);
  if (blocked) return blocked;
  const body: GooseCodeResponse = { code: await issueGooseCode(id) };
  return NextResponse.json(body, { headers: { "Cache-Control": "no-store" } });
}
