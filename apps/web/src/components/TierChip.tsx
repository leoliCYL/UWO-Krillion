import { getTier, type TierId } from "@darkhorse/core";

export function TierChip({ tier }: { tier: TierId }) {
  const t = getTier(tier);
  return (
    <span className={`tier-chip tier-${t.id}`}>
      {t.label} · {t.points}
    </span>
  );
}
