import type { PublicPrompt, TierId } from "@darkhorse/core";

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
