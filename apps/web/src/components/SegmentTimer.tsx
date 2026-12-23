/** A chunky segmented countdown bar: one segment per second. */
export function SegmentTimer({
  remainingMs,
  totalSeconds,
  right,
}: {
  remainingMs: number;
  totalSeconds: number;
  right?: React.ReactNode;
}) {
  const lit = Math.ceil((remainingMs / (totalSeconds * 1000)) * totalSeconds);
  const timeUp = remainingMs <= 0;
  return (
    <div>
      <div
        className={`timer${remainingMs < 5000 ? " low" : ""}`}
        style={{ gridTemplateColumns: `repeat(${totalSeconds}, 1fr)` }}
        aria-hidden
      >
        {Array.from({ length: totalSeconds }, (_, i) => (
          <span key={i} className={i < lit ? "" : "off"} />
        ))}
      </div>
      <div className="timer-label" aria-live="polite">
        <span>{timeUp ? "TIME'S UP!" : `${Math.ceil(remainingMs / 1000)}s`}</span>
        {right ? <span>{right}</span> : null}
      </div>
    </div>
  );
}
