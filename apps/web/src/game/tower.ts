/**
 * University College tower, drawn on the world plane (metres up, pixels across).
 * Collegiate Gothic: sandstone blocks, corner buttresses with setbacks, a pointed
 * doorway, lancet windows, a louvred belfry, battlements and corner pinnacles,
 * with a purple flag on top. Height plaques every 25 m show how far you climbed.
 */
import { TOWER_HEIGHT_M } from "@goose/core";
import { FONT, clamp, mix, rgba, rng, roundRect, type View } from "./world";

export const PARAPET_M = 215;
const MERLON_BASE_M = TOWER_HEIGHT_M - 6;
const STRING_COURSES = [28, 75, 150, PARAPET_M];
const LANCETS: [number, number][] = [
  [34, 48],
  [55, 69],
  [84, 110],
  [127, 144],
];
const BELFRY: [number, number] = [158, 207];

export class Tower {
  private pattern: CanvasPattern | null = null;
  private tileH = 0;
  private patternK = 0;
  private lit = new Map<string, number>();

  /** Sandstone tile sized to the current scale; shared with the campus wings. */
  stone(ctx: CanvasRenderingContext2D, k: number, dpr: number): CanvasPattern | null {
    this.ensurePattern(ctx, k, dpr);
    return this.pattern;
  }

  private ensurePattern(ctx: CanvasRenderingContext2D, k: number, dpr: number) {
    if (this.pattern && this.patternK === k) return;
    const blockH = Math.max(6, k * 1.3);
    const blockW = blockH * 2.3;
    const tileW = Math.round(blockW * 3);
    const tileH = Math.round(blockH * 4);
    const c = document.createElement("canvas");
    c.width = Math.ceil(tileW * dpr);
    c.height = Math.ceil(tileH * dpr);
    const t = c.getContext("2d")!;
    t.scale(dpr, dpr);
    t.fillStyle = "#b89f72";
    t.fillRect(0, 0, tileW, tileH);
    const r = rng(1922);
    const tones = ["#dcc699", "#d3bb8c", "#e3d0a6", "#cdb383", "#d8c193"];
    for (let row = 0; row < 4; row++) {
      const off = row % 2 ? blockW / 2 : 0;
      for (let col = -1; col < 4; col++) {
        const x = col * blockW + off;
        const y = row * blockH;
        t.fillStyle = tones[Math.floor(r() * tones.length)]!;
        t.fillRect(x + 0.6, y + 0.6, blockW - 1.2, blockH - 1.2);
        // Weathering: soft top light, darker bottom edge, speckles.
        t.fillStyle = "rgba(255, 255, 255, 0.12)";
        t.fillRect(x + 0.6, y + 0.6, blockW - 1.2, 1.2);
        t.fillStyle = "rgba(90, 60, 20, 0.12)";
        t.fillRect(x + 0.6, y + blockH - 2, blockW - 1.2, 1.4);
        for (let s = 0; s < 6; s++) {
          t.fillStyle = r() < 0.5 ? "rgba(120, 90, 50, 0.18)" : "rgba(255, 245, 220, 0.18)";
          t.fillRect(x + r() * blockW, y + r() * blockH, 1, 1);
        }
      }
    }
    this.pattern = t.createPattern(c, "repeat");
    this.tileH = tileH;
    this.patternK = k;
  }

  draw(ctx: CanvasRenderingContext2D, v: View, dpr: number) {
    const { k, towerX: X, towerW: w } = v;
    this.ensurePattern(ctx, k, dpr);
    const left = X - w / 2;
    const yBase = v.y(0);
    const yParapetTop = v.y(MERLON_BASE_M);
    const visible = (a: number, b: number) => v.y(b) < v.H + 40 && v.y(a) > -40;

    // Shaft.
    const shaftTop = Math.max(-10, yParapetTop);
    const shaftBottom = Math.min(v.H + 10, yBase);
    if (shaftBottom > shaftTop && this.pattern) {
      this.pattern.setTransform(new DOMMatrix().translate(left, yBase % this.tileH).scale(1 / dpr));
      ctx.fillStyle = this.pattern;
      ctx.fillRect(left, shaftTop, w, shaftBottom - shaftTop);
      this.shade(ctx, v, left, shaftTop, w, shaftBottom - shaftTop);
    }

    // Corner buttresses with setbacks.
    const piers: [number, number, number][] = [
      [0, 75, 0.13],
      [75, 150, 0.115],
      [150, MERLON_BASE_M, 0.1],
    ];
    for (const [a, b, frac] of piers) {
      if (!visible(a, b)) continue;
      const pw = w * frac;
      const top = Math.max(-10, v.y(b));
      const bottom = Math.min(v.H + 10, v.y(a));
      for (const side of [-1, 1]) {
        const x = side < 0 ? left - 3 : left + w - pw + 3;
        if (this.pattern) {
          ctx.fillStyle = this.pattern;
          ctx.fillRect(x, top, pw, bottom - top);
        }
        ctx.fillStyle = side < 0 ? "rgba(255, 244, 214, 0.16)" : "rgba(40, 24, 10, 0.24)";
        ctx.fillRect(x, top, pw, bottom - top);
        ctx.fillStyle = side < 0 ? "rgba(40, 24, 10, 0.25)" : "rgba(255, 244, 214, 0.1)";
        ctx.fillRect(side < 0 ? x + pw - 2 : x, top, 2, bottom - top);
      }
      // Sloped cap where the pier steps in.
      if (b < MERLON_BASE_M) {
        const yb = v.y(b);
        for (const side of [-1, 1]) {
          const x = side < 0 ? left - 3 : left + w - pw + 3;
          ctx.fillStyle = "#efdfb8";
          ctx.beginPath();
          ctx.moveTo(x, yb);
          ctx.lineTo(x + pw, yb);
          ctx.lineTo(side < 0 ? x + pw : x + pw * 0.25, yb - k * 1.6);
          ctx.lineTo(side < 0 ? x + pw * 0.75 : x, yb - k * 1.6);
          ctx.fill();
        }
      }
    }

    // String courses (horizontal ledges).
    for (const m of STRING_COURSES) {
      if (!visible(m - 1, m + 1)) continue;
      const y = v.y(m);
      const h = Math.max(4, k * 0.9);
      ctx.fillStyle = "#ecdcb4";
      ctx.fillRect(left - 6, y - h, w + 12, h);
      ctx.fillStyle = "rgba(255, 255, 255, 0.35)";
      ctx.fillRect(left - 6, y - h, w + 12, 1.5);
      ctx.fillStyle = "rgba(60, 35, 10, 0.28)";
      ctx.fillRect(left - 4, y, w + 8, Math.max(2, h * 0.5));
    }

    // Doorway and the great window above it.
    if (visible(0, 28)) {
      this.door(ctx, v, X, w);
      this.window(ctx, v, X, w * 0.46, 16.5, 26, 3, "great");
    }
    // Lancet pairs.
    LANCETS.forEach(([a, b], i) => {
      if (!visible(a, b)) return;
      const gap = w * 0.09;
      const ww = w * (i === 2 ? 0.16 : 0.14);
      this.window(ctx, v, X - gap / 2 - ww / 2, ww, a, b, 1, `l${i}a`);
      this.window(ctx, v, X + gap / 2 + ww / 2, ww, a, b, 1, `l${i}b`);
    });
    // Carved crest on the memorial stage.
    if (visible(113, 123)) {
      const top = v.y(122);
      const sh = 8 * k;
      const sw = Math.min(w * 0.22, sh * 0.85);
      ctx.fillStyle = "#eadbb3";
      ctx.beginPath();
      ctx.moveTo(X - sw / 2, top);
      ctx.lineTo(X + sw / 2, top);
      ctx.lineTo(X + sw / 2, top + sh * 0.55);
      ctx.quadraticCurveTo(X + sw / 2, top + sh * 0.9, X, top + sh);
      ctx.quadraticCurveTo(X - sw / 2, top + sh * 0.9, X - sw / 2, top + sh * 0.55);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = "rgba(90, 60, 25, 0.4)";
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.fillStyle = "rgba(91, 42, 154, 0.75)";
      ctx.fillRect(X - sw * 0.32, top + sh * 0.18, sw * 0.64, sh * 0.16);
    }
    // Belfry openings with louvres.
    if (visible(BELFRY[0], BELFRY[1])) {
      const gap = w * 0.1;
      const ow = w * 0.22;
      for (const side of [-1, 1]) this.belfry(ctx, v, X + side * (gap / 2 + ow / 2), ow);
    }
    // Corbel table under the parapet.
    if (visible(PARAPET_M - 4, PARAPET_M + 1)) {
      const y = v.y(PARAPET_M) + Math.max(2, k * 0.45);
      const n = Math.max(6, Math.round(w / 14));
      const cw = w / n;
      ctx.fillStyle = "rgba(60, 35, 10, 0.3)";
      for (let i = 0; i < n; i++) {
        ctx.beginPath();
        ctx.arc(left + cw * (i + 0.5), y, cw * 0.32, 0, Math.PI);
        ctx.fill();
      }
    }
    // Battlements: merlons with open embrasures between them.
    if (visible(MERLON_BASE_M, TOWER_HEIGHT_M)) {
      const n = 7;
      const mw = w / (n * 2 - 1);
      const top = v.y(TOWER_HEIGHT_M);
      for (let i = 0; i < n; i++) {
        const x = left + i * 2 * mw;
        if (this.pattern) {
          ctx.fillStyle = this.pattern;
          ctx.fillRect(x, top, mw, yParapetTop - top);
        }
        ctx.fillStyle = "#efdfb8";
        ctx.fillRect(x - 1, top - 2, mw + 2, 3);
        this.shade(ctx, v, x, top, mw, yParapetTop - top);
      }
    }
    // Corner pinnacles.
    if (visible(PARAPET_M, 268)) {
      const pw = w * 0.15;
      for (const side of [-1, 1]) {
        const cx = side < 0 ? left + pw / 2 - 4 : left + w - pw / 2 + 4;
        const top = v.y(TOWER_HEIGHT_M + 6);
        const bottom = v.y(PARAPET_M);
        const grad = ctx.createLinearGradient(cx - pw / 2, 0, cx + pw / 2, 0);
        grad.addColorStop(0, "#ead7ab");
        grad.addColorStop(0.5, "#d6bf8f");
        grad.addColorStop(1, "#a98f63");
        ctx.fillStyle = grad;
        ctx.fillRect(cx - pw / 2, top, pw, bottom - top);
        ctx.fillStyle = "rgba(60, 35, 10, 0.25)";
        for (const m of [228, 240]) ctx.fillRect(cx - pw / 2, v.y(m), pw, 2);
        // Spire.
        ctx.fillStyle = mix("#c9b183", "#8a7350", 0.3);
        ctx.beginPath();
        ctx.moveTo(cx - pw / 2 - 2, top);
        ctx.lineTo(cx + pw / 2 + 2, top);
        ctx.lineTo(cx, v.y(TOWER_HEIGHT_M + 19));
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = "rgba(255, 250, 230, 0.35)";
        ctx.beginPath();
        ctx.moveTo(cx - pw / 2 - 2, top);
        ctx.lineTo(cx, top);
        ctx.lineTo(cx, v.y(TOWER_HEIGHT_M + 19));
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = "#e8c95a";
        ctx.beginPath();
        ctx.arc(cx, v.y(TOWER_HEIGHT_M + 19.5), 2.4, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    // Flag.
    if (visible(TOWER_HEIGHT_M, TOWER_HEIGHT_M + 40)) this.flag(ctx, v, X);

    // Ivy creeping up the base.
    if (visible(0, 22)) {
      const r = rng(3);
      for (let i = 0; i < 70; i++) {
        const m = r() ** 1.6 * 20;
        const x = left - 2 + r() * w * 0.32;
        ctx.fillStyle = ["#3f7b3a", "#4f9142", "#356a33"][i % 3]!;
        ctx.beginPath();
        ctx.arc(x, v.y(m), 2 + r() * 3.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Height plaques every 25 m.
    ctx.font = `700 ${clamp(k * 1.15, 10, 13)}px ${FONT}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (let m = 25; m < TOWER_HEIGHT_M; m += 25) {
      const y = v.y(m);
      if (y < -20 || y > v.H + 20) continue;
      const tx = left + w + 4 + 20;
      ctx.fillStyle = "rgba(255, 255, 255, 0.55)";
      ctx.fillRect(left + w - 8, y - 0.75, 14, 1.5);
      ctx.fillStyle = "rgba(26, 14, 48, 0.72)";
      roundRect(ctx, tx - 19, y - 9, 38, 18, 9);
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.fillText(`${m} m`, tx, y + 0.5);
    }
  }

  /** Daylight from the left, warm tint at sunset, deep blue at night. */
  private shade(
    ctx: CanvasRenderingContext2D,
    v: View,
    x: number,
    y: number,
    w: number,
    h: number,
  ) {
    const g = ctx.createLinearGradient(x, 0, x + w, 0);
    g.addColorStop(0, "rgba(255, 246, 220, 0.18)");
    g.addColorStop(0.45, "rgba(255, 246, 220, 0)");
    g.addColorStop(1, "rgba(50, 28, 10, 0.26)");
    ctx.fillStyle = g;
    ctx.fillRect(x, y, w, h);
    if (v.warm > 0) {
      ctx.fillStyle = rgba("#ff9a55", v.warm * 0.2);
      ctx.fillRect(x, y, w, h);
    }
    if (v.dark > 0) {
      ctx.fillStyle = rgba("#1a1540", v.dark * 0.55);
      ctx.fillRect(x, y, w, h);
    }
  }

  private archPath(
    ctx: CanvasRenderingContext2D,
    cx: number,
    ww: number,
    yTop: number,
    yBottom: number,
  ) {
    const r = ww * 0.95;
    const springY = yTop + ww * 0.85;
    ctx.beginPath();
    ctx.moveTo(cx - ww / 2, yBottom);
    ctx.lineTo(cx - ww / 2, springY);
    ctx.arcTo(cx - ww / 2, yTop + ww * 0.25, cx, yTop, r * 0.6);
    ctx.lineTo(cx, yTop);
    ctx.arcTo(cx + ww / 2, yTop + ww * 0.25, cx + ww / 2, springY, r * 0.6);
    ctx.lineTo(cx + ww / 2, yBottom);
    ctx.closePath();
  }

  private window(
    ctx: CanvasRenderingContext2D,
    v: View,
    cx: number,
    ww: number,
    a: number,
    b: number,
    lights: number,
    key: string,
  ) {
    const yTop = v.y(b);
    const yBottom = v.y(a);
    // Stone surround.
    ctx.fillStyle = "#eee0bd";
    this.archPath(ctx, cx, ww + 6, yTop - 3, yBottom + 2);
    ctx.fill();
    // Glass reflecting the sky, warm light at night.
    let lit = this.lit.get(key);
    if (lit === undefined) {
      lit = Math.random();
      this.lit.set(key, lit);
    }
    const glow = v.dark > 0.15 && lit < 0.7;
    const g = ctx.createLinearGradient(0, yTop, 0, yBottom);
    if (glow) {
      g.addColorStop(0, mix("#3b4a72", "#ffd27a", v.dark));
      g.addColorStop(1, mix("#2a3550", "#ff9f45", v.dark));
    } else {
      g.addColorStop(0, mix("#9cc6f0", v.skyBottom, 0.35));
      g.addColorStop(0.45, "#3a5d8f");
      g.addColorStop(1, "#1d2a45");
    }
    ctx.fillStyle = g;
    this.archPath(ctx, cx, ww, yTop, yBottom);
    ctx.fill();
    if (glow) {
      ctx.save();
      ctx.shadowColor = rgba("#ffbe5c", v.dark);
      ctx.shadowBlur = 14;
      ctx.fill();
      ctx.restore();
    }
    // Mullions and transoms.
    ctx.strokeStyle = "#e9dab4";
    ctx.lineWidth = Math.max(1.5, ww * 0.06);
    ctx.beginPath();
    for (let i = 1; i <= lights; i++) {
      const x = cx - ww / 2 + (ww / (lights + 1)) * i;
      ctx.moveTo(x, yTop + ww * 0.3);
      ctx.lineTo(x, yBottom);
    }
    const transom = yTop + (yBottom - yTop) * 0.55;
    ctx.moveTo(cx - ww / 2, transom);
    ctx.lineTo(cx + ww / 2, transom);
    ctx.stroke();
    // Glint.
    ctx.fillStyle = "rgba(255, 255, 255, 0.22)";
    ctx.beginPath();
    ctx.moveTo(cx - ww * 0.35, yBottom - 2);
    ctx.lineTo(cx - ww * 0.1, yBottom - 2);
    ctx.lineTo(cx + ww * 0.25, yTop + ww * 0.6);
    ctx.lineTo(cx, yTop + ww * 0.6);
    ctx.fill();
  }

  private belfry(ctx: CanvasRenderingContext2D, v: View, cx: number, ow: number) {
    const yTop = v.y(BELFRY[1]);
    const yBottom = v.y(BELFRY[0]);
    ctx.fillStyle = "#eee0bd";
    this.archPath(ctx, cx, ow + 8, yTop - 4, yBottom + 3);
    ctx.fill();
    const g = ctx.createLinearGradient(0, yTop, 0, yBottom);
    g.addColorStop(0, "#1b1530");
    g.addColorStop(1, "#2d2440");
    ctx.fillStyle = g;
    this.archPath(ctx, cx, ow, yTop, yBottom);
    ctx.fill();
    ctx.save();
    this.archPath(ctx, cx, ow, yTop, yBottom);
    ctx.clip();
    const slat = Math.max(5, v.k * 1.6);
    for (let y = yTop + ow * 0.6; y < yBottom; y += slat) {
      ctx.fillStyle = "#6b5a46";
      ctx.fillRect(cx - ow / 2, y, ow, slat * 0.45);
      ctx.fillStyle = "rgba(255, 230, 190, 0.18)";
      ctx.fillRect(cx - ow / 2, y, ow, 1);
    }
    ctx.restore();
  }

  private door(ctx: CanvasRenderingContext2D, v: View, X: number, w: number) {
    const dw = w * 0.34;
    const yTop = v.y(13.5);
    const yBottom = v.y(0);
    ctx.fillStyle = "#efe1bd";
    this.archPath(ctx, X, dw + 12, yTop - 6, yBottom);
    ctx.fill();
    ctx.fillStyle = "#d9c595";
    this.archPath(ctx, X, dw + 5, yTop - 2.5, yBottom);
    ctx.fill();
    const g = ctx.createLinearGradient(X - dw / 2, 0, X + dw / 2, 0);
    g.addColorStop(0, "#6b3d22");
    g.addColorStop(0.5, "#8a5230");
    g.addColorStop(1, "#5a321b");
    ctx.fillStyle = g;
    this.archPath(ctx, X, dw, yTop, yBottom);
    ctx.fill();
    ctx.strokeStyle = "rgba(30, 15, 5, 0.6)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(X, yTop + 2);
    ctx.lineTo(X, yBottom);
    for (const f of [0.45, 0.75]) {
      const y = yTop + (yBottom - yTop) * f;
      ctx.moveTo(X - dw / 2, y);
      ctx.lineTo(X + dw / 2, y);
    }
    ctx.stroke();
    ctx.fillStyle = "#e3b94e";
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(X + side * dw * 0.12, yTop + (yBottom - yTop) * 0.6, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
    // Lanterns beside the door, lit at dusk.
    for (const side of [-1, 1]) {
      const lx = X + side * (dw / 2 + 14);
      const ly = v.y(8);
      if (v.dark > 0.05) {
        const glow = ctx.createRadialGradient(lx, ly, 0, lx, ly, 26);
        glow.addColorStop(0, rgba("#ffd27a", 0.7 * v.dark));
        glow.addColorStop(1, rgba("#ffd27a", 0));
        ctx.fillStyle = glow;
        ctx.fillRect(lx - 26, ly - 26, 52, 52);
      }
      ctx.fillStyle = "#2b2420";
      ctx.fillRect(lx - 4, ly - 6, 8, 11);
      ctx.fillStyle = mix("#f5e7b5", "#ffd27a", v.dark);
      ctx.fillRect(lx - 2.5, ly - 4, 5, 7);
    }
  }

  private flag(ctx: CanvasRenderingContext2D, v: View, X: number) {
    const base = v.y(TOWER_HEIGHT_M);
    const top = v.y(TOWER_HEIGHT_M + 38);
    ctx.strokeStyle = "#d9d3c7";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(X, base);
    ctx.lineTo(X, top);
    ctx.stroke();
    ctx.fillStyle = "#f1d35c";
    ctx.beginPath();
    ctx.arc(X, top - 2, 3.5, 0, Math.PI * 2);
    ctx.fill();
    const fw = clamp(v.towerW * 0.42, 50, 90);
    const fh = fw * 0.6;
    const y0 = top + 4;
    const wave = (x: number) => Math.sin(v.t * 4.2 - x * 0.09) * (x / fw) * 5;
    ctx.beginPath();
    ctx.moveTo(X + 1, y0);
    for (let x = 0; x <= fw; x += 4) ctx.lineTo(X + 1 + x, y0 + wave(x));
    for (let x = fw; x >= 0; x -= 4) ctx.lineTo(X + 1 + x, y0 + fh + wave(x));
    ctx.closePath();
    const g = ctx.createLinearGradient(X, y0, X + fw, y0 + fh);
    g.addColorStop(0, "#5b2a9a");
    g.addColorStop(1, "#7d45c8");
    ctx.fillStyle = g;
    ctx.fill();
    // A simple goose-foot emblem.
    const cx = X + 1 + fw * 0.45;
    const cy = y0 + fh / 2 + wave(fw * 0.45);
    ctx.fillStyle = "rgba(255, 255, 255, 0.92)";
    ctx.beginPath();
    ctx.moveTo(cx, cy - fh * 0.25);
    ctx.lineTo(cx - fh * 0.24, cy + fh * 0.2);
    ctx.lineTo(cx, cy + fh * 0.08);
    ctx.lineTo(cx + fh * 0.24, cy + fh * 0.2);
    ctx.closePath();
    ctx.fill();
  }
}
