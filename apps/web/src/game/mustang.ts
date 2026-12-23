/**
 * JW the Mustang, Western's mascot (named after J.W. Little). An original,
 * cartoon take: a chestnut horse with a dark mane in a purple Mustangs
 * jersey. He stands on UC Hill and pops in to cheer big answers.
 */
import { FONT } from "./world";

export type MustangMood = "idle" | "wave" | "cheer";

const COAT = "#a3622f";
const COAT_DARK = "#7d4520";
const MANE = "#3a2216";
const MUZZLE = "#e8c7a0";
const JERSEY = "#5b2a9a";
const JERSEY_TRIM = "#ffffff";

/**
 * Draw JW standing upright, feet at (x, y). `size` is his height in pixels.
 * `t` drives the bounce and the waving arm.
 */
export function drawMustang(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  opts: { t: number; mood?: MustangMood; flip?: boolean } = { t: 0 },
) {
  const { t, mood = "idle", flip = false } = opts;
  const s = size / 100;
  const bounce =
    mood === "cheer" ? Math.abs(Math.sin(t * 7)) * 9 : mood === "wave" ? Math.sin(t * 3) * 1.5 : 0;
  ctx.save();
  ctx.translate(x, y - bounce * s);
  if (flip) ctx.scale(-1, 1);
  ctx.scale(s, s);
  ctx.lineJoin = "round";
  ctx.lineCap = "round";

  // Shadow on the ground (drawn in the un-bounced frame).
  ctx.save();
  ctx.translate(0, bounce);
  ctx.fillStyle = "rgba(0, 0, 0, 0.18)";
  ctx.beginPath();
  ctx.ellipse(0, 0, 24 - bounce * 0.8, 5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Legs and hooves.
  for (const side of [-1, 1]) {
    ctx.fillStyle = COAT_DARK;
    ctx.fillRect(side * 9 - 5, -30, 10, 26);
    ctx.fillStyle = "#2b1a12";
    ctx.beginPath();
    ctx.ellipse(side * 9, -3, 8, 4.5, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // Shorts.
  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  ctx.roundRect(-17, -40, 34, 14, 4);
  ctx.fill();
  ctx.fillStyle = JERSEY;
  ctx.fillRect(-17, -32, 34, 2.5);

  // Arms: one waves (or both go up to cheer).
  const armUp = mood === "cheer" ? 1 : 0;
  const wave = mood === "wave" ? Math.sin(t * 8) * 0.35 : 0;
  for (const side of [-1, 1]) {
    const raise = side > 0 ? Math.max(armUp, mood === "wave" ? 1 : 0) : armUp;
    const angle = side * (0.35 + raise * 2.2) + (side > 0 ? wave : 0);
    ctx.save();
    ctx.translate(side * 15, -66);
    ctx.rotate(angle);
    ctx.fillStyle = JERSEY;
    ctx.beginPath();
    ctx.roundRect(-5, -2, 10, 14, 4);
    ctx.fill();
    ctx.fillStyle = COAT;
    ctx.fillRect(-4, 10, 8, 14);
    ctx.fillStyle = "#2b1a12";
    ctx.beginPath();
    ctx.arc(0, 26, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Jersey.
  ctx.fillStyle = JERSEY;
  ctx.beginPath();
  ctx.moveTo(-17, -40);
  ctx.lineTo(-19, -66);
  ctx.quadraticCurveTo(0, -74, 19, -66);
  ctx.lineTo(17, -40);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = JERSEY_TRIM;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-6, -70);
  ctx.lineTo(0, -64);
  ctx.lineTo(6, -70);
  ctx.stroke();
  ctx.fillStyle = JERSEY_TRIM;
  ctx.font = `700 15px ${FONT}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("JW", 0, -52);

  // Neck and head (a horse head turned slightly toward the viewer).
  ctx.fillStyle = COAT;
  ctx.beginPath();
  ctx.moveTo(-8, -70);
  ctx.lineTo(-6, -82);
  ctx.lineTo(8, -82);
  ctx.lineTo(9, -70);
  ctx.closePath();
  ctx.fill();
  ctx.save();
  ctx.translate(2, -92);
  ctx.rotate(-0.12);
  // Ears.
  for (const side of [-1, 1]) {
    ctx.fillStyle = COAT_DARK;
    ctx.beginPath();
    ctx.moveTo(side * 6 - 3, -14);
    ctx.lineTo(side * 9, -27);
    ctx.lineTo(side * 11 + 2, -12);
    ctx.closePath();
    ctx.fill();
  }
  // Head.
  ctx.fillStyle = COAT;
  ctx.beginPath();
  ctx.ellipse(0, -2, 13, 16, 0, 0, Math.PI * 2);
  ctx.fill();
  // Muzzle.
  ctx.fillStyle = MUZZLE;
  ctx.beginPath();
  ctx.ellipse(3, 11, 11, 8.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#6b3d1e";
  for (const nx of [-1, 7]) {
    ctx.beginPath();
    ctx.ellipse(nx, 10, 1.8, 2.4, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // Smile, wider when cheering.
  ctx.strokeStyle = "#5b2f16";
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  if (mood === "cheer") {
    ctx.fillStyle = "#5b1f2a";
    ctx.moveTo(-4, 15);
    ctx.quadraticCurveTo(3, 22, 10, 15);
    ctx.closePath();
    ctx.fill();
  } else {
    ctx.moveTo(-3, 15);
    ctx.quadraticCurveTo(3, 19, 9, 15);
    ctx.stroke();
  }
  // Blaze down the face.
  ctx.fillStyle = "rgba(255, 255, 255, 0.85)";
  ctx.beginPath();
  ctx.moveTo(-1, -14);
  ctx.quadraticCurveTo(3, -4, 2, 4);
  ctx.quadraticCurveTo(-1, -4, -1, -14);
  ctx.fill();
  // Eyes.
  for (const ex of [-6, 8]) {
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.ellipse(ex, -4, 4, 4.6, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#1c1410";
    ctx.beginPath();
    ctx.arc(ex + 0.8, -3.5, 2.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(ex + 1.6, -4.6, 0.8, 0, Math.PI * 2);
    ctx.fill();
  }
  // Mane: a swoosh over the forehead and down the neck.
  ctx.fillStyle = MANE;
  ctx.beginPath();
  ctx.moveTo(-10, -12);
  ctx.quadraticCurveTo(-2, -26, 10, -16);
  ctx.quadraticCurveTo(2, -16, -2, -8);
  ctx.quadraticCurveTo(-6, -12, -10, -12);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(-12, -10);
  ctx.quadraticCurveTo(-20, 4, -16, 22);
  ctx.quadraticCurveTo(-12, 10, -9, 4);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  ctx.restore();
}
