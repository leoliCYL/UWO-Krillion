"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  altitudeZone,
  gameDayNumber,
  getTier,
  isTierId,
  pointsFor,
  shareText,
  type PublicPrompt,
  type TierId,
} from "@goose/core";
import type {
  DailyResponse,
  GuessOutcome,
  GuessResponse,
  LeaderboardResponse,
  RevealTier,
  RoundResponse,
  StatsResponse,
} from "@/lib/api-types";
import { LeaderboardList } from "@/components/Leaderboard";
import { MuteButton } from "@/components/MuteButton";
import { NameForm } from "@/components/NameForm";
import { RoundTimer } from "@/components/RoundTimer";
import { ScoreChart } from "@/components/ScoreChart";
import { TierChip } from "@/components/TierChip";
import { ToastLayer, useToasts } from "@/components/Toasts";
import { sfx } from "@/game/audio";
import { GameScene, type GameSceneHandle } from "@/game/GameScene";
import { GooseScene, type MarkerInput } from "@/game/scene";
import { fetchServerName } from "@/lib/player-name";

interface RoundRecord {
  /** Epoch ms when this round's timer runs out. Set when the round starts. */
  deadline?: number;
  outcome?: GuessOutcome;
  reveal?: RevealTier[];
  share?: GuessResponse["share"];
}
type Progress = Record<string, RoundRecord>;

const storageKey = (day: string) => `goose:daily:${day}`;

/** A saved outcome from an older build (old tier names or points) is dropped, not trusted. */
function validOutcome(outcome: GuessOutcome | undefined): boolean {
  if (!outcome) return true;
  if (outcome.kind === "timeout") return outcome.points === 0;
  if (outcome.kind !== "correct") return false;
  const tier: unknown = outcome.answer?.tier;
  return isTierId(tier) && outcome.points === pointsFor(tier);
}

function loadProgress(day: string): Progress {
  try {
    const raw = localStorage.getItem(storageKey(day));
    const saved = raw ? (JSON.parse(raw) as Progress) : {};
    const clean: Progress = {};
    for (const [id, record] of Object.entries(saved)) {
      // The server still has the real result: replaying the round fetches it back.
      if (record && validOutcome(record.outcome)) clean[id] = record;
    }
    return clean;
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

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url, { cache: "no-store" });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as T;
}

/** Open a round on the server; its clock decides when time is up. Returns ms left. */
async function openRound(day: string, promptId: string): Promise<number> {
  const res = await fetch("/api/round", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ day, promptId }),
  });
  const body = (await res.json()) as RoundResponse | { error: string };
  if (!res.ok || !("remainingMs" in body))
    throw new Error("error" in body ? body.error : "Couldn't start the round.");
  return body.remainingMs;
}

type Feedback = { tone: "warn" | "bad"; text: string } | null;
type Banner = { key: number; tier: TierId | null; gain: number } | null;

const ME = "me";

export function DailyGame() {
  const scene = useRef<GameSceneHandle>(null);
  const [daily, setDaily] = useState<DailyResponse | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  /** undefined while loading, null when this goose has no name yet. */
  const [name, setName] = useState<string | null | undefined>(undefined);
  const [progress, setProgress] = useState<Progress>({});
  const [markers, setMarkers] = useState<MarkerInput[]>([]);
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
  const [toasts, toast] = useToasts();
  const timeoutSent = useRef(new Set<string>());
  const finalized = useRef(new Set<string>());
  const timers = useRef<number[]>([]);

  const later = useCallback((ms: number, fn: () => void) => {
    timers.current.push(window.setTimeout(fn, ms));
  }, []);
  useEffect(() => {
    const list = timers.current;
    return () => list.forEach((t) => clearTimeout(t));
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [data, serverName] = await Promise.all([
          getJson<DailyResponse>("/api/daily"),
          fetchServerName(),
        ]);
        if (cancelled) return;
        const saved = loadProgress(data.day);
        for (const [id, record] of Object.entries(saved)) {
          if (record.outcome) finalized.current.add(id);
        }
        setProgress(saved);
        setDaily(data);
        setName(serverName);
      } catch {
        if (!cancelled) setLoadError("Couldn't load today's prompts. Check your connection.");
      }
    })();
    // Rivals on the tower: today's leaders and the average climb.
    Promise.all([
      getJson<LeaderboardResponse>("/api/leaderboard?scope=today"),
      getJson<StatsResponse>("/api/stats"),
    ])
      .then(([board, stats]) => {
        if (cancelled) return;
        const list: MarkerInput[] = board.entries
          .filter((e) => !e.isYou && e.score > 0)
          .slice(0, 3)
          .map((e) => ({
            id: `leader-${e.rank}`,
            label: `${e.name} · ${e.score} m`,
            heightM: e.score,
            kind: "leader",
            rank: e.rank,
          }));
        if (stats.players >= 2 && stats.average > 0)
          list.push({
            id: "average",
            label: `Average · ${stats.average} m`,
            heightM: stats.average,
            kind: "average",
          });
        setMarkers(list);
      })
      .catch(() => {
        // Markers are decoration: the climb works without them.
      });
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

  const climbers = useMemo(
    () => [{ id: ME, name: name ?? undefined, heightM: metres, isYou: true }],
    [metres, name],
  );

  // Announce new altitude zones once the goose arrives in them.
  const lastZone = useRef<string | null>(null);
  useEffect(() => {
    if (!daily) return;
    const zone = altitudeZone(metres);
    if (lastZone.current !== null && zone !== lastZone.current && metres > 0) {
      later(1200, () => toast(`📍 ${zone}`));
    }
    lastZone.current = zone;
  }, [daily, metres, later, toast]);

  /** Lock in a finished round: climb, banner, then the result panel. */
  const finish = useCallback(
    (promptId: string, body: GuessResponse) => {
      finalized.current.add(promptId);
      const outcome = body.outcome;
      setInput("");
      setFeedback(null);
      setShowing(promptId);
      const record = () =>
        setProgress((prev) => ({
          ...prev,
          [promptId]: { ...prev[promptId], outcome, reveal: body.reveal, share: body.share },
        }));
      if (body.alreadyAnswered) {
        // Replay after a refresh: no fanfare, the goose is already up there.
        record();
        return;
      }
      setClimbing(true);
      if (outcome.kind === "correct") {
        const tier = outcome.answer.tier;
        const gain = outcome.points;
        // Climb first: the climbers prop then catches up without snapping the animation.
        scene.current?.climb(ME, totalMetres(prompts, progress) + gain, tier);
        const flight = GooseScene.climbDuration(gain);
        later(flight, () => setBanner({ key: Date.now(), tier, gain }));
        later(flight + 1700, () => setClimbing(false));
      } else {
        sfx.timeout();
        scene.current?.sad(ME, "honk…");
        setBanner({ key: Date.now(), tier: null, gain: 0 });
        later(1600, () => setClimbing(false));
      }
      record();
    },
    [later, prompts, progress],
  );

  const submit = useCallback(
    async (promptId: string, text: string, timeout: boolean) => {
      if (!daily || finalized.current.has(promptId)) return;
      setSubmitting(true);
      try {
        const send = () =>
          fetch("/api/guess", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ day: daily.day, promptId, input: text, timeout }),
          });
        let res = await send();
        if (res.status === 409 && !timeout) {
          // The server has no start time for this round (e.g. a run begun on an older version).
          await openRound(daily.day, promptId).catch(() => 0);
          res = await send();
        }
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
            setFeedback({ tone: "bad", text: `"${text.trim()}" isn't on the list. Keep going!` });
            setInput("");
            break;
          case "ambiguous":
            sfx.wrong();
            scene.current?.confused(ME, "??");
            setShakeKey((k) => k + 1);
            setFeedback({ tone: "warn", text: "Close to more than one answer. Be specific!" });
            break;
          case "invalid":
            setFeedback({
              tone: "warn",
              text: body.outcome.reason === "empty" ? "Type an answer first" : "That's too long",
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
    const timer = setInterval(tick, 50);
    return () => clearInterval(timer);
  }, [deadline, currentPrompt, submit]);

  const [starting, setStarting] = useState(false);
  const startRound = useCallback(async () => {
    if (!daily || !currentPrompt || starting) return;
    const promptId = currentPrompt.id;
    setStarting(true);
    setFeedback(null);
    try {
      const remainingMs = await openRound(daily.day, promptId);
      sfx.start();
      const now = Date.now();
      lastBeep.current = null;
      setNow(now);
      setInput("");
      setProgress((prev) => ({ ...prev, [promptId]: { deadline: now + remainingMs } }));
    } catch (err) {
      setFeedback({ tone: "bad", text: (err as Error).message || "Couldn't start the round." });
    } finally {
      setStarting(false);
    }
  }, [daily, currentPrompt, starting]);

  const done = daily !== null && prompts.length > 0 && !currentPrompt && !showing;

  // Celebrate at the summit report.
  useEffect(() => {
    if (done) later(500, () => scene.current?.cheer(ME, metres >= 250 ? "Top of UC!" : "Honk!"));
  }, [done, later, metres]);

  const onPass = useCallback(
    (label: string) => {
      const who = label.split(" · ")[0];
      toast(who === "Average" ? "🚀 You passed the average goose!" : `🚀 You passed ${who}!`);
    },
    [toast],
  );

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
  } else if (!daily || name === undefined) {
    body = (
      <div className="dock">
        <div className="panel">
          <p className="prompt">Warming up the goose…</p>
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
  } else if (!name && currentPrompt) {
    body = (
      <div className="dock">
        <div className="panel slide-up">
          <NameForm onSaved={(n) => setName(n)} />
        </div>
      </div>
    );
  } else if (showing) {
    const record = progress[showing];
    const prompt = prompts.find((p) => p.id === showing);
    body =
      !climbing && prompt && record?.outcome ? (
        <div className="dock">
          <RoundResult
            prompt={prompt}
            outcome={record.outcome}
            reveal={record.reveal ?? []}
            share={record.share}
            nextLabel={currentIndex === -1 ? "See how you did 📊" : "Next prompt ▶"}
            onNext={() => {
              sfx.click();
              setShowing(null);
              // Straight into the next prompt: the rules were on the first one.
              if (currentIndex !== -1) void startRound();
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
        <div className="panel stack slide-up" key={`ready-${currentPrompt.id}`}>
          <div className="spread">
            <span className="eyebrow">
              Prompt {currentIndex + 1} of {prompts.length}
            </span>
            <span className="chip plain">{currentPrompt.category}</span>
          </div>
          {currentIndex === 0 ? (
            <p style={{ margin: 0, fontWeight: 700, lineHeight: 1.45 }}>
              Hey {name}! {prompts.length} prompts, {daily.roundSeconds} seconds each. Wrong guesses
              only cost time; your first correct answer locks in. Common answers climb 10 m, the one
              Legendary answer climbs 100 m.
            </p>
          ) : null}
          <p className={`feedback ${feedback?.tone ?? ""}`} role="status">
            {feedback?.text ?? ""}
          </p>
          <button
            className="btn big block"
            onClick={() => void startRound()}
            disabled={starting}
            autoFocus
          >
            <span className="press-start">▶</span> {currentIndex === 0 ? "Start climbing" : "Go!"}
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
          <div className="spread">
            <span className="eyebrow">
              Prompt {currentIndex + 1} of {prompts.length}
            </span>
            <span className="chip plain">{currentPrompt.category}</span>
          </div>
          <p className="prompt">{currentPrompt.prompt}</p>
          <RoundTimer
            remainingMs={remainingMs}
            totalSeconds={daily.roundSeconds}
            right={`${currentPrompt.answerCount} accepted answers`}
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
              className="text-input"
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
              className="btn honk"
              type="submit"
              disabled={!input.trim() || submitting || timeUp}
            >
              Honk!
            </button>
          </form>
          <p className={`feedback ${feedback?.tone ?? ""}`} role="status">
            {feedback?.text ?? ""}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="screen">
      <GameScene
        ref={scene}
        climbers={climbers}
        markers={markers}
        onPass={onPass}
        groundFraction={done ? 0.1 : 0.44}
        focusFraction={done ? 0.5 : 0.66}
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
      <ToastLayer toasts={toasts} />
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
  const [shown, setShown] = useState(metres);
  const [bump, setBump] = useState(0);
  // Count the altimeter up so the number climbs with the goose.
  useEffect(() => {
    if (metres === shown) return;
    const timer = setTimeout(() => {
      const step = Math.max(1, Math.ceil(Math.abs(metres - shown) / 20));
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
          ←
        </Link>
        <div className="hud-box">
          <span className="hud-label">{day ? `Day ${gameDayNumber(day)}` : "Goose Climb"}</span>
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
          <span className="hud-label">Altitude</span>
          <span key={bump} className={`metres${bump ? " bump" : ""}`}>
            {shown}
            <small> m</small>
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
          <span className="label">Time&apos;s up!</span>
          <span className="gain">+0 m</span>
        </div>
      </div>
    );
  }
  const t = getTier(tier);
  return (
    <div className="banner-layer" role="status">
      <div className={`tier-banner ${tier}`}>
        <span className="label">{t.label}!</span>
        <span className="sub">{t.description}</span>
        <span className="gain">+{gain} m</span>
      </div>
    </div>
  );
}

function shareLine(share: GuessResponse["share"]): string | null {
  if (!share) return null;
  if (share.players <= 1) return "You're the first goose to answer this today.";
  if (share.percent <= 1) return `Under 1% of ${share.players} geese said this. 🦢`;
  return `${share.percent}% of ${share.players} geese said this.`;
}

function RoundResult(props: {
  prompt: PublicPrompt;
  outcome: GuessOutcome;
  reveal: RevealTier[];
  share?: GuessResponse["share"];
  nextLabel: string;
  onNext: () => void;
}) {
  const { prompt, outcome, reveal, share, nextLabel, onNext } = props;
  const said = outcome.kind === "correct" ? shareLine(share) : null;
  return (
    <div className="panel stack slide-up">
      <span className="eyebrow">{prompt.prompt}</span>
      {outcome.kind === "correct" ? (
        <div className="stack" style={{ gap: 6 }}>
          <div className="row">
            <span className="result-answer">{outcome.answer.display}</span>
            <TierChip tier={outcome.answer.tier} />
          </div>
          <p style={{ margin: 0, fontWeight: 600 }}>
            {getTier(outcome.answer.tier).description}
            {outcome.fuzzy ? " (We fixed your spelling.)" : ""}
          </p>
          {said ? (
            <p className="share-line" style={{ margin: 0 }}>
              {said}
            </p>
          ) : null}
        </div>
      ) : (
        <p className="result-answer" style={{ margin: 0 }}>
          Time&apos;s up. The goose stays put.
        </p>
      )}
      <Reveal reveal={reveal} answerCount={prompt.answerCount} />
      <button className="btn big block" onClick={onNext} autoFocus>
        {nextLabel}
      </button>
    </div>
  );
}

function Reveal({ reveal, answerCount }: { reveal: RevealTier[]; answerCount: number }) {
  const rarestFirst = [...reveal].reverse().filter((r) => r.count > 0);
  if (rarestFirst.length === 0) return null;
  return (
    <div className="stack" style={{ gap: 8 }}>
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
  const [stats, setStats] = useState<StatsResponse | null>(null);
  const [board, setBoard] = useState<LeaderboardResponse | null>(null);
  const tiers: (TierId | null)[] = prompts.map((p) => {
    const outcome = progress[p.id]?.outcome;
    return outcome?.kind === "correct" ? outcome.answer.tier : null;
  });
  const text = shareText(day, tiers, metres);

  useEffect(() => {
    getJson<StatsResponse>("/api/stats")
      .then(setStats)
      .catch(() => {});
    getJson<LeaderboardResponse>("/api/leaderboard?scope=today")
      .then(setBoard)
      .catch(() => {});
  }, []);

  const you = stats?.you ?? null;
  let verdict: string | null = null;
  if (stats && you) {
    if (stats.players <= 1)
      verdict = "You're the first goose up today. Everyone else is chasing you!";
    else if (metres > stats.average)
      verdict = `${metres - stats.average} m above the average goose. Nice flying!`;
    else if (metres === stats.average) verdict = "Right on the average. A perfectly middle goose.";
    else verdict = `${stats.average - metres} m below the average. Rarer answers fly higher!`;
  }

  return (
    <div className="panel dark stack summit slide-up">
      <span className="eyebrow">Summit report · Day {gameDayNumber(day)}</span>
      <div>
        <span className="big-metres">{metres} m</span>
        <span className="hud-zone" style={{ fontSize: 14 }}>
          {altitudeZone(metres)}
        </span>
      </div>
      <div className="emoji-row" aria-label="Result by prompt">
        {text.split("\n")[1]}
      </div>

      {stats ? (
        <>
          {you ? (
            <div className="standing">
              <div className="stat">
                <strong>#{you.rank}</strong>
                <span>of {stats.players} geese</span>
              </div>
              <div className="stat">
                <strong>{you.beatPercent}%</strong>
                <span>climbed lower</span>
              </div>
              <div className="stat">
                <strong>{stats.average} m</strong>
                <span>average</span>
              </div>
            </div>
          ) : null}
          <div className="stack" style={{ gap: 6, textAlign: "left" }}>
            <span className="eyebrow">How everyone climbed today</span>
            <ScoreChart stats={stats} />
            {verdict ? (
              <p style={{ margin: 0, fontWeight: 700, textAlign: "center" }}>{verdict}</p>
            ) : null}
          </div>
        </>
      ) : (
        <p className="muted" style={{ margin: 0 }}>
          Counting geese…
        </p>
      )}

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
        {copied ? "Copied! ✓" : "Share your climb"}
      </button>

      {board && board.entries.length > 0 ? (
        <div className="stack" style={{ gap: 8, textAlign: "left" }}>
          <div className="spread">
            <span className="eyebrow">Today&apos;s leaderboard</span>
            <Link href="/leaderboard" className="eyebrow">
              See all →
            </Link>
          </div>
          <LeaderboardList entries={board.entries.slice(0, 5)} you={board.you} />
        </div>
      ) : null}

      <details style={{ textAlign: "left" }}>
        <summary className="eyebrow">Your answers ▾</summary>
        <ul className="list" style={{ marginTop: 10 }}>
          {prompts.map((p) => {
            const outcome = progress[p.id]?.outcome;
            return (
              <li key={p.id}>
                <span>
                  <span className="muted" style={{ display: "block", fontSize: 13 }}>
                    {p.prompt}
                  </span>
                  {outcome?.kind === "correct" ? outcome.answer.display : "Time's up"}
                </span>
                {outcome?.kind === "correct" ? (
                  <TierChip tier={outcome.answer.tier} />
                ) : (
                  <span className="chip plain">+0 m</span>
                )}
              </li>
            );
          })}
        </ul>
      </details>

      <div className="row" style={{ justifyContent: "center" }}>
        <Link href="/chase" className="btn purple">
          🪿 Race friends
        </Link>
        <Link href="/leaderboard" className="btn ghost">
          🏆 Leaderboard
        </Link>
      </div>
      <p className="muted" style={{ margin: 0, fontSize: 13 }}>
        New prompts at midnight, Toronto time.
      </p>
    </div>
  );
}
