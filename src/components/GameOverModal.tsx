import { useEffect, useState } from 'react';
import { Bluetooth, DoorOpen, Loader2, LogOut, RefreshCw } from 'lucide-react';
import { reasonOf } from '../engine/history';
import { withAlpha } from '../engine/fx';
import { argbToCss } from '../engine/prefs';
import { Sfx, SfxId } from '../engine/sfx';
import { OnlineSessionSnapshot } from '../net/session';
import { GameResult } from '../types/game';
import { NeonButton } from './MainMenu';

export interface GameOverOnlineControls {
  snap: OnlineSessionSnapshot;
  onReturnToLobby: () => void;
  onQuickRejoin: () => void;
  onKeepHostRoomAndMenu?: () => void;
  onCloseRoomAndMenu: () => void;
}

export function GameOverModal({
  accent,
  result,
  onAgain,
  onMenu,
  onReport,
  online,
}: {
  accent: number;
  result: GameResult;
  onAgain: () => void;
  onMenu: () => void;
  onReport?: () => void;
  online?: GameOverOnlineControls;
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

  const isConnectedOnline =
    online !== undefined && (online.snap.phase === 'ENDED' || online.snap.phase === 'ACTIVE');
  const isWaitingRematch = online?.snap.waitingResponseFor === 'REMATCH';

  return (
    <div className="fixed inset-0 z-40 bg-[#020303]/80 backdrop-blur-md flex items-center justify-center p-5 animate-[fadeIn_0.2s_ease-out]">
      <div
        className="w-full max-w-[380px] max-h-[92dvh] overflow-y-auto rounded-[20px] p-5 border-[1.5px] shadow-2xl flex flex-col items-center animate-[modalPop_0.25s_ease-out]"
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
          <div className="text-[12px] text-[#B9C4C7] mt-0.5 mb-3 leading-relaxed">{ref}</div>
        </div>

        {online && (
          <div
            className={`w-full rounded-[11px] border px-3 py-2 mb-3 text-[12px] font-semibold flex items-center gap-2 ${
              isConnectedOnline
                ? 'border-emerald-400/40 bg-emerald-950/35 text-emerald-200'
                : online.snap.role === 'host' && online.snap.hasOpenHostRoom
                  ? 'border-cyan-400/40 bg-cyan-950/35 text-cyan-100'
                  : online.snap.peerLeft
                    ? 'border-red-400/45 bg-red-950/35 text-red-200'
                    : 'border-amber-400/45 bg-amber-950/35 text-amber-100'
            }`}
          >
            <Bluetooth className="w-4 h-4 shrink-0" />
            <div className="min-w-0 leading-snug">
              {isConnectedOnline ? (
                <span>
                  เชื่อมต่ออยู่กับ <strong className="text-white">{online.snap.peerName || 'เพื่อน'}</strong> • ห้อง #{online.snap.roomTag}
                </span>
              ) : online.snap.role === 'host' && online.snap.hasOpenHostRoom ? (
                <span>
                  ห้องยังเปิดรออยู่ (<strong className="font-mono-num text-white">#{online.snap.roomTag}</strong> • รหัส{' '}
                  <strong className="font-mono-num text-white">{online.snap.roomCode}</strong>)
                </span>
              ) : online.snap.peerLeft ? (
                <span>ผู้สร้างห้องปิดห้องแล้ว</span>
              ) : (
                <span>{online.snap.notice || 'การเชื่อมต่อหลุด — กดกลับเข้าห้องได้ทันทีไม่ต้องใส่รหัส'}</span>
              )}
            </div>
          </div>
        )}

        <div className="w-full flex flex-col gap-2">
          {!online ? (
            <>
              <NeonButton label="เล่นอีกครั้ง (สลับสี)" accent={accent} primary onClick={onAgain} />
              {onReport && (
                <NeonButton label="ดูรายงานหลังเกม" accent={accent} onClick={onReport} className="!h-[46px]" />
              )}
              <NeonButton label="กลับเมนูหลัก" accent={accent} onClick={onMenu} className="!h-[46px]" />
            </>
          ) : (
            <>
              {isConnectedOnline ? (
                isWaitingRematch ? (
                  <div className="w-full h-[50px] rounded-[14px] border border-amber-400/45 bg-amber-950/35 text-amber-100 font-bold text-[14.5px] flex items-center justify-center gap-2">
                    <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                    <span>กำลังรอ {online.snap.peerName || 'เพื่อน'} ตอบรับ…</span>
                  </div>
                ) : (
                  <NeonButton label="เล่นอีกครั้ง (สลับสี)" accent={accent} primary onClick={onAgain} />
                )
              ) : online.snap.role === 'host' ? (
                <NeonButton
                  label="กลับห้องรอเล่น (เปิดห้องรอเพื่อน)"
                  icon={<DoorOpen className="w-4 h-4" />}
                  accent={accent}
                  primary
                  onClick={online.onReturnToLobby}
                />
              ) : (
                <NeonButton
                  label={online.snap.peerLeft ? 'ค้นหาห้องใหม่' : 'กลับเข้าห้องทันที (ไม่ต้องใส่รหัส)'}
                  icon={<RefreshCw className="w-4 h-4" />}
                  accent={accent}
                  primary
                  onClick={online.onQuickRejoin}
                />
              )}

              {isConnectedOnline && (
                <NeonButton
                  label="กลับห้องรอเล่น (ปรับกติกา)"
                  icon={<DoorOpen className="w-4 h-4" />}
                  accent={accent}
                  onClick={online.onReturnToLobby}
                  className="!h-[46px]"
                />
              )}

              {onReport && (
                <NeonButton label="ดูรายงานหลังเกม" accent={accent} onClick={onReport} className="!h-[46px]" />
              )}

              {online.snap.role === 'host' ? (
                <>
                  {online.onKeepHostRoomAndMenu && (
                    <NeonButton
                      label="กลับเมนูหลัก (เปิดห้องค้างไว้)"
                      accent={accent}
                      onClick={online.onKeepHostRoomAndMenu}
                      className="!h-[44px] !text-[14px]"
                    />
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      Sfx.play(SfxId.CLICK);
                      online.onCloseRoomAndMenu();
                    }}
                    className="w-full h-[40px] rounded-[12px] border border-red-400/45 bg-red-950/35 text-[13px] font-bold text-red-200 flex items-center justify-center gap-1.5 cursor-pointer hover:brightness-110 active:scale-[0.98]"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>ปิดห้องและกลับเมนูหลัก</span>
                  </button>
                </>
              ) : (
                <NeonButton
                  label="กลับเมนูหลัก"
                  accent={accent}
                  onClick={online.onCloseRoomAndMenu}
                  className="!h-[44px] !text-[14px]"
                />
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
