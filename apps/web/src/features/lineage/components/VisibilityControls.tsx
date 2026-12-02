import React from 'react';
import { Globe, Lock } from 'lucide-react';
import type { VisibilityLevel } from '@yunpu/shared';
import { cn } from '../../../lib/utils';

export const VISIBILITY_OPTIONS: ReadonlyArray<{
  value: VisibilityLevel;
  label: string;
}> = [
  { value: 'clan', label: '族内可见' },
  { value: 'public', label: '公开' },
  { value: 'editors_only', label: '仅编辑者' },
];

/**
 * 仅在非默认可见性（editors_only / public）时渲染低调徽章；
 * 默认 clan（族内可见）返回 null 以降低列表视觉噪音（ADR-0042）。
 */
export const VisibilityBadge: React.FC<{
  visibility?: VisibilityLevel | null;
  className?: string;
}> = ({ visibility, className }) => {
  if (visibility === 'editors_only') {
    return (
      <span
        title="仅编辑者可见"
        className={cn(
          'inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[11px] font-medium bg-amber-500/10 text-amber-700 dark:text-amber-400 leading-none shrink-0',
          className,
        )}
      >
        <Lock size={10} aria-hidden="true" />
        <span>私密</span>
      </span>
    );
  }
  if (visibility === 'public') {
    return (
      <span
        title="公开可见"
        className={cn(
          'inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[11px] font-medium bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 leading-none shrink-0',
          className,
        )}
      >
        <Globe size={10} aria-hidden="true" />
        <span>公开</span>
      </span>
    );
  }
  return null;
};

interface VisibilityPickerProps {
  value: VisibilityLevel;
  onChange: (value: VisibilityLevel) => void;
  disabled?: boolean;
  lockedReason?: string;
  id?: string;
}

/** 紧凑 3 档可见性分段选择器（族内可见 / 公开 / 仅编辑者）。 */
export const VisibilityPicker: React.FC<VisibilityPickerProps> = ({
  value,
  onChange,
  disabled = false,
  lockedReason,
  id,
}) => {
  return (
    <div id={id} className="space-y-1">
      <div
        role="radiogroup"
        aria-label="可见范围"
        className="inline-flex rounded-md border border-border bg-[var(--surface-subtle)] p-0.5"
      >
        {VISIBILITY_OPTIONS.map((opt) => {
          const active = value === opt.value;
          return (
            <button
              key={opt.value}
              type="button"
              role="radio"
              aria-checked={active}
              disabled={disabled}
              onClick={() => onChange(opt.value)}
              className={cn(
                'px-2.5 py-1 rounded text-[12px] font-medium transition-colors cursor-pointer disabled:cursor-not-allowed',
                active
                  ? 'bg-card text-foreground shadow-xs'
                  : 'text-muted-foreground hover:text-foreground',
                disabled && !active && 'opacity-45',
              )}
            >
              {opt.label}
            </button>
          );
        })}
      </div>
      {lockedReason && (
        <p className="text-[11.5px] text-muted-foreground">{lockedReason}</p>
      )}
    </div>
  );
};
