import { getTier, type TierId } from "@goose/core";

export function TierChip({ tier, showPoints = true }: { tier: TierId; showPoints?: boolean }) {
  const t = getTier(tier);
  return (
    <span className={`chip ${t.id}`}>
      {t.label}
      {showPoints ? ` +${t.points} m` : ""}
    </span>
  );
}
