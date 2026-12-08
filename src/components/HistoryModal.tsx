import { Trophy, X, ChevronRight, Trash2 } from 'lucide-react';
import { GameHistory, fmtMs, reasonOf, resultOfRecord } from '../engine/history';
import { withAlpha } from '../engine/fx';
import { argbToCss } from '../engine/prefs';
import { Sfx, SfxId } from '../engine/sfx';
import { GameRecord } from '../types/game';

function formatEndedAt(ts: number): string {
  try {
    return new Intl.DateTimeFormat('th-TH', {
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(ts));
  } catch {
    return '';
  }
}

export function HistoryModal({
  accent,
  records,
  onSelect,
  onClear,
  onClose,
}: {
  accent: number;
  records: GameRecord[];
  onSelect: (rec: GameRecord) => void;
  onClear: () => void;
  onClose: () => void;
}) {
  const accentCss = argbToCss(accent);
  const sorted = [...records].reverse();

  let wins = 0;
  let draws = 0;
  let totalMoves = 0;
  for (const g of records) {
    const res = resultOfRecord(g);
    if (res.isDraw) draws++;
    else if (!g.local && res.loserWhite !== null && res.loserWhite !== g.p1White) wins++;
    totalMoves += g.moves.length;
  }

  return (
    <div
      className="fixed inset-0 z-40 bg-[#020303]/80 backdrop-blur-md flex items-center justify-center p-3 sm:p-5 animate-[fadeIn_0.18s_ease-out]"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[520px] max-h-[85vh] rounded-[20px] border-[1.5px] shadow-2xl flex flex-col overflow-hidden animate-[modalPop_0.22s_ease-out]"
        style={{
          background: 'linear-gradient(180deg, rgba(22,30,33,0.97) 0%, rgba(6,9,9,0.99) 100%)',
          borderColor: accentCss,
          boxShadow: `0 24px 60px rgba(0,0,0,0.85), 0 0 28px ${argbToCss(withAlpha(accent, 40))}`,
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3.5 border-b border-white/10">
          <div className="flex items-center gap-2">
            <Trophy className="w-5 h-5" style={{ color: accentCss }} />
            <h2 className="text-[18px] font-black tracking-[0.04em] text-white">
              สถิติและประวัติการเล่น
            </h2>
          </div>
          <button
            type="button"
            onClick={() => {
              Sfx.play(SfxId.CLICK);
              onClose();
            }}
            className="w-9 h-9 rounded-[10px] border border-white/15 bg-white/[0.04] hover:bg-white/[0.09] flex items-center justify-center text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Summary KPIs */}
        <div className="grid grid-cols-3 gap-2 p-3.5 border-b border-white/10 bg-black/25">
          <div className="rounded-[12px] border border-white/10 bg-white/[0.03] px-3 py-2 text-center">
            <div className="text-[11px] text-[#8E999B]">เกมที่บันทึก</div>
            <div className="font-mono-num text-[20px] font-bold text-white mt-0.5">{records.length}</div>
          </div>
          <div className="rounded-[12px] border border-white/10 bg-white/[0.03] px-3 py-2 text-center">
            <div className="text-[11px] text-[#8E999B]">ชนะบอท / เสมอ</div>
            <div className="font-mono-num text-[20px] font-bold mt-0.5" style={{ color: accentCss }}>
              {wins} / {draws}
            </div>
          </div>
          <div className="rounded-[12px] border border-white/10 bg-white/[0.03] px-3 py-2 text-center">
            <div className="text-[11px] text-[#8E999B]">จำนวนตารวม</div>
            <div className="font-mono-num text-[20px] font-bold text-white mt-0.5">{totalMoves}</div>
          </div>
        </div>

        {/* Match List */}
        <div className="flex-1 min-h-0 overflow-y-auto p-3.5 space-y-2">
          {sorted.length === 0 ? (
            <p className="text-center text-[13px] text-[#8E999B] py-10">
              ยังไม่มีประวัติการเล่น (ต้องเล่นอย่างน้อย 4 ตาจึงจะบันทึก)
            </p>
          ) : (
            sorted.map((rec) => {
              const res = resultOfRecord(rec);
              const [reason] = reasonOf(res);
              const loser = res.loserWhite;
              const headline =
                loser === null
                  ? 'เสมอ'
                  : rec.online
                    ? loser !== rec.p1White
                      ? 'คุณชนะ'
                      : `${rec.peerName || 'เพื่อน'} ชนะ`
                    : rec.local
                      ? `${!loser ? 'ฝ่ายขาว' : 'ฝ่ายดำ'} ชนะ`
                      : loser !== rec.p1White
                        ? 'คุณชนะบอท'
                        : 'บอทชนะ';

              return (
                <button
                  key={rec.endedAt}
                  type="button"
                  onClick={() => {
                    Sfx.play(SfxId.CLICK);
                    onSelect(rec);
                  }}
                  className="w-full rounded-[14px] border border-white/12 bg-white/[0.03] hover:bg-white/[0.07] px-3.5 py-2.5 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-[14px] font-bold text-white">{headline}</span>
                      <span className="text-[11px] text-[#8E999B]">
                        • {rec.online ? `บลูทูธ (${rec.peerName || 'เพื่อน'})` : rec.local ? '2 ผู้เล่น' : 'VS บอท'} • {rec.fide ? 'FIDE' : 'Sovereign'}
                      </span>
                    </div>
                    <div className="text-[12px] text-[#A8B4B7] truncate mt-0.5">{reason}</div>
                    <div className="text-[11px] font-mono-num text-[#6F7C7F] mt-0.5">
                      {formatEndedAt(rec.endedAt)} • {rec.moves.length} ตา • {fmtMs(rec.durationMs)}
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-[#8E999B] shrink-0" />
                </button>
              );
            })
          )}
        </div>

        {/* Footer */}
        {sorted.length > 0 && (
          <div className="px-4 py-2.5 border-t border-white/10 flex items-center justify-between bg-black/30">
            <span className="text-[11px] text-[#7D8A8C]">แตะรายการเพื่อดูกราฟเวลาคิด</span>
            <button
              type="button"
              onClick={() => {
                Sfx.play(SfxId.CLICK);
                GameHistory.save([]);
                onClear();
              }}
              className="flex items-center gap-1 text-[12px] font-semibold text-[#FF6B77] hover:text-[#FF8A93] px-2 py-1 rounded-[8px] hover:bg-white/[0.05] cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>ล้างประวัติ</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
