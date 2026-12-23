/**
 * The game world: a pixel-art Western campus with University College's tower
 * in the middle and geese (players) climbing it. Rendered at a low internal
 * resolution on a canvas and scaled up with crisp pixels. Name tags, height
 * markers and speech bubbles are DOM elements on an overlay so their text
 * stays sharp.
 */
import { TOWER_HEIGHT_M, getTier, type TierId } from "@goose/core";
import {
  CLOUD,
  FLYING_GOOSE,
  GOOSE_FRAMES,
  GOOSE_PALETTE,
  LAMP,
  MINI_GOOSE,
  SHIRTS,
  TREE,
  bakeSprite,
  type GooseFrame,
} from "./sprites";
import {
  PX_PER_M,
  TOWER_BODY_W,
  TOWER_CANVAS_H,
  TOWER_CANVAS_W,
  TOWER_TOP_PX,
  WING_H,
  WING_W,
  bakeTower,
  bakeWing,
  type BakedTower,
} from "./tower";

export const INTERNAL_HEIGHT = 240;
const BODY_X = (TOWER_CANVAS_W - TOWER_BODY_W) / 2;

export interface ClimberInput {
  id: string;
  name?: string;
  heightM: number;
  /** Index into SHIRTS. */
  shirt?: number;
  isYou?: boolean;
}

export type SceneEvent = { type: "flap" } | { type: "land"; id: string; tier: TierId | null };

type Mood = "idle" | "climb" | "cheer" | "sad";

interface Climber {
  id: string;
  name: string;
  shirt: number;
  isYou: boolean;
  slot: number;
  displayM: number;
  fromM: number;
  targetM: number;
  climbStart: number;
  climbDuration: number;
  pendingTier: TierId | null;
  mood: Mood;
  moodUntil: number;
  wobbleUntil: number;
  frames: Record<GooseFrame, { left: HTMLCanvasElement; right: HTMLCanvasElement }>;
  tag: HTMLDivElement | null;
  bubble: HTMLDivElement | null;
  bubbleUntil: number;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  color: string;
  size: number;
  gravity: number;
  twinkle: boolean;
}

interface MiniGoose {
  x: number;
  dir: 1 | -1;
  speed: number;
  pauseUntil: number;
  y: number;
}

const SKY_KEYS: { at: number; top: string; bottom: string }[] = [
  { at: 0, top: "#4aa8ff", bottom: "#c4ebff" },
  { at: 150, top: "#3d7ee8", bottom: "#ffdcaa" },
  { at: 250, top: "#4a3aa8", bottom: "#ff9f7a" },
  { at: 330, top: "#2a1660", bottom: "#a2509a" },
  { at: 450, top: "#0d0a26", bottom: "#3a1d6e" },
];

function hexToRgb(hex: string): [number, number, number] {
  const n = Number.parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function mix(a: string, b: string, t: number): string {
  const [ar, ag, ab] = hexToRgb(a);
  const [br, bg, bb] = hexToRgb(b);
  const r = Math.round(ar + (br - ar) * t);
  const g = Math.round(ag + (bg - ag) * t);
  const bl = Math.round(ab + (bb - ab) * t);
  return `rgb(${r},${g},${bl})`;
}

function skyAt(metres: number): { top: string; bottom: string } {
  for (let i = SKY_KEYS.length - 1; i >= 0; i--) {
    const key = SKY_KEYS[i]!;
    if (metres >= key.at) {
      const next = SKY_KEYS[i + 1];
      if (!next) return { top: mix(key.top, key.top, 0), bottom: mix(key.bottom, key.bottom, 0) };
      const t = (metres - key.at) / (next.at - key.at);
      return { top: mix(key.top, next.top, t), bottom: mix(key.bottom, next.bottom, t) };
    }
  }
  return { top: SKY_KEYS[0]!.top, bottom: SKY_KEYS[0]!.bottom };
}

const easeOutBack = (t: number) => {
  const c1 = 1.2;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
};

function seeded(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Far background: campus rooftops, a distant spire, and tree lines, in hazy tones. */
function bakeSkyline(width: number): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = 70;
  const ctx = canvas.getContext("2d")!;
  const rand = seeded(42);
  const H = 70;
  // Back row of trees.
  ctx.fillStyle = "#6b9bb8";
  for (let x = 0; x < width; x += 6) {
    const h = 10 + Math.floor(rand() * 8);
    ctx.fillRect(x, H - h, 7, h);
  }
  // Buildings.
  for (let x = 4; x < width;) {
    const w = 18 + Math.floor(rand() * 26);
    const h = 16 + Math.floor(rand() * 22);
    ctx.fillStyle = "#5f86a6";
    ctx.fillRect(x, H - h, w, h);
    ctx.fillStyle = "#7aa3c2";
    for (let wx = x + 3; wx < x + w - 3; wx += 5) {
      for (let wy = H - h + 4; wy < H - 4; wy += 6) ctx.fillRect(wx, wy, 2, 3);
    }
    if (rand() > 0.7) {
      // A gothic spire.
      ctx.fillStyle = "#5f86a6";
      const sx = x + Math.floor(w / 2) - 3;
      ctx.fillRect(sx, H - h - 10, 6, 10);
      for (let i = 0; i < 6; i++)
        ctx.fillRect(sx + Math.floor(i / 2), H - h - 10 - i * 2, 6 - i, 2);
    }
    x += w + 6 + Math.floor(rand() * 18);
  }
  return canvas;
}

export class GooseScene {
  private ctx: CanvasRenderingContext2D;
  private width = 180;
  private height = INTERNAL_HEIGHT;
  private cssScale = 1;
  /** object-fit: cover crops the canvas on very narrow/wide screens; overlay elements follow. */
  private cssOffsetX = 0;
  private cssOffsetY = 0;
  private raf = 0;
  private last = 0;
  private time = 0;
  private camY = -40;
  /** Where the ground line sits at the lowest camera, as a fraction of the height from the bottom. */
  private groundFraction = 0.15;
  /** Where the followed goose sits, as a fraction of the height from the bottom. */
  private focusFraction = 0.45;
  private climbers = new Map<string, Climber>();
  private focusId: string | null = null;
  private particles: Particle[] = [];
  private shake = 0;
  private flash = 0;
  private attract = false;
  private tower: BakedTower;
  private wing: BakedTower;
  private wingFlipped: HTMLCanvasElement;
  private skyline: HTMLCanvasElement;
  private cloud: HTMLCanvasElement;
  private tree: HTMLCanvasElement;
  private lamp: HTMLCanvasElement;
  private miniGoose: { left: HTMLCanvasElement; right: HTMLCanvasElement };
  private flyer: HTMLCanvasElement[];
  private clouds: { x: number; y: number; speed: number; scale: number }[] = [];
  private stars: { x: number; y: number; phase: number }[] = [];
  private lawnGeese: MiniGoose[] = [];
  private markers: HTMLDivElement[] = [];
  private onEvent: (event: SceneEvent) => void;

  constructor(
    private canvas: HTMLCanvasElement,
    private overlay: HTMLDivElement,
    options: {
      onEvent?: (event: SceneEvent) => void;
      attract?: boolean;
      groundFraction?: number;
      focusFraction?: number;
    } = {},
  ) {
    this.groundFraction = options.groundFraction ?? this.groundFraction;
    this.focusFraction = options.focusFraction ?? this.focusFraction;
    this.ctx = canvas.getContext("2d")!;
    this.onEvent = options.onEvent ?? (() => {});
    this.attract = options.attract ?? false;
    this.tower = bakeTower();
    this.wing = bakeWing();
    this.wingFlipped = document.createElement("canvas");
    this.wingFlipped.width = this.wing.canvas.width;
    this.wingFlipped.height = this.wing.canvas.height;
    const fctx = this.wingFlipped.getContext("2d")!;
    fctx.translate(this.wing.canvas.width, 0);
    fctx.scale(-1, 1);
    fctx.drawImage(this.wing.canvas, 0, 0);
    this.skyline = bakeSkyline(720);
    this.cloud = bakeSprite(CLOUD.rows, CLOUD.palette);
    this.tree = bakeSprite(TREE.rows, TREE.palette);
    this.lamp = bakeSprite(LAMP.rows, LAMP.palette);
    this.miniGoose = {
      left: bakeSprite(MINI_GOOSE.rows, MINI_GOOSE.palette),
      right: bakeSprite(MINI_GOOSE.rows, MINI_GOOSE.palette, { flip: true }),
    };
    this.flyer = FLYING_GOOSE.map((f) => bakeSprite(f.rows, f.palette));

    const rand = seeded(7);
    for (let i = 0; i < 16; i++) {
      this.clouds.push({
        x: rand() * 720,
        y: 110 + i * 55 + rand() * 30,
        speed: 2 + rand() * 4,
        scale: rand() > 0.6 ? 2 : 1,
      });
    }
    for (let i = 0; i < 90; i++)
      this.stars.push({ x: rand(), y: rand(), phase: rand() * Math.PI * 2 });
    for (let i = 0; i < 4; i++) {
      this.lawnGeese.push({
        x: rand(),
        dir: rand() > 0.5 ? 1 : -1,
        speed: 4 + rand() * 5,
        pauseUntil: 0,
        y: -6 - Math.floor(rand() * 18),
      });
    }

    for (let m = 50; m <= TOWER_HEIGHT_M; m += 50) {
      const el = document.createElement("div");
      el.className = "scene-marker";
      el.textContent = m === TOWER_HEIGHT_M ? `${m}m TOP` : `${m}m`;
      overlay.appendChild(el);
      this.markers.push(el);
    }

    this.ctx.imageSmoothingEnabled = false;
    this.raf = requestAnimationFrame(this.frame);
  }

  destroy() {
    cancelAnimationFrame(this.raf);
    this.overlay.replaceChildren();
  }

  /** Match the canvas to its CSS box: fixed internal height, width from the aspect ratio. */
  resize(cssWidth: number, cssHeight: number) {
    if (cssWidth <= 0 || cssHeight <= 0) return;
    this.height = INTERNAL_HEIGHT;
    this.width = Math.max(140, Math.min(640, Math.round((INTERNAL_HEIGHT * cssWidth) / cssHeight)));
    this.canvas.width = this.width;
    this.canvas.height = this.height;
    this.cssScale = Math.max(cssWidth / this.width, cssHeight / this.height);
    this.cssOffsetX = (cssWidth - this.width * this.cssScale) / 2;
    this.cssOffsetY = (cssHeight - this.height * this.cssScale) / 2;
    this.ctx.imageSmoothingEnabled = false;
  }

  setAttract(on: boolean) {
    this.attract = on;
  }

  setLayout(layout: { groundFraction?: number; focusFraction?: number }) {
    if (layout.groundFraction !== undefined) this.groundFraction = layout.groundFraction;
    if (layout.focusFraction !== undefined) this.focusFraction = layout.focusFraction;
  }

  private get groundShow(): number {
    return Math.round(this.height * this.groundFraction);
  }

  /** Add, update or remove climbers. Heights snap instantly; use climb() to animate. */
  setClimbers(list: readonly ClimberInput[]) {
    const keep = new Set(list.map((c) => c.id));
    for (const [id, climber] of this.climbers) {
      if (!keep.has(id)) {
        climber.tag?.remove();
        climber.bubble?.remove();
        this.climbers.delete(id);
      }
    }
    list.forEach((input, index) => {
      let climber = this.climbers.get(input.id);
      const shirt = (input.shirt ?? index) % SHIRTS.length;
      if (!climber) {
        climber = {
          id: input.id,
          name: input.name ?? "",
          shirt,
          isYou: input.isYou ?? false,
          slot: index,
          displayM: input.heightM,
          fromM: input.heightM,
          targetM: input.heightM,
          climbStart: 0,
          climbDuration: 0,
          pendingTier: null,
          mood: "idle",
          moodUntil: 0,
          wobbleUntil: 0,
          frames: this.bakeGoose(shirt),
          tag: null,
          bubble: null,
          bubbleUntil: 0,
        };
        this.climbers.set(input.id, climber);
      } else if (climber.shirt !== shirt) {
        climber.shirt = shirt;
        climber.frames = this.bakeGoose(shirt);
      }
      climber.slot = index;
      climber.isYou = input.isYou ?? false;
      climber.name = input.name ?? "";
      if (climber.mood !== "climb" && climber.targetM !== input.heightM) {
        climber.displayM = climber.fromM = climber.targetM = input.heightM;
      }
      if (climber.name && !climber.tag) {
        climber.tag = document.createElement("div");
        climber.tag.className = "scene-tag";
        this.overlay.appendChild(climber.tag);
      }
      if (climber.tag) {
        climber.tag.textContent = climber.name;
        climber.tag.classList.toggle("is-you", climber.isYou);
      }
    });
    if (!this.focusId || !this.climbers.has(this.focusId)) {
      const you = list.find((c) => c.isYou) ?? list[0];
      this.focusId = you?.id ?? null;
    }
  }

  focus(id: string) {
    if (this.climbers.has(id)) this.focusId = id;
  }

  /** How long a climb of this many metres takes, in ms. */
  static climbDuration(deltaM: number): number {
    if (deltaM <= 0) return 0;
    return 500 + 1700 * Math.min(1, deltaM / 100);
  }

  /** Animate a climber up to a new height, with effects for the tier on landing. */
  climb(id: string, toM: number, tier: TierId | null) {
    const c = this.climbers.get(id);
    if (!c) return;
    const delta = toM - c.displayM;
    c.fromM = c.displayM;
    c.targetM = toM;
    c.pendingTier = tier;
    if (delta <= 0) {
      this.land(c);
      return;
    }
    c.climbStart = this.time;
    c.climbDuration = GooseScene.climbDuration(delta);
    c.mood = "climb";
    this.onEvent({ type: "flap" });
  }

  /** Little head-shake and a speech bubble (wrong guess). */
  confused(id: string, text = "?") {
    const c = this.climbers.get(id);
    if (!c) return;
    c.wobbleUntil = this.time + 350;
    this.say(c, text, 900);
  }

  /** Slump (timed out). */
  sad(id: string, text = "...") {
    const c = this.climbers.get(id);
    if (!c) return;
    c.mood = "sad";
    c.moodUntil = this.time + 1800;
    this.say(c, text, 1400);
    this.puff(c, "#ffffff", 6);
  }

  cheer(id: string, text?: string) {
    const c = this.climbers.get(id);
    if (!c) return;
    c.mood = "cheer";
    c.moodUntil = this.time + 1200;
    if (text) this.say(c, text, 1200);
  }

  say(idOrClimber: string | Climber, text: string, ms: number) {
    const c = typeof idOrClimber === "string" ? this.climbers.get(idOrClimber) : idOrClimber;
    if (!c) return;
    if (!c.bubble) {
      // The outer element is positioned; the inner one pops (scaling the outer
      // would also scale its translate and fling it toward the corner).
      c.bubble = document.createElement("div");
      c.bubble.className = "scene-bubble-wrap";
      c.bubble.appendChild(document.createElement("div")).className = "scene-bubble";
      this.overlay.appendChild(c.bubble);
    }
    const inner = c.bubble.firstElementChild as HTMLElement;
    inner.textContent = text;
    inner.classList.remove("pop");
    void inner.offsetWidth; // restart the pop animation
    inner.classList.add("pop");
    c.bubbleUntil = this.time + ms;
  }

  private bakeGoose(shirt: number) {
    const overrides = SHIRTS[shirt % SHIRTS.length]!;
    const out = {} as Climber["frames"];
    for (const key of Object.keys(GOOSE_FRAMES) as GooseFrame[]) {
      const rows = GOOSE_FRAMES[key];
      out[key] = {
        left: bakeSprite(rows, GOOSE_PALETTE, { overrides }),
        right: bakeSprite(rows, GOOSE_PALETTE, { overrides, flip: true }),
      };
    }
    return out;
  }

  private land(c: Climber) {
    c.displayM = c.targetM;
    const tier = c.pendingTier;
    c.pendingTier = null;
    this.onEvent({ type: "land", id: c.id, tier });
    if (!tier) {
      c.mood = "idle";
      return;
    }
    const index = ["gaggle", "waddle", "honk", "wingspan", "golden"].indexOf(tier);
    const color = getTier(tier).color;
    c.mood = index >= 2 ? "cheer" : "idle";
    c.moodUntil = this.time + 1100;
    this.sparkle(c, color, 6 + index * 8);
    if (index >= 3) this.confetti(c, index === 4 ? 90 : 40);
    if (index === 4) {
      this.flash = 0.75;
      this.shake = 7;
    } else if (index === 3) {
      this.shake = 4;
    } else if (index === 2) {
      this.shake = 1.5;
    }
  }

  // --- geometry -------------------------------------------------------------

  private towerLeft(): number {
    return Math.round(this.width / 2 - TOWER_CANVAS_W / 2);
  }

  /** World position (feet) of a climber, plus which way it faces. */
  private climberPos(c: Climber): { x: number; y: number; flip: boolean; flying: boolean } {
    const towerLeft = this.towerLeft();
    const side = c.slot % 2 === 0 ? 1 : -1; // even slots on the right face, odd on the left
    const ring = Math.floor(c.slot / 2);
    const y = c.displayM * PX_PER_M;
    if (c.displayM > TOWER_HEIGHT_M + 4) {
      // Above the tower: fly, bobbing, spread out.
      const spread = (c.slot - (this.climbers.size - 1) / 2) * 14;
      const x = this.width / 2 - 8 + spread + Math.sin(this.time / 700 + c.slot) * 4;
      return { x, y: y + Math.sin(this.time / 300 + c.slot) * 2, flip: side < 0, flying: true };
    }
    if (c.displayM <= 0.5) {
      // On the lawn in front of the tower.
      const x = side > 0 ? towerLeft + TOWER_CANVAS_W - 2 + ring * 14 : towerLeft - 14 - ring * 14;
      return { x, y: 0, flip: side < 0, flying: false };
    }
    if (c.displayM >= TOWER_HEIGHT_M - 2) {
      // Standing on the battlements.
      const x = this.width / 2 - 8 + (side > 0 ? 6 : -6) + ring * 8 * side;
      return { x, y: TOWER_TOP_PX + 6, flip: side < 0, flying: false };
    }
    const wallRight = towerLeft + BODY_X + TOWER_BODY_W - 5;
    const wallLeft = towerLeft + BODY_X - 11;
    const x = side > 0 ? wallRight + ring * 9 : wallLeft - ring * 9;
    return { x, y, flip: side < 0, flying: false };
  }

  private toScreenY(worldY: number, parallax = 1): number {
    return Math.round(this.height - (worldY - this.camY * parallax));
  }

  // --- effects --------------------------------------------------------------

  private sparkle(c: Climber, color: string, count: number) {
    const pos = this.climberPos(c);
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2;
      const speed = 25 + Math.random() * 45;
      this.particles.push({
        x: pos.x + 8,
        y: pos.y + 10,
        vx: Math.cos(a) * speed,
        vy: Math.sin(a) * speed,
        life: 0,
        maxLife: 0.6 + Math.random() * 0.5,
        color,
        size: Math.random() > 0.7 ? 2 : 1,
        gravity: 30,
        twinkle: true,
      });
    }
  }

  private confetti(c: Climber, count: number) {
    const colors = ["#ffd23f", "#8a5ad6", "#ffffff", "#5b2c99", "#ff7ab6", "#46a6ff"];
    const pos = this.climberPos(c);
    for (let i = 0; i < count; i++) {
      this.particles.push({
        x: pos.x + 8 + (Math.random() - 0.5) * 30,
        y: pos.y + 20,
        vx: (Math.random() - 0.5) * 110,
        vy: 60 + Math.random() * 110,
        life: 0,
        maxLife: 1.6 + Math.random() * 1.2,
        color: colors[i % colors.length]!,
        size: Math.random() > 0.5 ? 2 : 1,
        gravity: 110,
        twinkle: false,
      });
    }
  }

  private puff(c: Climber, color: string, count: number) {
    const pos = this.climberPos(c);
    for (let i = 0; i < count; i++) {
      this.particles.push({
        x: pos.x + 4 + Math.random() * 8,
        y: pos.y + 4 + Math.random() * 6,
        vx: (Math.random() - 0.5) * 20,
        vy: 10 + Math.random() * 15,
        life: 0,
        maxLife: 0.7,
        color,
        size: 1,
        gravity: -5,
        twinkle: false,
      });
    }
  }

  private feather(c: Climber) {
    const pos = this.climberPos(c);
    this.particles.push({
      x: pos.x + 4 + Math.random() * 8,
      y: pos.y + 4,
      vx: (Math.random() - 0.5) * 18,
      vy: -8 - Math.random() * 10,
      life: 0,
      maxLife: 1.2,
      color: Math.random() > 0.5 ? "#f4f1ea" : "#8a7b6b",
      size: 1,
      gravity: 8,
      twinkle: false,
    });
  }

  // --- frame ----------------------------------------------------------------

  private frame = (now: number) => {
    const dt = this.last ? Math.min(0.05, (now - this.last) / 1000) : 0;
    this.last = now;
    this.time = now;
    this.update(dt);
    this.draw();
    this.raf = requestAnimationFrame(this.frame);
  };

  private update(dt: number) {
    for (const c of this.climbers.values()) {
      if (c.mood === "climb") {
        const t = Math.min(1, (this.time - c.climbStart) / c.climbDuration);
        c.displayM = c.fromM + (c.targetM - c.fromM) * easeOutBack(t);
        if (Math.random() < dt * 14) this.feather(c);
        if (t >= 1) this.land(c);
      } else if ((c.mood === "cheer" || c.mood === "sad") && this.time > c.moodUntil) {
        c.mood = "idle";
      }
    }

    // Camera.
    let targetCam: number;
    const focus = this.focusId ? this.climbers.get(this.focusId) : undefined;
    if (this.attract || !focus) {
      const span = TOWER_TOP_PX + 40 - this.height + this.groundShow;
      const phase = (Math.sin(this.time / 9000 - Math.PI / 2) + 1) / 2;
      targetCam = -this.groundShow + phase * span;
    } else {
      targetCam = focus.displayM * PX_PER_M - this.height * this.focusFraction;
    }
    targetCam = Math.max(-this.groundShow, targetCam);
    this.camY += (targetCam - this.camY) * Math.min(1, dt * (this.attract ? 1.5 : 5));

    // Clouds drift.
    for (const cloud of this.clouds) {
      cloud.x += cloud.speed * dt;
      if (cloud.x > 760) cloud.x = -60;
    }

    // Lawn geese wander.
    for (const g of this.lawnGeese) {
      if (this.time < g.pauseUntil) continue;
      g.x += (g.dir * g.speed * dt) / Math.max(1, this.width);
      if (g.x < 0.02 || g.x > 0.98 || Math.random() < dt * 0.3) {
        g.dir = g.dir === 1 ? -1 : 1;
        g.pauseUntil = this.time + 600 + Math.random() * 2200;
        g.x = Math.min(0.98, Math.max(0.02, g.x));
      }
    }

    // Particles.
    this.particles = this.particles.filter((p) => {
      p.life += dt;
      p.vy -= p.gravity * dt;
      p.vx *= 1 - dt * 0.8;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      return p.life < p.maxLife;
    });

    this.shake = Math.max(0, this.shake - dt * 14);
    this.flash = Math.max(0, this.flash - dt * 1.6);
  }

  private draw() {
    const { ctx, width: W, height: H } = this;
    const shakeX = this.shake > 0 ? Math.round((Math.random() - 0.5) * this.shake * 2) : 0;
    const shakeY = this.shake > 0 ? Math.round((Math.random() - 0.5) * this.shake * 2) : 0;
    ctx.setTransform(1, 0, 0, 1, shakeX, shakeY);

    const viewM = Math.max(0, (this.camY + H / 2) / PX_PER_M);
    const darkness = Math.min(1, Math.max(0, (viewM - 260) / 160));

    // Sky.
    const sky = skyAt(viewM);
    const gradient = ctx.createLinearGradient(0, 0, 0, H);
    gradient.addColorStop(0, sky.top);
    gradient.addColorStop(1, sky.bottom);
    ctx.fillStyle = gradient;
    ctx.fillRect(-8, -8, W + 16, H + 16);

    // Stars.
    if (darkness > 0) {
      for (const s of this.stars) {
        const tw = (Math.sin(this.time / 500 + s.phase) + 1) / 2;
        ctx.globalAlpha = darkness * (0.35 + tw * 0.65);
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(Math.floor(s.x * W), Math.floor(s.y * H * 0.85), 1, 1);
      }
      ctx.globalAlpha = 1;
    }

    // Far skyline (slow parallax).
    const skyY = this.toScreenY(68, 0.35);
    if (skyY > -70) {
      const offset = Math.floor((this.skyline.width - W) / 2);
      ctx.drawImage(this.skyline, offset, 0, W, 70, 0, skyY, W, 70);
    }

    // Clouds.
    for (const cloud of this.clouds) {
      const y = this.toScreenY(cloud.y, 0.75);
      if (y < -20 || y > H + 10) continue;
      const w = this.cloud.width * cloud.scale;
      const h = this.cloud.height * cloud.scale;
      ctx.globalAlpha = 0.92;
      ctx.drawImage(this.cloud, Math.round(cloud.x - (760 - W) / 2), y, w, h);
    }
    ctx.globalAlpha = 1;

    // A V of geese, high above campus.
    const vY = this.toScreenY(780, 0.9);
    if (vY > -20 && vY < H + 20) {
      const vx = ((this.time / 40) % (W + 120)) - 60;
      const frame = this.flyer[Math.floor(this.time / 180) % 2]!;
      for (let i = 0; i < 7; i++) {
        const row = Math.ceil(i / 2);
        const side = i % 2 === 0 ? 1 : -1;
        ctx.drawImage(frame, Math.round(vx - row * 9), vY + row * 5 * side * (i === 0 ? 0 : 1));
      }
    }

    // Trees behind the building.
    const groundY = this.toScreenY(0);
    const towerLeft = this.towerLeft();
    for (const [x, s] of [
      [-30, 1],
      [10, 2],
      [W * 0.18, 1],
      [W * 0.8, 2],
      [W - 20, 1],
      [W + 10, 2],
    ] as const) {
      const tw = this.tree.width * s;
      const th = this.tree.height * s;
      ctx.drawImage(this.tree, Math.round(x - tw / 2), groundY - th - 2, tw, th);
    }

    // Building wings.
    const wingY = groundY - (WING_H + 8);
    ctx.drawImage(this.wing.canvas, towerLeft + TOWER_CANVAS_W - 6, wingY);
    ctx.drawImage(this.wingFlipped, towerLeft - WING_W + 6, wingY);

    // Lawn.
    if (groundY < H + 2) {
      ctx.fillStyle = "#4e9a3b";
      ctx.fillRect(-8, groundY, W + 16, H - groundY + 8);
      ctx.fillStyle = "#5fb049";
      ctx.fillRect(-8, groundY, W + 16, 2);
      ctx.fillStyle = "#468a34";
      for (let x = (Math.floor(this.time / 1000) % 2) * 2; x < W; x += 7) {
        for (let y = groundY + 5; y < H; y += 6) ctx.fillRect(x + ((y >> 1) % 5), y, 1, 1);
      }
      // Path to the door.
      ctx.fillStyle = "#cdbf9c";
      const pathX = towerLeft + TOWER_CANVAS_W / 2 - 9;
      ctx.beginPath();
      ctx.moveTo(pathX, groundY);
      ctx.lineTo(pathX + 18, groundY);
      ctx.lineTo(pathX + 34, H + 8);
      ctx.lineTo(pathX - 16, H + 8);
      ctx.closePath();
      ctx.fill();
      // Lamps with purple banners.
      for (const lx of [towerLeft - 40, towerLeft + TOWER_CANVAS_W + 34]) {
        ctx.drawImage(this.lamp, lx, groundY - this.lamp.height + 1);
      }
    }

    // Tower.
    const towerTopScreen = this.toScreenY(TOWER_CANVAS_H);
    ctx.drawImage(this.tower.canvas, towerLeft, towerTopScreen);

    // Night lights in windows.
    if (darkness > 0.05) {
      ctx.fillStyle = `rgba(255, 206, 110, ${0.85 * darkness})`;
      for (const w of this.tower.windows) {
        ctx.fillRect(towerLeft + w.x, this.toScreenY(w.y + w.h), w.w, w.h);
      }
      for (const w of this.wing.windows) {
        const y = wingY + (WING_H + 8) - w.y - w.h;
        ctx.fillRect(towerLeft + TOWER_CANVAS_W - 6 + w.x, y, w.w, w.h);
        ctx.fillRect(towerLeft - WING_W + 6 + (WING_W - w.x - w.w), y, w.w, w.h);
      }
    }

    // Height ticks on the tower's left edge.
    ctx.fillStyle = "rgba(43, 18, 71, 0.65)";
    for (let m = 50; m <= TOWER_HEIGHT_M; m += 50) {
      const y = this.toScreenY(m * PX_PER_M);
      ctx.fillRect(towerLeft + BODY_X - 6, y, 5, 1);
    }

    // Flag on top.
    const poleX = towerLeft + TOWER_CANVAS_W / 2;
    const poleBase = this.toScreenY(TOWER_TOP_PX + 6);
    ctx.fillStyle = "#3a3340";
    ctx.fillRect(poleX, poleBase - 30, 1, 30);
    ctx.fillStyle = "#ffd23f";
    ctx.fillRect(poleX, poleBase - 31, 1, 1);
    for (let i = 0; i < 13; i++) {
      const wave = Math.round(Math.sin(this.time / 160 - i * 0.6) * 1.2);
      ctx.fillStyle = i % 4 === 3 ? "#8a5ad6" : "#5b2c99";
      ctx.fillRect(poleX + 1 + i, poleBase - 29 + wave, 1, 8);
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(poleX + 1 + i, poleBase - 26 + wave, 1, 1);
    }

    // Lawn geese.
    for (const g of this.lawnGeese) {
      const sprite = g.dir === 1 ? this.miniGoose.right : this.miniGoose.left;
      const bob = this.time < g.pauseUntil ? 0 : Math.floor(this.time / 160) % 2;
      ctx.drawImage(sprite, Math.round(g.x * W), groundY - g.y - sprite.height - bob + 2);
    }

    // Climbers.
    const ordered = [...this.climbers.values()].sort((a, b) => Number(a.isYou) - Number(b.isYou));
    for (const c of ordered) {
      const pos = this.climberPos(c);
      let frame: GooseFrame = "idle";
      if (c.mood === "climb" || pos.flying)
        frame = Math.floor(this.time / 90) % 2 ? "flapUp" : "flapDown";
      else if (c.mood === "cheer") frame = Math.floor(this.time / 220) % 2 ? "cheer" : "flapUp";
      else if (c.mood === "sad") frame = "sad";
      else if (Math.floor(this.time / 1400 + c.slot) % 5 === 0) frame = "flapDown";
      const wobble = this.time < c.wobbleUntil ? Math.round(Math.sin(this.time / 30) * 2) : 0;
      const sprite = pos.flip ? c.frames[frame].right : c.frames[frame].left;
      const sx = Math.round(pos.x + wobble);
      const sy = this.toScreenY(pos.y) - 16;
      if (c.isYou && this.climbers.size > 1) {
        ctx.fillStyle = "rgba(255, 210, 63, 0.35)";
        ctx.fillRect(sx + 2, sy + 15, 12, 2);
      }
      ctx.drawImage(sprite, sx, sy);
      this.place(c.tag, sx + 8, sy - 3);
      if (c.bubble) {
        if (this.time > c.bubbleUntil) {
          c.bubble.remove();
          c.bubble = null;
        } else {
          this.place(c.bubble, sx + 8, sy - (c.tag ? 14 : 3));
        }
      }
    }

    // Particles.
    for (const p of this.particles) {
      const alpha = 1 - p.life / p.maxLife;
      ctx.globalAlpha = p.twinkle ? alpha * (0.5 + 0.5 * Math.sin(p.life * 40)) : alpha;
      ctx.fillStyle = p.color;
      const y = this.toScreenY(p.y);
      ctx.fillRect(Math.round(p.x), y, p.size, p.size);
      if (p.twinkle && p.size > 1) {
        ctx.fillRect(Math.round(p.x) - 1, y + 1, 4, 0.5);
      }
    }
    ctx.globalAlpha = 1;

    // Markers (DOM).
    this.markers.forEach((el, i) => {
      const m = (i + 1) * 50;
      this.place(el, towerLeft + BODY_X - 8, this.toScreenY(m * PX_PER_M) - 1, "right");
    });

    // Flash.
    if (this.flash > 0) {
      ctx.fillStyle = `rgba(255, 240, 190, ${this.flash})`;
      ctx.fillRect(-8, -8, W + 16, H + 16);
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  }

  /** Position a DOM overlay element at an internal-pixel point. */
  private place(
    el: HTMLElement | null,
    x: number,
    y: number,
    anchor: "center" | "right" = "center",
  ) {
    if (!el) return;
    if (y < -20 || y > this.height + 20) {
      el.style.visibility = "hidden";
      return;
    }
    el.style.visibility = "visible";
    const shift = anchor === "center" ? "-50%" : "-100%";
    el.style.transform = `translate(${x * this.cssScale + this.cssOffsetX}px, ${y * this.cssScale + this.cssOffsetY}px) translate(${shift}, -100%)`;
  }
}
