/**
 * Wire protocol for Stampede (live multiplayer rooms), shared by the
 * Cloudflare worker and the browser. Messages are JSON over one WebSocket.
 */
import type { PublicPrompt } from "./types";
import type { TierId } from "./tiers";

export const STAMPEDE_ROUNDS = 5;
export const STAMPEDE_REVEAL_SECONDS = 8;
export const STAMPEDE_MAX_PLAYERS = 12;
export const STAMPEDE_NAME_MAX = 20;
/** Bonus for a correct answer nobody else in the room gave (needs 2+ correct answers that round). */
export const STAMPEDE_UNIQUE_BONUS = 10;

/** Room codes: 5 characters, no look-alikes (0/O, 1/I/L). */
export const ROOM_CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export const ROOM_CODE_LENGTH = 5;
export const ROOM_CODE_PATTERN = new RegExp(`^[${ROOM_CODE_ALPHABET}]{${ROOM_CODE_LENGTH}}$`);

export function randomRoomCode(random: () => number = Math.random): string {
  let code = "";
  for (let i = 0; i < ROOM_CODE_LENGTH; i++) {
    code += ROOM_CODE_ALPHABET[Math.floor(random() * ROOM_CODE_ALPHABET.length)];
  }
  return code;
}

export type ClientMessage =
  | { type: "join"; playerId: string; name: string }
  | { type: "start" }
  | { type: "answer"; text: string };

export type RoomPhase = "lobby" | "question" | "reveal" | "finished";

export interface RoundResult {
  display: string;
  tier: TierId;
  points: number;
  bonus: number;
}

export interface PlayerView {
  id: string;
  name: string;
  score: number;
  connected: boolean;
  /** Locked in an answer this round. */
  answered: boolean;
  /** This round's answer; only filled in once the round is revealed. */
  result: RoundResult | null;
}

export interface RoomView {
  code: string;
  phase: RoomPhase;
  hostId: string | null;
  round: number;
  totalRounds: number;
  /** Milliseconds left in the current phase when the message was sent (clock-skew safe). */
  endsInMs: number | null;
  prompt: PublicPrompt | null;
  players: PlayerView[];
  /** Example answers per tier, sent during reveal. */
  reveal: { tier: TierId; examples: string[] }[] | null;
}

export type Feedback = "correct" | "wrong" | "ambiguous" | "invalid" | "too_late";

export type ServerMessage =
  | { type: "state"; room: RoomView }
  | { type: "feedback"; feedback: Feedback; result?: RoundResult }
  | { type: "error"; message: string };
