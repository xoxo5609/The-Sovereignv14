import { useRef, useState } from 'react';
import { Bluetooth, ChevronRight, Palette, RefreshCw, Trash2 } from 'lucide-react';
import {
  APP_VERSION,
  BOARD_THEMES,
  GLOW_COLORS,
  GLOW_COLOR_NAMES,
  PIECE_SKINS,
  Prefs,
  SettingsState,
  TIME_STEPS,
  accentOf,
  argbToCss,
  formatSeconds,
} from '../engine/prefs';
import { lerpColor, withAlpha } from '../engine/fx';
import { Sfx, SfxId } from '../engine/sfx';
import { effectStyleOf } from '../engine/effectStyles';
import { NeonButton } from './MainMenu';
import { AppearanceModal } from './ThemeSkinSelector';

function SectionTitle({ text, accent }: { text: string; accent: number }) {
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

function Card({ accent, children }: { accent: number; children: React.ReactNode }) {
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

function Divider() {
  return <div className="h-px bg-white/15 my-2.5" />;
}

function SwitchRow({
  accent,
  title,
  sub,
  checked,
  onChange,
}: {
  accent: number;
  title: string;
  sub: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-3 py-0.5">
      <div>
        <div className="text-[15px] font-bold text-white">{title}</div>
        <div className="text-[11.5px] text-[#8E999B] mt-0.5 leading-snug">{sub}</div>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => {
          Sfx.play(SfxId.CLICK);
          onChange(!checked);
        }}
        className="relative w-[48px] h-[26px] rounded-full shrink-0 transition-colors cursor-pointer"
        style={{
          backgroundColor: checked ? argbToCss(withAlpha(accent, 110)) : '#2A3134',
        }}
      >
        <span
          className="block w-[20px] h-[20px] rounded-full transition-transform duration-150"
          style={{
            backgroundColor: checked ? argbToCss(accent) : '#8E999B',
            transform: checked ? 'translateX(25px)' : 'translateX(3px)',
          }}
        />
      </button>
    </div>
  );
}

function SegmentedRow({
  accent,
  title,
  sub,
  options,
  selected,
  onPick,
}: {
  accent: number;
  title: string;
  sub: string;
  options: [string, string];
  selected: number;
  onPick: (i: number) => void;
}) {
  return (
    <div>
      <div className="text-[15px] font-bold text-white">{title}</div>
      <div className="text-[11.5px] text-[#8E999B] mt-0.5 mb-2.5">{sub}</div>
      <div className="grid grid-cols-2 gap-1.5">
        {options.map((name, i) => {
          const on = i === selected;
          return (
            <button
              key={name}
              type="button"
              onClick={() => {
                Sfx.play(SfxId.CLICK);
                onPick(i);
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
              className="h-[42px] rounded-[10px] border text-[14px] font-bold transition-transform active:scale-[0.96] cursor-pointer"
            >
              {name}
            </button>
          );
        })}
      </div>
    </div>
  );
}

// (Old 4-color PieceColorRow replaced by PieceSkinGrid in ThemeSkinSelector.tsx)

function ColorPickerRow({
  title,
  sub,
  selected,
  onPick,
}: {
  title: string;
  sub: string;
  selected: number;
  onPick: (i: number) => void;
}) {
  return (
    <div>
      <div className="text-[15px] font-bold text-white">{title}</div>
      <div className="text-[11.5px] text-[#8E999B] mt-0.5 mb-2">{sub}</div>
      <div className="flex items-center gap-2.5 pb-0.5">
        {GLOW_COLORS.map((col, i) => {
          const on = i === selected;
          return (
            <button
              key={GLOW_COLOR_NAMES[i]}
              type="button"
              title={GLOW_COLOR_NAMES[i]}
              onClick={() => {
                Sfx.play(SfxId.CLICK);
                onPick(i);
              }}
              className="w-[34px] h-[34px] rounded-full transition-transform active:scale-90 cursor-pointer"
              style={{
                backgroundColor: argbToCss(col),
                border: `${on ? 3 : 1}px solid ${on ? '#FFFFFF' : argbToCss(withAlpha(col, 150))}`,
              }}
            />
          );
        })}
      </div>
    </div>
  );
}

const RULE_ROWS: [string, boolean][] = [
  ['กินคิง = จบเกมทันที', true],
  ['ระบบรุก / รุกจน', false],
  ['คิงห้ามเดินเข้าช่องที่ถูกโจมตี', false],
  ['เข้าป้อม (Castling)', false],
  ['เก็บเบี้ยผ่าน (En passant)', false],
];

function PickerTriggerRow({
  accentColor,
  icon,
  title,
  sub,
  valueLabel,
  onClick,
}: {
  accentColor: string;
  icon: React.ReactNode;
  title: string;
  sub: string;
  valueLabel: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={() => {
        Sfx.play(SfxId.CLICK);
        onClick();
      }}
      className="w-full rounded-[12px] border px-3 py-2.5 flex items-center justify-between gap-3 text-left transition-all hover:brightness-110 active:scale-[0.985] cursor-pointer"
      style={{
        background: 'linear-gradient(180deg, rgba(28, 37, 40, 0.78) 0%, rgba(10, 14, 15, 0.92) 100%)',
        borderColor: 'rgba(255,255,255,0.14)',
      }}
    >
      <div className="flex items-center gap-2.5 min-w-0">
        <div
          className="w-9 h-9 rounded-[10px] border flex items-center justify-center shrink-0 bg-[#0A0E0F]"
          style={{ borderColor: accentColor, color: accentColor }}
        >
          {icon}
        </div>
        <div className="min-w-0">
          <div className="text-[14.5px] font-bold text-white truncate">{title}</div>
          <div className="text-[11.5px] text-[#8E999B] truncate">{sub}</div>
        </div>
      </div>
      <div className="flex items-center gap-1.5 shrink-0 max-w-[46%]">
        <span className="text-[12px] font-bold truncate" style={{ color: accentColor }}>
          {valueLabel}
        </span>
        <ChevronRight className="w-4 h-4 text-[#8E999B] shrink-0" />
      </div>
    </button>
  );
}

export function SettingsScreen({
  settings,
  onBack,
  onlinePendingLabel,
  onOnlineReconnect,
  onOnlineClearPending,
  onOpenBluetoothSettings,
  onOpenConnectionTest,
  backLabel = 'กลับ',
}: {
  settings: SettingsState;
  onBack: () => void;
  onlinePendingLabel?: string | null;
  onOnlineReconnect?: () => void;
  onOnlineClearPending?: () => void;
  onOpenBluetoothSettings?: () => void;
  onOpenConnectionTest?: () => void;
  backLabel?: string;
}) {
  const [pickerOpen, setPickerOpen] = useState(false);
  const tapCountRef = useRef(0);
  const tapTimerRef = useRef<number | null>(null);
  const accent = accentOf(settings.boardTheme);
  const whiteEffect = effectStyleOf(settings.effectStyleWhite);
  const blackEffect = effectStyleOf(settings.effectStyleBlack);
  const sameEffect = whiteEffect.id === blackEffect.id;

  let stepIdx = 1;
  let bestDiff = Infinity;
  for (let i = 0; i < TIME_STEPS.length; i++) {
    const d = Math.abs(TIME_STEPS[i] - settings.moveSeconds);
    if (d < bestDiff) {
      bestDiff = d;
      stepIdx = i;
    }
  }

  return (
    <div className="relative z-10 w-full h-full flex flex-col">
      {/* Header */}
      <div
        className="w-full max-w-[760px] mx-auto flex items-center px-3 pb-1.5"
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
          ‹  {backLabel}
        </button>
        <h2
          className="flex-1 text-center text-[20px] font-black tracking-[0.06em] text-white"
          style={{ textShadow: `0 0 10px ${argbToCss(accent)}` }}
        >
          ตั้งค่า
        </h2>
        <div className="w-[70px]" />
      </div>

      {/* Scroll Body */}
      <div className="flex-1 overflow-y-auto px-4" style={{ paddingBottom: 'calc(var(--sab) + 2rem)' }}>
        <div className="w-full max-w-[760px] mx-auto">
          <SectionTitle text="กติกาเกม" accent={accent} />
          <Card accent={accent}>
            <SegmentedRow
              accent={accent}
              title="เลือกกติกา"
              sub="สลับกติกาทั้งเกมได้ทันที มีผลตอนเริ่มเกมใหม่"
              options={['กติกาเดิม', 'หมากรุกสากล']}
              selected={settings.fideRules ? 1 : 0}
              onPick={(i) => Prefs.update({ fideRules: i === 1 })}
            />
            <Divider />
            {RULE_ROWS.map(([title, inOriginal]) => {
              const has = settings.fideRules ? !inOriginal : inOriginal;
              return (
                <div key={title} className="flex items-center justify-between py-[6px]">
                  <span className="text-[14px] text-white">{title}</span>
                  <span
                    className="text-[14px]"
                    style={{
                      color: has ? argbToCss(accent) : '#8E999B',
                      fontWeight: has ? 700 : 400,
                    }}
                  >
                    {has ? 'มี' : 'ไม่มี'}
                  </span>
                </div>
              );
            })}
          </Card>

          <SectionTitle text="กระดาน • สกินตัวหมาก • เอฟเฟกต์" accent={accent} />
          <Card accent={accent}>
            <PickerTriggerRow
              accentColor={argbToCss(accent)}
              icon={<Palette className="w-4 h-4" />}
              title="ปรับแต่งกระดาน • สกินหมาก • เอฟเฟกต์"
              sub="กดเข้าไปเพื่อดูตัวอย่างและเลือกครบทั้ง 3 ระบบในหน้าเดียว"
              valueLabel="เลือก / ดูตัวอย่าง"
              onClick={() => setPickerOpen(true)}
            />
            <div className="mt-2 px-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11.5px] text-[#9AA6A9]">
              <span>
                กระดาน: <strong style={{ color: argbToCss(accent) }}>{BOARD_THEMES[settings.boardTheme]?.name}</strong>
              </span>
              <span>
                สกิน: <strong className="text-white">{PIECE_SKINS[settings.pieceSkinWhite]?.name}</strong> / <strong className="text-white">{PIECE_SKINS[settings.pieceSkinBlack]?.name}</strong>
              </span>
              <span>
                เอฟเฟกต์:{' '}
                {sameEffect ? (
                  <strong style={{ color: whiteEffect.primaryHex }}>
                    {whiteEffect.code} · {whiteEffect.thName}
                  </strong>
                ) : (
                  <>
                    <strong style={{ color: whiteEffect.primaryHex }}>ขาว: {whiteEffect.thName}</strong>
                    {' / '}
                    <strong style={{ color: blackEffect.primaryHex }}>ดำ: {blackEffect.thName}</strong>
                  </>
                )}
              </span>
            </div>
            <Divider />
            <SegmentedRow
              accent={accent}
              title="มุมมองกระดานตอนเริ่มเกม"
              sub="ปรับสลับได้ระหว่างเล่นด้วยปุ่มในเกม"
              options={['มองจากด้านบน', '2.5D เอียง']}
              selected={settings.perspective ? 1 : 0}
              onPick={(i) => Prefs.update({ perspective: i === 1 })}
            />
          </Card>

          <SectionTitle text="เวลา" accent={accent} />
          <Card accent={accent}>
            <SwitchRow
              accent={accent}
              title="จำกัดเวลาต่อตา"
              sub="เปิดนาฬิกานับถอยหลังให้ผู้เล่นแต่ละตา (มีผลตอนเริ่มเกมใหม่)"
              checked={settings.timerOn}
              onChange={(v) => Prefs.update({ timerOn: v })}
            />
            <Divider />
            <div>
              <div className="flex items-center justify-between">
                <span className="text-[15px] font-bold text-white">เวลาต่อตา</span>
                <span className="font-mono-num text-[15px] font-bold" style={{ color: argbToCss(accent) }}>
                  {formatSeconds(settings.moveSeconds)}
                </span>
              </div>
              <div className="text-[11.5px] text-[#8E999B] mt-0.5 mb-2">
                ตั้งได้ตั้งแต่ 10 วินาทีถึง 30 นาที  •  หมดเวลาแล้วระบบจะเดินหมากให้เอง
              </div>
              <input
                type="range"
                min={0}
                max={TIME_STEPS.length - 1}
                value={stepIdx}
                onChange={(e) => {
                  const idx = Number(e.target.value);
                  Prefs.update({ moveSeconds: TIME_STEPS[idx] });
                }}
                onMouseUp={() => Sfx.play(SfxId.SELECT)}
                onTouchEnd={() => Sfx.play(SfxId.SELECT)}
                className="w-full cursor-pointer"
                style={{ accentColor: argbToCss(accent) }}
              />
            </div>
          </Card>


          <SectionTitle text="เอฟเฟกต์" accent={accent} />
          <Card accent={accent}>
            <SwitchRow
              accent={accent}
              title="แสดงช่องที่เดินได้"
              sub="จุดเรืองแสง และกรอบสีบอกช่องที่กินหมากได้"
              checked={settings.hints}
              onChange={(v) => Prefs.update({ hints: v })}
            />
            <Divider />
            <SwitchRow
              accent={accent}
              title="ระบบนำทางการเล่น"
              sub="เส้นลูกศรชี้ทางที่ตัวหมากเดินได้จนสุดในแต่ละทิศ"
              checked={settings.guide}
              onChange={(v) => Prefs.update({ guide: v })}
            />
            <Divider />
            <SwitchRow
              accent={accent}
              title="กล้องสั่น"
              sub="สั่นเบา ๆ ตอนลงจอดและตอนกินหมาก"
              checked={settings.shake}
              onChange={(v) => Prefs.update({ shake: v })}
            />
            <Divider />
            <SwitchRow
              accent={accent}
              title="ประกายและเศษอนุภาค"
              sub="ปิดเพื่อให้เครื่องช้าลื่นขึ้น"
              checked={settings.particles}
              onChange={(v) => Prefs.update({ particles: v })}
            />
            <Divider />
            <SwitchRow
              accent={accent}
              title="เอฟเฟกต์สกิลตัวหมาก"
              sub="ออร่าประจำตัว เลเซอร์บิชอป คลื่นกระแทกเรือ ดาวกระจายม้า และท่าปิดเกม"
              checked={settings.pieceFx}
              onChange={(v) => Prefs.update({ pieceFx: v })}
            />
            <Divider />
            <SegmentedRow
              accent={accent}
              title="ระบบการกินหมาก"
              sub="สลับระหว่างระบบเดิม กับโหมดตัวหมากแปลงร่างโจมตีทำลายตัวหมากฝ่ายตรงข้าม"
              options={['ระบบเดิม', 'แปลงร่างโจมตี']}
              selected={settings.captureTransform ? 1 : 0}
              onPick={(i) => Prefs.update({ captureTransform: i === 1 })}
            />
          </Card>

          <SectionTitle text="กราฟิกเสริม 2.5D (GRAPHICS)" accent={accent} />
          <Card accent={accent}>
            <SwitchRow
              accent={accent}
              title="พื้นหลังสนามประลองเคลื่อนไหว"
              sub="ปิดเพื่อใช้รูปพื้นหลังนิ่งลดความร้อน (แนะนำ) หรือเปิดเพื่อแสดงวงแหวนและละอองแสงเคลื่อนไหว"
              checked={settings.gfxArenaBackdrop}
              onChange={(v) => Prefs.update({ gfxArenaBackdrop: v })}
            />
            <Divider />
            <SwitchRow
              accent={accent}
              title="แถบเมนูและปุ่มแบบกระจกเบลอ"
              sub="ปิดเพื่อใช้รูปแบบปกติ (ไม่ต้องเบลอ) ช่วยลดภาระ GPU บนมือถือ"
              checked={settings.hudGlassBlur}
              onChange={(v) => Prefs.update({ hudGlassBlur: v })}
            />
            <Divider />
            <SwitchRow
              accent={accent}
              title="แสงสะท้อนและออร่าตัวหมาก"
              sub="แสงเงาโลหะไหลผ่านตัวหมาก ออร่าคิง/ควีน และวงเตือนเมื่อถูกรุก"
              checked={settings.gfxPieceSheen}
              onChange={(v) => Prefs.update({ gfxPieceSheen: v })}
            />
            <Divider />
            <SwitchRow
              accent={accent}
              title="เอฟเฟกต์พื้นช่องและฉากปิดเกม"
              sub="คลื่นกระเพื่อมตอนลงจอด รอยพลังงานจุดกินหมาก และท่าปิดเกม"
              checked={settings.gfxTileRipple}
              onChange={(v) => Prefs.update({ gfxTileRipple: v })}
            />
            <Divider />
            <SwitchRow
              accent={accent}
              title="ขอบจอเตือนจังหวะสำคัญ"
              sub="แสงเตือนขอบจอเวลาคิงถูกรุก หรือเวลาเดินเหลือต่ำกว่า 10 วินาที"
              checked={settings.gfxEdgeVignette}
              onChange={(v) => Prefs.update({ gfxEdgeVignette: v })}
            />
            <Divider />
            <SwitchRow
              accent={accent}
              title="ปรับระดับคุณภาพกราฟิก"
              sub="เปิดเพื่อปรับความละเอียดและแสงฟุ้ง (ต่ำ / กลาง / สูง) หรือปิดเพื่อใช้โหมดประหยัด"
              checked={settings.gfxQualityEnabled}
              onChange={(v) => Prefs.update({ gfxQualityEnabled: v })}
            />
            {settings.gfxQualityEnabled && (
              <div className="grid grid-cols-3 gap-1.5 mt-2.5">
                {(['ต่ำ', 'กลาง', 'สูง'] as const).map((label, idx) => {
                  const on = settings.gfxQualityLevel === idx;
                  return (
                    <button
                      key={label}
                      type="button"
                      onClick={() => {
                        Sfx.play(SfxId.CLICK);
                        Prefs.update({ gfxQualityLevel: idx });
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
                      className="h-[38px] rounded-[10px] border text-[13px] font-bold transition-transform active:scale-[0.96] cursor-pointer"
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            )}
          </Card>

          <SectionTitle text="ไฟเรืองแสงตัวหมาก" accent={accent} />
          <Card accent={accent}>
            <SwitchRow
              accent={accent}
              title="ไฟไล่ตัวหมาก"
              sub="ไล่แสงทีละตัวของฝั่งที่ถึงตาเดิน จากซ้ายไปขวาแล้ววนกลับ"
              checked={settings.pieceGlow}
              onChange={(v) => Prefs.update({ pieceGlow: v })}
            />
            <Divider />
            <ColorPickerRow
              title="สีไฟฝั่งดำ"
              sub="สีไฟไล่สำหรับตัวหมากฝั่งดำ"
              selected={settings.glowColorBlack}
              onPick={(i) => Prefs.update({ glowColorBlack: i })}
            />
            <Divider />
            <ColorPickerRow
              title="สีไฟฝั่งขาว"
              sub="สีไฟไล่สำหรับตัวหมากฝั่งขาว"
              selected={settings.glowColorWhite}
              onPick={(i) => Prefs.update({ glowColorWhite: i })}
            />
          </Card>

          <SectionTitle text="เสียง" accent={accent} />
          <Card accent={accent}>
            <SwitchRow
              accent={accent}
              title="เสียงเอฟเฟกต์"
              sub="เสียงเมนู เดินหมาก กินหมาก และจบเกม"
              checked={settings.sound}
              onChange={(v) => Prefs.update({ sound: v })}
            />
            <Divider />
            <div>
              <div className="flex items-center justify-between">
                <span className="text-[15px] font-bold text-white">ความดังเสียง</span>
                <span className="font-mono-num text-[14px] font-bold" style={{ color: argbToCss(accent) }}>
                  {settings.volume}%
                </span>
              </div>
              <div className="text-[11.5px] text-[#8E999B] mt-0.5 mb-2">
                ปรับระดับความดังเสียงสังเคราะห์ภายในเกม
              </div>
              <input
                type="range"
                min={0}
                max={100}
                value={settings.volume}
                onChange={(e) => Prefs.update({ volume: Number(e.target.value) })}
                onMouseUp={() => Sfx.play(SfxId.SELECT)}
                onTouchEnd={() => Sfx.play(SfxId.SELECT)}
                className="w-full cursor-pointer"
                style={{ accentColor: argbToCss(accent) }}
              />
            </div>
          </Card>

          <SectionTitle text="การเชื่อมต่อบลูทูธ" accent={accent} />
          <Card accent={accent}>
            <div className="space-y-2.5">
              <div>
                <div className="text-[15px] font-bold text-white">ชื่อผู้เล่นในโหมดบลูทูธ</div>
                <div className="text-[11.5px] text-[#8E999B] mt-0.5 mb-2">
                  แสดงให้เพื่อนเห็นตอนสร้างห้องและเข้าร่วมห้อง (ไม่เกิน 16 ตัวอักษร)
                </div>
                <input
                  type="text"
                  maxLength={16}
                  value={settings.displayName}
                  onChange={(e) => Prefs.update({ displayName: e.target.value })}
                  placeholder="ผู้เล่น"
                  className="w-full h-[42px] rounded-[10px] border border-white/20 bg-[#05080A] px-3 text-[14.5px] font-bold text-white focus:outline-none focus:border-white/60"
                />
              </div>

              {onOpenBluetoothSettings && (
                <>
                  <Divider />
                  <button
                    type="button"
                    onClick={() => {
                      Sfx.play(SfxId.CLICK);
                      onOpenBluetoothSettings();
                    }}
                    className="w-full h-[40px] rounded-[10px] border border-white/15 bg-white/[0.04] hover:bg-white/[0.08] text-[13px] font-bold text-white flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Bluetooth className="w-4 h-4 text-sky-400" />
                    <span>ไปที่ตั้งค่าบลูทูธในเครื่อง</span>
                  </button>
                </>
              )}

              {onlinePendingLabel && (
                <>
                  <Divider />
                  <div className="rounded-[10px] border border-amber-400/35 bg-amber-950/30 p-3 space-y-2">
                    <div className="text-[12.5px] font-bold text-amber-200">{onlinePendingLabel}</div>
                    <div className="grid grid-cols-2 gap-2">
                      {onOnlineReconnect && (
                        <button
                          type="button"
                          onClick={() => {
                            Sfx.play(SfxId.CLICK);
                            onOnlineReconnect();
                          }}
                          style={{ backgroundColor: argbToCss(accent), color: '#070B0C' }}
                          className="h-[36px] rounded-[9px] text-[12.5px] font-black flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                          <span>เชื่อมต่อใหม่</span>
                        </button>
                      )}
                      {onOnlineClearPending && (
                        <button
                          type="button"
                          onClick={() => {
                            Sfx.play(SfxId.CLICK);
                            onOnlineClearPending();
                          }}
                          className="h-[36px] rounded-[9px] border border-red-400/45 bg-red-950/35 text-[12.5px] font-bold text-red-200 flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>ล้างห้องค้าง</span>
                        </button>
                      )}
                    </div>
                  </div>
                </>
              )}
            </div>
          </Card>

          <SectionTitle text="ทั่วไป" accent={accent} />
          <Card accent={accent}>
            <SwitchRow
              accent={accent}
              title="แสดงอินโทรตอนเปิดแอพ"
              sub="โลโก้และชื่อผู้พัฒนาตอนเริ่มแอพ (แตะข้ามได้)"
              checked={settings.intro}
              onChange={(v) => Prefs.update({ intro: v })}
            />
          </Card>

          <div className="mt-5">
            <NeonButton
              label="คืนค่าเริ่มต้นทั้งหมด"
              accent={accent}
              onClick={() => Prefs.reset()}
              className="!h-[48px] !text-[14px]"
            />
          </div>

          <div className="mt-5 text-center">
            <button
              type="button"
              onClick={() => {
                if (!onOpenConnectionTest) return;
                tapCountRef.current += 1;
                if (tapTimerRef.current !== null) window.clearTimeout(tapTimerRef.current);
                tapTimerRef.current = window.setTimeout(() => {
                  tapCountRef.current = 0;
                }, 2500);
                if (tapCountRef.current >= 5) {
                  tapCountRef.current = 0;
                  Sfx.play(SfxId.SELECT);
                  onOpenConnectionTest();
                }
              }}
              className="text-[11.5px] font-mono-num text-[#7E8D92] hover:text-white/80 px-3 py-1 cursor-pointer"
            >
              The Sovereign v{APP_VERSION}
            </button>
          </div>
        </div>
      </div>

      {pickerOpen && (
        <AppearanceModal
          accent={accent}
          settings={settings}
          activeBoardTheme={settings.boardTheme}
          initialTab="board"
          onSelectBoardTheme={(themeId) => Prefs.update({ boardTheme: themeId })}
          onClose={() => setPickerOpen(false)}
        />
      )}
    </div>
  );
}
