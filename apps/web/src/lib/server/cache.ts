/**
 * Tiny per-instance cache for hot, shared reads (leaderboards, stats, today's
 * prompt ids). Concurrent callers share one in-flight load, so a burst of
 * players hitting an expired entry costs the database one query, not hundreds.
 */
interface Entry {
  value?: unknown;
  expires: number;
  pending?: Promise<unknown>;
}

declare global {
  var __gooseCache: Map<string, Entry> | undefined;
}

const MAX_ENTRIES = 500;

function store(): Map<string, Entry> {
  globalThis.__gooseCache ??= new Map();
  return globalThis.__gooseCache;
}

export async function cached<T>(key: string, ttlMs: number, load: () => Promise<T>): Promise<T> {
  const map = store();
  const now = Date.now();
  const hit = map.get(key);
  if (hit && hit.expires > now && "value" in hit) return hit.value as T;
  if (hit?.pending) return hit.pending as Promise<T>;

  const pending = load().then(
    (value) => {
      map.set(key, { value, expires: Date.now() + ttlMs });
      return value;
    },
    (error: unknown) => {
      // Keep serving the last good value briefly rather than failing everyone.
      if (hit && "value" in hit) {
        map.set(key, { value: hit.value, expires: Date.now() + Math.min(ttlMs, 5000) });
        return hit.value as T;
      }
      map.delete(key);
      throw error;
    },
  );
  map.set(key, { ...(hit ?? { expires: 0 }), pending });
  if (map.size > MAX_ENTRIES) {
    for (const [k, e] of map) {
      if (e.expires < now && !e.pending) map.delete(k);
    }
  }
  return pending;
}

/** Drop entries whose key starts with `prefix` (after a write that changes them). */
export function invalidate(prefix: string) {
  for (const key of store().keys()) if (key.startsWith(prefix)) store().delete(key);
}
