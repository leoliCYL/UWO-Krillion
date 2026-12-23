import { APP_NAME } from "./config";
import { MISS_EMOJI, getTier, type TierId } from "./tiers";

/** Spoiler-free result text a player can paste into a group chat. */
export function shareText(key: string, results: (TierId | null)[], metres: number): string {
  const row = results.map((tier) => (tier ? getTier(tier).emoji : MISS_EMOJI)).join("");
  return `${APP_NAME} ${key}\n${row}\n🪿 ${metres}m up UC Tower`;
}
