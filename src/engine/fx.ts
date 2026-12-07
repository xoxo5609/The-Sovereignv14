import { argbToCss } from './prefs';

export const PIF = Math.PI;

export interface Pt {
  x: number;
  y: number;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function lerpPt(a: Pt, b: Pt, t: number): Pt {
  return { x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t) };
}

export function clamp01(t: number): number {
  return t < 0 ? 0 : t > 1 ? 1 : t;
}

export function lerpColor(a: number, b: number, t: number): number {
  const k = clamp01(t);
  const aa = (a >>> 24) & 0xff;
  const ar = (a >>> 16) & 0xff;
  const ag = (a >>> 8) & 0xff;
  const ab = a & 0xff;

  const ba = (b >>> 24) & 0xff;
  const br = (b >>> 16) & 0xff;
  const bg = (b >>> 8) & 0xff;
  const bb = b & 0xff;

  const ra = Math.round(aa + (ba - aa) * k) & 0xff;
  const rr = Math.round(ar + (br - ar) * k) & 0xff;
  const rg = Math.round(ag + (bg - ag) * k) & 0xff;
  const rb = Math.round(ab + (bb - ab) * k) & 0xff;

  return ((ra << 24) | (rr << 16) | (rg << 8) | rb) >>> 0;
}

export function withAlpha(color: number, a: number): number {
  const clamped = Math.max(0, Math.min(255, Math.round(a)));
  return ((color & 0x00ffffff) | (clamped << 24)) >>> 0;
}

export const Ease = {
  clamp01,
  inOutCubic(t: number): number {
    const x = clamp01(t);
    return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
  },
  outCubic(t: number): number {
    const x = 1 - clamp01(t);
    return 1 - x * x * x;
  },
  outBack(t: number): number {
    const c1 = 1.70158;
    const c3 = c1 + 1;
    const x = clamp01(t) - 1;
    return 1 + c3 * x * x * x + c1 * x * x;
  },
  outBounce(t: number): number {
    const n1 = 7.5625;
    const d1 = 2.75;
    let x = clamp01(t);
    if (x < 1 / d1) {
      return n1 * x * x;
    } else if (x < 2 / d1) {
      x -= 1.5 / d1;
      return n1 * x * x + 0.75;
    } else if (x < 2.5 / d1) {
      x -= 2.25 / d1;
      return n1 * x * x + 0.9375;
    } else {
      x -= 2.625 / d1;
      return n1 * x * x + 0.984375;
    }
  },
};

export interface Ring {
  x: number;
  y: number;
  rx: number;
  ry: number;
  start: number;
  dur: number;
  color: number;
  grow: number;
}

export type ParticleKind = 'orb' | 'shard' | 'square' | 'spark' | 'diamond' | 'ring';

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  age: number;
  size: number;
  color: number;
  gravity: number;
  kind: ParticleKind;
  rot: number;
  vr: number;
}

export class ParticleSystem {
  private items: Particle[] = [];

  rand(): number {
    return Math.random();
  }

  clear() {
    this.items = [];
  }

  emitKind(
    x: number,
    y: number,
    vx: number,
    vy: number,
    life: number,
    size: number,
    color: number,
    kind: ParticleKind = 'orb',
    gravity = 0
  ) {
    if (this.items.length > 680) return;
    this.items.push({
      x,
      y,
      vx,
      vy,
      life,
      age: 0,
      size,
      color,
      gravity,
      kind,
      rot: Math.random() * 360,
      vr: (Math.random() - 0.5) * 900,
    });
  }

  emit(
    x: number,
    y: number,
    vx: number,
    vy: number,
    life: number,
    size: number,
    color: number,
    gravity = 0,
    shard = false,
    square = false
  ) {
    const kind: ParticleKind = square ? 'square' : shard ? 'shard' : 'orb';
    this.emitKind(x, y, vx, vy, life, size, color, kind, gravity);
  }

  burstKind(
    x: number,
    y: number,
    count: number,
    speedMin: number,
    speedMax: number,
    life: number,
    size: number,
    colors: number[],
    kind: ParticleKind,
    gravity = 0
  ) {
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * 2 * PIF;
      const sp = speedMin + (speedMax - speedMin) * Math.random();
      const col = colors[Math.floor(Math.random() * colors.length)];
      this.emitKind(
        x,
        y,
        Math.cos(ang) * sp,
        Math.sin(ang) * sp,
        life * (0.6 + 0.6 * Math.random()),
        size * (0.6 + 0.8 * Math.random()),
        col,
        kind,
        gravity
      );
    }
  }

  burst(
    x: number,
    y: number,
    count: number,
    speedMin: number,
    speedMax: number,
    life: number,
    size: number,
    colors: number[],
    gravity: number,
    shard: boolean
  ) {
    this.burstKind(x, y, count, speedMin, speedMax, life, size, colors, shard ? 'shard' : 'orb', gravity);
  }

  update(dt: number) {
    for (let i = this.items.length - 1; i >= 0; i--) {
      const p = this.items[i];
      p.age += dt;
      if (p.age >= p.life) {
        this.items.splice(i, 1);
      } else {
        const drag = Math.max(0, 1 - 2.2 * dt);
        p.vx *= drag;
        p.vy *= drag;
        p.vy += p.gravity * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.rot += p.vr * dt;
      }
    }
  }

  draw(ctx: CanvasRenderingContext2D) {
    if (this.items.length === 0) return;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const p of this.items) {
      const k = Math.max(0, 1 - p.age / p.life);
      const baseA = (p.color >>> 24) & 0xff;
      const a = Math.round(baseA * k);
      if (a <= 0) continue;

      if (p.kind === 'square') {
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate((p.rot * Math.PI) / 180);
        ctx.fillStyle = argbToCss(p.color, a);
        const q = p.size * (0.5 + 0.5 * k);
        ctx.fillRect(-q, -q, q * 2, q * 2);
        ctx.restore();
      } else if (p.kind === 'shard') {
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate((p.rot * Math.PI) / 180);
        ctx.fillStyle = argbToCss(p.color, a);
        ctx.fillRect(-p.size, -p.size * 0.32, p.size * 2, p.size * 0.64);
        ctx.restore();
      } else if (p.kind === 'spark') {
        const speed = Math.hypot(p.vx, p.vy);
        const ang = speed > 1 ? Math.atan2(p.vy, p.vx) : (p.rot * Math.PI) / 180;
        const tailLen = Math.max(p.size * 1.8, Math.min(p.size * 6.5, speed * 0.045)) * k;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(ang);
        ctx.lineCap = 'round';
        ctx.strokeStyle = argbToCss(p.color, a * 0.45);
        ctx.lineWidth = p.size * 1.5;
        ctx.beginPath();
        ctx.moveTo(-tailLen, 0);
        ctx.lineTo(p.size * 0.6, 0);
        ctx.stroke();

        ctx.strokeStyle = argbToCss(0xffffffff, a * 0.85);
        ctx.lineWidth = Math.max(1, p.size * 0.55);
        ctx.beginPath();
        ctx.moveTo(-tailLen * 0.6, 0);
        ctx.lineTo(p.size * 0.6, 0);
        ctx.stroke();
        ctx.restore();
      } else if (p.kind === 'diamond') {
        const sz = p.size * (0.8 + 0.9 * k);
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate((p.rot * Math.PI) / 360);
        ctx.fillStyle = argbToCss(p.color, a * 0.55);
        ctx.beginPath();
        ctx.moveTo(0, -sz * 2.1);
        ctx.lineTo(sz * 0.52, -sz * 0.52);
        ctx.lineTo(sz * 2.1, 0);
        ctx.lineTo(sz * 0.52, sz * 0.52);
        ctx.lineTo(0, sz * 2.1);
        ctx.lineTo(-sz * 0.52, sz * 0.52);
        ctx.lineTo(-sz * 2.1, 0);
        ctx.lineTo(-sz * 0.52, -sz * 0.52);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = argbToCss(0xffffffff, a * 0.9);
        ctx.beginPath();
        ctx.arc(0, 0, Math.max(0.8, sz * 0.42), 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      } else if (p.kind === 'ring') {
        const progress = p.age / p.life;
        const rad = p.size * (1 + 2.8 * Ease.outCubic(progress));
        ctx.strokeStyle = argbToCss(p.color, a * 0.85);
        ctx.lineWidth = Math.max(1, p.size * 0.35 * k);
        ctx.beginPath();
        ctx.arc(p.x, p.y, rad, 0, Math.PI * 2);
        ctx.stroke();
      } else {
        ctx.fillStyle = argbToCss(p.color, a / 3);
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * 2.5 * k + 1, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = argbToCss(p.color, a);
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * k + 0.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }
}
