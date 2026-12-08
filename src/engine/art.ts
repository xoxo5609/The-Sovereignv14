import { PieceKind } from '../types/game';
import { Ease, PIF, Pt, lerpColor, withAlpha } from './fx';
import {
  BOARD_THEMES,
  BoardThemeDef,
  PIECE_COLOR_KEYS,
  Prefs,
  argbToCss,
  pieceSkinOf,
} from './prefs';

const KINDS: PieceKind[] = ['K', 'Q', 'R', 'B', 'N', 'P'];
const IMAGE_SET_KEYS = new Set<string>([
  'staunton',
  'shogun',
  'pharaoh',
  'crystal',
  'nordic',
  'mecha',
  'holo',
  'gothic',
  'dragon',
]);

export interface PieceSetManifest {
  key: string;
  name: string;
  size: number;
  anchor: { x: number; y: number };
  scale: number;
  files: string[];
}

class PieceBitmapStore {
  private cache = new Map<string, HTMLImageElement>();
  private setCache = new Map<string, HTMLImageElement>();
  private rimCache = new Map<string, HTMLCanvasElement>();
  private manifests = new Map<string, PieceSetManifest>();
  private requestedSkins = new Set<string>();
  private failedFiles = new Set<string>();
  private loading = false;
  private tumImg: HTMLImageElement | null = null;

  private bakeRimLitSprite(cacheKey: string, img: HTMLImageElement, white: boolean): HTMLCanvasElement | null {
    if (typeof document === 'undefined' || img.naturalWidth <= 0 || img.naturalHeight <= 0) return null;
    const w = img.naturalWidth;
    const h = img.naturalHeight;
    const out = document.createElement('canvas');
    out.width = w;
    out.height = h;
    const octx = out.getContext('2d');
    if (!octx) return null;

    // 1. Base high-contrast piece draw
    octx.drawImage(img, 0, 0, w, h);

    // 2. Subtle directional specular glaze clipped to silhouette
    octx.save();
    octx.globalCompositeOperation = 'source-atop';
    const glaze = octx.createLinearGradient(0, 0, w, h);
    if (white) {
      glaze.addColorStop(0, 'rgba(255, 248, 220, 0.18)');
      glaze.addColorStop(0.42, 'rgba(255, 215, 120, 0.03)');
      glaze.addColorStop(1, 'rgba(30, 18, 4, 0.20)');
    } else {
      glaze.addColorStop(0, 'rgba(175, 205, 255, 0.18)');
      glaze.addColorStop(0.45, 'rgba(20, 26, 40, 0.06)');
      glaze.addColorStop(1, 'rgba(0, 0, 0, 0.28)');
    }
    octx.fillStyle = glaze;
    octx.fillRect(0, 0, w, h);
    octx.restore();

    // 3. Crisp directional rim-light edge mask (top-left highlight + opposite bounce rim)
    const rimMask = document.createElement('canvas');
    rimMask.width = w;
    rimMask.height = h;
    const rctx = rimMask.getContext('2d');
    if (rctx) {
      const dx = Math.max(2, w * 0.02);
      const dy = Math.max(2, h * 0.02);
      rctx.drawImage(img, 0, 0, w, h);
      rctx.globalCompositeOperation = 'destination-out';
      rctx.drawImage(img, dx, dy, w, h);
      rctx.globalCompositeOperation = 'source-in';
      rctx.fillStyle = white ? 'rgba(255, 246, 205, 0.78)' : 'rgba(186, 214, 255, 0.70)';
      rctx.fillRect(0, 0, w, h);

      octx.save();
      octx.globalCompositeOperation = 'lighter';
      octx.drawImage(rimMask, 0, 0, w, h);
      octx.restore();

      const rim2 = document.createElement('canvas');
      rim2.width = w;
      rim2.height = h;
      const r2ctx = rim2.getContext('2d');
      if (r2ctx) {
        r2ctx.drawImage(img, 0, 0, w, h);
        r2ctx.globalCompositeOperation = 'destination-out';
        r2ctx.drawImage(img, -dx * 0.85, dy * 0.4, w, h);
        r2ctx.globalCompositeOperation = 'source-in';
        r2ctx.fillStyle = white ? 'rgba(255, 212, 118, 0.36)' : 'rgba(240, 198, 116, 0.34)';
        r2ctx.fillRect(0, 0, w, h);

        octx.save();
        octx.globalCompositeOperation = 'lighter';
        octx.drawImage(rim2, 0, 0, w, h);
        octx.restore();
      }
    }

    this.rimCache.set(cacheKey, out);
    return out;
  }

  hasImageSet(skinId: number): boolean {
    if (skinId === 0) return true;
    const skin = pieceSkinOf(skinId);
    return IMAGE_SET_KEYS.has(skin.key);
  }

  preloadSkin(skinId: number) {
    if (typeof Image === 'undefined' || skinId <= 0) return;
    const skin = pieceSkinOf(skinId);
    if (!IMAGE_SET_KEYS.has(skin.key)) return;
    if (this.requestedSkins.has(skin.key)) return;
    this.requestedSkins.add(skin.key);

    if (typeof fetch !== 'undefined') {
      fetch(`/assets/pieces/sets/${skin.key}/manifest.json`)
        .then((r) => (r.ok ? (r.json() as Promise<PieceSetManifest>) : null))
        .then((m) => {
          if (m) this.manifests.set(skin.key, m);
        })
        .catch(() => {});
    }

    for (const side of ['white', 'black'] as const) {
      for (const k of KINDS) {
        const key = `${skin.key}:${side}_${k}`;
        const img = new Image();
        img.src = `/assets/pieces/sets/${skin.key}/${side}_${k}.webp`;
        img.onload = () => {
          this.setCache.set(key, img);
          this.bakeRimLitSprite(key, img, side === 'white');
        };
        img.onerror = () => {
          this.failedFiles.add(key);
        };
      }
    }
  }

  preload() {
    if (typeof Image === 'undefined') return;
    // Always lazily preload whichever skin is currently selected for white & black
    this.preloadSkin(Prefs.pieceSkin(true));
    this.preloadSkin(Prefs.pieceSkin(false));

    if (this.loading) return;
    this.loading = true;
    for (const col of PIECE_COLOR_KEYS) {
      for (const k of KINDS) {
        const key = `${col}_${k}`;
        const img = new Image();
        img.src = `/assets/pieces/${key}.png`;
        img.onload = () => {
          this.cache.set(key, img);
          if (col === 'gold' || col === 'black') {
            this.bakeRimLitSprite(key, img, col === 'gold');
          }
        };
      }
    }
    const tum = new Image();
    tum.src = '/assets/tum_white.png';
    tum.onload = () => {
      this.tumImg = tum;
    };
  }

  get(colorIdx: number, kind: PieceKind): HTMLImageElement | null {
    const ci = Math.max(0, Math.min(PIECE_COLOR_KEYS.length - 1, colorIdx));
    const key = `${PIECE_COLOR_KEYS[ci]}_${kind}`;
    const img = this.cache.get(key);
    if (img && img.complete && img.naturalWidth > 0) return img;
    return null;
  }

  getForSkin0(white: boolean, kind: PieceKind): HTMLCanvasElement | HTMLImageElement | null {
    const key = `${white ? 'gold' : 'black'}_${kind}`;
    const rim = this.rimCache.get(key);
    if (rim) return rim;
    const img = this.cache.get(key);
    if (img && img.complete && img.naturalWidth > 0) {
      return this.bakeRimLitSprite(key, img, white) ?? img;
    }
    return null;
  }

  getManifest(skinId: number): PieceSetManifest | null {
    const skin = pieceSkinOf(skinId);
    return this.manifests.get(skin.key) ?? null;
  }

  getForSkin(skinId: number, white: boolean, kind: PieceKind): HTMLCanvasElement | HTMLImageElement | null {
    if (skinId <= 0) return this.getForSkin0(white, kind);
    const skin = pieceSkinOf(skinId);
    if (!IMAGE_SET_KEYS.has(skin.key)) return null;

    this.preloadSkin(skinId);
    const key = `${skin.key}:${white ? 'white' : 'black'}_${kind}`;
    if (this.failedFiles.has(key)) {
      return this.getForSkin0(white, kind);
    }
    const rim = this.rimCache.get(key);
    if (rim) return rim;
    const img = this.setCache.get(key);
    if (img && img.complete && img.naturalWidth > 0) {
      return this.bakeRimLitSprite(key, img, white) ?? img;
    }
    // While lazily loading, fall back cleanly to Skin 0 rather than crashing or hanging
    return this.getForSkin0(white, kind);
  }

  getTum(): HTMLImageElement | null {
    if (this.tumImg && this.tumImg.complete && this.tumImg.naturalWidth > 0) return this.tumImg;
    return null;
  }
}

export const PieceBitmaps = new PieceBitmapStore();

export class PieceArt {
  draw(
    ctx: CanvasRenderingContext2D,
    kind: PieceKind,
    white: boolean,
    cx: number,
    cy: number,
    size: number,
    tilt: number,
    lift: number,
    alpha: number,
    glow: number,
    time: number,
    accentColor: number,
    fxEnabled = true,
    rotAngle = 0,
    skinOverride?: number
  ) {
    if (alpha <= 0.01 || size <= 1) return;
    const pulse = 0.82 + 0.18 * Math.sin(time * 3.2);
    const skinId = skinOverride !== undefined ? skinOverride : Prefs.pieceSkin(white);

    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(size, size);
    if (alpha < 0.99) {
      ctx.globalAlpha *= Math.max(0, Math.min(1, alpha));
    }

    const bmp = PieceBitmaps.hasImageSet(skinId) ? PieceBitmaps.getForSkin(skinId, white, kind) : null;
    const manifest = skinId > 0 ? PieceBitmaps.getManifest(skinId) : null;
    const sprScale = manifest?.scale ?? 1.0;
    const drawX = -(manifest?.anchor?.x ?? 0.5) * sprScale;
    const drawY = (0.195 - (manifest?.anchor?.y ?? 0.975) * sprScale);

    ctx.save();
    ctx.translate(0, 0.1);
    this.drawShadow(ctx, Math.max(0.38, tilt * 0.56), lift);
    ctx.restore();

    ctx.translate(0, -lift);

    if (fxEnabled) {
      this.drawSignatureAura(ctx, kind, tilt, glow, pulse, time, accentColor);
    }
    this.drawGroundRing(ctx, glow, pulse, accentColor);

    // Subtle atmospheric rim-light halo behind the piece silhouette
    ctx.save();
    const rimCol = white ? '255, 224, 138' : '156, 198, 255';
    const rimAlpha = 0.14 + glow * 0.18;
    const rg = ctx.createRadialGradient(0, -0.32, 0.05, 0, -0.32, 0.52);
    rg.addColorStop(0, `rgba(${rimCol}, ${rimAlpha.toFixed(3)})`);
    rg.addColorStop(0.65, `rgba(${rimCol}, ${(rimAlpha * 0.35).toFixed(3)})`);
    rg.addColorStop(1, `rgba(${rimCol}, 0)`);
    ctx.fillStyle = rg;
    ctx.beginPath();
    ctx.arc(0, -0.32, 0.52, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.save();
    if (rotAngle !== 0) {
      ctx.translate(0, -0.26);
      ctx.rotate(rotAngle);
      ctx.translate(0, 0.26);
    }
    if (bmp) {
      if (!white && kind === 'N') {
        ctx.scale(-1, 1);
      }
      ctx.drawImage(bmp, drawX, drawY, sprScale, sprScale);
    }
    ctx.restore();

    ctx.restore();
  }

  drawSurfaceReflection(
    ctx: CanvasRenderingContext2D,
    kind: PieceKind,
    white: boolean,
    cx: number,
    cy: number,
    size: number,
    tilt: number,
    lift: number,
    alpha: number,
    rotAngle = 0,
    skinOverride?: number,
    quality: 0 | 1 | 2 = 2
  ) {
    if (quality === 0 || tilt >= 0.94 || alpha <= 0.08 || size <= 2) return;
    const heightFade = Math.max(0, 1 - lift * 0.72);
    const qScale = quality === 2 ? 0.16 : 0.095;
    const refAlpha = alpha * heightFade * qScale;
    if (refAlpha <= 0.01) return;

    const skinId = skinOverride !== undefined ? skinOverride : Prefs.pieceSkin(white);
    const bmp = PieceBitmaps.hasImageSet(skinId) ? PieceBitmaps.getForSkin(skinId, white, kind) : null;
    if (!bmp) return;
    const manifest = skinId > 0 ? PieceBitmaps.getManifest(skinId) : null;
    const sprScale = manifest?.scale ?? 1.0;
    const drawX = -(manifest?.anchor?.x ?? 0.5) * sprScale;
    const drawY = 0.195 - (manifest?.anchor?.y ?? 0.975) * sprScale;

    ctx.save();
    ctx.translate(cx, cy + size * (0.14 + lift * 0.12));
    ctx.scale(size * 0.96, -size * 0.38);
    ctx.globalAlpha *= refAlpha;

    // Soft radial fade mask via vertical clip region so reflection dissolves naturally into marble
    ctx.beginPath();
    ctx.ellipse(0, -0.18, 0.56, 0.58, 0, 0, Math.PI * 2);
    ctx.clip();

    if (rotAngle !== 0) {
      ctx.rotate(-rotAngle);
    }
    if (!white && kind === 'N') {
      ctx.scale(-1, 1);
    }
    ctx.drawImage(bmp, drawX, drawY, sprScale, sprScale);
    ctx.restore();
  }

  private drawShadow(ctx: CanvasRenderingContext2D, tilt: number, lift: number) {
    const l = Math.max(0, Math.min(1.6, lift));
    const spread = 1 + 0.24 * l;
    const coreScale = Math.max(0.54, 1 - 0.18 * l);
    const sx = 0.06 + 0.07 * l;
    const sy = 0.08 + 0.045 * l;
    const alphaCore = Math.max(0.14, 0.65 * (1 - 0.42 * Math.min(1, l)));

    // Soft feathered outer penumbra angled away from upper-left celestial spotlight
    ctx.save();
    ctx.translate(sx, sy);
    ctx.scale(1, Math.max(0.32, tilt));
    const outerR = 0.5 * spread;
    const g = ctx.createRadialGradient(0, 0, 0.04, 0, 0, outerR);
    g.addColorStop(0, `rgba(0, 0, 0, ${alphaCore.toFixed(3)})`);
    g.addColorStop(0.52, `rgba(0, 0, 0, ${(alphaCore * 0.54).toFixed(3)})`);
    g.addColorStop(0.84, `rgba(0, 0, 0, ${(alphaCore * 0.15).toFixed(3)})`);
    g.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, outerR, 0, Math.PI * 2);
    ctx.fill();

    // Tighter contact occlusion shadow when piece rests on marble
    if (l < 0.35) {
      const contactA = 0.52 * (1 - l / 0.35);
      ctx.fillStyle = `rgba(0, 0, 0, ${contactA.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(-0.01, -0.01, 0.31 * coreScale, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private drawSignatureAura(
    ctx: CanvasRenderingContext2D,
    kind: PieceKind,
    tilt: number,
    glow: number,
    pulse: number,
    time: number,
    accent: number
  ) {
    const intensity = Math.min(1, 0.28 + glow * 0.72);
    const ryFactor = Math.max(0.36, tilt * 0.44);
    const baseY = 0.14;
    const bright = lerpColor(accent, 0xffffffff, 0.45);

    ctx.save();
    ctx.translate(0, baseY);

    if (kind === 'K') {
      // Royal octagonal seal + rotating dual command arcs
      const r = 0.49 + 0.04 * glow;
      const rot = time * 0.85;
      ctx.strokeStyle = argbToCss(accent, 110 * intensity * pulse);
      ctx.lineWidth = 0.024 + 0.014 * glow;
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const a = rot + (i * Math.PI) / 4;
        const x = Math.cos(a) * r;
        const y = Math.sin(a) * r * ryFactor;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.stroke();

      ctx.strokeStyle = argbToCss(bright, 175 * intensity);
      ctx.lineWidth = 0.018;
      for (let i = 0; i < 2; i++) {
        const a0 = -rot * 1.4 + i * Math.PI;
        ctx.beginPath();
        ctx.ellipse(0, 0, r * 1.08, r * 1.08 * ryFactor, 0, a0, a0 + 1.15);
        ctx.stroke();
      }
    } else if (kind === 'Q') {
      // Twin counter-rotating orbital ellipses + 4 starlight nodes
      const r = 0.48 + 0.05 * glow;
      ctx.strokeStyle = argbToCss(accent, 130 * intensity * pulse);
      ctx.lineWidth = 0.02 + 0.012 * glow;
      ctx.beginPath();
      ctx.ellipse(0, 0, r, r * ryFactor, 0.18 * Math.sin(time * 1.3), 0, Math.PI * 2);
      ctx.stroke();

      const orbCount = glow > 0.2 ? 4 : 2;
      for (let i = 0; i < orbCount; i++) {
        const a = time * 2.1 + (i * Math.PI * 2) / orbCount;
        const ox = Math.cos(a) * r;
        const oy = Math.sin(a) * r * ryFactor;
        ctx.fillStyle = argbToCss(bright, 220 * intensity);
        ctx.beginPath();
        ctx.arc(ox, oy, 0.032 + 0.015 * glow, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (kind === 'R') {
      // Heavy geometric fortress corner brackets
      const r = 0.45 + 0.03 * glow;
      const ry = r * ryFactor;
      const corners = [
        [-r, -ry],
        [r, -ry],
        [r, ry],
        [-r, ry],
      ];
      ctx.strokeStyle = argbToCss(accent, 145 * intensity * pulse);
      ctx.lineWidth = 0.026 + 0.012 * glow;
      ctx.lineCap = 'round';
      ctx.beginPath();
      for (const [cx0, cy0] of corners) {
        const sx = cx0 > 0 ? -1 : 1;
        const sy = cy0 > 0 ? -1 : 1;
        ctx.moveTo(cx0 + sx * 0.13, cy0);
        ctx.lineTo(cx0, cy0);
        ctx.lineTo(cx0, cy0 + sy * 0.075);
      }
      ctx.stroke();
    } else if (kind === 'B') {
      // Sacred prism diamond & twin diagonal light motes
      const r = 0.46 + 0.04 * glow;
      const rot = time * 0.65;
      ctx.strokeStyle = argbToCss(accent, 125 * intensity * pulse);
      ctx.lineWidth = 0.02 + 0.012 * glow;
      ctx.beginPath();
      for (let i = 0; i < 4; i++) {
        const a = rot + (i * Math.PI) / 2;
        const x = Math.cos(a) * r;
        const y = Math.sin(a) * r * ryFactor;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.stroke();

      if (glow > 0.15) {
        for (let i = 0; i < 2; i++) {
          const a = -rot * 1.8 + i * Math.PI;
          ctx.fillStyle = argbToCss(bright, 200 * intensity);
          ctx.beginPath();
          ctx.arc(Math.cos(a) * r, Math.sin(a) * r * ryFactor, 0.028, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    } else if (kind === 'N') {
      // Swept thruster wing arcs flanking the knight's base
      const r = 0.46 + 0.04 * glow;
      const ry = r * ryFactor;
      ctx.strokeStyle = argbToCss(bright, 140 * intensity * pulse);
      ctx.lineWidth = 0.022 + 0.012 * glow;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.ellipse(0, 0, r, ry, 0, -0.75, 0.75);
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(0, 0, r, ry, 0, Math.PI - 0.75, Math.PI + 0.75);
      ctx.stroke();
    } else {
      // Pawn: crisp tactical arc chevrons on active/selected glow
      if (glow > 0.12) {
        const r = 0.44 + 0.03 * glow;
        const ry = r * ryFactor;
        ctx.strokeStyle = argbToCss(bright, 150 * glow * pulse);
        ctx.lineWidth = 0.02;
        ctx.beginPath();
        ctx.ellipse(0, 0, r, ry, 0, -Math.PI * 0.85, -Math.PI * 0.15);
        ctx.stroke();
        ctx.beginPath();
        ctx.ellipse(0, 0, r, ry, 0, Math.PI * 0.15, Math.PI * 0.85);
        ctx.stroke();
      }
    }

    ctx.restore();
  }

  private drawGroundRing(ctx: CanvasRenderingContext2D, glow: number, pulse: number, accent: number) {
    const fillAlpha = Math.max(0, Math.min(255, Math.round(26 + 70 * glow)));
    ctx.fillStyle = argbToCss(accent, fillAlpha);
    ctx.beginPath();
    ctx.ellipse(0, 0.14, 0.4, 0.15, 0, 0, Math.PI * 2);
    ctx.fill();

    const strokeAlpha = Math.max(0, Math.min(255, Math.round(120 * pulse + 110 * glow)));
    ctx.strokeStyle = argbToCss(accent, strokeAlpha);
    ctx.lineWidth = 0.03;
    ctx.beginPath();
    ctx.ellipse(0, 0.14, 0.4, 0.15, 0, 0, Math.PI * 2);
    ctx.stroke();
  }

  private drawBase(ctx: CanvasRenderingContext2D, tilt: number, glow: number, pulse: number, accent: number) {
    const ry = 0.4 * tilt;
    const th = 0.07 * Math.max(0, Math.min(1, (1 - tilt) / 0.3));
    if (th > 0.005) {
      ctx.fillStyle = '#050607';
      ctx.beginPath();
      ctx.ellipse(0, th, 0.4, ry, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    const g = ctx.createRadialGradient(-0.1, -0.12, 0.01, -0.1, -0.12, 0.55);
    g.addColorStop(0, '#3C4447');
    g.addColorStop(0.55, '#101314');
    g.addColorStop(1, '#000000');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(0, 0, 0.4, ry, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = argbToCss(accent, 34 * pulse + 70 * glow);
    ctx.lineWidth = 0.11;
    ctx.stroke();

    ctx.strokeStyle = argbToCss(accent, 235 * pulse + 20 * glow);
    ctx.lineWidth = 0.034;
    ctx.stroke();

    ctx.strokeStyle = argbToCss(accent, 120);
    ctx.lineWidth = 0.012;
    ctx.beginPath();
    ctx.ellipse(0, 0, 0.31, 0.31 * tilt, 0, 0, Math.PI * 2);
    ctx.stroke();
  }

  private drawStem(ctx: CanvasRenderingContext2D, white: boolean, h: number, accent: number) {
    const g = ctx.createLinearGradient(-0.23, 0, 0.23, 0);
    if (white) {
      g.addColorStop(0, '#5E676A');
      g.addColorStop(0.38, '#F4F7F7');
      g.addColorStop(0.72, '#9AA4A7');
      g.addColorStop(1, '#4A5255');
    } else {
      g.addColorStop(0, '#050606');
      g.addColorStop(0.38, '#424B4F');
      g.addColorStop(0.72, '#111415');
      g.addColorStop(1, '#000000');
    }
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(-0.23, 0);
    ctx.lineTo(0.23, 0);
    ctx.quadraticCurveTo(0.15, -h * 0.5, 0.12, -h);
    ctx.lineTo(-0.12, -h);
    ctx.quadraticCurveTo(-0.15, -h * 0.5, -0.23, 0);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = white ? '#161A1C' : argbToCss(accent, 200);
    ctx.lineWidth = 0.014;
    ctx.stroke();
  }

  private headGradient(ctx: CanvasRenderingContext2D, white: boolean): CanvasGradient {
    const g = ctx.createRadialGradient(-0.09, -0.11, 0.01, -0.09, -0.11, 0.52);
    if (white) {
      g.addColorStop(0, '#FFFFFF');
      g.addColorStop(0.32, '#D6DCDE');
      g.addColorStop(0.72, '#8D989B');
      g.addColorStop(1, '#40484B');
    } else {
      g.addColorStop(0, '#737D82');
      g.addColorStop(0.3, '#2A3033');
      g.addColorStop(0.72, '#0B0D0E');
      g.addColorStop(1, '#000000');
    }
    return g;
  }

  private drawHead(
    ctx: CanvasRenderingContext2D,
    kind: PieceKind,
    white: boolean,
    pulse: number,
    glow: number,
    accent: number
  ) {
    ctx.fillStyle = this.headGradient(ctx, white);
    ctx.strokeStyle = white ? '#161A1C' : argbToCss(accent, 200);
    ctx.lineWidth = 0.014;
    ctx.beginPath();
    const r = kind === 'P' ? 0.27 : 0.26;
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = argbToCss(accent, 180 + 70 * pulse + 20 * glow);
    ctx.lineWidth = 0.03;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.65, 0, Math.PI * 2);
    ctx.stroke();
  }

  drawTransformedAvatar(
    ctx: CanvasRenderingContext2D,
    kind: PieceKind,
    _white: boolean,
    cx: number,
    cy: number,
    size: number,
    tilt: number,
    lift: number,
    formPhase: number,
    strikePhase: number,
    time: number,
    accentColor: number,
    rotAngle = 0,
    variant = 0
  ) {
    if (formPhase <= 0.01 || size <= 1) return;
    const fp = Ease.clamp01(formPhase);
    const sp = Ease.clamp01(strikePhase);
    const bright = lerpColor(accentColor, 0xffffffff, 0.65);
    const altCol = variant === 1 ? 0xff00e5ff : variant === 2 ? 0xffffbe3b : accentColor;
    const hot = 0xffff4d5e;
    const pulse = 0.85 + 0.15 * Math.sin(time * 18);

    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(size, size);
    ctx.translate(0, -lift);
    if (rotAngle !== 0) {
      ctx.translate(0, -0.26);
      ctx.rotate(rotAngle);
      ctx.translate(0, 0.26);
    }
    ctx.globalCompositeOperation = 'lighter';

    // Distinct Ground Awakening Seal per piece type
    ctx.save();
    ctx.translate(0, 0.14 + lift * 0.18);
    const gr = (0.54 + 0.18 * fp) * (kind === 'Q' || kind === 'K' ? 1.15 : 1);
    const gry = gr * Math.max(0.36, tilt * 0.45);
    ctx.strokeStyle = argbToCss(altCol, 205 * fp * pulse);
    ctx.lineWidth = 0.03;
    const sides = kind === 'R' ? 4 : kind === 'B' ? 3 : kind === 'Q' ? 6 : kind === 'K' ? 8 : 5;
    const sealRot = time * (kind === 'P' ? 7 : kind === 'N' ? -5.5 : 3.6);
    ctx.beginPath();
    for (let i = 0; i < sides; i++) {
      const a = sealRot + (i * Math.PI * 2) / sides;
      const x = Math.cos(a) * gr * 1.1;
      const y = Math.sin(a) * gry * 1.1;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.stroke();
    ctx.strokeStyle = argbToCss(bright, 210 * fp);
    ctx.lineWidth = 0.018;
    ctx.beginPath();
    ctx.ellipse(0, 0, gr * 0.86, gry * 0.86, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // Central transformation aura core
    const coreY = -0.34;
    const coreGrad = ctx.createRadialGradient(0, coreY, 0.02, 0, coreY, 0.78 * (0.6 + 0.4 * fp));
    coreGrad.addColorStop(0, argbToCss(0xffffffff, 200 * fp));
    coreGrad.addColorStop(0.35, argbToCss(altCol, 150 * fp));
    coreGrad.addColorStop(1, argbToCss(accentColor, 0));
    ctx.fillStyle = coreGrad;
    ctx.beginPath();
    ctx.arc(0, coreY, 0.78 * (0.6 + 0.4 * fp), 0, Math.PI * 2);
    ctx.fill();

    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    if (kind === 'P') {
      // Cyber-Blade Striker: twin swept energy blades + speed-ring + crossing plasma katana
      const spread = 0.55 + 0.52 * fp;
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(side * 0.12, -0.3);
        ctx.lineTo(side * (0.72 * spread), -0.82 * spread);
        ctx.lineTo(side * (0.44 * spread), -0.2);
        ctx.closePath();
        ctx.fillStyle = argbToCss(altCol, 145 * fp);
        ctx.fill();
        ctx.lineWidth = 0.028;
        ctx.strokeStyle = argbToCss(bright, 240 * fp);
        ctx.stroke();
      }
      // Speed halo ring
      ctx.strokeStyle = argbToCss(altCol, 185 * fp);
      ctx.lineWidth = 0.026;
      ctx.beginPath();
      ctx.ellipse(0, -0.32, 0.58 * fp, 0.2 * fp, Math.sin(time * 9) * 0.25, 0, Math.PI * 2);
      ctx.stroke();
      // Dual plasma katanas sweeping across on dash strike
      const bladeLen = 0.56 + 0.52 * sp;
      for (const side of [-1, 1]) {
        ctx.lineWidth = 0.06;
        ctx.strokeStyle = argbToCss(sp > 0.1 ? hot : altCol, 200 * fp);
        ctx.beginPath();
        ctx.moveTo(side * 0.34, -0.56);
        ctx.lineTo(-side * bladeLen * 0.42, -0.02 + bladeLen * 0.34);
        ctx.stroke();
        ctx.lineWidth = 0.022;
        ctx.strokeStyle = argbToCss(0xffffffff, 250 * fp);
        ctx.stroke();
      }
    } else if (kind === 'N') {
      // Sky-Lancer Pegasus: wide articulated cyber-wings + wind vortex rings + piercing meteor lance
      const wingSpan = 0.68 + 0.48 * fp;
      const flap = Math.sin(time * 16) * 0.09 * fp;
      for (const side of [-1, 1]) {
        for (let f = 0; f < 3; f++) {
          const tipX = side * (1.02 - f * 0.16) * wingSpan;
          const tipY = (-0.86 + f * 0.24 + flap) * wingSpan;
          ctx.beginPath();
          ctx.moveTo(side * 0.12, -0.36);
          ctx.quadraticCurveTo(side * 0.58 * wingSpan, tipY - 0.18, tipX, tipY);
          ctx.lineTo(side * (0.45 - f * 0.08), -0.18 + f * 0.08);
          ctx.closePath();
          ctx.fillStyle = argbToCss(f === 0 ? bright : altCol, (135 - f * 24) * fp);
          ctx.fill();
          ctx.lineWidth = 0.022;
          ctx.strokeStyle = argbToCss(0xffffffff, (225 - f * 40) * fp);
          ctx.stroke();
        }
      }
      // Spiral wind-vortex rings while diving
      if (sp > 0.05) {
        for (let w = 0; w < 2; w++) {
          ctx.strokeStyle = argbToCss(w === 0 ? 0xffffffff : altCol, 210 * sp);
          ctx.lineWidth = 0.032;
          ctx.beginPath();
          ctx.ellipse(0, -0.12 + w * 0.22, 0.46 - w * 0.12, 0.15, 0, 0, Math.PI * 2);
          ctx.stroke();
        }
      }
      const lY = -0.92 + 0.6 * sp;
      ctx.beginPath();
      ctx.moveTo(0, lY);
      ctx.lineTo(-0.09, lY + 0.4);
      ctx.lineTo(0, lY + 0.82);
      ctx.lineTo(0.09, lY + 0.4);
      ctx.closePath();
      ctx.fillStyle = argbToCss(0xffffffff, 240 * fp);
      ctx.fill();
    } else if (kind === 'B') {
      // Orbital Seraph Prism: twin counter-rotating halos + 6 floating prism crystals + orbital flare
      const haloR = 0.54 * fp;
      ctx.lineWidth = 0.036;
      ctx.strokeStyle = argbToCss(bright, 235 * fp);
      ctx.beginPath();
      ctx.arc(0, -0.5, haloR, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = argbToCss(altCol, 180 * fp);
      ctx.lineWidth = 0.022;
      ctx.beginPath();
      ctx.ellipse(0, -0.48, haloR * 1.32, haloR * 0.46, Math.sin(time * 3) * 0.35, 0, Math.PI * 2);
      ctx.stroke();

      const crystalCount = variant === 2 ? 6 : 4;
      for (let i = 0; i < crystalCount; i++) {
        const a = time * 4.8 + (i * Math.PI * 2) / crystalCount;
        const px = Math.cos(a) * haloR * 1.2;
        const py = -0.45 + Math.sin(a) * haloR * 0.72;
        ctx.beginPath();
        ctx.moveTo(px, py - 0.15);
        ctx.lineTo(px + 0.085, py);
        ctx.lineTo(px, py + 0.15);
        ctx.lineTo(px - 0.085, py);
        ctx.closePath();
        ctx.fillStyle = argbToCss(i % 2 === 0 ? 0xffffffff : altCol, 235 * fp);
        ctx.fill();
      }
    } else if (kind === 'R') {
      // Siege Bastion Titan: fortress shield pauldrons + twin siege cannon barrels + colossal war-hammer
      const widen = 0.5 + 0.54 * fp;
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(side * 0.16, -0.58);
        ctx.lineTo(side * 0.72 * widen, -0.7);
        ctx.lineTo(side * 0.82 * widen, -0.16);
        ctx.lineTo(side * 0.28, -0.06);
        ctx.closePath();
        ctx.fillStyle = argbToCss(altCol, 150 * fp);
        ctx.fill();
        ctx.lineWidth = 0.032;
        ctx.strokeStyle = argbToCss(0xffffffff, 235 * fp);
        ctx.stroke();
        // Shoulder cannon vents
        ctx.fillStyle = argbToCss(sp > 0.2 ? hot : 0xffffffff, 220 * fp);
        ctx.beginPath();
        ctx.arc(side * 0.58 * widen, -0.42, 0.06, 0, Math.PI * 2);
        ctx.fill();
      }
      const hAng = (variant === 1 ? 1 : -1) * (-0.95 + sp * 1.95);
      ctx.save();
      ctx.translate(0, -0.35);
      ctx.rotate(hAng);
      ctx.lineWidth = 0.048;
      ctx.strokeStyle = argbToCss(bright, 235 * fp);
      ctx.beginPath();
      ctx.moveTo(0, 0.15);
      ctx.lineTo(0, -0.74);
      ctx.stroke();
      ctx.fillStyle = argbToCss(sp > 0.2 ? hot : altCol, 230 * fp);
      ctx.strokeStyle = argbToCss(0xffffffff, 245 * fp);
      ctx.lineWidth = 0.025;
      ctx.beginPath();
      ctx.roundRect(-0.29, -0.92, 0.58, 0.24, 0.04);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    } else if (kind === 'Q') {
      // Valkyrie Empress: 6-wing seraph array + rotating star crown + orbiting star blades
      const span = 0.62 + 0.54 * fp;
      for (const side of [-1, 1]) {
        for (let w = 0; w < 3; w++) {
          const ang = (-0.98 + w * 0.45) * side;
          const len = (1.06 - w * 0.14) * span;
          const wx = Math.sin(ang) * len;
          const wy = -0.38 - Math.cos(ang) * len * 0.8;
          ctx.beginPath();
          ctx.moveTo(side * 0.1, -0.34);
          ctx.quadraticCurveTo(wx * 0.55, wy - 0.22, wx, wy);
          ctx.quadraticCurveTo(wx * 0.5, -0.15, side * 0.12, -0.2);
          ctx.closePath();
          ctx.fillStyle = argbToCss(w === 0 ? bright : altCol, (140 - w * 22) * fp);
          ctx.fill();
          ctx.lineWidth = 0.022;
          ctx.strokeStyle = argbToCss(0xffffffff, (235 - w * 35) * fp);
          ctx.stroke();
        }
      }
      const sr = 0.6 * fp;
      const rot = time * 3.6;
      ctx.strokeStyle = argbToCss(0xffffffff, 230 * fp);
      ctx.lineWidth = 0.026;
      for (let tri = 0; tri < 2; tri++) {
        ctx.beginPath();
        for (let i = 0; i < 3; i++) {
          const a = rot + (tri * Math.PI) / 3 + (i * Math.PI * 2) / 3;
          const px = Math.cos(a) * sr;
          const py = -0.52 + Math.sin(a) * sr;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.stroke();
      }
      // Orbiting starlight nodes
      for (let i = 0; i < 4; i++) {
        const a = -rot * 1.4 + (i * Math.PI) / 2;
        const ox = Math.cos(a) * 0.78 * fp;
        const oy = -0.45 + Math.sin(a) * 0.42 * fp;
        ctx.fillStyle = argbToCss(i % 2 === 0 ? 0xffffffff : hot, 230 * fp);
        ctx.beginPath();
        ctx.arc(ox, oy, 0.05, 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      // Awakened Sovereign (King): grand royal wings + lightning crown halo + Judgment Greatsword
      const span = 0.68 + 0.5 * fp;
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(side * 0.12, -0.36);
        ctx.lineTo(side * 1.02 * span, -0.96 * span);
        ctx.lineTo(side * 0.78 * span, -0.24);
        ctx.lineTo(side * 0.36 * span, -0.08);
        ctx.closePath();
        ctx.fillStyle = argbToCss(altCol, 155 * fp);
        ctx.fill();
        ctx.lineWidth = 0.032;
        ctx.strokeStyle = argbToCss(0xffffffff, 245 * fp);
        ctx.stroke();
      }
      // Royal octagonal halo behind crown
      ctx.strokeStyle = argbToCss(bright, 210 * fp);
      ctx.lineWidth = 0.024;
      ctx.beginPath();
      ctx.arc(0, -0.54, 0.48 * fp, 0, Math.PI * 2);
      ctx.stroke();

      // Sovereign Judgment Sword raised & slamming down
      const sy = -1.12 + 0.72 * sp;
      ctx.fillStyle = argbToCss(0xffffffff, 245 * fp);
      ctx.strokeStyle = argbToCss(sp > 0.15 ? hot : altCol, 240 * fp);
      ctx.lineWidth = 0.032;
      ctx.beginPath();
      ctx.moveTo(0, sy + 0.98);
      ctx.lineTo(-0.085, sy + 0.26);
      ctx.lineTo(0, sy);
      ctx.lineTo(0.085, sy + 0.26);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.lineWidth = 0.055;
      ctx.strokeStyle = argbToCss(bright, 240 * fp);
      ctx.beginPath();
      ctx.moveTo(-0.25, sy + 0.28);
      ctx.lineTo(0.25, sy + 0.28);
      ctx.stroke();
    }

    ctx.restore();
  }
}

export function getPiecePreviewUrl(skinId: number, white: boolean, kind: PieceKind): string {
  const id = Math.max(0, Math.min(9, Math.round(skinId) || 0));
  if (id === 0) {
    return `/assets/pieces/${white ? 'gold' : 'black'}_${kind}.png`;
  }
  const skin = pieceSkinOf(id);
  return `/assets/pieces/sets/${skin.key}/${white ? 'white' : 'black'}_${kind}.webp`;
}

export class SciFiDecor {
  private bgCanvas: HTMLCanvasElement | null = null;
  private staticBgCanvas: HTMLCanvasElement | null = null;
  private staticBgAccent = -1;
  private bgW = 0;
  private bgH = 0;

  build(w: number, h: number) {
    if (w <= 0 || h <= 0) return;
    if (this.bgW === w && this.bgH === h && this.bgCanvas) return;
    this.bgW = w;
    this.bgH = h;
    this.staticBgCanvas = null;
    this.staticBgAccent = -1;
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');
    if (!ctx) return;

    // Deep atmospheric dark-fantasy / celestial sky gradient
    const sky = ctx.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, '#070914');
    sky.addColorStop(0.45, '#090D18');
    sky.addColorStop(0.85, '#06070D');
    sky.addColorStop(1, '#030408');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);

    // Subtle cosmic nebula clouds (deep indigo & warm amber dusk)
    const neb1 = ctx.createRadialGradient(w * 0.24, h * 0.22, 0, w * 0.24, h * 0.22, Math.max(w, h) * 0.58);
    neb1.addColorStop(0, 'rgba(62, 74, 145, 0.18)');
    neb1.addColorStop(0.55, 'rgba(30, 38, 86, 0.08)');
    neb1.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = neb1;
    ctx.fillRect(0, 0, w, h);

    const neb2 = ctx.createRadialGradient(w * 0.78, h * 0.72, 0, w * 0.78, h * 0.72, Math.max(w, h) * 0.52);
    neb2.addColorStop(0, 'rgba(130, 88, 38, 0.14)');
    neb2.addColorStop(0.55, 'rgba(58, 38, 22, 0.06)');
    neb2.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = neb2;
    ctx.fillRect(0, 0, w, h);

    // Subtle celestial starfield pinpoints
    const starCount = Math.min(120, Math.max(45, Math.round((w * h) / 14000)));
    for (let i = 0; i < starCount; i++) {
      const sx = (((i * 73 + 19) * 97) % 1000) / 1000 * w;
      const sy = (((i * 41 + 31) * 89) % 1000) / 1000 * h;
      const sr = (i % 7 === 0 ? 1.55 : i % 3 === 0 ? 1.05 : 0.68);
      const sa = (i % 5 === 0 ? 0.55 : 0.25);
      ctx.fillStyle = i % 4 === 0 ? `rgba(255, 226, 165, ${sa})` : `rgba(205, 224, 255, ${sa})`;
      ctx.beginPath();
      ctx.arc(sx, sy, sr, 0, Math.PI * 2);
      ctx.fill();
    }

    // Subtle stone/void floor reflection mist beneath board plane
    const floorMist = ctx.createRadialGradient(w * 0.5, h * 0.6, 0, w * 0.5, h * 0.6, Math.max(w, h) * 0.62);
    floorMist.addColorStop(0, 'rgba(22, 26, 40, 0.35)');
    floorMist.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = floorMist;
    ctx.fillRect(0, 0, w, h);

    const vig = ctx.createRadialGradient(w / 2, h / 2, Math.max(w, h) * 0.16, w / 2, h / 2, Math.max(w, h) * 0.82);
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(0.55, 'rgba(2,3,8,0.22)');
    vig.addColorStop(1, 'rgba(0,0,0,0.88)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, w, h);

    this.bgCanvas = c;
  }

  private ensureStaticBackdrop(w: number, h: number, accent: number): HTMLCanvasElement | null {
    if (!this.bgCanvas || this.bgW !== w || this.bgH !== h) {
      this.build(w, h);
    }
    if (!this.bgCanvas) return null;
    if (this.staticBgCanvas && this.staticBgAccent === accent) {
      return this.staticBgCanvas;
    }

    const sc = this.staticBgCanvas ?? document.createElement('canvas');
    if (sc.width !== w || sc.height !== h) {
      sc.width = w;
      sc.height = h;
    }
    const sctx = sc.getContext('2d');
    if (!sctx) return this.bgCanvas;

    sctx.clearRect(0, 0, w, h);
    sctx.drawImage(this.bgCanvas, 0, 0, w, h);

    // Static overhead theme spotlight & subtle cosmic astrolabe arcs baked once per theme/size
    const spot = sctx.createRadialGradient(w * 0.5, h * 0.36, 0, w * 0.5, h * 0.45, Math.max(w, h) * 0.64);
    spot.addColorStop(0, argbToCss(accent, 40));
    spot.addColorStop(0.45, argbToCss(lerpColor(accent, 0xff2b3c70, 0.45), 21));
    spot.addColorStop(1, argbToCss(accent, 0));
    sctx.fillStyle = spot;
    sctx.fillRect(0, 0, w, h);

    const minDim = Math.min(w, h);
    const warmGold = lerpColor(accent, 0xffffe6a8, 0.42);
    sctx.save();
    sctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 2; i++) {
      const rad = minDim * (0.41 + i * 0.13);
      sctx.strokeStyle = argbToCss(i === 0 ? warmGold : accent, 14);
      sctx.lineWidth = 1.0 + i * 0.3;
      sctx.beginPath();
      sctx.ellipse(w * 0.5, h * 0.5, rad, rad * 0.84, 0, 0.35 + i * 0.9, 0.35 + i * 0.9 + Math.PI * 0.68);
      sctx.stroke();
      sctx.beginPath();
      sctx.ellipse(w * 0.5, h * 0.5, rad, rad * 0.84, 0, 0.35 + i * 0.9 + Math.PI, 0.35 + i * 0.9 + Math.PI * 1.68);
      sctx.stroke();
    }
    sctx.restore();

    this.staticBgCanvas = sc;
    this.staticBgAccent = accent;
    return sc;
  }

  drawBackground(ctx: CanvasRenderingContext2D, w: number, h: number, accent: number, t: number, animated = true) {
    if (!animated) {
      const cached = this.ensureStaticBackdrop(w, h, accent);
      if (cached) {
        ctx.drawImage(cached, 0, 0, w, h);
      } else {
        ctx.fillStyle = '#05070E';
        ctx.fillRect(0, 0, w, h);
      }
      return;
    }

    if (this.bgCanvas) {
      ctx.drawImage(this.bgCanvas, 0, 0, w, h);
    } else {
      ctx.fillStyle = '#05070E';
      ctx.fillRect(0, 0, w, h);
    }

    // Overhead celestial spotlight & warm-gold / theme ambient lighting bloom
    const pulse = 0.86 + 0.14 * Math.sin(t * 1.2);
    const spot = ctx.createRadialGradient(w * 0.5, h * 0.36, 0, w * 0.5, h * 0.45, Math.max(w, h) * 0.64);
    spot.addColorStop(0, argbToCss(accent, 42 * pulse));
    spot.addColorStop(0.45, argbToCss(lerpColor(accent, 0xff2b3c70, 0.45), 22 * pulse));
    spot.addColorStop(1, argbToCss(accent, 0));
    ctx.fillStyle = spot;
    ctx.fillRect(0, 0, w, h);
  }

  private octagon(
    ctx: CanvasRenderingContext2D,
    proj: (r: number, c: number) => Pt,
    m: number,
    k: number,
    offsetY = 0
  ) {
    const xs = [-m + k, 8 + m - k, 8 + m, 8 + m, 8 + m - k, -m + k, -m, -m];
    const ys = [-m, -m, -m + k, 8 + m - k, 8 + m, 8 + m, 8 + m - k, -m + k];
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const q = proj(ys[i], xs[i]);
      if (i === 0) ctx.moveTo(q.x, q.y + offsetY);
      else ctx.lineTo(q.x, q.y + offsetY);
    }
    ctx.closePath();
  }

  private goldInlayLine(
    ctx: CanvasRenderingContext2D,
    a: Pt,
    b: Pt,
    w: number,
    goldHi: string,
    goldMid: string,
    glowArgb: number,
    k: number
  ) {
    ctx.save();
    ctx.lineCap = 'round';
    ctx.strokeStyle = argbToCss(glowArgb, 48 * k);
    ctx.lineWidth = w * 2.4;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();

    const lg = ctx.createLinearGradient(a.x, a.y, b.x, b.y);
    lg.addColorStop(0, goldMid);
    lg.addColorStop(0.5, goldHi);
    lg.addColorStop(1, goldMid);
    ctx.strokeStyle = lg;
    ctx.globalAlpha = Math.max(0.25, Math.min(1, k));
    ctx.lineWidth = w;
    ctx.stroke();
    ctx.restore();
  }

  drawFrame(
    ctx: CanvasRenderingContext2D,
    proj: (r: number, c: number) => Pt,
    unit: number,
    accent: number,
    t: number,
    tiltMix: number,
    bottomActive: boolean,
    topActive: boolean,
    theme: BoardThemeDef = BOARD_THEMES[0]
  ) {
    const breathe = 0.88 + 0.12 * Math.sin(t * 2.1);
    const goldColor = lerpColor(0xffe6ba53, accent, 0.35);
    const goldBright = lerpColor(goldColor, 0xffffffff, 0.58);
    const goldDark = lerpColor(goldColor, 0xff2b1e06, 0.52);
    const goldHiCss = argbToCss(goldBright);
    const goldMidCss = argbToCss(goldColor);

    const m = 1.02;
    const cornerCut = 0.92;

    // 1. Soft grounded contact shadow beneath the 3D luxury slab
    if (tiltMix > 0.01) {
      const shOff = unit * 0.62 * tiltMix;
      ctx.save();
      this.octagon(ctx, proj, m + 0.14, cornerCut + 0.1, shOff);
      ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
      ctx.fill();
      this.octagon(ctx, proj, m + 0.04, cornerCut + 0.04, shOff * 0.82);
      ctx.fillStyle = 'rgba(0, 0, 0, 0.72)';
      ctx.fill();
      ctx.restore();

      // 2. Extruded 3D plinth depth slab with miter facets & gold lower lip molding
      const depth = unit * 0.46 * tiltMix;
      const xs = [-m + cornerCut, 8 + m - cornerCut, 8 + m, 8 + m, 8 + m - cornerCut, -m + cornerCut, -m, -m];
      const ys = [-m, -m, -m + cornerCut, 8 + m - cornerCut, 8 + m, 8 + m, 8 + m - cornerCut, -m + cornerCut];
      const topPts = xs.map((x, i) => proj(ys[i], x));
      const botPts = topPts.map((p) => ({ x: p.x, y: p.y + depth }));

      // Front-facing slab sides (indices 2..6 cover bottom-right, bottom, bottom-left, side bevels)
      for (let i = 2; i < 7; i++) {
        const j = (i + 1) % 8;
        ctx.beginPath();
        ctx.moveTo(topPts[i].x, topPts[i].y);
        ctx.lineTo(topPts[j].x, topPts[j].y);
        ctx.lineTo(botPts[j].x, botPts[j].y);
        ctx.lineTo(botPts[i].x, botPts[i].y);
        ctx.closePath();
        const sideGrad = ctx.createLinearGradient(topPts[i].x, topPts[i].y, botPts[i].x, botPts[i].y);
        const isFront = i === 4;
        sideGrad.addColorStop(0, isFront ? '#1D2230' : '#121620');
        sideGrad.addColorStop(0.55, isFront ? '#0E111A' : '#080A10');
        sideGrad.addColorStop(1, '#040508');
        ctx.fillStyle = sideGrad;
        ctx.fill();

        ctx.strokeStyle = 'rgba(0,0,0,0.65)';
        ctx.lineWidth = Math.max(1, unit * 0.018);
        ctx.stroke();
      }

      // Brushed 24k gold trim fillet along the bottom lip of the 3D slab
      ctx.save();
      ctx.beginPath();
      for (let i = 2; i <= 7; i++) {
        const p = botPts[i % 8];
        if (i === 2) ctx.moveTo(p.x, p.y);
        else ctx.lineTo(p.x, p.y);
      }
      ctx.strokeStyle = argbToCss(goldColor, 175);
      ctx.lineWidth = Math.max(1.2, unit * 0.042);
      ctx.lineJoin = 'round';
      ctx.stroke();
      ctx.restore();
    }

    // 3. Top Luxury Marble / Obsidian Bezel Plate
    const tl = proj(-1.05, -1.05);
    const br = proj(9.05, 9.05);
    this.octagon(ctx, proj, m, cornerCut);
    const plateGrad = ctx.createLinearGradient(tl.x, tl.y, br.x, br.y);
    plateGrad.addColorStop(0, theme.frameTop);
    plateGrad.addColorStop(0.35, theme.frameMid);
    plateGrad.addColorStop(0.68, theme.frameTop);
    plateGrad.addColorStop(1, theme.frameBot);
    ctx.fillStyle = plateGrad;
    ctx.fill();

    // Subtle luxury marble sheen across the bezel plate
    const bezelSheen = ctx.createLinearGradient(tl.x, tl.y, br.x, br.y);
    bezelSheen.addColorStop(0, 'rgba(255, 245, 220, 0.11)');
    bezelSheen.addColorStop(0.45, 'rgba(255, 255, 255, 0)');
    bezelSheen.addColorStop(1, 'rgba(0, 0, 0, 0.28)');
    ctx.fillStyle = bezelSheen;
    ctx.fill();

    // Outer 24k Gold Bevel Rim
    ctx.strokeStyle = argbToCss(goldDark, 220);
    ctx.lineWidth = unit * 0.065;
    ctx.stroke();
    ctx.strokeStyle = argbToCss(goldColor, 235);
    ctx.lineWidth = unit * 0.028;
    ctx.stroke();

    // Inner recessed gold border seam
    this.octagon(ctx, proj, 0.78, 0.72);
    ctx.strokeStyle = 'rgba(0,0,0,0.85)';
    ctx.lineWidth = unit * 0.065;
    ctx.stroke();
    ctx.strokeStyle = argbToCss(goldColor, 130);
    ctx.lineWidth = unit * 0.018;
    ctx.stroke();

    // Ornate brushed-gold corner trim inlays
    const o = 0.84;
    const cw = unit * 0.09;
    this.goldInlayLine(ctx, proj(-o, 0.18), proj(-o, 1.05), cw, goldHiCss, goldMidCss, goldColor, breathe);
    this.goldInlayLine(ctx, proj(-o, 6.95), proj(-o, 7.82), cw, goldHiCss, goldMidCss, goldColor, breathe);
    this.goldInlayLine(ctx, proj(8 + o, 0.18), proj(8 + o, 1.05), cw, goldHiCss, goldMidCss, goldColor, breathe);
    this.goldInlayLine(ctx, proj(8 + o, 6.95), proj(8 + o, 7.82), cw, goldHiCss, goldMidCss, goldColor, breathe);

    // Top/Bottom active turn gold crest bars
    const bw = unit * 0.11;
    const kt = topActive ? 1.1 * breathe : 0.38;
    const kb = bottomActive ? 1.1 * breathe : 0.38;
    this.goldInlayLine(ctx, proj(-0.85, 2.3), proj(-0.85, 5.7), bw, goldHiCss, goldMidCss, accent, kt);
    this.goldInlayLine(ctx, proj(8.85, 2.3), proj(8.85, 5.7), bw, goldHiCss, goldMidCss, accent, kb);

    // Traveling warm gold gleam along active turn bar
    const railSweep = Math.sin(t * 2.2) * 0.5 + 0.5;
    const activeRailR = topActive ? -0.85 : bottomActive ? 8.85 : null;
    if (activeRailR !== null) {
      const pulsePt = proj(activeRailR, 2.4 + railSweep * 3.2);
      ctx.fillStyle = argbToCss(goldColor, 95);
      ctx.beginPath();
      ctx.arc(pulsePt.x, pulsePt.y, unit * 0.14, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = argbToCss(goldBright, 240);
      ctx.beginPath();
      ctx.arc(pulsePt.x, pulsePt.y, unit * 0.052, 0, Math.PI * 2);
      ctx.fill();
    }

    // Gold diamond filigree rivets on inner bezel corners
    const cornerPts = [proj(-0.46, -0.46), proj(-0.46, 8.46), proj(8.46, -0.46), proj(8.46, 8.46)];
    for (let i = 0; i < cornerPts.length; i++) {
      const np = cornerPts[i];
      const nodePulse = 0.72 + 0.28 * Math.sin(t * 2.2 + i * 1.4);
      const r = unit * 0.075;
      ctx.fillStyle = argbToCss(goldColor, 185 * nodePulse);
      ctx.beginPath();
      ctx.moveTo(np.x, np.y - r);
      ctx.lineTo(np.x + r, np.y);
      ctx.lineTo(np.x, np.y + r);
      ctx.lineTo(np.x - r, np.y);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = argbToCss(goldBright, 220 * nodePulse);
      ctx.beginPath();
      ctx.arc(np.x, np.y, unit * 0.025, 0, Math.PI * 2);
      ctx.fill();
    }

    // Inner Recessed Gold Fillet surrounding the 8x8 marble playing surface
    const innerM = 0.21;
    const a = proj(-innerM, -innerM);
    const b = proj(-innerM, 8 + innerM);
    const d = proj(8 + innerM, 8 + innerM);
    const e = proj(8 + innerM, -innerM);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.lineTo(d.x, d.y);
    ctx.lineTo(e.x, e.y);
    ctx.closePath();
    ctx.fillStyle = '#05060A';
    ctx.fill();
    ctx.strokeStyle = argbToCss(goldDark, 180);
    ctx.lineWidth = unit * 0.085;
    ctx.stroke();
    ctx.strokeStyle = argbToCss(goldColor, 225);
    ctx.lineWidth = unit * 0.028;
    ctx.stroke();

    // Fine gold engraved coordinate tick markers
    ctx.strokeStyle = argbToCss(goldColor, 72);
    ctx.lineWidth = unit * 0.014;
    ctx.beginPath();
    for (let i = 0; i <= 16; i++) {
      const s = -0.15 + i * 0.51875;
      const t0 = proj(-0.18, s);
      const t1 = proj(-0.06, s);
      ctx.moveTo(t0.x, t0.y);
      ctx.lineTo(t1.x, t1.y);
      const u0 = proj(8.18, s);
      const u1 = proj(8.06, s);
      ctx.moveTo(u0.x, u0.y);
      ctx.lineTo(u1.x, u1.y);
      const l0 = proj(s, -0.18);
      const l1 = proj(s, -0.06);
      ctx.moveTo(l0.x, l0.y);
      ctx.lineTo(l1.x, l1.y);
      const r0 = proj(s, 8.18);
      const r1 = proj(s, 8.06);
      ctx.moveTo(r0.x, r0.y);
      ctx.lineTo(r1.x, r1.y);
    }
    ctx.stroke();
  }
}

export const LogoArt = {
  draw(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    r: number,
    accent: number,
    t: number,
    p: number
  ) {
    const core = lerpColor(accent, 0xffffffff, 0.75);
    const breathe = 0.85 + 0.15 * Math.sin(t * 2.2);

    // halo
    const haloA = 90 * Ease.clamp01(p * 1.5) * breathe;
    const haloGrad = ctx.createRadialGradient(cx, cy, 0, cx, cy, r * 1.75);
    haloGrad.addColorStop(0, argbToCss(accent, haloA));
    haloGrad.addColorStop(1, argbToCss(accent, 0));
    ctx.fillStyle = haloGrad;
    ctx.beginPath();
    ctx.arc(cx, cy, r * 1.75, 0, Math.PI * 2);
    ctx.fill();

    // hex vertices
    const pts: Pt[] = [];
    for (let i = 0; i < 6; i++) {
      const a = ((-90 + 60 * i) * PIF) / 180;
      pts.push({ x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) });
    }

    // plate
    const plateA = Ease.clamp01((p - 0.35) / 0.4);
    if (plateA > 0) {
      const a = Math.round(255 * plateA);
      const pg = ctx.createLinearGradient(cx, cy - r, cx, cy + r);
      pg.addColorStop(0, argbToCss(withAlpha(0xff222b2e, a)));
      pg.addColorStop(1, argbToCss(withAlpha(0xff050708, a)));
      ctx.fillStyle = pg;
      ctx.beginPath();
      pts.forEach((pt, idx) => (idx === 0 ? ctx.moveTo(pt.x, pt.y) : ctx.lineTo(pt.x, pt.y)));
      ctx.closePath();
      ctx.fill();
    }

    // progressive outline
    const frac = Ease.clamp01(p / 0.6);
    if (frac > 0) {
      const totalEdges = 6;
      const prog = frac * totalEdges;
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 0; i < totalEdges; i++) {
        const edgeFrac = Math.max(0, Math.min(1, prog - i));
        if (edgeFrac <= 0) break;
        const p0 = pts[i];
        const p1 = pts[(i + 1) % 6];
        ctx.lineTo(p0.x + (p1.x - p0.x) * edgeFrac, p0.y + (p1.y - p0.y) * edgeFrac);
      }
      if (frac >= 0.999) ctx.closePath();

      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = argbToCss(accent, 42 * breathe);
      ctx.lineWidth = r * 0.16;
      ctx.stroke();

      ctx.strokeStyle = argbToCss(accent, 130);
      ctx.lineWidth = r * 0.075;
      ctx.stroke();

      ctx.strokeStyle = argbToCss(core, 255);
      ctx.lineWidth = r * 0.028;
      ctx.stroke();
    }

    // inner hairline hexagon
    if (plateA > 0) {
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = ((-90 + 60 * i) * PIF) / 180;
        const x = cx + r * 0.84 * Math.cos(a);
        const y = cy + r * 0.84 * Math.sin(a);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.strokeStyle = argbToCss(accent, 110 * plateA);
      ctx.lineWidth = r * 0.014;
      ctx.stroke();
    }

    // rotating scan arcs
    const ringA = Ease.clamp01((p - 0.5) / 0.4);
    if (ringA > 0) {
      const rr = r * 1.17;
      const deg = (t * 140 * Math.PI) / 180;
      ctx.lineWidth = r * 0.03;
      ctx.strokeStyle = argbToCss(accent, 200 * ringA);
      ctx.beginPath();
      ctx.arc(cx, cy, rr, deg, deg + (70 * Math.PI) / 180);
      ctx.stroke();

      ctx.strokeStyle = argbToCss(accent, 110 * ringA);
      ctx.beginPath();
      ctx.arc(cx, cy, rr, deg + Math.PI, deg + Math.PI + (34 * Math.PI) / 180);
      ctx.stroke();
    }

    // crown
    const cp = Ease.clamp01((p - 0.4) / 0.5);
    if (cp > 0) {
      const a = Math.round(255 * Ease.clamp01(cp * 2));
      const s = r * 0.8 * Ease.outBack(cp);
      const ox = cx;
      const oy = cy + r * 0.05;

      const cg = ctx.createLinearGradient(ox, oy - 0.4 * s, ox, oy + 0.5 * s);
      cg.addColorStop(0, argbToCss(0xffffffff, a));
      cg.addColorStop(0.45, argbToCss(0xffb9c4c7, a));
      cg.addColorStop(0.75, argbToCss(0xff59666a, a));
      cg.addColorStop(1, argbToCss(0xffdde5e7, a));

      ctx.fillStyle = cg;
      ctx.beginPath();
      ctx.moveTo(ox - 0.46 * s, oy + 0.3 * s);
      ctx.lineTo(ox - 0.52 * s, oy - 0.22 * s);
      ctx.lineTo(ox - 0.26 * s, oy);
      ctx.lineTo(ox, oy - 0.36 * s);
      ctx.lineTo(ox + 0.26 * s, oy);
      ctx.lineTo(ox + 0.52 * s, oy - 0.22 * s);
      ctx.lineTo(ox + 0.46 * s, oy + 0.3 * s);
      ctx.closePath();

      // base bar
      ctx.roundRect(ox - 0.48 * s, oy + 0.36 * s, 0.96 * s, 0.14 * s, 0.04 * s);
      ctx.fill();

      ctx.strokeStyle = argbToCss(accent, a);
      ctx.lineWidth = Math.max(1, s * 0.035);
      ctx.stroke();

      // glowing orbs on the three peaks
      const px = [-0.52, 0, 0.52];
      const py = [-0.27, -0.41, -0.27];
      for (let i = 0; i < 3; i++) {
        const orbX = ox + px[i] * s;
        const orbY = oy + py[i] * s;
        ctx.fillStyle = argbToCss(accent, 90 * cp * breathe);
        ctx.beginPath();
        ctx.arc(orbX, orbY, s * 0.14, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = argbToCss(core, a);
        ctx.beginPath();
        ctx.arc(orbX, orbY, s * 0.055, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  },
};

export type PartnerMarkKind = 'TUM' | 'CLAUDE' | 'AISTUDIO' | 'GITHUB';

export const PartnerMarks = {
  draw(ctx: CanvasRenderingContext2D, mark: PartnerMarkKind, cx: number, cy: number, radius: number) {
    if (mark === 'TUM') {
      const tum = PieceBitmaps.getTum();
      if (!tum) return;
      const scale = Math.min((radius * 3.2) / tum.width, (radius * 1.42) / tum.height);
      const w = tum.width * scale;
      const h = tum.height * scale;
      ctx.drawImage(tum, cx - w / 2, cy - h / 2, w, h);
    } else if (mark === 'CLAUDE') {
      ctx.fillStyle = '#F1846E';
      for (let i = 0; i < 12; i++) {
        const a = ((-90 + i * 30) * PIF) / 180;
        const ux = Math.cos(a);
        const uy = Math.sin(a);
        const px = -uy;
        const py = ux;
        const inner = radius * 0.19;
        const outer = radius * (i % 2 === 0 ? 0.98 : 0.78);
        const half = radius * (i % 2 === 0 ? 0.095 : 0.082);
        ctx.beginPath();
        ctx.moveTo(cx + ux * inner + px * half, cy + uy * inner + py * half);
        ctx.quadraticCurveTo(
          cx + ux * (outer * 0.72) + px * (half * 0.62),
          cy + uy * (outer * 0.72) + py * (half * 0.62),
          cx + ux * outer,
          cy + uy * outer
        );
        ctx.quadraticCurveTo(
          cx + ux * (outer * 0.72) - px * (half * 0.62),
          cy + uy * (outer * 0.72) - py * (half * 0.62),
          cx + ux * inner - px * half,
          cy + uy * inner - py * half
        );
        ctx.closePath();
        ctx.fill();
      }
      ctx.beginPath();
      ctx.arc(cx, cy, radius * 0.15, 0, Math.PI * 2);
      ctx.fill();
    } else if (mark === 'AISTUDIO') {
      const g = ctx.createLinearGradient(cx - radius * 0.85, cy - radius * 0.85, cx + radius * 0.85, cy + radius * 0.85);
      g.addColorStop(0, '#4285F4');
      g.addColorStop(0.55, '#60A5FA');
      g.addColorStop(1, '#A8C7FA');
      ctx.fillStyle = g;
      const r = radius * 0.88;
      const c = radius * 0.2;
      ctx.beginPath();
      ctx.moveTo(cx, cy - r);
      ctx.quadraticCurveTo(cx + c, cy - c, cx + r, cy);
      ctx.quadraticCurveTo(cx + c, cy + c, cx, cy + r);
      ctx.quadraticCurveTo(cx - c, cy + c, cx - r, cy);
      ctx.quadraticCurveTo(cx - c, cy - c, cx, cy - r);
      ctx.closePath();
      ctx.fill();
    } else if (mark === 'GITHUB') {
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.moveTo(cx - radius * 0.49, cy - radius * 0.02);
      ctx.lineTo(cx - radius * 0.6, cy - radius * 0.6);
      ctx.lineTo(cx - radius * 0.18, cy - radius * 0.39);
      ctx.quadraticCurveTo(cx, cy - radius * 0.49, cx + radius * 0.18, cy - radius * 0.39);
      ctx.lineTo(cx + radius * 0.6, cy - radius * 0.6);
      ctx.lineTo(cx + radius * 0.49, cy - radius * 0.02);
      ctx.quadraticCurveTo(cx + radius * 0.62, cy + radius * 0.48, cx + radius * 0.22, cy + radius * 0.62);
      ctx.lineTo(cx + radius * 0.17, cy + radius * 0.34);
      ctx.quadraticCurveTo(cx, cy + radius * 0.4, cx - radius * 0.17, cy + radius * 0.34);
      ctx.lineTo(cx - radius * 0.22, cy + radius * 0.62);
      ctx.quadraticCurveTo(cx - radius * 0.62, cy + radius * 0.48, cx - radius * 0.49, cy - radius * 0.02);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#080C0D';
      ctx.beginPath();
      ctx.ellipse(cx - radius * 0.18, cy - radius * 0.09, radius * 0.06, radius * 0.07, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(cx + radius * 0.18, cy - radius * 0.09, radius * 0.06, radius * 0.07, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  },
};
