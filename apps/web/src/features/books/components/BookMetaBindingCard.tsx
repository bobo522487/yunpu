import React from 'react';
import type { FrontMatterDraftState } from '../domain/frontMatterDraft';

export interface BookMetaBindingCardProps {
  bindingStyle: FrontMatterDraftState['bindingStyle'];
  openDirection: FrontMatterDraftState['openDirection'];
  paperSize: FrontMatterDraftState['paperSize'];
  onChange: (patch: Partial<Pick<FrontMatterDraftState, 'bindingStyle' | 'openDirection' | 'paperSize'>>) => void;
}

const BINDING_STYLE_OPTIONS = [
  { value: 'thread', label: '仿古线装' },
  { value: 'hardcover', label: '硬壳精装' },
] as const;

const OPEN_DIRECTION_OPTIONS = [
  { value: 'right', label: '右开' },
  { value: 'left', label: '左开' },
] as const;

const PAPER_SIZE_OPTIONS = [
  {
    value: 'thread_185x290',
    label: '标准线装',
    title: '185 × 290 mm',
  },
  {
    value: 'd16_210x285',
    label: '大度16开',
    title: '210 × 285 mm',
  },
  {
    value: 'k16_185x260',
    label: '正度16开',
    title: '185 × 260 mm',
  },
  {
    value: 'a4_210x297',
    label: '标准A4',
    title: '210 × 297 mm',
  },
] as const;

export const BookMetaBindingCard: React.FC<BookMetaBindingCardProps> = ({
  bindingStyle,
  openDirection,
  paperSize,
  onChange,
}) => (
  <div
    data-testid="book-settings-binding-card"
    className="rounded-lg border border-border/80 bg-[var(--surface-subtle)]/40 p-3 space-y-2.5"
  >
    <div className="text-[12px] font-semibold text-foreground">
      装订与开本
    </div>
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[12px] text-muted-foreground">装订方式</span>
        <div
          role="radiogroup"
          aria-label="装订方式"
          className="inline-flex items-center gap-0.5 p-0.5 rounded-md border border-border bg-background"
        >
          {BINDING_STYLE_OPTIONS.map((opt) => {
            const active = bindingStyle === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() =>
                  onChange({
                    bindingStyle: opt.value,
                    openDirection: opt.value === 'thread' ? 'right' : 'left',
                    paperSize:
                      opt.value === 'thread'
                        ? 'thread_185x290'
                        : 'd16_210x285',
                  })
                }
                className={`h-6 px-2 rounded text-[12px] font-medium transition-colors cursor-pointer ${
                  active
                    ? 'bg-primary/10 text-primary'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex items-center justify-between gap-2">
        <span className="text-[12px] text-muted-foreground">开本方向</span>
        <div
          role="radiogroup"
          aria-label="开本方向"
          className="inline-flex items-center gap-0.5 p-0.5 rounded-md border border-border bg-background"
        >
          {OPEN_DIRECTION_OPTIONS.map((opt) => {
            const active = openDirection === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => onChange({ openDirection: opt.value })}
                className={`h-6 px-2 rounded text-[12px] font-medium transition-colors cursor-pointer ${
                  active
                    ? 'bg-primary/10 text-primary'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="space-y-1.5">
        <span className="block text-[12px] text-muted-foreground">装订尺寸</span>
        <div
          role="radiogroup"
          aria-label="装订尺寸"
          className="grid grid-cols-2 gap-0.5 p-0.5 rounded-md border border-border bg-background"
        >
          {PAPER_SIZE_OPTIONS.map((opt) => {
            const active = paperSize === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                role="radio"
                aria-checked={active}
                title={opt.title}
                onClick={() => onChange({ paperSize: opt.value })}
                className={`h-6 px-1.5 rounded text-[12px] font-medium whitespace-nowrap text-center transition-colors cursor-pointer ${
                  active
                    ? 'bg-primary/10 text-primary'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  </div>
);
