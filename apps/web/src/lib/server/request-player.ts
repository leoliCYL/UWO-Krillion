import { cookies } from "next/headers";
import { PLAYER_COOKIE, resolvePlayerId } from "./player";

/** The caller's existing player id, or null if they have no valid cookie yet. */
export async function existingPlayerId(): Promise<string | null> {
  const store = await cookies();
  const player = resolvePlayerId(store.get(PLAYER_COOKIE)?.value);
  return player.isNew ? null : player.id;
}
