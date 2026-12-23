"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { dailyKey, gameDayNumber } from "@goose/core";
import { LeaderboardList } from "@/components/Leaderboard";
import { MuteButton } from "@/components/MuteButton";
import { ScoreChart } from "@/components/ScoreChart";
import { sfx } from "@/game/audio";
import { GameScene } from "@/game/GameScene";
import type { LeaderboardResponse, StatsResponse } from "@/lib/api-types";

type Scope = "today" | "all";

export function LeaderboardScreen() {
  const climbers = useMemo(() => [{ id: "me", heightM: 0, isYou: true }], []);
  const [scope, setScope] = useState<Scope>("today");
  const [boards, setBoards] = useState<Partial<Record<Scope, LeaderboardResponse>>>({});
  const [stats, setStats] = useState<StatsResponse | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    if (boards[scope]) return;
    let cancelled = false;
    fetch(`/api/leaderboard?scope=${scope}`, { cache: "no-store" })
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json() as Promise<LeaderboardResponse>;
      })
      .then((board) => {
        if (!cancelled) setBoards((prev) => ({ ...prev, [scope]: board }));
      })
      .catch(() => {
        if (!cancelled) setError(true);
      });
    return () => {
      cancelled = true;
    };
  }, [scope, boards]);

  useEffect(() => {
    fetch("/api/stats", { cache: "no-store" })
      .then((r) => r.json() as Promise<StatsResponse>)
      .then(setStats)
      .catch(() => {});
  }, []);

  const board = boards[scope];
  const pick = (next: Scope) => {
    sfx.click();
    setError(false);
    setScope(next);
  };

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
          <Link href="/" className="hud-box icon-btn" aria-label="Back to title" title="Home">
            ←
          </Link>
          <MuteButton />
        </div>
        <div className="center-stage">
          <div className="panel dark stack slide-up" style={{ width: "min(520px, 100%)" }}>
            <span className="eyebrow">🏆 Leaderboard</span>
            <div className="tabs" role="tablist">
              <button
                role="tab"
                aria-selected={scope === "today"}
                className={`tab${scope === "today" ? " active" : ""}`}
                onClick={() => pick("today")}
              >
                Today · Day {gameDayNumber(dailyKey())}
              </button>
              <button
                role="tab"
                aria-selected={scope === "all"}
                className={`tab${scope === "all" ? " active" : ""}`}
                onClick={() => pick("all")}
              >
                All-time total
              </button>
            </div>

            <p className="muted" style={{ margin: 0, fontSize: 14 }}>
              {scope === "today"
                ? "Metres climbed in today's finished runs."
                : "Every metre you've ever climbed, added up across all days."}
              {board ? ` ${board.players} ${board.players === 1 ? "goose" : "geese"}.` : ""}
            </p>

            {error ? (
              <p className="feedback bad">Couldn&apos;t load the leaderboard. Try again soon.</p>
            ) : board ? (
              <LeaderboardList
                entries={board.entries}
                you={board.you}
                showDays={scope === "all"}
                empty={
                  scope === "today"
                    ? "Nobody has finished today's climb yet. Be the first!"
                    : "No climbers yet. Be the first!"
                }
              />
            ) : (
              <p className="muted" style={{ margin: 0 }}>
                Counting geese…
              </p>
            )}

            {scope === "today" && stats && stats.players > 0 ? (
              <div className="stack" style={{ gap: 6 }}>
                <span className="eyebrow">How everyone climbed today</span>
                <ScoreChart stats={stats} />
              </div>
            ) : null}

            <Link href="/play" className="btn big block" onClick={() => sfx.click()}>
              ▶ Climb today
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
