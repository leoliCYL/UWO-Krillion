"use client";

import Link from "next/link";
import { useMemo } from "react";
import { APP_NAME, DAILY_PROMPT_COUNT, ROUND_SECONDS, TIERS } from "@goose/core";
import { MuteButton } from "@/components/MuteButton";
import { TierChip } from "@/components/TierChip";
import { sfx } from "@/game/audio";
import { GameScene } from "@/game/GameScene";

export function TitleScreen() {
  const climbers = useMemo(() => [{ id: "me", heightM: 0, isYou: true }], []);
  const [first, second] = APP_NAME.toUpperCase().split(" ");

  return (
    <div className="screen">
      <GameScene climbers={climbers} attract sound={false} groundFraction={0.1} />
      <div className="screen-ui">
        <div className="hud">
          <span />
          <MuteButton />
        </div>
        <div className="center-stage">
          <div className="panel dark title-card stack slide-up">
            <h1 className="logo">
              {first}
              <br />
              {second}
              <small>Western trivia</small>
            </h1>
            <p style={{ margin: "4px 0" }}>
              Rare answers fly your goose up UC Tower. Obvious ones barely get you off the lawn.
            </p>
            <Link href="/play" className="btn big block" onClick={() => sfx.honk()}>
              <span className="press-start">▶</span> Daily climb
            </Link>
            <Link href="/chase" className="btn purple block" onClick={() => sfx.click()}>
              Goose Chase · with friends
            </Link>
            <details>
              <summary className="eyebrow" style={{ cursor: "pointer" }}>
                How to play
              </summary>
              <ol className="how-to" style={{ marginTop: 10 }}>
                <li>
                  {DAILY_PROMPT_COUNT} prompts a day, same for everyone. {ROUND_SECONDS} seconds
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
