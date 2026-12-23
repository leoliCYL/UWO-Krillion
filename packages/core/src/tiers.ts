/**
 * Rarity tiers. A tier is decided by the share of players expected to give
 * (or who actually gave) an answer: the smaller the share, the higher the
 * goose climbs. Points are metres climbed, and deliberately lopsided: the
 * obvious answer barely moves you, a Golden Goose launches you.
 */
export const TIER_IDS = ["gaggle", "waddle", "honk", "wingspan", "golden"] as const;
export type TierId = (typeof TIER_IDS)[number];

export interface Tier {
  id: TierId;
  label: string;
  /** Metres climbed. */
  points: number;
  /** Answers whose share of guesses is at least this value fall in this tier (or a more common one). */
  minShare: number;
  /** Midpoint share, used as the prior when recalibrating from play data. */
  typicalShare: number;
  emoji: string;
  /** Accent colour for UI and pixel effects. */
  color: string;
  description: string;
}

export const TIERS: readonly Tier[] = [
  {
    id: "gaggle",
    label: "Gaggle",
    points: 4,
    minShare: 0.15,
    typicalShare: 0.25,
    emoji: "⬜",
    color: "#b8b2c4",
    description: "Half the flock said this. A tiny hop.",
  },
  {
    id: "waddle",
    label: "Waddle",
    points: 10,
    minShare: 0.06,
    typicalShare: 0.1,
    emoji: "🟩",
    color: "#4ccf6e",
    description: "A common answer. Up a few steps.",
  },
  {
    id: "honk",
    label: "Honk",
    points: 25,
    minShare: 0.02,
    typicalShare: 0.035,
    emoji: "🟦",
    color: "#46a6ff",
    description: "You know your way around campus.",
  },
  {
    id: "wingspan",
    label: "Wingspan",
    points: 50,
    minShare: 0.005,
    typicalShare: 0.01,
    emoji: "🟪",
    color: "#c56bff",
    description: "Few geese have flown this high.",
  },
  {
    id: "golden",
    label: "Golden Goose",
    points: 100,
    minShare: 0,
    typicalShare: 0.002,
    emoji: "🟨",
    color: "#ffd23f",
    description: "Almost nobody says this. Legendary.",
  },
] as const;

export const MISS_EMOJI = "🥚";

const BY_ID = new Map<TierId, Tier>(TIERS.map((t) => [t.id, t]));

export function isTierId(value: unknown): value is TierId {
  return typeof value === "string" && BY_ID.has(value as TierId);
}

export function getTier(id: TierId): Tier {
  const tier = BY_ID.get(id);
  if (!tier) throw new Error(`Unknown tier: ${id}`);
  return tier;
}

export function pointsFor(id: TierId): number {
  return getTier(id).points;
}

/** Map a share of guesses (0..1) to a tier. */
export function tierFromShare(share: number): TierId {
  if (!Number.isFinite(share) || share < 0) throw new Error(`Invalid share: ${share}`);
  for (const tier of TIERS) {
    if (share >= tier.minShare) return tier.id;
  }
  // Unreachable: the last tier has minShare 0.
  return "golden";
}
