"use client";

import { useSyncExternalStore } from "react";
import { isMuted, setMuted, sfx, subscribeMuted } from "@/game/audio";

export function useMuted(): boolean {
  return useSyncExternalStore(subscribeMuted, isMuted, () => false);
}

export function MuteButton() {
  const muted = useMuted();
  return (
    <button
      type="button"
      className="hud-box icon-btn"
      aria-label={muted ? "Turn sound on" : "Turn sound off"}
      onClick={() => {
        setMuted(!muted);
        if (muted) sfx.honk();
      }}
    >
      {muted ? "🔇" : "🔊"}
    </button>
  );
}
