import { useState } from 'react';
import { lerpColor, withAlpha } from '../engine/fx';
import { argbToCss } from '../engine/prefs';
import { Sfx, SfxId } from '../engine/sfx';
import { NeonButton } from './MainMenu';

const LEVELS = [
  { name: 'ง่าย', desc: 'เดินสุ่ม ชอบกินหมากเมื่อมีโอกาส', bars: 1 },
  { name: 'กลาง', desc: 'คิดล่วงหน้า 2 ตา เล่นสู้ได้พอดี', bars: 2 },
  { name: 'ยาก', desc: 'คิดล่วงหน้า 3–4 ตา ใช้เวลาคิดนานกว่า', bars: 3 },
];

export function BotSetupModal({
  accent,
  initialLevel,
  initialSide,
  onStart,
  onCancel,
}: {
  accent: number;
  initialLevel: number;
  initialSide: number;
  onStart: (level: number, side: number) => void;
  onCancel: () => void;
}) {
  const [level, setLevel] = useState(Math.max(0, Math.min(2, initialLevel)));
  const [side, setSide] = useState(Math.max(0, Math.min(2, initialSide)));

  return (
    <div
      className="fixed inset-0 z-40 bg-[#020303]/80 backdrop-blur-md flex items-center justify-center p-3 overflow-y-auto animate-[fadeIn_0.18s_ease-out]"
      onClick={onCancel}
    >
      <div
        className="w-full max-w-[390px] rounded-[20px] p-5 border-[1.5px] shadow-2xl animate-[modalPop_0.22s_ease-out]"
        style={{
          background: 'linear-gradient(180deg, rgba(26,35,38,0.97) 0%, rgba(6,9,9,0.99) 100%)',
          borderColor: argbToCss(accent),
          boxShadow: `0 24px 60px rgba(0,0,0,0.75), 0 0 28px ${argbToCss(withAlpha(accent, 45))}`,
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <h2
          className="text-[22px] font-black tracking-[0.06em] text-center text-white"
          style={{ textShadow: `0 0 14px ${argbToCss(accent)}` }}
        >
          เล่นกับบอท (AI)
        </h2>

        <div className="h-px my-3" style={{ backgroundColor: argbToCss(withAlpha(accent, 90)) }} />

        <div className="text-[11px] font-bold tracking-[0.10em]" style={{ color: argbToCss(accent) }}>
          ระดับความยาก
        </div>

        <div className="flex flex-col gap-2 mt-2">
          {LEVELS.map((lv, i) => {
            const on = i === level;
            return (
              <button
                key={lv.name}
                type="button"
                onClick={() => {
                  Sfx.play(SfxId.CLICK);
                  setLevel(i);
                }}
                style={
                  on
                    ? {
                        background: `linear-gradient(180deg, ${argbToCss(withAlpha(accent, 60))} 0%, ${argbToCss(withAlpha(accent, 25))} 100%)`,
                        borderColor: argbToCss(accent),
                        borderWidth: '1.5px',
                      }
                    : {
                        background: 'linear-gradient(180deg, #20292B 0%, #0A0E0F 100%)',
                        borderColor: argbToCss(withAlpha(accent, 70)),
                        borderWidth: '1px',
                      }
                }
                className="w-full min-h-[62px] rounded-[12px] px-4 py-2.5 flex items-center justify-between text-left transition-all hover:brightness-110 active:scale-[0.98] cursor-pointer"
              >
                <div className="pr-2.5">
                  <div className="text-[16px] font-bold text-white">{lv.name}</div>
                  <div className="text-[12px] text-[#98A4A6] mt-0.5">{lv.desc}</div>
                </div>
                <div className="flex items-end gap-[3px] shrink-0">
                  {[0, 1, 2].map((b) => {
                    const filled = b < lv.bars;
                    return (
                      <div
                        key={b}
                        className="w-[6px] rounded-[2px]"
                        style={{
                          height: `${10 + b * 5}px`,
                          backgroundColor: filled
                            ? on
                              ? argbToCss(accent)
                              : '#7A878B'
                            : '#2A3134',
                        }}
                      />
                    );
                  })}
                </div>
              </button>
            );
          })}
        </div>

        <div className="text-[11px] font-bold tracking-[0.10em] mt-4" style={{ color: argbToCss(accent) }}>
          เลือกฝั่งที่เล่น
        </div>

        <div className="grid grid-cols-3 gap-1.5 mt-2">
          {['ขาว (เดินก่อน)', 'ดำ', 'สุ่ม'].map((name, i) => {
            const on = i === side;
            return (
              <button
                key={name}
                type="button"
                onClick={() => {
                  Sfx.play(SfxId.CLICK);
                  setSide(i);
                }}
                style={
                  on
                    ? {
                        background: `linear-gradient(180deg, ${argbToCss(accent)} 0%, ${argbToCss(lerpColor(accent, 0xff000000, 0.4))} 100%)`,
                        borderColor: argbToCss(lerpColor(accent, 0xffffffff, 0.5)),
                        color: '#0A0E0F',
                      }
                    : {
                        background: 'linear-gradient(180deg, #20292B 0%, #0A0E0F 100%)',
                        borderColor: argbToCss(withAlpha(accent, 90)),
                        color: '#FFFFFF',
                      }
                }
                className="h-[44px] rounded-[10px] border text-[13px] font-bold transition-all hover:brightness-110 active:scale-[0.97] cursor-pointer whitespace-nowrap px-1"
              >
                {name}
              </button>
            );
          })}
        </div>

        <div className="flex flex-col gap-2 mt-5">
          <NeonButton label="เริ่มเกม" accent={accent} primary onClick={() => onStart(level, side)} />
          <NeonButton label="ยกเลิก" accent={accent} onClick={onCancel} className="!h-[46px]" />
        </div>
      </div>
    </div>
  );
}
