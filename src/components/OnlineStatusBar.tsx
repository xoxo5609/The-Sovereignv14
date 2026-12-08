import { Bluetooth, SlidersHorizontal, WifiOff } from 'lucide-react';
import { argbToCss } from '../engine/prefs';
import { withAlpha } from '../engine/fx';
import { OnlineSessionSnapshot } from '../net/session';

interface OnlineStatusBarProps {
  accent: number;
  snap: OnlineSessionSnapshot;
  localWhite: boolean;
  onOpenMenu: () => void;
}

export function OnlineStatusBar({ accent, snap, localWhite, onOpenMenu }: OnlineStatusBarProps) {
  const accentCss = argbToCss(accent);
  const paused = snap.phase === 'PAUSED_DISCONNECTED';
  const hosting = snap.phase === 'HOSTING';
  const signalText =
    snap.bandwidth === 'high'
      ? 'สัญญาณดีมาก'
      : snap.bandwidth === 'medium'
        ? 'สัญญาณปานกลาง'
        : snap.bandwidth === 'low'
          ? 'สัญญาณอ่อน'
          : 'กำลังเชื่อมต่อ';

  return (
    <div className="w-full max-w-[780px] mx-auto px-2 pt-1 flex flex-col gap-1">
      <div
        className="rounded-[10px] border px-2.5 py-1 flex items-center justify-between gap-2 bg-[#080C12]/90 backdrop-blur-sm"
        style={{
          borderColor: paused || hosting ? 'rgba(245, 158, 11, 0.7)' : argbToCss(withAlpha(accent, 110)),
        }}
      >
        <div className="flex items-center gap-2 min-w-0">
          {paused ? (
            <WifiOff className="w-3.5 h-3.5 text-amber-400 shrink-0 animate-pulse" />
          ) : (
            <Bluetooth className="w-3.5 h-3.5 shrink-0" style={{ color: accentCss }} />
          )}
          <span className="text-[11.5px] font-bold text-[#ECF2F4] truncate">
            {paused
              ? `การเชื่อมต่อหลุด (${snap.peerName || 'เพื่อน'})`
              : hosting
                ? `ห้องยังเปิดรออยู่ (#${snap.roomTag})`
                : `เชื่อมต่อแล้ว: ${snap.peerName || 'เพื่อน'}`}
          </span>
          {!hosting && <span className="hidden sm:inline text-[11px] text-[#8FA0A6]">• {signalText}</span>}
          <span
            className="text-[11px] font-bold px-1.5 py-0.5 rounded-[5px] bg-white/[0.06]"
            style={{ color: accentCss }}
          >
            คุณ: {localWhite ? 'ขาว' : 'ดำ'}
          </span>
        </div>

        <button
          type="button"
          onClick={onOpenMenu}
          className="px-2.5 h-[26px] rounded-[7px] border border-white/15 bg-white/[0.05] hover:bg-white/[0.1] text-[11px] font-bold text-white flex items-center gap-1 shrink-0 cursor-pointer"
        >
          <SlidersHorizontal className="w-3 h-3" style={{ color: accentCss }} />
          <span>เมนูออนไลน์</span>
        </button>
      </div>

      {snap.notice && !paused && (
        <div className="rounded-[8px] border border-emerald-400/35 bg-emerald-950/50 px-2.5 py-1 text-[11.5px] font-semibold text-emerald-100 text-center">
          {snap.notice}
        </div>
      )}
    </div>
  );
}
