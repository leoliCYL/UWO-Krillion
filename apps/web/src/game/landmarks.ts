/**
 * The rest of campus behind University College's wings: the Social Science
 * Centre tower, Middlesex College and its clock, Weldon Library, the UCC,
 * Talbot College, Alumni Hall and Western Alumni Stadium. Simplified,
 * recognisable shapes, laid out outward from the tower on both sides.
 */
import { clamp, FONT, mix, rgba, rng, roundRect, type View } from "./world";

type Kind = "ssc" | "middlesex" | "weldon" | "ucc" | "talbot" | "alumni" | "stadium";

interface Landmark {
  kind: Kind;
  name: string;
  /** Width and height in metres (before the distance scale). */
  w: number;
  h: number;
}

const LEFT: Landmark[] = [
  { kind: "talbot", name: "Talbot College", w: 30, h: 19 },
  { kind: "ssc", name: "Social Science Centre", w: 24, h: 62 },
  { kind: "alumni", name: "Alumni Hall", w: 36, h: 20 },
];
const RIGHT: Landmark[] = [
  { kind: "middlesex", name: "Middlesex College", w: 34, h: 40 },
  { kind: "ucc", name: "UCC", w: 40, h: 21 },
  { kind: "weldon", name: "Weldon Library", w: 44, h: 23 },
  { kind: "stadium", name: "Western Alumni Stadium", w: 70, h: 30 },
];

/** Distance scale: these stand a block or two behind the tower. */
const S = 0.6;
const BASE_M = 21;
const GAP_M = 7;

export class Landmarks {
  private lit = rng(1878);
  private windowsLit: boolean[] = Array.from({ length: 400 }, () => this.lit() < 0.55);

  draw(ctx: CanvasRenderingContext2D, v: View, stone: CanvasPattern | null) {
    const base = v.y(BASE_M);
    if (base - 70 * v.k * S > v.H + 20 || base < -20) return;
    const unit = v.k * S;
    let li = 0;
    for (const side of [-1, 1]) {
      let cursor = v.towerX + side * (v.towerW / 2 + GAP_M * unit * 0.4);
      for (const lm of side < 0 ? LEFT : RIGHT) {
        const w = lm.w * unit;
        const x = side < 0 ? cursor - w : cursor;
        cursor += side * (w + GAP_M * unit);
        if (x > v.W + 10 || x + w < -10) continue;
        const h = lm.h * unit;
        this.drawOne(ctx, v, lm.kind, x, base, w, h, unit, stone, li++);
        this.label(ctx, v, lm.name, x + w / 2, base - h - 8);
      }
    }
  }

  private drawOne(
    ctx: CanvasRenderingContext2D,
    v: View,
    kind: Kind,
    x: number,
    base: number,
    w: number,
    h: number,
    u: number,
    stone: CanvasPattern | null,
    seed: number,
  ) {
    const top = base - h;
    switch (kind) {
      case "ssc": {
        // Brutalist slab with continuous window bands.
        const concrete = mix("#c3bdb0", "#3a3d4c", v.dark * 0.7);
        ctx.fillStyle = concrete;
        ctx.fillRect(x, top, w, h);
        ctx.fillStyle = "rgba(0, 0, 0, 0.12)";
        ctx.fillRect(x + w * 0.72, top, w * 0.28, h);
        const band = 3.6 * u;
        let n = 0;
        for (let y = top + band * 0.7; y < base - band * 0.5; y += band) {
          this.windowRow(ctx, v, x + w * 0.06, y, w * 0.88, band * 0.42, 9, seed * 50 + n++);
        }
        ctx.fillStyle = mix("#aaa497", "#2d303c", v.dark * 0.7);
        ctx.fillRect(x + w * 0.25, top - 3 * u, w * 0.5, 3 * u);
        break;
      }
      case "middlesex": {
        const bodyH = h * 0.5;
        this.sandstone(ctx, v, x, base - bodyH, w, bodyH, stone);
        this.crenellate(ctx, v, x, base - bodyH, w, u);
        this.windowRow(ctx, v, x + w * 0.08, base - bodyH * 0.72, w * 0.84, bodyH * 0.2, 6, seed);
        this.windowRow(
          ctx,
          v,
          x + w * 0.08,
          base - bodyH * 0.4,
          w * 0.84,
          bodyH * 0.2,
          6,
          seed + 9,
        );
        // Clock tower with a copper roof.
        const tw = w * 0.26;
        const tx = x + w * 0.37;
        const towerTop = base - h * 0.86;
        this.sandstone(ctx, v, tx, towerTop, tw, h * 0.86 - bodyH + 1, stone);
        ctx.fillStyle = mix("#6fae9c", "#2a3f45", v.dark * 0.6);
        ctx.beginPath();
        ctx.moveTo(tx - 2, towerTop);
        ctx.lineTo(tx + tw / 2, base - h);
        ctx.lineTo(tx + tw + 2, towerTop);
        ctx.closePath();
        ctx.fill();
        // Clock face showing the real time in London, Ontario.
        const cx = tx + tw / 2;
        const cy = towerTop + tw * 0.62;
        const r = tw * 0.3;
        ctx.fillStyle = v.dark > 0.4 ? "#ffe9b0" : "#fbf7ec";
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = "#3b2c1c";
        ctx.lineWidth = Math.max(1, r * 0.12);
        ctx.stroke();
        const now = new Date();
        const hr = ((now.getHours() % 12) + now.getMinutes() / 60) / 12;
        const mn = now.getMinutes() / 60;
        for (const [frac, len] of [
          [hr, 0.5],
          [mn, 0.8],
        ] as const) {
          const a = frac * Math.PI * 2 - Math.PI / 2;
          ctx.beginPath();
          ctx.moveTo(cx, cy);
          ctx.lineTo(cx + Math.cos(a) * r * len, cy + Math.sin(a) * r * len);
          ctx.stroke();
        }
        break;
      }
      case "weldon": {
        const concrete = mix("#bdb5a5", "#383a46", v.dark * 0.7);
        ctx.fillStyle = mix("#45526a", "#1b2130", v.dark * 0.5);
        ctx.fillRect(x + w * 0.04, top + h * 0.3, w * 0.92, h * 0.7);
        // Heavy overhanging upper storey with vertical fins.
        ctx.fillStyle = concrete;
        ctx.fillRect(x, top, w, h * 0.42);
        ctx.fillStyle = "rgba(0, 0, 0, 0.16)";
        for (let fx = x + w * 0.05; fx < x + w; fx += w / 14)
          ctx.fillRect(fx, top, w / 40, h * 0.42);
        for (let fx = x + w * 0.06; fx < x + w * 0.95; fx += w / 10) {
          ctx.fillStyle = concrete;
          ctx.fillRect(fx, top + h * 0.42, w / 30, h * 0.58);
        }
        if (v.dark > 0.2) {
          ctx.fillStyle = `rgba(255, 214, 140, ${v.dark * 0.55})`;
          ctx.fillRect(x + w * 0.06, top + h * 0.5, w * 0.88, h * 0.4);
        }
        break;
      }
      case "ucc": {
        this.sandstone(ctx, v, x, top + h * 0.15, w * 0.55, h * 0.85, stone);
        this.windowRow(ctx, v, x + w * 0.06, top + h * 0.35, w * 0.44, h * 0.18, 4, seed);
        // Glass atrium wedge.
        const g = ctx.createLinearGradient(x + w * 0.5, top, x + w, base);
        g.addColorStop(0, mix("#bfe3f5", "#2a3c5a", v.dark * 0.7));
        g.addColorStop(1, mix("#6fa6c9", "#ffcf7a", v.dark * 0.6));
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(x + w * 0.52, top);
        ctx.lineTo(x + w, top + h * 0.35);
        ctx.lineTo(x + w, base);
        ctx.lineTo(x + w * 0.52, base);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = "rgba(255, 255, 255, 0.45)";
        ctx.lineWidth = 1;
        for (let i = 1; i < 5; i++) {
          const gx = x + w * (0.52 + i * 0.096);
          ctx.beginPath();
          ctx.moveTo(gx, top + h * 0.35 * ((gx - x - w * 0.52) / (w * 0.48)));
          ctx.lineTo(gx, base);
          ctx.stroke();
        }
        // Purple banner.
        ctx.fillStyle = "#5b2a9a";
        ctx.fillRect(x + w * 0.42, top + h * 0.22, w * 0.07, h * 0.5);
        break;
      }
      case "talbot": {
        this.sandstone(ctx, v, x, top + h * 0.35, w, h * 0.65, stone);
        ctx.fillStyle = mix("#6b5d52", "#262531", v.dark * 0.6);
        ctx.beginPath();
        ctx.moveTo(x - 2, top + h * 0.36);
        ctx.lineTo(x + w / 2, top);
        ctx.lineTo(x + w + 2, top + h * 0.36);
        ctx.closePath();
        ctx.fill();
        this.arches(ctx, v, x + w * 0.1, top + h * 0.5, w * 0.8, h * 0.3, 5);
        break;
      }
      case "alumni": {
        this.sandstone(ctx, v, x, top + h * 0.12, w, h * 0.88, stone);
        // Stepped gable parapet and one great arched window.
        ctx.fillStyle = "#e6d3a8";
        ctx.beginPath();
        ctx.moveTo(x + w * 0.3, top + h * 0.12);
        ctx.lineTo(x + w * 0.5, top);
        ctx.lineTo(x + w * 0.7, top + h * 0.12);
        ctx.closePath();
        ctx.fill();
        this.arches(ctx, v, x + w * 0.36, top + h * 0.25, w * 0.28, h * 0.5, 1);
        this.windowRow(ctx, v, x + w * 0.06, top + h * 0.45, w * 0.24, h * 0.16, 2, seed);
        this.windowRow(ctx, v, x + w * 0.7, top + h * 0.45, w * 0.24, h * 0.16, 2, seed + 3);
        break;
      }
      case "stadium": {
        // Grandstand with floodlights and a purple scoreboard.
        const standTop = base - h * 0.42;
        ctx.fillStyle = mix("#9aa0aa", "#2b2f3b", v.dark * 0.7);
        ctx.beginPath();
        ctx.moveTo(x, base);
        ctx.lineTo(x + w * 0.08, standTop);
        ctx.lineTo(x + w * 0.92, standTop);
        ctx.lineTo(x + w, base);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = "rgba(91, 42, 154, 0.55)";
        for (let i = 1; i < 5; i++) {
          const y = standTop + (base - standTop) * (i / 5);
          ctx.fillRect(x + w * 0.05, y, w * 0.9, Math.max(1.5, u * 0.4));
        }
        ctx.fillStyle = mix("#3b2266", "#1a1030", v.dark * 0.4);
        roundRect(ctx, x + w * 0.38, base - h * 0.72, w * 0.24, h * 0.26, 3);
        ctx.fill();
        ctx.fillStyle = "#ffffff";
        ctx.font = `700 ${Math.max(7, h * 0.14)}px ${FONT}`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText("W", x + w * 0.5, base - h * 0.59);
        for (const fx of [0.06, 0.94]) {
          const px = x + w * fx;
          ctx.fillStyle = mix("#7d828c", "#2b2f3b", v.dark * 0.6);
          ctx.fillRect(px - 1, top + h * 0.08, 2.2, h * 0.92 - h * 0.42);
          ctx.fillStyle = v.dark > 0.3 ? "#fff6d6" : "#d9dde3";
          ctx.fillRect(px - u * 2.2, top, u * 4.4, u * 2.2);
          if (v.dark > 0.3) {
            const glow = ctx.createRadialGradient(px, top + u, 1, px, top + u, u * 14);
            glow.addColorStop(0, `rgba(255, 246, 214, ${v.dark * 0.5})`);
            glow.addColorStop(1, "rgba(255, 246, 214, 0)");
            ctx.fillStyle = glow;
            ctx.fillRect(px - u * 14, top - u * 13, u * 28, u * 28);
          }
        }
        break;
      }
    }
  }

  private sandstone(
    ctx: CanvasRenderingContext2D,
    v: View,
    x: number,
    y: number,
    w: number,
    h: number,
    stone: CanvasPattern | null,
  ) {
    ctx.fillStyle = stone ?? "#dcc89c";
    ctx.fillRect(x, y, w, h);
    // Farther away than the tower: a touch of haze.
    ctx.fillStyle = rgba(mix(v.skyBottom, "#ffffff", 0.2), 0.22);
    ctx.fillRect(x, y, w, h);
    if (v.dark > 0) {
      ctx.fillStyle = `rgba(12, 14, 34, ${v.dark * 0.55})`;
      ctx.fillRect(x, y, w, h);
    }
    if (v.warm > 0) {
      ctx.fillStyle = rgba("#ff9a55", v.warm * 0.15);
      ctx.fillRect(x, y, w, h);
    }
  }

  private crenellate(
    ctx: CanvasRenderingContext2D,
    v: View,
    x: number,
    y: number,
    w: number,
    u: number,
  ) {
    ctx.fillStyle = mix("#e6d3a8", "#3a3546", v.dark * 0.6);
    const mw = u * 2;
    for (let mx = x; mx < x + w - mw / 2; mx += mw * 2)
      ctx.fillRect(mx, y - mw * 0.8, mw, mw * 0.8);
  }

  private windowRow(
    ctx: CanvasRenderingContext2D,
    v: View,
    x: number,
    y: number,
    w: number,
    h: number,
    count: number,
    seed: number,
  ) {
    const step = w / count;
    for (let i = 0; i < count; i++) {
      const lit = v.dark > 0.25 && this.windowsLit[(seed * 7 + i) % this.windowsLit.length];
      ctx.fillStyle = lit
        ? `rgba(255, 214, 140, ${0.5 + v.dark * 0.5})`
        : mix("#3d4c66", "#1a2030", v.dark * 0.6);
      ctx.fillRect(x + i * step + step * 0.18, y, step * 0.64, h);
    }
  }

  private arches(
    ctx: CanvasRenderingContext2D,
    v: View,
    x: number,
    y: number,
    w: number,
    h: number,
    count: number,
  ) {
    const step = w / count;
    for (let i = 0; i < count; i++) {
      const ax = x + i * step + step * 0.2;
      const aw = step * 0.6;
      ctx.fillStyle =
        v.dark > 0.25
          ? `rgba(255, 214, 140, ${0.45 + v.dark * 0.4})`
          : mix("#3d4c66", "#1a2030", v.dark);
      ctx.beginPath();
      ctx.moveTo(ax, y + h);
      ctx.lineTo(ax, y + aw / 2);
      ctx.arc(ax + aw / 2, y + aw / 2, aw / 2, Math.PI, 0);
      ctx.lineTo(ax + aw, y + h);
      ctx.closePath();
      ctx.fill();
    }
  }

  private label(ctx: CanvasRenderingContext2D, v: View, text: string, x: number, y: number) {
    // Only near the ground, where the buildings are the backdrop.
    const alpha = clamp(1 - (v.cam - 35) / 45, 0, 1);
    if (alpha <= 0 || y < 4) return;
    ctx.save();
    ctx.globalAlpha = alpha * 0.92;
    ctx.font = `600 11px ${FONT}`;
    const tw = ctx.measureText(text).width + 12;
    x = clamp(x, tw / 2 + 4, v.W - tw / 2 - 4);
    ctx.fillStyle = "rgba(30, 16, 56, 0.72)";
    roundRect(ctx, x - tw / 2, y - 16, tw, 17, 8.5);
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, x, y - 7.5);
    ctx.restore();
  }
}
