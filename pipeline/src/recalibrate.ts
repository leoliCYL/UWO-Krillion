import { getTier, tierFromShare, withOneLegendary, type TierId } from "@goose/core";

/**
 * Pseudo-guesses given to the prior tier. With 30, an answer needs real play
 * data from a few dozen players before it can move far from where the author
 * (or the LLM / word-frequency pass) put it.
 */
export const PRIOR_WEIGHT = 30;

/** Don't touch a prompt's tiers until it has at least this many correct guesses. */
export const MIN_GUESSES = 100;

/**
 * Blend observed share with the prior tier's typical share:
 *   share = (picks + K * prior) / (total + K)
 */
export function blendedShare(priorTier: TierId, picks: number, total: number): number {
  if (picks < 0 || total < 0 || picks > total) {
    throw new Error(`Invalid counts: picks=${picks}, total=${total}`);
  }
  const prior = getTier(priorTier).typicalShare;
  return (picks + PRIOR_WEIGHT * prior) / (total + PRIOR_WEIGHT);
}

export function recalibratedTier(priorTier: TierId, picks: number, total: number): TierId {
  return tierFromShare(blendedShare(priorTier, picks, total));
}

export interface AnswerStats {
  id: string;
  priorTier: TierId;
  tier: TierId;
  locked: boolean;
  picks: number;
}

/**
 * New tiers for one prompt's answers from play data. Locked answers keep their
 * tier. Exactly one answer ends up Legendary: the least-named one (or a locked
 * Legendary), so "one in a Westernillion" stays true as the data comes in.
 */
export function recalibratePrompt(answers: readonly AnswerStats[], total: number): TierId[] {
  const shares = answers.map((a) => (a.locked ? 1 : blendedShare(a.priorTier, a.picks, total)));
  return withOneLegendary(
    answers.map((a, i) => ({
      tier: a.locked ? a.tier : tierFromShare(shares[i]!),
      score: shares[i]!,
      locked: a.locked,
    })),
  );
}
