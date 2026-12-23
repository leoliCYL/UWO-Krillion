/** Shared maths, colours and the per-frame view of the world. */

export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (t: number) => t * t * (3 - 2 * t);
export const easeOutBack = (t: number) => {
  const c1 = 1.5;
  const c3 = c1 + 1;
  return 1 + c3 * (t - 1) ** 3 + c1 * (t - 1) ** 2;
};
export const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

function parseHex(hex: string): [number, number, number] {
  const h = hex.replace("#", "");
  const n = parseInt(h.length === 3 ? h.replace(/./g, (c) => c + c) : h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

const toHex = (r: number, g: number, b: number) =>
  `#${((1 << 24) | (Math.round(r) << 16) | (Math.round(g) << 8) | Math.round(b)).toString(16).slice(1)}`;

/** Blend two hex colours. */
export function mix(a: string, b: string, t: number): string {
  const [ar, ag, ab] = parseHex(a);
  const [br, bg, bb] = parseHex(b);
  const k = clamp(t, 0, 1);
  return toHex(lerp(ar, br, k), lerp(ag, bg, k), lerp(ab, bb, k));
}

export function rgba(hex: string, alpha: number): string {
  const [r, g, b] = parseHex(hex);
  return `rgba(${r}, ${g}, ${b}, ${clamp(alpha, 0, 1)})`;
}

/** Deterministic PRNG (mulberry32), so the city looks the same every visit. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Everything a layer needs to draw one frame. Units: CSS pixels and game metres. */
export interface View {
  W: number;
  H: number;
  /** Pixels per metre on the tower plane. */
  k: number;
  /** Camera altitude (metres) at screen row `focusY`. */
  cam: number;
  focusY: number;
  /** Seconds since start. */
  t: number;
  /** Screen y of a height on the tower plane. */
  y(m: number): number;
  /** Eye-level horizon row for the distant city. */
  horizonY: number;
  /** 0 = day, 1 = night. */
  dark: number;
  /** 0 = midday light, 1 = full sunset glow. */
  warm: number;
  /** Sky colours at the camera's altitude. */
  skyTop: string;
  skyBottom: string;
  /** Tower centre and width in pixels. */
  towerX: number;
  towerW: number;
}

export const FONT = '"Fredoka", "Nunito", system-ui, sans-serif';

/** Rounded rectangle path. */
export function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}
