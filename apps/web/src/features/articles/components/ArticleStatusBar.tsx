import { isImeComposingEvent } from '../../../lib/ime';
import React, { useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  Check,
  ChevronDown,
  ChevronUp,
  Maximize,
  Minimize,
  Minus,
  Plus,
} from 'lucide-react';
import {
  clampZoomPercent,
  MAX_ZOOM_PERCENT,
  MIN_ZOOM_PERCENT,
  ZOOM_STEP_PERCENT,
  type ZoomFitMode,
} from '../domain/articleZoom';

export interface ArticleLayoutBadgeInfo {
  bookName: string;
  paperSizeLabel: string;
  paperWidthMm: number;
  paperHeightMm: number;
  bindingLabel: string;
  marginsMm: {
    topMm: number;
    bottomMm: number;
    spineMm: number;
    foreEdgeMm: number;
  };
  activeBookId?: string;
  switchableBooks?: ReadonlyArray<{
    id: string;
    bookName: string;
    paperSizeLabel: string;
  }>;
  onSelectBook?: (bookId: string) => void;
}

export interface ArticleStatusBarProps {
  currentPage: number;
  pageCount: number;
  wordCount: number;
  zoomPercent: number;
  fitMode: ZoomFitMode;
  isFullscreen: boolean;
  layoutBadge?: ArticleLayoutBadgeInfo;
  errorMessage?: string | null;
  onChangeZoomPercent: (nextPercent: number) => void;
  onSelectFitMode: (mode: Exclude<ZoomFitMode, 'custom'>) => void;
  onToggleFullscreen: () => void;
}

const PRESET_PERCENTAGES = [200, 100, 75] as const;

const FIT_MODE_OPTIONS: ReadonlyArray<{
  mode: Exclude<ZoomFitMode, 'custom'>;
  label: string;
}> = [
  { mode: 'page-width', label: '页宽(P)' },
  { mode: 'text-width', label: '文字宽度(T)' },
  { mode: 'whole-page', label: '整页(W)' },
];

const FitPageWidthIcon: React.FC = () => (
  <svg
    width="13"
    height="13"
    viewBox="0 0 16 16"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.4"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d="M2 3v10" />
    <path d="M14 3v10" />
    <path d="M4.5 8h7" />
    <path d="M6.5 6L4.5 8l2 2" />
    <path d="M9.5 6l2 2-2 2" />
  </svg>
);

const FitWholePageIcon: React.FC = () => (
  <svg
    width="13"
    height="13"
    viewBox="0 0 16 16"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.4"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d="M2.5 5.5V3.5a1 1 0 0 1 1-1h2" />
    <path d="M10.5 2.5h2a1 1 0 0 1 1 1v2" />
    <path d="M13.5 10.5v2a1 1 0 0 1-1 1h-2" />
    <path d="M5.5 13.5h-2a1 1 0 0 1-1-1v-2" />
    <rect x="5.5" y="5.5" width="5" height="5" rx="0.6" />
  </svg>
);

export const ArticleStatusBar: React.FC<ArticleStatusBarProps> = ({
  currentPage,
  pageCount,
  wordCount,
  zoomPercent,
  fitMode,
  isFullscreen,
  layoutBadge,
  errorMessage,
  onChangeZoomPercent,
  onSelectFitMode,
  onToggleFullscreen,
}) => {
  const [popoverOpen, setPopoverOpen] = useState(false);
  const [bookMenuOpen, setBookMenuOpen] = useState(false);
  const [percentDraft, setPercentDraft] = useState(String(zoomPercent));
  const popoverWrapperRef = useRef<HTMLDivElement>(null);
  const bookMenuWrapperRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setPercentDraft(String(zoomPercent));
  }, [zoomPercent]);

  useEffect(() => {
    if (!popoverOpen && !bookMenuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (
        popoverOpen &&
        popoverWrapperRef.current &&
        !popoverWrapperRef.current.contains(e.target as Node)
      ) {
        setPopoverOpen(false);
      }
      if (
        bookMenuOpen &&
        bookMenuWrapperRef.current &&
        !bookMenuWrapperRef.current.contains(e.target as Node)
      ) {
        setBookMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPopoverOpen(false);
        setBookMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [popoverOpen, bookMenuOpen]);

  const commitDraft = () => {
    const parsed = Number.parseInt(percentDraft.replace(/[^\d]/g, ''), 10);
    if (Number.isFinite(parsed)) {
      const clamped = clampZoomPercent(parsed);
      onChangeZoomPercent(clamped);
      setPercentDraft(String(clamped));
    } else {
      setPercentDraft(String(zoomPercent));
    }
  };

  const sliderFillPercent =
    ((zoomPercent - MIN_ZOOM_PERCENT) / (MAX_ZOOM_PERCENT - MIN_ZOOM_PERCENT)) *
    100;

  return (
    <div
      data-no-print="true"
      className="h-8 px-4 border-t border-border bg-card flex items-center justify-between gap-4 text-[12px] text-muted-foreground shrink-0 select-none"
    >
      {/* Left: Page Counter, Word Count & Active Book Paper Size */}
      <div className="flex items-center gap-3.5 min-w-0 tabular-nums">
        <span className="whitespace-nowrap">
          页面: {currentPage}/{Math.max(1, pageCount)}
        </span>
        <span className="whitespace-nowrap">
          字数: {wordCount.toLocaleString()}
        </span>
        {layoutBadge && (() => {
          const canSwitch =
            Boolean(layoutBadge.onSelectBook) &&
            (layoutBadge.switchableBooks?.length ?? 0) >= 2;
          const badgeTitle = `当前跟随《${layoutBadge.bookName}》· ${layoutBadge.bindingLabel} · ${layoutBadge.paperSizeLabel} (${layoutBadge.paperWidthMm}×${layoutBadge.paperHeightMm}mm)，页边距 天${layoutBadge.marginsMm.topMm}/地${layoutBadge.marginsMm.bottomMm}/订口${layoutBadge.marginsMm.spineMm}/切口${layoutBadge.marginsMm.foreEdgeMm}mm${canSwitch ? '（点击切换参考谱书）' : ''}`;
          const badgeText = `《${layoutBadge.bookName}》· ${layoutBadge.paperSizeLabel} ${layoutBadge.paperWidthMm}×${layoutBadge.paperHeightMm}mm`;

          if (!canSwitch) {
            return (
              <span
                data-testid="article-layout-badge"
                title={badgeTitle}
                className="hidden sm:inline-flex items-center gap-1 min-w-0 max-w-[320px] truncate text-muted-foreground/90"
              >
                <BookOpen size={12} className="shrink-0 opacity-75" />
                <span className="truncate">{badgeText}</span>
              </span>
            );
          }

          return (
            <div ref={bookMenuWrapperRef} className="relative hidden sm:block min-w-0">
              <button
                type="button"
                data-testid="article-layout-badge"
                title={badgeTitle}
                aria-expanded={bookMenuOpen}
                aria-haspopup="menu"
                onClick={() => setBookMenuOpen((open) => !open)}
                className={`h-6 px-1.5 rounded inline-flex items-center gap-1 min-w-0 max-w-[340px] transition-colors cursor-pointer ${
                  bookMenuOpen
                    ? 'bg-muted text-foreground'
                    : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                }`}
              >
                <BookOpen size={12} className="shrink-0 opacity-80" />
                <span className="truncate">{badgeText}</span>
                <ChevronUp
                  size={11}
                  className={`shrink-0 transition-transform duration-150 ${
                    bookMenuOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>
              {bookMenuOpen && (
                <div
                  role="menu"
                  aria-label="切换参考谱书版式"
                  className="absolute bottom-full left-0 mb-2 w-[260px] rounded-xl border border-border bg-card text-foreground shadow-lg p-2 z-50"
                >
                  <div className="px-2 py-1 text-[11px] font-medium text-muted-foreground">
                    切换参考谱书版式（本谱文被多本谱书收录）
                  </div>
                  <div className="space-y-0.5 mt-0.5">
                    {layoutBadge.switchableBooks!.map((b) => {
                      const active = b.id === layoutBadge.activeBookId;
                      return (
                        <button
                          key={b.id}
                          type="button"
                          role="menuitemradio"
                          aria-checked={active}
                          onClick={() => {
                            layoutBadge.onSelectBook?.(b.id);
                            setBookMenuOpen(false);
                          }}
                          className={`w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg text-left text-[12px] transition-colors cursor-pointer ${
                            active
                              ? 'bg-primary/10 text-primary font-medium'
                              : 'text-foreground hover:bg-muted'
                          }`}
                        >
                          <span className="truncate">《{b.bookName}》</span>
                          <span className="inline-flex items-center gap-1 shrink-0 text-[11px] text-muted-foreground">
                            <span>{b.paperSizeLabel}</span>
                            {active && <Check size={12} className="text-primary" />}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          );
        })()}
        {errorMessage && (
          <span className="text-destructive truncate">{errorMessage}</span>
        )}
      </div>

      {/* Right: Best Fit | Zoom Popover | Zoom Slider | Fullscreen */}
      <div className="flex items-center gap-1.5 shrink-0 tabular-nums">
        {/* 1. Fit Mode Segmented Control: 适合页宽 / 适合整页 */}
        <div
          role="group"
          aria-label="页面适配模式"
          className="inline-flex items-center rounded-md border border-border/70 bg-[var(--surface-subtle)] p-0.5 gap-0.5"
        >
          <button
            type="button"
            onClick={() => onSelectFitMode('page-width')}
            title="适合页宽"
            aria-label="适合页宽"
            aria-pressed={fitMode === 'page-width'}
            data-testid="article-fit-page-width"
            className={`h-5 px-1.5 rounded-[4px] inline-flex items-center gap-1 text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
              fitMode === 'page-width'
                ? 'bg-card text-primary shadow-2xs ring-1 ring-primary/20'
                : 'text-muted-foreground hover:text-foreground hover:bg-card/60'
            }`}
          >
            <FitPageWidthIcon />
            <span className="hidden md:inline">适合页宽</span>
          </button>
          <button
            type="button"
            onClick={() => onSelectFitMode('whole-page')}
            title="适合整页"
            aria-label="适合整页"
            aria-pressed={fitMode === 'whole-page'}
            data-testid="article-fit-whole-page"
            className={`h-5 px-1.5 rounded-[4px] inline-flex items-center gap-1 text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
              fitMode === 'whole-page'
                ? 'bg-card text-primary shadow-2xs ring-1 ring-primary/20'
                : 'text-muted-foreground hover:text-foreground hover:bg-card/60'
            }`}
          >
            <FitWholePageIcon />
            <span className="hidden md:inline">适合整页</span>
          </button>
        </div>

        {/* 2. Zoom Percentage Popover Trigger + Upward Menu */}
        <div ref={popoverWrapperRef} className="relative">
          <button
            type="button"
            onClick={() => setPopoverOpen((open) => !open)}
            title="显示比例"
            aria-label="显示比例"
            aria-expanded={popoverOpen}
            aria-haspopup="dialog"
            className={`h-6 px-2 rounded flex items-center gap-1 text-[12px] font-medium font-mono transition-colors cursor-pointer ${
              popoverOpen
                ? 'bg-muted text-foreground'
                : 'text-foreground/85 hover:bg-muted hover:text-foreground'
            }`}
          >
            <span>{zoomPercent}%</span>
            <ChevronUp
              size={12}
              className={`transition-transform duration-150 ${
                popoverOpen ? 'rotate-180' : ''
              }`}
            />
          </button>

          {popoverOpen && (
            <div
              role="dialog"
              aria-label="显示比例设置"
              className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 w-[176px] rounded-xl border border-border bg-card text-foreground shadow-lg p-3.5 z-50"
            >
              <div className="text-[13px] font-semibold text-foreground mb-2.5">
                显示比例
              </div>

              <div role="radiogroup" aria-label="显示比例预设" className="space-y-2">
                {PRESET_PERCENTAGES.map((pct) => {
                  const checked = fitMode === 'custom' && zoomPercent === pct;
                  return (
                    <button
                      key={pct}
                      type="button"
                      role="radio"
                      aria-checked={checked}
                      onClick={() => onChangeZoomPercent(pct)}
                      className="w-full flex items-center gap-2.5 text-left text-[13px] text-foreground hover:text-primary transition-colors cursor-pointer py-0.5"
                    >
                      <span
                        className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 transition-colors ${
                          checked
                            ? 'border-primary'
                            : 'border-muted-foreground/50'
                        }`}
                      >
                        {checked && (
                          <span className="w-2 h-2 rounded-full bg-primary" />
                        )}
                      </span>
                      <span className="font-mono">{pct}%</span>
                    </button>
                  );
                })}

                {FIT_MODE_OPTIONS.map(({ mode, label }) => {
                  const checked = fitMode === mode;
                  return (
                    <button
                      key={mode}
                      type="button"
                      role="radio"
                      aria-checked={checked}
                      onClick={() => onSelectFitMode(mode)}
                      className="w-full flex items-center gap-2.5 text-left text-[13px] text-foreground hover:text-primary transition-colors cursor-pointer py-0.5"
                    >
                      <span
                        className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 transition-colors ${
                          checked
                            ? 'border-primary'
                            : 'border-muted-foreground/50'
                        }`}
                      >
                        {checked && (
                          <span className="w-2 h-2 rounded-full bg-primary" />
                        )}
                      </span>
                      <span>{label}</span>
                    </button>
                  );
                })}
              </div>

              {/* Percentage Stepper Input */}
              <div className="mt-3 pt-2.5 border-t border-border/60">
                <label
                  htmlFor="articleZoomPercentInput"
                  className="block text-[13px] font-semibold text-foreground mb-1.5"
                >
                  百分比(E):
                </label>
                <div className="h-8 rounded-md border border-border bg-background focus-within:border-primary focus-within:ring-1 focus-within:ring-primary/25 flex items-center pl-2.5 pr-1">
                  <input
                    id="articleZoomPercentInput"
                    type="text"
                    inputMode="numeric"
                    value={percentDraft}
                    onChange={(e) => setPercentDraft(e.target.value)}
                    onBlur={commitDraft}
                    onKeyDown={(e) => {
                      if (isImeComposingEvent(e)) return;
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        commitDraft();
                      } else if (e.key === 'ArrowUp') {
                        e.preventDefault();
                        onChangeZoomPercent(clampZoomPercent(zoomPercent + 5));
                      } else if (e.key === 'ArrowDown') {
                        e.preventDefault();
                        onChangeZoomPercent(clampZoomPercent(zoomPercent - 5));
                      }
                    }}
                    className="w-full min-w-0 bg-transparent text-[13px] font-mono text-foreground focus:outline-none"
                  />
                  <span className="text-[12px] text-muted-foreground mr-1.5 shrink-0">
                    %
                  </span>
                  <div className="flex flex-col shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        onChangeZoomPercent(clampZoomPercent(zoomPercent + 5))
                      }
                      aria-label="增加显示比例"
                      className="h-3.5 w-4 flex items-center justify-center text-muted-foreground hover:text-foreground cursor-pointer"
                    >
                      <ChevronUp size={11} />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onChangeZoomPercent(clampZoomPercent(zoomPercent - 5))
                      }
                      aria-label="减小显示比例"
                      className="h-3.5 w-4 flex items-center justify-center text-muted-foreground hover:text-foreground cursor-pointer"
                    >
                      <ChevronDown size={11} />
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* 3. Zoom Out / Continuous Slider / Zoom In */}
        <button
          type="button"
          onClick={() =>
            onChangeZoomPercent(clampZoomPercent(zoomPercent - ZOOM_STEP_PERCENT))
          }
          disabled={zoomPercent <= MIN_ZOOM_PERCENT}
          title="缩小"
          aria-label="缩小"
          className="w-6 h-6 rounded flex items-center justify-center text-foreground/80 hover:bg-muted hover:text-foreground disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
        >
          <Minus size={13} />
        </button>

        <input
          type="range"
          min={MIN_ZOOM_PERCENT}
          max={MAX_ZOOM_PERCENT}
          step={1}
          value={zoomPercent}
          onChange={(e) => onChangeZoomPercent(Number(e.target.value))}
          aria-label="放大缩小滑杆"
          title={`显示比例 ${zoomPercent}%`}
          style={{
            background: `linear-gradient(to right, var(--primary) 0%, var(--primary) ${sliderFillPercent}%, var(--border) ${sliderFillPercent}%, var(--border) 100%)`,
          }}
          className="puwen-zoom-slider w-28 h-[3px] rounded-full appearance-none cursor-pointer"
        />

        <button
          type="button"
          onClick={() =>
            onChangeZoomPercent(clampZoomPercent(zoomPercent + ZOOM_STEP_PERCENT))
          }
          disabled={zoomPercent >= MAX_ZOOM_PERCENT}
          title="放大"
          aria-label="放大"
          className="w-6 h-6 rounded flex items-center justify-center text-foreground/80 hover:bg-muted hover:text-foreground disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
        >
          <Plus size={13} />
        </button>

        {/* 4. Fullscreen Toggle */}
        <button
          type="button"
          onClick={onToggleFullscreen}
          title={isFullscreen ? '退出全屏' : '全屏显示'}
          aria-label={isFullscreen ? '退出全屏' : '全屏显示'}
          aria-pressed={isFullscreen}
          className={`w-7 h-6 rounded flex items-center justify-center transition-colors cursor-pointer ${
            isFullscreen
              ? 'bg-primary/10 text-primary'
              : 'text-foreground/80 hover:bg-muted hover:text-foreground'
          }`}
        >
          {isFullscreen ? <Minimize size={13} /> : <Maximize size={13} />}
        </button>
      </div>
    </div>
  );
};
