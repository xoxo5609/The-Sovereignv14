import { useEffect, useRef } from 'react';
import { LogoArt, PartnerMarkKind, PartnerMarks, PieceBitmaps } from '../engine/art';

export function PartnerMarkCanvas({
  mark,
  width,
  height,
}: {
  mark: PartnerMarkKind;
  width: number;
  height: number;
}) {
  const ref = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    PieceBitmaps.preload();
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);

    let rafId = 0;
    const draw = () => {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);
      const radius = Math.min(width, height) * 0.34;
      PartnerMarks.draw(ctx, mark, width / 2, height / 2, radius);
      if (mark === 'TUM' && !PieceBitmaps.getTum()) {
        rafId = requestAnimationFrame(draw);
      }
    };
    draw();
    return () => cancelAnimationFrame(rafId);
  }, [mark, width, height]);

  return <canvas ref={ref} style={{ width, height }} className="shrink-0" />;
}

export function LogoCanvas({ accent, height = 170 }: { accent: number; height?: number }) {
  const ref = useRef<HTMLCanvasElement | null>(null);
  const accentRef = useRef(accent);
  accentRef.current = accent;

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const logoImg = new Image();
    let logoReady = false;
    logoImg.onload = () => {
      logoReady = true;
    };
    logoImg.src = '/assets/aistudio/file_00000000cb408211b3d2cc9a32d58c56_20ce4e63.png';

    let rafId = 0;
    const render = (now: number) => {
      const parent = canvas.parentElement;
      const cssW = parent ? parent.clientWidth : 300;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.round(cssW * dpr);
      const h = Math.round(height * dpr);
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, cssW, height);
      const cx = cssW / 2;
      const cy = height / 2;

      if (logoReady && logoImg.naturalWidth > 0) {
        const size = Math.min(cssW * 0.72, height * 0.84);
        const pulse = 0.82 + 0.18 * Math.sin(now / 420);
        ctx.save();
        const halo = ctx.createRadialGradient(cx, cy, size * 0.14, cx, cy, size * 0.76);
        halo.addColorStop(0, `rgba(168, 85, 247, ${(0.42 * pulse).toFixed(3)})`);
        halo.addColorStop(0.55, `rgba(56, 189, 248, ${(0.22 * pulse).toFixed(3)})`);
        halo.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = halo;
        ctx.beginPath();
        ctx.arc(cx, cy, size * 0.76, 0, Math.PI * 2);
        ctx.fill();

        const x0 = cx - size / 2;
        const y0 = cy - size / 2;
        ctx.beginPath();
        ctx.roundRect(x0, y0, size, size, size * 0.22);
        ctx.clip();
        ctx.drawImage(logoImg, x0, y0, size, size);
        ctx.restore();
      } else {
        const r = Math.min(cssW, height) * 0.36;
        LogoArt.draw(ctx, cx, cy, r, accentRef.current, now / 1000, 1);
      }
      rafId = requestAnimationFrame(render);
    };
    rafId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(rafId);
  }, [height]);

  return <canvas ref={ref} style={{ width: '100%', height }} className="block" />;
}
