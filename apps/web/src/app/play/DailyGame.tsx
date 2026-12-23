"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { getTier, shareText, type PublicPrompt, type TierId } from "@darkhorse/core";
import type { DailyResponse, GuessOutcome, GuessResponse, RevealTier } from "@/lib/api-types";
import { TierChip } from "@/components/TierChip";

interface RoundRecord {
  /** Epoch ms when this round's timer runs out. Set when the round starts. */
  deadline?: number;
  outcome?: GuessOutcome;
  reveal?: RevealTier[];
}
type Progress = Record<string, RoundRecord>;

const storageKey = (day: string) => `darkhorse:daily:${day}`;

function loadProgress(day: string): Progress {
  try {
    const raw = localStorage.getItem(storageKey(day));
    return raw ? (JSON.parse(raw) as Progress) : {};
  } catch {
    return {};
  }
}

function saveProgress(day: string, progress: Progress) {
  try {
    localStorage.setItem(storageKey(day), JSON.stringify(progress));
  } catch {
    // Private mode or full storage: the game still works, it just won't survive a refresh.
  }
}

type Feedback = { tone: "warn" | "bad"; text: string } | null;

export function DailyGame() {
  const [daily, setDaily] = useState<DailyResponse | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [progress, setProgress] = useState<Progress>({});
  const [showing, setShowing] = useState<string | null>(null);
  const [input, setInput] = useState("");
  const [feedback, setFeedback] = useState<Feedback>(null);
  const [submitting, setSubmitting] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const timeoutSent = useRef(new Set<string>());
  const finalized = useRef(new Set<string>());

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/api/daily", { cache: "no-store" });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = (await res.json()) as DailyResponse;
        if (cancelled) return;
        const saved = loadProgress(data.day);
        for (const [id, record] of Object.entries(saved)) {
          if (record.outcome) finalized.current.add(id);
        }
        setProgress(saved);
        setDaily(data);
      } catch {
        if (!cancelled)
          setLoadError("Couldn't load today's prompts. Check your connection and refresh.");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (daily) saveProgress(daily.day, progress);
  }, [daily, progress]);

  const prompts = daily?.prompts ?? [];
  const currentIndex = prompts.findIndex((p) => !progress[p.id]?.outcome);
  const currentPrompt: PublicPrompt | undefined =
    currentIndex >= 0 ? prompts[currentIndex] : undefined;
  const deadline = currentPrompt && !showing ? progress[currentPrompt.id]?.deadline : undefined;

  const submit = useCallback(
    async (promptId: string, text: string, timeout: boolean) => {
      if (!daily || finalized.current.has(promptId)) return;
      setSubmitting(true);
      try {
        const res = await fetch("/api/guess", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ day: daily.day, promptId, input: text, timeout }),
        });
        const data: unknown = await res.json();
        if (!res.ok) {
          const message = (data as { error?: string }).error ?? "Something went wrong.";
          setFeedback({ tone: "bad", text: message });
          if (timeout) timeoutSent.current.delete(promptId);
          return;
        }
        const body = data as GuessResponse;
        if (finalized.current.has(promptId)) return; // a parallel request already finished this round
        if (body.final) {
          finalized.current.add(promptId);
          setProgress((prev) => ({
            ...prev,
            [promptId]: { ...prev[promptId], outcome: body.outcome, reveal: body.reveal },
          }));
          setShowing(promptId);
          setInput("");
          setFeedback(null);
          return;
        }
        switch (body.outcome.kind) {
          case "wrong":
            setFeedback({ tone: "bad", text: `“${text.trim()}” isn't on the list. Keep going!` });
            setInput("");
            break;
          case "ambiguous":
            setFeedback({
              tone: "warn",
              text: "That's close to more than one answer. Be more specific.",
            });
            break;
          case "invalid":
            setFeedback({
              tone: "warn",
              text:
                body.outcome.reason === "empty"
                  ? "Type an answer first."
                  : "That answer is too long.",
            });
            break;
          default:
            break;
        }
      } catch {
        setFeedback({ tone: "bad", text: "Network error. Try again." });
        if (timeout) timeoutSent.current.delete(promptId);
      } finally {
        setSubmitting(false);
      }
    },
    [daily],
  );

  // Round timer: tick, and lock in a timeout when it runs out.
  useEffect(() => {
    if (deadline === undefined || !currentPrompt) return;
    const promptId = currentPrompt.id;
    const tick = () => {
      const t = Date.now();
      setNow(t);
      if (t >= deadline && !timeoutSent.current.has(promptId)) {
        timeoutSent.current.add(promptId);
        void submit(promptId, "", true);
      }
    };
    tick();
    const timer = setInterval(tick, 100);
    return () => clearInterval(timer);
  }, [deadline, currentPrompt, submit]);

  if (loadError) return <div className="card">{loadError}</div>;
  if (!daily) return <div className="card muted">Loading today&apos;s prompts…</div>;
  if (prompts.length === 0) return <div className="card">No prompts today. Check back soon.</div>;

  const total = prompts.length;

  if (showing) {
    const index = prompts.findIndex((p) => p.id === showing);
    const record = progress[showing];
    const prompt = prompts[index];
    if (prompt && record?.outcome) {
      const isLast = index === total - 1 || currentIndex === -1;
      return (
        <RoundResult
          prompt={prompt}
          index={index}
          total={total}
          outcome={record.outcome}
          reveal={record.reveal ?? []}
          nextLabel={isLast ? "See your results" : "Next prompt"}
          onNext={() => setShowing(null)}
        />
      );
    }
  }

  if (!currentPrompt) return <Summary day={daily.day} prompts={prompts} progress={progress} />;

  if (deadline === undefined) {
    return (
      <div className="card stack">
        <span className="eyebrow">
          Prompt {currentIndex + 1} of {total} · {currentPrompt.category}
        </span>
        <p className="muted" style={{ margin: 0 }}>
          You&apos;ll have {daily.roundSeconds} seconds. Wrong guesses only cost time. Your first
          correct answer locks in.
        </p>
        <button
          className="btn block"
          onClick={() => {
            const startedAt = Date.now();
            setNow(startedAt);
            setFeedback(null);
            setInput("");
            setProgress((prev) => ({
              ...prev,
              [currentPrompt.id]: { deadline: startedAt + daily.roundSeconds * 1000 },
            }));
          }}
        >
          Start prompt {currentIndex + 1}
        </button>
      </div>
    );
  }

  const remainingMs = Math.max(0, deadline - now);
  const fraction = remainingMs / (daily.roundSeconds * 1000);
  const timeUp = remainingMs === 0;

  return (
    <div className="card stack">
      <span className="eyebrow">
        Prompt {currentIndex + 1} of {total} · {currentPrompt.category}
      </span>
      <p className="prompt">{currentPrompt.prompt}</p>
      <div className={`timer${fraction < 0.25 ? " low" : ""}`} aria-hidden>
        <div style={{ width: `${fraction * 100}%` }} />
      </div>
      <span className="muted" aria-live="polite">
        {timeUp ? "Time's up!" : `${Math.ceil(remainingMs / 1000)}s left`}
      </span>
      <form
        className="stack"
        onSubmit={(event) => {
          event.preventDefault();
          if (!input.trim() || submitting || timeUp) return;
          void submit(currentPrompt.id, input, false);
        }}
      >
        <label htmlFor="answer" className="sr-only">
          Your answer
        </label>
        <input
          id="answer"
          className="input"
          value={input}
          onChange={(event) => setInput(event.target.value)}
          placeholder="Type an answer…"
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="off"
          spellCheck={false}
          maxLength={80}
          autoFocus
          disabled={timeUp}
        />
        <button
          className="btn block"
          type="submit"
          disabled={!input.trim() || submitting || timeUp}
        >
          Submit
        </button>
      </form>
      <p className={`feedback ${feedback?.tone ?? ""}`} role="status">
        {feedback?.text ?? ""}
      </p>
    </div>
  );
}

function RoundResult(props: {
  prompt: PublicPrompt;
  index: number;
  total: number;
  outcome: GuessOutcome;
  reveal: RevealTier[];
  nextLabel: string;
  onNext: () => void;
}) {
  const { prompt, index, total, outcome, reveal, nextLabel, onNext } = props;
  return (
    <div className="card stack">
      <span className="eyebrow">
        Prompt {index + 1} of {total}
      </span>
      <p className="prompt">{prompt.prompt}</p>
      {outcome.kind === "correct" ? (
        <div>
          <p className="result-big" style={{ marginBottom: 8 }}>
            {outcome.answer.display}
          </p>
          <div className="row">
            <TierChip tier={outcome.answer.tier} />
            <span className="points">+{outcome.points}</span>
          </div>
          <p className="muted">
            {getTier(outcome.answer.tier).description}
            {outcome.fuzzy ? " (We fixed your spelling.)" : ""}
          </p>
        </div>
      ) : (
        <p className="result-big">Time&apos;s up. No points this round.</p>
      )}
      <Reveal reveal={reveal} answerCount={prompt.answerCount} />
      <button className="btn block" onClick={onNext} autoFocus>
        {nextLabel}
      </button>
    </div>
  );
}

function Reveal({ reveal, answerCount }: { reveal: RevealTier[]; answerCount: number }) {
  if (reveal.length === 0) return null;
  const rarestFirst = [...reveal].reverse().filter((r) => r.count > 0);
  return (
    <div>
      <h2 style={{ marginTop: 8 }}>Some answers you could have given</h2>
      <p className="muted" style={{ marginTop: 0 }}>
        {answerCount} accepted answers in all.
      </p>
      {rarestFirst.map((row) => (
        <div key={row.tier} className="reveal-row">
          <div>
            <TierChip tier={row.tier} />
          </div>
          <span>
            {row.examples.join(", ")}
            {row.count > row.examples.length ? `, and ${row.count - row.examples.length} more` : ""}
          </span>
        </div>
      ))}
    </div>
  );
}

function Summary({
  day,
  prompts,
  progress,
}: {
  day: string;
  prompts: PublicPrompt[];
  progress: Progress;
}) {
  const [copied, setCopied] = useState(false);
  const tiers: (TierId | null)[] = prompts.map((p) => {
    const outcome = progress[p.id]?.outcome;
    return outcome?.kind === "correct" ? outcome.answer.tier : null;
  });
  const score = prompts.reduce((sum, p) => sum + (progress[p.id]?.outcome?.points ?? 0), 0);
  const text = shareText(day, tiers, score);

  return (
    <div className="stack">
      <div className="card stack">
        <div className="score-hero">
          <span className="eyebrow">Today&apos;s score · {day}</span>
          <span className="points">{score}</span>
        </div>
        <div className="emoji-row" aria-label="Result by prompt">
          {text.split("\n")[1]}
        </div>
        <button
          className="btn block"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(text);
              setCopied(true);
              setTimeout(() => setCopied(false), 2000);
            } catch {
              setCopied(false);
            }
          }}
        >
          {copied ? "Copied!" : "Copy result to share"}
        </button>
        <p className="muted" style={{ textAlign: "center", margin: 0 }}>
          New prompts at midnight, Toronto time.
        </p>
      </div>
      <ul className="list">
        {prompts.map((p) => {
          const outcome = progress[p.id]?.outcome;
          return (
            <li key={p.id}>
              <span>
                <span className="muted" style={{ display: "block", fontSize: "0.85rem" }}>
                  {p.prompt}
                </span>
                {outcome?.kind === "correct" ? outcome.answer.display : "Time's up"}
              </span>
              {outcome?.kind === "correct" ? (
                <TierChip tier={outcome.answer.tier} />
              ) : (
                <span className="pill">0</span>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
