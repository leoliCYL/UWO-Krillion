"use client";

import { useState } from "react";
import type { ApiError, GooseCodeResponse, PlayerResponse } from "@/lib/api-types";
import { sfx } from "@/game/audio";
import { writeName } from "@/lib/player-name";

/**
 * Keep the same goose (name, streak of days, all-time total) on another
 * laptop or phone: show a one-time code here, type it in over there.
 */
export function GooseCode({
  hasName,
  onClaimed,
}: {
  hasName: boolean;
  onClaimed: (name: string) => void;
}) {
  const [mode, setMode] = useState<"closed" | "show" | "enter">("closed");
  const [code, setCode] = useState<string | null>(null);
  const [input, setInput] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const showCode = async () => {
    setMode("show");
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch("/api/player/code", { method: "POST" });
      const body = (await res.json()) as GooseCodeResponse | ApiError;
      if ("code" in body) setCode(body.code);
      else setMessage(body.error);
    } catch {
      setMessage("Network error. Try again.");
    } finally {
      setBusy(false);
    }
  };

  const claim = async () => {
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch("/api/player/claim", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: input }),
      });
      const body = (await res.json()) as PlayerResponse | ApiError;
      if (!res.ok || !("name" in body)) {
        setMessage("error" in body ? body.error : "That code didn't work.");
        return;
      }
      sfx.honk();
      if (body.name) writeName(body.name);
      onClaimed(body.name ?? "");
      setMode("closed");
    } catch {
      setMessage("Network error. Try again.");
    } finally {
      setBusy(false);
    }
  };

  if (mode === "closed") {
    return (
      <p className="fine-print" style={{ margin: 0 }}>
        {hasName ? (
          <button className="btn ghost small" onClick={() => void showCode()}>
            📱 Play on another device
          </button>
        ) : null}{" "}
        <button className="btn ghost small" onClick={() => setMode("enter")}>
          🔑 I have a goose code
        </button>
      </p>
    );
  }

  return (
    <div className="goose-code">
      {mode === "show" ? (
        <>
          <span className="eyebrow">Your goose code</span>
          <span className="code-value">{busy ? "…" : (code ?? "")}</span>
          <span className="muted" style={{ fontSize: 13 }}>
            On your other device, open Goose Climb and tap “I have a goose code”. A code works once,
            and each new code replaces the last one.
          </span>
        </>
      ) : (
        <form
          className="answer-row"
          onSubmit={(event) => {
            event.preventDefault();
            if (input.trim()) void claim();
          }}
        >
          <label htmlFor="goose-code" className="sr-only">
            Goose code
          </label>
          <input
            id="goose-code"
            className="text-input code"
            placeholder="ABCDE-23456"
            value={input}
            maxLength={14}
            autoCapitalize="characters"
            autoComplete="off"
            onChange={(event) => setInput(event.target.value.toUpperCase())}
          />
          <button className="btn purple" disabled={busy || !input.trim()}>
            Use
          </button>
        </form>
      )}
      {message ? <p className="feedback bad">{message}</p> : null}
      <button className="btn ghost small" onClick={() => setMode("closed")}>
        Close
      </button>
    </div>
  );
}
