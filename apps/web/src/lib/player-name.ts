import { CHASE_NAME_MAX } from "@goose/core";

const NAME_KEY = "goose:name";
const PLAYER_KEY = "goose:chase-player";

export function readName(): string {
  try {
    return localStorage.getItem(NAME_KEY) ?? "";
  } catch {
    return "";
  }
}

export function writeName(name: string) {
  try {
    localStorage.setItem(NAME_KEY, name.trim().slice(0, CHASE_NAME_MAX));
  } catch {
    // ignore
  }
}

/** Per-tab player id, so a refresh rejoins as the same player. */
export function chasePlayerId(): string {
  try {
    const existing = sessionStorage.getItem(PLAYER_KEY);
    if (existing) return existing;
    const id = crypto.randomUUID();
    sessionStorage.setItem(PLAYER_KEY, id);
    return id;
  } catch {
    return crypto.randomUUID();
  }
}
