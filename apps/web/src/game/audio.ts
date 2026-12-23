/**
 * Tiny synthesized sound effects (no audio files): honks, flaps, jingles.
 * The AudioContext is created on first use, which browsers only allow after
 * a user gesture, so call these from click/submit handlers or later.
 */
import type { TierId } from "@goose/core";

const MUTE_KEY = "goose:muted";
let ctx: AudioContext | null = null;
let muted: boolean | null = null;

export function isMuted(): boolean {
  if (muted === null) {
    try {
      muted = localStorage.getItem(MUTE_KEY) === "1";
    } catch {
      muted = false;
    }
  }
  return muted;
}

const listeners = new Set<() => void>();

/** For useSyncExternalStore. */
export function subscribeMuted(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function setMuted(value: boolean) {
  muted = value;
  try {
    localStorage.setItem(MUTE_KEY, value ? "1" : "0");
  } catch {
    // ignore
  }
  listeners.forEach((l) => l());
}

function audio(): AudioContext | null {
  if (isMuted() || typeof window === "undefined") return null;
  if (!ctx) {
    const Ctor =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    ctx = new Ctor();
  }
  if (ctx.state === "suspended") void ctx.resume();
  return ctx;
}

function tone(
  freq: number,
  start: number,
  duration: number,
  options: { type?: OscillatorType; gain?: number; slideTo?: number } = {},
) {
  const a = audio();
  if (!a) return;
  const t0 = a.currentTime + start;
  const osc = a.createOscillator();
  const gain = a.createGain();
  osc.type = options.type ?? "square";
  osc.frequency.setValueAtTime(freq, t0);
  if (options.slideTo) osc.frequency.exponentialRampToValueAtTime(options.slideTo, t0 + duration);
  const peak = options.gain ?? 0.08;
  gain.gain.setValueAtTime(0.0001, t0);
  gain.gain.exponentialRampToValueAtTime(peak, t0 + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
  osc.connect(gain).connect(a.destination);
  osc.start(t0);
  osc.stop(t0 + duration + 0.02);
}

export const sfx = {
  /** The goose's signature honk. */
  honk() {
    const a = audio();
    if (!a) return;
    const t0 = a.currentTime;
    const filter = a.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.value = 900;
    filter.Q.value = 2;
    const gain = a.createGain();
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(0.18, t0 + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.28);
    filter.connect(gain).connect(a.destination);
    for (const detune of [0, 7]) {
      const osc = a.createOscillator();
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(330 + detune, t0);
      osc.frequency.exponentialRampToValueAtTime(240 + detune, t0 + 0.25);
      osc.connect(filter);
      osc.start(t0);
      osc.stop(t0 + 0.3);
    }
  },
  flap() {
    for (let i = 0; i < 3; i++)
      tone(180 + i * 40, i * 0.07, 0.05, { type: "triangle", gain: 0.05 });
  },
  wrong() {
    tone(140, 0, 0.12, { gain: 0.06, slideTo: 90 });
    tone(110, 0.12, 0.16, { gain: 0.06, slideTo: 70 });
  },
  tick() {
    tone(1200, 0, 0.03, { type: "square", gain: 0.025 });
  },
  timeout() {
    tone(392, 0, 0.18, { type: "triangle", gain: 0.07, slideTo: 196 });
    tone(196, 0.18, 0.35, { type: "triangle", gain: 0.07, slideTo: 98 });
  },
  land(tier: TierId) {
    const ladders: Record<TierId, number[]> = {
      gaggle: [392],
      waddle: [392, 523],
      honk: [392, 523, 659],
      wingspan: [392, 523, 659, 784],
      golden: [523, 659, 784, 1047, 1319],
    };
    ladders[tier].forEach((f, i) => tone(f, i * 0.08, 0.14, { gain: 0.06 }));
    if (tier === "golden") {
      [1047, 1319, 1568].forEach((f, i) =>
        tone(f, 0.45 + i * 0.1, 0.3, { type: "triangle", gain: 0.06 }),
      );
    }
  },
  click() {
    tone(660, 0, 0.04, { gain: 0.04 });
  },
  start() {
    [262, 330, 392, 523].forEach((f, i) => tone(f, i * 0.07, 0.12, { gain: 0.05 }));
  },
};
