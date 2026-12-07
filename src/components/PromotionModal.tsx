import { useEffect, useRef, useState } from 'react';
import { PieceArt } from '../engine/art';
import { withAlpha } from '../engine/fx';
import { argbToCss, pieceAccent } from '../engine/prefs';
import { Sfx, SfxId } from '../engine/sfx';
import { PieceKind } from '../types/game';

function PiecePickCanvas({
  kind,
  white,
  accent,
}: {
  kind: PieceKind;
  white: boolean;
  accent: number;
}) {
  const ref = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const art = new PieceArt();
    let rafId = 0;

    const render = (now: number) => {
      const box = canvas.parentElement;
      const cssSize = box ? Math.min(box.clientWidth, 78) : 68;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const pw = Math.round(cssSize * dpr);
      const ph = Math.round(cssSize * dpr);
      if (canvas.width !== pw || canvas.height !== ph) {
        canvas.width = pw;
        canvas.height = ph;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, cssSize, cssSize);
      const size = cssSize * 0.86;
      art.draw(
        ctx,
        kind,
        white,
        cssSize / 2,
        cssSize / 2 + size * 0.3,
        size,
        1,
        0,
        1,
        0,
        now / 1000,
        accent
      );
      rafId = requestAnimationFrame(render);
    };
    rafId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(rafId);
  }, [kind, white, accent]);

  return <canvas ref={ref} className="w-[68px] h-[68px] mx-auto block" />;
}

const PROMO_OPTIONS: { kind: PieceKind; name: string }[] = [
  { kind: 'Q', name: 'ควีน' },
  { kind: 'R', name: 'เรือ' },
  { kind: 'B', name: 'บิชอป' },
  { kind: 'N', name: 'ม้า' },
];

export function PromotionModal({
  accent,
  white,
  onPick,
}: {
  accent: number;
  white: boolean;
  onPick: (kind: PieceKind) => void;
}) {
  const [picked, setPicked] = useState(false);
  const pieceAcc = pieceAccent(white);

  return (
    <div className="fixed inset-0 z-50 bg-[#020303]/75 backdrop-blur-md flex items-center justify-center p-3 animate-[fadeIn_0.16s_ease-out]">
      <div
        className="w-full max-w-[400px] rounded-[20px] p-4.5 border-[1.5px] shadow-2xl animate-[modalPop_0.2s_ease-out]"
        style={{
          background: 'linear-gradient(180deg, rgba(26,35,38,0.97) 0%, rgba(6,9,9,0.99) 100%)',
          borderColor: argbToCss(accent),
          boxShadow: `0 24px 60px rgba(0,0,0,0.8), 0 0 28px ${argbToCss(withAlpha(accent, 45))}`,
        }}
      >
        <h2
          className="text-[18px] font-black text-center text-white"
          style={{ textShadow: `0 0 12px ${argbToCss(accent)}` }}
        >
          เบี้ยเดินถึงขอบฝั่งตรงข้าม!
        </h2>
        <p className="text-[13px] text-[#B9C4C7] text-center mt-1 mb-3.5">
          เลือกตัวที่จะเลื่อนขั้นเป็น
        </p>

        <div className="grid grid-cols-4 gap-2">
          {PROMO_OPTIONS.map((opt) => (
            <button
              key={opt.kind}
              type="button"
              onClick={() => {
                if (picked) return;
                setPicked(true);
                Sfx.play(SfxId.CLICK);
                onPick(opt.kind);
              }}
              style={{
                background: 'linear-gradient(180deg, #20292B 0%, #0A0E0F 100%)',
                borderColor: argbToCss(withAlpha(accent, 150)),
              }}
              className="rounded-[12px] border py-2 px-1 flex flex-col items-center transition-all hover:brightness-125 active:scale-[0.95] cursor-pointer"
            >
              <PiecePickCanvas kind={opt.kind} white={white} accent={pieceAcc} />
              <span className="text-[13px] font-bold text-white mt-0.5">{opt.name}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
