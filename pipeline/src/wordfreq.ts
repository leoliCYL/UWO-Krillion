import type { TierId } from "@goose/core";
import { normalize } from "@goose/core";

/**
 * Word-frequency ("familiarity") scoring. `content/wordfreq.tsv` holds one
 * `term<TAB>zipf` row per answer, produced by scripts/wordfreq_export.py from
 * the open `wordfreq` dataset. Zipf is log10(occurrences per billion words):
 * ~7 for "the", ~5 for "biology", ~2 for "actuarial".
 *
 * Familiar words are what most people think of first, so within a prompt we
 * rank answers by zipf and bucket them by rank.
 */
export type ZipfTable = Map<string, number>;

export function parseZipfTable(tsv: string): ZipfTable {
  const table: ZipfTable = new Map();
  tsv.split(/\r?\n/).forEach((line, index) => {
    if (!line.trim() || line.startsWith("#")) return;
    const [term, value] = line.split("\t");
    const zipf = Number(value);
    if (!term || value === undefined || !Number.isFinite(zipf)) {
      throw new Error(
        `wordfreq.tsv line ${index + 1}: expected "term<TAB>zipf", got ${JSON.stringify(line)}`,
      );
    }
    table.set(normalize(term), zipf);
  });
  return table;
}

/** Cumulative share of answers (most familiar first) assigned to each tier. */
const RANK_CUTOFFS: readonly [number, TierId][] = [
  [0.1, "common"],
  [0.3, "uncommon"],
  [0.6, "rare"],
  [0.85, "epic"],
  [1, "legendary"],
];

/**
 * Assign tiers by familiarity rank. Returns null when any term is missing from
 * the table, so a half-scored prompt never ships.
 */
export function tiersFromZipf(terms: readonly string[], table: ZipfTable): TierId[] | null {
  const scores = terms.map((t) => table.get(normalize(t)));
  if (scores.some((s) => s === undefined)) return null;
  const order = terms
    .map((_, i) => i)
    .sort((a, b) => scores[b]! - scores[a]! || terms[a]!.localeCompare(terms[b]!));
  const tiers = new Array<TierId>(terms.length);
  order.forEach((answerIndex, rank) => {
    const position = (rank + 1) / terms.length;
    const cutoff = RANK_CUTOFFS.find(([limit]) => position <= limit + 1e-9)!;
    tiers[answerIndex] = cutoff[1];
  });
  return tiers;
}
