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

const ARENA_MOTES: ArenaMote[] = Array.from({ length: 44 }, (_, i) => ({
  nx: ((i * 37 + 13) % 100) / 100,
  ny: ((i * 53 + 7) % 100) / 100,
  speed: 0.006 + ((i * 19) % 11) * 0.0016,
  drift: 0.008 + ((i * 23) % 9) * 0.0032,
  phase: i * 0.91,
  size: 0.95 + (i % 4) * 0.72,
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
  const warmGold = lerpColor(accent, 0xffffe6a8, 0.42);
  const starSilver = 0xffdbeafe;

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';

  // Soft overhead celestial light beams drifting slowly
  if (quality >= 1) {
    const beamCount = quality === 2 ? 4 : 2;
    for (let i = 0; i < beamCount; i++) {
      const sway = Math.sin(time * 0.35 + i * 1.9) * w * 0.035;
      const topX = w * (0.22 + i * 0.2) + sway;
      const botX = topX + w * 0.14;
      const beamW = minDim * (0.14 + (i % 2) * 0.06);
      const alpha = (0.022 + 0.012 * Math.sin(time * 0.65 + i * 1.4)) * (quality === 2 ? 1 : 0.75);
      const g = ctx.createLinearGradient(topX, 0, botX, h * 0.88);
      g.addColorStop(0, argbToCss(i % 2 === 0 ? warmGold : starSilver, alpha * 255));
      g.addColorStop(0.55, argbToCss(accent, alpha * 140));
      g.addColorStop(1, argbToCss(accent, 0));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(topX - beamW * 0.45, 0);
      ctx.lineTo(topX + beamW * 0.45, 0);
      ctx.lineTo(botX + beamW * 1.15, h * 0.88);
      ctx.lineTo(botX - beamW * 1.15, h * 0.88);
      ctx.closePath();
      ctx.fill();
    }
  }

  // Subtle celestial astrolabe arcs behind the board
  const ringCount = quality === 2 ? 3 : quality === 1 ? 2 : 1;
  for (let i = 0; i < ringCount; i++) {
    const rad = minDim * (0.41 + i * 0.13);
    const dir = i % 2 === 0 ? 1 : -1;
    const rot = time * (0.06 + i * 0.03) * dir;
    const pulse = 0.72 + 0.28 * Math.sin(time * 1.1 + i * 1.7);

    ctx.strokeStyle = argbToCss(i === 0 ? warmGold : accent, (quality === 2 ? 20 : 14) * pulse);
    ctx.lineWidth = 1.0 + i * 0.3;
    ctx.beginPath();
    ctx.ellipse(cx, cy, rad, rad * 0.84, 0, rot, rot + Math.PI * 0.68);
    ctx.stroke();

    ctx.beginPath();
    ctx.ellipse(cx, cy, rad, rad * 0.84, 0, rot + Math.PI, rot + Math.PI * 1.68);
    ctx.stroke();
  }

  // Slow-moving floating celestial dust particles with soft bokeh bloom
  const moteCount = quality === 2 ? 44 : quality === 1 ? 24 : 12;
  for (let i = 0; i < moteCount; i++) {
    const m = ARENA_MOTES[i];
    const py = ((m.ny - time * m.speed) % 1 + 1) % 1;
    const px = m.nx + Math.sin(time * 0.42 + m.phase) * m.drift;
    const fadeEdge = Math.sin(py * Math.PI);
    const twinkle = 0.62 + 0.38 * Math.sin(time * 1.9 + m.phase * 1.7);
    const alpha = fadeEdge * twinkle * (quality === 2 ? 95 : 70);
    if (alpha <= 2) continue;

    const x = px * w;
    const y = py * h;
    const col = i % 4 === 0 ? starSilver : i % 2 === 0 ? warmGold : accent;

    if (quality >= 1 && m.size > 1.4) {
      ctx.fillStyle = argbToCss(col, alpha * 0.24);
      ctx.beginPath();
      ctx.arc(x, y, m.size * 2.8, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.fillStyle = argbToCss(col, alpha);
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
  const ry = Math.max(0.32, tilt * 0.44);
  const cy = y - lift * size + size * 0.14;

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';

  if (isCheckedKing) {
    const pulse = 0.58 + 0.42 * Math.sin(time * 7.5);
    const r = size * (0.58 + 0.08 * pulse);

    // Glowing crimson warning floor aura
    const grad = ctx.createRadialGradient(x, cy, r * 0.08, x, cy, r * 1.45);
    grad.addColorStop(0, `rgba(255, 65, 82, ${(0.44 * pulse).toFixed(3)})`);
    grad.addColorStop(0.55, `rgba(225, 29, 72, ${(0.22 * pulse).toFixed(3)})`);
    grad.addColorStop(1, 'rgba(225, 29, 72, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.ellipse(x, cy, r * 1.45, r * 1.45 * ry, 0, 0, Math.PI * 2);
    ctx.fill();

    // Crisp crimson warning perimeter ring
    ctx.strokeStyle = `rgba(255, 72, 92, ${(0.68 + 0.32 * pulse).toFixed(3)})`;
    ctx.lineWidth = Math.max(1.5, size * 0.05);
    ctx.beginPath();
    ctx.ellipse(x, cy, r, r * ry, 0, 0, Math.PI * 2);
    ctx.stroke();

    if (quality >= 1) {
      const outerRot = -time * 1.4;
      ctx.strokeStyle = `rgba(255, 168, 178, ${(0.45 * pulse).toFixed(3)})`;
      ctx.lineWidth = Math.max(1, size * 0.024);
      for (let i = 0; i < 4; i++) {
        const a0 = outerRot + (i * Math.PI) / 2;
        ctx.beginPath();
        ctx.ellipse(x, cy, r * 1.18, r * 1.18 * ry, 0, a0, a0 + 0.72);
        ctx.stroke();
      }
    }
  } else if ((kind === 'K' || kind === 'Q') && isActiveTurn) {
    const pulse = 0.72 + 0.28 * Math.sin(time * 2.8 + (kind === 'K' ? 0 : 1.5));
    const r = size * (kind === 'K' ? 0.54 : 0.5);
    const rot = time * (kind === 'K' ? 0.85 : -1.1);
    ctx.strokeStyle = argbToCss(accent, (quality === 2 ? 120 : 88) * pulse);
    ctx.lineWidth = Math.max(1.1, size * 0.026);
    ctx.beginPath();
    ctx.ellipse(x, cy, r, r * ry, 0, rot, rot + Math.PI * 0.72);
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(x, cy, r, r * ry, 0, rot + Math.PI, rot + Math.PI * 1.72);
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
      const pad = lerp(-0.08, rp.isCapture ? 0.44 : 0.34, e);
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
        ctx.fillStyle = argbToCss(rp.color, k * 52);
        ctx.fill();
      }
      ctx.lineWidth = Math.max(1, unitPx * (rp.isCapture ? 0.068 : 0.042) * k);
      ctx.strokeStyle = argbToCss(rp.color, k * (rp.isCapture ? 235 : 185));
      ctx.stroke();

      // Secondary luminous inner shockwave ring
      const pad2 = lerp(-0.14, rp.isCapture ? 0.24 : 0.16, e);
      const q0 = vp(vr - pad2, vc - pad2);
      const q1 = vp(vr - pad2, vc + 1 + pad2);
      const q2 = vp(vr + 1 + pad2, vc + 1 + pad2);
      const q3 = vp(vr + 1 + pad2, vc - pad2);
      ctx.beginPath();
      ctx.moveTo(q0.x, q0.y);
      ctx.lineTo(q1.x, q1.y);
      ctx.lineTo(q2.x, q2.y);
      ctx.lineTo(q3.x, q3.y);
      ctx.closePath();
      ctx.lineWidth = Math.max(0.8, unitPx * 0.022 * k);
      ctx.strokeStyle = argbToCss(0xffffffff, k * (rp.isCapture ? 160 : 105));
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

export function drawForegroundCelestialDust(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  accent: number,
  time: number,
  quality: GfxQuality
) {
  if (quality === 0) return;
  const count = quality === 2 ? 14 : 7;
  const warmGold = lerpColor(accent, 0xffffe6a8, 0.5);

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < count; i++) {
    const m = ARENA_MOTES[i];
    const py = ((m.ny - time * (m.speed * 1.45) + i * 0.17) % 1 + 1) % 1;
    const px = m.nx + Math.sin(time * 0.35 + m.phase * 1.3) * (m.drift * 1.6);
    const fade = Math.sin(py * Math.PI);
    const twinkle = 0.5 + 0.5 * Math.sin(time * 1.3 + m.phase);
    const alpha = fade * twinkle * (quality === 2 ? 42 : 28);
    if (alpha <= 1.5) continue;

    const x = px * w;
    const y = py * h;
    const r = m.size * 2.2;
    const col = i % 3 === 0 ? 0xffe2eeff : warmGold;
    const rg = ctx.createRadialGradient(x, y, 0, x, y, r * 2.4);
    rg.addColorStop(0, argbToCss(col, alpha));
    rg.addColorStop(0.45, argbToCss(col, alpha * 0.35));
    rg.addColorStop(1, argbToCss(col, 0));
    ctx.fillStyle = rg;
    ctx.beginPath();
    ctx.arc(x, y, r * 2.4, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}
