import { Ease, Pt, lerp } from './fx';

export type EffectStyleId = 0 | 1 | 2 | 3 | 4;

export interface EffectStyleMeta {
  id: EffectStyleId;
  key: 'original' | 'thunder' | 'magic' | 'inferno' | 'galaxy';
  code: string;
  name: string;
  thName: string;
  shortDesc: string;
  primaryHex: string;
  secondaryHex: string;
  accentArgb: number;
  badgeText: string;
}

export const EFFECT_STYLES: EffectStyleMeta[] = [
  {
    id: 0,
    key: 'original',
    code: 'EFFECT 1',
    name: 'ORIGINAL NEON',
    thName: 'นีออนดั้งเดิม',
    shortDesc: 'แสงนีออนไซเบอร์ต้นฉบับ วงแหวนพลังงานและประกายแสงดั้งเดิม',
    primaryHex: '#C026D3',
    secondaryHex: '#22D3EE',
    accentArgb: 0xffd946ef,
    badgeText: 'ต้นฉบับ',
  },
  {
    id: 1,
    key: 'thunder',
    code: 'EFFECT 2',
    name: 'THUNDER STORM',
    thName: 'พายุสายฟ้า',
    shortDesc: 'สายฟ้าแตกแขนง ประจุไฟฟ้ากระโดดรอบหมาก และแสงวาบปลดปล่อยพลัง',
    primaryHex: '#00C8FF',
    secondaryHex: '#E0F7FF',
    accentArgb: 0xff00c8ff,
    badgeText: 'ไฟฟ้า',
  },
  {
    id: 2,
    key: 'magic',
    code: 'EFFECT 3',
    name: 'MYSTIC MAGIC',
    thName: 'วงอาคมเวทมนตร์',
    shortDesc: 'วงอาคมเรขาคณิต อักขระรูนหมุนส่องสว่าง และคลื่นพลังเวทโบราณ',
    primaryHex: '#F59E0B',
    secondaryHex: '#FEF3C7',
    accentArgb: 0xfff59e0b,
    badgeText: 'เวทมนตร์',
  },
  {
    id: 3,
    key: 'inferno',
    code: 'EFFECT 4',
    name: 'INFERNO FLAME',
    thName: 'เพลิงโลกันตร์',
    shortDesc: 'เปลวเพลิงลุกโชนไม่สมมาตร คลื่นความร้อน และสะเก็ดถ่านลอยสลาย',
    primaryHex: '#FF4D1A',
    secondaryHex: '#FACC15',
    accentArgb: 0xffff4d1a,
    badgeText: 'เปลวไฟ',
  },
  {
    id: 4,
    key: 'galaxy',
    code: 'EFFECT 5',
    name: 'RAINBOW GALAXY',
    thName: 'จักรวาลสีรุ้ง',
    shortDesc: 'เกลียวแสงปริซึมไล่เฉดสีรุ้ง วงโคจรแสง และละอองดวงดาว',
    primaryHex: '#EC4899',
    secondaryHex: '#38BDF8',
    accentArgb: 0xffec4899,
    badgeText: 'จักรวาล',
  },
];

export function effectStyleOf(id: number): EffectStyleMeta {
  const idx = Math.max(0, Math.min(EFFECT_STYLES.length - 1, Math.round(id)));
  return EFFECT_STYLES[idx];
}

// ============================================================
// Bounded Particle Pool (Object Pooling, zero GC churn)
// ============================================================
type PoolKind = 'spark' | 'rune' | 'ember' | 'star' | 'ash';

interface PooledParticle {
  active: boolean;
  styleId: EffectStyleId;
  kind: PoolKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  life: number;
  size: number;
  hue: number;
  rot: number;
  vRot: number;
  glyphIdx: number;
}

const MAX_POOL = 220;

// ============================================================
// Transient Effect Instances (Move trails, Landings, Captures)
// ============================================================
interface MoveTrack {
  active: boolean;
  styleId: EffectStyleId;
  from: Pt;
  to: Pt;
  cur: Pt;
  start: number;
  dur: number;
  fadeDur: number;
  landedAt: number;
  u: number;
  tl: number;
  isCapture: boolean;
  points: Pt[];
  seed: number;
}

interface BurstFx {
  active: boolean;
  styleId: EffectStyleId;
  kind: 'land' | 'capture';
  x: number;
  y: number;
  start: number;
  dur: number;
  u: number;
  tl: number;
  seed: number;
}

const MAX_BURSTS = 24;

// Arcane rune glyphs drawn procedurally as clean geometric paths (never font-dependent)
function drawGeometricRune(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  glyphIdx: number,
  rot: number
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.beginPath();
  const g = glyphIdx % 6;
  if (g === 0) {
    // Ansuz-like spear rune
    ctx.moveTo(0, -r);
    ctx.lineTo(0, r);
    ctx.moveTo(0, -r * 0.8);
    ctx.lineTo(r * 0.65, -r * 0.15);
    ctx.moveTo(0, -r * 0.15);
    ctx.lineTo(r * 0.65, r * 0.45);
  } else if (g === 1) {
    // Algiz trident rune
    ctx.moveTo(0, -r);
    ctx.lineTo(0, r);
    ctx.moveTo(-r * 0.6, -r * 0.7);
    ctx.lineTo(0, -r * 0.1);
    ctx.lineTo(r * 0.6, -r * 0.7);
  } else if (g === 2) {
    // Othala diamond loop
    ctx.moveTo(-r * 0.55, r * 0.9);
    ctx.lineTo(r * 0.55, -r * 0.15);
    ctx.lineTo(0, -r * 0.9);
    ctx.lineTo(-r * 0.55, -r * 0.15);
    ctx.lineTo(r * 0.55, r * 0.9);
  } else if (g === 3) {
    // Dagaz hourglass
    ctx.moveTo(-r * 0.6, -r * 0.75);
    ctx.lineTo(r * 0.6, r * 0.75);
    ctx.lineTo(r * 0.6, -r * 0.75);
    ctx.lineTo(-r * 0.6, r * 0.75);
    ctx.closePath();
  } else if (g === 4) {
    // Tiwaz arrow
    ctx.moveTo(0, -r);
    ctx.lineTo(0, r);
    ctx.moveTo(-r * 0.65, -r * 0.2);
    ctx.lineTo(0, -r);
    ctx.lineTo(r * 0.65, -r * 0.2);
  } else {
    // Sun diamond cross
    ctx.moveTo(0, -r);
    ctx.lineTo(r * 0.6, 0);
    ctx.lineTo(0, r);
    ctx.lineTo(-r * 0.6, 0);
    ctx.closePath();
    ctx.moveTo(-r * 0.35, 0);
    ctx.lineTo(r * 0.35, 0);
  }
  ctx.stroke();
  ctx.restore();
}

// Deterministic pseudo-random helper for stable flicker/lightning shapes per tick slice
function hash01(n: number): number {
  const x = Math.sin(n * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

// Draw a recursive-looking jagged electric bolt between two points
function traceLightningBolt(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  jag: number,
  seed: number,
  segments = 6,
  withBranch = true
) {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const len = Math.hypot(dx, dy);
  if (len < 1) return;
  const nx = -dy / len;
  const ny = dx / len;

  ctx.beginPath();
  ctx.moveTo(x0, y0);
  let bx = x0;
  let by = y0;
  let bAngleDx = dx;
  let bAngleDy = dy;
  let hasBranch = false;

  for (let i = 1; i < segments; i++) {
    const f = i / segments;
    const off = (hash01(seed + i * 7.13) - 0.5) * 2 * jag * Math.sin(f * Math.PI);
    const px = x0 + dx * f + nx * off;
    const py = y0 + dy * f + ny * off;
    ctx.lineTo(px, py);
    if (withBranch && !hasBranch && i === Math.floor(segments * 0.45)) {
      hasBranch = true;
      bx = px;
      by = py;
      const sign = hash01(seed + 91.7) > 0.5 ? 1 : -1;
      bAngleDx = dx * 0.42 + nx * len * 0.32 * sign;
      bAngleDy = dy * 0.42 + ny * len * 0.32 * sign;
    }
  }
  ctx.lineTo(x1, y1);
  ctx.stroke();

  if (hasBranch) {
    ctx.beginPath();
    ctx.moveTo(bx, by);
    const midX = bx + bAngleDx * 0.52 + nx * (hash01(seed + 19.3) - 0.5) * jag * 0.8;
    const midY = by + bAngleDy * 0.52 + ny * (hash01(seed + 23.1) - 0.5) * jag * 0.8;
    ctx.lineTo(midX, midY);
    ctx.lineTo(bx + bAngleDx, by + bAngleDy);
    ctx.stroke();
  }
}

// 4-point star sparkle path
function drawFourPointStar(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, rot: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const ang = (i * Math.PI) / 4;
    const rad = i % 2 === 0 ? r : r * 0.24;
    const px = Math.cos(ang) * rad;
    const py = Math.sin(ang) * rad;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

export class EffectManager {
  private pool: PooledParticle[];
  private cursor = 0;
  private bursts: BurstFx[];
  private activeMove: MoveTrack | null = null;
  private prevMoves: MoveTrack[] = [];
  private selEmitAcc = 0;
  private moveEmitAcc = 0;

  constructor() {
    this.pool = Array.from({ length: MAX_POOL }, () => ({
      active: false,
      styleId: 1,
      kind: 'spark',
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      age: 0,
      life: 1,
      size: 2,
      hue: 0,
      rot: 0,
      vRot: 0,
      glyphIdx: 0,
    }));
    this.bursts = Array.from({ length: MAX_BURSTS }, () => ({
      active: false,
      styleId: 1,
      kind: 'land',
      x: 0,
      y: 0,
      start: 0,
      dur: 500,
      u: 40,
      tl: 0.7,
      seed: 0,
    }));
  }

  clear() {
    for (let i = 0; i < this.pool.length; i++) this.pool[i].active = false;
    for (let i = 0; i < this.bursts.length; i++) this.bursts[i].active = false;
    this.activeMove = null;
    this.prevMoves = [];
  }

  private spawnParticle(
    styleId: EffectStyleId,
    kind: PoolKind,
    x: number,
    y: number,
    vx: number,
    vy: number,
    life: number,
    size: number,
    hue = 0,
    vRot = 0
  ) {
    for (let k = 0; k < MAX_POOL; k++) {
      const idx = (this.cursor + k) % MAX_POOL;
      const p = this.pool[idx];
      if (!p.active) {
        this.cursor = (idx + 1) % MAX_POOL;
        p.active = true;
        p.styleId = styleId;
        p.kind = kind;
        p.x = x;
        p.y = y;
        p.vx = vx;
        p.vy = vy;
        p.age = 0;
        p.life = Math.max(0.08, life);
        p.size = size;
        p.hue = hue;
        p.rot = Math.random() * Math.PI * 2;
        p.vRot = vRot;
        p.glyphIdx = Math.floor(Math.random() * 6);
        return;
      }
    }
    // Pool full: recycle oldest slot cleanly
    const p = this.pool[this.cursor];
    this.cursor = (this.cursor + 1) % MAX_POOL;
    p.active = true;
    p.styleId = styleId;
    p.kind = kind;
    p.x = x;
    p.y = y;
    p.vx = vx;
    p.vy = vy;
    p.age = 0;
    p.life = Math.max(0.08, life);
    p.size = size;
    p.hue = hue;
    p.rot = Math.random() * Math.PI * 2;
    p.vRot = vRot;
    p.glyphIdx = Math.floor(Math.random() * 6);
  }

  private addBurst(styleId: EffectStyleId, kind: 'land' | 'capture', x: number, y: number, now: number, dur: number, u: number, tl: number) {
    for (let i = 0; i < MAX_BURSTS; i++) {
      const b = this.bursts[i];
      if (!b.active) {
        b.active = true;
        b.styleId = styleId;
        b.kind = kind;
        b.x = x;
        b.y = y;
        b.start = now;
        b.dur = dur;
        b.u = u;
        b.tl = tl;
        b.seed = Math.random() * 1000;
        return;
      }
    }
    const b = this.bursts[0];
    b.active = true;
    b.styleId = styleId;
    b.kind = kind;
    b.x = x;
    b.y = y;
    b.start = now;
    b.dur = dur;
    b.u = u;
    b.tl = tl;
    b.seed = Math.random() * 1000;
  }

  onPieceSelected(styleId: EffectStyleId, x: number, y: number, u: number, tl: number, particlesOn: boolean) {
    if (styleId === 0 || !particlesOn) return;
    if (styleId === 1) {
      // Thunder Storm: quick spark snap around selection perimeter
      for (let i = 0; i < 6; i++) {
        const ang = (i * Math.PI * 2) / 6 + Math.random() * 0.4;
        const rad = u * 0.34;
        this.spawnParticle(
          1,
          'spark',
          x + Math.cos(ang) * rad,
          y + Math.sin(ang) * rad * tl,
          Math.cos(ang) * u * 1.1,
          Math.sin(ang) * u * 0.8 - u * 0.25,
          0.22 + Math.random() * 0.14,
          u * 0.04,
          195 + Math.random() * 20
        );
      }
    } else if (styleId === 2) {
      // Mystic Magic: small floating golden runes rising slowly from the seal
      for (let i = 0; i < 4; i++) {
        const ang = (i * Math.PI) / 2 + Math.random() * 0.4;
        const rad = u * 0.38;
        this.spawnParticle(
          2,
          'rune',
          x + Math.cos(ang) * rad,
          y + Math.sin(ang) * rad * tl,
          Math.cos(ang) * u * 0.15,
          -u * (0.45 + Math.random() * 0.35),
          0.65 + Math.random() * 0.25,
          u * 0.09,
          42,
          (Math.random() - 0.5) * 1.6
        );
      }
    } else if (styleId === 3) {
      // Inferno Flame: burst of warm embers upward
      for (let i = 0; i < 7; i++) {
        const ang = Math.random() * Math.PI * 2;
        const rad = u * (0.14 + Math.random() * 0.24);
        this.spawnParticle(
          3,
          'ember',
          x + Math.cos(ang) * rad,
          y + Math.sin(ang) * rad * tl * 0.6,
          (Math.random() - 0.5) * u * 0.45,
          -u * (0.7 + Math.random() * 0.8),
          0.48 + Math.random() * 0.3,
          u * (0.04 + Math.random() * 0.03),
          20 + Math.random() * 28
        );
      }
    } else if (styleId === 4) {
      // Rainbow Galaxy: cosmic stardust shimmer
      for (let i = 0; i < 7; i++) {
        const ang = (i * Math.PI * 2) / 7 + Math.random() * 0.4;
        const rad = u * 0.34;
        this.spawnParticle(
          4,
          'star',
          x + Math.cos(ang) * rad,
          y + Math.sin(ang) * rad * tl,
          Math.cos(ang) * u * 0.35,
          Math.sin(ang) * u * 0.25 - u * 0.3,
          0.6 + Math.random() * 0.35,
          u * (0.06 + Math.random() * 0.03),
          (i * 52 + Math.random() * 20) % 360,
          (Math.random() - 0.5) * 2.5
        );
      }
    }
  }

  onMoveStart(
    styleId: EffectStyleId,
    from: Pt,
    to: Pt,
    now: number,
    dur: number,
    u: number,
    tl: number,
    isCapture: boolean
  ) {
    if (styleId === 0) return;
    if (this.activeMove) {
      this.activeMove.landedAt = now;
      this.prevMoves.push(this.activeMove);
      if (this.prevMoves.length > 4) this.prevMoves.shift();
    }
    const fadeMap: Record<EffectStyleId, number> = {
      0: 400,
      1: 320, // Thunder: brief afterimage lightning fade
      2: 650, // Magic: graceful seal unfold fade
      3: 540, // Inferno: flame trail shrink & cool
      4: 680, // Galaxy: smooth starlight trail drift
    };
    this.activeMove = {
      active: true,
      styleId,
      from: { ...from },
      to: { ...to },
      cur: { ...from },
      start: now,
      dur,
      fadeDur: fadeMap[styleId],
      landedAt: -1,
      u,
      tl,
      isCapture,
      points: [{ ...from }],
      seed: Math.random() * 1000,
    };
  }

  onMoveStep(styleId: EffectStyleId, curPt: Pt, particlesOn: boolean) {
    if (styleId === 0 || !this.activeMove) return;
    this.activeMove.cur = { ...curPt };
    const pts = this.activeMove.points;
    const last = pts[pts.length - 1];
    const u = this.activeMove.u;
    if (!last || Math.hypot(curPt.x - last.x, curPt.y - last.y) >= Math.max(4, u * 0.14)) {
      pts.push({ ...curPt });
      if (pts.length > 26) pts.shift();
    }
    if (!particlesOn) return;
    if (this.moveEmitAcc > 0.025) {
      this.moveEmitAcc = 0;
      if (styleId === 1) {
        this.spawnParticle(
          1,
          'spark',
          curPt.x + (Math.random() - 0.5) * u * 0.25,
          curPt.y + (Math.random() - 0.5) * u * 0.25,
          (Math.random() - 0.5) * u * 1.9,
          (Math.random() - 0.5) * u * 1.9,
          0.16 + Math.random() * 0.12,
          u * 0.042,
          195
        );
      } else if (styleId === 2) {
        if (Math.random() < 0.55) {
          this.spawnParticle(
            2,
            'rune',
            curPt.x + (Math.random() - 0.5) * u * 0.3,
            curPt.y + (Math.random() - 0.5) * u * 0.2,
            (Math.random() - 0.5) * u * 0.3,
            -u * (0.55 + Math.random() * 0.45),
            0.52 + Math.random() * 0.25,
            u * 0.08,
            44,
            (Math.random() - 0.5) * 1.8
          );
        }
      } else if (styleId === 3) {
        for (let i = 0; i < 2; i++) {
          this.spawnParticle(
            3,
            'ember',
            curPt.x + (Math.random() - 0.5) * u * 0.32,
            curPt.y + (Math.random() - 0.5) * u * 0.16,
            (Math.random() - 0.5) * u * 0.85,
            -u * (0.9 + Math.random() * 1.1),
            0.34 + Math.random() * 0.25,
            u * (0.045 + Math.random() * 0.035),
            12 + Math.random() * 36
          );
        }
      } else if (styleId === 4) {
        const hue = (performance.now() * 0.22 + Math.random() * 55) % 360;
        this.spawnParticle(
          4,
          'star',
          curPt.x + (Math.random() - 0.5) * u * 0.3,
          curPt.y + (Math.random() - 0.5) * u * 0.25,
          (Math.random() - 0.5) * u * 0.65,
          -u * (0.3 + Math.random() * 0.5),
          0.55 + Math.random() * 0.3,
          u * (0.065 + Math.random() * 0.04),
          hue,
          (Math.random() - 0.5) * 3.0
        );
      }
    }
  }

  onImpact(
    styleId: EffectStyleId,
    x: number,
    y: number,
    now: number,
    u: number,
    tl: number,
    isCapture: boolean,
    particlesOn: boolean
  ) {
    if (styleId === 0) return;
    if (this.activeMove) {
      this.activeMove.cur = { x, y };
      this.activeMove.points.push({ x, y });
      this.activeMove.landedAt = now;
      this.prevMoves.push(this.activeMove);
      if (this.prevMoves.length > 4) this.prevMoves.shift();
      this.activeMove = null;
    }

    const durMap: Record<EffectStyleId, { land: number; cap: number }> = {
      0: { land: 480, cap: 700 },
      1: { land: 360, cap: 540 }, // Thunder: snappy rapid discharge
      2: { land: 680, cap: 920 }, // Magic: layered geometric bloom
      3: { land: 520, cap: 860 }, // Inferno: lingering embers & flame eruption
      4: { land: 650, cap: 950 }, // Galaxy: luminous prism supernova
    };
    this.addBurst(
      styleId,
      isCapture ? 'capture' : 'land',
      x,
      y,
      now,
      isCapture ? durMap[styleId].cap : durMap[styleId].land,
      u,
      tl
    );

    if (!particlesOn) return;
    const count = isCapture ? 24 : 9;
    if (styleId === 1) {
      // High-speed electric sparks radiating fast and snapping out
      for (let i = 0; i < count; i++) {
        const ang = (i * Math.PI * 2) / count + (Math.random() - 0.5) * 0.35;
        const spd = u * (isCapture ? 3.2 + Math.random() * 3.4 : 1.6 + Math.random() * 1.8);
        this.spawnParticle(
          1,
          'spark',
          x,
          y,
          Math.cos(ang) * spd,
          Math.sin(ang) * spd * tl,
          isCapture ? 0.24 + Math.random() * 0.2 : 0.18 + Math.random() * 0.12,
          u * (isCapture ? 0.055 : 0.04),
          195 + Math.random() * 22
        );
      }
    } else if (styleId === 2) {
      // Rising floating golden runes that disperse softly
      const runeN = isCapture ? 14 : 6;
      for (let i = 0; i < runeN; i++) {
        const ang = (i * Math.PI * 2) / runeN + Math.random() * 0.3;
        const rad = u * (isCapture ? 0.35 + Math.random() * 0.45 : 0.25 + Math.random() * 0.2);
        this.spawnParticle(
          2,
          'rune',
          x + Math.cos(ang) * rad,
          y + Math.sin(ang) * rad * tl,
          Math.cos(ang) * u * (isCapture ? 0.75 : 0.35),
          -u * (isCapture ? 0.9 + Math.random() * 0.9 : 0.55 + Math.random() * 0.4),
          isCapture ? 0.85 + Math.random() * 0.35 : 0.6 + Math.random() * 0.25,
          u * (isCapture ? 0.11 : 0.08),
          38 + Math.random() * 14,
          (Math.random() - 0.5) * 2.2
        );
      }
    } else if (styleId === 3) {
      // Inferno: fiery embers & cooling ash shower
      const emberN = isCapture ? 30 : 12;
      for (let i = 0; i < emberN; i++) {
        const ang = Math.random() * Math.PI * 2;
        const spd = u * (isCapture ? 1.1 + Math.random() * 3.2 : 0.7 + Math.random() * 1.5);
        this.spawnParticle(
          3,
          'ember',
          x + (Math.random() - 0.5) * u * 0.2,
          y,
          Math.cos(ang) * spd,
          Math.sin(ang) * spd * tl - u * (isCapture ? 1.8 + Math.random() * 1.5 : 1.0),
          isCapture ? 0.65 + Math.random() * 0.55 : 0.45 + Math.random() * 0.3,
          u * (0.045 + Math.random() * 0.045),
          8 + Math.random() * 38
        );
      }
    } else if (styleId === 4) {
      // Galaxy: multi-hue stars & cosmic dust drifting smoothly outward
      const starN = isCapture ? 28 : 10;
      for (let i = 0; i < starN; i++) {
        const ang = (i * Math.PI * 2) / starN + Math.random() * 0.3;
        const spd = u * (isCapture ? 1.3 + Math.random() * 2.8 : 0.75 + Math.random() * 1.3);
        this.spawnParticle(
          4,
          'star',
          x,
          y,
          Math.cos(ang) * spd,
          Math.sin(ang) * spd * tl - u * 0.35,
          isCapture ? 0.75 + Math.random() * 0.5 : 0.52 + Math.random() * 0.3,
          u * (0.07 + Math.random() * 0.055),
          (i * (360 / starN)) % 360,
          (Math.random() - 0.5) * 3.2
        );
      }
    }
  }

  update(
    dt: number,
    now: number,
    styleId: EffectStyleId,
    selectedPt: Pt | null,
    u: number,
    tl: number,
    particlesOn: boolean
  ) {
    this.selEmitAcc += dt;
    this.moveEmitAcc += dt;

    // Periodic ambient emission around currently selected piece (Modes 2-5 only)
    if (styleId > 0 && selectedPt && particlesOn && this.selEmitAcc >= 0.095) {
      this.selEmitAcc = 0;
      if (styleId === 1) {
        const ang = Math.random() * Math.PI * 2;
        const rad = u * 0.36;
        this.spawnParticle(
          1,
          'spark',
          selectedPt.x + Math.cos(ang) * rad,
          selectedPt.y + Math.sin(ang) * rad * tl,
          Math.cos(ang + 1.2) * u * 0.85,
          Math.sin(ang + 1.2) * u * 0.65,
          0.18,
          u * 0.032,
          195
        );
      } else if (styleId === 2) {
        if (Math.random() < 0.6) {
          const ang = Math.random() * Math.PI * 2;
          const rad = u * 0.42;
          this.spawnParticle(
            2,
            'rune',
            selectedPt.x + Math.cos(ang) * rad,
            selectedPt.y + Math.sin(ang) * rad * tl,
            0,
            -u * 0.35,
            0.7,
            u * 0.072,
            42,
            (Math.random() - 0.5) * 1.2
          );
        }
      } else if (styleId === 3) {
        const ang = Math.random() * Math.PI * 2;
        const rad = u * (0.12 + Math.random() * 0.28);
        this.spawnParticle(
          3,
          'ember',
          selectedPt.x + Math.cos(ang) * rad,
          selectedPt.y + Math.sin(ang) * rad * tl * 0.55,
          (Math.random() - 0.5) * u * 0.25,
          -u * (0.65 + Math.random() * 0.55),
          0.55,
          u * (0.035 + Math.random() * 0.02),
          16 + Math.random() * 32
        );
      } else if (styleId === 4) {
        const ang = now * 0.002 + Math.random() * Math.PI * 2;
        const rad = u * 0.38;
        this.spawnParticle(
          4,
          'star',
          selectedPt.x + Math.cos(ang) * rad,
          selectedPt.y + Math.sin(ang) * rad * tl,
          -Math.sin(ang) * u * 0.3,
          Math.cos(ang) * u * 0.15 - u * 0.2,
          0.65,
          u * 0.055,
          (now * 0.15 + Math.random() * 90) % 360,
          1.8
        );
      }
    }

    // Update pooled particles
    for (let i = 0; i < MAX_POOL; i++) {
      const p = this.pool[i];
      if (!p.active) continue;
      p.age += dt;
      if (p.age >= p.life) {
        p.active = false;
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.vRot * dt;
      if (p.kind === 'ember') {
        p.vx *= 0.96;
        p.vy -= p.size * 6.5 * dt; // embers drift upward & sway
        p.x += Math.sin(p.age * 14 + p.hue) * p.size * 1.4 * dt;
      } else if (p.kind === 'spark') {
        p.vx *= 0.92;
        p.vy *= 0.92;
      } else {
        p.vx *= 0.95;
        p.vy *= 0.95;
      }
    }

    // Expire completed bursts & finished move tracks
    for (let i = 0; i < MAX_BURSTS; i++) {
      const b = this.bursts[i];
      if (b.active && now - b.start > b.dur) {
        b.active = false;
      }
    }
    this.prevMoves = this.prevMoves.filter((m) => m.landedAt < 0 || now - m.landedAt <= m.fadeDur);
  }

  // Drawn UNDER chess pieces so legal moves, board tiles, and piece details remain 100% legible
  drawUnderPieces(
    ctx: CanvasRenderingContext2D,
    styleId: EffectStyleId,
    time: number,
    now: number,
    selectedPt: Pt | null,
    selAgeMs: number,
    u: number,
    tl: number,
    pieceFxEnabled: boolean
  ) {
    if (!pieceFxEnabled) return;

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    // 1. Selected piece floor aura (completely unique per mode!)
    if (selectedPt && styleId > 0) {
      const fadeIn = Ease.clamp01(selAgeMs / 180);
      if (styleId === 1) {
        drawThunderSelectionUnder(ctx, selectedPt.x, selectedPt.y, u, tl, time, fadeIn);
      } else if (styleId === 2) {
        drawMagicSelectionUnder(ctx, selectedPt.x, selectedPt.y, u, tl, time, fadeIn);
      } else if (styleId === 3) {
        drawInfernoSelectionUnder(ctx, selectedPt.x, selectedPt.y, u, tl, time, fadeIn);
      } else if (styleId === 4) {
        drawGalaxySelectionUnder(ctx, selectedPt.x, selectedPt.y, u, tl, time, fadeIn);
      }
    }

    // 2. Ground seals for Magic Capture/Landing (so magic circles sit cleanly beneath pieces)
    for (let i = 0; i < MAX_BURSTS; i++) {
      const b = this.bursts[i];
      if (!b.active || b.styleId !== 2) continue;
      const p = Ease.clamp01((now - b.start) / b.dur);
      drawMagicSealBurst(ctx, b.x, b.y, b.u, b.tl, p, b.kind === 'capture', time);
    }

    ctx.restore();
  }

  // Drawn OVER chess pieces (transparent trails, lightning bolts, flame plumes, prism bursts)
  drawOverPieces(
    ctx: CanvasRenderingContext2D,
    styleId: EffectStyleId,
    time: number,
    now: number,
    selectedPt: Pt | null,
    selAgeMs: number,
    u: number,
    tl: number,
    particlesEnabled: boolean,
    pieceFxEnabled: boolean
  ) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    // Selected piece subtle perimeter accents (drawn cleanly around rim, never occluding center)
    if (selectedPt && pieceFxEnabled && styleId > 0) {
      const fadeIn = Ease.clamp01(selAgeMs / 180);
      if (styleId === 1) {
        drawThunderSelectionArcs(ctx, selectedPt.x, selectedPt.y, u, tl, time, fadeIn);
      } else if (styleId === 3) {
        drawInfernoSelectionFlames(ctx, selectedPt.x, selectedPt.y, u, tl, time, fadeIn);
      } else if (styleId === 4) {
        drawGalaxySelectionOrbit(ctx, selectedPt.x, selectedPt.y, u, tl, time, fadeIn);
      }
    }

    // Move tracks (active + fading)
    if (pieceFxEnabled) {
      for (const mv of this.prevMoves) {
        const post = mv.landedAt >= 0 ? Ease.clamp01((now - mv.landedAt) / mv.fadeDur) : 0;
        drawMoveTrack(ctx, mv, 1 - post, time);
      }
      if (this.activeMove) {
        drawMoveTrack(ctx, this.activeMove, 1, time);
      }
    }

    // Bursts (Thunder, Inferno, Galaxy over pieces)
    for (let i = 0; i < MAX_BURSTS; i++) {
      const b = this.bursts[i];
      if (!b.active) continue;
      const p = Ease.clamp01((now - b.start) / b.dur);
      if (b.styleId === 1) {
        drawThunderBurst(ctx, b.x, b.y, b.u, b.tl, p, b.kind === 'capture', b.seed, time);
      } else if (b.styleId === 3) {
        drawInfernoBurst(ctx, b.x, b.y, b.u, b.tl, p, b.kind === 'capture', b.seed, time);
      } else if (b.styleId === 4) {
        drawGalaxyBurst(ctx, b.x, b.y, b.u, b.tl, p, b.kind === 'capture', b.seed, time);
      }
    }

    // Pooled particles
    if (particlesEnabled) {
      for (let i = 0; i < MAX_POOL; i++) {
        const pt = this.pool[i];
        if (!pt.active) continue;
        const p = pt.age / pt.life;
        const alpha = 1 - p;
        if (alpha <= 0.01) continue;

        if (pt.kind === 'spark') {
          ctx.strokeStyle = `rgba(210, 248, 255, ${(alpha * 0.9).toFixed(3)})`;
          ctx.lineWidth = Math.max(1.2, pt.size * 0.65);
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(pt.x, pt.y);
          ctx.lineTo(pt.x - pt.vx * 0.032, pt.y - pt.vy * 0.032);
          ctx.stroke();
        } else if (pt.kind === 'rune') {
          ctx.strokeStyle = `rgba(254, 240, 138, ${(alpha * 0.85).toFixed(3)})`;
          ctx.lineWidth = Math.max(1.2, pt.size * 0.16);
          ctx.lineCap = 'round';
          drawGeometricRune(ctx, pt.x, pt.y, pt.size * (0.8 + 0.3 * Math.sin(p * Math.PI)), pt.glyphIdx, pt.rot);
        } else if (pt.kind === 'ember') {
          // Cool naturally from bright gold -> orange -> crimson ember
          const hot = Math.max(0, 1 - p * 1.4);
          const r = 255;
          const g = Math.round(lerp(55, 225, hot));
          const b = Math.round(lerp(12, 135, hot * hot));
          ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${(alpha * 0.92).toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, pt.size * (1 - 0.55 * p), 0, Math.PI * 2);
          ctx.fill();
        } else if (pt.kind === 'star') {
          ctx.fillStyle = `hsla(${pt.hue}, 95%, 74%, ${(alpha * 0.92).toFixed(3)})`;
          drawFourPointStar(ctx, pt.x, pt.y, pt.size * (1.1 - 0.5 * p), pt.rot);
        }
      }
    }

    ctx.restore();
  }
}

// ============================================================
// EFFECT 2: THUNDER STORM RENDERERS
// ============================================================
function drawThunderSelectionUnder(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  u: number,
  tl: number,
  time: number,
  fade: number
) {
  const pulse = 0.65 + 0.35 * Math.sin(time * 24);
  const g = ctx.createRadialGradient(x, y, u * 0.05, x, y, u * 0.62);
  g.addColorStop(0, `rgba(180, 245, 255, ${(0.35 * fade * pulse).toFixed(3)})`);
  g.addColorStop(0.55, `rgba(0, 195, 255, ${(0.22 * fade).toFixed(3)})`);
  g.addColorStop(1, 'rgba(0, 140, 255, 0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.ellipse(x, y, u * 0.62, u * 0.62 * tl, 0, 0, Math.PI * 2);
  ctx.fill();
}

function drawThunderSelectionArcs(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  u: number,
  tl: number,
  time: number,
  fade: number
) {
  const tick = Math.floor(time * 16);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (let i = 0; i < 3; i++) {
    const a0 = hash01(tick * 3.1 + i * 17.3) * Math.PI * 2;
    const a1 = a0 + 0.8 + hash01(tick * 2.3 + i * 11.7) * 0.9;
    const r0 = u * (0.34 + 0.1 * hash01(tick + i));
    const r1 = u * (0.36 + 0.1 * hash01(tick + i + 5));
    const p0x = x + Math.cos(a0) * r0;
    const p0y = y + Math.sin(a0) * r0 * tl - u * 0.12;
    const p1x = x + Math.cos(a1) * r1;
    const p1y = y + Math.sin(a1) * r1 * tl - u * 0.22;

    ctx.lineWidth = u * 0.075;
    ctx.strokeStyle = `rgba(0, 200, 255, ${(0.55 * fade).toFixed(3)})`;
    traceLightningBolt(ctx, p0x, p0y, p1x, p1y, u * 0.1, tick + i * 31, 4, false);

    ctx.lineWidth = Math.max(1.2, u * 0.025);
    ctx.strokeStyle = `rgba(245, 254, 255, ${(0.95 * fade).toFixed(3)})`;
    traceLightningBolt(ctx, p0x, p0y, p1x, p1y, u * 0.1, tick + i * 31, 4, false);
  }
}

function drawThunderBurst(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  u: number,
  tl: number,
  p: number,
  isCapture: boolean,
  seed: number,
  time: number
) {
  const k = 1 - p;
  const e = Ease.outCubic(p);

  // Brief high-voltage blue-white flash
  if (isCapture && p < 0.35) {
    const fk = (1 - p / 0.35) * 0.65;
    const g = ctx.createRadialGradient(x, y, 0, x, y, u * (1.2 + 0.9 * e));
    g.addColorStop(0, `rgba(255, 255, 255, ${fk.toFixed(3)})`);
    g.addColorStop(0.35, `rgba(34, 238, 255, ${(fk * 0.7).toFixed(3)})`);
    g.addColorStop(1, 'rgba(0, 120, 255, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(x, y, u * 1.9, u * 1.9 * tl, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  const boltCount = isCapture ? 9 : 5;
  const reach = u * (isCapture ? 0.45 + 1.55 * e : 0.25 + 0.65 * e);
  const tick = Math.floor(time * 20);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  for (let i = 0; i < boltCount; i++) {
    const ang = (i * Math.PI * 2) / boltCount + (hash01(seed + i * 3.7) - 0.5) * 0.42;
    const len = reach * (0.72 + 0.45 * hash01(seed + i * 9.1));
    const tx = x + Math.cos(ang) * len;
    const ty = y + Math.sin(ang) * len * tl;
    const bSeed = seed + i * 19 + tick * 0.25;

    ctx.lineWidth = u * (isCapture ? 0.11 : 0.07) * k + 1;
    ctx.strokeStyle = `rgba(0, 198, 255, ${(0.75 * k).toFixed(3)})`;
    traceLightningBolt(ctx, x, y, tx, ty, u * (isCapture ? 0.16 : 0.09), bSeed, isCapture ? 6 : 4, isCapture);

    ctx.lineWidth = u * (isCapture ? 0.036 : 0.022) * k + 1;
    ctx.strokeStyle = `rgba(245, 254, 255, ${(0.98 * k).toFixed(3)})`;
    traceLightningBolt(ctx, x, y, tx, ty, u * (isCapture ? 0.16 : 0.09), bSeed, isCapture ? 6 : 4, isCapture);
  }
}

// ============================================================
// EFFECT 3: MYSTIC MAGIC RENDERERS
// ============================================================
function drawPolygon(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, tl: number, sides: number, rot: number) {
  ctx.beginPath();
  for (let i = 0; i < sides; i++) {
    const a = rot + (i * Math.PI * 2) / sides;
    const px = cx + Math.cos(a) * r;
    const py = cy + Math.sin(a) * r * tl;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.stroke();
}

function drawMagicSelectionUnder(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  u: number,
  tl: number,
  time: number,
  fade: number
) {
  const r = u * 0.52 * (0.85 + 0.15 * fade);
  const rot = time * 0.85;
  const rot2 = -time * 0.6;

  // Warm arcane gold glow underneath
  const g = ctx.createRadialGradient(x, y, u * 0.05, x, y, r * 1.25);
  g.addColorStop(0, `rgba(253, 224, 71, ${(0.22 * fade).toFixed(3)})`);
  g.addColorStop(0.6, `rgba(245, 158, 11, ${(0.18 * fade).toFixed(3)})`);
  g.addColorStop(1, 'rgba(245, 158, 11, 0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.ellipse(x, y, r * 1.25, r * 1.25 * tl, 0, 0, Math.PI * 2);
  ctx.fill();

  // Concentric symmetrical rune circle + rotating hexagram
  ctx.strokeStyle = `rgba(245, 158, 11, ${(0.78 * fade).toFixed(3)})`;
  ctx.lineWidth = Math.max(1.2, u * 0.032);
  ctx.beginPath();
  ctx.ellipse(x, y, r, r * tl, 0, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = `rgba(254, 243, 199, ${(0.82 * fade).toFixed(3)})`;
  ctx.lineWidth = Math.max(1, u * 0.02);
  ctx.beginPath();
  ctx.ellipse(x, y, r * 0.78, r * 0.78 * tl, 0, 0, Math.PI * 2);
  ctx.stroke();

  // Dual counter-rotating triangles (Hexagram)
  ctx.strokeStyle = `rgba(251, 191, 36, ${(0.75 * fade).toFixed(3)})`;
  drawPolygon(ctx, x, y, r * 0.76, tl, 3, rot);
  drawPolygon(ctx, x, y, r * 0.76, tl, 3, rot + Math.PI);

  // Subtle orbiting rune ticks along rim
  ctx.strokeStyle = `rgba(254, 249, 195, ${(0.85 * fade).toFixed(3)})`;
  for (let i = 0; i < 6; i++) {
    const a = rot2 + (i * Math.PI) / 3;
    const rx = x + Math.cos(a) * r * 0.89;
    const ry = y + Math.sin(a) * r * 0.89 * tl;
    drawGeometricRune(ctx, rx, ry, u * 0.06, i, a);
  }
}

function drawMagicSealBurst(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  u: number,
  tl: number,
  p: number,
  isCapture: boolean,
  time: number
) {
  const unfold = Ease.outCubic(Math.min(1, p * 2.2));
  const fade = p < 0.6 ? 1 : 1 - (p - 0.6) / 0.4;
  const maxR = u * (isCapture ? 1.48 : 0.78) * unfold;
  const rot = time * 1.15;

  // Inner luminous fill wave
  const g = ctx.createRadialGradient(x, y, 0, x, y, maxR);
  g.addColorStop(0, `rgba(254, 249, 195, ${(0.34 * fade).toFixed(3)})`);
  g.addColorStop(0.55, `rgba(245, 158, 11, ${(0.22 * fade).toFixed(3)})`);
  g.addColorStop(1, 'rgba(245, 158, 11, 0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.ellipse(x, y, maxR, maxR * tl, 0, 0, Math.PI * 2);
  ctx.fill();

  // Outer dual rings
  ctx.strokeStyle = `rgba(251, 191, 36, ${(0.88 * fade).toFixed(3)})`;
  ctx.lineWidth = u * (isCapture ? 0.055 : 0.036) * fade + 1;
  ctx.beginPath();
  ctx.ellipse(x, y, maxR, maxR * tl, 0, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = `rgba(255, 251, 235, ${(0.92 * fade).toFixed(3)})`;
  ctx.lineWidth = u * 0.024 * fade + 1;
  ctx.beginPath();
  ctx.ellipse(x, y, maxR * 0.74, maxR * 0.74 * tl, 0, 0, Math.PI * 2);
  ctx.stroke();

  // Symmetrical geometric star (octagram for capture, square/diamond pair for landing)
  ctx.strokeStyle = `rgba(253, 224, 71, ${(0.85 * fade).toFixed(3)})`;
  ctx.lineWidth = u * 0.03 * fade + 1;
  drawPolygon(ctx, x, y, maxR * 0.74, tl, 4, rot);
  drawPolygon(ctx, x, y, maxR * 0.74, tl, 4, rot + Math.PI / 4);

  if (isCapture) {
    // Sequential glowing rune circle on outer ring
    const litCount = Math.min(8, Math.floor(p * 14) + 2);
    for (let i = 0; i < litCount; i++) {
      const a = -rot * 0.65 + (i * Math.PI) / 4;
      const rx = x + Math.cos(a) * maxR * 0.87;
      const ry = y + Math.sin(a) * maxR * 0.87 * tl;
      ctx.strokeStyle = `rgba(255, 251, 235, ${(0.95 * fade).toFixed(3)})`;
      ctx.lineWidth = Math.max(1.2, u * 0.022);
      drawGeometricRune(ctx, rx, ry, u * 0.095, i, a + Math.PI / 2);
    }
  }
}

// ============================================================
// EFFECT 4: INFERNO FLAME RENDERERS
// ============================================================
function drawFlameTongue(
  ctx: CanvasRenderingContext2D,
  bx: number,
  by: number,
  w: number,
  h: number,
  sway: number,
  alpha: number
) {
  const g = ctx.createLinearGradient(bx, by, bx + sway, by - h);
  g.addColorStop(0, `rgba(255, 245, 210, ${(0.95 * alpha).toFixed(3)})`);
  g.addColorStop(0.28, `rgba(250, 204, 21, ${(0.9 * alpha).toFixed(3)})`);
  g.addColorStop(0.62, `rgba(249, 115, 22, ${(0.78 * alpha).toFixed(3)})`);
  g.addColorStop(1, 'rgba(220, 38, 38, 0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(bx - w * 0.5, by);
  ctx.quadraticCurveTo(bx - w * 0.6 + sway * 0.35, by - h * 0.45, bx + sway, by - h);
  ctx.quadraticCurveTo(bx + w * 0.6 + sway * 0.35, by - h * 0.45, bx + w * 0.5, by);
  ctx.closePath();
  ctx.fill();
}

function drawInfernoSelectionUnder(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  u: number,
  tl: number,
  time: number,
  fade: number
) {
  const pulse = 0.85 + 0.15 * Math.sin(time * 13);
  const g = ctx.createRadialGradient(x, y, u * 0.05, x, y, u * 0.62 * pulse);
  g.addColorStop(0, `rgba(255, 230, 130, ${(0.42 * fade).toFixed(3)})`);
  g.addColorStop(0.45, `rgba(255, 95, 25, ${(0.32 * fade).toFixed(3)})`);
  g.addColorStop(1, 'rgba(220, 38, 38, 0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.ellipse(x, y, u * 0.62 * pulse, u * 0.62 * tl * pulse, 0, 0, Math.PI * 2);
  ctx.fill();
}

function drawInfernoSelectionFlames(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  u: number,
  tl: number,
  time: number,
  fade: number
) {
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI * 2) / 6 + 0.3;
    const rad = u * 0.32;
    const fx = x + Math.cos(a) * rad;
    const fy = y + Math.sin(a) * rad * tl;
    const flick = 0.72 + 0.28 * Math.sin(time * 15 + i * 2.1);
    const sway = Math.sin(time * 11 + i * 1.7) * u * 0.08;
    drawFlameTongue(ctx, fx, fy, u * 0.22, u * 0.44 * flick, sway, 0.78 * fade);
  }
}

function drawInfernoBurst(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  u: number,
  tl: number,
  p: number,
  isCapture: boolean,
  seed: number,
  time: number
) {
  const e = Ease.outCubic(p);
  const cool = 1 - Ease.clamp01((p - 0.15) / 0.85);

  // Lingering ember heat glow (cools gradually, does not vanish abruptly)
  const gRad = u * (isCapture ? 1.45 : 0.72) * (0.65 + 0.45 * e);
  const g = ctx.createRadialGradient(x, y, u * 0.06, x, y, gRad);
  g.addColorStop(0, `rgba(255, 245, 200, ${(0.58 * cool).toFixed(3)})`);
  g.addColorStop(0.35, `rgba(249, 115, 22, ${(0.45 * cool).toFixed(3)})`);
  g.addColorStop(0.75, `rgba(220, 38, 38, ${(0.24 * cool).toFixed(3)})`);
  g.addColorStop(1, 'rgba(153, 27, 27, 0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.ellipse(x, y, gRad, gRad * tl, 0, 0, Math.PI * 2);
  ctx.fill();

  // Rising asymmetric flame tongues
  const tongues = isCapture ? 9 : 4;
  for (let i = 0; i < tongues; i++) {
    const spread = (hash01(seed + i * 5.3) - 0.5) * u * (isCapture ? 0.9 : 0.45);
    const h = u * (isCapture ? 1.55 : 0.75) * (0.55 + 0.45 * hash01(seed + i * 2.1)) * Math.sin(Math.min(1, p * 1.15) * Math.PI);
    const w = u * (isCapture ? 0.42 : 0.24) * (1 - p * 0.45);
    const sway = Math.sin(time * 16 + i * 1.9) * u * 0.12;
    drawFlameTongue(ctx, x + spread, y + u * 0.08, w, Math.max(2, h), sway, cool * 0.88);
  }

  // Subtle heat distortion ring
  if (isCapture) {
    const rr = u * (0.4 + 1.25 * e);
    ctx.strokeStyle = `rgba(251, 146, 60, ${(0.35 * cool).toFixed(3)})`;
    ctx.lineWidth = u * 0.08 * cool + 1;
    ctx.beginPath();
    ctx.ellipse(x, y, rr, rr * tl, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
}

// ============================================================
// EFFECT 5: RAINBOW GALAXY RENDERERS
// ============================================================
function drawGalaxySelectionUnder(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  u: number,
  tl: number,
  time: number,
  fade: number
) {
  const hue = (time * 80) % 360;
  const g = ctx.createRadialGradient(x, y, u * 0.05, x, y, u * 0.6);
  g.addColorStop(0, `hsla(${hue}, 92%, 72%, ${(0.28 * fade).toFixed(3)})`);
  g.addColorStop(0.55, `hsla(${(hue + 95) % 360}, 90%, 60%, ${(0.2 * fade).toFixed(3)})`);
  g.addColorStop(1, `hsla(${(hue + 190) % 360}, 90%, 55%, 0)`);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.ellipse(x, y, u * 0.6, u * 0.6 * tl, 0, 0, Math.PI * 2);
  ctx.fill();

  // Smooth rainbow spectrum perimeter arc
  for (let i = 0; i < 6; i++) {
    const a0 = time * 0.9 + (i * Math.PI) / 3;
    const a1 = a0 + Math.PI / 3 + 0.04;
    ctx.strokeStyle = `hsla(${(hue + i * 60) % 360}, 95%, 68%, ${(0.72 * fade).toFixed(3)})`;
    ctx.lineWidth = Math.max(1.4, u * 0.036);
    ctx.beginPath();
    ctx.ellipse(x, y, u * 0.44, u * 0.44 * tl, 0, a0, a1);
    ctx.stroke();
  }
}

function drawGalaxySelectionOrbit(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  u: number,
  tl: number,
  time: number,
  fade: number
) {
  for (let i = 0; i < 5; i++) {
    const ang = time * 1.4 + (i * Math.PI * 2) / 5;
    const rad = u * (0.4 + 0.06 * Math.sin(time * 2 + i));
    const sx = x + Math.cos(ang) * rad;
    const sy = y + Math.sin(ang) * rad * tl - u * (0.18 + 0.08 * Math.sin(ang));
    const hue = (time * 90 + i * 72) % 360;
    ctx.fillStyle = `hsla(${hue}, 96%, 76%, ${(0.9 * fade).toFixed(3)})`;
    drawFourPointStar(ctx, sx, sy, u * 0.065, time * 1.8 + i);
  }
}

function drawGalaxyBurst(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  u: number,
  tl: number,
  p: number,
  isCapture: boolean,
  seed: number,
  time: number
) {
  const e = Ease.outCubic(p);
  const k = 1 - p;
  const baseHue = (time * 95 + seed) % 360;

  // Expanding layered rainbow prism waves
  const ringCount = isCapture ? 3 : 2;
  for (let rIdx = 0; rIdx < ringCount; rIdx++) {
    const rr = u * (0.3 + (isCapture ? 1.55 : 0.85) * e * (1 - rIdx * 0.22));
    for (let s = 0; s < 6; s++) {
      const a0 = p * 1.2 + (s * Math.PI) / 3 + rIdx * 0.3;
      const a1 = a0 + Math.PI / 3 + 0.05;
      ctx.strokeStyle = `hsla(${(baseHue + s * 60 + rIdx * 40) % 360}, 95%, 68%, ${(0.85 * k).toFixed(3)})`;
      ctx.lineWidth = u * (isCapture ? 0.065 : 0.04) * k + 1;
      ctx.beginPath();
      ctx.ellipse(x, y, rr, rr * tl, 0, a0, a1);
      ctx.stroke();
    }
  }

  // Prismatic refracted crystal rays (spiral star arms)
  const rayCount = isCapture ? 8 : 4;
  for (let i = 0; i < rayCount; i++) {
    const ang = p * 1.5 + (i * Math.PI * 2) / rayCount;
    const len = u * (isCapture ? 0.4 + 1.35 * e : 0.25 + 0.65 * e);
    const rx = x + Math.cos(ang) * len;
    const ry = y + Math.sin(ang) * len * tl;
    const hue = (baseHue + i * (360 / rayCount)) % 360;

    const lg = ctx.createLinearGradient(x, y, rx, ry);
    lg.addColorStop(0, `rgba(255, 255, 255, ${(0.8 * k).toFixed(3)})`);
    lg.addColorStop(0.45, `hsla(${hue}, 95%, 70%, ${(0.72 * k).toFixed(3)})`);
    lg.addColorStop(1, `hsla(${(hue + 50) % 360}, 95%, 65%, 0)`);

    ctx.strokeStyle = lg;
    ctx.lineWidth = u * (isCapture ? 0.08 : 0.045) * k + 1;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(rx, ry);
    ctx.stroke();
  }
}

// ============================================================
// SHARED MOVE TRAIL ROUTER (Strict per-mode visual identity)
// ============================================================
function drawMoveTrack(ctx: CanvasRenderingContext2D, mv: MoveTrack, alpha: number, time: number) {
  if (alpha <= 0.01) return;
  const pts = mv.points;
  const u = mv.u;
  const tl = mv.tl;

  if (mv.styleId === 1) {
    // THUNDER STORM: High-speed electric dash trail with jagged lightning segments
    if (pts.length < 2) return;
    const tick = Math.floor(time * 24);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (let i = 1; i < pts.length; i++) {
      const segFade = (i / pts.length) * alpha;
      const p0 = pts[i - 1];
      const p1 = pts[i];
      ctx.lineWidth = u * 0.1 * segFade + 1;
      ctx.strokeStyle = `rgba(0, 200, 255, ${(0.7 * segFade).toFixed(3)})`;
      traceLightningBolt(ctx, p0.x, p0.y, p1.x, p1.y, u * 0.09, mv.seed + i + tick * 0.2, 3, false);

      ctx.lineWidth = u * 0.028 * segFade + 1;
      ctx.strokeStyle = `rgba(245, 254, 255, ${(0.95 * segFade).toFixed(3)})`;
      traceLightningBolt(ctx, p0.x, p0.y, p1.x, p1.y, u * 0.09, mv.seed + i + tick * 0.2, 3, false);
    }
  } else if (mv.styleId === 2) {
    // MYSTIC MAGIC: Fading origin seal + glowing golden arcane tether connecting origin -> cur
    const origAlpha = alpha * 0.72;
    ctx.strokeStyle = `rgba(245, 158, 11, ${origAlpha.toFixed(3)})`;
    ctx.lineWidth = Math.max(1.2, u * 0.028);
    ctx.beginPath();
    ctx.ellipse(mv.from.x, mv.from.y, u * 0.42, u * 0.42 * tl, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Arcane tether curve
    ctx.strokeStyle = `rgba(251, 191, 36, ${(0.35 * alpha).toFixed(3)})`;
    ctx.lineWidth = u * 0.14 * alpha + 1;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(mv.from.x, mv.from.y);
    ctx.lineTo(mv.cur.x, mv.cur.y);
    ctx.stroke();

    ctx.strokeStyle = `rgba(254, 249, 195, ${(0.88 * alpha).toFixed(3)})`;
    ctx.lineWidth = u * 0.032 * alpha + 1;
    ctx.setLineDash([u * 0.18, u * 0.12]);
    ctx.lineDashOffset = -time * u * 1.6;
    ctx.beginPath();
    ctx.moveTo(mv.from.x, mv.from.y);
    ctx.lineTo(mv.cur.x, mv.cur.y);
    ctx.stroke();
    ctx.setLineDash([]);
  } else if (mv.styleId === 3) {
    // INFERNO FLAME: Tapered fire ribbon shrinking & dying along the path
    if (pts.length < 2) return;
    ctx.lineCap = 'round';
    for (let i = 1; i < pts.length; i++) {
      const f = i / pts.length;
      const a = f * alpha;
      const p0 = pts[i - 1];
      const p1 = pts[i];
      ctx.lineWidth = u * 0.24 * f * alpha + 1;
      ctx.strokeStyle = `rgba(234, 88, 12, ${(0.45 * a).toFixed(3)})`;
      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y);
      ctx.lineTo(p1.x, p1.y);
      ctx.stroke();

      ctx.lineWidth = u * 0.09 * f * alpha + 1;
      ctx.strokeStyle = `rgba(253, 224, 71, ${(0.82 * a).toFixed(3)})`;
      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y);
      ctx.lineTo(p1.x, p1.y);
      ctx.stroke();
    }
  } else if (mv.styleId === 4) {
    // RAINBOW GALAXY: Curved spiral rainbow gradient light ribbon
    if (pts.length < 2) return;
    ctx.lineCap = 'round';
    const hueBase = (time * 120) % 360;
    for (let i = 1; i < pts.length; i++) {
      const f = i / pts.length;
      const a = f * alpha;
      const p0 = pts[i - 1];
      const p1 = pts[i];
      const sw0 = Math.sin(f * Math.PI * 4 - time * 8) * u * 0.09 * f;
      const sw1 = Math.sin((f + 0.06) * Math.PI * 4 - time * 8) * u * 0.09 * f;
      const hue = (hueBase + i * 24) % 360;

      ctx.lineWidth = u * 0.14 * f * alpha + 1;
      ctx.strokeStyle = `hsla(${hue}, 95%, 65%, ${(0.65 * a).toFixed(3)})`;
      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y + sw0);
      ctx.lineTo(p1.x, p1.y + sw1);
      ctx.stroke();

      ctx.lineWidth = u * 0.04 * f * alpha + 1;
      ctx.strokeStyle = `rgba(255, 255, 255, ${(0.75 * a).toFixed(3)})`;
      ctx.stroke();
    }
  }
}

// ============================================================
// STANDALONE PREVIEW RENDERER FOR EFFECT STYLE SELECTOR UI
// ============================================================
export type PreviewPhase = 'auto' | 'select' | 'move' | 'capture';

export function renderEffectPreview(
  ctx: CanvasRenderingContext2D,
  styleId: EffectStyleId,
  w: number,
  h: number,
  timeSec: number,
  phase: PreviewPhase = 'auto'
) {
  ctx.clearRect(0, 0, w, h);

  // Subtle dark tactical grid backdrop
  const bg = ctx.createRadialGradient(w * 0.5, h * 0.5, 4, w * 0.5, h * 0.5, Math.max(w, h) * 0.72);
  bg.addColorStop(0, '#121A1E');
  bg.addColorStop(1, '#05080A');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  ctx.strokeStyle = 'rgba(255,255,255,0.05)';
  ctx.lineWidth = 1;
  const step = Math.max(18, Math.round(Math.min(w, h) / 6));
  for (let gx = step; gx < w; gx += step) {
    ctx.beginPath();
    ctx.moveTo(gx, 0);
    ctx.lineTo(gx, h);
    ctx.stroke();
  }
  for (let gy = step; gy < h; gy += step) {
    ctx.beginPath();
    ctx.moveTo(0, gy);
    ctx.lineTo(w, gy);
    ctx.stroke();
  }

  const u = Math.min(w, h) * 0.34;
  const tl = 0.72;
  const cx = w * 0.5;
  const cy = h * 0.54;

  // Cycle through Select -> Move -> Capture smoothly in 'auto' mode (4.5s loop)
  let activePhase: 'select' | 'move' | 'capture';
  let localT = 0;
  if (phase === 'auto') {
    const cycle = (timeSec % 4.5) / 4.5;
    if (cycle < 0.34) {
      activePhase = 'select';
      localT = cycle / 0.34;
    } else if (cycle < 0.68) {
      activePhase = 'move';
      localT = (cycle - 0.34) / 0.34;
    } else {
      activePhase = 'capture';
      localT = (cycle - 0.68) / 0.32;
    }
  } else {
    activePhase = phase;
    localT = (timeSec % 1.4) / 1.4;
  }

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';

  if (styleId === 0) {
    // EFFECT 1 — ORIGINAL NEON preview (Cyber purple-cyan rings + energy sparks)
    const pulse = 0.75 + 0.25 * Math.sin(timeSec * 5);
    const rg = ctx.createRadialGradient(cx, cy, 4, cx, cy, u * 1.45);
    rg.addColorStop(0, `rgba(217, 70, 239, ${(0.35 * pulse).toFixed(3)})`);
    rg.addColorStop(0.55, 'rgba(34, 211, 238, 0.18)');
    rg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = rg;
    ctx.beginPath();
    ctx.ellipse(cx, cy, u * 1.45, u * 1.45 * tl, 0, 0, Math.PI * 2);
    ctx.fill();

    if (activePhase === 'select') {
      ctx.strokeStyle = 'rgba(217, 70, 239, 0.9)';
      ctx.lineWidth = Math.max(1.8, u * 0.06);
      ctx.beginPath();
      ctx.ellipse(cx, cy, u * 0.72, u * 0.72 * tl, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(34, 211, 238, 0.9)';
      ctx.lineWidth = Math.max(1.2, u * 0.03);
      ctx.beginPath();
      ctx.ellipse(cx, cy, u * 0.5, u * 0.5 * tl, 0, timeSec * 2, timeSec * 2 + Math.PI * 1.35);
      ctx.stroke();
    } else if (activePhase === 'move') {
      const x0 = w * 0.22;
      const x1 = w * 0.78;
      const curX = lerp(x0, x1, Ease.inOutCubic(localT));
      ctx.lineCap = 'round';
      ctx.lineWidth = u * 0.16;
      ctx.strokeStyle = 'rgba(217, 70, 239, 0.45)';
      ctx.beginPath();
      ctx.moveTo(x0, cy);
      ctx.lineTo(curX, cy);
      ctx.stroke();
      ctx.lineWidth = u * 0.05;
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.95)';
      ctx.stroke();
      ctx.fillStyle = 'rgba(34, 211, 238, 0.95)';
      ctx.beginPath();
      ctx.arc(curX, cy, u * 0.16, 0, Math.PI * 2);
      ctx.fill();
    } else {
      const e = Ease.outCubic(localT);
      const k = 1 - localT;
      for (let i = 0; i < 2; i++) {
        const rr = u * (0.35 + (1.25 - i * 0.35) * e);
        ctx.strokeStyle = i === 0 ? `rgba(217, 70, 239, ${(0.9 * k).toFixed(3)})` : `rgba(255,255,255,${(0.95 * k).toFixed(3)})`;
        ctx.lineWidth = u * 0.06 * k + 1;
        ctx.beginPath();
        ctx.ellipse(cx, cy, rr, rr * tl, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.strokeStyle = `rgba(255, 77, 94, ${(0.9 * k).toFixed(3)})`;
      ctx.lineWidth = u * 0.06 * k + 1;
      const sz = u * (0.3 + 0.55 * e);
      ctx.beginPath();
      ctx.moveTo(cx - sz, cy - sz * 0.75);
      ctx.lineTo(cx + sz, cy + sz * 0.75);
      ctx.moveTo(cx + sz, cy - sz * 0.75);
      ctx.lineTo(cx - sz, cy + sz * 0.75);
      ctx.stroke();
    }
  } else if (styleId === 1) {
    // EFFECT 2 — THUNDER STORM preview
    if (activePhase === 'select') {
      drawThunderSelectionUnder(ctx, cx, cy, u * 1.15, tl, timeSec, 1);
      drawThunderSelectionArcs(ctx, cx, cy, u * 1.15, tl, timeSec, 1);
    } else if (activePhase === 'move') {
      const x0 = w * 0.2;
      const x1 = w * 0.8;
      const curX = lerp(x0, x1, Ease.outCubic(localT));
      const tick = Math.floor(timeSec * 22);
      ctx.lineWidth = u * 0.12;
      ctx.strokeStyle = 'rgba(0, 200, 255, 0.7)';
      traceLightningBolt(ctx, x0, cy, curX, cy, u * 0.14, tick, 6, true);
      ctx.lineWidth = u * 0.036;
      ctx.strokeStyle = 'rgba(245, 254, 255, 0.98)';
      traceLightningBolt(ctx, x0, cy, curX, cy, u * 0.14, tick, 6, true);
    } else {
      drawThunderBurst(ctx, cx, cy, u * 0.92, tl, localT, true, 42, timeSec);
    }
  } else if (styleId === 2) {
    // EFFECT 3 — MYSTIC MAGIC preview
    if (activePhase === 'select') {
      drawMagicSelectionUnder(ctx, cx, cy, u * 1.25, tl, timeSec, 1);
    } else if (activePhase === 'move') {
      const x0 = w * 0.22;
      const x1 = w * 0.78;
      const curX = lerp(x0, x1, Ease.inOutCubic(localT));
      drawMagicSelectionUnder(ctx, x0, cy, u * 0.7, tl, timeSec, 1 - localT * 0.65);
      ctx.strokeStyle = 'rgba(253, 224, 71, 0.85)';
      ctx.lineWidth = Math.max(1.5, u * 0.045);
      ctx.setLineDash([8, 6]);
      ctx.lineDashOffset = -timeSec * 40;
      ctx.beginPath();
      ctx.moveTo(x0, cy);
      ctx.lineTo(curX, cy);
      ctx.stroke();
      ctx.setLineDash([]);
      if (localT > 0.55) {
        drawMagicSealBurst(ctx, x1, cy, u * 0.75, tl, (localT - 0.55) / 0.45, false, timeSec);
      }
    } else {
      drawMagicSealBurst(ctx, cx, cy, u * 0.85, tl, localT, true, timeSec);
    }
  } else if (styleId === 3) {
    // EFFECT 4 — INFERNO FLAME preview
    if (activePhase === 'select') {
      drawInfernoSelectionUnder(ctx, cx, cy, u * 1.15, tl, timeSec, 1);
      drawInfernoSelectionFlames(ctx, cx, cy, u * 1.15, tl, timeSec, 1);
    } else if (activePhase === 'move') {
      const x0 = w * 0.2;
      const x1 = w * 0.8;
      const curX = lerp(x0, x1, Ease.outCubic(localT));
      const trailG = ctx.createLinearGradient(x0, cy, curX, cy);
      trailG.addColorStop(0, 'rgba(220, 38, 38, 0)');
      trailG.addColorStop(0.6, 'rgba(249, 115, 22, 0.8)');
      trailG.addColorStop(1, 'rgba(254, 240, 138, 0.95)');
      ctx.strokeStyle = trailG;
      ctx.lineCap = 'round';
      ctx.lineWidth = u * 0.26;
      ctx.beginPath();
      ctx.moveTo(x0, cy);
      ctx.lineTo(curX, cy);
      ctx.stroke();
      drawFlameTongue(ctx, curX, cy + u * 0.08, u * 0.36, u * 0.7, Math.sin(timeSec * 14) * u * 0.1, 0.95);
    } else {
      drawInfernoBurst(ctx, cx, cy + u * 0.18, u * 0.85, tl, localT, true, 77, timeSec);
    }
  } else {
    // EFFECT 5 — RAINBOW GALAXY preview
    if (activePhase === 'select') {
      drawGalaxySelectionUnder(ctx, cx, cy, u * 1.18, tl, timeSec, 1);
      drawGalaxySelectionOrbit(ctx, cx, cy, u * 1.18, tl, timeSec, 1);
    } else if (activePhase === 'move') {
      const x0 = w * 0.18;
      const x1 = w * 0.82;
      const curX = lerp(x0, x1, Ease.inOutCubic(localT));
      const segs = 16;
      ctx.lineCap = 'round';
      for (let i = 1; i <= segs; i++) {
        const f0 = (i - 1) / segs;
        const f1 = i / segs;
        const px0 = lerp(x0, curX, f0);
        const px1 = lerp(x0, curX, f1);
        const py0 = cy + Math.sin(f0 * Math.PI * 3 - timeSec * 6) * u * 0.14;
        const py1 = cy + Math.sin(f1 * Math.PI * 3 - timeSec * 6) * u * 0.14;
        ctx.strokeStyle = `hsla(${(timeSec * 120 + i * 22) % 360}, 95%, 68%, ${(f1 * 0.85).toFixed(3)})`;
        ctx.lineWidth = u * 0.16 * f1 + 1;
        ctx.beginPath();
        ctx.moveTo(px0, py0);
        ctx.lineTo(px1, py1);
        ctx.stroke();
      }
      ctx.fillStyle = '#FFFFFF';
      drawFourPointStar(ctx, curX, cy, u * 0.22, timeSec * 2.4);
    } else {
      drawGalaxyBurst(ctx, cx, cy, u * 0.85, tl, localT, true, 99, timeSec);
    }
  }

  // Subtle silhouette anchor pawn/crest in center during select/capture so scale is legible
  if (activePhase !== 'move') {
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.beginPath();
    ctx.ellipse(cx, cy, u * 0.18, u * 0.18 * tl, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}
