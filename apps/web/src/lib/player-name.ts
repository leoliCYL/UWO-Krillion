import { NAME_MAX, checkDisplayName } from "@goose/core";
import type { ApiError, PlayerResponse } from "./api-types";

const NAME_KEY = "goose:name";
const PLAYER_KEY = "goose:chase-player";
const listeners = new Set<() => void>();

export function readName(): string {
  try {
    return localStorage.getItem(NAME_KEY) ?? "";
  } catch {
    return "";
  }
}

/** For useSyncExternalStore: re-render when the name changes. */
export function subscribeName(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function writeName(name: string) {
  try {
    localStorage.setItem(NAME_KEY, name.trim().slice(0, NAME_MAX));
  } catch {
    // ignore
  }
  listeners.forEach((l) => l());
}

/**
 * Save the name on the server (for leaderboards) and locally (for Goose Chase).
 * Returns the cleaned name, or an error message to show.
 */
export async function saveName(raw: string): Promise<{ name: string } | { error: string }> {
  const checked = checkDisplayName(raw);
  if (!checked.ok) return { error: checked.reason };
  try {
    const res = await fetch("/api/player", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: checked.name }),
    });
    const body = (await res.json()) as PlayerResponse | ApiError;
    if (!res.ok || !("name" in body) || !body.name)
      return { error: "error" in body ? body.error : "Couldn't save your name." };
    writeName(body.name);
    return { name: body.name };
  } catch {
    return { error: "Network error. Try again." };
  }
}

/** The server's name for this browser, synced into local storage. */
export async function fetchServerName(): Promise<string | null> {
  try {
    const res = await fetch("/api/player", { cache: "no-store" });
    const body = (await res.json()) as PlayerResponse;
    if (body.name) writeName(body.name);
    return body.name;
  } catch {
    return null;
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
