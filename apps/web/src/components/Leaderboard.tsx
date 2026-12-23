import type { LeaderboardEntry } from "@/lib/api-types";

const MEDALS = ["🥇", "🥈", "🥉"];

export function LeaderboardList({
  entries,
  you,
  empty = "No climbers yet. Be the first!",
  showDays = false,
}: {
  entries: LeaderboardEntry[];
  you?: LeaderboardEntry | null;
  empty?: string;
  showDays?: boolean;
}) {
  if (entries.length === 0)
    return (
      <p className="muted" style={{ margin: 0, textAlign: "center" }}>
        {empty}
      </p>
    );
  const youListed = entries.some((e) => e.isYou);
  const rows = you && !youListed ? [...entries, you] : entries;
  return (
    <ol className="list">
      {rows.map((e, i) => (
        <li key={`${e.rank}-${e.name}-${i}`} className={`board-row${e.isYou ? " you" : ""}`}>
          <span className="rank">{e.rank <= 3 ? MEDALS[e.rank - 1] : `#${e.rank}`}</span>
          <span className="board-name">
            {e.name}
            {e.isYou ? " (you)" : ""}
            {showDays && e.days ? (
              <small>
                {e.days} {e.days === 1 ? "day" : "days"}
              </small>
            ) : null}
          </span>
          <span className="metres-tag">{e.score} m</span>
        </li>
      ))}
    </ol>
  );
}
