/**
 * Normalization turns whatever a player typed into a canonical key, so that
 * "The D.B. Weldon Library", "db weldon library" and "D B Weldon Library!"
 * all compare equal. Both answer aliases and player input go through it.
 */

/** Spelling variants folded onto one form, token by token. */
const TOKEN_SYNONYMS: Readonly<Record<string, string>> = {
  center: "centre",
  centers: "centres",
  theater: "theatre",
  theaters: "theatres",
};

export function normalize(input: string): string {
  let s = input.normalize("NFKD").replace(/\p{M}+/gu, ""); // strip accents: "Café" -> "Cafe"
  s = s.toLowerCase();
  s = s.replace(/['’‘`´.]/g, ""); // drop apostrophes and periods: "King's" -> "kings", "D.B." -> "db"
  s = s.replace(/[&+]/g, " and ");
  s = s.replace(/[^\p{L}\p{N}]+/gu, " "); // punctuation and symbols become spaces
  const tokens = s
    .split(" ")
    .filter((t) => t.length > 0)
    .map((t) => TOKEN_SYNONYMS[t] ?? t);
  // A leading "the" never matters ("The Spoke" == "Spoke"), but keep it if it is the whole answer.
  if (tokens.length > 1 && tokens[0] === "the") tokens.shift();
  return tokens.join(" ");
}

/** Normalized form with spaces removed, so "middle sex college" still finds "middlesex college". */
export function compact(normalized: string): string {
  return normalized.replace(/ /g, "");
}
