/**
 * School-spirit stickers slapped on UC Tower. All original designs: no
 * official logos, just Western in-jokes and pride.
 */
import { FONT, roundRect, type View } from "./world";

type Kind = "proud" | "stangs" | "hack" | "est" | "goose" | "hoco" | "vanier" | "w" | "forest";

interface Sticker {
  kind: Kind;
  /** Height on the tower in metres. */
  m: number;
  /** Horizontal position as a fraction of tower width from the centre. */
  rel: number;
  rot: number;
  /** Size as a fraction of tower width. */
  size: number;
}

// Placed beside the windows, mostly over the buttresses, alternating sides.
const STICKERS: Sticker[] = [
  { kind: "goose", m: 7, rel: -0.36, rot: -0.12, size: 0.2 },
  { kind: "proud", m: 31, rel: 0.34, rot: 0.1, size: 0.22 },
  { kind: "hack", m: 52, rel: -0.35, rot: -0.08, size: 0.21 },
  { kind: "stangs", m: 72, rel: 0.33, rot: 0.14, size: 0.24 },
  { kind: "est", m: 96, rel: -0.34, rot: 0.06, size: 0.19 },
  { kind: "vanier", m: 118, rel: 0.35, rot: -0.1, size: 0.21 },
  { kind: "hoco", m: 140, rel: -0.34, rot: 0.12, size: 0.21 },
  { kind: "w", m: 180, rel: 0.36, rot: -0.06, size: 0.19 },
  { kind: "forest", m: 226, rel: -0.3, rot: 0.08, size: 0.19 },
];

const PURPLE = "#5b2a9a";
const PURPLE_LIGHT = "#8a54d6";
const GOLD = "#ffc531";

export function drawStickers(ctx: CanvasRenderingContext2D, v: View) {
  for (const s of STICKERS) {
    const y = v.y(s.m);
    const size = Math.max(26, v.towerW * s.size);
    if (y < -size || y > v.H + size) continue;
    const x = v.towerX + s.rel * v.towerW;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(s.rot);
    ctx.shadowColor = "rgba(30, 15, 5, 0.35)";
    ctx.shadowBlur = 4;
    ctx.shadowOffsetY = 2;
    STICKER_ART[s.kind](ctx, size);
    ctx.restore();
    // Night: stickers sit in the tower's shadow.
    if (v.dark > 0.05) {
      ctx.fillStyle = `rgba(10, 12, 30, ${v.dark * 0.45})`;
      ctx.beginPath();
      ctx.arc(x, y, size * 0.6, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function label(ctx: CanvasRenderingContext2D, text: string, y: number, px: number, color: string) {
  ctx.shadowColor = "transparent";
  ctx.fillStyle = color;
  ctx.font = `700 ${px}px ${FONT}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, 0, y);
}

/** White die-cut border: fill the path twice, fat white then the colour. */
function dieCut(ctx: CanvasRenderingContext2D, path: () => void, fill: string, border: number) {
  path();
  ctx.lineJoin = "round";
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = border * 2;
  ctx.stroke();
  ctx.fillStyle = "#ffffff";
  ctx.fill();
  ctx.shadowColor = "transparent";
  path();
  ctx.fillStyle = fill;
  ctx.fill();
}

const STICKER_ART: Record<Kind, (ctx: CanvasRenderingContext2D, size: number) => void> = {
  proud(ctx, size) {
    const r = size / 2;
    dieCut(
      ctx,
      () => {
        ctx.beginPath();
        ctx.moveTo(0, r * 0.85);
        ctx.bezierCurveTo(-r * 1.3, -r * 0.1, -r * 0.6, -r * 1.05, 0, -r * 0.45);
        ctx.bezierCurveTo(r * 0.6, -r * 1.05, r * 1.3, -r * 0.1, 0, r * 0.85);
        ctx.closePath();
      },
      PURPLE,
      size * 0.06,
    );
    label(ctx, "PURPLE", -r * 0.18, size * 0.17, "#ffffff");
    label(ctx, "& PROUD", r * 0.12, size * 0.15, GOLD);
  },

  stangs(ctx, size) {
    const w = size * 1.25;
    const h = size * 0.55;
    dieCut(
      ctx,
      () => {
        ctx.beginPath();
        ctx.moveTo(-w / 2, -h / 2);
        ctx.lineTo(w / 2, 0);
        ctx.lineTo(-w / 2, h / 2);
        ctx.closePath();
      },
      PURPLE,
      size * 0.05,
    );
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(-w / 2, -h / 2, w * 0.08, h);
    label(ctx, "GO STANGS!", 0, size * 0.15, "#ffffff");
  },

  hack(ctx, size) {
    // A pixel-art "digital mustang" head, hackathon style.
    const box = size * 0.95;
    dieCut(
      ctx,
      () => roundRect(ctx, -box / 2, -box / 2, box, box, box * 0.16),
      "#1d1238",
      size * 0.05,
    );
    // Side profile facing right: teal mane (2), gold eye (3), dark nostril (4).
    const grid = [
      "..22......",
      ".2211.....",
      "22111.....",
      "2113111...",
      "21111111..",
      ".111111111",
      ".111..1114",
      ".111...11.",
      ".111......",
      ".111......",
    ];
    const cell = (box * 0.64) / 10;
    const ox = -cell * 5;
    const oy = -box * 0.42;
    grid.forEach((row, gy) => {
      [...row].forEach((c, gx) => {
        if (c === ".") return;
        ctx.fillStyle =
          c === "2" ? "#3de0c8" : c === "3" ? GOLD : c === "4" ? "#1d1238" : PURPLE_LIGHT;
        ctx.fillRect(ox + gx * cell, oy + gy * cell, cell + 0.5, cell + 0.5);
      });
    });
    label(ctx, "HACK", box * 0.33, size * 0.16, "#3de0c8");
  },

  est(ctx, size) {
    const r = size / 2;
    dieCut(
      ctx,
      () => {
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
      },
      PURPLE,
      size * 0.05,
    );
    ctx.strokeStyle = GOLD;
    ctx.lineWidth = size * 0.04;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.82, 0, Math.PI * 2);
    ctx.stroke();
    label(ctx, "EST.", -r * 0.3, size * 0.15, GOLD);
    label(ctx, "1878", r * 0.15, size * 0.24, "#ffffff");
  },

  goose(ctx, size) {
    const r = size / 2;
    dieCut(
      ctx,
      () => {
        ctx.beginPath();
        ctx.moveTo(0, -r);
        ctx.lineTo(r, 0);
        ctx.lineTo(0, r);
        ctx.lineTo(-r, 0);
        ctx.closePath();
      },
      "#ffd23f",
      size * 0.05,
    );
    ctx.strokeStyle = "#1c1c1c";
    ctx.lineWidth = size * 0.035;
    ctx.beginPath();
    ctx.moveTo(0, -r * 0.86);
    ctx.lineTo(r * 0.86, 0);
    ctx.lineTo(0, r * 0.86);
    ctx.lineTo(-r * 0.86, 0);
    ctx.closePath();
    ctx.stroke();
    // Goose silhouette.
    ctx.fillStyle = "#1c1c1c";
    ctx.beginPath();
    ctx.ellipse(r * 0.05, r * 0.2, r * 0.32, r * 0.18, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = size * 0.07;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(-r * 0.18, r * 0.12);
    ctx.quadraticCurveTo(-r * 0.3, -r * 0.2, -r * 0.12, -r * 0.36);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-r * 0.12, -r * 0.4);
    ctx.lineTo(-r * 0.32, -r * 0.34);
    ctx.stroke();
  },

  hoco(ctx, size) {
    const r = size / 2;
    dieCut(
      ctx,
      () => {
        ctx.beginPath();
        for (let i = 0; i < 20; i++) {
          const a = (i / 20) * Math.PI * 2;
          const rr = i % 2 ? r * 0.78 : r;
          ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
        }
        ctx.closePath();
      },
      GOLD,
      size * 0.05,
    );
    label(ctx, "HOCO", 0, size * 0.24, PURPLE);
  },

  vanier(ctx, size) {
    const w = size * 0.9;
    const h = size * 1.05;
    dieCut(ctx, () => roundRect(ctx, -w / 2, -h / 2, w, h, w * 0.18), PURPLE, size * 0.05);
    // Trophy.
    ctx.fillStyle = GOLD;
    ctx.beginPath();
    ctx.moveTo(-w * 0.25, -h * 0.36);
    ctx.lineTo(w * 0.25, -h * 0.36);
    ctx.quadraticCurveTo(w * 0.24, -h * 0.05, 0, -h * 0.02);
    ctx.quadraticCurveTo(-w * 0.24, -h * 0.05, -w * 0.25, -h * 0.36);
    ctx.fill();
    ctx.fillRect(-w * 0.04, -h * 0.04, w * 0.08, h * 0.1);
    ctx.fillRect(-w * 0.16, h * 0.06, w * 0.32, h * 0.06);
    label(ctx, "8× VANIER", h * 0.26, size * 0.14, "#ffffff");
  },

  w(ctx, size) {
    const r = size / 2;
    dieCut(
      ctx,
      () => {
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
      },
      "#ffffff",
      size * 0.04,
    );
    ctx.fillStyle = PURPLE;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.84, 0, Math.PI * 2);
    ctx.fill();
    label(ctx, "W", r * 0.04, size * 0.56, "#ffffff");
  },

  forest(ctx, size) {
    const w = size * 1.2;
    const h = size * 0.62;
    dieCut(ctx, () => roundRect(ctx, -w / 2, -h / 2, w, h, h * 0.5), "#2f7d4a", size * 0.05);
    // Little tree.
    ctx.fillStyle = "#bff0c4";
    ctx.beginPath();
    ctx.moveTo(-w * 0.34, -h * 0.28);
    ctx.lineTo(-w * 0.22, h * 0.12);
    ctx.lineTo(-w * 0.46, h * 0.12);
    ctx.closePath();
    ctx.fill();
    label(ctx, "FOREST CITY", w * 0.08, size * 0.12, "#ffffff");
  },
};
