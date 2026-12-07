import { useEffect, useState } from 'react';
import { reasonOf } from '../engine/history';
import { withAlpha } from '../engine/fx';
import { argbToCss } from '../engine/prefs';
import { GameResult } from '../types/game';
import { NeonButton } from './MainMenu';

export function GameOverModal({
  accent,
  result,
  onAgain,
  onMenu,
  onReport,
}: {
  accent: number;
  result: GameResult;
  onAgain: () => void;
  onMenu: () => void;
  onReport?: () => void;
}) {
  const [toppled, setToppled] = useState(false);
  const loser = result.loserWhite;
  const [reason, ref] = reasonOf(result);

  useEffect(() => {
    if (loser === null) return;
    const t = setTimeout(() => setToppled(true), 450);
    return () => clearTimeout(t);
  }, [loser]);

  const glyph = loser === true ? '♔' : loser === false ? '♚' : '♔ ♚';
  const headline = loser === true ? 'ฝ่ายขาวแพ้' : loser === false ? 'ฝ่ายดำแพ้' : 'เสมอ';
  const rotDeg = loser === true ? -78 : loser === false ? 78 : 0;

  return (
    <div className="fixed inset-0 z-40 bg-[#020303]/80 backdrop-blur-md flex items-center justify-center p-5 animate-[fadeIn_0.2s_ease-out]">
      <div
        className="w-full max-w-[360px] rounded-[20px] p-5 border-[1.5px] shadow-2xl flex flex-col items-center animate-[modalPop_0.25s_ease-out]"
        style={{
          background: 'linear-gradient(180deg, rgba(26,35,38,0.97) 0%, rgba(6,9,9,0.99) 100%)',
          borderColor: argbToCss(accent),
          boxShadow: `0 24px 60px rgba(0,0,0,0.8), 0 0 32px ${argbToCss(withAlpha(accent, 55))}`,
        }}
      >
        <div
          className="font-display text-[24px] font-black tracking-[0.18em] text-white text-center"
          style={{ textShadow: `0 0 14px ${argbToCss(accent)}` }}
        >
          GAME OVER
        </div>

        <div
          className="text-[60px] leading-none pt-2 pb-1 select-none transition-transform duration-500 origin-bottom"
          style={{
            color: argbToCss(accent),
            textShadow: `0 0 22px ${argbToCss(withAlpha(accent, 210))}`,
            transform: toppled ? `rotate(${rotDeg}deg)` : 'rotate(0deg)',
          }}
        >
          {glyph}
        </div>

        <div
          className="text-[28px] font-bold text-white text-center"
          style={{ textShadow: `0 0 10px ${argbToCss(accent)}` }}
        >
          {headline}
        </div>

        <div className="w-full h-px my-3.5" style={{ backgroundColor: argbToCss(withAlpha(accent, 90)) }} />

        <div className="w-full text-left">
          <div className="text-[11px] font-bold tracking-[0.10em]" style={{ color: argbToCss(accent) }}>
            เหตุผล
          </div>
          <div className="text-[15px] font-bold text-white mt-0.5 mb-2.5">{reason}</div>

          <div className="text-[11px] font-bold tracking-[0.10em]" style={{ color: argbToCss(accent) }}>
            อ้างอิงกติกา
          </div>
          <div className="text-[12px] text-[#B9C4C7] mt-0.5 mb-4 leading-relaxed">{ref}</div>
        </div>

        <div className="w-full flex flex-col gap-2">
          <NeonButton label="เล่นอีกครั้ง (สลับสี)" accent={accent} primary onClick={onAgain} />
          {onReport && (
            <NeonButton label="ดูรายงานหลังเกม" accent={accent} onClick={onReport} className="!h-[46px]" />
          )}
          <NeonButton label="กลับเมนูหลัก" accent={accent} onClick={onMenu} className="!h-[46px]" />
        </div>
      </div>
    </div>
  );
}
