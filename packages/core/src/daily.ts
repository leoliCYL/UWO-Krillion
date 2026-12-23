import { DAILY_PROMPT_COUNT, GAME_TIME_ZONE } from "./config";

/** "YYYY-MM-DD" for the given instant, in the game's time zone. */
export function dailyKey(date: Date = new Date(), timeZone: string = GAME_TIME_ZONE): string {
  // en-CA formats as YYYY-MM-DD.
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

/**
 * Seconds until the next daily puzzle (midnight in the game's time zone).
 * Read from the wall clock there, so it can be an hour off on the two
 * daylight-saving changeover days: callers caching on it should cap it.
 */
export function secondsUntilNextDay(date: Date = new Date(), timeZone: string = GAME_TIME_ZONE) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  return 86_400 - (get("hour") * 3600 + get("minute") * 60 + get("second"));
}

export function isDailyKey(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().startsWith(value);
}

/** Days since 1970-01-01 for a "YYYY-MM-DD" key (calendar arithmetic, no time zones). */
export function dayNumber(key: string): number {
  if (!isDailyKey(key)) throw new Error(`Invalid daily key: ${key}`);
  return Math.round(Date.parse(`${key}T00:00:00Z`) / 86_400_000);
}

/** The first daily puzzle. Day numbers in the UI count from here (Day 1). */
export const GAME_EPOCH = "2026-12-22";

/** "Day N" of the game for a daily key: 1 on GAME_EPOCH. */
export function gameDayNumber(key: string): number {
  return dayNumber(key) - dayNumber(GAME_EPOCH) + 1;
}

/** Small seeded PRNG (mulberry32). Deterministic across platforms. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 32-bit FNV-1a hash of a string, used as a PRNG seed. */
export function hashString(value: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < value.length; i++) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

export function seededShuffle<T>(items: readonly T[], seed: number): T[] {
  const out = [...items];
  const random = mulberry32(seed);
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

/**
 * Pick the prompts for a day. All prompt ids are shuffled once in a fixed
 * order, then each day takes the next `count` ids in a rotating window, so no
 * prompt repeats until every prompt has been used. A curated schedule in the
 * database (daily_sets) takes precedence over this when it exists.
 */
export function pickDailyPromptIds(
  promptIds: readonly string[],
  key: string,
  count: number = DAILY_PROMPT_COUNT,
): string[] {
  const unique = [...new Set(promptIds)].sort();
  if (unique.length === 0) return [];
  const size = Math.min(count, unique.length);
  const order = seededShuffle(unique, hashString("goose-climb-daily-v1"));
  const start = (dayNumber(key) * size) % order.length;
  const picked: string[] = [];
  for (let i = 0; i < size; i++) picked.push(order[(start + i) % order.length]!);
  return picked;
}
