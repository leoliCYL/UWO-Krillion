import { MAX_ANSWER_LENGTH, pointsFor, type AnswerSet } from "@darkhorse/core";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { z } from "zod";
import type { ApiError, GuessOutcome, GuessResponse } from "@/lib/api-types";
import { getCatalog, getDailyPromptIds, playableDays } from "@/lib/server/catalog";
import {
  findDailyResult,
  recordDailyResult,
  recordMiss,
  type FinalResult,
} from "@/lib/server/guesses";
import { PLAYER_COOKIE, playerCookieOptions, resolvePlayerId } from "@/lib/server/player";
import { buildReveal } from "@/lib/server/reveal";

export const dynamic = "force-dynamic";

const BodySchema = z.object({
  day: z.string(),
  promptId: z.string().max(100),
  input: z.string().max(MAX_ANSWER_LENGTH * 2),
  timeout: z.boolean().optional(),
});

function error(message: string, status: number) {
  return NextResponse.json<ApiError>({ error: message }, { status });
}

function outcomeFromResult(set: AnswerSet, result: FinalResult): GuessOutcome {
  if (!result.answerId || !result.tier) return { kind: "timeout", points: 0 };
  const answer = set.answers.find((a) => a.id === result.answerId);
  return {
    kind: "correct",
    answer: { id: result.answerId, display: answer?.display ?? result.answerId, tier: result.tier },
    points: result.points,
    fuzzy: false,
  };
}

/**
 * Submit an answer for one of today's prompts.
 * Wrong or ambiguous guesses can be retried until the round ends; the first
 * correct answer (or a timeout) locks the round in.
 */
export async function POST(request: Request) {
  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return error("Body must be JSON", 400);
  }
  const parsed = BodySchema.safeParse(json);
  if (!parsed.success) return error("Invalid request", 400);
  const { day, promptId, input, timeout } = parsed.data;

  if (!playableDays().includes(day)) return error("That day's run is closed", 409);
  const catalog = await getCatalog();
  const dayIds = await getDailyPromptIds(day, catalog);
  const set = catalog.sets.get(promptId);
  const matcher = catalog.matchers.get(promptId);
  if (!set || !matcher || !dayIds.includes(promptId))
    return error("Not one of that day's prompts", 404);

  const cookieStore = await cookies();
  const player = resolvePlayerId(cookieStore.get(PLAYER_COOKIE)?.value);
  const respond = (body: GuessResponse) => {
    const response = NextResponse.json(body, { headers: { "Cache-Control": "no-store" } });
    if (player.isNew) response.cookies.set(PLAYER_COOKIE, player.id, playerCookieOptions);
    return response;
  };
  const finalResponse = (result: FinalResult, alreadyAnswered: boolean, outcome?: GuessOutcome) =>
    respond({
      promptId,
      final: true,
      alreadyAnswered,
      outcome: outcome ?? outcomeFromResult(set, result),
      reveal: buildReveal(set),
    });

  // Already locked in (refresh, second tab, replay attempt): return the original result.
  if (!player.isNew) {
    const existing = await findDailyResult(player.id, day, promptId);
    if (existing) return finalResponse(existing, true);
  }

  const lockIn = async (result: FinalResult, outcome: GuessOutcome) => {
    const inserted = await recordDailyResult({
      playerId: player.id,
      day,
      promptId,
      rawInput: input,
      result,
    });
    if (!inserted) {
      const existing = await findDailyResult(player.id, day, promptId);
      if (existing) return finalResponse(existing, true);
    }
    return finalResponse(result, false, outcome);
  };

  if (timeout)
    return lockIn({ answerId: null, tier: null, points: 0 }, { kind: "timeout", points: 0 });

  const match = matcher.match(input);
  switch (match.kind) {
    case "exact":
    case "fuzzy": {
      const points = pointsFor(match.answer.tier);
      return lockIn(
        { answerId: match.answer.id, tier: match.answer.tier, points },
        {
          kind: "correct",
          answer: { id: match.answer.id, display: match.answer.display, tier: match.answer.tier },
          points,
          fuzzy: match.kind === "fuzzy",
        },
      );
    }
    case "ambiguous":
      return respond({
        promptId,
        final: false,
        alreadyAnswered: false,
        // Candidates are deliberately not sent: that would leak answers mid-round.
        outcome: { kind: "ambiguous", points: 0 },
      });
    case "none":
      await recordMiss(promptId, input).catch(() => {});
      return respond({
        promptId,
        final: false,
        alreadyAnswered: false,
        outcome: { kind: "wrong", points: 0 },
      });
    case "invalid":
      return respond({
        promptId,
        final: false,
        alreadyAnswered: false,
        outcome: { kind: "invalid", points: 0, reason: match.reason },
      });
  }
}
