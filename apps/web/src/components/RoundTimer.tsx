/** Smooth countdown bar that turns amber, then red and pulsing, as time runs out. */
export function RoundTimer({
  remainingMs,
  totalSeconds,
  right,
}: {
  remainingMs: number;
  totalSeconds: number;
  right?: React.ReactNode;
}) {
  const fraction = Math.max(0, Math.min(1, remainingMs / (totalSeconds * 1000)));
  const state = remainingMs < 5000 ? " low" : fraction < 0.5 ? " mid" : "";
  return (
    <div>
      <div className={`timer${state}`} aria-hidden>
        <div className="timer-fill" style={{ width: `${fraction * 100}%` }} />
      </div>
      <div className="timer-label" aria-live="polite">
        <span>{remainingMs <= 0 ? "Time's up!" : `${Math.ceil(remainingMs / 1000)}s`}</span>
        {right ? <span>{right}</span> : null}
      </div>
    </div>
  );
}
