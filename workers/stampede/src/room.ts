/**
 * Stampede room rules as pure functions over a plain, JSON-serializable
 * state object. The Durable Object persists the state and handles sockets;
 * everything that decides the game lives here so it can be unit tested.
 */
import {
  ROUND_SECONDS,
  STAMPEDE_MAX_PLAYERS,
  STAMPEDE_NAME_MAX,
  STAMPEDE_REVEAL_SECONDS,
  STAMPEDE_ROUNDS,
  STAMPEDE_UNIQUE_BONUS,
  TIERS,
  pointsFor,
  seededShuffle,
  toPublicPrompt,
  type AnswerSet,
  type Feedback,
  type Matcher,
  type RoomPhase,
  type RoomView,
  type RoundResult,
  type TierId,
} from "@darkhorse/core";

export interface PlayerState {
  id: string;
  name: string;
  score: number;
  connected: boolean;
  joinedAt: number;
}

export interface AnswerState {
  answerId: string;
  display: string;
  tier: TierId;
  points: number;
  bonus: number;
}

export interface RoomState {
  code: string;
  phase: RoomPhase;
  hostId: string | null;
  players: Record<string, PlayerState>;
  promptIds: string[];
  round: number;
  phaseEndsAt: number | null;
  /** This round's locked-in answers, by player id. */
  answers: Record<string, AnswerState>;
  lastActivityAt: number;
}

export type Result<T = void> = { ok: true; value: T } | { ok: false; error: string };

const ok = <T>(value: T): Result<T> => ({ ok: true, value });
const fail = (error: string): Result<never> => ({ ok: false, error });

export function createRoom(code: string, now: number): RoomState {
  return {
    code,
    phase: "lobby",
    hostId: null,
    players: {},
    promptIds: [],
    round: 0,
    phaseEndsAt: null,
    answers: {},
    lastActivityAt: now,
  };
}

export function cleanName(raw: string): string {
  const name = raw.replace(/\s+/g, " ").trim().slice(0, STAMPEDE_NAME_MAX).trim();
  return name || "Player";
}

function connectedPlayers(state: RoomState): PlayerState[] {
  return Object.values(state.players)
    .filter((p) => p.connected)
    .sort((a, b) => a.joinedAt - b.joinedAt);
}

function ensureHost(state: RoomState) {
  const host = state.hostId ? state.players[state.hostId] : undefined;
  if (host?.connected) return;
  state.hostId = connectedPlayers(state)[0]?.id ?? null;
}

export function joinRoom(state: RoomState, playerId: string, rawName: string, now: number): Result {
  if (!playerId || playerId.length > 64) return fail("Invalid player id");
  const existing = state.players[playerId];
  if (existing) {
    existing.connected = true;
    existing.name = cleanName(rawName);
  } else {
    if (Object.keys(state.players).length >= STAMPEDE_MAX_PLAYERS)
      return fail("This room is full.");
    state.players[playerId] = {
      id: playerId,
      name: cleanName(rawName),
      score: 0,
      connected: true,
      joinedAt: now,
    };
  }
  ensureHost(state);
  state.lastActivityAt = now;
  return ok(undefined);
}

export function leaveRoom(state: RoomState, playerId: string, now: number) {
  const player = state.players[playerId];
  if (!player) return;
  if (state.phase === "lobby") delete state.players[playerId];
  else player.connected = false;
  ensureHost(state);
  state.lastActivityAt = now;
  if (state.phase === "question") maybeEndRoundEarly(state, now);
}

export function startGame(
  state: RoomState,
  playerId: string,
  promptIds: readonly string[],
  now: number,
  seed: number,
): Result {
  if (state.hostId !== playerId) return fail("Only the host can start.");
  if (state.phase !== "lobby" && state.phase !== "finished")
    return fail("A game is already running.");
  if (promptIds.length === 0) return fail("No prompts available.");
  state.promptIds = seededShuffle([...promptIds].sort(), seed).slice(0, STAMPEDE_ROUNDS);
  for (const p of Object.values(state.players)) p.score = 0;
  // Players who left during the previous game don't carry over.
  for (const p of Object.values(state.players)) if (!p.connected) delete state.players[p.id];
  state.round = 0;
  beginQuestion(state, now);
  return ok(undefined);
}

function beginQuestion(state: RoomState, now: number) {
  state.phase = "question";
  state.answers = {};
  state.phaseEndsAt = now + ROUND_SECONDS * 1000;
  state.lastActivityAt = now;
}

export function submitAnswer(
  state: RoomState,
  playerId: string,
  text: string,
  matcher: Matcher,
  now: number,
): { feedback: Feedback; result?: RoundResult } {
  if (state.phase !== "question" || state.phaseEndsAt === null || now >= state.phaseEndsAt) {
    return { feedback: "too_late" };
  }
  const player = state.players[playerId];
  if (!player) return { feedback: "invalid" };
  const existing = state.answers[playerId];
  if (existing) return { feedback: "correct", result: toResult(existing) };
  state.lastActivityAt = now;

  const match = matcher.match(text);
  switch (match.kind) {
    case "exact":
    case "fuzzy": {
      const answer: AnswerState = {
        answerId: match.answer.id,
        display: match.answer.display,
        tier: match.answer.tier,
        points: pointsFor(match.answer.tier),
        bonus: 0,
      };
      state.answers[playerId] = answer;
      maybeEndRoundEarly(state, now);
      return { feedback: "correct", result: toResult(answer) };
    }
    case "ambiguous":
      return { feedback: "ambiguous" };
    case "none":
      return { feedback: "wrong" };
    case "invalid":
      return { feedback: "invalid" };
  }
}

function toResult(a: AnswerState): RoundResult {
  return { display: a.display, tier: a.tier, points: a.points, bonus: a.bonus };
}

function maybeEndRoundEarly(state: RoomState, now: number) {
  const connected = connectedPlayers(state);
  if (connected.length > 0 && connected.every((p) => state.answers[p.id])) endRound(state, now);
}

function endRound(state: RoomState, now: number) {
  const entries = Object.entries(state.answers);
  const counts = new Map<string, number>();
  for (const [, a] of entries) counts.set(a.answerId, (counts.get(a.answerId) ?? 0) + 1);
  for (const [playerId, a] of entries) {
    a.bonus = entries.length >= 2 && counts.get(a.answerId) === 1 ? STAMPEDE_UNIQUE_BONUS : 0;
    const player = state.players[playerId];
    if (player) player.score += a.points + a.bonus;
  }
  state.phase = "reveal";
  state.phaseEndsAt = now + STAMPEDE_REVEAL_SECONDS * 1000;
}

/** Move through any phases whose time is up. Returns true if anything changed. */
export function advance(state: RoomState, now: number): boolean {
  let changed = false;
  for (let guard = 0; guard < 2 * STAMPEDE_ROUNDS + 2; guard++) {
    if (state.phaseEndsAt === null || now < state.phaseEndsAt) break;
    if (state.phase === "question") {
      endRound(state, state.phaseEndsAt);
    } else if (state.phase === "reveal") {
      if (state.round + 1 < state.promptIds.length) {
        state.round += 1;
        beginQuestion(state, state.phaseEndsAt);
      } else {
        state.phase = "finished";
        state.phaseEndsAt = null;
      }
    } else {
      state.phaseEndsAt = null;
    }
    changed = true;
  }
  return changed;
}

export function roomView(
  state: RoomState,
  sets: ReadonlyMap<string, AnswerSet>,
  now: number,
): RoomView {
  const inRound = state.phase === "question" || state.phase === "reveal";
  const set = inRound ? sets.get(state.promptIds[state.round] ?? "") : undefined;
  const revealing = state.phase === "reveal";
  return {
    code: state.code,
    phase: state.phase,
    hostId: state.hostId,
    round: state.round,
    totalRounds: state.promptIds.length || STAMPEDE_ROUNDS,
    endsInMs: state.phaseEndsAt === null ? null : Math.max(0, state.phaseEndsAt - now),
    prompt: set ? toPublicPrompt(set) : null,
    players: Object.values(state.players)
      .sort((a, b) => a.joinedAt - b.joinedAt)
      .map((p) => {
        const answer = state.answers[p.id];
        return {
          id: p.id,
          name: p.name,
          score: p.score,
          connected: p.connected,
          answered: inRound && answer !== undefined,
          result: revealing && answer ? toResult(answer) : null,
        };
      }),
    reveal:
      revealing && set
        ? TIERS.map((t) => ({
            tier: t.id,
            examples: set.answers
              .filter((a) => a.tier === t.id)
              .slice(0, 4)
              .map((a) => a.display),
          }))
        : null,
  };
}
