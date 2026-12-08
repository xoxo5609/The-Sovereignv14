import { Bluetooth, Loader2, LogOut, RefreshCw, Save, Settings } from 'lucide-react';
import { argbToCss } from '../engine/prefs';
import { withAlpha } from '../engine/fx';
import { OnlineSessionSnapshot } from '../net/session';

interface OnlineDisconnectOverlayProps {
  accent: number;
  snap: OnlineSessionSnapshot;
  onReconnect: () => void;
  onOpenBluetoothSettings: () => void;
  onOpenAppSettings: () => void;
  onOpenGameSettings: () => void;
  onSaveAndExit: () => void;
  onLeaveAndDelete: () => void;
}

export function OnlineDisconnectOverlay({
  accent,
  snap,
  onReconnect,
  onOpenBluetoothSettings,
  onOpenAppSettings,
  onOpenGameSettings,
  onSaveAndExit,
  onLeaveAndDelete,
}: OnlineDisconnectOverlayProps) {
  const accentCss = argbToCss(accent);

  if (snap.countdownSec > 0 && snap.phase === 'ACTIVE') {
    return (
      <div className="fixed inset-x-0 top-20 z-40 flex justify-center pointer-events-none px-4">
        <div
          className="rounded-[14px] border px-4 py-2.5 bg-[#070B10]/95 backdrop-blur-md shadow-2xl text-center"
          style={{ borderColor: accentCss }}
        >
          <div className="text-[13.5px] font-black text-white">
            เชื่อมต่อกลับสำเร็จ — กำลังเริ่มต่อใน <span style={{ color: accentCss }}>{snap.countdownSec}</span>…
          </div>
        </div>
      </div>
    );
  }

  if (snap.phase !== 'PAUSED_DISCONNECTED') return null;

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
      <div
        className="w-full max-w-[390px] rounded-[20px] border p-5 space-y-4 shadow-2xl"
        style={{
          background: 'linear-gradient(180deg, #161F22 0%, #080B0E 100%)',
          borderColor: argbToCss(withAlpha(accent, 150)),
        }}
      >
        <div className="flex items-center gap-3">
          {!snap.peerLeft && <Loader2 className="w-6 h-6 animate-spin text-amber-400 shrink-0" />}
          <div>
            <h3 className="text-[18px] font-black text-white">
              {snap.peerLeft ? 'เพื่อนออกจากเกมแล้ว' : 'การเชื่อมต่อหลุด'}
            </h3>
            <p className="text-[12.5px] text-[#B6C3C7] mt-0.5">
              {snap.error ||
                snap.notice ||
                'หยุดเวลาและบันทึกกระดานไว้อัตโนมัติ กำลังรอเพื่อนเชื่อมต่อกลับมา…'}
            </p>
          </div>
        </div>

        <div className="space-y-2">
          {!snap.peerLeft && (
            <button
              type="button"
              onClick={onReconnect}
              style={{
                background: `linear-gradient(180deg, ${accentCss} 0%, ${argbToCss(withAlpha(accent, 190))} 100%)`,
                color: '#070B0C',
              }}
              className="w-full h-[44px] rounded-[12px] font-black text-[14.5px] flex items-center justify-center gap-2 cursor-pointer active:scale-[0.98]"
            >
              <RefreshCw className="w-4 h-4" />
              <span>เชื่อมต่อใหม่ทันที</span>
            </button>
          )}

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={onOpenBluetoothSettings}
              className="h-[40px] rounded-[11px] border border-white/15 bg-white/[0.05] text-[12px] font-bold text-[#E6EEF0] flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Bluetooth className="w-3.5 h-3.5 text-sky-400" />
              <span>ตั้งค่าบลูทูธ</span>
            </button>
            <button
              type="button"
              onClick={onOpenAppSettings}
              className="h-[40px] rounded-[11px] border border-white/15 bg-white/[0.05] text-[12px] font-bold text-[#E6EEF0] flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Settings className="w-3.5 h-3.5 text-amber-300" />
              <span>ตั้งค่าแอพ</span>
            </button>
          </div>

          <button
            type="button"
            onClick={onOpenGameSettings}
            className="w-full h-[40px] rounded-[11px] border border-white/15 bg-white/[0.05] text-[12.5px] font-bold text-white flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Settings className="w-3.5 h-3.5" style={{ color: accentCss }} />
            <span>เปิดหน้าตั้งค่าเกม (ยังคงค้างเกมนี้ไว้)</span>
          </button>
        </div>

        <div className="pt-2 border-t border-white/10 grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={onSaveAndExit}
            className="h-[42px] rounded-[11px] border border-emerald-400/40 bg-emerald-950/35 text-[12.5px] font-bold text-emerald-200 flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" />
            <span>บันทึกแล้วกลับเมนู</span>
          </button>

          <button
            type="button"
            onClick={onLeaveAndDelete}
            className="h-[42px] rounded-[11px] border border-red-400/45 bg-red-950/35 text-[12.5px] font-bold text-red-200 flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>ออกจากห้อง</span>
          </button>
        </div>
      </div>
    </div>
  );
}
