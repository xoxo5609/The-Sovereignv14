import { Ease, Pt, lerp, lerpColor, withAlpha } from './fx';
import { argbToCss } from './prefs';
import { PieceKind } from '../types/game';

export type GfxQuality = 0 | 1 | 2;

interface ArenaMote {
  nx: number;
  ny: number;
  speed: number;
  drift: number;
  phase: number;
  size: number;
}

const ARENA_MOTES: ArenaMote[] = Array.from({ length: 28 }, (_, i) => ({
  nx: ((i * 37 + 13) % 100) / 100,
  ny: ((i * 53 + 7) % 100) / 100,
  speed: 0.016 + ((i * 19) % 10) * 0.0025,
  drift: 0.012 + ((i * 23) % 7) * 0.004,
  phase: i * 0.85,
  size: 1.3 + (i % 3) * 0.85,
}));

export function drawArenaBackdrop(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  accent: number,
  time: number,
  quality: GfxQuality
) {
  const cx = w * 0.5;
  const cy = h * 0.5;
  const minDim = Math.min(w, h);
  const bright = lerpColor(accent, 0xffffffff, 0.52);

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';

  // Subtle rotating concentric arena energy rings behind the board
  const ringCount = quality === 2 ? 3 : quality === 1 ? 2 : 1;
  for (let i = 0; i < ringCount; i++) {
    const rad = minDim * (0.38 + i * 0.14);
    const dir = i % 2 === 0 ? 1 : -1;
    const rot = time * (0.14 + i * 0.06) * dir;
    const pulse = 0.72 + 0.28 * Math.sin(time * 1.6 + i * 1.7);

    ctx.strokeStyle = argbToCss(accent, (quality === 2 ? 24 : 18) * pulse);
    ctx.lineWidth = 1.2 + i * 0.35;
    ctx.beginPath();
    ctx.ellipse(cx, cy, rad, rad * 0.86, 0, rot, rot + Math.PI * 0.72);
    ctx.stroke();

    ctx.beginPath();
    ctx.ellipse(cx, cy, rad, rad * 0.86, 0, rot + Math.PI, rot + Math.PI * 1.72);
    ctx.stroke();
  }

  // Perspective outer horizon lines for depth
  if (quality >= 1) {
    const rayCount = quality === 2 ? 8 : 4;
    ctx.strokeStyle = argbToCss(accent, quality === 2 ? 15 : 10);
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = 0; i < rayCount; i++) {
      const a = (i * Math.PI * 2) / rayCount + time * 0.03;
      const r0 = minDim * 0.42;
      const r1 = Math.max(w, h) * 0.72;
      ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0 * 0.85);
      ctx.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1 * 0.85);
    }
    ctx.stroke();
  }

  // Floating ambient cyber motes
  const moteCount = quality === 2 ? 28 : quality === 1 ? 16 : 9;
  for (let i = 0; i < moteCount; i++) {
    const m = ARENA_MOTES[i];
    const py = ((m.ny - time * m.speed) % 1 + 1) % 1;
    const px = m.nx + Math.sin(time * 0.7 + m.phase) * m.drift;
    const alpha = Math.sin(py * Math.PI) * (quality === 2 ? 95 : 70);
    if (alpha <= 2) continue;
    const x = px * w;
    const y = py * h;
    ctx.fillStyle = argbToCss(i % 3 === 0 ? bright : accent, alpha);
    ctx.beginPath();
    ctx.arc(x, y, m.size, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

export function drawPieceSheenUnderlay(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  tilt: number,
  lift: number,
  kind: PieceKind,
  accent: number,
  time: number,
  isCheckedKing: boolean,
  isActiveTurn: boolean,
  quality: GfxQuality
) {
  if (size <= 2) return;
  const ry = Math.max(0.32, tilt * 0.42);
  const cy = y - lift * size + size * 0.14;

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';

  if (isCheckedKing) {
    const pulse = 0.6 + 0.4 * Math.sin(time * 9.5);
    const r = size * (0.56 + 0.08 * pulse);
    ctx.strokeStyle = `rgba(255, 58, 78, ${(0.55 + 0.35 * pulse).toFixed(3)})`;
    ctx.lineWidth = Math.max(1.5, size * 0.05);
    ctx.beginPath();
    ctx.ellipse(x, cy, r, r * ry, 0, 0, Math.PI * 2);
    ctx.stroke();

    if (quality >= 1) {
      const grad = ctx.createRadialGradient(x, cy, r * 0.15, x, cy, r * 1.15);
      grad.addColorStop(0, `rgba(255, 58, 78, ${(0.28 * pulse).toFixed(3)})`);
      grad.addColorStop(1, 'rgba(255, 58, 78, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.ellipse(x, cy, r * 1.15, r * 1.15 * ry, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if ((kind === 'K' || kind === 'Q') && isActiveTurn) {
    const pulse = 0.72 + 0.28 * Math.sin(time * 3.1 + (kind === 'K' ? 0 : 1.5));
    const r = size * (kind === 'K' ? 0.54 : 0.5);
    const rot = time * (kind === 'K' ? 1.1 : -1.5);
    ctx.strokeStyle = argbToCss(accent, (quality === 2 ? 125 : 90) * pulse);
    ctx.lineWidth = Math.max(1.1, size * 0.028);
    ctx.beginPath();
    ctx.ellipse(x, cy, r, r * ry, 0, rot, rot + Math.PI * 0.75);
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(x, cy, r, r * ry, 0, rot + Math.PI, rot + Math.PI * 1.75);
    ctx.stroke();
  }

  ctx.restore();
}

export function drawPieceMetallicSheen(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  lift: number,
  accent: number,
  time: number,
  phaseSeed: number,
  quality: GfxQuality
) {
  if (quality === 0 || size <= 6) return;
  const cycle = ((time * 0.42 + phaseSeed) % 3.6);
  if (cycle > 1.0) return;

  const p = Ease.inOutCubic(cycle);
  const py = y - lift * size - size * 0.28;
  const sweepX = x + lerp(-size * 0.24, size * 0.24, p);
  const alpha = Math.sin(p * Math.PI) * (quality === 2 ? 95 : 65);
  if (alpha <= 2) return;

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const g = ctx.createRadialGradient(sweepX, py, 0, sweepX, py, size * 0.26);
  g.addColorStop(0, argbToCss(0xffffffff, alpha));
  g.addColorStop(0.45, argbToCss(accent, alpha * 0.48));
  g.addColorStop(1, argbToCss(accent, 0));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(sweepX, py, size * 0.26, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

interface TileRipple {
  active: boolean;
  r: number;
  c: number;
  start: number;
  dur: number;
  color: number;
  isCapture: boolean;
}

interface CaptureScorch {
  active: boolean;
  r: number;
  c: number;
  start: number;
  dur: number;
  color: number;
}

interface VictoryFinisher {
  active: boolean;
  r: number;
  c: number;
  start: number;
  dur: number;
  color: number;
}

const MAX_RIPPLES = 20;
const MAX_SCORCH = 10;

export class TileRippleManager {
  private ripples: TileRipple[] = Array.from({ length: MAX_RIPPLES }, () => ({
    active: false,
    r: 0,
    c: 0,
    start: 0,
    dur: 600,
    color: 0xffffffff,
    isCapture: false,
  }));

  private scorches: CaptureScorch[] = Array.from({ length: MAX_SCORCH }, () => ({
    active: false,
    r: 0,
    c: 0,
    start: 0,
    dur: 1800,
    color: 0xffff4d5e,
  }));

  private finisher: VictoryFinisher = {
    active: false,
    r: 4,
    c: 4,
    start: 0,
    dur: 1650,
    color: 0xffffffff,
  };

  clear() {
    for (const r of this.ripples) r.active = false;
    for (const s of this.scorches) s.active = false;
    this.finisher.active = false;
  }

  onLand(r: number, c: number, now: number, color: number, isCapture: boolean) {
    this.spawnRipple(r, c, now, isCapture ? 760 : 580, color, isCapture);
    if (isCapture) {
      this.spawnScorch(r, c, now, 1900, color);
      const dirs: [number, number][] = [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ];
      for (const [dr, dc] of dirs) {
        const nr = r + dr;
        const nc = c + dc;
        if (nr >= 0 && nr <= 7 && nc >= 0 && nc <= 7) {
          this.spawnRipple(nr, nc, now + 70, 520, withAlpha(color, 180), false);
        }
      }
    }
  }

  onVictoryFinisher(r: number, c: number, now: number, color: number) {
    this.finisher = {
      active: true,
      r,
      c,
      start: now,
      dur: 1750,
      color,
    };
    this.spawnScorch(r, c, now, 2400, color);
  }

  private spawnRipple(r: number, c: number, start: number, dur: number, color: number, isCapture: boolean) {
    let slot = this.ripples.find((x) => !x.active);
    if (!slot) slot = this.ripples[0];
    slot.active = true;
    slot.r = r;
    slot.c = c;
    slot.start = start;
    slot.dur = dur;
    slot.color = color;
    slot.isCapture = isCapture;
  }

  private spawnScorch(r: number, c: number, start: number, dur: number, color: number) {
    let slot = this.scorches.find((x) => !x.active);
    if (!slot) slot = this.scorches[0];
    slot.active = true;
    slot.r = r;
    slot.c = c;
    slot.start = start;
    slot.dur = dur;
    slot.color = color;
  }

  drawUnderPieces(
    ctx: CanvasRenderingContext2D,
    vp: (row: number, col: number) => Pt,
    flipped: boolean,
    unitPx: number,
    now: number,
    quality: GfxQuality
  ) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    // Capture residual energy scorches
    for (const sc of this.scorches) {
      if (!sc.active) continue;
      const p = (now - sc.start) / sc.dur;
      if (p < 0) continue;
      if (p >= 1) {
        sc.active = false;
        continue;
      }
      const k = 1 - Ease.outCubic(p);
      const vr = flipped ? 7 - sc.r : sc.r;
      const vc = flipped ? 7 - sc.c : sc.c;
      const a = vp(vr, vc);
      const b = vp(vr, vc + 1);
      const cc = vp(vr + 1, vc + 1);
      const d = vp(vr + 1, vc);
      const cx = (a.x + b.x + cc.x + d.x) / 4;
      const cy = (a.y + b.y + cc.y + d.y) / 4;

      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.lineTo(cc.x, cc.y);
      ctx.lineTo(d.x, d.y);
      ctx.closePath();
      ctx.fillStyle = argbToCss(sc.color, k * 42);
      ctx.fill();

      // Subtle glowing rune cross in the tile center
      const arm = unitPx * 0.24 * (0.85 + 0.15 * k);
      ctx.strokeStyle = argbToCss(sc.color, k * 140);
      ctx.lineWidth = Math.max(1, unitPx * 0.025);
      ctx.beginPath();
      ctx.moveTo(cx - arm, cy - arm * 0.7);
      ctx.lineTo(cx + arm, cy + arm * 0.7);
      ctx.moveTo(cx + arm, cy - arm * 0.7);
      ctx.lineTo(cx - arm, cy + arm * 0.7);
      ctx.stroke();
    }

    // Tile shockwave ripples
    for (const rp of this.ripples) {
      if (!rp.active) continue;
      const p = (now - rp.start) / rp.dur;
      if (p < 0) continue;
      if (p >= 1) {
        rp.active = false;
        continue;
      }
      const e = Ease.outCubic(p);
      const k = 1 - p;
      const vr = flipped ? 7 - rp.r : rp.r;
      const vc = flipped ? 7 - rp.c : rp.c;
      const pad = lerp(-0.08, 0.36, e);
      const p0 = vp(vr - pad, vc - pad);
      const p1 = vp(vr - pad, vc + 1 + pad);
      const p2 = vp(vr + 1 + pad, vc + 1 + pad);
      const p3 = vp(vr + 1 + pad, vc - pad);

      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y);
      ctx.lineTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.lineTo(p3.x, p3.y);
      ctx.closePath();

      if (rp.isCapture && quality >= 1) {
        ctx.fillStyle = argbToCss(rp.color, k * 55);
        ctx.fill();
      }
      ctx.lineWidth = Math.max(1, unitPx * (rp.isCapture ? 0.065 : 0.04) * k);
      ctx.strokeStyle = argbToCss(rp.color, k * (rp.isCapture ? 225 : 175));
      ctx.stroke();
    }

    ctx.restore();
  }

  drawOverPieces(
    ctx: CanvasRenderingContext2D,
    vp: (row: number, col: number) => Pt,
    flipped: boolean,
    unitPx: number,
    tilt: number,
    now: number,
    quality: GfxQuality
  ) {
    const f = this.finisher;
    if (!f.active) return;
    const p = (now - f.start) / f.dur;
    if (p < 0) return;
    if (p >= 1) {
      f.active = false;
      return;
    }

    const vr = flipped ? 7 - f.r : f.r;
    const vc = flipped ? 7 - f.c : f.c;
    const ctr = vp(vr + 0.5, vc + 0.5);
    const e = Ease.outCubic(p);
    const k = 1 - p;
    const bright = lerpColor(f.color, 0xffffffff, 0.65);

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    // Expanding dual sovereign finisher shockwaves
    const waveCount = quality >= 1 ? 2 : 1;
    for (let i = 0; i < waveCount; i++) {
      const r = unitPx * (0.4 + (10.5 - i * 2.5) * e);
      ctx.strokeStyle = argbToCss(i === 0 ? bright : f.color, k * 210);
      ctx.lineWidth = Math.max(1.5, unitPx * (0.14 - i * 0.05) * k);
      ctx.beginPath();
      ctx.ellipse(ctr.x, ctr.y, r, r * tilt, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Ascension crown light rays
    const rayCount = quality === 2 ? 10 : quality === 1 ? 6 : 4;
    ctx.lineCap = 'round';
    for (let i = 0; i < rayCount; i++) {
      const a = (i * Math.PI * 2) / rayCount + p * 0.45;
      const r0 = unitPx * (0.25 + 2.0 * e);
      const r1 = unitPx * (1.1 + 7.2 * e);
      ctx.strokeStyle = argbToCss(i % 2 === 0 ? 0xffffffff : f.color, k * 195);
      ctx.lineWidth = Math.max(1, unitPx * 0.045 * k);
      ctx.beginPath();
      ctx.moveTo(ctr.x + Math.cos(a) * r0, ctr.y + Math.sin(a) * r0 * tilt);
      ctx.lineTo(ctr.x + Math.cos(a) * r1, ctr.y + Math.sin(a) * r1 * tilt);
      ctx.stroke();
    }

    ctx.restore();
  }
}

export function drawCriticalEdgeVignette(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  time: number,
  inCheck: boolean,
  remainingMs: number,
  moveLimitMs: number
) {
  const lowTime = moveLimitMs > 0 && remainingMs > 0 && remainingMs <= 10000;
  if (!inCheck && !lowTime) return;

  const urgency = lowTime ? Ease.clamp01(1 - remainingMs / 10000) : 0;
  const speed = inCheck ? 6.2 : 4.5 + urgency * 5.0;
  const pulse = 0.5 + 0.5 * Math.sin(time * speed);
  const strength = Math.max(inCheck ? 0.34 : 0, lowTime ? 0.22 + 0.26 * urgency : 0) * (0.55 + 0.45 * pulse);

  const cx = w * 0.5;
  const cy = h * 0.5;
  const outerR = Math.hypot(cx, cy);
  const innerR = Math.min(w, h) * 0.34;
  const colorRgb = inCheck ? '255, 42, 68' : '255, 118, 38';

  ctx.save();
  const g = ctx.createRadialGradient(cx, cy, innerR, cx, cy, outerR);
  g.addColorStop(0, `rgba(${colorRgb}, 0)`);
  g.addColorStop(0.7, `rgba(${colorRgb}, ${(strength * 0.32).toFixed(3)})`);
  g.addColorStop(1, `rgba(${colorRgb}, ${strength.toFixed(3)})`);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  ctx.restore();
}
