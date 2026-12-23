import { ROUND_SECONDS, dailyKey, toPublicPrompt } from "@darkhorse/core";
import { NextResponse } from "next/server";
import type { DailyResponse } from "@/lib/api-types";
import { getCatalog, getDailyPromptIds } from "@/lib/server/catalog";

export const dynamic = "force-dynamic";

/** Today's prompts, without answers. */
export async function GET() {
  const day = dailyKey();
  const catalog = await getCatalog();
  const ids = await getDailyPromptIds(day, catalog);
  const body: DailyResponse = {
    day,
    roundSeconds: ROUND_SECONDS,
    prompts: ids.map((id) => toPublicPrompt(catalog.sets.get(id)!)),
  };
  return NextResponse.json(body, { headers: { "Cache-Control": "no-store" } });
}
