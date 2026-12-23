"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  altitudeZone,
  gameDayNumber,
  getTier,
  shareText,
  type PublicPrompt,
  type TierId,
} from "@goose/core";
import type { DailyResponse, GuessOutcome, GuessResponse, RevealTier } from "@/lib/api-types";
import { MuteButton } from "@/components/MuteButton";
import { SegmentTimer } from "@/components/SegmentTimer";
import { TierChip } from "@/components/TierChip";
import { sfx } from "@/game/audio";
import { GameScene, type GameSceneHandle } from "@/game/GameScene";
import { GooseScene } from "@/game/scene";

interface RoundRecord {
  /** Epoch ms when this round's timer runs out. Set when the round starts. */
  deadline?: number;
  outcome?: GuessOutcome;
  reveal?: RevealTier[];
}
type Progress = Record<string, RoundRecord>;

const storageKey = (day: string) => `goose:daily:${day}`;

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

function totalMetres(prompts: PublicPrompt[], progress: Progress): number {
  return prompts.reduce((sum, p) => sum + (progress[p.id]?.outcome?.points ?? 0), 0);
}

type Feedback = { tone: "warn" | "bad"; text: string } | null;
type Banner = { key: number; tier: TierId | null; gain: number } | null;

const ME = "me";

export function DailyGame() {
  const scene = useRef<GameSceneHandle>(null);
  const [daily, setDaily] = useState<DailyResponse | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [progress, setProgress] = useState<Progress>({});
  /** The round whose result panel is up (or about to be, once the climb lands). */
  const [showing, setShowing] = useState<string | null>(null);
  /** True while the goose is mid-climb: the result panel waits. */
  const [climbing, setClimbing] = useState(false);
  const [banner, setBanner] = useState<Banner>(null);
  const [input, setInput] = useState("");
  const [feedback, setFeedback] = useState<Feedback>(null);
  const [shakeKey, setShakeKey] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const timeoutSent = useRef(new Set<string>());
  const finalized = useRef(new Set<string>());
  const timers = useRef<number[]>([]);

  const later = useCallback((ms: number, fn: () => void) => {
    timers.current.push(window.setTimeout(fn, ms));
  }, []);
  useEffect(() => () => timers.current.forEach((t) => clearTimeout(t)), []);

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
        if (!cancelled) setLoadError("Couldn't load today's prompts. Check your connection.");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (daily) saveProgress(daily.day, progress);
  }, [daily, progress]);

  const prompts = useMemo(() => daily?.prompts ?? [], [daily]);
  const metres = totalMetres(prompts, progress);
  const currentIndex = prompts.findIndex((p) => !progress[p.id]?.outcome);
  const currentPrompt: PublicPrompt | undefined =
    currentIndex >= 0 ? prompts[currentIndex] : undefined;
  const deadline = currentPrompt && !showing ? progress[currentPrompt.id]?.deadline : undefined;

  const climbers = useMemo(() => [{ id: ME, heightM: metres, isYou: true }], [metres]);

  /** Lock in a finished round: climb, banner, then the result panel. */
  const finish = useCallback(
    (promptId: string, body: GuessResponse) => {
      finalized.current.add(promptId);
      const outcome = body.outcome;
      const gain = outcome.points;
      setInput("");
      setFeedback(null);
      setShowing(promptId);
      if (body.alreadyAnswered) {
        // Replay after a refresh: no fanfare, the goose is already up there.
        setProgress((prev) => ({
          ...prev,
          [promptId]: { ...prev[promptId], outcome, reveal: body.reveal },
        }));
        return;
      }
      setClimbing(true);
      if (outcome.kind === "correct") {
        const tier = outcome.answer.tier;
        // Climb first: the climbers prop then catches up without snapping the animation.
        const from = totalMetres(prompts, progress);
        scene.current?.climb(ME, from + gain, tier);
        const flight = GooseScene.climbDuration(gain);
        later(flight, () => setBanner({ key: Date.now(), tier, gain }));
        later(flight + 1500, () => setClimbing(false));
      } else {
        sfx.timeout();
        scene.current?.sad(ME, "honk...");
        setBanner({ key: Date.now(), tier: null, gain: 0 });
        later(1500, () => setClimbing(false));
      }
      setProgress((prev) => ({
        ...prev,
        [promptId]: { ...prev[promptId], outcome, reveal: body.reveal },
      }));
    },
    [later, prompts, progress],
  );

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
        if (finalized.current.has(promptId)) return; // a parallel request already finished it
        if (body.final) {
          finish(promptId, body);
          return;
        }
        switch (body.outcome.kind) {
          case "wrong":
            sfx.wrong();
            scene.current?.confused(ME, "?");
            setShakeKey((k) => k + 1);
            setFeedback({ tone: "bad", text: `"${text.trim()}" isn't on the list` });
            setInput("");
            break;
          case "ambiguous":
            sfx.wrong();
            scene.current?.confused(ME, "??");
            setShakeKey((k) => k + 1);
            setFeedback({ tone: "warn", text: "Close to more than one. Be specific!" });
            break;
          case "invalid":
            setFeedback({
              tone: "warn",
              text: body.outcome.reason === "empty" ? "Type an answer first" : "Too long!",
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
    [daily, finish],
  );

  // Round timer: tick, beep the last seconds, lock in a timeout when it runs out.
  const lastBeep = useRef<number | null>(null);
  useEffect(() => {
    if (deadline === undefined || !currentPrompt) return;
    const promptId = currentPrompt.id;
    const tick = () => {
      const t = Date.now();
      setNow(t);
      const secondsLeft = Math.ceil((deadline - t) / 1000);
      if (secondsLeft <= 5 && secondsLeft > 0 && lastBeep.current !== secondsLeft) {
        lastBeep.current = secondsLeft;
        sfx.tick();
      }
      if (t >= deadline && !timeoutSent.current.has(promptId)) {
        timeoutSent.current.add(promptId);
        void submit(promptId, "", true);
      }
    };
    tick();
    const timer = setInterval(tick, 100);
    return () => clearInterval(timer);
  }, [deadline, currentPrompt, submit]);

  const startRound = useCallback(() => {
    if (!daily || !currentPrompt) return;
    sfx.start();
    const startedAt = Date.now();
    lastBeep.current = null;
    setNow(startedAt);
    setFeedback(null);
    setInput("");
    setProgress((prev) => ({
      ...prev,
      [currentPrompt.id]: { deadline: startedAt + daily.roundSeconds * 1000 },
    }));
  }, [daily, currentPrompt]);

  const done = daily !== null && prompts.length > 0 && !currentPrompt && !showing;

  // Celebrate at the summit report.
  useEffect(() => {
    if (done) later(300, () => scene.current?.cheer(ME, metres >= 250 ? "TOP!" : "honk!"));
  }, [done, later, metres]);

  let body: React.ReactNode;
  if (loadError) {
    body = (
      <div className="dock">
        <div className="panel stack">
          <p className="prompt">{loadError}</p>
          <Link href="/" className="btn block">
            Back
          </Link>
        </div>
      </div>
    );
  } else if (!daily) {
    body = (
      <div className="dock">
        <div className="panel">
          <p className="prompt press-start">Loading…</p>
        </div>
      </div>
    );
  } else if (prompts.length === 0) {
    body = (
      <div className="dock">
        <div className="panel">
          <p className="prompt">No prompts today. Check back soon.</p>
        </div>
      </div>
    );
  } else if (showing) {
    const index = prompts.findIndex((p) => p.id === showing);
    const record = progress[showing];
    const prompt = prompts[index];
    body =
      !climbing && prompt && record?.outcome ? (
        <div className="dock">
          <RoundResult
            prompt={prompt}
            outcome={record.outcome}
            reveal={record.reveal ?? []}
            nextLabel={currentIndex === -1 ? "Summit report" : "Next prompt ▶"}
            onNext={() => {
              sfx.click();
              setShowing(null);
            }}
          />
        </div>
      ) : null;
  } else if (!currentPrompt) {
    body = (
      <div className="center-stage">
        <Summary day={daily.day} prompts={prompts} progress={progress} metres={metres} />
      </div>
    );
  } else if (deadline === undefined) {
    body = (
      <div className="dock">
        <div className="panel dark stack slide-up" key={`ready-${currentPrompt.id}`}>
          <span className="eyebrow">
            Prompt {currentIndex + 1} of {prompts.length} · {currentPrompt.category}
          </span>
          <p style={{ margin: 0, fontSize: 22 }}>
            {daily.roundSeconds} seconds. Wrong guesses only cost time. Your first correct answer
            locks in. Go niche to fly high!
          </p>
          <button className="btn big block" onClick={startRound} autoFocus>
            <span className="press-start">▶</span> Start
          </button>
        </div>
      </div>
    );
  } else {
    const remainingMs = Math.max(0, deadline - now);
    const timeUp = remainingMs === 0;
    body = (
      <div className="dock">
        <div
          className={`panel stack ${shakeKey ? "shake" : "slide-up"}`}
          key={`play-${currentPrompt.id}-${shakeKey}`}
        >
          <span className="eyebrow">
            Prompt {currentIndex + 1} of {prompts.length} · {currentPrompt.category}
          </span>
          <p className="prompt" style={{ margin: 0 }}>
            {currentPrompt.prompt}
          </p>
          <SegmentTimer
            remainingMs={remainingMs}
            totalSeconds={daily.roundSeconds}
            right={`${currentPrompt.answerCount} answers`}
          />
          <form
            className="answer-row"
            onSubmit={(event) => {
              event.preventDefault();
              if (!input.trim() || submitting || timeUp) return;
              sfx.honk();
              void submit(currentPrompt.id, input, false);
            }}
          >
            <label htmlFor="answer" className="sr-only">
              Your answer
            </label>
            <input
              id="answer"
              className="pixel-input"
              value={input}
              onChange={(event) => setInput(event.target.value)}
              placeholder="type an answer…"
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="off"
              spellCheck={false}
              maxLength={80}
              autoFocus
              disabled={timeUp}
            />
            <button
              className="btn honk"
              type="submit"
              disabled={!input.trim() || submitting || timeUp}
            >
              Honk!
            </button>
          </form>
          <p className={`feedback ${feedback?.tone ?? ""}`} role="status" style={{ margin: 0 }}>
            {feedback?.text ?? ""}
          </p>
        </div>
      </div>
    );
  }

  const panelUp = !done;
  return (
    <div className="screen">
      <GameScene
        ref={scene}
        climbers={climbers}
        groundFraction={panelUp ? 0.5 : 0.12}
        focusFraction={panelUp ? 0.66 : 0.5}
      />
      <div className="screen-ui">
        <Hud
          prompts={prompts}
          progress={progress}
          currentId={showing ?? currentPrompt?.id}
          metres={metres}
          day={daily?.day}
        />
        {body}
      </div>
      {banner ? <TierBanner key={banner.key} tier={banner.tier} gain={banner.gain} /> : null}
    </div>
  );
}

function Hud(props: {
  prompts: PublicPrompt[];
  progress: Progress;
  currentId: string | undefined;
  metres: number;
  day: string | undefined;
}) {
  const { prompts, progress, currentId, metres, day } = props;
  const [bump, setBump] = useState(0);
  const [shown, setShown] = useState(metres);
  // Count the altimeter up so the number climbs with the goose.
  useEffect(() => {
    if (metres === shown) return;
    const step = Math.max(1, Math.ceil(Math.abs(metres - shown) / 20));
    const timer = setTimeout(() => {
      const next = metres > shown ? Math.min(metres, shown + step) : metres;
      setShown(next);
      if (next === metres) setBump((b) => b + 1);
    }, 45);
    return () => clearTimeout(timer);
  }, [metres, shown]);

  return (
    <div className="hud">
      <div className="hud-row">
        <Link href="/" className="hud-box icon-btn" aria-label="Back to title" title="Home">
          ◀
        </Link>
        <div className="hud-box">
          {day ? `DAY ${gameDayNumber(day)}` : "GOOSE CLIMB"}
          <div className="pips" aria-hidden>
            {prompts.map((p) => {
              const outcome = progress[p.id]?.outcome;
              const cls =
                outcome?.kind === "correct"
                  ? outcome.answer.tier
                  : outcome
                    ? "miss"
                    : p.id === currentId
                      ? "now"
                      : "";
              return <span key={p.id} className={`pip ${cls}`} />;
            })}
          </div>
        </div>
      </div>
      <div className="hud-row">
        <div className="hud-box hud-altitude" aria-label={`${metres} metres up`}>
          ALTITUDE
          <span key={bump} className={`metres${bump ? " bump" : ""}`}>
            {shown}m
          </span>
          <span className="hud-zone">{altitudeZone(shown)}</span>
        </div>
        <MuteButton />
      </div>
    </div>
  );
}

function TierBanner({ tier, gain }: { tier: TierId | null; gain: number }) {
  if (!tier) {
    return (
      <div className="banner-layer" role="status">
        <div className="tier-banner timeout">
          <span className="label">TIME&apos;S UP!</span>
          <span className="gain">+0m</span>
        </div>
      </div>
    );
  }
  const t = getTier(tier);
  return (
    <div className="banner-layer" role="status">
      <div className="tier-banner">
        <span className="label" style={{ color: t.color }}>
          {t.label.toUpperCase()}!
        </span>
        <span className="gain">+{gain}m</span>
      </div>
    </div>
  );
}

function RoundResult(props: {
  prompt: PublicPrompt;
  outcome: GuessOutcome;
  reveal: RevealTier[];
  nextLabel: string;
  onNext: () => void;
}) {
  const { prompt, outcome, reveal, nextLabel, onNext } = props;
  return (
    <div className="panel stack slide-up">
      <span className="eyebrow">{prompt.prompt}</span>
      {outcome.kind === "correct" ? (
        <div>
          <div className="row">
            <span className="result-answer">{outcome.answer.display}</span>
            <TierChip tier={outcome.answer.tier} />
          </div>
          <p style={{ margin: 0, fontSize: 20 }}>
            {getTier(outcome.answer.tier).description}
            {outcome.fuzzy ? " (We fixed your spelling.)" : ""}
          </p>
        </div>
      ) : (
        <p className="result-answer" style={{ margin: 0 }}>
          Time&apos;s up. The goose stays put.
        </p>
      )}
      <Reveal reveal={reveal} answerCount={prompt.answerCount} />
      <button className="btn block" onClick={onNext} autoFocus>
        {nextLabel}
      </button>
    </div>
  );
}

function Reveal({ reveal, answerCount }: { reveal: RevealTier[]; answerCount: number }) {
  const rarestFirst = [...reveal].reverse().filter((r) => r.count > 0);
  if (rarestFirst.length === 0) return null;
  return (
    <div>
      <span className="eyebrow">You could have said · {answerCount} answers in all</span>
      <div className="reveal">
        {rarestFirst.map((row) => (
          <div key={row.tier} className="reveal-row">
            <TierChip tier={row.tier} showPoints={false} />
            <span>
              {row.examples.join(", ")}
              {row.count > row.examples.length ? ` +${row.count - row.examples.length} more` : ""}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

function Summary(props: {
  day: string;
  prompts: PublicPrompt[];
  progress: Progress;
  metres: number;
}) {
  const { day, prompts, progress, metres } = props;
  const [copied, setCopied] = useState(false);
  const tiers: (TierId | null)[] = prompts.map((p) => {
    const outcome = progress[p.id]?.outcome;
    return outcome?.kind === "correct" ? outcome.answer.tier : null;
  });
  const text = shareText(day, tiers, metres);

  return (
    <div className="panel dark stack summit slide-up">
      <span className="eyebrow">Summit report · Day {gameDayNumber(day)}</span>
      <div>
        <span className="big-metres">{metres}m</span>
        <span className="hud-zone" style={{ fontSize: 10 }}>
          {altitudeZone(metres)}
        </span>
      </div>
      <div className="emoji-row" aria-label="Result by prompt">
        {text.split("\n")[1]}
      </div>
      <ul className="list">
        {prompts.map((p) => {
          const outcome = progress[p.id]?.outcome;
          return (
            <li key={p.id}>
              <span>
                <span className="muted" style={{ display: "block", fontSize: 16 }}>
                  {p.prompt}
                </span>
                {outcome?.kind === "correct" ? outcome.answer.display : "Time's up"}
              </span>
              {outcome?.kind === "correct" ? (
                <TierChip tier={outcome.answer.tier} />
              ) : (
                <span className="chip">+0m</span>
              )}
            </li>
          );
        })}
      </ul>
      <button
        className="btn big block"
        onClick={async () => {
          sfx.honk();
          try {
            await navigator.clipboard.writeText(text);
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
          } catch {
            setCopied(false);
          }
        }}
      >
        {copied ? "Copied!" : "Share your climb"}
      </button>
      <Link href="/chase" className="btn purple block">
        Race friends in Goose Chase
      </Link>
      <p className="fine-print" style={{ margin: 0 }}>
        New prompts at midnight, Toronto time.
      </p>
    </div>
  );
}
