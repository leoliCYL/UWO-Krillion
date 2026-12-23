import { randomUUID } from "node:crypto";

export const PLAYER_COOKIE = "dh_pid";
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** The guest player id from the cookie, or a fresh one (isNew tells the caller to set it). */
export function resolvePlayerId(cookieValue: string | undefined): { id: string; isNew: boolean } {
  if (cookieValue && UUID_RE.test(cookieValue))
    return { id: cookieValue.toLowerCase(), isNew: false };
  return { id: randomUUID(), isNew: true };
}

export const playerCookieOptions = {
  httpOnly: true,
  sameSite: "lax" as const,
  secure: process.env.NODE_ENV === "production",
  path: "/",
  maxAge: 60 * 60 * 24 * 400,
};
