/**
 * Rarity tiers. A tier is decided by the share of players expected to give
 * (or who actually gave) an answer: the smaller the share, the higher the
 * goose climbs. Points are metres climbed.
 */
export const TIER_IDS = ["common", "uncommon", "rare", "epic", "legendary"] as const;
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
  /** Accent colour for UI and effects. */
  color: string;
  description: string;
}

export const TIERS: readonly Tier[] = [
  {
    id: "common",
    label: "Common",
    points: 10,
    minShare: 0.15,
    typicalShare: 0.25,
    emoji: "⬜",
    color: "#c9c3d6",
    description: "Half the flock said this.",
  },
  {
    id: "uncommon",
    label: "Uncommon",
    points: 25,
    minShare: 0.06,
    typicalShare: 0.1,
    emoji: "🟩",
    color: "#3ddc84",
    description: "Not everyone thinks of that one.",
  },
  {
    id: "rare",
    label: "Rare",
    points: 50,
    minShare: 0.02,
    typicalShare: 0.035,
    emoji: "🟦",
    color: "#3fa9ff",
    description: "You know your way around Western.",
  },
  {
    id: "epic",
    label: "Epic",
    points: 75,
    minShare: 0.005,
    typicalShare: 0.01,
    emoji: "🟪",
    color: "#b65cff",
    description: "Very few geese have flown this high.",
  },
  {
    id: "legendary",
    label: "Legendary",
    points: 100,
    minShare: 0,
    typicalShare: 0.002,
    emoji: "🟨",
    color: "#ffc531",
    description: "One in a Westernillion.",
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
  return "legendary";
}
