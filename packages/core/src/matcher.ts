import { MAX_ANSWER_LENGTH } from "./config";
import { osaDistance } from "./distance";
import { compact, normalize } from "./normalize";
import type { Answer, AnswerSet } from "./types";

export type MatchResult =
  | { kind: "exact"; answer: Answer }
  | { kind: "fuzzy"; answer: Answer; distance: number }
  | { kind: "ambiguous"; candidates: Answer[] }
  | { kind: "none" }
  | { kind: "invalid"; reason: "empty" | "too_long" };

export interface Matcher {
  readonly set: AnswerSet;
  match(input: string): MatchResult;
}

/**
 * How many typos we forgive, by length of the (space-free) string.
 * Short answers must be exact: one edit turns "UC" into "MC".
 */
function digitsOf(text: string): string {
  return text.replace(/\D/g, "");
}

export function allowedEdits(length: number): number {
  if (length <= 3) return 0;
  if (length <= 5) return 1;
  if (length <= 10) return 2;
  return 3;
}

/** Every normalized key an answer can be reached by. */
export function answerKeys(answer: Answer): string[] {
  const keys = new Set<string>();
  for (const raw of [answer.display, ...answer.aliases]) {
    const key = normalize(raw);
    if (key) keys.add(key);
  }
  return [...keys];
}

/**
 * Build a matcher for one prompt. Lookups go, in order:
 *   1. exact normalized key       ("db weldon library")
 *   2. exact compact key          ("dbweldonlibrary": catches spacing mistakes)
 *   3. fuzzy over compact keys    (typos), with a per-length edit budget
 * If two different answers are equally good, the guess is "ambiguous" and
 * scores nothing, rather than silently crediting the wrong one.
 */
export function buildMatcher(set: AnswerSet): Matcher {
  const byKey = new Map<string, Set<number>>();
  const byCompact = new Map<string, Set<number>>();
  const add = (map: Map<string, Set<number>>, key: string, index: number) => {
    const bucket = map.get(key);
    if (bucket) bucket.add(index);
    else map.set(key, new Set([index]));
  };

  set.answers.forEach((answer, index) => {
    for (const key of answerKeys(answer)) {
      add(byKey, key, index);
      add(byCompact, compact(key), index);
    }
  });

  const resolve = (indices: Set<number>): MatchResult => {
    const answers = [...indices].map((i) => set.answers[i]!);
    return answers.length === 1
      ? { kind: "exact", answer: answers[0]! }
      : { kind: "ambiguous", candidates: answers };
  };

  return {
    set,
    match(input: string): MatchResult {
      if (input.length > MAX_ANSWER_LENGTH) return { kind: "invalid", reason: "too_long" };
      const key = normalize(input);
      if (!key) return { kind: "invalid", reason: "empty" };

      const exact = byKey.get(key);
      if (exact) return resolve(exact);

      const query = compact(key);
      const exactCompact = byCompact.get(query);
      if (exactCompact) return resolve(exactCompact);

      // Fuzzy pass: best distance per answer. Digits are never forgiven: a typo in
      // "2021" or "Route 13" is a different answer, not a misspelling.
      const queryBudget = allowedEdits(query.length);
      const queryDigits = digitsOf(query);
      const best = new Map<number, number>();
      for (const [candidate, indices] of byCompact) {
        const budget = Math.min(queryBudget, allowedEdits(candidate.length));
        if (budget === 0) continue;
        if (digitsOf(candidate) !== queryDigits) continue;
        if (Math.abs(candidate.length - query.length) > budget) continue;
        const distance = osaDistance(query, candidate, budget);
        if (distance > budget) continue;
        for (const index of indices) {
          const current = best.get(index);
          if (current === undefined || distance < current) best.set(index, distance);
        }
      }
      if (best.size === 0) return { kind: "none" };

      const minDistance = Math.min(...best.values());
      const winners = [...best.entries()].filter(([, d]) => d === minDistance).map(([i]) => i);
      if (winners.length > 1) {
        return { kind: "ambiguous", candidates: winners.map((i) => set.answers[i]!) };
      }
      return { kind: "fuzzy", answer: set.answers[winners[0]!]!, distance: minDistance };
    },
  };
}

/** Find key collisions: the same normalized key leading to two different answers. */
export function findKeyCollisions(set: AnswerSet): { key: string; answers: string[] }[] {
  const owners = new Map<string, Set<string>>();
  for (const answer of set.answers) {
    for (const key of answerKeys(answer)) {
      for (const k of [key, compact(key)]) {
        const bucket = owners.get(k) ?? new Set<string>();
        bucket.add(answer.id);
        owners.set(k, bucket);
      }
    }
  }
  return [...owners.entries()]
    .filter(([, ids]) => ids.size > 1)
    .map(([key, ids]) => ({ key, answers: [...ids].sort() }));
}
