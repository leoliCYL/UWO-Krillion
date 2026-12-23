/** Player display names: shown on leaderboards and in Goose Chase rooms. */

export const NAME_MAX = 20;

/**
 * Word roots that make a name unfit for a public leaderboard. Matched against
 * a squashed, de-leeted form of the name, so "s h 1 t" is caught too. Kept
 * short on purpose: this stops the obvious cases, moderation handles the rest.
 */
const BLOCKED = [
  "fuck",
  "shit",
  "cunt",
  "bitch",
  "whore",
  "slut",
  "dick",
  "cock",
  "pussy",
  "penis",
  "vagina",
  "porn",
  "rape",
  "nigg",
  "nigga",
  "fag",
  "retard",
  "tranny",
  "kike",
  "spic",
  "chink",
  "paki",
  "nazi",
  "hitler",
  "kkk",
];

const LEET: Record<string, string> = {
  "0": "o",
  "1": "i",
  "3": "e",
  "4": "a",
  "5": "s",
  "7": "t",
  "@": "a",
  $: "s",
};

function squash(name: string): string {
  return name
    .toLowerCase()
    .replace(/[0-9@$]/g, (c) => LEET[c] ?? c)
    .replace(/[^a-z]/g, "");
}

export type NameCheck = { ok: true; name: string } | { ok: false; reason: string };

/** Tidy a name and say whether it may be shown publicly. */
export function checkDisplayName(raw: string): NameCheck {
  const name = raw
    .normalize("NFKC")
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, NAME_MAX)
    .trim();
  if (name.length < 2) return { ok: false, reason: "Use at least 2 characters." };
  if (!/^[\p{L}\p{N} .'_-]+$/u.test(name))
    return { ok: false, reason: "Letters, numbers, spaces and . ' _ - only." };
  const squashed = squash(name);
  if (BLOCKED.some((word) => squashed.includes(word)))
    return { ok: false, reason: "Pick a different name." };
  return { ok: true, name };
}
