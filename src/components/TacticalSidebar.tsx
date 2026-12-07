import { useEffect, useRef } from 'react';
import { Volume2, VolumeX, Eye, Navigation, ShieldAlert, History, Sparkles, Swords, Wand2, X } from 'lucide-react';
import { getPiecePreviewUrl } from '../engine/art';
import { effectStyleOf } from '../engine/effectStyles';
import { withAlpha } from '../engine/fx';
import {
  Prefs,
  SettingsState,
  argbToCss,
} from '../engine/prefs';
import { Sfx, SfxId } from '../engine/sfx';
import {
  BOT_LEVEL_THAI,
  BoardMatchState,
  BotLevel,
  MoveNotationEntry,
  PieceKind,
} from '../types/game';

interface TacticalSidebarProps {
  accent: number;
  match: BoardMatchState;
  botMode: boolean;
  botPlayerWhite: boolean;
  botLevel: BotLevel;
  botThinking: boolean;
  fideRules: boolean;
  settings: SettingsState;
  elapsedMs: number;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  onOpenEffectStyle?: () => void;
}

function formatClockHMS(ms: number): string {
  const total = Math.floor(ms / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const sec = total % 60;
  if (h > 0) {
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
  }
  return `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
}

export function CapturedStrip({
  captured,
  capturedWhitePieces,
  advantage,
  pieceSkinWhiteIdx,
  pieceSkinBlackIdx,
  accent,
}: {
  captured: PieceKind[];
  capturedWhitePieces: boolean;
  advantage: number;
  pieceSkinWhiteIdx: number;
  pieceSkinBlackIdx: number;
  accent: number;
}) {
  const skinId = capturedWhitePieces ? pieceSkinWhiteIdx : pieceSkinBlackIdx;

  if (captured.length === 0 && advantage <= 0) {
    return <span className="text-[11px] text-[#5F6B6E]">ยังไม่มีหมากที่ถูกกิน</span>;
  }

  return (
    <div className="flex items-center flex-wrap gap-0.5 min-h-[20px]">
      {captured.map((kind, idx) => (
        <img
          key={`${kind}-${idx}-${skinId}`}
          src={getPiecePreviewUrl(skinId, capturedWhitePieces, kind)}
          alt={kind}
          className="w-[18px] h-[18px] object-contain drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]"
        />
      ))}
      {advantage > 0 && (
        <span
          className="ml-1.5 text-[11px] font-mono-num font-bold"
          style={{ color: argbToCss(accent) }}
        >
          +{advantage}
        </span>
      )}
    </div>
  );
}

function PlayerCard({
  white,
  isActive,
  inCheck,
  isBotSeat,
  botLevel,
  botThinking,
  botMode,
  captured,
  advantage,
  settings,
  accent,
}: {
  white: boolean;
  isActive: boolean;
  inCheck: boolean;
  isBotSeat: boolean;
  botLevel: BotLevel;
  botThinking: boolean;
  botMode: boolean;
  captured: PieceKind[];
  advantage: number;
  settings: SettingsState;
  accent: number;
}) {
  const ownSkinIdx = white ? settings.pieceSkinWhite : settings.pieceSkinBlack;

  const roleLabel = botMode
    ? isBotSeat
      ? `บอท AI (${BOT_LEVEL_THAI[botLevel]})`
      : 'คุณ'
    : white
      ? 'ผู้เล่น 01'
      : 'ผู้เล่น 02';

  const sideTitle = white ? 'ฝ่ายขาว' : 'ฝ่ายดำ';
  const accentCss = argbToCss(accent);

  return (
    <div
      className="rounded-[14px] border px-3.5 py-2.5 transition-colors duration-200"
      style={{
        background: isActive
          ? 'linear-gradient(180deg, rgba(28, 39, 42, 0.96) 0%, rgba(10, 15, 16, 0.98) 100%)'
          : 'linear-gradient(180deg, rgba(16, 22, 24, 0.8) 0%, rgba(8, 11, 12, 0.9) 100%)',
        borderColor: inCheck
          ? '#FF4D5A'
          : isActive
            ? accentCss
            : argbToCss(withAlpha(accent, 55)),
        boxShadow: inCheck
          ? '0 0 18px rgba(255, 77, 90, 0.22)'
          : isActive
            ? `0 0 16px ${argbToCss(withAlpha(accent, 45))}`
            : 'none',
      }}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div
            className="w-9 h-9 rounded-[10px] border flex items-center justify-center shrink-0 bg-[#0A0E0F]"
            style={{
              borderColor: isActive ? accentCss : 'rgba(255,255,255,0.12)',
            }}
          >
            <img
              src={getPiecePreviewUrl(ownSkinIdx, white, 'K')}
              alt={sideTitle}
              className="w-7 h-7 object-contain"
            />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="text-[14px] font-bold text-white truncate">{sideTitle}</span>
              <span className="text-[11px] text-[#8E999B] truncate">• {roleLabel}</span>
            </div>
            <div className="mt-0.5">
              <CapturedStrip
                captured={captured}
                capturedWhitePieces={!white}
                advantage={advantage}
                pieceSkinWhiteIdx={settings.pieceSkinWhite}
                pieceSkinBlackIdx={settings.pieceSkinBlack}
                accent={accent}
              />
            </div>
          </div>
        </div>

        {/* Non-hue-only active / check status */}
        <div className="shrink-0 text-right">
          {inCheck ? (
            <div className="flex items-center gap-1 text-[#FF5A67] text-[12px] font-bold">
              <ShieldAlert className="w-3.5 h-3.5" />
              <span>ถูกรุก!</span>
            </div>
          ) : isActive ? (
            <div className="flex items-center gap-1.5 text-[12px] font-bold" style={{ color: accentCss }}>
              <span
                className="w-2 h-2 rounded-full inline-block"
                style={{
                  backgroundColor: accentCss,
                  animation: 'pulseBeacon 1.4s ease-in-out infinite',
                }}
              />
              <span>{botThinking && isBotSeat ? 'กำลังคิด…' : 'ตาเดิน'}</span>
            </div>
          ) : (
            <span className="text-[11px] text-[#5F6B6E]">รอตา</span>
          )}
        </div>
      </div>
    </div>
  );
}

function MoveLogTable({
  history,
  accent,
}: {
  history: MoveNotationEntry[];
  accent: number;
}) {
  const scrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
  }, [history.length]);

  const pairs: { moveNo: number; white?: MoveNotationEntry; black?: MoveNotationEntry }[] = [];
  for (let i = 0; i < history.length; i++) {
    const entry = history[i];
    if (entry.white) {
      pairs.push({ moveNo: pairs.length + 1, white: entry });
    } else {
      if (pairs.length === 0 || pairs[pairs.length - 1].black) {
        pairs.push({ moveNo: pairs.length + 1, black: entry });
      } else {
        pairs[pairs.length - 1].black = entry;
      }
    }
  }

  return (
    <div
      ref={scrollRef}
      className="flex-1 min-h-0 overflow-y-auto px-1 py-1 space-y-0.5"
    >
      {pairs.length === 0 ? (
        <div className="h-full min-h-[120px] flex flex-col items-center justify-center text-center px-4 text-[#6B777A]">
          <History className="w-6 h-6 mb-1.5 opacity-50" />
          <p className="text-[12.5px]">ยังไม่มีการเดินหมาก</p>
          <p className="text-[11px] mt-0.5 text-[#525D60]">แตะหรือลากตัวหมากเพื่อเริ่มเดินตาแรก</p>
        </div>
      ) : (
        pairs.map((row, idx) => {
          const isLastRow = idx === pairs.length - 1;
          return (
            <div
              key={row.moveNo}
              className="grid grid-cols-[36px_1fr_1fr] items-center rounded-[8px] px-2 py-1 text-[13px] font-mono-num"
              style={{
                backgroundColor: isLastRow ? 'rgba(255,255,255,0.05)' : 'transparent',
              }}
            >
              <span className="text-[#6E7A7D] text-[12px]">{row.moveNo}.</span>
              <span
                className="font-bold truncate pr-2"
                style={{
                  color:
                    row.white && isLastRow && !row.black
                      ? argbToCss(accent)
                      : row.white?.check
                        ? '#FF6B77'
                        : '#F1F5F6',
                }}
              >
                {row.white ? row.white.san : '…'}
              </span>
              <span
                className="font-bold truncate"
                style={{
                  color:
                    row.black && isLastRow
                      ? argbToCss(accent)
                      : row.black?.check
                        ? '#FF6B77'
                        : '#CBD5D8',
                }}
              >
                {row.black ? row.black.san : ''}
              </span>
            </div>
          );
        })
      )}
    </div>
  );
}

export function TacticalSidebar({
  accent,
  match,
  botMode,
  botPlayerWhite,
  botLevel,
  botThinking,
  fideRules,
  settings,
  elapsedMs,
  mobileOpen,
  onCloseMobile,
  onOpenEffectStyle,
}: TacticalSidebarProps) {
  const accentCss = argbToCss(accent);
  const whiteEffect = effectStyleOf(settings.effectStyleWhite);
  const blackEffect = effectStyleOf(settings.effectStyleBlack);
  const sameEffect = whiteEffect.id === blackEffect.id;
  const topIsWhite = match.flipped;
  const botIsWhite = !botPlayerWhite;

  const whiteAdvantage = match.materialDiff > 0 ? match.materialDiff : 0;
  const blackAdvantage = match.materialDiff < 0 ? -match.materialDiff : 0;

  const content = (
    <div className="flex flex-col h-full gap-2.5">
      {/* Mode & Clock summary */}
      <div
        className="rounded-[14px] border px-3.5 py-2.5 flex items-center justify-between gap-2"
        style={{
          background: 'linear-gradient(180deg, #161F21 0%, #090D0E 100%)',
          borderColor: argbToCss(withAlpha(accent, 90)),
        }}
      >
        <div className="min-w-0">
          <div className="font-display text-[11px] font-bold tracking-[0.14em]" style={{ color: accentCss }}>
            {fideRules ? 'FIDE STANDARD' : 'SOVEREIGN MODE'}
          </div>
          <div className="text-[12px] text-[#B9C4C7] mt-0.5 truncate">
            {fideRules ? 'รุก / รุกจน / เข้าป้อม / En passant' : 'ไม่มีระบบรุก • กินคิงชนะทันที'}
          </div>
        </div>
        <div className="text-right shrink-0">
          <div className="text-[10px] text-[#8E999B]">เวลาเล่น</div>
          <div className="font-mono-num text-[15px] font-bold text-white">
            {formatClockHMS(elapsedMs)}
          </div>
        </div>
      </div>

      {/* Top player card (far side of board) */}
      <PlayerCard
        white={topIsWhite}
        isActive={!match.gameOver && match.turnWhite === topIsWhite}
        inCheck={fideRules && match.inCheck && match.turnWhite === topIsWhite}
        isBotSeat={botMode && topIsWhite === botIsWhite}
        botLevel={botLevel}
        botThinking={botThinking}
        botMode={botMode}
        captured={topIsWhite ? match.capturedByWhite : match.capturedByBlack}
        advantage={topIsWhite ? whiteAdvantage : blackAdvantage}
        settings={settings}
        accent={accent}
      />

      {/* Live Move Log */}
      <div
        className="flex-1 min-h-0 rounded-[14px] border flex flex-col overflow-hidden"
        style={{
          background: 'linear-gradient(180deg, #131A1C 0%, #070A0B 100%)',
          borderColor: argbToCss(withAlpha(accent, 80)),
        }}
      >
        <div className="flex items-center justify-between px-3.5 py-2 border-b border-white/10">
          <span className="text-[12px] font-bold tracking-[0.06em]" style={{ color: accentCss }}>
            บันทึกการเดินหมาก
          </span>
          <span className="text-[11px] font-mono-num text-[#8E999B]">
            {match.plies} ตา
            {match.halfmove >= 20 ? ` • 50 ตา: ${Math.floor(match.halfmove / 2)}/50` : ''}
          </span>
        </div>
        <MoveLogTable history={match.history} accent={accent} />
      </div>

      {/* Bottom player card (near side of board) */}
      <PlayerCard
        white={!topIsWhite}
        isActive={!match.gameOver && match.turnWhite === !topIsWhite}
        inCheck={fideRules && match.inCheck && match.turnWhite === !topIsWhite}
        isBotSeat={botMode && !topIsWhite === botIsWhite}
        botLevel={botLevel}
        botThinking={botThinking}
        botMode={botMode}
        captured={!topIsWhite ? match.capturedByWhite : match.capturedByBlack}
        advantage={!topIsWhite ? whiteAdvantage : blackAdvantage}
        settings={settings}
        accent={accent}
      />

      {/* Quick In-Match Toggles */}
      <div
        className="rounded-[14px] border px-2.5 py-2 grid grid-cols-2 gap-1.5"
        style={{
          background: 'linear-gradient(180deg, #141C1E 0%, #080C0D 100%)',
          borderColor: argbToCss(withAlpha(accent, 75)),
        }}
      >
        <button
          type="button"
          onClick={() => {
            Sfx.play(SfxId.CLICK);
            Prefs.update({ hints: !settings.hints });
          }}
          className="h-[38px] rounded-[9px] border flex items-center justify-center gap-1.5 text-[12px] font-semibold transition-colors cursor-pointer whitespace-nowrap"
          style={{
            borderColor: settings.hints ? accentCss : 'rgba(255,255,255,0.12)',
            backgroundColor: settings.hints ? argbToCss(withAlpha(accent, 34)) : 'rgba(255,255,255,0.03)',
            color: settings.hints ? '#FFFFFF' : '#8E999B',
          }}
        >
          <Eye className="w-3.5 h-3.5 shrink-0" />
          <span>จุดเดิน</span>
        </button>

        <button
          type="button"
          onClick={() => {
            Sfx.play(SfxId.CLICK);
            Prefs.update({ guide: !settings.guide });
          }}
          className="h-[38px] rounded-[9px] border flex items-center justify-center gap-1.5 text-[12px] font-semibold transition-colors cursor-pointer whitespace-nowrap"
          style={{
            borderColor: settings.guide ? accentCss : 'rgba(255,255,255,0.12)',
            backgroundColor: settings.guide ? argbToCss(withAlpha(accent, 34)) : 'rgba(255,255,255,0.03)',
            color: settings.guide ? '#FFFFFF' : '#8E999B',
          }}
        >
          <Navigation className="w-3.5 h-3.5 shrink-0" />
          <span>นำทาง</span>
        </button>

        <button
          type="button"
          onClick={() => {
            Sfx.play(SfxId.CLICK);
            Prefs.update({ pieceFx: !settings.pieceFx });
          }}
          className="h-[38px] rounded-[9px] border flex items-center justify-center gap-1.5 text-[12px] font-semibold transition-colors cursor-pointer whitespace-nowrap"
          style={{
            borderColor: settings.pieceFx ? accentCss : 'rgba(255,255,255,0.12)',
            backgroundColor: settings.pieceFx ? argbToCss(withAlpha(accent, 34)) : 'rgba(255,255,255,0.03)',
            color: settings.pieceFx ? '#FFFFFF' : '#8E999B',
          }}
        >
          <Sparkles className="w-3.5 h-3.5 shrink-0" />
          <span>เอฟเฟกต์</span>
        </button>

        <button
          type="button"
          onClick={() => {
            const next = !settings.sound;
            Prefs.update({ sound: next });
            if (next) Sfx.play(SfxId.CLICK);
          }}
          className="h-[38px] rounded-[9px] border flex items-center justify-center gap-1.5 text-[12px] font-semibold transition-colors cursor-pointer whitespace-nowrap"
          style={{
            borderColor: settings.sound ? accentCss : 'rgba(255,255,255,0.12)',
            backgroundColor: settings.sound ? argbToCss(withAlpha(accent, 34)) : 'rgba(255,255,255,0.03)',
            color: settings.sound ? '#FFFFFF' : '#8E999B',
          }}
        >
          {settings.sound ? (
            <Volume2 className="w-3.5 h-3.5 shrink-0" />
          ) : (
            <VolumeX className="w-3.5 h-3.5 shrink-0" />
          )}
          <span>เสียง</span>
        </button>

        <button
          type="button"
          onClick={() => {
            const next = !settings.captureTransform;
            Prefs.update({ captureTransform: next });
            Sfx.play(next ? SfxId.TRANSFORM : SfxId.CLICK);
          }}
          className="col-span-2 h-[38px] rounded-[9px] border flex items-center justify-between px-3 text-[12px] font-semibold transition-colors cursor-pointer whitespace-nowrap"
          style={{
            borderColor: settings.captureTransform ? accentCss : 'rgba(255,255,255,0.14)',
            backgroundColor: settings.captureTransform ? argbToCss(withAlpha(accent, 38)) : 'rgba(255,255,255,0.03)',
            color: settings.captureTransform ? '#FFFFFF' : '#9AA6A9',
          }}
        >
          <span className="flex items-center gap-1.5">
            <Swords className="w-3.5 h-3.5 shrink-0" style={{ color: settings.captureTransform ? accentCss : '#8E999B' }} />
            <span>ระบบกินหมาก</span>
          </span>
          <span
            className="text-[11px] font-bold px-2 py-0.5 rounded-[6px]"
            style={{
              backgroundColor: settings.captureTransform ? argbToCss(withAlpha(accent, 65)) : 'rgba(255,255,255,0.08)',
              color: settings.captureTransform ? '#FFFFFF' : '#B9C4C7',
            }}
          >
            {settings.captureTransform ? 'แปลงร่างโจมตี' : 'ระบบเดิม'}
          </span>
        </button>

        {onOpenEffectStyle && (
          <button
            type="button"
            onClick={() => {
              Sfx.play(SfxId.CLICK);
              onCloseMobile();
              onOpenEffectStyle();
            }}
            className="col-span-2 h-[38px] rounded-[9px] border flex items-center justify-between px-3 text-[12px] font-semibold transition-colors cursor-pointer whitespace-nowrap hover:brightness-110"
            style={{
              borderColor: whiteEffect.primaryHex,
              backgroundColor: argbToCss(withAlpha(whiteEffect.accentArgb, 30)),
              color: '#FFFFFF',
            }}
          >
            <span className="flex items-center gap-1.5">
              <Wand2 className="w-3.5 h-3.5 shrink-0" style={{ color: whiteEffect.primaryHex }} />
              <span>ธีม • สกิน • เอฟเฟกต์</span>
            </span>
            <span className="text-[11px] font-bold truncate max-w-[155px]" style={{ color: whiteEffect.primaryHex }}>
              {sameEffect
                ? `${whiteEffect.code} · ${whiteEffect.thName}`
                : `ขาว: E${whiteEffect.id + 1} / ดำ: E${blackEffect.id + 1}`}
            </span>
          </button>
        )}
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop persistent sidebar */}
      <aside className="hidden lg:flex w-[330px] xl:w-[360px] shrink-0 h-full flex-col p-3 pl-0">
        {content}
      </aside>

      {/* Mobile slide-over drawer */}
      {mobileOpen && (
        <div
          className="lg:hidden fixed inset-0 z-40 bg-black/75 backdrop-blur-sm flex justify-end animate-[fadeIn_0.16s_ease-out]"
          onClick={onCloseMobile}
        >
          <div
            className="w-full max-w-[340px] h-full bg-[#06090A] border-l p-3 flex flex-col"
            style={{
              borderColor: argbToCss(withAlpha(accent, 110)),
              paddingTop: 'calc(var(--sat) + 0.75rem)',
              paddingBottom: 'calc(var(--sab) + 0.75rem)',
              paddingRight: 'calc(var(--sar) + 0.75rem)',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-2 mb-1 border-b border-white/10">
              <span className="font-display text-[13px] font-bold tracking-[0.1em]" style={{ color: accentCss }}>
                TACTICAL LOG
              </span>
              <button
                type="button"
                onClick={onCloseMobile}
                className="w-9 h-9 rounded-[10px] border border-white/15 flex items-center justify-center text-white active:scale-95 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 min-h-0">{content}</div>
          </div>
        </div>
      )}
    </>
  );
}
