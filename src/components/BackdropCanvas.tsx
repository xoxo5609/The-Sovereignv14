import { useEffect, useRef } from 'react';
import { PIF, withAlpha } from '../engine/fx';
import { argbToCss } from '../engine/prefs';

interface Dot {
  x: number;
  y: number;
  speed: number;
  r: number;
  a: number;
  phase: number;
  whiteTint: boolean;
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
    let hexNodes: { x: number; y: number; phase: number }[] = [];
    let lastT = 0;
    let rafId = 0;

    const rebuildBase = (w: number, h: number) => {
      if (w <= 0 || h <= 0) return;
      const b = document.createElement('canvas');
      b.width = w;
      b.height = h;
      const bc = b.getContext('2d');
      if (!bc) return;

      const grad = bc.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, '#0D1314');
      grad.addColorStop(0.5, '#020303');
      grad.addColorStop(1, '#0A0E0F');
      bc.fillStyle = grad;
      bc.fillRect(0, 0, w, h);

      const rad = w / 6.5;
      const cw = Math.sqrt(3) * rad;
      bc.strokeStyle = 'rgba(255,255,255,0.086)';
      bc.lineWidth = Math.max(1, w * 0.003);
      const rows = Math.floor(h / (1.5 * rad)) + 2;
      const cols = Math.floor(w / cw) + 2;

      const nodes: { x: number; y: number; phase: number }[] = [];
      for (let i = -1; i <= rows; i++) {
        for (let j = -1; j <= cols; j++) {
          const cx = j * cw + (i & 1 ? cw / 2 : 0);
          const cy = i * 1.5 * rad;
          bc.beginPath();
          for (let k = 0; k < 6; k++) {
            const a = ((-90 + 60 * k) * PIF) / 180;
            const x = cx + rad * Math.cos(a);
            const y = cy + rad * Math.sin(a);
            if (k === 0) bc.moveTo(x, y);
            else bc.lineTo(x, y);
          }
          bc.closePath();
          bc.stroke();
          if ((i + j) % 2 === 0 && cx >= 0 && cx <= w && cy >= 0 && cy <= h) {
            nodes.push({ x: cx, y: cy, phase: (i * 0.7 + j * 1.1) % (Math.PI * 2) });
          }
        }
      }

      baseCanvas = b;
      hexNodes = nodes;
      dots = [];
      for (let i = 0; i < 48; i++) {
        dots.push({
          x: Math.random() * w,
          y: Math.random() * h,
          speed: 0.015 + Math.random() * 0.055,
          r: w * (0.0022 + Math.random() * 0.0042),
          a: 55 + Math.floor(Math.random() * 140),
          phase: Math.random() * Math.PI * 2,
          whiteTint: i % 4 === 0,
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
          ctx.fillStyle = '#020303';
          ctx.fillRect(0, 0, w, h);
        }

        const glowA = 48 + 18 * Math.sin(t * 1.6);
        const rg = ctx.createRadialGradient(w / 2, h * 0.3, 0, w / 2, h * 0.3, Math.max(w, h) * 0.65);
        rg.addColorStop(0, argbToCss(withAlpha(acc, glowA)));
        rg.addColorStop(1, argbToCss(withAlpha(acc, 0)));
        ctx.fillStyle = rg;
        ctx.fillRect(0, 0, w, h);

        // Pulsing hex lattice nodes
        const nodeRad = Math.max(2, w * 0.0045);
        for (const n of hexNodes) {
          const pulse = Math.max(0, Math.sin(t * 1.5 + n.phase));
          if (pulse < 0.2) continue;
          ctx.fillStyle = argbToCss(withAlpha(acc, pulse * 65));
          ctx.beginPath();
          ctx.arc(n.x, n.y, nodeRad * (0.8 + 0.7 * pulse), 0, Math.PI * 2);
          ctx.fill();
        }

        // Scanning energy wave
        const sy = ((t % 6.5) / 6.5) * (h * 1.3) - h * 0.15;
        const bh = h * 0.14;
        const sg = ctx.createLinearGradient(0, sy - bh, 0, sy + bh);
        sg.addColorStop(0, argbToCss(withAlpha(acc, 0)));
        sg.addColorStop(0.5, argbToCss(withAlpha(acc, 34)));
        sg.addColorStop(1, argbToCss(withAlpha(acc, 0)));
        ctx.fillStyle = sg;
        ctx.fillRect(0, sy - bh, w, bh * 2);

        // Floating energy motes
        for (const d of dots) {
          d.y -= d.speed * h * dt;
          if (d.y < -12) {
            d.y = h + 12;
            d.x = Math.random() * w;
          }
          const shimmer = 0.65 + 0.35 * Math.sin(t * 2.8 + d.phase);
          const col = d.whiteTint ? 0xffffffff : acc;
          ctx.fillStyle = argbToCss(withAlpha(col, d.a * shimmer * 0.3));
          ctx.beginPath();
          ctx.arc(d.x, d.y, d.r * 2.2, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = argbToCss(withAlpha(col, d.a * shimmer));
          ctx.beginPath();
          ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      if (running) {
        rafId = requestAnimationFrame(render);
      }
    };

    if (running) {
      rafId = requestAnimationFrame(render);
    }

    return () => {
      cancelAnimationFrame(rafId);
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
