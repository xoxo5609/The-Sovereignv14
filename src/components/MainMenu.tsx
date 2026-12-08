import { ReactNode } from 'react';
import { Bluetooth, Bot, History, Info, Play, RefreshCw, Settings, Users, Volume2, VolumeX } from 'lucide-react';
import { APP_VERSION, Prefs, SettingsState, argbToCss } from '../engine/prefs';
import { lerpColor, withAlpha } from '../engine/fx';
import { Sfx, SfxId } from '../engine/sfx';
import { PartnerMarkCanvas } from './PartnerLogoMark';

interface MainMenuProps {
  accent: number;
  settings: SettingsState;
  historyCount: number;
  /** Short description of an unfinished game (null = none). */
  resumeLabel?: string | null;
  onlineResumeLabel?: string | null;
  hostRoomInfo?: {
    roomCode: string;
    roomTag: string;
    connectedPeerName: string | null;
    bluetoothEnabled: boolean;
  } | null;
  onResume?: () => void;
  onOnlineResume?: () => void;
  onOpenHostRoom?: () => void;
  onCloseHostRoom?: () => void;
  onLocal: () => void;
  onBot: () => void;
  onBluetooth: () => void;
  onSettings: () => void;
  onAbout: () => void;
  onOpenHistory: () => void;
}

export function NeonButton({
  label,
  icon,
  accent,
  primary = false,
  onClick,
  className = '',
}: {
  label: string;
  icon?: ReactNode;
  accent: number;
  primary?: boolean;
  onClick: () => void;
  className?: string;
}) {
  const bgStyle = primary
    ? {
        background: `linear-gradient(180deg, ${argbToCss(accent)} 0%, ${argbToCss(lerpColor(accent, 0xff000000, 0.36))} 100%)`,
        borderColor: argbToCss(lerpColor(accent, 0xffffffff, 0.55)),
        color: '#070B0C',
        boxShadow: `0 6px 24px ${argbToCss(withAlpha(accent, 90))}`,
      }
    : {
        background: 'linear-gradient(180deg, rgba(28, 37, 40, 0.92) 0%, rgba(10, 14, 15, 0.96) 100%)',
        borderColor: argbToCss(withAlpha(accent, 180)),
        color: '#FFFFFF',
      };

  return (
    <button
      type="button"
      onClick={() => {
        Sfx.unlock();
        Sfx.play(SfxId.CLICK);
        onClick();
      }}
      style={bgStyle}
      className={`w-full rounded-[14px] border font-bold tracking-[0.03em] transition-all duration-150 hover:brightness-110 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70 cursor-pointer flex items-center justify-center gap-2.5 whitespace-nowrap px-4 ${
        primary ? 'h-[52px] text-[17px]' : 'h-[48px] text-[15px]'
      } ${className}`}
    >
      {icon && <span className="shrink-0 flex items-center">{icon}</span>}
      <span>{label}</span>
    </button>
  );
}

export function MainMenu({
  accent,
  settings,
  historyCount,
  resumeLabel,
  onlineResumeLabel,
  hostRoomInfo,
  onResume,
  onOnlineResume,
  onOpenHostRoom,
  onCloseHostRoom,
  onLocal,
  onBot,
  onBluetooth,
  onSettings,
  onAbout,
  onOpenHistory,
}: MainMenuProps) {
  const accentCss = argbToCss(accent);
  const glowCss = argbToCss(withAlpha(accent, 210));

  return (
    <div className="relative w-full h-full flex flex-col items-center overflow-hidden bg-[#05070A]">
      <img
        src="/assets/menu_bg.jpg"
        alt="The Sovereign"
        className="absolute inset-0 w-full h-full object-cover object-center pointer-events-none scale-[1.01]"
      />
      {/* Directional & radial scrim so centerpiece art breathes on desktop while bottom controls stay crisp */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            'radial-gradient(circle at 50% 34%, rgba(4,7,9,0.06) 0%, rgba(4,7,9,0.58) 72%, rgba(2,4,5,0.88) 100%)',
        }}
      />
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            'linear-gradient(180deg, rgba(2,4,5,0.52) 0%, rgba(2,4,5,0.08) 32%, rgba(2,4,5,0.18) 54%, rgba(2,4,5,0.88) 84%, rgba(2,4,5,0.96) 100%)',
        }}
      />

      <div
        className="relative z-10 w-full h-full max-w-[520px] mx-auto flex flex-col items-center px-6"
        style={{
          paddingTop: 'calc(var(--sat) + 1.5rem)',
          paddingBottom: 'calc(var(--sab) + 1rem)',
        }}
      >
        <div className="flex flex-col items-center text-center">
          <h1
            className="font-display text-[28px] sm:text-[34px] font-black tracking-[0.12em] text-center uppercase"
            style={{
              color: accentCss,
              textShadow: `0 0 18px ${glowCss}, 0 2px 12px rgba(0,0,0,0.9)`,
            }}
          >
            THE SOVEREIGN
          </h1>
          <p className="text-[13px] font-medium text-[#D2DCE0] tracking-[0.06em] mt-1 drop-shadow">
            หมากรุกไซไฟนีออน 2.5D • {settings.fideRules ? 'กติกาหมากรุกสากล (FIDE)' : 'กติกา Sovereign (กินคิงชนะทันที)'}
          </p>
        </div>

        <div className="flex-1" />

        {/* Primary Menu Card */}
        <div
          className={`w-full max-w-[380px] rounded-[20px] border p-3.5 sm:p-4 shadow-2xl ${
            settings.hudGlassBlur ? 'backdrop-blur-md' : ''
          }`}
          style={{
            background: settings.hudGlassBlur
              ? 'linear-gradient(180deg, rgba(16, 23, 25, 0.80) 0%, rgba(7, 10, 11, 0.90) 100%)'
              : 'linear-gradient(180deg, rgba(16, 23, 25, 0.94) 0%, rgba(7, 10, 11, 0.97) 100%)',
            borderColor: argbToCss(withAlpha(accent, 110)),
            boxShadow: `0 18px 48px rgba(0,0,0,0.65), 0 0 26px ${argbToCss(withAlpha(accent, 28))}`,
          }}
        >
          <div className="flex flex-col gap-2.5">
            {hostRoomInfo && onOpenHostRoom && (
              <div className="rounded-[13px] border border-emerald-400/45 bg-emerald-950/35 px-3 py-2.5 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[12.5px] font-black text-emerald-200 flex items-center gap-1.5 truncate">
                    <Bluetooth className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    <span>
                      {hostRoomInfo.connectedPeerName
                        ? `เชื่อมต่อกับ ${hostRoomInfo.connectedPeerName} อยู่`
                        : `ห้องเปิดอยู่ (#${hostRoomInfo.roomTag} • รหัส ${hostRoomInfo.roomCode})`}
                    </span>
                  </div>
                  <div className="text-[11px] text-emerald-100/80 truncate mt-0.5">
                    {hostRoomInfo.bluetoothEnabled
                      ? 'เพื่อนที่เคยเข้าแล้วกดกลับเข้ามาได้ทันที'
                      : 'บลูทูธปิดอยู่ — เปิดบลูทูธเพื่อให้เพื่อนเข้าห้องได้'}
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      Sfx.unlock();
                      Sfx.play(SfxId.CLICK);
                      onOpenHostRoom();
                    }}
                    style={{ backgroundColor: accentCss, color: '#070B0C' }}
                    className="h-[32px] px-2.5 rounded-[8px] text-[12px] font-black cursor-pointer active:scale-95"
                  >
                    เข้าห้อง
                  </button>
                  {onCloseHostRoom && (
                    <button
                      type="button"
                      onClick={() => {
                        Sfx.unlock();
                        Sfx.play(SfxId.CLICK);
                        onCloseHostRoom();
                      }}
                      className="h-[32px] px-2.5 rounded-[8px] border border-red-400/45 bg-red-950/40 text-[11.5px] font-bold text-red-200 cursor-pointer active:scale-95"
                    >
                      ปิด
                    </button>
                  )}
                </div>
              </div>
            )}
            {onlineResumeLabel && onOnlineResume && (
              <NeonButton
                label={onlineResumeLabel}
                icon={<RefreshCw className="w-[18px] h-[18px]" />}
                accent={accent}
                primary
                onClick={onOnlineResume}
              />
            )}
            {resumeLabel && onResume && (
              <NeonButton
                label={resumeLabel}
                icon={<Play className="w-[18px] h-[18px]" />}
                accent={accent}
                primary={!onlineResumeLabel}
                onClick={onResume}
              />
            )}
            <NeonButton
              label="เล่น 2 คนในเครื่องเดียว"
              icon={<Users className="w-[18px] h-[18px]" />}
              accent={accent}
              primary={!resumeLabel && !onlineResumeLabel}
              onClick={onLocal}
            />
            <NeonButton
              label="เล่นกับบอท (AI)"
              icon={<Bot className="w-[18px] h-[18px]" />}
              accent={accent}
              onClick={onBot}
            />
            <NeonButton
              label="เล่นผ่านบลูทูธ"
              icon={<Bluetooth className="w-[18px] h-[18px]" />}
              accent={accent}
              onClick={onBluetooth}
            />
            <div className="grid grid-cols-2 gap-2">
              <NeonButton
                label="ตั้งค่า"
                icon={<Settings className="w-4 h-4" />}
                accent={accent}
                onClick={onSettings}
                className="!h-[46px] !text-[14px]"
              />
              <NeonButton
                label="เกี่ยวกับแอพ"
                icon={<Info className="w-4 h-4" />}
                accent={accent}
                onClick={onAbout}
                className="!h-[46px] !text-[14px]"
              />
            </div>
          </div>

          {/* Quick Utility Row */}
          <div className="grid grid-cols-3 gap-1.5 mt-2.5 pt-2.5 border-t border-white/10">
            <button
              type="button"
              onClick={() => {
                Sfx.unlock();
                Sfx.play(SfxId.CLICK);
                Prefs.update({ fideRules: !settings.fideRules });
              }}
              className="h-[36px] rounded-[10px] border border-white/15 bg-white/[0.04] hover:bg-white/[0.08] px-2 text-[11.5px] font-semibold text-[#D6E0E2] transition-colors cursor-pointer whitespace-nowrap truncate"
              title="สลับกติกาเกม"
            >
              {settings.fideRules ? 'กติกา: FIDE' : 'กติกา: เดิม'}
            </button>

            <button
              type="button"
              onClick={() => {
                Sfx.unlock();
                const next = !settings.sound;
                Prefs.update({ sound: next });
                if (next) Sfx.play(SfxId.CLICK);
              }}
              className="h-[36px] rounded-[10px] border border-white/15 bg-white/[0.04] hover:bg-white/[0.08] px-2 text-[11.5px] font-semibold text-[#D6E0E2] transition-colors cursor-pointer flex items-center justify-center gap-1.5 whitespace-nowrap"
            >
              {settings.sound ? (
                <Volume2 className="w-3.5 h-3.5 shrink-0" style={{ color: accentCss }} />
              ) : (
                <VolumeX className="w-3.5 h-3.5 shrink-0 text-[#8E999B]" />
              )}
              <span>{settings.sound ? 'เสียง: เปิด' : 'เสียง: ปิด'}</span>
            </button>

            <button
              type="button"
              disabled={historyCount === 0}
              onClick={() => {
                Sfx.unlock();
                Sfx.play(SfxId.CLICK);
                onOpenHistory();
              }}
              className={`h-[36px] rounded-[10px] border border-white/15 bg-white/[0.04] px-2 text-[11.5px] font-semibold transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap ${
                historyCount > 0
                  ? 'text-[#D6E0E2] hover:bg-white/[0.08] cursor-pointer'
                  : 'text-[#5A6669] opacity-55 cursor-not-allowed'
              }`}
            >
              <History className="w-3.5 h-3.5 shrink-0" style={historyCount > 0 ? { color: accentCss } : undefined} />
              <span className="tabular-nums">สถิติ ({historyCount})</span>
            </button>
          </div>
        </div>

        <div className="flex items-center justify-center gap-3 pt-3">
          <PartnerMarkCanvas mark="TUM" width={76} height={38} />
          <PartnerMarkCanvas mark="CLAUDE" width={44} height={38} />
          <PartnerMarkCanvas mark="AISTUDIO" width={40} height={38} />
          <PartnerMarkCanvas mark="GITHUB" width={40} height={38} />
        </div>

        <div className="text-[11px] font-mono-num text-[#A8B2BA] tracking-[0.06em] pt-0.5">
          v{APP_VERSION}
        </div>
      </div>
    </div>
  );
}
