import type { PublicPrompt, TierId } from "@goose/core";

export interface DailyResponse {
  day: string;
  roundSeconds: number;
  prompts: PublicPrompt[];
}

export interface GuessRequest {
  day: string;
  promptId: string;
  input: string;
  /** The client's timer ran out: lock in a miss. */
  timeout?: boolean;
}

export type GuessOutcome =
  | {
      kind: "correct";
      answer: { id: string; display: string; tier: TierId };
      points: number;
      fuzzy: boolean;
    }
  | { kind: "timeout"; points: 0 }
  /** Not on the list. Keep guessing. */
  | { kind: "wrong"; points: 0 }
  /** Close to more than one answer. Keep guessing, be more specific. */
  | { kind: "ambiguous"; points: 0 }
  | { kind: "invalid"; points: 0; reason: "empty" | "too_long" };

export interface RevealTier {
  tier: TierId;
  count: number;
  examples: string[];
}

export interface GuessResponse {
  promptId: string;
  /** Share of today's players who locked in the same answer (final correct answers only). */
  share?: { percent: number; players: number };
  /** True once the round is over for this player (correct or timeout). */
  final: boolean;
  /** The round was already finished earlier (e.g. replay after refresh). */
  alreadyAnswered: boolean;
  outcome: GuessOutcome;
  /** Only sent when final, so answers can't be peeked mid-round. */
  reveal?: RevealTier[];
}

export interface ApiError {
  error: string;
}

export interface PlayerResponse {
  name: string | null;
}

export interface LeaderboardEntry {
  rank: number;
  name: string;
  score: number;
  isYou: boolean;
  /** Days played (all-time board only). */
  days?: number;
}

export interface LeaderboardResponse {
  scope: "today" | "all";
  day: string;
  players: number;
  entries: LeaderboardEntry[];
  /** Your row, also when you're outside the top entries. */
  you: LeaderboardEntry | null;
}

export interface StatsResponse {
  day: string;
  promptCount: number;
  players: number;
  average: number;
  median: number;
  best: number;
  bins: { from: number; to: number; count: number }[];
  /** Null until you finish the day's climb. */
  you: { score: number; rank: number; beatPercent: number; topPercent: number } | null;
}

export interface RoundResponse {
  /** When you first opened this prompt (server clock, epoch ms). */
  startedAt: number;
  /** Time left, measured on the server, so client clock skew doesn't matter. */
  remainingMs: number;
  roundSeconds: number;
}

export interface GooseCodeResponse {
  /** Enter this on another device to keep playing as the same goose. */
  code: string;
}
