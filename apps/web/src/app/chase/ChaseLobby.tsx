"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useSyncExternalStore } from "react";
import {
  ROOM_CODE_LENGTH,
  ROOM_CODE_PATTERN,
  CHASE_MAX_PLAYERS,
  CHASE_NAME_MAX,
  CHASE_ROUNDS,
  CHASE_UNIQUE_BONUS,
  randomRoomCode,
} from "@goose/core";
import { MuteButton } from "@/components/MuteButton";
import { sfx } from "@/game/audio";
import { GameScene } from "@/game/GameScene";
import { readName, writeName } from "@/lib/player-name";

const subscribe = () => () => {};

export function ChaseLobby() {
  const router = useRouter();
  const savedName = useSyncExternalStore(subscribe, readName, () => "");
  const [nameInput, setNameInput] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const name = nameInput ?? savedName;
  const cleanCode = code.trim().toUpperCase();
  const nameOk = name.trim().length > 0;
  const codeOk = ROOM_CODE_PATTERN.test(cleanCode);
  const climbers = useMemo(
    () => [{ id: "me", name: name.trim() || "you", heightM: 0, isYou: true }],
    [name],
  );

  return (
    <div className="screen">
      <GameScene climbers={climbers} attract sound={false} groundFraction={0.1} />
      <div className="screen-ui">
        <div className="hud">
          <Link href="/" className="hud-box icon-btn" aria-label="Back to title">
            ◀
          </Link>
          <MuteButton />
        </div>
        <div className="center-stage">
          <div className="panel dark stack slide-up">
            <h1 className="logo" style={{ fontSize: 24 }}>
              GOOSE CHASE
              <small>Live multiplayer</small>
            </h1>
            <p style={{ margin: 0, fontSize: 20 }}>
              Up to {CHASE_MAX_PLAYERS} geese, {CHASE_ROUNDS} prompts, one clock. Everyone climbs on
              the reveal. Say something nobody else in the room said for +{CHASE_UNIQUE_BONUS}m.
            </p>
            <label className="eyebrow" htmlFor="name">
              Your goose&apos;s name
            </label>
            <input
              id="name"
              className="pixel-input"
              value={name}
              maxLength={CHASE_NAME_MAX}
              placeholder="e.g. Saugeen Survivor"
              onChange={(event) => setNameInput(event.target.value)}
            />
            <button
              className="btn big block"
              disabled={!nameOk}
              onClick={() => {
                sfx.honk();
                writeName(name);
                router.push(`/chase/${randomRoomCode()}?create=1`);
              }}
            >
              Create a room
            </button>
            <form
              className="answer-row"
              onSubmit={(event) => {
                event.preventDefault();
                if (!nameOk || !codeOk) return;
                sfx.click();
                writeName(name);
                router.push(`/chase/${cleanCode}`);
              }}
            >
              <label htmlFor="code" className="sr-only">
                Room code
              </label>
              <input
                id="code"
                className="pixel-input code"
                value={code}
                maxLength={ROOM_CODE_LENGTH}
                placeholder="CODE"
                autoCapitalize="characters"
                autoComplete="off"
                onChange={(event) => setCode(event.target.value.toUpperCase())}
              />
              <button className="btn purple" type="submit" disabled={!nameOk || !codeOk}>
                Join
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}
