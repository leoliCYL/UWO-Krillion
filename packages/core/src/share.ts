import { APP_NAME } from "./config";
import { gameDayNumber, isDailyKey } from "./daily";
import { MISS_EMOJI, getTier, type TierId } from "./tiers";

/** Spoiler-free result text a player can paste into a group chat. */
export function shareText(key: string, results: (TierId | null)[], metres: number): string {
  const row = results.map((tier) => (tier ? getTier(tier).emoji : MISS_EMOJI)).join("");
  const label = isDailyKey(key) ? `Day ${gameDayNumber(key)}` : key;
  const where = metres > 250 ? "above UC Tower" : "up UC Tower";
  return `${APP_NAME} ${label}\n${row}\n🪿 ${metres}m ${where}`;
}
