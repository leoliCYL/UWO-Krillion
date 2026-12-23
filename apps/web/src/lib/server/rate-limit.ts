/**
 * Fixed-window rate limits. With UPSTASH_REDIS_REST_URL and
 * UPSTASH_REDIS_REST_TOKEN set, counters live in Redis and hold across every
 * serverless instance; otherwise each instance counts on its own (fine for
 * development, and still a useful brake in production).
 *
 * Limits fail open: if Redis is unreachable the request goes through, because
 * locking every student out is worse than letting a spammer through briefly.
 */
export interface Limit {
  ok: boolean;
  /** Seconds until the window resets. */
  retryAfter: number;
}

declare global {
  var __gooseLimits: Map<string, { count: number; resetAt: number }> | undefined;
}

function memoryHit(key: string, limit: number, windowSec: number): Limit {
  globalThis.__gooseLimits ??= new Map();
  const map = globalThis.__gooseLimits;
  const now = Date.now();
  let entry = map.get(key);
  if (!entry || entry.resetAt <= now) {
    entry = { count: 0, resetAt: now + windowSec * 1000 };
    map.set(key, entry);
    if (map.size > 50_000) {
      for (const [k, e] of map) if (e.resetAt <= now) map.delete(k);
    }
  }
  entry.count++;
  return { ok: entry.count <= limit, retryAfter: Math.ceil((entry.resetAt - now) / 1000) };
}

async function redisHit(key: string, limit: number, windowSec: number): Promise<Limit | null> {
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) return null;
  try {
    const res = await fetch(`${url}/pipeline`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify([
        ["INCR", key],
        ["EXPIRE", key, String(windowSec), "NX"],
        ["TTL", key],
      ]),
      signal: AbortSignal.timeout(800),
    });
    if (!res.ok) return null;
    const [count, , ttl] = (await res.json()) as { result: number }[];
    return {
      ok: (count?.result ?? 0) <= limit,
      retryAfter: Math.max(1, ttl?.result ?? windowSec),
    };
  } catch {
    return null;
  }
}

/** Count one hit against `key`; at most `limit` hits per `windowSec`. */
export async function rateLimit(key: string, limit: number, windowSec: number): Promise<Limit> {
  const windowKey = `rl:${key}`;
  const remote = await redisHit(windowKey, limit, windowSec);
  if (remote) return remote;
  if (process.env.UPSTASH_REDIS_REST_URL) return { ok: true, retryAfter: 0 }; // fail open
  return memoryHit(windowKey, limit, windowSec);
}

/**
 * The limits, in one place. Players are identified by their cookie, not their
 * IP: a whole residence or the campus Wi-Fi can share a handful of public
 * IPs, so per-IP limits only guard things a real player rarely does.
 */
export const LIMITS = {
  /** Guesses per player: typing fast is fine, scripts are not. */
  guess: { limit: 40, windowSec: 10 },
  /** Round starts per player. */
  round: { limit: 30, windowSec: 60 },
  /** Name changes per player. */
  name: { limit: 6, windowSec: 3600 },
  /** New guest ids from one IP (a lecture hall can be a few hundred). */
  newPlayer: { limit: 300, windowSec: 600 },
  /** Goose code attempts per IP: slows down guessing other people's codes. */
  claim: { limit: 10, windowSec: 600 },
  /** Leaderboard/stats reads per player. */
  read: { limit: 120, windowSec: 60 },
} as const;
