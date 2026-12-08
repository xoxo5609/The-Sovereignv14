import { useState } from 'react';
import {
  ArrowLeftRight,
  Bluetooth,
  Flag,
  Handshake,
  Loader2,
  LogOut,
  RefreshCw,
  Settings,
  SlidersHorizontal,
  Undo2,
  X,
} from 'lucide-react';
import { argbToCss, formatSeconds } from '../engine/prefs';
import { withAlpha } from '../engine/fx';
import { OnlineConfigPayload } from '../net/protocol';
import { IncomingPeerRequest, OnlineSessionSnapshot } from '../net/session';

interface OnlineGameMenuProps {
  accent: number;
  open: boolean;
  snap: OnlineSessionSnapshot;
  canUndo: boolean;
  onClose: () => void;
  onReconnect: () => void;
  onOpenBluetoothSettings: () => void;
  onRequestSwap: () => void;
  onRequestUndo: () => void;
  onOfferDraw: () => void;
  onRequestConfig: (patch: Partial<OnlineConfigPayload>) => void;
  onResign: () => void;
  onOpenGameSettings: () => void;
  onLeave: () => void;
  onRespondIncoming: (ok: boolean) => void;
}

const TIMER_CHOICES = [0, 15, 30, 60, 120, 300, 600] as const;

function describeIncoming(req: IncomingPeerRequest): { title: string; body: string } {
  switch (req.kind) {
    case 'SWAP':
      return {
        title: 'เพื่อนขอสลับฝั่งขาว/ดำ',
        body: 'อีกฝ่ายต้องการสลับสีตัวหมากกับคุณ คุณตกลงหรือไม่?',
      };
    case 'UNDO':
      return {
        title: 'เพื่อนขอย้อนตาเดิน',
        body: 'อีกฝ่ายขอย้อนกลับ 1 ตา คุณตกลงให้ย้อนตาหรือไม่?',
      };
    case 'DRAW':
      return {
        title: 'เพื่อนเสนอเสมอ',
        body: 'อีกฝ่ายขอจบเกมด้วยผลเสมอ คุณตกลงหรือไม่?',
      };
    case 'CONFIG':
      return {
        title: 'เพื่อนขอเปลี่ยนกติกา / เวลา',
        body: req.config
          ? `กติกาใหม่: ${req.config.fide ? 'หมากรุกสากล (FIDE)' : 'กติกาเดิม'} • เวลา: ${req.config.moveSeconds > 0 ? formatSeconds(req.config.moveSeconds) : 'ไม่จำกัด'}`
          : 'อีกฝ่ายขอแก้ไขตั้งค่าเกม',
      };
    case 'REMATCH':
      return {
        title: 'เพื่อนชวนแข่งใหม่ (Rematch)',
        body: 'ต้องการเริ่มเกมใหม่ (สลับสีขาว-ดำอัตโนมัติ) เลยหรือไม่?',
      };
  }
}

export function OnlineGameMenu({
  accent,
  open,
  snap,
  canUndo,
  onClose,
  onReconnect,
  onOpenBluetoothSettings,
  onRequestSwap,
  onRequestUndo,
  onOfferDraw,
  onRequestConfig,
  onResign,
  onOpenGameSettings,
  onLeave,
  onRespondIncoming,
}: OnlineGameMenuProps) {
  const accentCss = argbToCss(accent);
  const [configEditOpen, setConfigEditOpen] = useState(false);
  const [draftFide, setDraftFide] = useState(snap.config.fide);
  const [draftSec, setDraftSec] = useState(snap.config.moveSeconds);

  return (
    <>
      {/* Incoming peer request prompt (always shown immediately even when menu is closed) */}
      {snap.incomingRequest && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
          <div
            className="w-full max-w-[360px] rounded-[18px] border p-5 space-y-4 shadow-2xl"
            style={{
              background: 'linear-gradient(180deg, #182226 0%, #090D10 100%)',
              borderColor: accentCss,
            }}
          >
            <h3 className="text-[17px] font-black text-white">
              {describeIncoming(snap.incomingRequest).title}
            </h3>
            <p className="text-[13px] text-[#C8D4D8] leading-relaxed">
              {describeIncoming(snap.incomingRequest).body}
            </p>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => onRespondIncoming(false)}
                className="h-[44px] rounded-[11px] border border-red-400/50 bg-red-950/35 text-[14px] font-bold text-red-200 cursor-pointer"
              >
                ปฏิเสธ
              </button>
              <button
                type="button"
                onClick={() => onRespondIncoming(true)}
                style={{ backgroundColor: accentCss, color: '#070B0C' }}
                className="h-[44px] rounded-[11px] font-black text-[14px] cursor-pointer"
              >
                ตกลง
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Online Game Menu Modal */}
      {open && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
          <div
            className="w-full max-w-[400px] rounded-[20px] border p-4 space-y-3 shadow-2xl max-h-[88dvh] overflow-y-auto"
            style={{
              background: 'linear-gradient(180deg, #161F22 0%, #080B0E 100%)',
              borderColor: argbToCss(withAlpha(accent, 145)),
            }}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Bluetooth className="w-4 h-4" style={{ color: accentCss }} />
                <h3 className="text-[16px] font-black text-white">เมนูการเล่นผ่านบลูทูธ</h3>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="w-8 h-8 rounded-[9px] border border-white/15 flex items-center justify-center text-[#C8D4D8] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {snap.waitingResponseFor && (
              <div className="rounded-[10px] border border-amber-400/40 bg-amber-950/35 px-3 py-2 text-[12.5px] text-amber-200 flex items-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                <span>กำลังรอเพื่อนตอบรับคำขอ ({snap.waitingResponseFor})…</span>
              </div>
            )}

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  onReconnect();
                  onClose();
                }}
                className="h-[40px] rounded-[10px] border border-white/15 bg-white/[0.05] text-[12.5px] font-bold text-white flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" style={{ color: accentCss }} />
                <span>เชื่อมต่อใหม่</span>
              </button>
              <button
                type="button"
                onClick={onOpenBluetoothSettings}
                className="h-[40px] rounded-[10px] border border-white/15 bg-white/[0.05] text-[12.5px] font-bold text-white flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Bluetooth className="w-3.5 h-3.5 text-sky-400" />
                <span>ตั้งค่าบลูทูธ</span>
              </button>
            </div>

            <div className="space-y-1.5 pt-1 border-t border-white/10">
              <button
                type="button"
                onClick={() => {
                  onRequestSwap();
                  onClose();
                }}
                className="w-full h-[42px] rounded-[11px] border border-white/15 bg-white/[0.04] px-3 text-[13.5px] font-bold text-white flex items-center gap-2.5 cursor-pointer"
              >
                <ArrowLeftRight className="w-4 h-4" style={{ color: accentCss }} />
                <span>ขอสลับฝั่งขาว/ดำ</span>
              </button>

              <button
                type="button"
                disabled={!canUndo}
                onClick={() => {
                  onRequestUndo();
                  onClose();
                }}
                className="w-full h-[42px] rounded-[11px] border border-white/15 bg-white/[0.04] px-3 text-[13.5px] font-bold text-white flex items-center gap-2.5 cursor-pointer disabled:opacity-40"
              >
                <Undo2 className="w-4 h-4" style={{ color: accentCss }} />
                <span>ขอย้อนตา</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  onOfferDraw();
                  onClose();
                }}
                className="w-full h-[42px] rounded-[11px] border border-white/15 bg-white/[0.04] px-3 text-[13.5px] font-bold text-white flex items-center gap-2.5 cursor-pointer"
              >
                <Handshake className="w-4 h-4" style={{ color: accentCss }} />
                <span>เสนอเสมอ</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setDraftFide(snap.config.fide);
                  setDraftSec(snap.config.moveSeconds);
                  setConfigEditOpen((v) => !v);
                }}
                className="w-full h-[42px] rounded-[11px] border border-white/15 bg-white/[0.04] px-3 text-[13.5px] font-bold text-white flex items-center gap-2.5 cursor-pointer"
              >
                <SlidersHorizontal className="w-4 h-4" style={{ color: accentCss }} />
                <span>ขอเปลี่ยนกติกา / เวลาต่อตา</span>
              </button>

              {configEditOpen && (
                <div className="rounded-[12px] border border-white/15 bg-[#070B0E] p-3 space-y-2.5">
                  <div className="grid grid-cols-2 gap-1.5">
                    {[
                      { label: 'กติกาเดิม', val: false },
                      { label: 'หมากรุกสากล', val: true },
                    ].map((r) => (
                      <button
                        key={r.label}
                        type="button"
                        onClick={() => setDraftFide(r.val)}
                        style={
                          draftFide === r.val
                            ? { borderColor: accentCss, background: argbToCss(withAlpha(accent, 40)) }
                            : undefined
                        }
                        className="h-[34px] rounded-[8px] border border-white/15 text-[12px] font-bold text-white cursor-pointer"
                      >
                        {r.label}
                      </button>
                    ))}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {TIMER_CHOICES.map((sec) => (
                      <button
                        key={sec}
                        type="button"
                        onClick={() => setDraftSec(sec)}
                        style={
                          draftSec === sec
                            ? { borderColor: accentCss, background: argbToCss(withAlpha(accent, 40)) }
                            : undefined
                        }
                        className="px-2 h-[30px] rounded-[7px] border border-white/15 text-[11.5px] font-bold text-white cursor-pointer"
                      >
                        {sec === 0 ? 'ไม่จำกัด' : formatSeconds(sec)}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onRequestConfig({ fide: draftFide, moveSeconds: draftSec });
                      setConfigEditOpen(false);
                      onClose();
                    }}
                    style={{ backgroundColor: accentCss, color: '#070B0C' }}
                    className="w-full h-[36px] rounded-[9px] text-[13px] font-black cursor-pointer"
                  >
                    ส่งคำขอเปลี่ยนตั้งค่า
                  </button>
                </div>
              )}

              <button
                type="button"
                onClick={() => {
                  onOpenGameSettings();
                  onClose();
                }}
                className="w-full h-[42px] rounded-[11px] border border-white/15 bg-white/[0.04] px-3 text-[13.5px] font-bold text-white flex items-center gap-2.5 cursor-pointer"
              >
                <Settings className="w-4 h-4 text-[#B8C4C8]" />
                <span>ตั้งค่าแอพ (เสียง/กราฟิก)</span>
              </button>
            </div>

            <div className="pt-2 border-t border-white/10 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  onResign();
                  onClose();
                }}
                className="h-[42px] rounded-[11px] border border-red-400/50 bg-red-950/35 text-[13px] font-bold text-red-200 flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Flag className="w-3.5 h-3.5" />
                <span>ยอมแพ้</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onLeave();
                  onClose();
                }}
                className="h-[42px] rounded-[11px] border border-red-400/50 bg-red-950/35 text-[13px] font-bold text-red-200 flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>ออกจากห้อง</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
