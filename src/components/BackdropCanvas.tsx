import { useEffect, useRef } from 'react';
import { withAlpha } from '../engine/fx';
import { argbToCss } from '../engine/prefs';

interface Dot {
  x: number;
  y: number;
  speed: number;
  drift: number;
  r: number;
  a: number;
  phase: number;
  warm: boolean;
}

interface Star {
  x: number;
  y: number;
  r: number;
  a: number;
  phase: number;
}

export function BackdropCanvas({ accent, running }: { accent: number; running: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const accentRef = useRef(accent);
  accentRef.current = accent;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let baseCanvas: HTMLCanvasElement | null = null;
    let dots: Dot[] = [];
    let stars: Star[] = [];
    let lastT = 0;
    let rafId = 0;

    const rebuildBase = (w: number, h: number) => {
      if (w <= 0 || h <= 0) return;
      const b = document.createElement('canvas');
      b.width = w;
      b.height = h;
      const bc = b.getContext('2d');
      if (!bc) return;

      // Deep dark-fantasy celestial midnight gradient
      const grad = bc.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, '#090D1A');
      grad.addColorStop(0.48, '#04060D');
      grad.addColorStop(1, '#080A12');
      bc.fillStyle = grad;
      bc.fillRect(0, 0, w, h);

      // Subtle indigo/amethyst celestial nebula depth
      const neb1 = bc.createRadialGradient(w * 0.18, h * 0.24, 0, w * 0.18, h * 0.24, Math.max(w, h) * 0.55);
      neb1.addColorStop(0, 'rgba(67, 56, 202, 0.14)');
      neb1.addColorStop(1, 'rgba(67, 56, 202, 0)');
      bc.fillStyle = neb1;
      bc.fillRect(0, 0, w, h);

      const neb2 = bc.createRadialGradient(w * 0.84, h * 0.72, 0, w * 0.84, h * 0.72, Math.max(w, h) * 0.5);
      neb2.addColorStop(0, 'rgba(180, 130, 50, 0.08)');
      neb2.addColorStop(1, 'rgba(180, 130, 50, 0)');
      bc.fillStyle = neb2;
      bc.fillRect(0, 0, w, h);

      // Faint celestial astrolabe rings
      const cx = w * 0.5;
      const cy = h * 0.42;
      const minD = Math.min(w, h);
      bc.strokeStyle = 'rgba(255, 232, 180, 0.045)';
      bc.lineWidth = Math.max(1, w * 0.0014);
      for (let i = 0; i < 3; i++) {
        bc.beginPath();
        bc.arc(cx, cy, minD * (0.28 + i * 0.14), 0, Math.PI * 2);
        bc.stroke();
      }

      baseCanvas = b;

      stars = [];
      for (let i = 0; i < 65; i++) {
        stars.push({
          x: Math.random() * w,
          y: Math.random() * h * 0.85,
          r: Math.max(0.7, w * (0.0007 + Math.random() * 0.0012)),
          a: 50 + Math.floor(Math.random() * 145),
          phase: Math.random() * Math.PI * 2,
        });
      }

      dots = [];
      for (let i = 0; i < 52; i++) {
        dots.push({
          x: Math.random() * w,
          y: Math.random() * h,
          speed: 0.008 + Math.random() * 0.022,
          drift: (Math.random() - 0.5) * 0.015,
          r: w * (0.0015 + Math.random() * 0.0028),
          a: 45 + Math.floor(Math.random() * 115),
          phase: Math.random() * Math.PI * 2,
          warm: i % 3 !== 0,
        });
      }
    };

    const resize = () => {
      const parent = canvas.parentElement;
      if (!parent) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.floor(parent.clientWidth * dpr);
      const h = Math.floor(parent.clientHeight * dpr);
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
        rebuildBase(w, h);
      }
    };

    resize();
    window.addEventListener('resize', resize);

    const render = (now: number) => {
      const w = canvas.width;
      const h = canvas.height;
      if (w > 0 && h > 0) {
        const dt = lastT === 0 ? 0.016 : Math.min(0.05, Math.max(0, (now - lastT) / 1000));
        lastT = now;
        const t = now / 1000;
        const acc = accentRef.current;

        if (baseCanvas) {
          ctx.drawImage(baseCanvas, 0, 0);
        } else {
          ctx.fillStyle = '#04060D';
          ctx.fillRect(0, 0, w, h);
        }

        const glowA = 40 + 14 * Math.sin(t * 1.1);
        const rg = ctx.createRadialGradient(w / 2, h * 0.28, 0, w / 2, h * 0.28, Math.max(w, h) * 0.65);
        rg.addColorStop(0, argbToCss(withAlpha(acc, glowA)));
        rg.addColorStop(1, argbToCss(withAlpha(acc, 0)));
        ctx.fillStyle = rg;
        ctx.fillRect(0, 0, w, h);

        // Twinkling celestial starfield
        for (const s of stars) {
          const tw = 0.45 + 0.55 * Math.sin(t * 1.6 + s.phase);
          ctx.fillStyle = `rgba(226, 238, 255, ${((s.a * tw) / 255).toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
          ctx.fill();
        }

        // Slow drifting overhead celestial light shafts
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        for (let i = 0; i < 2; i++) {
          const sway = Math.sin(t * 0.28 + i * 2.1) * w * 0.04;
          const x0 = w * (0.3 + i * 0.35) + sway;
          const x1 = x0 + w * 0.14;
          const bw = Math.min(w, h) * 0.16;
          const sg = ctx.createLinearGradient(x0, 0, x1, h * 0.85);
          sg.addColorStop(0, argbToCss(withAlpha(acc, 18)));
          sg.addColorStop(1, argbToCss(withAlpha(acc, 0)));
          ctx.fillStyle = sg;
          ctx.beginPath();
          ctx.moveTo(x0 - bw * 0.4, 0);
          ctx.lineTo(x0 + bw * 0.4, 0);
          ctx.lineTo(x1 + bw, h * 0.85);
          ctx.lineTo(x1 - bw, h * 0.85);
          ctx.closePath();
          ctx.fill();
        }
        ctx.restore();

        // Slow floating celestial dust motes
        for (const d of dots) {
          d.y -= d.speed * h * dt;
          d.x += Math.sin(t * 0.5 + d.phase) * d.drift * w * dt;
          if (d.y < -12) {
            d.y = h + 12;
            d.x = Math.random() * w;
          }
          const shimmer = 0.6 + 0.4 * Math.sin(t * 2.0 + d.phase);
          const col = d.warm ? acc : 0xffe2eeff;
          ctx.fillStyle = argbToCss(withAlpha(col, d.a * shimmer * 0.28));
          ctx.beginPath();
          ctx.arc(d.x, d.y, d.r * 2.4, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = argbToCss(withAlpha(col, d.a * shimmer));
          ctx.beginPath();
          ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      if (running && !document.hidden) {
        rafId = requestAnimationFrame(render);
      } else {
        rafId = 0;
      }
    };

    const onVisibilityChange = () => {
      if (document.hidden) {
        if (rafId) {
          cancelAnimationFrame(rafId);
          rafId = 0;
        }
      } else if (running && !rafId) {
        lastT = 0;
        rafId = requestAnimationFrame(render);
      }
    };

    document.addEventListener('visibilitychange', onVisibilityChange);
    if (running && !document.hidden) {
      rafId = requestAnimationFrame(render);
    }

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('resize', resize);
    };
  }, [running]);

  return (
    <canvas
      ref={canvasRef}
      className="fixed inset-0 w-full h-full pointer-events-none z-0"
    />
  );
}
