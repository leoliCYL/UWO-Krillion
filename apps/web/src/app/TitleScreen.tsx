"use client";

import Link from "next/link";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { DAILY_PROMPT_COUNT, ROUND_SECONDS, TIERS, dailyKey, gameDayNumber } from "@goose/core";
import { GooseCode } from "@/components/GooseCode";
import { LeaderboardList } from "@/components/Leaderboard";
import { MuteButton } from "@/components/MuteButton";
import { NameForm } from "@/components/NameForm";
import { TierChip } from "@/components/TierChip";
import { sfx } from "@/game/audio";
import { GameScene } from "@/game/GameScene";
import type { LeaderboardResponse } from "@/lib/api-types";
import { fetchServerName, readName, subscribeName } from "@/lib/player-name";

/** Metres climbed today if this browser finished the daily climb. */
function readTodaysClimb(): number | null {
  try {
    const raw = localStorage.getItem(`goose:daily:${dailyKey()}`);
    if (!raw) return null;
    const progress = JSON.parse(raw) as Record<string, { outcome?: { points: number } }>;
    const rounds = Object.values(progress).filter((r) => r.outcome);
    if (rounds.length < DAILY_PROMPT_COUNT) return null;
    return rounds.reduce((sum, r) => sum + (r.outcome?.points ?? 0), 0);
  } catch {
    return null;
  }
}

const noop = () => () => {};

export function TitleScreen() {
  const climbers = useMemo(() => [{ id: "me", heightM: 0, isYou: true }], []);
  const localName = useSyncExternalStore(subscribeName, readName, () => "");
  const todays = useSyncExternalStore(noop, readTodaysClimb, () => null);
  const [checked, setChecked] = useState(false);
  const [editing, setEditing] = useState(false);
  const [board, setBoard] = useState<LeaderboardResponse | null>(null);

  useEffect(() => {
    void fetchServerName().finally(() => setChecked(true));
    fetch("/api/leaderboard?scope=today", { cache: "no-store" })
      .then((r) => r.json() as Promise<LeaderboardResponse>)
      .then(setBoard)
      .catch(() => {});
  }, []);

  const day = gameDayNumber(dailyKey());
  const needsName = checked && (!localName || editing);

  return (
    <div className="screen">
      <GameScene
        climbers={climbers}
        attract
        sound={false}
        groundFraction={0.12}
        focusFraction={0.42}
      />
      <div className="screen-ui">
        <div className="hud">
          <Link href="/leaderboard" className="hud-box" onClick={() => sfx.click()}>
            🏆 Leaderboard
          </Link>
          <MuteButton />
        </div>
        <div className="center-stage">
          <div className="panel dark title-card stack slide-up">
            <h1 className="logo">
              Goose
              <br />
              Climb
              <small>Western trivia</small>
            </h1>
            <p className="tagline">
              Name what nobody else would. Rare answers send your goose soaring up UC Tower and over
              London.
            </p>

            {needsName ? (
              <NameForm initial={localName} cta="Save" onSaved={() => setEditing(false)} />
            ) : localName ? (
              <p style={{ margin: 0, fontWeight: 700 }}>
                Welcome back, <span style={{ color: "var(--gold)" }}>{localName}</span>{" "}
                <button
                  className="btn ghost small"
                  style={{ marginLeft: 6 }}
                  onClick={() => setEditing(true)}
                >
                  Change
                </button>
              </p>
            ) : null}
            {checked ? (
              <GooseCode hasName={Boolean(localName)} onClaimed={() => setEditing(false)} />
            ) : null}

            <Link
              href="/play"
              className="btn big block"
              aria-disabled={needsName}
              onClick={() => sfx.honk()}
            >
              {todays !== null ? (
                <>You climbed {todays} m today · See results</>
              ) : (
                <>
                  <span className="press-start">▶</span> Play Day {day}
                </>
              )}
            </Link>
            <Link href="/chase" className="btn purple block" onClick={() => sfx.click()}>
              🪿 Goose Chase · play with friends
            </Link>

            {board && board.entries.length > 0 ? (
              <div className="stack" style={{ gap: 8 }}>
                <span className="eyebrow">Today&apos;s highest geese</span>
                <LeaderboardList entries={board.entries.slice(0, 3)} />
              </div>
            ) : null}

            <details>
              <summary className="eyebrow">How to play ▾</summary>
              <ol className="how-to" style={{ marginTop: 10 }}>
                <li>
                  {DAILY_PROMPT_COUNT} prompts a day, the same for everyone. {ROUND_SECONDS} seconds
                  each.
                </li>
                <li>Wrong guesses only cost time. Your first correct answer locks in.</li>
                <li>The fewer players who&apos;d say it, the higher you climb:</li>
              </ol>
              <ul className="list tier-legend" style={{ marginTop: 10 }}>
                {[...TIERS].reverse().map((tier) => (
                  <li key={tier.id}>
                    <span>{tier.description}</span>
                    <TierChip tier={tier.id} />
                  </li>
                ))}
              </ul>
            </details>
          </div>
          <p className="fine-print">
            A student-made fan game about Western University. Not affiliated with or endorsed by the
            university.
          </p>
        </div>
      </div>
    </div>
  );
}
