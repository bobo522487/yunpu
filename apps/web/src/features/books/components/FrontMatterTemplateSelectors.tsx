import React, { useRef } from 'react';
import { Check, Type } from 'lucide-react';
import {
  CHINESE_FONT_SIZE_OPTIONS,
  type CoverTemplatePalette,
  formatChineseFontSizeLabel,
  FRONT_MATTER_FONT_OPTIONS,
  normalizeCoverStyle,
  normalizeTitleStyle,
  resolveFieldTypography,
  snapToChineseFontSize,
} from '../domain/bookCover';
import { resolvePaperDimensionsMm } from '../domain/bookTypesettingSpec';
import type {
  BookFrontMatterStyle,
  BookPaperSize,
  BookRecord,
  CompiledPage,
  FrontMatterFieldTypography,
  FrontMatterFontFamily,
} from '../types';
import { CompiledPageRenderer } from './CompiledPageRenderer';
import {
  COVER_TEMPLATE_CARDS,
  TITLE_TEMPLATE_CARDS,
  type TitleTemplateCardDef,
} from './frontMatterFields';

export const VIRTUAL_PAGE_W = 518;
export const VIRTUAL_PAGE_H = 728;
export const SPREAD_GAP_PX = 20;

/**
 * Shared physical reference envelope across the 3 canonical genealogy book sizes:
 * max width = 210mm (大度16开), max height = 290mm (标准线装).
 * Anchoring the preview scale to this fixed envelope keeps px-per-mm constant when
 * switching paper sizes so users see both real aspect ratio and real relative size.
 */
const MAX_PAPER_WIDTH_MM = 210;
const MAX_PAPER_HEIGHT_MM = 290;
export const VIRTUAL_PX_PER_MM = VIRTUAL_PAGE_H / MAX_PAPER_HEIGHT_MM;
const MAX_VIRTUAL_PAGE_W = Math.round(MAX_PAPER_WIDTH_MM * VIRTUAL_PX_PER_MM);
const MAX_VIRTUAL_PAGE_H = Math.round(MAX_PAPER_HEIGHT_MM * VIRTUAL_PX_PER_MM);

export interface FrontMatterPreviewGeometry {
  widthMm: number;
  heightMm: number;
  virtualWidth: number;
  virtualHeight: number;
  scale: number;
  scaledWidth: number;
  scaledHeight: number;
}

export function resolveFrontMatterPreviewGeometry(
  paperSize: BookPaperSize | string | undefined,
  stageSize: { width: number; height: number },
): FrontMatterPreviewGeometry {
  const { widthMm, heightMm } = resolvePaperDimensionsMm(paperSize);
  const virtualWidth = Math.round(widthMm * VIRTUAL_PX_PER_MM);
  const virtualHeight = Math.round(heightMm * VIRTUAL_PX_PER_MM);

  const padX = 36;
  const padY = 80;
  const availW = Math.max(240, stageSize.width - padX);
  const availH = Math.max(240, stageSize.height - padY);
  const maxTwoPageW = MAX_VIRTUAL_PAGE_W * 2 + SPREAD_GAP_PX;
  const byWidth = availW / maxTwoPageW;
  const byHeight = availH / MAX_VIRTUAL_PAGE_H;
  const scale = Math.max(0.3, Math.min(0.72, byWidth, byHeight));

  return {
    widthMm,
    heightMm,
    virtualWidth,
    virtualHeight,
    scale,
    scaledWidth: Math.round(virtualWidth * scale),
    scaledHeight: Math.round(virtualHeight * scale),
  };
}

export interface TypographyFieldRowProps {
  label: string;
  required?: boolean;
  htmlFor: string;
  fieldKey: string;
  style: BookFrontMatterStyle;
  fieldStyles?: Record<string, FrontMatterFieldTypography>;
  expanded: boolean;
  onToggleExpand: () => void;
  onUpdateTypography: (patch: Partial<FrontMatterFieldTypography>) => void;
  error?: string;
  children: React.ReactNode;
}

export const TypographyFieldRow: React.FC<TypographyFieldRowProps> = ({
  label,
  required = false,
  htmlFor,
  fieldKey,
  style,
  fieldStyles,
  expanded,
  onToggleExpand,
  onUpdateTypography,
  error,
  children,
}) => {
  const resolved = resolveFieldTypography(fieldKey, style, fieldStyles);
  const isCustomized = Boolean(fieldStyles?.[fieldKey]);
  const fontOption =
    FRONT_MATTER_FONT_OPTIONS.find((f) => f.value === resolved.fontFamily) ??
    FRONT_MATTER_FONT_OPTIONS[0];

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <label
          htmlFor={htmlFor}
          className="text-[12px] font-medium text-foreground inline-flex items-center gap-1"
        >
          <span>{label}</span>
          {required && <span className="text-destructive">*</span>}
        </label>
        <button
          type="button"
          onClick={onToggleExpand}
          aria-expanded={expanded}
          aria-label={`${label}字体与字号设置`}
          className={`yp-touch-target inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[12px] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
            expanded || isCustomized
              ? 'bg-primary/10 text-primary font-medium'
              : 'text-muted-foreground hover:bg-muted hover:text-foreground'
          }`}
        >
          <Type size={11} />
          <span>
            {fontOption.shortLabel} {formatChineseFontSizeLabel(resolved.fontSize)}
          </span>
        </button>
      </div>

      {children}

      {error && (
        <p role="alert" className="text-[12px] text-destructive">
          {error}
        </p>
      )}

      {expanded && (
        <div
          data-typography-panel={fieldKey}
          className="grid grid-cols-[1fr_72px_58px] gap-1.5 rounded-md border border-border/80 bg-[var(--surface-subtle)] p-2"
        >
          <label className="space-y-0.5">
            <span className="block text-[12px] text-muted-foreground">字体</span>
            <select
              aria-label={`${label}字体`}
              value={resolved.fontFamily}
              onChange={(e) =>
                onUpdateTypography({
                  fontFamily: e.target.value as FrontMatterFontFamily,
                })
              }
              className="h-7 w-full rounded border border-border bg-background px-1.5 text-[12px] text-foreground focus:outline-none focus:ring-1 focus:ring-ring"
            >
              {FRONT_MATTER_FONT_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.shortLabel}
                </option>
              ))}
            </select>
          </label>

          <label className="space-y-0.5">
            <span className="block text-[12px] text-muted-foreground">字号</span>
            <select
              aria-label={`${label}字号`}
              value={snapToChineseFontSize(resolved.fontSize)}
              onChange={(e) => {
                const v = Number(e.target.value);
                if (Number.isFinite(v) && v >= 8 && v <= 72) {
                  onUpdateTypography({ fontSize: v });
                }
              }}
              className="h-7 w-full rounded border border-border bg-background px-1 text-[12px] text-foreground focus:outline-none focus:ring-1 focus:ring-ring"
            >
              {CHINESE_FONT_SIZE_OPTIONS.map((opt) => (
                <option key={opt.label} value={opt.px}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>

          <label className="space-y-0.5">
            <span className="block text-[12px] text-muted-foreground">
              字间距
            </span>
            <input
              type="number"
              aria-label={`${label}字间距`}
              min={-4}
              max={40}
              value={resolved.letterSpacing}
              onChange={(e) => {
                const v = Number(e.target.value);
                if (Number.isFinite(v) && v >= -4 && v <= 40) {
                  onUpdateTypography({ letterSpacing: v });
                }
              }}
              className="h-7 w-full rounded border border-border bg-background px-1.5 text-[12px] text-foreground tabular-nums focus:outline-none focus:ring-1 focus:ring-ring"
            />
          </label>
        </div>
      )}
    </div>
  );
};

export interface ScaledPageCardProps {
  label: string;
  page: CompiledPage;
  book: BookRecord;
  resolvedHall: string;
  highlightedField: string | null;
  qrImageDataUrl?: string;
  scale: number;
  pageWidth?: number;
  pageHeight?: number;
  fontFamilyCss: string;
}

export const ScaledPageCard: React.FC<ScaledPageCardProps> = ({
  label,
  page,
  book,
  resolvedHall,
  highlightedField,
  qrImageDataUrl,
  scale,
  pageWidth = VIRTUAL_PAGE_W,
  pageHeight = VIRTUAL_PAGE_H,
  fontFamilyCss,
}) => {
  const scaledW = Math.round(pageWidth * scale);
  const scaledH = Math.round(pageHeight * scale);

  return (
    <div className="flex flex-col items-center gap-2 shrink-0">
      <div
        data-preview-page-size={`${scaledW}x${scaledH}`}
        className="relative overflow-hidden rounded-[4px] border border-border/90 shadow-[0_6px_22px_rgba(15,23,42,0.12)] bg-[#fffdf8] transition-[width,height] duration-200 ease-out"
        style={{ width: scaledW, height: scaledH }}
      >
        <div
          className="origin-top-left flex flex-col"
          style={{
            width: pageWidth,
            height: pageHeight,
            transform: `scale(${scale})`,
            fontFamily: fontFamilyCss,
          }}
        >
          <CompiledPageRenderer
            page={page}
            book={book}
            layout={book.layoutConfig}
            resolvedHall={resolvedHall}
            highlightedField={highlightedField}
            qrImageDataUrl={qrImageDataUrl}
          />
        </div>
      </div>
      {label ? (
        <span className="text-[12px] text-muted-foreground font-medium">
          {label}
        </span>
      ) : null}
    </div>
  );
};

export interface CoverTemplateSelectorProps {
  activeStyle: BookFrontMatterStyle;
  onSelectStyle: (style: BookFrontMatterStyle) => void;
  compact?: boolean;
}

export const CoverTemplateSelector: React.FC<CoverTemplateSelectorProps> = ({
  activeStyle,
  onSelectStyle,
  compact = false,
}) => {
  const normalized = normalizeCoverStyle(activeStyle);
  const hasMatch = COVER_TEMPLATE_CARDS.some((t) => t.style === normalized);
  const optionRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  const handleKeyDown = (
    e: React.KeyboardEvent<HTMLButtonElement>,
    idx: number,
  ) => {
    if (
      e.key === 'ArrowRight' ||
      e.key === 'ArrowDown' ||
      e.key === 'ArrowLeft' ||
      e.key === 'ArrowUp'
    ) {
      e.preventDefault();
      const delta = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : -1;
      const total = COVER_TEMPLATE_CARDS.length;
      const next = COVER_TEMPLATE_CARDS[(idx + delta + total) % total];
      onSelectStyle(next.style);
      optionRefs.current[next.style]?.focus();
    }
  };

  return (
    <div
      className={compact ? 'grid grid-cols-2 gap-2' : 'flex flex-col gap-2.5'}
      role="radiogroup"
      aria-label="封面组成对模板"
    >
      {COVER_TEMPLATE_CARDS.map((tpl: CoverTemplatePalette, idx: number) => {
        const selected = normalized === tpl.style;
        return (
          <button
            key={tpl.style}
            ref={(el) => {
              optionRefs.current[tpl.style] = el;
            }}
            type="button"
            role="radio"
            aria-checked={selected}
            tabIndex={selected || (!hasMatch && idx === 0) ? 0 : -1}
            onClick={() => onSelectStyle(tpl.style)}
            onKeyDown={(e) => handleKeyDown(e, idx)}
            className={`yp-touch-target text-left rounded-lg border p-2 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
              selected
                ? 'border-primary bg-primary/[0.06] ring-1 ring-primary/25'
                : 'border-border bg-background hover:border-primary/45'
            }`}
          >
            <div className="flex items-center justify-center gap-1.5 mb-1.5 py-1.5 px-1 rounded bg-[var(--surface-subtle)] border border-border/60">
              {tpl.isThreadBound ? (
                <>
                  <div
                    className="relative w-[42px] h-[58px] rounded-[2px] shadow-xs overflow-hidden"
                    style={{ backgroundColor: tpl.clothBg }}
                  >
                    <span
                      className="absolute left-[4px] top-0 bottom-0 w-[1px] opacity-85"
                      style={{ backgroundColor: tpl.threadColor }}
                    />
                    {[16, 40, 65, 88].map((pct) => (
                      <span
                        key={pct}
                        className="absolute left-0 w-[4px] h-[1px] opacity-85"
                        style={{
                          top: `${pct}%`,
                          backgroundColor: tpl.threadColor,
                        }}
                      />
                    ))}
                    <div
                      className="absolute right-[4px] top-[5px] w-[13px] h-[34px] p-[1.5px]"
                      style={{ backgroundColor: tpl.slipBg }}
                    >
                      <div
                        className="w-full h-full flex items-center justify-center"
                        style={{ border: `1px solid ${tpl.slipBorder}` }}
                      >
                        <span
                          className="block w-[2px] h-[18px] rounded-full opacity-80"
                          style={{ backgroundColor: tpl.slipText }}
                        />
                      </div>
                    </div>
                  </div>
                  <div
                    className="relative w-[42px] h-[58px] rounded-[2px] shadow-xs overflow-hidden"
                    style={{ backgroundColor: tpl.clothBg }}
                  >
                    <span
                      className="absolute right-[4px] top-0 bottom-0 w-[1px] opacity-85"
                      style={{ backgroundColor: tpl.threadColor }}
                    />
                    {[16, 40, 65, 88].map((pct) => (
                      <span
                        key={pct}
                        className="absolute right-0 w-[4px] h-[1px] opacity-85"
                        style={{
                          top: `${pct}%`,
                          backgroundColor: tpl.threadColor,
                        }}
                      />
                    ))}
                  </div>
                </>
              ) : (
                <>
                  {[0, 1].map((i) => (
                    <div
                      key={i}
                      className="w-[42px] h-[58px] rounded-[2px] shadow-xs flex flex-col items-center justify-between p-1.5 border border-[#1F2933]/20 bg-[#FAFAF8] text-[#1F2933]"
                    >
                      <div className="w-full h-full flex flex-col items-center justify-between py-1 border-y border-[#1F2933]/55">
                        <span className="block w-4 h-[1.5px] bg-current opacity-35 rounded-full" />
                        <span className="block w-6 h-[2.5px] bg-current opacity-75 rounded-full" />
                        <span className="block w-3 h-[1.5px] bg-current opacity-35 rounded-full" />
                      </div>
                    </div>
                  ))}
                </>
              )}
            </div>

            <div className="flex items-center justify-between gap-1">
              <span className="text-[12px] font-semibold text-foreground">
                {tpl.name}
              </span>
              {selected && (
                <span className="inline-flex items-center gap-0.5 text-[12px] font-medium text-primary">
                  <Check size={11} /> 已选
                </span>
              )}
            </div>
          </button>
        );
      })}
    </div>
  );
};

export interface TitleTemplateSelectorProps {
  activeStyle: BookFrontMatterStyle;
  onSelectStyle: (style: BookFrontMatterStyle) => void;
  compact?: boolean;
}

export const TitleTemplateSelector: React.FC<TitleTemplateSelectorProps> = ({
  activeStyle,
  onSelectStyle,
  compact = false,
}) => {
  const normalized = normalizeTitleStyle(activeStyle);
  const hasMatch = TITLE_TEMPLATE_CARDS.some((t) => t.style === normalized);
  const optionRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  const handleKeyDown = (
    e: React.KeyboardEvent<HTMLButtonElement>,
    idx: number,
  ) => {
    if (
      e.key === 'ArrowRight' ||
      e.key === 'ArrowDown' ||
      e.key === 'ArrowLeft' ||
      e.key === 'ArrowUp'
    ) {
      e.preventDefault();
      const delta = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : -1;
      const total = TITLE_TEMPLATE_CARDS.length;
      const next = TITLE_TEMPLATE_CARDS[(idx + delta + total) % total];
      onSelectStyle(next.style);
      optionRefs.current[next.style]?.focus();
    }
  };

  return (
    <div
      className={compact ? 'grid grid-cols-2 gap-2' : 'flex flex-col gap-2.5'}
      role="radiogroup"
      aria-label="扉页组成对模板"
    >
      {TITLE_TEMPLATE_CARDS.map((tpl: TitleTemplateCardDef, idx: number) => {
        const selected = normalized === tpl.style;
        const isClassical = tpl.style !== 'modern';
        return (
          <button
            key={tpl.style}
            ref={(el) => {
              optionRefs.current[tpl.style] = el;
            }}
            type="button"
            role="radio"
            aria-checked={selected}
            tabIndex={selected || (!hasMatch && idx === 0) ? 0 : -1}
            onClick={() => onSelectStyle(tpl.style)}
            onKeyDown={(e) => handleKeyDown(e, idx)}
            className={`yp-touch-target text-left rounded-lg border p-2 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
              selected
                ? 'border-primary bg-primary/[0.06] ring-1 ring-primary/25'
                : 'border-border bg-background hover:border-primary/45'
            }`}
          >
            <div className="flex items-center justify-center gap-1.5 mb-1.5 py-1.5 px-1 rounded bg-[var(--surface-subtle)] border border-border/60">
              <div
                className="relative w-[42px] h-[58px] overflow-hidden rounded-[2px] shadow-xs flex items-center justify-center border border-border/80"
                style={{ backgroundColor: tpl.surfaceBg }}
              >
                {tpl.bgImageUrl ? (
                  <img
                    src={tpl.bgImageUrl}
                    alt=""
                    className="absolute inset-0 h-full w-full object-cover"
                  />
                ) : isClassical ? (
                  <div className="flex items-center gap-1">
                    <span
                      className="block w-[5px] h-[22px] rounded-full opacity-55"
                      style={{ backgroundColor: tpl.accentColor }}
                    />
                    <span className="block w-[1px] h-[34px] bg-[#3A3530]/60" />
                    <span className="block w-[3px] h-[28px] bg-[#1E1C1A]/85 rounded-full" />
                    <span className="block w-[1px] h-[34px] bg-[#3A3530]/60" />
                    <span
                      className="block w-[5px] h-[22px] rounded-full opacity-55"
                      style={{ backgroundColor: tpl.accentColor }}
                    />
                  </div>
                ) : (
                  <div className="w-[30px] h-[44px] border-y border-[#1F2933]/55 flex flex-col items-center justify-center gap-1">
                    <span className="block w-5 h-[2.5px] bg-[#1F2933]/75 rounded-full" />
                    <span className="block w-3.5 h-[1.5px] bg-[#52606D]/55 rounded-full" />
                  </div>
                )}
              </div>
              <div
                className="relative w-[42px] h-[58px] rounded-[2px] shadow-xs flex flex-col items-center justify-between p-1.5 border border-border/80"
                style={{ backgroundColor: tpl.copyrightBg }}
              >
                <span
                  className="block w-full h-[3px] rounded-full opacity-55"
                  style={{ backgroundColor: isClassical ? '#333' : '#52606D' }}
                />
                <span className="block w-[14px] h-[14px] rounded-full border-2 border-[#1E1D1B]/80" />
                <div className="w-full space-y-0.5">
                  <span className="block w-5 h-[1.5px] bg-[#1C1917]/70 rounded-full" />
                  <span className="block w-4 h-[1px] bg-[#52606D]/50 rounded-full" />
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between gap-1">
              <span className="text-[12px] font-semibold text-foreground">
                {tpl.name}
              </span>
              {selected && (
                <span className="inline-flex items-center gap-0.5 text-[12px] font-medium text-primary">
                  <Check size={11} /> 已选
                </span>
              )}
            </div>
          </button>
        );
      })}
    </div>
  );
};
