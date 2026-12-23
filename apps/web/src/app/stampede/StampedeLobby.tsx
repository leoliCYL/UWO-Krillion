"use client";

import { useRouter } from "next/navigation";
import { useState, useSyncExternalStore } from "react";
import {
  ROOM_CODE_LENGTH,
  ROOM_CODE_PATTERN,
  STAMPEDE_MAX_PLAYERS,
  STAMPEDE_NAME_MAX,
  STAMPEDE_ROUNDS,
  randomRoomCode,
} from "@darkhorse/core";
import { readName, writeName } from "@/lib/player-name";

const subscribe = () => () => {};

export function StampedeLobby() {
  const router = useRouter();
  const savedName = useSyncExternalStore(subscribe, readName, () => "");
  const [nameInput, setNameInput] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const name = nameInput ?? savedName;
  const cleanCode = code.trim().toUpperCase();
  const nameOk = name.trim().length > 0;

  return (
    <div className="stack">
      <section>
        <p className="eyebrow">Live multiplayer</p>
        <h1>Stampede</h1>
        <p className="muted">
          Up to {STAMPEDE_MAX_PLAYERS} friends, {STAMPEDE_ROUNDS} prompts, same clock. Rarer answers
          score more, and an answer nobody else in the room gave earns a bonus.
        </p>
      </section>

      <div className="card stack">
        <label className="label" htmlFor="name">
          Your name
        </label>
        <input
          id="name"
          className="input"
          value={name}
          maxLength={STAMPEDE_NAME_MAX}
          placeholder="e.g. Saugeen Survivor"
          onChange={(event) => setNameInput(event.target.value)}
        />
        <button
          className="btn block"
          disabled={!nameOk}
          onClick={() => {
            writeName(name);
            router.push(`/stampede/${randomRoomCode()}?create=1`);
          }}
        >
          Create a room
        </button>
      </div>

      <form
        className="card stack"
        onSubmit={(event) => {
          event.preventDefault();
          if (!nameOk || !ROOM_CODE_PATTERN.test(cleanCode)) return;
          writeName(name);
          router.push(`/stampede/${cleanCode}`);
        }}
      >
        <label className="label" htmlFor="code">
          Join with a code
        </label>
        <input
          id="code"
          className="input code"
          value={code}
          maxLength={ROOM_CODE_LENGTH}
          placeholder="ABCDE"
          autoCapitalize="characters"
          autoComplete="off"
          onChange={(event) => setCode(event.target.value.toUpperCase())}
        />
        <button
          className="btn secondary block"
          type="submit"
          disabled={!nameOk || !ROOM_CODE_PATTERN.test(cleanCode)}
        >
          Join room
        </button>
      </form>
    </div>
  );
}
