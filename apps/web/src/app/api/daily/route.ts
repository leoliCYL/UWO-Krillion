import { ROUND_SECONDS, dailyKey, secondsUntilNextDay, toPublicPrompt } from "@goose/core";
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
  // The same for everyone all day: let the CDN serve it, but never past midnight in Toronto.
  // Capped at 5 minutes because the countdown can be an hour off on DST changeover days.
  const fresh = Math.min(300, secondsUntilNextDay() - 5);
  return NextResponse.json(body, {
    headers: {
      "Cache-Control":
        fresh > 0 ? `public, max-age=0, s-maxage=${fresh}, must-revalidate` : "no-store",
    },
  });
}
