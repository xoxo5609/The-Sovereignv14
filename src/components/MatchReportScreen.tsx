import { useEffect, useRef } from 'react';
import {
  HistorySummary,
  SideStats,
  fmtMs,
  reasonOf,
  resultOfRecord,
  summarizeHistory,
} from '../engine/history';
import { withAlpha } from '../engine/fx';
import { argbToCss } from '../engine/prefs';
import { Sfx, SfxId } from '../engine/sfx';
import { GameRecord, MoveRec } from '../types/game';
import { NeonButton } from './MainMenu';

function seatName(rec: GameRecord, white: boolean): string {
  const colour = white ? 'ขาว' : 'ดำ';
  const who = rec.online
    ? white === rec.p1White
      ? 'คุณ'
      : rec.peerName || 'เพื่อน'
    : rec.local
      ? white === rec.p1White
        ? 'Player 01'
        : 'Player 02'
      : white === rec.p1White
        ? 'คุณ'
        : 'บอท';
  return `${who} (${colour})`;
}

function pct(x: number): string {
  return `${Math.round(x * 100)}%`;
}

function timeNotes(st: SideStats, hist: HistorySummary): string[] {
  const out: string[] = [];
  if (hist.enough) {
    const diff = (st.avgMs - hist.avgMs) / Math.max(1, hist.avgMs);
    const base = `ปกติของคุณเฉลี่ย ${fmtMs(hist.avgMs)} (จาก ${hist.games} เกมก่อนหน้า)`;
    if (diff > 0.25) out.push(`เกมนี้คิดนานกว่าปกติราว ${pct(diff)} — ${base}`);
    else if (diff < -0.25) out.push(`เกมนี้คิดเร็วกว่าปกติราว ${pct(-diff)} — ${base}`);
    else out.push(`เวลาคิดใกล้เคียงปกติ — ${base}`);

    if (st.fastShare - hist.fastShare > 0.2) {
      out.push(
        `ตัดสินใจเร็วมาก (ไม่ถึง 3 วินาที) ${pct(st.fastShare)} ของตา สูงกว่าปกติ (${pct(hist.fastShare)})`
      );
    }
  } else {
    out.push('ยังไม่มีประวัติพอเทียบ (ต้องมีเกมก่อนหน้าอย่างน้อย 2 เกม)');
  }

  if (st.timedCount >= 5 && st.avgMs > 0 && st.maxMs > st.avgMs * 3) {
    out.push(
      `ตาที่ ${st.maxNo} ใช้เวลานาน (${fmtMs(st.maxMs)}) ประมาณ ${Math.round(st.maxMs / st.avgMs)} เท่าของค่าเฉลี่ยเกมนี้`
    );
  }
  if (st.timedCount >= 8 && st.variation > 1.0) {
    out.push('เวลาคิดแกว่งมาก บางตาเร็วมาก บางตานานมาก ลองแบ่งเวลาให้สม่ำเสมอขึ้น');
  }
  return out;
}

function ThinkGraphCanvas({ moves, accent }: { moves: MoveRec[]; accent: number }) {
  const ref = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const draw = () => {
      const parent = canvas.parentElement;
      const cssW = parent ? parent.clientWidth : 300;
      const cssH = 150;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(cssW * dpr);
      canvas.height = Math.round(cssH * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, cssW, cssH);

      const n = moves.length;
      const left = 6;
      const right = 6;
      const top = 18;
      const bottom = 18;
      const plotW = cssW - left - right;
      const plotH = cssH - top - bottom;
      if (n === 0 || plotW <= 0 || plotH <= 0) return;

      const humanMax = moves.filter((m) => !m.bot).reduce((mx, m) => Math.max(mx, m.thinkMs), 0);
      const maxMs = Math.max(1000, humanMax);

      ctx.fillStyle = 'rgba(255,255,255,0.2)';
      ctx.fillRect(left, top + plotH, plotW, 1);

      const slot = plotW / n;
      const barW = Math.max(2, Math.min(14, slot * 0.72));
      for (let i = 0; i < n; i++) {
        const m = moves[i];
        const cx = left + slot * (i + 0.5);
        if (m.bot) {
          ctx.fillStyle = 'rgba(255,255,255,0.33)';
          ctx.beginPath();
          ctx.arc(cx, top + plotH - 2, 1.5, 0, Math.PI * 2);
          ctx.fill();
          continue;
        }
        const bh = Math.max(2, plotH * (m.thinkMs / maxMs));
        ctx.fillStyle = m.white ? '#E9E6DC' : argbToCss(accent);
        ctx.fillRect(cx - barW / 2, top + plotH - bh, barW, bh);
        if (m.auto) {
          ctx.fillStyle = '#FF4D4D';
          ctx.fillRect(cx - barW / 2, top + plotH - bh, barW, 3);
        }
      }

      ctx.fillStyle = '#8E999B';
      ctx.font = '11px system-ui, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(`สูงสุด ${fmtMs(maxMs)}`, left, 12);
      ctx.fillText('ตาแรก', left, cssH - 4);
      ctx.textAlign = 'right';
      ctx.fillText(`ตาที่ ${n}`, cssW - right, cssH - 4);
    };

    draw();
    window.addEventListener('resize', draw);
    return () => window.removeEventListener('resize', draw);
  }, [moves, accent]);

  return <canvas ref={ref} style={{ width: '100%', height: 150 }} className="block" />;
}

function SectionHeading({ text, accent }: { text: string; accent: number }) {
  return (
    <div className="flex items-center gap-2.5 pt-4.5 pb-2 px-1">
      <div
        className="w-1 h-[18px] rounded-sm"
        style={{
          background: argbToCss(accent),
          boxShadow: `0 0 8px ${argbToCss(withAlpha(accent, 160))}`,
        }}
      />
      <h3
        className="text-[14px] font-bold tracking-[0.08em]"
        style={{
          color: argbToCss(accent),
          textShadow: `0 0 8px ${argbToCss(withAlpha(accent, 160))}`,
        }}
      >
        {text}
      </h3>
    </div>
  );
}

function NeonCard({ accent, children }: { accent: number; children: React.ReactNode }) {
  return (
    <div
      className="rounded-[14px] border px-4 py-3"
      style={{
        background: 'linear-gradient(180deg, #182022 0%, #080C0D 100%)',
        borderColor: argbToCss(withAlpha(accent, 120)),
      }}
    >
      {children}
    </div>
  );
}

function StatRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between py-[3px] text-[13px]">
      <span className="text-[#8E999B]">{label}</span>
      <span className="text-white font-bold font-mono-num text-right">{value}</span>
    </div>
  );
}

export function MatchReportScreen({
  accent,
  rec,
  past,
  onBack,
  onSwap,
}: {
  accent: number;
  rec: GameRecord;
  past: GameRecord[];
  onBack: () => void;
  onSwap: () => void;
}) {
  const res = resultOfRecord(rec);
  const loser = res.loserWhite;
  const headline = loser === null ? 'เสมอ' : `${seatName(rec, !loser)} ชนะ`;
  const [reason] = reasonOf(res);
  const whiteMoves = rec.moves.filter((m) => m.white);
  const blackMoves = rec.moves.filter((m) => !m.white);
  const seats = rec.local ? [true, false] : [rec.p1White];

  return (
    <div className="fixed inset-0 z-50 bg-[#050808] flex flex-col">
      {/* Header */}
      <div
        className="w-full max-w-[660px] mx-auto flex items-center px-3 pb-1.5"
        style={{ paddingTop: 'calc(var(--sat) + 0.625rem)' }}
      >
        <button
          type="button"
          onClick={() => {
            Sfx.play(SfxId.CLICK);
            onBack();
          }}
          style={{
            background: 'linear-gradient(180deg, #20292B 0%, #0A0E0F 100%)',
            borderColor: argbToCss(accent),
          }}
          className="h-[40px] px-3.5 rounded-[12px] border text-[14px] font-bold text-white transition-all hover:brightness-110 active:scale-95 cursor-pointer whitespace-nowrap"
        >
          ‹  กลับ
        </button>
        <h2
          className="flex-1 text-center text-[20px] font-black tracking-[0.06em] text-white"
          style={{ textShadow: `0 0 10px ${argbToCss(accent)}` }}
        >
          รายงานหลังเกม
        </h2>
        <div className="w-[70px]" />
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto px-3.5" style={{ paddingBottom: 'calc(var(--sab) + 2rem)' }}>
        <div className="w-full max-w-[660px] mx-auto">
          <SectionHeading text="สรุปเกม" accent={accent} />
          <NeonCard accent={accent}>
            <div
              className="text-[20px] font-bold text-white"
              style={{ textShadow: `0 0 8px ${argbToCss(accent)}` }}
            >
              {headline}
            </div>
            <div className="text-[13px] text-[#B9C4C7] mt-0.5 pb-2">{reason}</div>
            <div className="h-px bg-white/15 my-2" />
            <StatRow label="กติกา" value={rec.fide ? 'หมากรุกสากล' : 'กติกาเดิม'} />
            <StatRow label="ระยะเวลาเกม" value={fmtMs(rec.durationMs)} />
            <StatRow label="จำนวนตาทั้งหมด" value={String(rec.moves.length)} />
            <StatRow label="ตาของฝ่ายขาว / ดำ" value={`${whiteMoves.length} / ${blackMoves.length}`} />
          </NeonCard>

          {seats.map((white) => {
            const mine = white ? whiteMoves : blackMoves;
            const st = new SideStats(mine);
            const hist = summarizeHistory(past, (g) => {
              const seatWhite = white === rec.p1White ? g.p1White : !g.p1White;
              return (m) => m.white === seatWhite;
            });
            const notes = st.enough ? timeNotes(st, hist) : [];
            return (
              <div key={String(white)}>
                <SectionHeading text={seatName(rec, white)} accent={accent} />
                <NeonCard accent={accent}>
                  <StatRow label="จำนวนตา" value={String(st.count)} />
                  <StatRow label="กินหมาก" value={`${st.captures} ครั้ง`} />
                  {st.auto > 0 && <StatRow label="ระบบเดินให้ (หมดเวลา)" value={`${st.auto} ตา`} />}
                  {st.enough ? (
                    <>
                      <StatRow label="เวลาคิดเฉลี่ยต่อตา" value={fmtMs(st.avgMs)} />
                      <StatRow label="ตาที่คิดนานสุด" value={`ตาที่ ${st.maxNo} • ${fmtMs(st.maxMs)}`} />
                      <StatRow label="ตาที่ตัดสินใจเร็วสุด" value={`ตาที่ ${st.minNo} • ${fmtMs(st.minMs)}`} />
                      {notes.length > 0 && (
                        <>
                          <div className="h-px bg-white/15 my-2" />
                          {notes.map((n, i) => (
                            <p key={i} className="text-[12.5px] text-[#B9C4C7] py-0.5 leading-relaxed">
                              •  {n}
                            </p>
                          ))}
                        </>
                      )}
                    </>
                  ) : (
                    <p className="text-[12px] text-[#8E999B] pt-1">
                      ข้อมูลไม่พอสำหรับวิเคราะห์เวลาคิด (ต้องมีอย่างน้อย {SideStats.MIN_TIMED} ตาที่ผู้เล่นเดินเอง)
                    </p>
                  )}
                </NeonCard>
              </div>
            );
          })}

          <SectionHeading text="กราฟเวลาคิดต่อตา" accent={accent} />
          <NeonCard accent={accent}>
            {rec.moves.length === 0 ? (
              <p className="text-[13px] text-[#8E999B]">ยังไม่มีการเดิน</p>
            ) : (
              <>
                <ThinkGraphCanvas moves={rec.moves} accent={accent} />
                <p className="text-[11px] text-[#8E999B] pt-1.5">
                  ▮ ฝ่ายขาว   ▮ ฝ่ายดำ   (แถบแดงด้านบน = ระบบเดินให้เมื่อหมดเวลา, จุด = ตาของบอท)
                </p>
              </>
            )}
          </NeonCard>

          <p className="text-[11.5px] text-[#8E999B] px-1 pt-3.5 pb-2 leading-relaxed">
            เวลาคิดเป็นสัญญาณประกอบเท่านั้น คิดนานไม่ได้แปลว่าเก่งกว่า และคิดเร็วไม่ได้แปลว่าแย่กว่า
            การเทียบกับเกมก่อนหน้าใช้ข้อมูลที่เก็บไว้ในเครื่องนี้เท่านั้น
          </p>

          {rec.local && (
            <div className="mt-1.5">
              <NeonButton
                label="สลับว่าใครเป็น Player 01 ↔ 02"
                accent={accent}
                onClick={onSwap}
                className="!h-[46px] !text-[15px]"
              />
              <p className="text-[11.5px] text-[#8E999B] px-1 pt-1.5">
                ระบบสมมติว่าผู้เล่นสลับสีกันทุกเกม ถ้าเกมนี้นั่งสลับกัน กดปุ่มด้านบนเพื่อแก้
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
