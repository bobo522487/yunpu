import React, { useEffect, useState } from 'react';
import { Check, ChevronRight, X } from 'lucide-react';
import { ModalShell } from '../../../components/ui/modal';
import { Switch } from '../../../components/ui/switch';
import { Button } from '../../../components/ui/button';
import type { BookFontFamily } from '../types';
import { getBookFontStack } from '../domain/bookTypesettingSpec';

export interface SettingsGroupCardProps {
  title?: string;
  testId?: string;
  onInteract?: () => void;
  children: React.ReactNode;
}

export const SettingsGroupCard: React.FC<SettingsGroupCardProps> = ({
  title,
  testId,
  onInteract,
  children,
}) => (
  <section
    aria-label={title}
    data-testid={testId}
    onPointerDown={onInteract}
    className="space-y-1.5"
  >
    {title && (
      <div className="px-1 text-[12px] font-medium text-muted-foreground">
        {title}
      </div>
    )}
    <div className="rounded-xl border border-border/70 bg-card divide-y divide-border/55 overflow-hidden">
      {children}
    </div>
  </section>
);

export interface SettingsValueRowProps {
  label: string;
  valueText: string;
  placeholder?: string;
  disabled?: boolean;
  testId?: string;
  onClick: () => void;
}

export const SettingsValueRow: React.FC<SettingsValueRowProps> = ({
  label,
  valueText,
  placeholder = '未设置',
  disabled = false,
  testId,
  onClick,
}) => {
  const hasValue = valueText.trim().length > 0;
  return (
    <button
      type="button"
      disabled={disabled}
      data-testid={testId}
      onClick={onClick}
      className="yp-touch-target w-full min-h-[44px] px-3.5 py-2 flex items-center justify-between gap-3 text-left transition-colors hover:bg-accent/40 cursor-pointer disabled:cursor-not-allowed disabled:opacity-55 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
    >
      <span className="text-[13px] font-normal text-foreground shrink-0">
        {label}
      </span>
      <span className="inline-flex items-center gap-1 min-w-0">
        <span
          className={`text-[13px] truncate tabular-nums ${
            hasValue ? 'text-muted-foreground' : 'text-muted-foreground/60'
          }`}
        >
          {hasValue ? valueText : placeholder}
        </span>
        <ChevronRight
          size={14}
          aria-hidden="true"
          className="text-muted-foreground/60 shrink-0"
        />
      </span>
    </button>
  );
};

export interface SettingsSwitchRowProps {
  id: string;
  label: string;
  checked: boolean;
  disabled?: boolean;
  testId?: string;
  onCheckedChange: (checked: boolean) => void;
}

export const SettingsSwitchRow: React.FC<SettingsSwitchRowProps> = ({
  id,
  label,
  checked,
  disabled = false,
  testId,
  onCheckedChange,
}) => (
  <div
    className={`min-h-[44px] px-3.5 py-2 flex items-center justify-between gap-3 ${
      disabled ? 'opacity-55' : ''
    }`}
  >
    <label
      htmlFor={id}
      className="text-[13px] font-normal text-foreground cursor-pointer select-none"
    >
      {label}
    </label>
    <Switch
      id={id}
      aria-label={label}
      data-testid={testId}
      disabled={disabled}
      checked={checked}
      onCheckedChange={onCheckedChange}
    />
  </div>
);

export interface SettingsChoiceOption<T extends string = string> {
  value: T;
  label: string;
  description?: string;
  preview?: React.ReactNode;
}

export interface SettingsChoiceDialogProps<T extends string = string> {
  open: boolean;
  title: string;
  subtitle?: string;
  value: T;
  options: ReadonlyArray<SettingsChoiceOption<T>>;
  onSelect: (value: T) => void;
  onClose: () => void;
}

export function SettingsChoiceDialog<T extends string = string>({
  open,
  title,
  subtitle,
  value,
  options,
  onSelect,
  onClose,
}: SettingsChoiceDialogProps<T>) {
  if (!open) return null;
  return (
    <ModalShell
      open={open}
      onClose={onClose}
      size="sm"
      ariaLabel={title}
      data-testid="settings-choice-dialog"
      className="p-0"
    >
      <div className="px-4 py-3.5 border-b border-border/70 flex items-center justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-[15px] font-semibold text-foreground truncate">
            {title}
          </h3>
          {subtitle && (
            <p className="text-[12px] text-muted-foreground mt-0.5 truncate">
              {subtitle}
            </p>
          )}
        </div>
        <button
          type="button"
          aria-label="关闭"
          onClick={onClose}
          className="h-7 w-7 rounded-md inline-flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer"
        >
          <X size={15} />
        </button>
      </div>

      <div
        role="radiogroup"
        aria-label={title}
        className="p-2.5 max-h-[65vh] overflow-y-auto space-y-1"
      >
        {options.map((opt) => {
          const active = opt.value === value;
          return (
            <button
              key={opt.value}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => {
                onSelect(opt.value);
                onClose();
              }}
              className={`w-full min-h-[44px] px-3 py-2 rounded-lg border text-left flex items-center justify-between gap-3 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                active
                  ? 'border-primary bg-primary/[0.08] text-primary'
                  : 'border-transparent hover:bg-accent/50 text-foreground'
              }`}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                {opt.preview && <div className="shrink-0">{opt.preview}</div>}
                <div className="min-w-0">
                  <div className="text-[13.5px] font-medium truncate">
                    {opt.label}
                  </div>
                  {opt.description && (
                    <div className="text-[12px] text-muted-foreground truncate mt-0.5">
                      {opt.description}
                    </div>
                  )}
                </div>
              </div>
              {active && <Check size={16} className="shrink-0 text-primary" />}
            </button>
          );
        })}
      </div>
    </ModalShell>
  );
}

export interface SettingsInputDialogProps {
  open: boolean;
  title: string;
  helperText?: string;
  inputType?: 'text' | 'number';
  value: string;
  placeholder?: string;
  maxLength?: number;
  min?: number;
  max?: number;
  onSave: (value: string) => void;
  onClose: () => void;
}

export const SettingsInputDialog: React.FC<SettingsInputDialogProps> = ({
  open,
  title,
  helperText,
  inputType = 'text',
  value,
  placeholder,
  maxLength,
  min,
  max,
  onSave,
  onClose,
}) => {
  const [draft, setDraft] = useState(value);

  useEffect(() => {
    if (open) setDraft(value);
  }, [open, value]);

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSave(draft);
    onClose();
  };

  return (
    <ModalShell
      open={open}
      onClose={onClose}
      size="sm"
      ariaLabel={title}
      data-testid="settings-input-dialog"
      className="p-0"
    >
      <form onSubmit={handleSubmit}>
        <div className="px-4 py-3.5 border-b border-border/70 flex items-center justify-between gap-2">
          <h3 className="text-[15px] font-semibold text-foreground">{title}</h3>
          <button
            type="button"
            aria-label="关闭"
            onClick={onClose}
            className="h-7 w-7 rounded-md inline-flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer"
          >
            <X size={15} />
          </button>
        </div>

        <div className="p-4 space-y-2.5">
          <input
            type={inputType}
            autoFocus
            value={draft}
            placeholder={placeholder}
            maxLength={maxLength}
            min={min}
            max={max}
            onChange={(e) => setDraft(e.target.value)}
            className="w-full h-11 rounded-lg border border-border bg-background px-3.5 text-[15px] text-foreground text-center tabular-nums outline-none focus:border-primary focus:ring-2 focus:ring-ring/30"
          />
          {helperText && (
            <p className="text-[12px] text-muted-foreground text-center">
              {helperText}
            </p>
          )}
        </div>

        <div className="px-4 py-3 border-t border-border/70 flex items-center justify-end gap-2">
          <Button type="button" variant="outline" size="sm" onClick={onClose}>
            取消
          </Button>
          <Button type="submit" size="sm">
            保存
          </Button>
        </div>
      </form>
    </ModalShell>
  );
};

export interface SettingsProseStyleDialogProps {
  open: boolean;
  title: string;
  fontFamily: BookFontFamily;
  fontSizePt: number;
  fontOptions: ReadonlyArray<{ value: BookFontFamily; label: string }>;
  sizeOptions: ReadonlyArray<{ value: string; label: string }>;
  onSave: (next: { fontFamily: BookFontFamily; fontSizePt: number }) => void;
  onClose: () => void;
}

export const SettingsProseStyleDialog: React.FC<
  SettingsProseStyleDialogProps
> = ({
  open,
  title,
  fontFamily,
  fontSizePt,
  fontOptions,
  sizeOptions,
  onSave,
  onClose,
}) => {
  const [draftFont, setDraftFont] = useState<BookFontFamily>(fontFamily);
  const [draftPt, setDraftPt] = useState<number>(fontSizePt);

  useEffect(() => {
    if (open) {
      setDraftFont(fontFamily === 'fangsong' ? 'song' : fontFamily);
      setDraftPt(fontSizePt);
    }
  }, [open, fontFamily, fontSizePt]);

  if (!open) return null;

  const previewPx = Math.min(30, Math.max(12, Math.round((draftPt * 4) / 3)));

  return (
    <ModalShell
      open={open}
      onClose={onClose}
      size="sm"
      ariaLabel={`${title}样式`}
      data-testid="settings-prose-style-dialog"
      className="p-0"
    >
      <div className="px-4 py-3.5 border-b border-border/70 flex items-center justify-between gap-2">
        <h3 className="text-[15px] font-semibold text-foreground">
          {title}样式
        </h3>
        <button
          type="button"
          aria-label="关闭"
          onClick={onClose}
          className="h-7 w-7 rounded-md inline-flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer"
        >
          <X size={15} />
        </button>
      </div>

      <div className="p-4 space-y-4">
        {/* 实时字样预览 */}
        <div className="rounded-lg border border-border/70 bg-background px-3.5 py-3 text-center">
          <div
            className="text-foreground truncate leading-snug"
            style={{
              fontFamily: getBookFontStack(draftFont),
              fontSize: `${previewPx}px`,
            }}
          >
            {title === '正文'
              ? '谱系绵延，薪火相传'
              : `第一卷 · ${title}示例`}
          </div>
        </div>

        {/* 字体 */}
        <div className="space-y-1.5">
          <div className="text-[12px] font-medium text-muted-foreground">
            字体
          </div>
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
                  onClick={() => setDraftFont(opt.value)}
                  style={{ fontFamily: getBookFontStack(opt.value) }}
                  className={`h-9 px-3 rounded-lg border text-[13px] flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                    active
                      ? 'border-primary bg-primary/[0.08] text-primary font-medium'
                      : 'border-border/75 bg-background text-foreground hover:border-primary/40'
                  }`}
                >
                  <span className="truncate">{opt.label}</span>
                  {active && <Check size={13} className="shrink-0" />}
                </button>
              );
            })}
          </div>
        </div>

        {/* 字号 */}
        <div className="space-y-1.5">
          <div className="text-[12px] font-medium text-muted-foreground">
            字号
          </div>
          <div
            role="radiogroup"
            aria-label={`${title}字号`}
            className="grid grid-cols-4 gap-1.5"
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
                  onClick={() => setDraftPt(pt)}
                  className={`h-8 rounded-md border text-[12.5px] transition-colors cursor-pointer tabular-nums ${
                    active
                      ? 'border-primary bg-primary text-primary-foreground font-medium'
                      : 'border-border/75 bg-background text-foreground hover:border-primary/40'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <div className="px-4 py-3 border-t border-border/70 flex items-center justify-end gap-2">
        <Button type="button" variant="outline" size="sm" onClick={onClose}>
          取消
        </Button>
        <Button
          type="button"
          size="sm"
          onClick={() => {
            onSave({ fontFamily: draftFont, fontSizePt: draftPt });
            onClose();
          }}
        >
          保存
        </Button>
      </div>
    </ModalShell>
  );
};
