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
  osc.type = options.type ?? "triangle";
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

/** Filtered noise: wind and wing beats. */
function whoosh(duration: number, cutoff: number, peak: number) {
  const a = audio();
  if (!a) return;
  const t0 = a.currentTime;
  const length = Math.ceil(a.sampleRate * duration);
  const buffer = a.createBuffer(1, length, a.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
  const src = a.createBufferSource();
  src.buffer = buffer;
  const filter = a.createBiquadFilter();
  filter.type = "bandpass";
  filter.frequency.setValueAtTime(cutoff * 0.5, t0);
  filter.frequency.exponentialRampToValueAtTime(cutoff, t0 + duration * 0.6);
  filter.Q.value = 0.8;
  const gain = a.createGain();
  gain.gain.setValueAtTime(0.0001, t0);
  gain.gain.exponentialRampToValueAtTime(peak, t0 + duration * 0.25);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
  src.connect(filter).connect(gain).connect(a.destination);
  src.start(t0);
  src.stop(t0 + duration + 0.02);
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
    whoosh(0.18, 700, 0.05);
  },
  /** Rushing air for a climb; longer climbs whoosh longer. */
  climb(seconds: number) {
    whoosh(Math.min(2.4, Math.max(0.3, seconds)), 1400, 0.09);
  },
  wrong() {
    tone(220, 0, 0.12, { type: "sine", gain: 0.09, slideTo: 150 });
    tone(165, 0.11, 0.2, { type: "sine", gain: 0.08, slideTo: 110 });
  },
  tick() {
    tone(1500, 0, 0.04, { type: "sine", gain: 0.04 });
  },
  timeout() {
    tone(440, 0, 0.2, { type: "sine", gain: 0.08, slideTo: 220 });
    tone(220, 0.2, 0.45, { type: "sine", gain: 0.08, slideTo: 110 });
  },
  /** Overtaking another goose on the tower. */
  pass() {
    tone(880, 0, 0.08, { type: "sine", gain: 0.05 });
    tone(1320, 0.07, 0.12, { type: "sine", gain: 0.05 });
  },
  land(tier: TierId) {
    const ladders: Record<TierId, number[]> = {
      common: [523],
      uncommon: [523, 659],
      rare: [523, 659, 784],
      epic: [523, 659, 784, 988],
      legendary: [523, 659, 784, 1047, 1319],
    };
    ladders[tier].forEach((f, i) => {
      tone(f, i * 0.075, 0.22, { type: "sine", gain: 0.07 });
      tone(f * 2, i * 0.075, 0.12, { type: "triangle", gain: 0.02 });
    });
    if (tier === "epic" || tier === "legendary") {
      const shimmer = tier === "legendary" ? [1568, 1976, 2349, 2637] : [1319, 1568];
      shimmer.forEach((f, i) => tone(f, 0.4 + i * 0.07, 0.35, { type: "sine", gain: 0.04 }));
    }
  },
  click() {
    tone(660, 0, 0.04, { gain: 0.04 });
  },
  start() {
    [262, 330, 392, 523].forEach((f, i) => tone(f, i * 0.07, 0.12, { gain: 0.05 }));
  },
};
