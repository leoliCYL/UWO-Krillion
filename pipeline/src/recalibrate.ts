import { getTier, tierFromShare, type TierId } from "@darkhorse/core";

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
export function recalibratedTier(priorTier: TierId, picks: number, total: number): TierId {
  if (picks < 0 || total < 0 || picks > total) {
    throw new Error(`Invalid counts: picks=${picks}, total=${total}`);
  }
  const prior = getTier(priorTier).typicalShare;
  const share = (picks + PRIOR_WEIGHT * prior) / (total + PRIOR_WEIGHT);
  return tierFromShare(share);
}
