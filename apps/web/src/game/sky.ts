/** Sky, sun, moon, stars and clouds. The sky darkens toward dusk as the goose climbs. */
import { clamp, lerp, mix, rgba, rng, smooth, type View } from "./world";

const SKY_KEYS: { at: number; top: string; bottom: string }[] = [
  { at: 0, top: "#2f86e8", bottom: "#bfe4ff" },
  { at: 160, top: "#3580e0", bottom: "#dcefff" },
  { at: 280, top: "#4670d6", bottom: "#ffe1b8" },
  { at: 380, top: "#4c4fb8", bottom: "#ffb487" },
  { at: 470, top: "#3a2d86", bottom: "#ff8d74" },
  { at: 560, top: "#21185a", bottom: "#b4528f" },
  { at: 680, top: "#0c0b2a", bottom: "#4a2670" },
];

export function skyAt(m: number): { top: string; bottom: string; dark: number; warm: number } {
  let i = 0;
  while (i < SKY_KEYS.length - 2 && m >= SKY_KEYS[i + 1]!.at) i++;
  const a = SKY_KEYS[i]!;
  const b = SKY_KEYS[i + 1]!;
  const t = smooth(clamp((m - a.at) / (b.at - a.at), 0, 1));
  return {
    top: mix(a.top, b.top, t),
    bottom: mix(a.bottom, b.bottom, t),
    dark: clamp((m - 420) / 220, 0, 1),
    warm: clamp((m - 220) / 260, 0, 1),
  };
}

interface Star {
  x: number;
  y: number;
  r: number;
  phase: number;
}

interface Cloud {
  /** Altitude in metres (world clouds) */
  alt: number;
  /** Horizontal position, 0..1 of a wrapped strip 1.6 screens wide. */
  x: number;
  size: number;
  speed: number;
  puffs: { dx: number; dy: number; r: number }[];
}

export class Sky {
  private stars: Star[];
  private clouds: Cloud[];

  constructor() {
    const r = rng(7);
    this.stars = Array.from({ length: 140 }, () => ({
      x: r(),
      y: r() * 0.75,
      r: 0.4 + r() * 1.3,
      phase: r() * Math.PI * 2,
    }));
    // Clouds spread up the whole climb, so you fly past them.
    const alts = [45, 95, 140, 185, 235, 270, 310, 350, 395, 440, 480, 530, 580, 640, 700];
    this.clouds = alts.flatMap((alt, i) =>
      Array.from({ length: i % 3 === 0 ? 2 : 1 }, (_, j) => {
        const size = 0.7 + r() * 0.9;
        const count = 5 + Math.floor(r() * 4);
        return {
          alt: alt + j * 18,
          x: r(),
          size,
          speed: 0.004 + r() * 0.008,
          puffs: Array.from({ length: count }, (_, p) => {
            const u = p / (count - 1) - 0.5;
            return {
              dx: u * 120 + (r() - 0.5) * 16,
              dy: -Math.cos(u * Math.PI) * 18 - r() * 10,
              r: 20 + Math.cos(u * Math.PI) * 18 + r() * 10,
            };
          }),
        };
      }),
    );
  }

  drawBackdrop(ctx: CanvasRenderingContext2D, v: View) {
    const { W, H } = v;
    const g = ctx.createLinearGradient(0, 0, 0, v.horizonY + 40);
    g.addColorStop(0, v.skyTop);
    g.addColorStop(1, v.skyBottom);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    // Stars and moon at dusk.
    if (v.dark > 0.02) {
      for (const s of this.stars) {
        const tw = 0.55 + 0.45 * Math.sin(v.t * 1.7 + s.phase);
        ctx.fillStyle = `rgba(255, 255, 255, ${v.dark * tw * 0.9})`;
        ctx.beginPath();
        ctx.arc(s.x * W, s.y * v.horizonY, s.r, 0, Math.PI * 2);
        ctx.fill();
      }
      const mx = W * 0.2;
      const my = H * 0.13;
      ctx.fillStyle = `rgba(255, 248, 220, ${v.dark})`;
      ctx.beginPath();
      ctx.arc(mx, my, 16, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = v.skyTop;
      ctx.beginPath();
      ctx.arc(mx + 7, my - 4, 14, 0, Math.PI * 2);
      ctx.fill();
    }

    // Sun: high and white at the bottom of the climb, sinking orange toward the horizon.
    const sunT = clamp(v.cam / 520, 0, 1);
    const sx = W * lerp(0.82, 0.7, sunT);
    const sy = lerp(H * 0.1, v.horizonY + 6, smooth(sunT));
    const sunColor = mix("#fffbe8", "#ff8a4c", v.warm);
    const glow = ctx.createRadialGradient(sx, sy, 0, sx, sy, H * 0.45);
    glow.addColorStop(0, rgba(sunColor, 0.55 * (1 - v.dark * 0.8)));
    glow.addColorStop(0.25, rgba(sunColor, 0.18 * (1 - v.dark * 0.8)));
    glow.addColorStop(1, rgba(sunColor, 0));
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, H);
    if (v.dark < 0.95) {
      ctx.fillStyle = rgba(sunColor, 1 - v.dark);
      ctx.beginPath();
      ctx.arc(sx, sy, lerp(18, 30, sunT), 0, Math.PI * 2);
      ctx.fill();
    }
  }

  /** World clouds drift past as the camera climbs (parallax 0.75 of the tower plane). */
  drawClouds(ctx: CanvasRenderingContext2D, v: View, front: boolean) {
    const span = v.W * 1.6;
    const base = mix("#ffffff", v.skyBottom, 0.25 + v.warm * 0.35);
    const shade = mix(base, v.skyTop, 0.28);
    const lit = mix("#ffffff", "#ffe2c4", v.warm);
    this.clouds.forEach((c, i) => {
      if (i % 2 === (front ? 0 : 1)) return;
      const p = front ? 1.15 : 0.75;
      const y = v.focusY - (c.alt - v.cam) * v.k * p;
      const scale = c.size * (front ? 1.25 : 0.85) * clamp(v.W / 420, 0.75, 1.4);
      if (y < -90 * scale || y > v.H + 60 * scale) return;
      const x = ((((c.x + v.t * c.speed) % 1) + 1) % 1) * span - v.W * 0.3;
      ctx.globalAlpha = front ? 0.92 : 0.8;
      for (const pass of [0, 1, 2]) {
        ctx.fillStyle = pass === 0 ? shade : pass === 1 ? base : lit;
        for (const puff of c.puffs) {
          const r = puff.r * scale * (pass === 2 ? 0.55 : 1);
          ctx.beginPath();
          ctx.arc(
            x + puff.dx * scale - (pass === 2 ? r * 0.25 : 0),
            y + puff.dy * scale + (pass === 0 ? 5 * scale : pass === 2 ? -r * 0.35 : 0),
            r,
            0,
            Math.PI * 2,
          );
          ctx.fill();
        }
      }
      ctx.globalAlpha = 1;
    });
  }
}
