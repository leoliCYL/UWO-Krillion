/**
 * The game world: a goose climbing UC Tower with Western's campus at its feet
 * and London, Ontario opening up behind it as it rises. Drawn on a canvas at
 * device resolution; React talks to it through GooseScene's methods.
 */
import { TOWER_HEIGHT_M, getTier, type TierId } from "@goose/core";
import { Campus } from "./campus";
import { City } from "./city";
import { Effects } from "./fx";
import { SHIRT_COLORS, drawGoose, type GooseMood } from "./goose";
import { Landmarks } from "./landmarks";
import { drawMustang } from "./mustang";
import { drawStickers } from "./stickers";
import { Sky, skyAt } from "./sky";
import { Tower } from "./tower";
import { FONT, clamp, easeInOut, easeOutBack, rgba, roundRect, type View } from "./world";

export interface ClimberInput {
  id: string;
  name?: string;
  heightM: number;
  /** Index into SHIRT_COLORS. */
  shirt?: number;
  isYou?: boolean;
}

export interface MarkerInput {
  id: string;
  label: string;
  heightM: number;
  kind: "leader" | "average";
  /** 1-based rank for leader flags (gold, silver, bronze). */
  rank?: number;
}

export type SceneEvent =
  | { type: "flap" }
  | { type: "climb"; seconds: number }
  | { type: "land"; id: string; tier: TierId | null }
  | { type: "pass"; id: string; label: string };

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
  climbDur: number;
  climbing: boolean;
  pendingTier: TierId | null;
  mood: GooseMood | null;
  moodUntil: number;
  squash: number;
  phase: number;
  bubble: { text: string; start: number; until: number } | null;
}

const SLOTS = [0.2, -0.2, 0.45, -0.45, 0.7, -0.7, 0.95, -0.95, 0.08, -0.08, 0.33, -0.33];

interface Flock {
  x: number;
  m: number;
  dir: number;
  speed: number;
  /** Farther away: smaller, hazier, and hidden behind the tower. */
  behind: boolean;
}

interface Leaf {
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  color: string;
}

const scaleFor = (H: number) => clamp(H / 85, 6.5, 12.5);
const towerWidthFor = (W: number) => clamp(W * 0.36, 130, 240);

export class GooseScene {
  private ctx: CanvasRenderingContext2D;
  private onEvent: (e: SceneEvent) => void;
  private attract: boolean;
  private groundFraction: number;
  private focusFraction: number;
  private dpr = 1;
  private W = 0;
  private H = 0;
  private t = 0;
  private last = 0;
  private raf = 0;
  private cam = 0;
  private camReady = false;
  private climbers = new Map<string, Climber>();
  private markers: MarkerInput[] = [];
  private focusId: string | null = null;
  private sky = new Sky();
  private city = new City();
  private campus = new Campus();
  private tower = new Tower();
  private landmarks = new Landmarks();
  /** JW the Mustang pops in to cheer Epic and Legendary answers. */
  private jw: { start: number; text: string } | null = null;
  private fx = new Effects();
  private flocks: Flock[] = [];
  private nextFlock = 3;
  private plane = { x: -0.2, next: 12 };
  private leaves: Leaf[];

  constructor(
    private canvas: HTMLCanvasElement,
    opts: {
      onEvent?: (e: SceneEvent) => void;
      attract?: boolean;
      groundFraction?: number;
      focusFraction?: number;
    } = {},
  ) {
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas 2D is not supported");
    this.ctx = ctx;
    this.onEvent = opts.onEvent ?? (() => {});
    this.attract = opts.attract ?? false;
    this.groundFraction = opts.groundFraction ?? 0.15;
    this.focusFraction = opts.focusFraction ?? 0.5;
    const leafColors = ["#e08a2e", "#c95a2b", "#e8b83c", "#9bbf3f"];
    this.leaves = Array.from({ length: 9 }, (_, i) => ({
      x: Math.random(),
      y: Math.random(),
      vx: 0.02 + Math.random() * 0.03,
      vy: 0.03 + Math.random() * 0.03,
      rot: Math.random() * 6,
      color: leafColors[i % leafColors.length]!,
    }));
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.frame);
  }

  destroy() {
    cancelAnimationFrame(this.raf);
  }

  resize(cssWidth: number, cssHeight: number) {
    if (cssWidth <= 0 || cssHeight <= 0) return;
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    this.W = cssWidth;
    this.H = cssHeight;
    this.canvas.width = Math.round(cssWidth * this.dpr);
    this.canvas.height = Math.round(cssHeight * this.dpr);
  }

  setAttract(on: boolean) {
    this.attract = on;
  }

  setLayout(layout: { groundFraction?: number; focusFraction?: number }) {
    if (layout.groundFraction !== undefined) this.groundFraction = layout.groundFraction;
    if (layout.focusFraction !== undefined) this.focusFraction = layout.focusFraction;
  }

  setMarkers(list: readonly MarkerInput[]) {
    this.markers = [...list];
  }

  setClimbers(list: readonly ClimberInput[]) {
    const seen = new Set<string>();
    list.forEach((input, i) => {
      seen.add(input.id);
      let c = this.climbers.get(input.id);
      if (!c) {
        c = {
          id: input.id,
          name: input.name ?? "",
          shirt: input.shirt ?? 0,
          isYou: input.isYou ?? false,
          slot: i,
          displayM: input.heightM,
          fromM: input.heightM,
          targetM: input.heightM,
          climbStart: 0,
          climbDur: 0,
          climbing: false,
          pendingTier: null,
          mood: null,
          moodUntil: 0,
          squash: 0,
          phase: Math.random() * 10,
          bubble: null,
        };
        this.climbers.set(input.id, c);
      }
      c.name = input.name ?? "";
      c.shirt = input.shirt ?? c.shirt;
      c.isYou = input.isYou ?? false;
      c.slot = i;
      // Snap to the new height unless an animation is taking it there.
      if (!c.climbing) {
        c.displayM = input.heightM;
        c.targetM = input.heightM;
      }
    });
    for (const id of [...this.climbers.keys()]) if (!seen.has(id)) this.climbers.delete(id);
    if (!this.focusId || !this.climbers.has(this.focusId)) {
      this.focusId = list.find((c) => c.isYou)?.id ?? list[0]?.id ?? null;
    }
  }

  focus(id: string) {
    if (this.climbers.has(id)) this.focusId = id;
  }

  /** Milliseconds a climb of this many metres takes. Bigger climbs fly longer. */
  static climbDuration(deltaM: number): number {
    if (deltaM <= 0) return 0;
    return 650 + 2000 * Math.min(1, deltaM / 100);
  }

  climb(id: string, toM: number, tier: TierId | null) {
    const c = this.climbers.get(id);
    if (!c) return;
    c.fromM = c.displayM;
    c.targetM = toM;
    c.pendingTier = tier;
    const delta = toM - c.displayM;
    if (delta <= 0) {
      this.land(c);
      return;
    }
    c.climbing = true;
    c.climbStart = this.t;
    c.climbDur = GooseScene.climbDuration(delta) / 1000;
    this.fx.puff(this.climberX(c), c.displayM, "#ffffff", 6);
    this.onEvent({ type: "flap" });
    if (c.isYou || this.climbers.size === 1) this.onEvent({ type: "climb", seconds: c.climbDur });
  }

  confused(id: string, text = "?") {
    const c = this.climbers.get(id);
    if (!c) return;
    c.mood = "confused";
    c.moodUntil = this.t + 0.6;
    this.say(id, text, 1100);
  }

  sad(id: string, text = "...") {
    const c = this.climbers.get(id);
    if (!c) return;
    c.mood = "sad";
    c.moodUntil = this.t + 2;
    this.fx.puff(this.climberX(c), c.displayM, "#d8d4e6", 6);
    this.say(id, text, 1600);
  }

  cheer(id: string, text?: string) {
    const c = this.climbers.get(id);
    if (!c) return;
    c.mood = "cheer";
    c.moodUntil = this.t + 1.6;
    this.fx.sparkles(this.climberX(c), c.displayM + 2, "#ffd84a", 10);
    if (text) this.say(id, text, 1600);
  }

  say(id: string, text: string, ms: number) {
    const c = this.climbers.get(id);
    if (!c) return;
    c.bubble = { text, start: this.t, until: this.t + ms / 1000 };
  }

  // ---------- internals ----------

  private view(): View {
    const W = this.W;
    const H = this.H;
    const k = scaleFor(H);
    const focusY = H * (1 - this.focusFraction);
    const cam = this.cam;
    const sky = skyAt(cam);
    return {
      W,
      H,
      k,
      cam,
      focusY,
      t: this.t,
      y: (m: number) => focusY - (m - cam) * k,
      horizonY: H * (0.43 - 0.13 * clamp(cam / 500, 0, 1)),
      dark: sky.dark,
      warm: sky.warm,
      skyTop: sky.top,
      skyBottom: sky.bottom,
      towerX: W / 2,
      towerW: towerWidthFor(W),
    };
  }

  private climberX(c: Climber): number {
    const off = SLOTS[c.slot % SLOTS.length]!;
    return this.W / 2 + off * towerWidthFor(this.W);
  }

  private land(c: Climber) {
    c.climbing = false;
    c.displayM = c.targetM;
    c.squash = 1;
    const tier = c.pendingTier;
    c.pendingTier = null;
    const x = this.climberX(c);
    const m = c.displayM;
    const gain = Math.round(c.targetM - c.fromM);
    this.onEvent({ type: "land", id: c.id, tier });
    if (!tier) return;
    const info = getTier(tier);
    const big = c.isYou || this.climbers.size === 1;
    const scale = big ? 1 : 0.5;
    this.fx.popup(x, m, `+${gain} m`, info.color, info.label.toUpperCase());
    this.fx.puff(x, m, "#ffffff", 8);
    this.fx.sparkles(x, m + 2, info.color, Math.round((tier === "common" ? 4 : 12) * scale));
    if (tier === "rare" || tier === "epic" || tier === "legendary") {
      this.fx.ring(x, m + 2, info.color, tier === "rare" ? 0.8 : 1.3);
      this.fx.confetti(
        x,
        m + 2,
        [info.color, "#ffffff", "#ffd84a"],
        Math.round((tier === "rare" ? 24 : 70) * scale),
      );
    }
    if (big && (tier === "epic" || tier === "legendary")) {
      this.jw = {
        start: this.t,
        text: tier === "legendary" ? "One in a Westernillion!" : "Go Stangs!",
      };
      this.fx.flash = tier === "legendary" ? 0.9 : 0.45;
      this.fx.flashColor = info.color;
      this.fx.shake = tier === "legendary" ? 0.9 : 0.45;
    }
    if (tier === "legendary") {
      this.fx.lightRays(x, m + 2, "#ffd84a", 2.6);
      this.fx.ring(x, m + 2, "#ffffff", 1.8);
      this.fx.confetti(
        x,
        m + 6,
        ["#ffc531", "#ffffff", "#b65cff", "#3fa9ff"],
        Math.round(140 * scale),
        1.6,
      );
    }
  }

  private frame = (now: number) => {
    this.raf = requestAnimationFrame(this.frame);
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    this.t += dt;
    if (this.W === 0 || this.H === 0) return;
    this.update(dt);
    this.render();
  };

  private update(dt: number) {
    for (const c of this.climbers.values()) {
      if (c.climbing) {
        const p = clamp((this.t - c.climbStart) / c.climbDur, 0, 1);
        const prev = c.displayM;
        c.displayM = c.fromM + (c.targetM - c.fromM) * easeInOut(p);
        if (Math.random() < 0.7) this.fx.streak(this.climberX(c), c.displayM);
        if (Math.random() < 0.06) this.fx.feathers(this.climberX(c), c.displayM, 1);
        if (c.isYou || this.climbers.size === 1) {
          for (const mk of this.markers) {
            if (prev < mk.heightM && c.displayM >= mk.heightM) {
              this.onEvent({ type: "pass", id: mk.id, label: mk.label });
              this.fx.sparkles(this.climberX(c), mk.heightM, "#ffffff", 8, 30);
            }
          }
        }
        if (p >= 1) this.land(c);
      }
      c.squash = Math.max(0, c.squash - dt * 3.5);
      if (c.mood && this.t > c.moodUntil) c.mood = null;
      if (c.bubble && this.t > c.bubble.until) c.bubble = null;
    }

    // Camera.
    const k = scaleFor(this.H);
    const camMin = (this.H * (this.focusFraction - this.groundFraction)) / k;
    let target = camMin;
    if (this.attract) {
      target = 20 + ((1 - Math.cos(this.t * 0.1)) / 2) * 460;
    } else {
      const f = this.focusId ? this.climbers.get(this.focusId) : undefined;
      if (f) target = f.displayM + (f.climbing ? (f.targetM - f.displayM) * 0.18 : 0);
    }
    target = Math.max(target, camMin);
    if (!this.camReady) {
      this.cam = target;
      this.camReady = true;
    } else {
      const climbing = [...this.climbers.values()].some((c) => c.climbing);
      const rate = climbing ? 9 : this.attract ? 2 : 4;
      this.cam += (target - this.cam) * (1 - Math.exp(-dt * rate));
    }

    // Ambient flocks and planes.
    this.nextFlock -= dt;
    if (this.nextFlock <= 0) {
      this.nextFlock = 9 + Math.random() * 12;
      const dir = Math.random() < 0.5 ? 1 : -1;
      this.flocks.push({
        x: dir > 0 ? -0.25 : 1.25,
        m: this.cam + 10 + Math.random() * 45,
        dir,
        speed: 0.05 + Math.random() * 0.04,
        behind: Math.random() < 0.6,
      });
    }
    for (const f of this.flocks) f.x += f.dir * f.speed * dt;
    this.flocks = this.flocks.filter((f) => f.x > -0.4 && f.x < 1.4);
    this.plane.next -= dt;
    if (this.plane.next <= 0 && this.plane.x > 1.2) {
      this.plane.x = -0.2;
      this.plane.next = 25 + Math.random() * 20;
    }
    if (this.plane.x <= 1.2) this.plane.x += dt * 0.035;
    for (const l of this.leaves) {
      l.x += (l.vx + Math.sin(this.t + l.rot) * 0.02) * dt;
      l.y += l.vy * dt;
      l.rot += dt * 2;
      if (l.y > 1.05 || l.x > 1.05) {
        l.y = -0.05;
        l.x = Math.random() * 0.8;
      }
    }
    this.fx.update(dt);
  }

  private render() {
    const ctx = this.ctx;
    const v = this.view();
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.save();
    if (this.fx.shake > 0) {
      const s = this.fx.shake * 7;
      ctx.translate((Math.random() - 0.5) * s, (Math.random() - 0.5) * s);
    }
    this.sky.drawBackdrop(ctx, v);
    this.sky.drawClouds(ctx, v, false);
    this.drawPlane(ctx, v);
    if (v.horizonY < v.H) this.city.draw(ctx, v);
    const stone = this.tower.stone(ctx, v.k, this.dpr);
    this.campus.drawTrees(ctx, v);
    this.landmarks.draw(ctx, v, stone);
    this.campus.drawBack(ctx, v, stone);
    this.drawFlocks(ctx, v, true);
    this.tower.draw(ctx, v, this.dpr);
    drawStickers(ctx, v);
    this.campus.drawGround(ctx, v);
    this.drawLawnMustang(ctx, v);
    this.drawFlocks(ctx, v, false);
    this.drawMarkers(ctx, v);
    this.fx.drawBehind(ctx, v);
    this.drawClimbers(ctx, v);
    this.fx.drawFront(ctx, v);
    this.sky.drawClouds(ctx, v, true);
    this.drawLeaves(ctx, v);
    ctx.restore();
    this.drawMustangCheer(ctx, v);
    this.fx.drawScreen(ctx, v);
    // Soft vignette keeps the eye on the goose.
    const r0 = Math.min(v.W, v.H) * 0.45;
    const r1 = Math.max(v.W, v.H) * 0.85;
    const vg = ctx.createRadialGradient(v.W / 2, v.H * 0.45, r0, v.W / 2, v.H * 0.45, r1);
    vg.addColorStop(0, "rgba(10, 5, 30, 0)");
    vg.addColorStop(1, "rgba(10, 5, 30, 0.28)");
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, v.W, v.H);
  }

  private drawClimbers(ctx: CanvasRenderingContext2D, v: View) {
    const size = clamp(v.k * 4.8, 38, 60);
    const ordered = [...this.climbers.values()].sort((a, b) => Number(a.isYou) - Number(b.isYou));
    const many = this.climbers.size > 1;
    for (const c of ordered) {
      const x = this.climberX(c);
      const off = SLOTS[c.slot % SLOTS.length]!;
      const onGround = c.displayM <= 0.5 && !c.climbing;
      const onTop = Math.abs(c.displayM - TOWER_HEIGHT_M) < 0.5 && !c.climbing;
      const flying = c.climbing || c.displayM > TOWER_HEIGHT_M + 0.5;
      let mood: GooseMood = c.mood ?? (flying ? "fly" : onGround || onTop ? "idle" : "cling");
      if (c.climbing) mood = "fly";
      let y = v.y(c.displayM);
      if (flying && !c.climbing) y += Math.sin(this.t * 2 + c.phase) * 4;
      if (y < -size * 2 || y > v.H + size) continue;

      if (onGround) {
        ctx.fillStyle = "rgba(0, 0, 0, 0.22)";
        ctx.beginPath();
        ctx.ellipse(x, y + 1, size * 0.4, size * 0.08, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      if (c.isYou && many) {
        const glow = ctx.createRadialGradient(x, y - size * 0.4, 0, x, y - size * 0.4, size * 0.9);
        glow.addColorStop(0, "rgba(255, 216, 74, 0.45)");
        glow.addColorStop(1, "rgba(255, 216, 74, 0)");
        ctx.fillStyle = glow;
        ctx.fillRect(x - size, y - size * 1.4, size * 2, size * 2);
      }
      drawGoose(ctx, x, y, size, {
        mood,
        t: this.t,
        phase: c.phase,
        flip: off > 0,
        shirt: SHIRT_COLORS[c.shirt % SHIRT_COLORS.length],
        squash: c.squash * Math.sin(c.squash * Math.PI * 3),
        flapRate: c.climbing ? 1.3 : 0.55,
      });

      // Name tag.
      let tagY = y - size * 1.12;
      if (many || (c.name && !c.isYou)) {
        const label = c.isYou ? "You" : c.name;
        ctx.font = `600 12px ${FONT}`;
        const tw = ctx.measureText(label).width + 14;
        ctx.fillStyle = c.isYou ? "#ffd84a" : "rgba(24, 14, 46, 0.78)";
        roundRect(ctx, x - tw / 2, tagY - 10, tw, 20, 10);
        ctx.fill();
        ctx.fillStyle = c.isYou ? "#2a1650" : "#ffffff";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(label, x, tagY + 0.5);
        tagY -= 24;
      }

      // Speech bubble.
      if (c.bubble) {
        const age = this.t - c.bubble.start;
        const pop = easeOutBack(clamp(age / 0.22, 0, 1));
        ctx.save();
        ctx.translate(x, tagY + 4);
        ctx.scale(pop, pop);
        ctx.font = `700 16px ${FONT}`;
        const tw = Math.max(34, ctx.measureText(c.bubble.text).width + 22);
        ctx.fillStyle = "#ffffff";
        ctx.shadowColor = "rgba(0, 0, 0, 0.25)";
        ctx.shadowBlur = 8;
        ctx.shadowOffsetY = 3;
        roundRect(ctx, -tw / 2, -32, tw, 30, 15);
        ctx.fill();
        ctx.shadowColor = "transparent";
        ctx.beginPath();
        ctx.moveTo(-6, -3);
        ctx.lineTo(6, -3);
        ctx.lineTo(0, 6);
        ctx.fill();
        ctx.fillStyle = "#2a1650";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(c.bubble.text, 0, -16.5);
        ctx.restore();
      }
    }
  }

  private drawMarkers(ctx: CanvasRenderingContext2D, v: View) {
    if (this.markers.length === 0) return;
    const left = v.towerX - v.towerW / 2;
    const right = v.towerX + v.towerW / 2;
    const colors = ["#ffc531", "#d7dde6", "#e0995a"];
    const sorted = [...this.markers].sort((a, b) => b.heightM - a.heightM);
    let lastLabelY = -Infinity;
    ctx.font = `600 12px ${FONT}`;
    ctx.textBaseline = "middle";
    for (const mk of sorted) {
      const y = v.y(mk.heightM);
      if (y < -30 || y > v.H + 30) continue;
      const color = mk.kind === "average" ? "#ffffff" : (colors[(mk.rank ?? 4) - 1] ?? "#c79bff");
      ctx.save();
      ctx.setLineDash(mk.kind === "average" ? [6, 5] : [10, 4]);
      ctx.strokeStyle = rgba(color, 0.85);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(left - 10, y);
      ctx.lineTo(right + 10, y);
      ctx.stroke();
      ctx.restore();
      // Pennant to the left of the tower.
      const labelY = Math.max(y, lastLabelY + 24);
      lastLabelY = labelY;
      const tw = ctx.measureText(mk.label).width + 22;
      const px = Math.max(4, left - 14 - tw);
      ctx.fillStyle = mk.kind === "average" ? "rgba(24, 14, 46, 0.8)" : color;
      ctx.beginPath();
      ctx.moveTo(px + tw + 10, labelY);
      ctx.lineTo(px + tw, labelY - 11);
      ctx.lineTo(px + 6, labelY - 11);
      ctx.arcTo(px, labelY - 11, px, labelY, 6);
      ctx.arcTo(px, labelY + 11, px + 6, labelY + 11, 6);
      ctx.lineTo(px + tw, labelY + 11);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = mk.kind === "average" ? "#ffffff" : "#2a1650";
      ctx.textAlign = "left";
      ctx.fillText(mk.label, px + 9, labelY + 0.5);
    }
  }

  /** JW on UC Hill, left of the path, waving at passers-by. */
  private drawLawnMustang(ctx: CanvasRenderingContext2D, v: View) {
    const yBase = v.y(0);
    if (yBase > v.H + 10 || yBase < -200) return;
    const size = clamp(v.k * 9, 60, 110);
    const x = v.towerX - v.towerW * 0.95;
    const y = Math.min(v.H - 6, yBase + size * 0.42);
    const cheering = this.jw && this.t - this.jw.start < 3;
    drawMustang(ctx, x, y, size, {
      t: this.t,
      mood: cheering ? "cheer" : Math.sin(this.t * 0.4) > 0.6 ? "wave" : "idle",
    });
  }

  /** JW slides in from the corner to celebrate a big answer. */
  private drawMustangCheer(ctx: CanvasRenderingContext2D, v: View) {
    if (!this.jw) return;
    const age = this.t - this.jw.start;
    const total = 2.8;
    if (age > total) {
      this.jw = null;
      return;
    }
    const slide =
      age < 0.35
        ? 1 - (age / 0.35) ** 2
        : age > total - 0.35
          ? ((age - (total - 0.35)) / 0.35) ** 2
          : 0;
    // On tall screens the answer card covers the bottom, so JW leans in from
    // the left edge up top instead of standing at the bottom corner.
    const portrait = v.W < v.H * 0.85;
    const size = portrait ? clamp(v.W * 0.34, 100, 150) : clamp(v.H * 0.24, 110, 190);
    const x = portrait ? size * 0.32 - slide * size : size * 0.55 - slide * size * 1.2;
    const y = portrait ? clamp(v.H * 0.33, size * 1.45, v.H * 0.5) : v.H + size * 0.08;
    if (portrait) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(0.28);
      drawMustang(ctx, 0, 0, size, { t: this.t, mood: "cheer" });
      ctx.restore();
    } else {
      drawMustang(ctx, x, y, size, { t: this.t, mood: "cheer" });
    }
    // Speech bubble.
    if (slide < 0.5) {
      ctx.save();
      ctx.globalAlpha = 1 - slide * 2;
      ctx.font = `700 ${Math.round(size * 0.12)}px ${FONT}`;
      const text = this.jw.text;
      const tw = ctx.measureText(text).width + size * 0.16;
      const bx = x + size * 0.25;
      const by = y - size * 1.22;
      const bh = size * 0.22;
      ctx.fillStyle = "#ffffff";
      roundRect(ctx, bx, by, tw, bh, bh / 2);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(bx + size * 0.08, by + bh - 1);
      ctx.lineTo(bx + size * 0.02, by + bh + size * 0.08);
      ctx.lineTo(bx + size * 0.2, by + bh - 1);
      ctx.fill();
      ctx.fillStyle = "#5b2a9a";
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillText(text, bx + size * 0.08, by + bh / 2 + 1);
      ctx.restore();
    }
  }

  private drawFlocks(ctx: CanvasRenderingContext2D, v: View, behind: boolean) {
    for (const f of this.flocks) {
      if (f.behind !== behind) continue;
      const depth = behind ? 0.72 : 1;
      const baseY = v.focusY - (f.m - v.cam) * v.k * 0.9;
      if (baseY < -60 || baseY > v.H + 60) continue;
      if (behind) ctx.globalAlpha = 0.85;
      for (let i = 0; i < 7; i++) {
        const row = Math.ceil(i / 2);
        const side = i % 2 ? 1 : -1;
        drawGoose(
          ctx,
          f.x * v.W - f.dir * row * 16 * depth,
          baseY + side * row * 9 * depth,
          15 * depth,
          {
            mood: "fly",
            t: this.t,
            phase: i * 0.7,
            flip: f.dir < 0,
            dressed: false,
            flapRate: 0.5,
          },
        );
      }
      ctx.globalAlpha = 1;
    }
  }

  private drawPlane(ctx: CanvasRenderingContext2D, v: View) {
    if (this.plane.x > 1.2) return;
    const y = v.focusY - (560 - v.cam) * v.k * 0.35;
    if (y < 0 || y > v.horizonY) return;
    const x = this.plane.x * v.W;
    ctx.fillStyle = rgba("#e9ecf3", 0.9);
    ctx.beginPath();
    ctx.ellipse(x, y, 13, 2.6, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(x - 2, y);
    ctx.lineTo(x - 7, y + 8);
    ctx.lineTo(x - 3, y + 8);
    ctx.lineTo(x + 3, y);
    ctx.fill();
    ctx.fillRect(x - 13, y - 5, 2.5, 5);
    ctx.strokeStyle = "rgba(255, 255, 255, 0.45)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x - 14, y);
    ctx.lineTo(x - 120, y + 1);
    ctx.stroke();
    if (Math.sin(this.t * 6) > 0.6) {
      ctx.fillStyle = "#ff4b4b";
      ctx.beginPath();
      ctx.arc(x + 1, y - 2.5, 1.6, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private drawLeaves(ctx: CanvasRenderingContext2D, v: View) {
    for (const l of this.leaves) {
      ctx.save();
      ctx.translate(l.x * v.W, l.y * v.H);
      ctx.rotate(l.rot);
      ctx.scale(1, Math.cos(l.rot * 1.3));
      ctx.fillStyle = rgba(l.color, 0.85);
      ctx.beginPath();
      ctx.ellipse(0, 0, 6, 3.2, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }
}
