"use client";

import { useState } from "react";
import { NAME_MAX } from "@goose/core";
import { sfx } from "@/game/audio";
import { saveName } from "@/lib/player-name";

/** "What should we call your goose?" Saves to the server for the leaderboard. */
export function NameForm({
  initial = "",
  cta = "Let's climb",
  onSaved,
}: {
  initial?: string;
  cta?: string;
  onSaved: (name: string) => void;
}) {
  const [value, setValue] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  return (
    <form
      className="stack"
      onSubmit={async (event) => {
        event.preventDefault();
        if (saving) return;
        setSaving(true);
        const result = await saveName(value);
        setSaving(false);
        if ("error" in result) {
          setError(result.error);
          sfx.wrong();
          return;
        }
        sfx.honk();
        onSaved(result.name);
      }}
    >
      <label className="eyebrow" htmlFor="player-name">
        What should we call your goose?
      </label>
      <div className="answer-row">
        <input
          id="player-name"
          className="text-input"
          value={value}
          maxLength={NAME_MAX}
          placeholder="e.g. Saugeen Sam"
          autoComplete="nickname"
          onChange={(event) => {
            setValue(event.target.value);
            setError(null);
          }}
          autoFocus
        />
        <button className="btn" disabled={value.trim().length < 2 || saving}>
          {cta}
        </button>
      </div>
      <p className={`feedback ${error ? "bad" : ""}`} role="status">
        {error ?? "Shown on the leaderboard."}
      </p>
    </form>
  );
}
