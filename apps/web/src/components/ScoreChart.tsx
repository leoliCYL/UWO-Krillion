import type { StatsResponse } from "@/lib/api-types";

/** Bar chart of today's finished climbs, with your bar in gold and the average marked. */
export function ScoreChart({ stats }: { stats: StatsResponse }) {
  const W = 320;
  const H = 150;
  const pad = { top: 22, bottom: 22, left: 4, right: 4 };
  const bins = stats.bins;
  const max = Math.max(1, ...bins.map((b) => b.count));
  const span = bins.length ? bins[bins.length - 1]!.to : 1;
  const bw = (W - pad.left - pad.right) / Math.max(1, bins.length);
  const xFor = (m: number) => pad.left + (m / span) * (W - pad.left - pad.right);
  const yours = stats.you
    ? bins.findIndex((b) => stats.you!.score >= b.from && stats.you!.score < b.to)
    : -1;
  const avgX = xFor(stats.average);
  const label = (from: number) => (from >= 1000 ? `${from / 1000}k` : String(from));

  return (
    <svg
      className="chart"
      viewBox={`0 0 ${W} ${H}`}
      role="img"
      aria-label={`Score distribution of ${stats.players} climbers today`}
    >
      {bins.map((b, i) => {
        const h = ((H - pad.top - pad.bottom) * b.count) / max;
        return (
          <rect
            key={b.from}
            className={`bar${i === yours ? " yours" : ""}`}
            x={pad.left + i * bw + 2}
            y={H - pad.bottom - Math.max(h, b.count ? 3 : 1)}
            width={bw - 4}
            height={Math.max(h, b.count ? 3 : 1)}
            rx={4}
            style={{ animationDelay: `${i * 40}ms` }}
          >
            <title>{`${b.from}–${b.to - 1} m: ${b.count} ${b.count === 1 ? "goose" : "geese"}`}</title>
          </rect>
        );
      })}
      {bins.map((b, i) =>
        i % 2 === 0 ? (
          <text
            key={`l${b.from}`}
            className="axis"
            x={pad.left + i * bw + bw / 2}
            y={H - 6}
            textAnchor="middle"
          >
            {label(b.from)}
          </text>
        ) : null,
      )}
      {stats.players > 0 ? (
        <g>
          <line className="avg-line" x1={avgX} x2={avgX} y1={pad.top - 4} y2={H - pad.bottom} />
          <text
            className="avg-label"
            x={avgX}
            y={pad.top - 8}
            textAnchor={avgX > W * 0.7 ? "end" : "middle"}
          >
            avg {stats.average} m
          </text>
        </g>
      ) : null}
      {yours >= 0 ? (
        <text
          className="you-label"
          x={pad.left + yours * bw + bw / 2}
          y={H - pad.bottom - ((H - pad.top - pad.bottom) * bins[yours]!.count) / max - 6}
          textAnchor="middle"
        >
          you
        </text>
      ) : null}
    </svg>
  );
}
