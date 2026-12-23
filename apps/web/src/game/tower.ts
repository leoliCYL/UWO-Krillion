/**
 * Procedural pixel art for University College: a Collegiate Gothic tower in
 * warm sandstone (lancet windows, string courses, a tall belfry raised for
 * a carillon, battlements with corner pinnacles) flanked by the main
 * building's wings. Baked once to canvases; the scene only blits them.
 */
import { TOWER_HEIGHT_M } from "@goose/core";

export const PX_PER_M = 2.2;
export const TOWER_TOP_PX = Math.round(TOWER_HEIGHT_M * PX_PER_M); // parapet line
export const TOWER_BODY_W = 46;
export const TOWER_CANVAS_W = 64;
const TOP_EXTRA = 30; // pinnacles above the parapet
export const TOWER_CANVAS_H = TOWER_TOP_PX + TOP_EXTRA;
const BODY_X = (TOWER_CANVAS_W - TOWER_BODY_W) / 2; // 9

export const WING_W = 150;
export const WING_H = 74;

const STONE = ["#cdb88e", "#c6b085", "#d4c197", "#c9b388", "#bfa97f"];
const MORTAR = "#a8936b";
const LIGHT = "#e3d2a8";
const SHADOW = "#9c875f";
const DEEP = "#7e6b4a";
const GLASS = "#2a2242";
const GLASS_LIGHT = "#3f3563";
const DOOR = "#4a2f22";

/** A window position (in tower-canvas pixels from the bottom), so the scene can light it at night. */
export interface WindowRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

function hash(x: number, y: number): number {
  let h = (x * 374761393 + y * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

class Painter {
  readonly ctx: CanvasRenderingContext2D;
  constructor(
    readonly canvas: HTMLCanvasElement,
    readonly height: number,
  ) {
    this.ctx = canvas.getContext("2d")!;
  }
  /** Fill a rect given in bottom-up coordinates. */
  rect(x: number, yBottom: number, w: number, h: number, color: string) {
    this.ctx.fillStyle = color;
    this.ctx.fillRect(x, this.height - yBottom - h, w, h);
  }
  px(x: number, yBottom: number, color: string) {
    this.rect(x, yBottom, 1, 1, color);
  }
}

function stoneWall(p: Painter, x0: number, y0: number, w: number, h: number, seed: number) {
  const BLOCK_H = 4;
  for (let row = 0; row * BLOCK_H < h; row++) {
    const y = y0 + row * BLOCK_H;
    const rowH = Math.min(BLOCK_H, y0 + h - y);
    const offset = row % 2 === 0 ? 0 : 4;
    for (let bx = -offset; bx < w; bx += 8) {
      const x = Math.max(0, bx);
      const bw = Math.min(8, w - x, bx + 8 - x);
      if (bw <= 0) continue;
      const color = STONE[Math.floor(hash(x0 + bx + seed, y) * STONE.length)]!;
      p.rect(x0 + x, y, bw, rowH, color);
      p.rect(x0 + x, y, bw, 1, MORTAR); // bed joint
      p.rect(x0 + x, y, 1, rowH, MORTAR); // head joint
      if (hash(x0 + bx, y + seed) > 0.85) p.px(x0 + x + 3, y + 2, LIGHT); // weathering speck
    }
  }
}

/** Pointed (lancet) window, bottom-left at (x, y). */
function lancet(p: Painter, x: number, y: number, w: number, h: number, windows: WindowRect[]) {
  // Surround (lighter dressed stone).
  p.rect(x - 1, y - 1, w + 2, h - 2, LIGHT);
  p.rect(x, y, w, h - 3, GLASS);
  // Pointed head.
  const mid = Math.floor(w / 2);
  for (let i = 0; i < 3; i++) {
    const inset = i + 1;
    if (w - 2 * inset > 0) p.rect(x + inset, y + h - 3 + i, w - 2 * inset, 1, GLASS);
  }
  p.px(x + mid, y + h, LIGHT);
  // Mullion glint and sill.
  p.rect(x + 1, y + 2, 1, Math.max(1, h - 7), GLASS_LIGHT);
  p.rect(x - 1, y - 2, w + 2, 1, SHADOW);
  windows.push({ x, y, w, h: h - 2 });
}

export interface BakedTower {
  canvas: HTMLCanvasElement;
  windows: WindowRect[];
}

export function bakeTower(): BakedTower {
  const canvas = document.createElement("canvas");
  canvas.width = TOWER_CANVAS_W;
  canvas.height = TOWER_CANVAS_H;
  const p = new Painter(canvas, TOWER_CANVAS_H);
  const windows: WindowRect[] = [];
  const top = TOWER_TOP_PX;

  // Main shaft.
  stoneWall(p, BODY_X, 0, TOWER_BODY_W, top, 11);

  // Corner buttresses: lit left, shaded right, with set-backs.
  const BUT = 6;
  for (const [x, edge, face] of [
    [BODY_X, LIGHT, "#d8c59c"],
    [BODY_X + TOWER_BODY_W - BUT, SHADOW, "#b29d73"],
  ] as const) {
    p.rect(x, 0, BUT, top, face);
    p.rect(x === BODY_X ? x : x + BUT - 1, 0, 1, top, edge);
    for (let y = 0; y < top; y += 4) p.rect(x, y, BUT, 1, MORTAR);
    for (const setback of [120, 260, 400]) {
      p.rect(x, setback, BUT, 2, LIGHT);
      p.rect(x, setback - 1, BUT, 1, DEEP);
    }
  }

  // String courses (horizontal mouldings).
  for (const y of [70, 190, 330, 360, 500]) {
    p.rect(BODY_X - 1, y, TOWER_BODY_W + 2, 2, LIGHT);
    p.rect(BODY_X - 1, y - 1, TOWER_BODY_W + 2, 1, DEEP);
  }

  // Entrance: a Gothic arched doorway with steps.
  const doorW = 16;
  const doorX = BODY_X + (TOWER_BODY_W - doorW) / 2;
  p.rect(doorX - 2, 0, doorW + 4, 30, LIGHT);
  p.rect(doorX, 0, doorW, 24, DOOR);
  for (let i = 0; i < 4; i++) p.rect(doorX + 1 + i, 24 + i, doorW - 2 - 2 * i, 1, DOOR);
  p.rect(doorX + doorW / 2 - 1, 0, 1, 26, "#2e1c14");
  p.px(doorX + 4, 11, "#c9a24a");
  p.px(doorX + doorW - 5, 11, "#c9a24a");
  p.rect(doorX - 6, 0, doorW + 12, 2, "#b5a27c");

  // Lancet window pairs up the shaft.
  const pairX = BODY_X + 12;
  for (const y of [86, 140, 210, 262, 300]) {
    lancet(p, pairX, y, 7, 18, windows);
    lancet(p, pairX + 15, y, 7, 18, windows);
  }

  // Belfry: two tall louvred openings raised for a carillon.
  const belfryY = 380;
  const belfryH = 104;
  for (const x of [BODY_X + 9, BODY_X + 25]) {
    p.rect(x - 2, belfryY - 2, 16, belfryH, LIGHT);
    p.rect(x, belfryY, 12, belfryH - 6, "#1d1830");
    for (let i = 0; i < 4; i++)
      p.rect(x + 1 + i, belfryY + belfryH - 6 + i, 10 - 2 * i, 1, "#1d1830");
    for (let y = belfryY + 4; y < belfryY + belfryH - 10; y += 5) {
      p.rect(x + 1, y, 10, 2, "#4b4060"); // louvres
    }
    p.rect(x - 2, belfryY - 3, 16, 1, DEEP);
    windows.push({ x, y: belfryY, w: 12, h: belfryH - 6 });
  }

  // Parapet with battlements.
  p.rect(BODY_X - 2, top - 6, TOWER_BODY_W + 4, 6, LIGHT);
  p.rect(BODY_X - 2, top - 7, TOWER_BODY_W + 4, 1, DEEP);
  for (let x = BODY_X - 2; x < BODY_X + TOWER_BODY_W + 2; x += 7) {
    p.rect(x, top, 4, 6, STONE[0]!);
    p.rect(x, top + 5, 4, 1, LIGHT);
    p.rect(x + 3, top, 1, 6, SHADOW);
  }

  // Corner pinnacles.
  for (const x of [BODY_X - 3, BODY_X + TOWER_BODY_W - 5]) {
    p.rect(x, top - 6, 8, 14, "#d2bf95");
    p.rect(x + 7, top - 6, 1, 14, SHADOW);
    for (let i = 0; i < 4; i++)
      p.rect(x + 1 + i, top + 8 + i * 3, 6 - 2 * i, 3, i % 2 ? LIGHT : "#cbb78c");
    p.rect(x + 3, top + 20, 2, 4, LIGHT);
    p.px(x + 3, top + 24, "#e9dcb8");
    p.px(x + 4, top + 25, "#e9dcb8");
  }

  return { canvas, windows };
}

/** One wing of the main building (drawn to the right of the tower; flip for the left). */
export function bakeWing(): BakedTower {
  const canvas = document.createElement("canvas");
  canvas.width = WING_W;
  canvas.height = WING_H + 8;
  const H = WING_H + 8;
  const p = new Painter(canvas, H);
  const windows: WindowRect[] = [];

  stoneWall(p, 0, 0, WING_W, WING_H, 7);
  // Cornice and parapet.
  p.rect(0, WING_H - 6, WING_W, 2, LIGHT);
  p.rect(0, WING_H - 7, WING_W, 1, DEEP);
  for (let x = 2; x < WING_W - 2; x += 7) {
    p.rect(x, WING_H, 4, 5, STONE[1]!);
    p.rect(x, WING_H + 4, 4, 1, LIGHT);
  }
  // End bay with a little turret.
  p.rect(WING_W - 14, 0, 14, WING_H + 4, "#c9b48a");
  p.rect(WING_W - 1, 0, 1, WING_H + 4, SHADOW);
  for (let x = WING_W - 14; x < WING_W; x += 5) p.rect(x, WING_H + 4, 3, 4, LIGHT);

  // Two storeys of windows.
  for (const y of [10, 40]) {
    for (let x = 10; x < WING_W - 22; x += 16) {
      p.rect(x - 1, y - 1, 9, 18, LIGHT);
      p.rect(x, y, 7, 15, GLASS);
      p.rect(x + 3, y, 1, 15, LIGHT); // mullion
      p.rect(x, y + 7, 7, 1, LIGHT); // transom
      p.rect(x - 1, y - 2, 9, 1, SHADOW);
      windows.push({ x, y, w: 7, h: 15 });
    }
  }
  // Plinth.
  p.rect(0, 0, WING_W, 3, "#b5a27c");
  return { canvas, windows };
}
