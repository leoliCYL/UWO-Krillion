import { TIERS, type AnswerSet } from "@darkhorse/core";
import type { RevealTier } from "../api-types";

/** A few example answers per tier, shown after a round ends. */
export function buildReveal(set: AnswerSet, perTier = 4): RevealTier[] {
  return TIERS.map((tier) => {
    const inTier = set.answers.filter((a) => a.tier === tier.id);
    return {
      tier: tier.id,
      count: inTier.length,
      examples: inTier.slice(0, perTier).map((a) => a.display),
    };
  });
}
