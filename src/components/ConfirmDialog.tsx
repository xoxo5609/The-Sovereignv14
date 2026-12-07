import { withAlpha } from '../engine/fx';
import { argbToCss } from '../engine/prefs';
import { NeonButton } from './MainMenu';

export function ConfirmDialog({
  accent,
  title,
  message,
  confirmLabel,
  cancelLabel,
  onConfirm,
  onCancel,
  singleButton = false,
}: {
  accent: number;
  title: string;
  message: string;
  confirmLabel: string;
  cancelLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
  /** Show only the confirm button (used for plain notices). */
  singleButton?: boolean;
}) {
  return (
    <div
      className="fixed inset-0 z-50 bg-[#020303]/80 backdrop-blur-md flex items-center justify-center p-5 animate-[fadeIn_0.16s_ease-out]"
      onClick={onCancel}
    >
      <div
        className="w-full max-w-[340px] rounded-[18px] p-5 border-[1.5px] shadow-2xl animate-[modalPop_0.2s_ease-out]"
        style={{
          background: 'linear-gradient(180deg, rgba(26,35,38,0.97) 0%, rgba(6,9,9,0.99) 100%)',
          borderColor: argbToCss(accent),
          boxShadow: `0 24px 60px rgba(0,0,0,0.8), 0 0 24px ${argbToCss(withAlpha(accent, 40))}`,
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <h3
          className="text-[18px] font-bold text-white"
          style={{ textShadow: `0 0 10px ${argbToCss(accent)}` }}
        >
          {title}
        </h3>
        <p className="text-[14px] text-[#B9C4C7] mt-1.5 leading-relaxed">{message}</p>
        <div className="h-px my-4" style={{ backgroundColor: argbToCss(withAlpha(accent, 75)) }} />
        <div className={`grid gap-2.5 ${singleButton ? 'grid-cols-1' : 'grid-cols-2'}`}>
          {!singleButton && (
            <NeonButton label={cancelLabel} accent={accent} onClick={onCancel} className="!h-[44px] !text-[14px]" />
          )}
          <NeonButton label={confirmLabel} accent={accent} primary onClick={onConfirm} className="!h-[44px] !text-[14px]" />
        </div>
      </div>
    </div>
  );
}
