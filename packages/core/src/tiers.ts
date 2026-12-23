/**
 * Rarity tiers. A tier is decided by the share of players expected to give
 * (or who actually gave) an answer: the smaller the share, the more points.
 */
export const TIER_IDS = ["herd", "trotter", "canter", "galloper", "darkhorse"] as const;
export type TierId = (typeof TIER_IDS)[number];

export interface Tier {
  id: TierId;
  label: string;
  points: number;
  /** Answers whose share of guesses is at least this value fall in this tier (or a more common one). */
  minShare: number;
  /** Midpoint share, used as the prior when recalibrating from play data. */
  typicalShare: number;
  emoji: string;
  description: string;
}

export const TIERS: readonly Tier[] = [
  {
    id: "herd",
    label: "Herd",
    points: 10,
    minShare: 0.15,
    typicalShare: 0.25,
    emoji: "🟫",
    description: "Everyone and their roommate said this.",
  },
  {
    id: "trotter",
    label: "Trotter",
    points: 25,
    minShare: 0.06,
    typicalShare: 0.1,
    emoji: "🟩",
    description: "A solid, common answer.",
  },
  {
    id: "canter",
    label: "Canter",
    points: 50,
    minShare: 0.02,
    typicalShare: 0.035,
    emoji: "🟦",
    description: "You know your way around campus.",
  },
  {
    id: "galloper",
    label: "Galloper",
    points: 75,
    minShare: 0.005,
    typicalShare: 0.01,
    emoji: "🟪",
    description: "Few players thought of this one.",
  },
  {
    id: "darkhorse",
    label: "Dark Horse",
    points: 100,
    minShare: 0,
    typicalShare: 0.002,
    emoji: "⬛",
    description: "Almost nobody says this. Legendary.",
  },
] as const;

export const MISS_EMOJI = "❌";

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
  return "darkhorse";
}
