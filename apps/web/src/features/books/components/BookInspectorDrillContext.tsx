import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { Check } from 'lucide-react';
import type { BookFontFamily } from '@yunpu/shared';
import { Button } from '@/components/ui/button';
import {
  INSPECTOR_INPUT_CLASS,
  InspectorSection,
} from '@/components/ui/inspector-primitives';
import { cn } from '../../../lib/utils';
import { getBookFontStack } from '../domain/bookTypesettingSpec';
import type { SettingsChoiceOption } from './SettingsFieldDialog';

export interface BookInspectorDrillView {
  id: string;
  title: string;
  render: (close: () => void) => React.ReactNode;
}

interface BookInspectorDrillContextValue {
  activeDrill: BookInspectorDrillView | null;
  openDrill: (view: BookInspectorDrillView) => void;
  closeDrill: () => void;
}

const BookInspectorDrillContext =
  createContext<BookInspectorDrillContextValue | null>(null);

export const useBookInspectorDrill = (): BookInspectorDrillContextValue | null =>
  useContext(BookInspectorDrillContext);

export const BookInspectorDrillProvider: React.FC<{
  resetKey: string;
  children: React.ReactNode;
}> = ({ resetKey, children }) => {
  const [activeDrill, setActiveDrill] = useState<BookInspectorDrillView | null>(
    null,
  );

  useEffect(() => {
    setActiveDrill(null);
  }, [resetKey]);

  useEffect(() => {
    if (!activeDrill) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setActiveDrill(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeDrill]);

  const openDrill = useCallback((view: BookInspectorDrillView) => {
    setActiveDrill(view);
  }, []);

  const closeDrill = useCallback(() => {
    setActiveDrill(null);
  }, []);

  const value = useMemo(
    () => ({ activeDrill, openDrill, closeDrill }),
    [activeDrill, openDrill, closeDrill],
  );

  return (
    <BookInspectorDrillContext.Provider value={value}>
      {children}
    </BookInspectorDrillContext.Provider>
  );
};

export interface BookInspectorChoiceSubViewProps<T extends string = string> {
  title: string;
  subtitle?: string;
  initialValue: T;
  options: ReadonlyArray<SettingsChoiceOption<T>>;
  disabled?: boolean;
  onSelect: (value: T) => void;
}

/**
 * NocoDB 风格面板内下钻单选列表（ADR-0199）：
 * 点选即刻生效并刷新中间成书预览，同时保持当前子视图以便连续对比不同选项，点击顶栏返回即可回到根属性页。
 */
export function BookInspectorChoiceSubView<T extends string = string>({
  title,
  subtitle,
  initialValue,
  options,
  disabled = false,
  onSelect,
}: BookInspectorChoiceSubViewProps<T>) {
  const [selected, setSelected] = useState<T>(initialValue);

  useEffect(() => {
    setSelected(initialValue);
  }, [initialValue]);

  return (
    <div
      data-testid="book-inspector-choice-subview"
      className="flex flex-col gap-3 min-w-0"
    >
      {subtitle && (
        <p className="text-[12px] leading-relaxed text-[#6A7184] dark:text-muted-foreground">
          {subtitle}
        </p>
      )}
      <div
        role="radiogroup"
        aria-label={title}
        className="flex flex-col gap-1.5 min-w-0"
      >
        {options.map((opt) => {
          const active = opt.value === selected;
          const itemDisabled = disabled || opt.disabled;
          return (
            <button
              key={opt.value}
              type="button"
              role="radio"
              aria-checked={active}
              disabled={itemDisabled}
              onClick={() => {
                if (itemDisabled) return;
                setSelected(opt.value);
                onSelect(opt.value);
              }}
              className={cn(
                'w-full px-3 py-2 rounded-[8px] border text-left flex items-center justify-between gap-2.5 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed',
                active
                  ? 'border-primary bg-primary/[0.06]'
                  : 'border-[#E7E7E9] dark:border-border bg-white dark:bg-card hover:border-[#D1D5DB] hover:bg-[#FAFAFB] dark:hover:bg-[var(--surface-hover)]',
              )}
            >
              <div className="min-w-0 flex-1 flex items-center gap-2.5">
                {opt.preview && <div className="shrink-0">{opt.preview}</div>}
                <div className="min-w-0 flex-1">
                  <div
                    className={cn(
                      'text-[13px] leading-snug truncate',
                      active
                        ? 'font-semibold text-primary'
                        : 'font-medium text-[#1F293A] dark:text-foreground',
                    )}
                  >
                    {opt.label}
                  </div>
                  {opt.description && (
                    <div className="text-[11.5px] leading-snug text-[#6A7184] dark:text-muted-foreground mt-0.5">
                      {opt.description}
                    </div>
                  )}
                </div>
              </div>
              {active && (
                <Check size={14} className="shrink-0 text-primary" aria-hidden="true" />
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export interface BookInspectorInputSubViewProps {
  title: string;
  helperText?: string;
  inputType?: 'text' | 'number';
  initialValue: string;
  placeholder?: string;
  maxLength?: number;
  min?: number;
  max?: number;
  onSave: (value: string) => void;
  onClose: () => void;
}

/**
 * NocoDB 风格面板内下钻单值输入子视图（ADR-0199）。
 */
export const BookInspectorInputSubView: React.FC<
  BookInspectorInputSubViewProps
> = ({
  title,
  helperText,
  inputType = 'text',
  initialValue,
  placeholder,
  maxLength,
  min,
  max,
  onSave,
  onClose,
}) => {
  const [draft, setDraft] = useState(initialValue);

  useEffect(() => {
    setDraft(initialValue);
  }, [initialValue]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSave(draft);
    onClose();
  };

  return (
    <form
      data-testid="book-inspector-input-subview"
      onSubmit={handleSubmit}
      className="flex flex-col gap-3 min-w-0"
    >
      <input
        type={inputType}
        aria-label={title}
        autoFocus
        value={draft}
        placeholder={placeholder}
        maxLength={maxLength}
        min={min}
        max={max}
        onChange={(e) => setDraft(e.target.value)}
        className={cn(INSPECTOR_INPUT_CLASS, 'tabular-nums')}
      />
      {helperText && (
        <p className="text-[12px] leading-relaxed text-[#6A7184] dark:text-muted-foreground">
          {helperText}
        </p>
      )}
      <div className="flex items-center justify-end gap-2 pt-1">
        <Button type="button" variant="outline" size="sm" onClick={onClose}>
          取消
        </Button>
        <Button type="submit" size="sm">
          保存
        </Button>
      </div>
    </form>
  );
};

export interface BookInspectorProseStyleSubViewProps {
  title: string;
  initialFontFamily: BookFontFamily;
  initialFontSizePt: number;
  fontOptions: ReadonlyArray<{ value: BookFontFamily; label: string }>;
  sizeOptions: ReadonlyArray<{ value: string; label: string }>;
  onChange: (next: { fontFamily: BookFontFamily; fontSizePt: number }) => void;
}

/**
 * NocoDB 风格面板内下钻字样/字号子视图（ADR-0199）：
 * 切换字体或字号即时生效，实时联动中间成书预览。
 */
export const BookInspectorProseStyleSubView: React.FC<
  BookInspectorProseStyleSubViewProps
> = ({
  title,
  initialFontFamily,
  initialFontSizePt,
  fontOptions,
  sizeOptions,
  onChange,
}) => {
  const [draftFont, setDraftFont] = useState<BookFontFamily>(
    initialFontFamily === 'fangsong' ? 'song' : initialFontFamily,
  );
  const [draftPt, setDraftPt] = useState<number>(initialFontSizePt);

  useEffect(() => {
    setDraftFont(initialFontFamily === 'fangsong' ? 'song' : initialFontFamily);
    setDraftPt(initialFontSizePt);
  }, [initialFontFamily, initialFontSizePt]);

  const previewPx = Math.min(28, Math.max(12, Math.round((draftPt * 4) / 3)));

  return (
    <div
      data-testid="book-inspector-prose-style-subview"
      className="flex flex-col gap-5 min-w-0"
    >
      <div className="rounded-[8px] border border-[#E7E7E9] dark:border-border bg-[#FAFAFB] dark:bg-muted/30 px-3 py-3 text-center">
        <div
          className="text-[#1F293A] dark:text-foreground truncate leading-snug"
          style={{
            fontFamily: getBookFontStack(draftFont),
            fontSize: `${previewPx}px`,
          }}
        >
          {title === '正文' ? '世系绵延，薪火相传' : `第一卷 · ${title}示例`}
        </div>
      </div>

      <InspectorSection title="字体">
        <div
          role="radiogroup"
          aria-label={`${title}字体`}
          className="grid grid-cols-2 gap-1.5"
        >
          {fontOptions.map((opt) => {
            const active = draftFont === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => {
                  setDraftFont(opt.value);
                  onChange({ fontFamily: opt.value, fontSizePt: draftPt });
                }}
                style={{ fontFamily: getBookFontStack(opt.value) }}
                className={cn(
                  'h-8 px-2.5 rounded-[8px] border text-[13px] flex items-center justify-between gap-2 transition-colors cursor-pointer',
                  active
                    ? 'border-primary bg-primary/[0.06] text-primary font-semibold'
                    : 'border-[#E7E7E9] dark:border-border bg-white dark:bg-card text-[#1F293A] dark:text-foreground hover:border-[#D1D5DB]',
                )}
              >
                <span className="truncate">{opt.label}</span>
                {active && <Check size={13} className="shrink-0" />}
              </button>
            );
          })}
        </div>
      </InspectorSection>

      <InspectorSection title="字号">
        <div
          role="radiogroup"
          aria-label={`${title}字号`}
          className="grid grid-cols-3 gap-1.5"
        >
          {sizeOptions.map((opt) => {
            const pt = Number(opt.value);
            const active = Math.abs(draftPt - pt) < 0.01;
            return (
              <button
                key={opt.value}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => {
                  setDraftPt(pt);
                  onChange({ fontFamily: draftFont, fontSizePt: pt });
                }}
                className={cn(
                  'h-8 px-2 rounded-[8px] border text-[12px] transition-colors cursor-pointer tabular-nums truncate',
                  active
                    ? 'border-primary bg-primary/[0.06] text-primary font-semibold'
                    : 'border-[#E7E7E9] dark:border-border bg-white dark:bg-card text-[#1F293A] dark:text-foreground hover:border-[#D1D5DB]',
                )}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </InspectorSection>
    </div>
  );
};
