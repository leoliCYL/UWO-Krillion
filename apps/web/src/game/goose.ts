/** A Canada goose in a t-shirt, drawn with vector shapes so it stays crisp at any size. */
import { mix } from "./world";

/** Shirt colours. The first is Western purple; the rest tell Goose Chase players apart. */
export const SHIRT_COLORS = [
  "#5b2a9a",
  "#e2445c",
  "#2f8fe0",
  "#1fae6b",
  "#f29b1f",
  "#e05bb5",
  "#14b3b3",
  "#8a5a2b",
  "#5f6bd8",
  "#c9b21a",
  "#d4572a",
  "#3a3f4b",
];

export type GooseMood = "idle" | "fly" | "cling" | "cheer" | "sad" | "confused";

export interface GoosePose {
  /** Facing left instead of right. */
  flip?: boolean;
  mood: GooseMood;
  /** Seconds, drives flapping and idle motion. */
  t: number;
  /** Flap speed multiplier while flying. */
  flapRate?: number;
  shirt?: string;
  /** Landing squash, -1..1 (positive = squashed). */
  squash?: number;
  /** Random phase so a flock doesn't move in lockstep. */
  phase?: number;
  /** Draw the shirt (lawn geese don't wear one). */
  dressed?: boolean;
}

const BODY = "#8f7e6c";
const BODY_DARK = "#6c5d4f";
const BELLY = "#e7ddcf";
const BLACK = "#1d1b1f";

/**
 * Draw a goose with its feet at (x, y). `size` is roughly its height in pixels.
 */
export function drawGoose(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  pose: GoosePose,
) {
  const u = size / 40;
  const t = pose.t + (pose.phase ?? 0);
  const mood = pose.mood;
  const flying = mood === "fly";
  const squash = pose.squash ?? 0;
  const shirt = pose.shirt ?? SHIRT_COLORS[0]!;

  // Wing angle: 0 folded, 1 raised high, negative swept down.
  let wing = 0;
  if (flying) wing = 0.3 + Math.sin(t * 18 * (pose.flapRate ?? 1)) * 0.75;
  else if (mood === "cling") wing = 0.28 + Math.sin(t * 2.2) * 0.08;
  else if (mood === "cheer") wing = 0.85 + Math.sin(t * 12) * 0.2;
  else if (mood === "sad") wing = -0.18;
  else if (mood === "idle") wing = Math.sin(t * 0.7) > 0.97 ? 0.5 : 0;

  const bob = flying
    ? Math.sin(t * 18 * (pose.flapRate ?? 1) + 1) * 1.2 * u
    : Math.sin(t * 2) * 0.4 * u;
  let headTilt = 0;
  if (mood === "confused") headTilt = Math.sin(t * 22) * 0.22 + 0.25;
  else if (mood === "cheer") headTilt = -0.25;
  else if (mood === "sad") headTilt = 0.55;

  ctx.save();
  ctx.translate(x, y);
  ctx.scale((pose.flip ? -1 : 1) * (1 + squash * 0.18), 1 - squash * 0.18);
  ctx.translate(0, bob);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  // Far wing (behind the body).
  drawWing(ctx, u, wing * 1.05, true);

  // Legs and feet.
  ctx.strokeStyle = "#2c2a2e";
  ctx.fillStyle = "#2c2a2e";
  ctx.lineWidth = 1.6 * u;
  for (const lx of [-2.5, 2.5]) {
    ctx.beginPath();
    if (flying) {
      ctx.moveTo(lx * u, -8 * u);
      ctx.lineTo((lx - 5) * u, -3.5 * u);
    } else {
      ctx.moveTo(lx * u, -8 * u);
      ctx.lineTo(lx * u, -0.8 * u);
    }
    ctx.stroke();
    ctx.beginPath();
    if (flying) {
      ctx.moveTo((lx - 5) * u, -3.5 * u);
      ctx.lineTo((lx - 8) * u, -4.5 * u);
      ctx.lineTo((lx - 7.5) * u, -1.8 * u);
    } else {
      ctx.moveTo((lx - 1) * u, -0.8 * u);
      ctx.lineTo((lx + 4) * u, 0);
      ctx.lineTo((lx - 1.5) * u, 0.4 * u);
    }
    ctx.closePath();
    ctx.fill();
  }

  // Tail.
  ctx.fillStyle = BLACK;
  ctx.beginPath();
  ctx.moveTo(-10 * u, -17 * u);
  ctx.lineTo(-17.5 * u, -18.5 * u);
  ctx.lineTo(-16 * u, -12.5 * u);
  ctx.lineTo(-10 * u, -11.5 * u);
  ctx.fill();
  ctx.fillStyle = "#f4f1ea";
  ctx.beginPath();
  ctx.ellipse(-12 * u, -10.8 * u, 3.2 * u, 1.6 * u, 0.25, 0, Math.PI * 2);
  ctx.fill();

  // Body.
  const bodyGrad = ctx.createLinearGradient(0, -24 * u, 0, -5 * u);
  bodyGrad.addColorStop(0, mix(BODY, "#ffffff", 0.12));
  bodyGrad.addColorStop(0.7, BODY);
  bodyGrad.addColorStop(1, BODY_DARK);
  ctx.fillStyle = bodyGrad;
  ctx.beginPath();
  ctx.ellipse(0, -14.5 * u, 13 * u, 9 * u, -0.12, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = BELLY;
  ctx.beginPath();
  ctx.ellipse(3 * u, -9.5 * u, 8.5 * u, 4 * u, -0.12, 0, Math.PI * 2);
  ctx.fill();

  // T-shirt over the torso.
  if (pose.dressed !== false) {
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(0, -14.5 * u, 13.1 * u, 9.1 * u, -0.12, 0, Math.PI * 2);
    ctx.clip();
    const tee = ctx.createLinearGradient(0, -24 * u, 0, -6 * u);
    tee.addColorStop(0, mix(shirt, "#ffffff", 0.22));
    tee.addColorStop(1, mix(shirt, "#000000", 0.18));
    ctx.fillStyle = tee;
    ctx.beginPath();
    ctx.moveTo(-6.5 * u, -26 * u);
    ctx.lineTo(13 * u, -26 * u);
    ctx.lineTo(13 * u, -9 * u);
    ctx.quadraticCurveTo(3 * u, -6.5 * u, -6.5 * u, -9.5 * u);
    ctx.closePath();
    ctx.fill();
    // Hem and a little chest stripe.
    ctx.strokeStyle = mix(shirt, "#000000", 0.3);
    ctx.lineWidth = 0.9 * u;
    ctx.beginPath();
    ctx.moveTo(-6.5 * u, -9.6 * u);
    ctx.quadraticCurveTo(3 * u, -6.6 * u, 13 * u, -9.2 * u);
    ctx.stroke();
    ctx.fillStyle = "rgba(255, 255, 255, 0.9)";
    ctx.font = `700 ${5.2 * u}px "Fredoka", sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("W", 5.5 * u, -15.2 * u);
    ctx.restore();
    // Collar.
    ctx.strokeStyle = mix(shirt, "#ffffff", 0.45);
    ctx.lineWidth = 1.3 * u;
    ctx.beginPath();
    ctx.ellipse(8.5 * u, -21.3 * u, 3.2 * u, 1.4 * u, -0.5, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Neck and head.
  ctx.save();
  ctx.translate(8.5 * u, -21 * u);
  ctx.rotate(headTilt * 0.6);
  ctx.strokeStyle = BLACK;
  ctx.lineWidth = 5.2 * u;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.quadraticCurveTo(5 * u, -6 * u, 3.5 * u, -12 * u);
  ctx.stroke();
  ctx.translate(3.8 * u, -13.2 * u);
  ctx.rotate(headTilt * 0.5);
  ctx.fillStyle = BLACK;
  ctx.beginPath();
  ctx.ellipse(1 * u, 0, 5.4 * u, 4.3 * u, -0.08, 0, Math.PI * 2);
  ctx.fill();
  // White chinstrap: the Canada goose signature.
  ctx.fillStyle = "#fbfaf6";
  ctx.beginPath();
  ctx.ellipse(-0.4 * u, 1.6 * u, 3 * u, 2 * u, -0.35, 0, Math.PI * 2);
  ctx.fill();
  // Beak.
  const open = mood === "cheer" ? 0.35 : mood === "confused" ? 0.12 : 0;
  ctx.fillStyle = "#3a3a40";
  ctx.beginPath();
  ctx.moveTo(5.6 * u, -1.6 * u);
  ctx.quadraticCurveTo(9.8 * u, -1 * u, 10.5 * u, 0.4 * u);
  ctx.lineTo(5.8 * u, 0.6 * u);
  ctx.fill();
  ctx.save();
  ctx.translate(5.8 * u, 0.6 * u);
  ctx.rotate(open);
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(4.5 * u, 0);
  ctx.quadraticCurveTo(2.5 * u, 1.6 * u, 0, 1.2 * u);
  ctx.fill();
  ctx.restore();
  // Eye.
  const blink = Math.sin(t * 1.3 + 2) > 0.985 || mood === "sad";
  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  ctx.ellipse(2.6 * u, -1.3 * u, 1.55 * u, blink ? 0.35 * u : 1.55 * u, 0, 0, Math.PI * 2);
  ctx.fill();
  if (!blink) {
    ctx.fillStyle = "#121014";
    ctx.beginPath();
    ctx.arc(3 * u, -1.2 * u, 0.95 * u, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(3.3 * u, -1.6 * u, 0.35 * u, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // Near wing.
  drawWing(ctx, u, wing, false, pose.dressed !== false ? shirt : null);
  ctx.restore();
}

function drawWing(
  ctx: CanvasRenderingContext2D,
  u: number,
  lift: number,
  far: boolean,
  sleeve: string | null = null,
) {
  ctx.save();
  ctx.translate((far ? 3.5 : 1.5) * u, (far ? -19 : -17) * u);
  // Folded wings lie back along the body; raised wings sweep up and back.
  const angle = Math.PI + 0.2 - lift * 1.75;
  ctx.rotate(angle);
  const len = 17 * u;
  const width = 6.2 * u;
  const base = far ? mix(BODY_DARK, "#000000", 0.25) : BODY_DARK;
  const grad = ctx.createLinearGradient(0, 0, len, 0);
  grad.addColorStop(0, mix(base, "#ffffff", 0.08));
  grad.addColorStop(0.65, base);
  grad.addColorStop(1, mix(base, "#000000", 0.45));
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(0, -width * 0.45);
  ctx.quadraticCurveTo(len * 0.55, -width * 0.8, len, -width * 0.05);
  ctx.lineTo(len * 0.92, width * 0.18);
  ctx.lineTo(len * 0.78, width * 0.08);
  ctx.lineTo(len * 0.68, width * 0.35);
  ctx.lineTo(len * 0.55, width * 0.2);
  ctx.quadraticCurveTo(len * 0.25, width * 0.75, 0, width * 0.45);
  ctx.closePath();
  ctx.fill();
  // Feather lines.
  ctx.strokeStyle = "rgba(255, 255, 255, 0.18)";
  ctx.lineWidth = 0.7 * u;
  ctx.beginPath();
  for (const f of [0.35, 0.55, 0.75]) {
    ctx.moveTo(len * f, -width * 0.35);
    ctx.lineTo(len * (f + 0.12), width * 0.12);
  }
  ctx.stroke();
  // Sleeve cuff at the shoulder.
  if (sleeve && !far) {
    ctx.fillStyle = sleeve;
    ctx.beginPath();
    ctx.ellipse(1.2 * u, 0, 3.4 * u, width * 0.62, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}
