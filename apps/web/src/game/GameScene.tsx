"use client";

import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import type { TierId } from "@goose/core";
import { sfx } from "./audio";
import { GooseScene, type ClimberInput, type MarkerInput, type SceneEvent } from "./scene";

export interface GameSceneHandle {
  climb(id: string, toM: number, tier: TierId | null): void;
  confused(id: string, text?: string): void;
  sad(id: string, text?: string): void;
  cheer(id: string, text?: string): void;
  say(id: string, text: string, ms?: number): void;
  focus(id: string): void;
}

interface Props {
  climbers: ClimberInput[];
  /** Leaderboard flags and the average line drawn on the tower. */
  markers?: MarkerInput[];
  /** Camera drifts up and down the tower (title screen). */
  attract?: boolean;
  /** Play climb whooshes and landing chimes. */
  sound?: boolean;
  /** Ground line height at the lowest camera (fraction from the bottom). Raise it when UI covers the bottom. */
  groundFraction?: number;
  /** Where the followed goose sits on screen (fraction from the bottom). */
  focusFraction?: number;
  /** Your goose climbed past a marker. */
  onPass?: (label: string) => void;
  className?: string;
}

/** The illustrated world as a React component. Imperative effects go through the ref. */
export const GameScene = forwardRef<GameSceneHandle, Props>(function GameScene(
  {
    climbers,
    markers,
    attract = false,
    sound = true,
    groundFraction = 0.15,
    focusFraction = 0.45,
    onPass,
    className,
  },
  ref,
) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sceneRef = useRef<GooseScene | null>(null);
  const soundRef = useRef(sound);
  const onPassRef = useRef(onPass);

  useEffect(() => {
    soundRef.current = sound;
    onPassRef.current = onPass;
  }, [sound, onPass]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const onEvent = (event: SceneEvent) => {
      if (event.type === "pass") {
        onPassRef.current?.(event.label);
        if (soundRef.current) sfx.pass();
        return;
      }
      if (!soundRef.current) return;
      if (event.type === "flap") sfx.flap();
      else if (event.type === "climb") sfx.climb(event.seconds);
      else if (event.tier) sfx.land(event.tier);
    };
    const scene = new GooseScene(canvas, { onEvent, attract, groundFraction, focusFraction });
    sceneRef.current = scene;
    const observer = new ResizeObserver(([entry]) => {
      if (entry) scene.resize(entry.contentRect.width, entry.contentRect.height);
    });
    observer.observe(canvas);
    return () => {
      observer.disconnect();
      scene.destroy();
      sceneRef.current = null;
    };
    // The scene is created once; later prop changes are pushed in the effects below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    sceneRef.current?.setAttract(attract);
  }, [attract]);

  useEffect(() => {
    sceneRef.current?.setLayout({ groundFraction, focusFraction });
  }, [groundFraction, focusFraction]);

  useEffect(() => {
    sceneRef.current?.setClimbers(climbers);
  }, [climbers]);

  useEffect(() => {
    sceneRef.current?.setMarkers(markers ?? []);
  }, [markers]);

  useImperativeHandle(
    ref,
    () => ({
      climb: (id, toM, tier) => sceneRef.current?.climb(id, toM, tier),
      confused: (id, text) => sceneRef.current?.confused(id, text),
      sad: (id, text) => sceneRef.current?.sad(id, text),
      cheer: (id, text) => sceneRef.current?.cheer(id, text),
      say: (id, text, ms = 1300) => sceneRef.current?.say(id, text, ms),
      focus: (id) => sceneRef.current?.focus(id),
    }),
    [],
  );

  return (
    <div className={`scene ${className ?? ""}`}>
      <canvas ref={canvasRef} className="scene-canvas" aria-hidden />
    </div>
  );
});
