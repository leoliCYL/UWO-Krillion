/**
 * The foot of the tower: University College's wings, trees, the lawn on UC
 * Hill, lamp posts, students walking to class and grazing geese.
 */
import { drawGoose } from "./goose";
import { clamp, mix, rgba, rng, type View } from "./world";

const WING_TOP_M = 22;

interface Tree {
  /** Offset from the tower centre, in tower widths. */
  rel: number;
  height: number;
  color: string;
  phase: number;
}

interface Walker {
  depth: number;
  x: number;
  speed: number;
  shirt: string;
  skin: string;
  hair: string;
  pack: string;
}

interface LawnGoose {
  depth: number;
  x: number;
  dir: number;
  next: number;
  phase: number;
}

export class Campus {
  private backTrees: Tree[];
  private walkers: Walker[];
  private geese: LawnGoose[];
  private lastT = 0;

  constructor() {
    const r = rng(1878); // Western was founded in 1878
    const greens = ["#3e7f3a", "#4b9142", "#367035", "#5aa04a"];
    const autumn = ["#d8862e", "#c75b2c", "#e3b53c"];
    this.backTrees = Array.from({ length: 16 }, (_, i) => ({
      rel: (i % 2 ? 1 : -1) * (0.75 + Math.floor(i / 2) * 0.55 + r() * 0.25),
      height: 24 + r() * 10,
      color: r() < 0.25 ? autumn[Math.floor(r() * 3)]! : greens[Math.floor(r() * 4)]!,
      phase: r() * 6,
    }));
    const shirts = [
      "#5b2a9a",
      "#5b2a9a",
      "#7d45c8",
      "#ffffff",
      "#2f2f38",
      "#5b2a9a",
      "#e2445c",
      "#3d7bd9",
    ];
    const skins = ["#f1c7a5", "#d9a178", "#a86b45", "#7a4a2c", "#f6d5bb"];
    const hairs = ["#2a1d14", "#5b3a22", "#c9a45c", "#111111", "#8a4a26"];
    this.walkers = Array.from({ length: 9 }, () => ({
      depth: 14 + r() * 110,
      x: r(),
      speed: (r() < 0.5 ? -1 : 1) * (0.012 + r() * 0.02),
      shirt: shirts[Math.floor(r() * shirts.length)]!,
      skin: skins[Math.floor(r() * skins.length)]!,
      hair: hairs[Math.floor(r() * hairs.length)]!,
      pack: ["#2b3a55", "#7a2e2e", "#3d5a3a", "#222222"][Math.floor(r() * 4)]!,
    }));
    this.walkers.sort((a, b) => a.depth - b.depth);
    this.geese = Array.from({ length: 5 }, () => ({
      depth: 20 + r() * 90,
      x: 0.1 + r() * 0.8,
      dir: r() < 0.5 ? -1 : 1,
      next: r() * 4,
      phase: r() * 10,
    }));
  }

  /** Trees behind the building and the two wings. Call before drawing the tower. */
  /** Trees behind the wings. Call first; the rest of campus stands in front of them. */
  drawTrees(ctx: CanvasRenderingContext2D, v: View) {
    const yBase = v.y(0);
    if (v.y(36) > v.H + 20) return;
    for (const tree of this.backTrees) {
      const x = v.towerX + tree.rel * v.towerW * 1.25;
      if (x < -120 || x > v.W + 120) continue;
      this.tree(ctx, v, x, yBase, tree.height, tree.color, tree.phase);
    }
  }

  /** University College's two wings. Call before drawing the tower. */
  drawBack(ctx: CanvasRenderingContext2D, v: View, stone: CanvasPattern | null) {
    const yBase = v.y(0);
    if (v.y(36) > v.H + 20) return;
    // Wings either side of the tower.
    const top = v.y(WING_TOP_M);
    for (const side of [-1, 1]) {
      const x0 = side < 0 ? -20 : v.towerX + v.towerW / 2;
      const x1 = side < 0 ? v.towerX - v.towerW / 2 : v.W + 20;
      if (stone) {
        ctx.fillStyle = stone;
        ctx.fillRect(x0, top, x1 - x0, yBase - top);
      }
      const g = ctx.createLinearGradient(0, top, 0, yBase);
      g.addColorStop(0, "rgba(255, 245, 220, 0.12)");
      g.addColorStop(1, "rgba(60, 35, 10, 0.18)");
      ctx.fillStyle = g;
      ctx.fillRect(x0, top, x1 - x0, yBase - top);
      // Shadow cast by the tower onto the right wing.
      if (side > 0) {
        const sg = ctx.createLinearGradient(x0, 0, x0 + 40, 0);
        sg.addColorStop(0, "rgba(40, 20, 5, 0.35)");
        sg.addColorStop(1, "rgba(40, 20, 5, 0)");
        ctx.fillStyle = sg;
        ctx.fillRect(x0, top, 40, yBase - top);
      }
      if (v.warm > 0) {
        ctx.fillStyle = rgba("#ff9a55", v.warm * 0.18);
        ctx.fillRect(x0, top, x1 - x0, yBase - top);
      }
      // Parapet with crenellations.
      const merlonW = v.k * 2.2;
      ctx.fillStyle = "#e6d3a8";
      ctx.fillRect(x0, top - v.k * 0.6, x1 - x0, v.k * 0.6);
      for (
        let x = side < 0 ? x1 - merlonW : x0;
        side < 0 ? x > x0 - merlonW : x < x1;
        x += side * merlonW * 2
      ) {
        ctx.fillRect(x, top - v.k * 2.4, merlonW, v.k * 1.9);
      }
      // Two rows of windows.
      const step = v.k * 9;
      const ww = v.k * 3.2;
      for (const [a, b] of [
        [3, 9],
        [12, 18.5],
      ] as const) {
        const wt = v.y(b);
        const wb = v.y(a);
        for (let i = 0; ; i++) {
          const cx = side < 0 ? x1 - step * (i + 0.6) : x0 + step * (i + 0.6);
          if (cx < x0 - step || cx > x1 + step) break;
          ctx.fillStyle = "#efe1bd";
          ctx.fillRect(cx - ww / 2 - 2, wt - 2, ww + 4, wb - wt + 3);
          const glass = ctx.createLinearGradient(0, wt, 0, wb);
          const lit = v.dark > 0.2 && (i + a) % 3 !== 0;
          glass.addColorStop(
            0,
            lit ? mix("#3b4a72", "#ffd27a", v.dark) : mix("#9cc6f0", v.skyBottom, 0.3),
          );
          glass.addColorStop(1, lit ? mix("#2a3550", "#ffaa55", v.dark) : "#24365a");
          ctx.fillStyle = glass;
          ctx.fillRect(cx - ww / 2, wt, ww, wb - wt);
          ctx.fillStyle = "#e9dab4";
          ctx.fillRect(cx - 0.75, wt, 1.5, wb - wt);
          ctx.fillRect(cx - ww / 2, wt + (wb - wt) * 0.45, ww, 1.5);
        }
      }
      if (v.dark > 0) {
        ctx.fillStyle = rgba("#1a1540", v.dark * 0.5);
        ctx.fillRect(x0, top - v.k * 2.4, x1 - x0, yBase - top + v.k * 2.4);
      }
    }
  }

  /** Lawn, path and life on UC Hill. Call after the tower. */
  drawGround(ctx: CanvasRenderingContext2D, v: View) {
    const yBase = v.y(0);
    const dt = clamp(v.t - this.lastT, 0, 0.1);
    this.lastT = v.t;
    if (yBase > v.H + 10) return;
    const bottom = v.H;
    // Mown lawn with stripes.
    const lawn = ctx.createLinearGradient(0, yBase, 0, bottom);
    lawn.addColorStop(0, mix("#69b04f", "#16251a", v.dark * 0.8));
    lawn.addColorStop(1, mix("#4f9a3e", "#101c14", v.dark * 0.8));
    ctx.fillStyle = lawn;
    ctx.fillRect(0, yBase, v.W, bottom - yBase);
    ctx.fillStyle = rgba("#ffffff", 0.05 * (1 - v.dark));
    for (let x = -v.W; x < v.W * 2; x += 46) {
      ctx.beginPath();
      ctx.moveTo(v.towerX + (x - v.towerX) * 0.35, yBase);
      ctx.lineTo(v.towerX + (x + 23 - v.towerX) * 0.35, yBase);
      ctx.lineTo(x + 23, bottom + 200);
      ctx.lineTo(x, bottom + 200);
      ctx.fill();
    }
    // Shadow line at the foot of the building.
    ctx.fillStyle = "rgba(20, 40, 15, 0.35)";
    ctx.fillRect(0, yBase, v.W, 4);
    // Stone path from the door, widening toward the viewer.
    const doorW = v.towerW * 0.34;
    const pathBottomW = v.towerW * 1.1;
    const depth = Math.min(bottom - yBase, 400);
    ctx.fillStyle = mix("#e2d3b3", "#2a2a33", v.dark * 0.7);
    ctx.beginPath();
    ctx.moveTo(v.towerX - doorW / 2, yBase);
    ctx.lineTo(v.towerX + doorW / 2, yBase);
    ctx.lineTo(v.towerX + pathBottomW / 2, yBase + depth);
    ctx.lineTo(v.towerX - pathBottomW / 2, yBase + depth);
    ctx.fill();
    ctx.strokeStyle = rgba("#9c8a66", 0.35);
    ctx.lineWidth = 1;
    for (let d = 10; d < depth; d += 14 + d * 0.15) {
      const half = doorW / 2 + ((pathBottomW - doorW) / 2) * (d / depth);
      ctx.beginPath();
      ctx.moveTo(v.towerX - half, yBase + d);
      ctx.lineTo(v.towerX + half, yBase + d);
      ctx.stroke();
    }
    // Flower beds along the building.
    for (const side of [-1, 1]) {
      const x0 = side < 0 ? 0 : v.towerX + v.towerW / 2 + 6;
      const x1 = side < 0 ? v.towerX - v.towerW / 2 - 6 : v.W;
      ctx.fillStyle = mix("#3c6b2f", "#101a12", v.dark * 0.8);
      ctx.fillRect(x0, yBase + 2, x1 - x0, 7);
      const r = rng(side + 5);
      for (let x = x0 + 4; x < x1; x += 7) {
        ctx.fillStyle = ["#b35cff", "#ffd24a", "#ff6b8a", "#ffffff"][Math.floor(r() * 4)]!;
        ctx.beginPath();
        ctx.arc(x + r() * 3, yBase + 4 + r() * 4, 1.7, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    // Lamp posts.
    for (const [rel, d] of [
      [-1.05, 38],
      [1.05, 38],
      [-1.4, 120],
      [1.4, 120],
    ] as const) {
      const x = v.towerX + rel * v.towerW * (1 + d / 200);
      const yb = yBase + d;
      if (yb > bottom + 40) continue;
      const s = 1 + d / 140;
      ctx.fillStyle = "#2a2730";
      ctx.fillRect(x - 1.5 * s, yb - 42 * s, 3 * s, 42 * s);
      ctx.fillRect(x - 5 * s, yb - 46 * s, 10 * s, 6 * s);
      ctx.fillStyle = mix("#f3e6bf", "#ffd27a", v.dark);
      ctx.fillRect(x - 3.5 * s, yb - 45 * s, 7 * s, 4 * s);
      if (v.dark > 0.05) {
        const glow = ctx.createRadialGradient(x, yb - 43 * s, 0, x, yb - 43 * s, 40 * s);
        glow.addColorStop(0, rgba("#ffd27a", 0.55 * v.dark));
        glow.addColorStop(1, rgba("#ffd27a", 0));
        ctx.fillStyle = glow;
        ctx.fillRect(x - 40 * s, yb - 83 * s, 80 * s, 80 * s);
      }
      // A purple banner on the lamp post.
      ctx.fillStyle = "#5b2a9a";
      ctx.fillRect(x + 1.5 * s, yb - 36 * s, 7 * s, 12 * s);
    }
    // Geese grazing.
    for (const g of this.geese) {
      g.next -= dt;
      if (g.next < 0) {
        g.next = 2 + Math.random() * 5;
        g.dir = Math.random() < 0.5 ? -1 : 1;
      }
      const walking = g.next > 1.2 && g.next < 2.6;
      if (walking) g.x = clamp(g.x + g.dir * dt * 0.02, 0.04, 0.96);
      const yb = yBase + g.depth;
      if (yb > bottom + 20) continue;
      const size = 16 + g.depth * 0.08;
      drawGoose(ctx, g.x * v.W, yb, size, {
        mood: "idle",
        t: v.t,
        phase: g.phase,
        flip: g.dir < 0,
        dressed: false,
      });
    }
    // Students walking to class.
    for (const w of this.walkers) {
      w.x = (((w.x + w.speed * dt) % 1.2) + 1.2) % 1.2;
      const yb = yBase + w.depth;
      if (yb > bottom + 30) continue;
      this.person(ctx, (w.x - 0.1) * v.W, yb, 0.75 + w.depth / 160, w, v.t);
    }
  }

  private tree(
    ctx: CanvasRenderingContext2D,
    v: View,
    x: number,
    yBase: number,
    heightM: number,
    color: string,
    phase: number,
  ) {
    const h = heightM * v.k;
    const sway = Math.sin(v.t * 0.9 + phase) * 2;
    const c = mix(color, "#0d1611", v.dark * 0.75);
    ctx.fillStyle = mix("#5a3e28", "#1a120c", v.dark * 0.7);
    ctx.fillRect(x - h * 0.035, yBase - h * 0.45, h * 0.07, h * 0.45);
    const crowns: [number, number, number][] = [
      [0, 0.62, 0.3],
      [-0.17, 0.5, 0.24],
      [0.18, 0.52, 0.25],
      [0.02, 0.78, 0.22],
    ];
    crowns.forEach(([dx, dy, r], i) => {
      ctx.fillStyle = i === 3 ? mix(c, "#ffffff", 0.12) : i === 0 ? c : mix(c, "#000000", 0.12);
      ctx.beginPath();
      ctx.arc(x + dx * h + sway * dy, yBase - dy * h, r * h, 0, Math.PI * 2);
      ctx.fill();
    });
  }

  private person(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    s: number,
    w: Walker,
    t: number,
  ) {
    const step = Math.sin(t * 7 + x) * 2.5 * s;
    const dir = Math.sign(w.speed);
    ctx.fillStyle = "rgba(0, 0, 0, 0.18)";
    ctx.beginPath();
    ctx.ellipse(x, y, 6 * s, 1.8 * s, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#2c3e5c";
    ctx.lineWidth = 2.6 * s;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(x, y - 9 * s);
    ctx.lineTo(x + step, y);
    ctx.moveTo(x, y - 9 * s);
    ctx.lineTo(x - step, y);
    ctx.stroke();
    ctx.fillStyle = w.pack;
    ctx.fillRect(x - dir * 5 * s - 2.5 * s, y - 18 * s, 5 * s, 7 * s);
    ctx.fillStyle = w.shirt;
    ctx.beginPath();
    ctx.ellipse(x, y - 14 * s, 4.2 * s, 6 * s, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = w.skin;
    ctx.beginPath();
    ctx.arc(x, y - 22.5 * s, 3.4 * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = w.hair;
    ctx.beginPath();
    ctx.arc(x - dir * 0.5 * s, y - 23.5 * s, 3.5 * s, Math.PI * 1.05, Math.PI * 1.95);
    ctx.fill();
  }
}
