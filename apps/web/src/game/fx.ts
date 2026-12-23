/** Particles and pop-up effects, anchored in the world (x in px, height in metres). */
import { FONT, clamp, easeOutBack, rgba, type View } from "./world";

type Kind = "confetti" | "spark" | "feather" | "puff" | "ring" | "streak";

interface Particle {
  kind: Kind;
  x: number;
  m: number;
  vx: number;
  /** Metres per second, up is positive. */
  vm: number;
  rot: number;
  vr: number;
  size: number;
  color: string;
  life: number;
  max: number;
}

interface Popup {
  text: string;
  sub?: string;
  color: string;
  x: number;
  m: number;
  life: number;
  max: number;
}

interface Rays {
  x: number;
  m: number;
  color: string;
  life: number;
  max: number;
}

export class Effects {
  private particles: Particle[] = [];
  private popups: Popup[] = [];
  private rays: Rays[] = [];
  flash = 0;
  flashColor = "#ffffff";
  shake = 0;

  private add(p: Partial<Particle> & Pick<Particle, "kind" | "x" | "m">) {
    if (this.particles.length > 600) this.particles.shift();
    this.particles.push({
      vx: 0,
      vm: 0,
      rot: 0,
      vr: 0,
      size: 4,
      color: "#ffffff",
      life: 0,
      max: 1,
      ...p,
    });
  }

  confetti(x: number, m: number, colors: string[], count: number, spread = 1) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const speed = (60 + Math.random() * 220) * spread;
      this.add({
        kind: "confetti",
        x,
        m,
        vx: Math.cos(a) * speed,
        vm: Math.sin(a) * speed * 0.12 + 6 * spread,
        rot: Math.random() * 6,
        vr: (Math.random() - 0.5) * 14,
        size: 4 + Math.random() * 5,
        color: colors[i % colors.length]!,
        max: 1.4 + Math.random() * 1.2,
      });
    }
  }

  sparkles(x: number, m: number, color: string, count: number, radius = 40) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      this.add({
        kind: "spark",
        x: x + Math.cos(a) * radius * Math.random(),
        m: m + (Math.sin(a) * radius * Math.random()) / 10,
        vx: Math.cos(a) * 30,
        vm: Math.sin(a) * 3 + 1,
        size: 3 + Math.random() * 5,
        color,
        max: 0.6 + Math.random() * 0.8,
      });
    }
  }

  feathers(x: number, m: number, count: number) {
    for (let i = 0; i < count; i++)
      this.add({
        kind: "feather",
        x: x + (Math.random() - 0.5) * 20,
        m: m + Math.random() * 2,
        vx: (Math.random() - 0.5) * 40,
        vm: -1.5 - Math.random() * 2,
        rot: Math.random() * 6,
        vr: (Math.random() - 0.5) * 3,
        size: 5 + Math.random() * 4,
        color: Math.random() < 0.5 ? "#8f7e6c" : "#e7ddcf",
        max: 2 + Math.random() * 1.5,
      });
  }

  puff(x: number, m: number, color = "#ffffff", count = 8) {
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2;
      this.add({
        kind: "puff",
        x,
        m,
        vx: Math.cos(a) * 50,
        vm: Math.sin(a) * 3,
        size: 6 + Math.random() * 6,
        color,
        max: 0.6,
      });
    }
  }

  ring(x: number, m: number, color: string, size = 1) {
    this.add({ kind: "ring", x, m, size: 90 * size, color, max: 0.7 });
  }

  /** Speed lines behind a climbing goose. */
  streak(x: number, m: number) {
    this.add({
      kind: "streak",
      x: x + (Math.random() - 0.5) * 50,
      m: m - 2 - Math.random() * 4,
      vm: -10,
      size: 18 + Math.random() * 26,
      color: "#ffffff",
      max: 0.35,
    });
  }

  popup(x: number, m: number, text: string, color: string, sub?: string) {
    this.popups.push({ x, m, text, color, sub, life: 0, max: 1.9 });
  }

  lightRays(x: number, m: number, color: string, seconds = 2.4) {
    this.rays.push({ x, m, color, life: 0, max: seconds });
  }

  update(dt: number) {
    for (const p of this.particles) {
      p.life += dt;
      p.x += p.vx * dt;
      p.m += p.vm * dt;
      p.rot += p.vr * dt;
      if (p.kind === "confetti") {
        p.vx *= 1 - dt * 1.8;
        p.vm -= 14 * dt;
        p.vm = Math.max(p.vm, -9);
      } else if (p.kind === "feather") {
        p.vx = Math.sin(p.life * 3 + p.rot) * 30;
      } else if (p.kind === "spark" || p.kind === "puff") {
        p.vx *= 1 - dt * 3;
        p.vm *= 1 - dt * 3;
      }
    }
    this.particles = this.particles.filter((p) => p.life < p.max);
    for (const p of this.popups) p.life += dt;
    this.popups = this.popups.filter((p) => p.life < p.max);
    for (const r of this.rays) r.life += dt;
    this.rays = this.rays.filter((r) => r.life < r.max);
    this.flash = Math.max(0, this.flash - dt * 2.2);
    this.shake = Math.max(0, this.shake - dt * 2.5);
  }

  /** Rays sit behind the goose; call before drawing climbers. */
  drawBehind(ctx: CanvasRenderingContext2D, v: View) {
    for (const r of this.rays) {
      const t = r.life / r.max;
      const alpha = Math.sin(t * Math.PI) * 0.55;
      const x = r.x;
      const y = v.y(r.m);
      const len = Math.max(v.W, v.H) * 0.7;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(r.life * 0.6);
      for (let i = 0; i < 12; i++) {
        ctx.rotate((Math.PI * 2) / 12);
        const g = ctx.createLinearGradient(0, 0, len, 0);
        g.addColorStop(0, rgba(r.color, alpha));
        g.addColorStop(1, rgba(r.color, 0));
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(len, -len * 0.09);
        ctx.lineTo(len, len * 0.09);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }
  }

  drawFront(ctx: CanvasRenderingContext2D, v: View) {
    for (const p of this.particles) {
      const y = v.y(p.m);
      if (y < -60 || y > v.H + 60) continue;
      const t = p.life / p.max;
      const fade = 1 - t;
      ctx.save();
      ctx.translate(p.x, y);
      switch (p.kind) {
        case "confetti":
          ctx.rotate(p.rot);
          ctx.globalAlpha = clamp(fade * 2, 0, 1);
          ctx.fillStyle = p.color;
          ctx.fillRect(
            -p.size / 2,
            (-p.size / 4) * Math.abs(Math.cos(p.rot * 2)),
            p.size,
            (p.size / 2) * Math.abs(Math.cos(p.rot * 2)) + 1,
          );
          break;
        case "spark": {
          ctx.globalAlpha = fade;
          ctx.fillStyle = p.color;
          const s = p.size * (0.6 + Math.sin(t * Math.PI) * 0.6);
          ctx.beginPath();
          for (let i = 0; i < 8; i++) {
            const r = i % 2 ? s * 0.28 : s;
            const a = (i / 8) * Math.PI * 2;
            ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
          }
          ctx.closePath();
          ctx.fill();
          break;
        }
        case "feather":
          ctx.rotate(Math.sin(p.life * 3 + p.rot) * 0.8);
          ctx.globalAlpha = clamp(fade * 1.5, 0, 1);
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.ellipse(0, 0, p.size, p.size * 0.32, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = "rgba(0,0,0,0.25)";
          ctx.lineWidth = 0.8;
          ctx.beginPath();
          ctx.moveTo(-p.size, 0);
          ctx.lineTo(p.size, 0);
          ctx.stroke();
          break;
        case "puff":
          ctx.globalAlpha = fade * 0.7;
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.arc(0, 0, p.size * (1 + t), 0, Math.PI * 2);
          ctx.fill();
          break;
        case "ring":
          ctx.globalAlpha = fade;
          ctx.strokeStyle = p.color;
          ctx.lineWidth = 5 * fade + 1;
          ctx.beginPath();
          ctx.arc(0, 0, p.size * (0.2 + t), 0, Math.PI * 2);
          ctx.stroke();
          break;
        case "streak":
          ctx.globalAlpha = fade * 0.6;
          ctx.fillStyle = p.color;
          ctx.fillRect(-1, 0, 2, p.size);
          break;
      }
      ctx.restore();
    }

    // Floating "+75 m" pop-ups.
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (const p of this.popups) {
      const t = p.life / p.max;
      const pop = easeOutBack(clamp(t / 0.25, 0, 1));
      const y = v.y(p.m) - 50 - t * 40;
      ctx.globalAlpha = t > 0.75 ? (1 - t) / 0.25 : 1;
      ctx.save();
      ctx.translate(p.x, y);
      ctx.scale(pop, pop);
      ctx.font = `700 30px ${FONT}`;
      ctx.lineWidth = 6;
      ctx.strokeStyle = "rgba(20, 10, 40, 0.85)";
      ctx.strokeText(p.text, 0, 0);
      ctx.fillStyle = p.color;
      ctx.fillText(p.text, 0, 0);
      if (p.sub) {
        ctx.font = `700 14px ${FONT}`;
        ctx.lineWidth = 4;
        ctx.strokeText(p.sub, 0, 24);
        ctx.fillStyle = "#ffffff";
        ctx.fillText(p.sub, 0, 24);
      }
      ctx.restore();
      ctx.globalAlpha = 1;
    }
  }

  drawScreen(ctx: CanvasRenderingContext2D, v: View) {
    if (this.flash > 0) {
      ctx.fillStyle = rgba(this.flashColor, this.flash * 0.6);
      ctx.fillRect(0, 0, v.W, v.H);
    }
  }
}
