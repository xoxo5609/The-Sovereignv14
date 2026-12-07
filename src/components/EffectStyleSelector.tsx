import { useEffect, useRef, useState } from 'react';
import { ArrowLeftRight, Check, Sparkles } from 'lucide-react';
import {
  EFFECT_STYLES,
  EffectStyleId,
  EffectStyleMeta,
  PreviewPhase,
  effectStyleOf,
  renderEffectPreview,
} from '../engine/effectStyles';
import { withAlpha } from '../engine/fx';
import { argbToCss } from '../engine/prefs';
import { Sfx, SfxId } from '../engine/sfx';

function MiniEffectCanvas({
  styleId,
  active,
}: {
  styleId: EffectStyleId;
  active: boolean;
}) {
  const ref = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = 132;
    const h = 72;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);

    let rafId = 0;
    const phaseOffset = styleId * 0.9;
    const draw = (now: number) => {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      renderEffectPreview(ctx, styleId, w, h, now / 1000 + phaseOffset, 'auto');
      rafId = requestAnimationFrame(draw);
    };
    rafId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafId);
  }, [styleId, active]);

  return (
    <canvas
      ref={ref}
      className="w-full h-[64px] rounded-[8px] border border-white/10 block bg-[#05080A]"
    />
  );
}

function LiveEffectPreviewBox({
  styleMeta,
  sideLabel,
}: {
  styleMeta: EffectStyleMeta;
  sideLabel?: string;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [phase, setPhase] = useState<PreviewPhase>('auto');

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    const draw = (now: number) => {
      const parent = canvas.parentElement;
      const cssW = parent ? parent.clientWidth : 340;
      const cssH = 132;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const pw = Math.round(cssW * dpr);
      const ph = Math.round(cssH * dpr);
      if (canvas.width !== pw || canvas.height !== ph) {
        canvas.width = pw;
        canvas.height = ph;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      renderEffectPreview(ctx, styleMeta.id, cssW, cssH, now / 1000, phase);
      rafId = requestAnimationFrame(draw);
    };
    rafId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafId);
  }, [styleMeta.id, phase]);

  const phaseButtons: { id: PreviewPhase; label: string; sfx?: 'select' | 'move' | 'capture' }[] = [
    { id: 'auto', label: 'เล่นอัตโนมัติ' },
    { id: 'select', label: 'เลือกหมาก', sfx: 'select' },
    { id: 'move', label: 'เดินหมาก', sfx: 'move' },
    { id: 'capture', label: 'กินหมาก', sfx: 'capture' },
  ];

  return (
    <div
      className="rounded-[12px] border p-2.5 mb-3"
      style={{
        background: 'linear-gradient(180deg, rgba(16, 22, 26, 0.96) 0%, rgba(7, 10, 12, 0.98) 100%)',
        borderColor: argbToCss(withAlpha(styleMeta.accentArgb, 130)),
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-[12px]">
            {sideLabel && (
              <span className="px-1.5 py-0.5 rounded-[5px] bg-white/10 text-white text-[10.5px] font-bold">
                {sideLabel}
              </span>
            )}
            <span className="font-display font-bold tracking-[0.08em]" style={{ color: styleMeta.primaryHex }}>
              {styleMeta.code} — {styleMeta.name}
            </span>
            <span className="text-[#8E999B]">·</span>
            <span className="text-white/90 font-semibold">{styleMeta.thName}</span>
          </div>
          <p className="text-[11px] text-[#9AA6A9] mt-0.5 truncate">{styleMeta.shortDesc}</p>
        </div>

        <div className="flex items-center gap-1 bg-[#080C0E] p-1 rounded-[9px] border border-white/10">
          {phaseButtons.map((btn) => {
            const on = phase === btn.id;
            return (
              <button
                key={btn.id}
                type="button"
                onClick={() => {
                  Sfx.unlock();
                  setPhase(btn.id);
                  if (btn.sfx) {
                    Sfx.playEffect(btn.sfx, styleMeta.id);
                  }
                }}
                className="h-[28px] px-2.5 rounded-[6px] text-[11px] font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                style={
                  on
                    ? {
                        backgroundColor: styleMeta.primaryHex,
                        color: '#050809',
                      }
                    : {
                        color: '#A9B5B8',
                      }
                }
              >
                {btn.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="relative w-full h-[132px] rounded-[9px] overflow-hidden border border-white/10">
        <canvas ref={canvasRef} className="w-full h-full block" />
      </div>
    </div>
  );
}

export function EffectStyleGrid({
  styleWhite,
  styleBlack,
  accent,
  onPickBoth,
  onPickWhite,
  onPickBlack,
  onSwap,
  showLivePreview = true,
}: {
  styleWhite: number;
  styleBlack: number;
  accent: number;
  onPickBoth: (id: EffectStyleId) => void;
  onPickWhite: (id: EffectStyleId) => void;
  onPickBlack: (id: EffectStyleId) => void;
  onSwap?: () => void;
  showLivePreview?: boolean;
}) {
  const [target, setTarget] = useState<'both' | 'white' | 'black'>('both');
  const accentCss = argbToCss(accent);

  const previewMeta =
    target === 'black' ? effectStyleOf(styleBlack) : effectStyleOf(styleWhite);

  const whiteMeta = effectStyleOf(styleWhite);
  const blackMeta = effectStyleOf(styleBlack);
  const sideLabel =
    target === 'white'
      ? 'ฝั่งขาว'
      : target === 'black'
        ? 'ฝั่งดำ'
        : styleWhite === styleBlack
          ? 'ทั้ง 2 ฝั่ง'
          : 'ตัวอย่างฝั่งขาว';

  const handlePick = (id: EffectStyleId) => {
    Sfx.unlock();
    Sfx.playEffect('select', id);
    if (target === 'both') onPickBoth(id);
    else if (target === 'white') onPickWhite(id);
    else onPickBlack(id);
  };

  return (
    <div>
      {/* Target selector tabs + swap White/Black effects */}
      <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
        <div className="grid grid-cols-3 gap-1 p-1 rounded-[10px] bg-[#0A0E0F] border border-white/10 flex-1 min-w-[230px]">
          {(
            [
              ['both', 'ใช้ทั้ง 2 ฝั่ง'],
              ['white', 'เฉพาะฝั่งขาว'],
              ['black', 'เฉพาะฝั่งดำ'],
            ] as const
          ).map(([key, label]) => {
            const on = target === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => {
                  Sfx.play(SfxId.CLICK);
                  setTarget(key);
                }}
                className="h-[34px] px-2 rounded-[7px] text-[12px] font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                style={
                  on
                    ? {
                        backgroundColor: accentCss,
                        color: '#070B0C',
                      }
                    : {
                        color: '#9AA6A9',
                      }
                }
              >
                {label}
              </button>
            );
          })}
        </div>

        {onSwap && (
          <button
            type="button"
            onClick={() => {
              Sfx.play(SfxId.CLICK);
              onSwap();
            }}
            className="h-[42px] px-3 rounded-[10px] border text-[12px] font-bold text-white flex items-center gap-1.5 hover:brightness-110 active:scale-95 cursor-pointer whitespace-nowrap shrink-0"
            style={{
              background: 'linear-gradient(180deg, #20292B 0%, #0A0E0F 100%)',
              borderColor: argbToCss(withAlpha(accent, 110)),
            }}
          >
            <ArrowLeftRight className="w-3.5 h-3.5 shrink-0" style={{ color: accentCss }} />
            <span>สลับขาว-ดำ</span>
          </button>
        )}
      </div>

      {/* Quick current white/black summary strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5 mb-2.5 rounded-[9px] bg-[#0B1012] border border-white/10 text-[11.5px]">
        <div className="flex items-center gap-1.5">
          <span className="inline-block w-2.5 h-2.5 rounded-full bg-white border border-white/40" />
          <span className="text-[#9AA6A9]">ฝั่งขาว:</span>
          <strong style={{ color: whiteMeta.primaryHex }}>
            {whiteMeta.code} · {whiteMeta.thName}
          </strong>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="inline-block w-2.5 h-2.5 rounded-full bg-[#1C2326] border border-white/45" />
          <span className="text-[#9AA6A9]">ฝั่งดำ:</span>
          <strong style={{ color: blackMeta.primaryHex }}>
            {blackMeta.code} · {blackMeta.thName}
          </strong>
        </div>
      </div>

      {showLivePreview && <LiveEffectPreviewBox styleMeta={previewMeta} sideLabel={sideLabel} />}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2">
        {EFFECT_STYLES.map((item) => {
          const isWhite = item.id === whiteMeta.id;
          const isBlack = item.id === blackMeta.id;
          const active =
            target === 'both' ? isWhite && isBlack : target === 'white' ? isWhite : isBlack;
          const partialSide = target === 'both' && isWhite !== isBlack;

          return (
            <button
              key={item.key}
              type="button"
              onClick={() => handlePick(item.id)}
              className="relative rounded-[12px] border p-2.5 flex flex-col items-stretch text-left transition-all hover:brightness-110 active:scale-[0.98] cursor-pointer"
              style={{
                background:
                  active || partialSide
                    ? `linear-gradient(180deg, ${argbToCss(withAlpha(item.accentArgb, active ? 42 : 24))} 0%, #090D0E 100%)`
                    : 'linear-gradient(180deg, #182023 0%, #080C0D 100%)',
                borderColor: active
                  ? item.primaryHex
                  : partialSide
                    ? argbToCss(withAlpha(item.accentArgb, 165))
                    : 'rgba(255,255,255,0.12)',
                borderWidth: active ? '2px' : '1px',
                boxShadow: active ? `0 0 16px ${argbToCss(withAlpha(item.accentArgb, 60))}` : 'none',
              }}
            >
              {active && (
                <span
                  className="absolute top-2 right-2 w-5 h-5 rounded-full flex items-center justify-center z-10 shadow"
                  style={{ backgroundColor: item.primaryHex, color: '#050809' }}
                  aria-label="กำลังใช้งาน"
                >
                  <Check className="w-3 h-3 stroke-[3]" />
                </span>
              )}

              {partialSide && (
                <span
                  className="absolute top-2 right-2 px-1.5 py-0.5 rounded-[5px] text-[10px] font-bold z-10 border"
                  style={{
                    backgroundColor: isWhite ? '#F4F7F8' : '#101618',
                    color: isWhite ? '#050809' : '#FFFFFF',
                    borderColor: item.primaryHex,
                  }}
                >
                  {isWhite ? 'ขาว' : 'ดำ'}
                </span>
              )}

              <MiniEffectCanvas styleId={item.id} active={active || partialSide} />

              <div className="mt-2 min-w-0">
                <div className="flex items-center gap-1.5 text-[10.5px] font-bold tracking-[0.06em]" style={{ color: item.primaryHex }}>
                  <Sparkles className="w-3 h-3 shrink-0" />
                  <span className="truncate">{item.code}</span>
                  <span className="text-[#6F7B7E]">·</span>
                  <span className="text-[#B8C4C7]">{item.badgeText}</span>
                </div>
                <div
                  className="text-[12.5px] font-black mt-0.5 truncate"
                  style={{ color: active || partialSide ? '#FFFFFF' : '#E2EAEC' }}
                >
                  {item.name}
                </div>
                <div className="text-[11px] font-semibold mt-0.5 truncate" style={{ color: active ? accentCss : '#9AA6A9' }}>
                  {item.thName}
                </div>
                <p className="text-[10.5px] text-[#849093] mt-1 leading-snug line-clamp-2">
                  {item.shortDesc}
                </p>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
