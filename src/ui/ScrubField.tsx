import { useEffect, useRef, useState } from 'react';
import { RotateCcw } from 'lucide-react';

export interface ScrubFieldProps {
  label: string;
  min: number;
  max: number;
  step: number;
  value: number;
  defaultValue: number;
  unit?: string;
  hint?: string;
  variant?: 'inline' | 'stacked' | 'capsule';
  decimals?: number;
  disabled?: boolean;
  onChange: (nextValue: number) => void;
}

export function ScrubField({
  label,
  min,
  max,
  step,
  value,
  defaultValue,
  unit = '',
  hint,
  variant = 'inline',
  decimals,
  disabled = false,
  onChange,
}: ScrubFieldProps) {
  const [dragging, setDragging] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [showHint, setShowHint] = useState(false);
  const hoverTimerRef = useRef<number | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const inferredDecimals =
    decimals ?? (step < 0.05 ? 2 : step < 1 ? 1 : 0);

  const clampAndStep = (raw: number) => {
    const clamped = Math.max(min, Math.min(max, raw));
    const stepped = Math.round((clamped - min) / step) * step + min;
    return Number(stepped.toFixed(inferredDecimals));
  };

  const pct = Math.max(0, Math.min(100, ((value - min) / Math.max(0.0001, max - min)) * 100));
  const formatted = `${value.toFixed(inferredDecimals)}${unit}`;
  const isModified = Math.abs(value - defaultValue) > step * 0.4;

  useEffect(() => {
    if (editing && inputRef.current) {
      inputRef.current.focus();
      inputRef.current.select();
    }
  }, [editing]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (disabled || editing || e.button !== 0) return;
    if (e.metaKey || e.ctrlKey) {
      e.preventDefault();
      onChange(clampAndStep(defaultValue));
      return;
    }

    e.preventDefault();
    const startX = e.clientX;
    const startVal = value;
    const span = max - min;
    setDragging(true);

    const onMove = (m: PointerEvent) => {
      const dx = m.clientX - startX;
      const mult = m.shiftKey ? 0.1 : m.altKey ? 5.0 : 1.0;
      const delta = (dx / 150) * span * mult;
      onChange(clampAndStep(startVal + delta));
    };

    const onUp = () => {
      setDragging(false);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const commitDraft = () => {
    const parsed = parseFloat(draft.replace(/[^0-9.-]/g, ''));
    if (!Number.isNaN(parsed)) {
      onChange(clampAndStep(parsed));
    }
    setEditing(false);
  };

  const radiusClass = variant === 'capsule' ? 'rounded-full' : 'rounded-[12px]';

  return (
    <div
      className="relative"
      onMouseEnter={() => {
        if (!hint) return;
        hoverTimerRef.current = window.setTimeout(() => setShowHint(true), 600);
      }}
      onMouseLeave={() => {
        if (hoverTimerRef.current) clearTimeout(hoverTimerRef.current);
        setShowHint(false);
      }}
    >
      <div
        role="slider"
        tabIndex={disabled ? -1 : 0}
        aria-label={label}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={value}
        data-scrub-field="true"
        onPointerDown={handlePointerDown}
        onDoubleClick={() => {
          if (disabled) return;
          setDraft(value.toFixed(inferredDecimals));
          setEditing(true);
        }}
        onContextMenu={(e) => {
          e.preventDefault();
          if (!disabled) onChange(clampAndStep(defaultValue));
        }}
        onKeyDown={(e) => {
          if (disabled || editing) return;
          const mult = e.shiftKey ? 5 : 1;
          if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
            e.preventDefault();
            onChange(clampAndStep(value + step * mult));
          } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
            e.preventDefault();
            onChange(clampAndStep(value - step * mult));
          } else if (e.key === 'Enter') {
            setDraft(value.toFixed(inferredDecimals));
            setEditing(true);
          }
        }}
        style={{
          background: 'var(--glass-in)',
          borderColor: dragging ? 'var(--accent)' : 'var(--stroke)',
          boxShadow: dragging ? '0 0 0 3px var(--accent-soft)' : undefined,
        }}
        className={`group relative overflow-hidden border select-none transition-colors ${radiusClass} ${
          disabled ? 'opacity-45 pointer-events-none' : 'cursor-ew-resize'
        } ${
          variant === 'stacked'
            ? 'flex flex-col justify-between px-3 py-2 min-h-[54px]'
            : variant === 'capsule'
              ? 'flex items-center justify-between gap-2.5 px-3.5 h-[40px] min-w-[126px]'
              : 'flex items-center justify-between gap-2 px-3 h-[38px]'
        }`}
      >
        {/* Liquid translucent gradient fill */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 left-0 transition-[width] duration-75"
          style={{
            width: `${pct}%`,
            background: dragging
              ? 'linear-gradient(90deg, var(--accent-soft), rgba(255,255,255,0.16))'
              : 'linear-gradient(90deg, rgba(255,255,255,0.06), rgba(255,255,255,0.13))',
          }}
        />

        {variant === 'stacked' ? (
          <>
            <div className="relative z-10 flex items-center justify-between">
              <span className="text-[11px] font-medium text-[var(--text-2)]">{label}</span>
              {isModified && !editing && (
                <button
                  type="button"
                  title="Reset to default"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    onChange(clampAndStep(defaultValue));
                  }}
                  className="opacity-0 group-hover:opacity-75 hover:!opacity-100 text-[var(--text-2)] transition-opacity"
                >
                  <RotateCcw className="h-2.5 w-2.5" />
                </button>
              )}
            </div>
            <div className="relative z-10 mt-0.5 flex items-baseline justify-between">
              {editing ? (
                <input
                  ref={inputRef}
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  onBlur={commitDraft}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') commitDraft();
                    if (e.key === 'Escape') setEditing(false);
                  }}
                  className="font-mono-num w-full bg-transparent text-[13px] font-semibold text-[var(--text)] outline-none"
                />
              ) : (
                <span className="font-mono-num text-[13px] font-semibold text-[var(--text)]">
                  {formatted}
                </span>
              )}
            </div>
          </>
        ) : (
          <>
            <span className="relative z-10 text-[12px] font-medium whitespace-nowrap text-[var(--text-2)]">
              {label}
            </span>
            <div className="relative z-10 flex items-center gap-1.5">
              {isModified && !editing && (
                <button
                  type="button"
                  title="Reset to default"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    onChange(clampAndStep(defaultValue));
                  }}
                  className="opacity-0 group-hover:opacity-75 hover:!opacity-100 text-[var(--text-3)] transition-opacity"
                >
                  <RotateCcw className="h-3 w-3" />
                </button>
              )}
              {editing ? (
                <input
                  ref={inputRef}
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  onBlur={commitDraft}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') commitDraft();
                    if (e.key === 'Escape') setEditing(false);
                  }}
                  className="font-mono-num w-14 bg-transparent text-right text-[12px] font-semibold text-[var(--text)] outline-none"
                />
              ) : (
                <span className="font-mono-num text-[12px] font-semibold whitespace-nowrap text-[var(--text)]">
                  {formatted}
                </span>
              )}
            </div>
          </>
        )}
      </div>

      {/* Dragging live value tooltip */}
      {dragging && (
        <div className="glass font-mono-num pointer-events-none absolute -top-9 left-1/2 z-50 -translate-x-1/2 rounded-full px-2.5 py-1 text-[11px] font-medium whitespace-nowrap text-[var(--text)]">
          {formatted}
        </div>
      )}

      {/* 600ms hover explanation tooltip */}
      {showHint && !dragging && !editing && hint && (
        <div className="glass pointer-events-none absolute -top-10 left-1/2 z-50 w-max max-w-[230px] -translate-x-1/2 rounded-[10px] px-2.5 py-1.5 text-[11px] leading-snug text-[var(--text-2)]">
          {hint}
        </div>
      )}
    </div>
  );
}
