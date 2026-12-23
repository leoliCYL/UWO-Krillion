/**
 * London, Ontario seen from UC Tower: a perspective ground plane that opens up
 * as the goose climbs. The horizon stays at eye level, so the higher you are,
 * the more of the city spreads out below it: the Thames winding past campus,
 * Richmond Street running downtown, Forest City tree canopy, and the downtown
 * skyline with Canada Life Place.
 *
 * World units are metres: X is lateral (right is positive), D is distance from
 * the tower. Layout is stylized, not a map.
 */
import { FONT, clamp, mix, rgba, rng, roundRect, type View } from "./world";

interface Pt {
  X: number;
  D: number;
}

interface Tree extends Pt {
  r: number;
  color: string;
}

interface House extends Pt {
  w: number;
  color: string;
  lit: boolean;
}

interface Building extends Pt {
  w: number;
  h: number;
  color: string;
  kind?: "tallest" | "arena" | "campus";
  seed: number;
}

interface Road {
  name?: string;
  pts: Pt[];
  width: number;
}

// The Thames North Branch runs right past Western's campus and meets the
// South Branch at the Forks, by downtown.
const RIVER: Pt[] = [
  { X: -1600, D: 120 },
  { X: -700, D: 210 },
  { X: -150, D: 330 },
  { X: 250, D: 520 },
  { X: 320, D: 800 },
  { X: 80, D: 1150 },
  { X: -260, D: 1500 },
  { X: -330, D: 1850 },
  { X: -120, D: 2150 },
  { X: -380, D: 2500 },
  { X: -900, D: 2900 },
  { X: -1700, D: 3400 },
];
const RIVER_SOUTH: Pt[] = [
  { X: -150, D: 2170 },
  { X: 300, D: 2650 },
  { X: 900, D: 2950 },
  { X: 1800, D: 3300 },
];

const ROADS: Road[] = [
  {
    name: "Richmond St",
    width: 16,
    pts: [
      { X: 180, D: 140 },
      { X: 260, D: 1200 },
      { X: 330, D: 2300 },
      { X: 360, D: 4200 },
    ],
  },
  {
    name: "Western Rd",
    width: 12,
    pts: [
      { X: -420, D: 140 },
      { X: -480, D: 1100 },
      { X: -600, D: 4200 },
    ],
  },
  {
    name: "Oxford St",
    width: 14,
    pts: [
      { X: -4000, D: 1350 },
      { X: 4000, D: 1350 },
    ],
  },
  {
    width: 10,
    pts: [
      { X: -4000, D: 700 },
      { X: 4000, D: 720 },
    ],
  },
  {
    name: "Dundas St",
    width: 12,
    pts: [
      { X: -4000, D: 2330 },
      { X: 4000, D: 2330 },
    ],
  },
  {
    width: 10,
    pts: [
      { X: 900, D: 300 },
      { X: 1100, D: 4200 },
    ],
  },
  {
    width: 10,
    pts: [
      { X: -1300, D: 300 },
      { X: -1500, D: 4200 },
    ],
  },
];

const DOWNTOWN: Omit<Building, "seed">[] = [
  { X: -260, D: 2420, w: 50, h: 70, color: "#a3b0bd" },
  { X: -120, D: 2350, w: 50, h: 95, color: "#8fa3b8" },
  { X: -40, D: 2560, w: 80, h: 55, color: "#b6a58c" },
  { X: 40, D: 2260, w: 44, h: 125, color: "#5f7891" },
  { X: 125, D: 2400, w: 58, h: 175, color: "#2f4257", kind: "tallest" },
  { X: 225, D: 2300, w: 46, h: 110, color: "#a9b6c3" },
  { X: 300, D: 2520, w: 70, h: 72, color: "#c4b49a" },
  { X: 380, D: 2360, w: 40, h: 140, color: "#71849a" },
  { X: 470, D: 2460, w: 55, h: 92, color: "#9aaab9" },
  { X: 560, D: 2300, w: 38, h: 62, color: "#b8a58b" },
  { X: 660, D: 2500, w: 44, h: 80, color: "#8798aa" },
  { X: 250, D: 2150, w: 150, h: 26, color: "#7c8ea0", kind: "arena" },
];

const TREE_GREENS = ["#3f7d3a", "#4a8c3f", "#356f35", "#5a9a45", "#2f6431"];
const AUTUMN = ["#d9822b", "#c2552b", "#e0b33a"];
const ROOFS = ["#8b8f98", "#6f6a66", "#9a6b55", "#7b8088", "#a8a39a", "#5d6470"];

function distToPolyline(p: Pt, line: Pt[]): number {
  let best = Infinity;
  for (let i = 0; i < line.length - 1; i++) {
    const a = line[i]!;
    const b = line[i + 1]!;
    const dx = b.X - a.X;
    const dd = b.D - a.D;
    const t = clamp(((p.X - a.X) * dx + (p.D - a.D) * dd) / (dx * dx + dd * dd), 0, 1);
    best = Math.min(best, Math.hypot(p.X - (a.X + dx * t), p.D - (a.D + dd * t)));
  }
  return best;
}

function densify(line: Pt[], step: number): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i < line.length - 1; i++) {
    const a = line[i]!;
    const b = line[i + 1]!;
    const n = Math.max(1, Math.ceil(Math.hypot(b.X - a.X, b.D - a.D) / step));
    for (let j = 0; j < n; j++)
      out.push({ X: a.X + ((b.X - a.X) * j) / n, D: a.D + ((b.D - a.D) * j) / n });
  }
  out.push(line[line.length - 1]!);
  return out;
}

const inDowntown = (p: Pt) => p.X > -400 && p.X < 800 && p.D > 2050 && p.D < 2700;

export class City {
  private trees: Tree[] = [];
  private houses: House[] = [];
  private buildings: Building[];
  private river = densify(RIVER, 60);
  private riverSouth = densify(RIVER_SOUTH, 60);
  private roads = ROADS.map((r) => ({ ...r, pts: densify(r.pts, 120) }));

  constructor() {
    const r = rng(1855); // London was incorporated as a city in 1855
    while (this.trees.length < 1100) {
      const p = { X: (r() - 0.5) * 7000, D: 140 + r() ** 1.4 * 4600 };
      if (inDowntown(p) || distToPolyline(p, RIVER) < 50 || distToPolyline(p, RIVER_SOUTH) < 50)
        continue;
      const autumn = r() < 0.13;
      this.trees.push({
        ...p,
        r: 7 + r() * 8,
        color: autumn
          ? AUTUMN[Math.floor(r() * AUTUMN.length)]!
          : TREE_GREENS[Math.floor(r() * TREE_GREENS.length)]!,
      });
    }
    while (this.houses.length < 650) {
      const p = { X: (r() - 0.5) * 6000, D: 600 + r() * 3800 };
      if (inDowntown(p) || distToPolyline(p, RIVER) < 90 || distToPolyline(p, RIVER_SOUTH) < 90)
        continue;
      this.houses.push({
        ...p,
        w: 10 + r() * 8,
        color: ROOFS[Math.floor(r() * ROOFS.length)]!,
        lit: r() < 0.45,
      });
    }
    const campus: Omit<Building, "seed">[] = [];
    for (let i = 0; i < 9; i++) {
      const p = { X: (r() - 0.5) * 1300, D: 170 + r() * 420 };
      if (Math.abs(p.X) < 90 || distToPolyline(p, RIVER) < 70) continue;
      campus.push({ ...p, w: 40 + r() * 50, h: 14 + r() * 16, color: "#d8c49a", kind: "campus" });
    }
    this.trees.sort((a, b) => b.D - a.D);
    this.houses.sort((a, b) => b.D - a.D);
    this.buildings = [...DOWNTOWN, ...campus]
      .map((b, i) => ({ ...b, seed: i * 97 + 13 }))
      .sort((a, b) => b.D - a.D);
  }

  draw(ctx: CanvasRenderingContext2D, v: View) {
    const { W, H, horizonY } = v;
    const eye = v.cam + 14;
    const fy = H * 1.15;
    const fx = W * 1.05;
    const dMin = (fy * eye) / (H + 60 - horizonY);
    const px = (p: Pt) => W / 2 + (fx * p.X) / p.D;
    const py = (p: Pt) => horizonY + (fy * eye) / p.D;
    const night = v.dark;

    // Ground: haze at the horizon, Forest City green below.
    const ground = ctx.createLinearGradient(0, horizonY, 0, H);
    const hazeColor = mix(v.skyBottom, "#86a58b", 0.45);
    ground.addColorStop(0, mix(hazeColor, "#1b2030", night * 0.75));
    ground.addColorStop(0.35, mix("#5e8f57", "#121a22", night * 0.8));
    ground.addColorStop(1, mix("#4a8043", "#0d141b", night * 0.8));
    ctx.fillStyle = ground;
    ctx.fillRect(0, horizonY, W, H - horizonY);

    // Distant tree line on the horizon.
    ctx.fillStyle = mix(mix(v.skyBottom, "#5b7d63", 0.55), "#141a26", night * 0.7);
    ctx.beginPath();
    ctx.moveTo(0, horizonY + 2);
    for (let x = 0; x <= W; x += 6) {
      const bump =
        Math.sin(x * 0.09) * 1.6 + Math.sin(x * 0.023 + 1) * 2.4 + Math.sin(x * 0.31) * 0.8;
      ctx.lineTo(x, horizonY - 2.5 - bump);
    }
    ctx.lineTo(W, horizonY + 4);
    ctx.lineTo(0, horizonY + 4);
    ctx.fill();

    // River.
    const water = mix(mix(v.skyBottom, "#2f74b5", 0.55), "#16233a", night * 0.6);
    for (const line of [this.river, this.riverSouth])
      this.drawRibbon(ctx, line, 34, water, dMin, px, py, fx);

    // Roads, with cars.
    const roadColor = mix("#cfc6b4", "#2c303a", night * 0.85);
    for (const road of this.roads)
      this.drawLine(ctx, road.pts, road.width, roadColor, dMin, px, py, fx);
    this.drawCars(ctx, v, dMin, px, py, fx);
    this.drawStadium(ctx, v, dMin, px, py);

    // Houses: roof rectangles, a few lit windows at dusk.
    for (const h of this.houses) {
      if (h.D < dMin) continue;
      const x = px(h);
      if (x < -20 || x > W + 20) continue;
      const y = py(h);
      const w = Math.max(0.8, (fx * h.w) / h.D);
      const d = Math.max(0.6, (fy * eye * 10) / (h.D * h.D));
      ctx.fillStyle = mix(h.color, "#151922", night * 0.7);
      ctx.fillRect(x - w / 2, y - d, w, d);
      if (night > 0.2 && h.lit) {
        ctx.fillStyle = `rgba(255, 210, 120, ${night * 0.9})`;
        ctx.fillRect(x - 0.6, y - d * 0.5, 1.3, 1.3);
      }
    }

    // Trees and buildings, far to near.
    let ti = 0;
    for (const b of this.buildings) {
      while (ti < this.trees.length && this.trees[ti]!.D > b.D)
        this.drawTree(ctx, this.trees[ti++]!, dMin, px, py, fx, night, W);
      this.drawBuilding(ctx, b, v, dMin, px, py, fx, fy);
    }
    while (ti < this.trees.length)
      this.drawTree(ctx, this.trees[ti++]!, dMin, px, py, fx, night, W);

    // Atmospheric haze toward the horizon.
    const haze = ctx.createLinearGradient(0, horizonY - 4, 0, horizonY + H * 0.22);
    haze.addColorStop(0, rgba(mix(v.skyBottom, "#ffffff", 0.1), 0.85 - night * 0.35));
    haze.addColorStop(1, rgba(v.skyBottom, 0));
    ctx.fillStyle = haze;
    ctx.fillRect(0, horizonY - 4, W, H * 0.22 + 4);

    this.drawLabels(ctx, v, dMin, px, py, fy, eye);
  }

  /** Western Alumni Stadium's field, seen from above: purple end zones, a W at centre. */
  private drawStadium(
    ctx: CanvasRenderingContext2D,
    v: View,
    dMin: number,
    px: (p: Pt) => number,
    py: (p: Pt) => number,
  ) {
    const X0 = 330;
    const X1 = 440;
    const D0 = 300;
    const D1 = 360;
    if (D0 < dMin) return;
    const night = v.dark;
    const quad = (x0: number, x1: number, d0: number, d1: number, color: string) => {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(px({ X: x0, D: d0 }), py({ X: x0, D: d0 }));
      ctx.lineTo(px({ X: x1, D: d0 }), py({ X: x1, D: d0 }));
      ctx.lineTo(px({ X: x1, D: d1 }), py({ X: x1, D: d1 }));
      ctx.lineTo(px({ X: x0, D: d1 }), py({ X: x0, D: d1 }));
      ctx.closePath();
      ctx.fill();
    };
    // Stands on both long sides, then the turf.
    quad(X0 - 8, X1 + 8, D0 - 14, D0 - 2, mix("#9aa0aa", "#262a35", night * 0.7));
    quad(X0 - 8, X1 + 8, D1 + 2, D1 + 14, mix("#9aa0aa", "#262a35", night * 0.7));
    quad(X0, X1, D0, D1, mix("#3f9a4a", "#173322", night * 0.6));
    quad(X0, X0 + 10, D0, D1, mix("#5b2a9a", "#2a1450", night * 0.5));
    quad(X1 - 10, X1, D0, D1, mix("#5b2a9a", "#2a1450", night * 0.5));
    ctx.strokeStyle = rgba("#ffffff", 0.75 - night * 0.3);
    ctx.lineWidth = 0.8;
    for (let x = X0 + 10; x <= X1 - 10; x += 10) {
      ctx.beginPath();
      ctx.moveTo(px({ X: x, D: D0 }), py({ X: x, D: D0 }));
      ctx.lineTo(px({ X: x, D: D1 }), py({ X: x, D: D1 }));
      ctx.stroke();
    }
    const cx = px({ X: (X0 + X1) / 2, D: (D0 + D1) / 2 });
    const cy = py({ X: (X0 + X1) / 2, D: (D0 + D1) / 2 });
    const size = Math.max(5, (v.W * 1.05 * 14) / ((D0 + D1) / 2));
    ctx.fillStyle = rgba("#ffffff", 0.85);
    ctx.font = `700 ${size}px ${FONT}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(1, 0.45);
    ctx.fillText("W", 0, 0);
    ctx.restore();
    if (night > 0.3) {
      const glow = ctx.createRadialGradient(cx, cy, 2, cx, cy, size * 5);
      glow.addColorStop(0, `rgba(255, 246, 214, ${night * 0.35})`);
      glow.addColorStop(1, "rgba(255, 246, 214, 0)");
      ctx.fillStyle = glow;
      ctx.fillRect(cx - size * 5, cy - size * 5, size * 10, size * 10);
    }
  }

  private drawRibbon(
    ctx: CanvasRenderingContext2D,
    line: Pt[],
    width: number,
    color: string,
    dMin: number,
    px: (p: Pt) => number,
    py: (p: Pt) => number,
    fx: number,
  ) {
    const left: [number, number][] = [];
    const right: [number, number][] = [];
    for (let i = 0; i < line.length; i++) {
      const p = line[i]!;
      if (p.D < dMin) continue;
      const a = line[Math.max(0, i - 1)]!;
      const b = line[Math.min(line.length - 1, i + 1)]!;
      const len = Math.hypot(b.X - a.X, b.D - a.D) || 1;
      const nx = -(b.D - a.D) / len;
      const nd = (b.X - a.X) / len;
      const l = { X: p.X + (nx * width) / 2, D: Math.max(dMin, p.D + (nd * width) / 2) };
      const r = { X: p.X - (nx * width) / 2, D: Math.max(dMin, p.D - (nd * width) / 2) };
      left.push([px(l), py(l)]);
      right.push([px(r), py(r)]);
    }
    if (left.length < 2) return;
    ctx.fillStyle = color;
    ctx.beginPath();
    left.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    for (let i = right.length - 1; i >= 0; i--) ctx.lineTo(right[i]![0], right[i]![1]);
    ctx.closePath();
    ctx.fill();
    // Sparkle line down the middle.
    ctx.strokeStyle = rgba("#ffffff", 0.22);
    ctx.lineWidth = 1;
    ctx.beginPath();
    let started = false;
    for (const p of line) {
      if (p.D < dMin) continue;
      const x = px(p);
      const y = py(p);
      if (started) ctx.lineTo(x, y);
      else ctx.moveTo(x, y);
      started = true;
    }
    ctx.stroke();
    void fx;
  }

  private drawLine(
    ctx: CanvasRenderingContext2D,
    pts: Pt[],
    width: number,
    color: string,
    dMin: number,
    px: (p: Pt) => number,
    py: (p: Pt) => number,
    fx: number,
  ) {
    ctx.strokeStyle = color;
    ctx.lineCap = "round";
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i]!;
      const b = pts[i + 1]!;
      if (a.D < dMin && b.D < dMin) continue;
      const aa = a.D < dMin ? { X: a.X + ((b.X - a.X) * (dMin - a.D)) / (b.D - a.D), D: dMin } : a;
      const bb = b.D < dMin ? { X: a.X + ((b.X - a.X) * (dMin - a.D)) / (b.D - a.D), D: dMin } : b;
      const mid = (aa.D + bb.D) / 2;
      ctx.lineWidth = Math.max(0.6, (fx * width) / mid);
      ctx.beginPath();
      ctx.moveTo(px(aa), py(aa));
      ctx.lineTo(px(bb), py(bb));
      ctx.stroke();
    }
  }

  private drawCars(
    ctx: CanvasRenderingContext2D,
    v: View,
    dMin: number,
    px: (p: Pt) => number,
    py: (p: Pt) => number,
    fx: number,
  ) {
    const lanes = [this.roads[0]!, this.roads[2]!, this.roads[4]!];
    lanes.forEach((road, li) => {
      const pts = road.pts;
      for (let c = 0; c < 9; c++) {
        const dir = c % 2 ? 1 : -1;
        let s = (c / 9 + dir * v.t * (0.006 + li * 0.002)) % 1;
        if (s < 0) s += 1;
        const fi = s * (pts.length - 1);
        const i = Math.floor(fi);
        const a = pts[i]!;
        const b = pts[Math.min(pts.length - 1, i + 1)]!;
        const p = { X: a.X + (b.X - a.X) * (fi - i), D: a.D + (b.D - a.D) * (fi - i) };
        if (p.D < dMin) continue;
        const x = px(p);
        const y = py(p);
        const size = clamp((fx * 5) / p.D, 0.8, 4);
        if (v.dark > 0.25) {
          ctx.fillStyle =
            dir > 0 ? `rgba(255, 236, 170, ${v.dark})` : `rgba(255, 80, 70, ${v.dark})`;
          ctx.beginPath();
          ctx.arc(x, y, size * 0.8, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.fillStyle = ["#e84a4a", "#ffffff", "#3a6bd6", "#f2c230", "#2b2b2b"][c % 5]!;
          ctx.fillRect(x - size / 2, y - size / 2, size, size * 0.7);
        }
      }
    });
  }

  private drawTree(
    ctx: CanvasRenderingContext2D,
    t: Tree,
    dMin: number,
    px: (p: Pt) => number,
    py: (p: Pt) => number,
    fx: number,
    night: number,
    W: number,
  ) {
    if (t.D < dMin) return;
    const x = px(t);
    if (x < -30 || x > W + 30) return;
    const y = py(t);
    const r = Math.max(0.7, (fx * t.r) / t.D);
    const c = mix(t.color, "#0e1612", night * 0.75);
    ctx.fillStyle = mix(c, "#000000", 0.25);
    ctx.beginPath();
    ctx.arc(x, y - r * 0.6, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = c;
    ctx.beginPath();
    ctx.arc(x - r * 0.2, y - r * 0.85, r * 0.78, 0, Math.PI * 2);
    ctx.fill();
  }

  private drawBuilding(
    ctx: CanvasRenderingContext2D,
    b: Building,
    v: View,
    dMin: number,
    px: (p: Pt) => number,
    py: (p: Pt) => number,
    fx: number,
    fy: number,
  ) {
    if (b.D < dMin) return;
    const x = px(b);
    const base = py(b);
    const w = (fx * b.w) / b.D;
    const h = (fy * b.h) / b.D;
    if (x + w < -10 || x - w > v.W + 10) return;
    const night = v.dark;
    const left = x - w / 2;
    const top = base - h;
    const side = w * 0.28;

    if (b.kind === "arena") {
      ctx.fillStyle = mix(mix(b.color, "#20283a", night * 0.6), "#000000", 0.2);
      ctx.fillRect(left + w, top, side, h);
      ctx.fillStyle = mix(b.color, "#1a2230", night * 0.6);
      ctx.fillRect(left, top, w, h);
      ctx.fillStyle = mix("#d9dee6", "#3a4152", night * 0.6);
      ctx.beginPath();
      ctx.ellipse(x + side / 2, top, w / 2 + side / 2, h * 0.45, 0, Math.PI, 0);
      ctx.fill();
      if (night > 0.2) {
        ctx.fillStyle = `rgba(255, 220, 150, ${night * 0.8})`;
        ctx.fillRect(left + 2, top + h * 0.45, w - 4, Math.max(1, h * 0.12));
      }
      return;
    }

    const face = mix(b.color, "#141a26", night * 0.55);
    // Side wall for depth (light comes from the left).
    ctx.fillStyle = mix(face, "#000000", 0.28);
    ctx.beginPath();
    ctx.moveTo(left + w, base);
    ctx.lineTo(left + w + side, base - side * 0.35);
    ctx.lineTo(left + w + side, top - side * 0.35);
    ctx.lineTo(left + w, top);
    ctx.fill();
    const grad = ctx.createLinearGradient(0, top, 0, base);
    grad.addColorStop(0, mix(face, "#ffffff", 0.18 * (1 - night)));
    grad.addColorStop(1, face);
    ctx.fillStyle = grad;
    ctx.fillRect(left, top, w, h);
    // Roof.
    ctx.fillStyle =
      b.kind === "campus" ? mix("#6d8a73", "#1d2a24", night * 0.6) : mix(face, "#ffffff", 0.25);
    ctx.beginPath();
    ctx.moveTo(left, top);
    ctx.lineTo(left + w, top);
    ctx.lineTo(left + w + side, top - side * 0.35);
    ctx.lineTo(left + side, top - side * 0.35);
    ctx.fill();

    // Windows.
    const rows = Math.floor(b.h / 4);
    const cols = Math.max(2, Math.floor(b.w / 6));
    const cw = w / cols;
    const rh = h / rows;
    if (cw > 1.6 && rh > 1.6 && b.kind !== "campus") {
      const r = rng(b.seed);
      for (let row = 0; row < rows; row++) {
        for (let col = 0; col < cols; col++) {
          const lit = r() < 0.55;
          if (night > 0.15) {
            if (!lit) continue;
            ctx.fillStyle = `rgba(255, 214, 140, ${night * (0.6 + 0.4 * r())})`;
          } else {
            ctx.fillStyle = rgba("#dfeaf5", 0.25 + r() * 0.2);
          }
          ctx.fillRect(
            left + col * cw + cw * 0.22,
            top + row * rh + rh * 0.25,
            cw * 0.56,
            rh * 0.5,
          );
        }
      }
    }
    if (b.kind === "tallest") {
      // Rooftop mast with an aircraft beacon.
      const mastH = h * 0.12;
      ctx.strokeStyle = face;
      ctx.lineWidth = Math.max(1, w * 0.05);
      ctx.beginPath();
      ctx.moveTo(x, top);
      ctx.lineTo(x, top - mastH);
      ctx.stroke();
      if (Math.sin(v.t * 3) > 0) {
        ctx.fillStyle = "#ff3b3b";
        ctx.beginPath();
        ctx.arc(x, top - mastH, Math.max(1.2, w * 0.06), 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  private drawLabels(
    ctx: CanvasRenderingContext2D,
    v: View,
    dMin: number,
    px: (p: Pt) => number,
    py: (p: Pt) => number,
    fy: number,
    eye: number,
  ) {
    const alpha = clamp((v.cam - 230) / 90, 0, 1);
    if (alpha <= 0) return;
    const tallest = this.buildings.find((b) => b.kind === "tallest")!;
    const labels: { text: string; x: number; y: number }[] = [];
    if (tallest.D >= dMin)
      labels.push({
        text: "Downtown London",
        x: px(tallest),
        y: py(tallest) - (fy * tallest.h) / tallest.D - 14,
      });
    const riverPt = this.river.find((p) => p.D > Math.max(dMin * 1.3, 900));
    if (riverPt) labels.push({ text: "Thames River", x: px(riverPt), y: py(riverPt) });
    const road = this.roads[0]!.pts.find((p) => p.D > Math.max(dMin * 1.5, 1500));
    if (road && v.cam > 330) labels.push({ text: "Richmond St", x: px(road), y: py(road) });
    void eye;

    ctx.font = `600 12px ${FONT}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (const l of labels) {
      if (l.x < 30 || l.x > v.W - 30 || l.y < v.horizonY - 60 || l.y > v.H - 10) continue;
      const tw = ctx.measureText(l.text).width + 14;
      ctx.globalAlpha = alpha;
      ctx.fillStyle = "rgba(20, 14, 40, 0.62)";
      roundRect(ctx, l.x - tw / 2, l.y - 10, tw, 20, 10);
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.fillText(l.text, l.x, l.y + 0.5);
      ctx.globalAlpha = 1;
    }
  }
}
