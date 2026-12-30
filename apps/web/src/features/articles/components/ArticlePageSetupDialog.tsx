import React, { useEffect, useState } from 'react';
import { ChevronDown, RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { FormSelect } from '@/components/ui/form-select';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import {
  ARTICLE_PAGE_PAPER_SIZES,
  ARTICLE_PAPER_EXTENDED_COLORS,
  ARTICLE_PAPER_PRIMARY_COLORS,
  clampMarginMm,
  clonePageSetup,
  type ArticlePageMode,
  type ArticlePagePaperSize,
  type ArticlePageSetup,
  type ArticlePaperOrientation,
} from '../domain/articlePageSetup';
import { PAGELESS_WIDTH_OPTIONS } from '../domain/pagelessPrefs';

export interface ArticlePageSetupDialogProps {
  open: boolean;
  value: ArticlePageSetup;
  onOpenChange: (open: boolean) => void;
  onConfirm: (next: ArticlePageSetup) => void;
  onSetDefault: (next: ArticlePageSetup) => void;
}

interface PaperColorPickerProps {
  color: string;
  label: string;
  testIdPrefix: string;
  onChange: (nextColor: string) => void;
}

const PaperColorPicker: React.FC<PaperColorPickerProps> = ({
  color,
  label,
  testIdPrefix,
  onChange,
}) => {
  const [open, setOpen] = useState(false);
  const normalized = color.trim().toUpperCase();

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={label}
          data-testid={`${testIdPrefix}-trigger`}
          className="inline-flex h-9 w-[88px] cursor-pointer items-center justify-between rounded-md border border-input bg-background px-2.5 text-[12.5px] transition-colors hover:bg-[var(--surface-hover)]"
        >
          <span
            className="h-5 w-5 rounded-full border border-border shrink-0"
            style={{ backgroundColor: normalized }}
          />
          <ChevronDown size={13} className="text-muted-foreground shrink-0" />
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        sideOffset={6}
        data-slot="paper-color-popover"
        className="w-60 rounded-lg border-border p-3 shadow-[var(--shadow-popover)] space-y-2.5"
      >
        <div className="grid grid-cols-4 gap-1.5">
          {ARTICLE_PAPER_PRIMARY_COLORS.map((swatch) => {
            const active = normalized === swatch.color.toUpperCase();
            return (
              <button
                key={swatch.color}
                type="button"
                title={swatch.label}
                aria-label={swatch.label}
                data-testid={`${testIdPrefix}-${swatch.color.slice(1).toLowerCase()}`}
                onClick={() => {
                  onChange(swatch.color);
                  setOpen(false);
                }}
                className={`flex cursor-pointer flex-col items-center gap-1 rounded-md border p-1.5 text-[11px] transition-colors ${
                  active
                    ? 'border-primary bg-[var(--surface-active)] text-primary'
                    : 'border-border/70 bg-background text-foreground/80 hover:bg-[var(--surface-hover)]'
                }`}
              >
                <span
                  className="h-4.5 w-4.5 rounded-full border border-black/15 shrink-0"
                  style={{ backgroundColor: swatch.color }}
                />
                <span className="leading-none whitespace-nowrap">{swatch.label}</span>
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-8 gap-1 border-t border-border/70 pt-2">
          {ARTICLE_PAPER_EXTENDED_COLORS.map((swatch) => {
            const active = normalized === swatch.color.toUpperCase();
            return (
              <button
                key={swatch.color}
                type="button"
                title={swatch.label}
                aria-label={swatch.label}
                data-testid={`${testIdPrefix}-${swatch.color.slice(1).toLowerCase()}`}
                onClick={() => {
                  onChange(swatch.color);
                  setOpen(false);
                }}
                className={`h-5 w-5 cursor-pointer rounded-full border transition-transform hover:scale-110 ${
                  active
                    ? 'border-primary ring-2 ring-primary/35'
                    : 'border-black/15'
                }`}
                style={{ backgroundColor: swatch.color }}
              />
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => {
            onChange('#FFFFFF');
            setOpen(false);
          }}
          className="flex h-7 w-full cursor-pointer items-center justify-center gap-1.5 rounded-md border border-border bg-background text-[12px] font-medium text-muted-foreground transition-colors hover:bg-[var(--surface-hover)] hover:text-foreground"
        >
          <RotateCcw size={12} />
          <span>恢复纯白</span>
        </button>
      </PopoverContent>
    </Popover>
  );
};

const PagelessPreviewIllustration: React.FC<{ backgroundColor: string }> = ({
  backgroundColor,
}) => (
  <div className="flex h-40 w-full items-center justify-center rounded-xl bg-[var(--surface-subtle)] p-4">
    <svg
      viewBox="0 0 260 124"
      className="h-full w-auto max-w-full drop-shadow-sm"
      aria-hidden="true"
    >
      <rect
        x="24"
        y="4"
        width="212"
        height="116"
        rx="8"
        fill={backgroundColor}
        stroke="#cbd5e1"
        strokeWidth="1"
      />
      <rect x="44" y="18" width="46" height="5" rx="2.5" fill="#cbd5e1" />
      <rect x="44" y="29" width="172" height="3.5" rx="1.75" fill="#e2e8f0" />
      <rect x="44" y="37" width="150" height="3.5" rx="1.75" fill="#e2e8f0" />
      <rect
        x="38"
        y="49"
        width="184"
        height="40"
        rx="3"
        fill="none"
        stroke="#cbd5e1"
        strokeWidth="1"
      />
      <line x1="38" y1="62" x2="222" y2="62" stroke="#cbd5e1" strokeWidth="1" />
      <line x1="38" y1="75" x2="222" y2="75" stroke="#e2e8f0" strokeWidth="1" />
      <line x1="88" y1="49" x2="88" y2="89" stroke="#e2e8f0" strokeWidth="1" />
      <line x1="138" y1="49" x2="138" y2="89" stroke="#e2e8f0" strokeWidth="1" />
      <line x1="184" y1="49" x2="184" y2="89" stroke="#e2e8f0" strokeWidth="1" />
      <rect x="46" y="54" width="26" height="4" rx="2" fill="#cbd5e1" />
      <rect x="96" y="54" width="28" height="4" rx="2" fill="#cbd5e1" />
      <rect x="146" y="54" width="24" height="4" rx="2" fill="#cbd5e1" />
      <rect x="192" y="54" width="20" height="4" rx="2" fill="#cbd5e1" />
      <rect x="44" y="99" width="166" height="3.5" rx="1.75" fill="#e2e8f0" />
      <rect x="44" y="107" width="128" height="3.5" rx="1.75" fill="#e2e8f0" />
    </svg>
  </div>
);

const PAPER_SIZE_SELECT_OPTIONS = ARTICLE_PAGE_PAPER_SIZES.map((p) => ({
  value: p.id,
  label: p.label,
}));

const MARGIN_FIELDS: ReadonlyArray<{
  key: keyof ArticlePageSetup['marginsMm'];
  label: string;
}> = [
  { key: 'top', label: '上' },
  { key: 'bottom', label: '下' },
  { key: 'left', label: '左' },
  { key: 'right', label: '右' },
];

export const ArticlePageSetupDialog: React.FC<ArticlePageSetupDialogProps> = ({
  open,
  value,
  onOpenChange,
  onConfirm,
  onSetDefault,
}) => {
  const [draft, setDraft] = useState<ArticlePageSetup>(() => clonePageSetup(value));
  const [marginInputs, setMarginInputs] = useState<Record<keyof ArticlePageSetup['marginsMm'], string>>(() => ({
    top: String(value.marginsMm.top),
    bottom: String(value.marginsMm.bottom),
    left: String(value.marginsMm.left),
    right: String(value.marginsMm.right),
  }));

  useEffect(() => {
    if (!open) return;
    setDraft(clonePageSetup(value));
    setMarginInputs({
      top: String(value.marginsMm.top),
      bottom: String(value.marginsMm.bottom),
      left: String(value.marginsMm.left),
      right: String(value.marginsMm.right),
    });
  }, [open, value]);

  const commitDraftMargins = (base: ArticlePageSetup): ArticlePageSetup => ({
    ...base,
    marginsMm: {
      top: clampMarginMm(marginInputs.top, base.marginsMm.top),
      bottom: clampMarginMm(marginInputs.bottom, base.marginsMm.bottom),
      left: clampMarginMm(marginInputs.left, base.marginsMm.left),
      right: clampMarginMm(marginInputs.right, base.marginsMm.right),
    },
  });

  const handleModeChange = (mode: ArticlePageMode) => {
    setDraft((prev) => ({ ...prev, mode }));
  };

  const handleOrientationChange = (orientation: ArticlePaperOrientation) => {
    setDraft((prev) => ({ ...prev, orientation }));
  };

  const handleConfirm = () => {
    const finalized = commitDraftMargins(draft);
    onConfirm(finalized);
    onOpenChange(false);
  };

  const handleSetDefault = () => {
    const finalized = commitDraftMargins(draft);
    setDraft(finalized);
    setMarginInputs({
      top: String(finalized.marginsMm.top),
      bottom: String(finalized.marginsMm.bottom),
      left: String(finalized.marginsMm.left),
      right: String(finalized.marginsMm.right),
    });
    onSetDefault(finalized);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        data-testid="article-page-setup-dialog"
        className="sm:max-w-[400px] gap-0 p-0 overflow-hidden"
        onInteractOutside={(e) => {
          const target = e.target as HTMLElement | null;
          if (
            target?.closest?.('[data-slot="select-content"]') ||
            target?.closest?.('[data-slot="paper-color-popover"]')
          ) {
            e.preventDefault();
          }
        }}
      >
        <DialogHeader className="px-6 pt-5 pb-3 text-left">
          <DialogTitle className="text-[19px] font-semibold tracking-tight">
            页面设置
          </DialogTitle>
        </DialogHeader>

        {/* Underline Tabs: 页面 | 不分页 */}
        <div
          role="tablist"
          aria-label="页面模式"
          className="grid grid-cols-2 border-b border-border px-6"
        >
          {(
            [
              { id: 'pages', label: '页面' },
              { id: 'pageless', label: '不分页' },
            ] as const
          ).map((tab) => {
            const active = draft.mode === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                data-testid={`page-setup-tab-${tab.id}`}
                onClick={() => handleModeChange(tab.id)}
                className={`relative cursor-pointer py-2.5 text-[13.5px] font-medium transition-colors ${
                  active
                    ? 'text-primary'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                {tab.label}
                {active && (
                  <span className="absolute inset-x-10 bottom-0 h-[2.5px] rounded-t-full bg-primary" />
                )}
              </button>
            );
          })}
        </div>

        {/* Tab Body */}
        <div className="px-6 py-5 space-y-5">
          {draft.mode === 'pages' ? (
            <>
              {/* 方向 */}
              <div className="space-y-2.5">
                <div className="text-[13px] font-medium text-foreground">方向</div>
                <div className="flex items-center gap-6" role="radiogroup" aria-label="纸张方向">
                  {(
                    [
                      { id: 'portrait', label: '纵向' },
                      { id: 'landscape', label: '横向' },
                    ] as const
                  ).map((opt) => {
                    const checked = draft.orientation === opt.id;
                    return (
                      <label
                        key={opt.id}
                        className="inline-flex cursor-pointer items-center gap-2 text-[13.5px] text-foreground select-none"
                      >
                        <input
                          type="radio"
                          name="article-paper-orientation"
                          value={opt.id}
                          checked={checked}
                          data-testid={`page-setup-orientation-${opt.id}`}
                          onChange={() => handleOrientationChange(opt.id)}
                          className="h-4 w-4 accent-primary cursor-pointer"
                        />
                        <span>{opt.label}</span>
                      </label>
                    );
                  })}
                </div>
              </div>

              {/* 纸张大小 & 页面颜色 */}
              <div className="flex items-end gap-3">
                <div className="flex-1 min-w-0 space-y-1.5">
                  <label
                    htmlFor="article-page-setup-paper-size"
                    className="block text-[13px] font-medium text-foreground"
                  >
                    纸张大小
                  </label>
                  <FormSelect
                    id="article-page-setup-paper-size"
                    aria-label="纸张大小"
                    value={draft.paperSize}
                    layout="list"
                    onValueChange={(val) =>
                      setDraft((prev) => ({
                        ...prev,
                        paperSize: val as ArticlePagePaperSize,
                      }))
                    }
                    className="h-9 bg-background text-[13px]"
                    options={PAPER_SIZE_SELECT_OPTIONS}
                  />
                </div>
                <div className="shrink-0 space-y-1.5">
                  <div className="text-[13px] font-medium text-foreground">
                    页面颜色
                  </div>
                  <PaperColorPicker
                    color={draft.pageColor}
                    label="页面颜色"
                    testIdPrefix="page-setup-color"
                    onChange={(nextColor) =>
                      setDraft((prev) => ({ ...prev, pageColor: nextColor }))
                    }
                  />
                </div>
              </div>

              {/* 页边距（毫米） */}
              <div className="space-y-2">
                <div className="text-[13px] font-medium text-foreground">
                  页边距（毫米）
                </div>
                <div className="grid grid-cols-4 gap-2.5">
                  {MARGIN_FIELDS.map(({ key, label }) => (
                    <div key={key} className="space-y-1">
                      <label
                        htmlFor={`article-page-margin-${key}`}
                        className="block text-[12px] text-muted-foreground"
                      >
                        {label}
                      </label>
                      <input
                        id={`article-page-margin-${key}`}
                        type="number"
                        min={0}
                        max={80}
                        step={1}
                        data-testid={`page-setup-margin-${key}`}
                        value={marginInputs[key]}
                        onChange={(e) => {
                          const raw = e.target.value;
                          setMarginInputs((prev) => ({ ...prev, [key]: raw }));
                          const num = Number(raw);
                          if (raw.trim() !== '' && Number.isFinite(num)) {
                            setDraft((prev) => ({
                              ...prev,
                              marginsMm: {
                                ...prev.marginsMm,
                                [key]: clampMarginMm(num, prev.marginsMm[key]),
                              },
                            }));
                          }
                        }}
                        onBlur={() => {
                          const clamped = clampMarginMm(
                            marginInputs[key],
                            draft.marginsMm[key],
                          );
                          setMarginInputs((prev) => ({
                            ...prev,
                            [key]: String(clamped),
                          }));
                        }}
                        className="h-9 w-full rounded-md border border-input bg-background px-2 text-[13px] tabular-nums text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      />
                    </div>
                  ))}
                </div>
              </div>
            </>
          ) : (
            <>
              <PagelessPreviewIllustration
                backgroundColor={draft.pagelessBackgroundColor}
              />

              <div className="flex items-end gap-4">
                <div className="shrink-0 space-y-1.5">
                  <div className="text-[13px] font-medium text-foreground">
                    背景色
                  </div>
                  <PaperColorPicker
                    color={draft.pagelessBackgroundColor}
                    label="背景色"
                    testIdPrefix="pageless-bg"
                    onChange={(nextColor) =>
                      setDraft((prev) => ({
                        ...prev,
                        pagelessBackgroundColor: nextColor,
                      }))
                    }
                  />
                </div>

                <div className="flex-1 min-w-0 space-y-1.5">
                  <div className="text-[13px] font-medium text-foreground">
                    内容宽度
                  </div>
                  <div className="grid h-9 grid-cols-3 gap-1 rounded-md bg-[var(--surface-subtle)] p-1">
                    {PAGELESS_WIDTH_OPTIONS.map((opt) => {
                      const active = draft.pagelessWidth === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          data-testid={`pageless-width-${opt.id}`}
                          onClick={() =>
                            setDraft((prev) => ({
                              ...prev,
                              pagelessWidth: opt.id,
                            }))
                          }
                          className={`cursor-pointer rounded text-[12.5px] font-medium whitespace-nowrap transition-colors ${
                            active
                              ? 'bg-card text-primary shadow-xs'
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
            </>
          )}
        </div>

        {/* Footer: 设为默认值 | 取消 | 确定 */}
        <DialogFooter className="flex-row items-center justify-between border-t border-border/70 px-6 py-3.5 sm:justify-between">
          <button
            type="button"
            data-testid="page-setup-set-default-btn"
            onClick={handleSetDefault}
            className="cursor-pointer text-[13px] font-medium text-primary hover:underline"
          >
            设为默认值
          </button>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => onOpenChange(false)}
            >
              取消
            </Button>
            <Button
              type="button"
              size="sm"
              data-testid="page-setup-confirm-btn"
              onClick={handleConfirm}
            >
              确定
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
