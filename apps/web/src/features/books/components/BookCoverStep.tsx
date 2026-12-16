import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  BookMarked,
  Check,
  Printer,
  RotateCcw,
  Type,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { sanitizeVolumeNo } from '../bookFormat';
import {
  type CoverTemplatePalette,
  formatChineseYearMonth,
  FRONT_MATTER_FONT_OPTIONS,
  normalizeCoverStyle,
  normalizeTitleStyle,
  resolveCoverSubtitle,
  resolveFieldTypography,
} from '../domain/bookCover';
import { buildFrontMatterPages } from '../domain/bookFrontMatter';
import type {
  BookEdition,
  BookFrontMatterStyle,
  BookLayoutConfig,
  BookMetaInput,
  BookPublishingMeta,
  BookRecord,
  CompiledPage,
  FrontMatterFieldTypography,
  FrontMatterFontFamily,
} from '../types';
import { CompiledPageRenderer, getBookFontStack } from './CompiledPageRenderer';
import {
  COVER_TEMPLATE_CARDS,
  FRONT_MATTER_TABS,
  type FrontMatterTabId,
  TITLE_TEMPLATE_CARDS,
  type TitleTemplateCardDef,
} from './frontMatterFields';

export interface BookCoverStepProps {
  book: BookRecord;
  edition: BookEdition;
  resolvedHall: string;
  bookSeq?: number;
  qrImageDataUrl?: string;
  qrUrl?: string;
  onLayoutPatch: (patch: Partial<BookLayoutConfig>) => void;
  onUpdateBookMeta: (patch: Partial<BookMetaInput>) => void;
  onPrintPdf: () => void;
  onNextStep: () => void;
}

const VIRTUAL_PAGE_W = 518;
const VIRTUAL_PAGE_H = 728;
const SPREAD_GAP_PX = 20;
const EMPTY_PUBLISHING_META: BookPublishingMeta = {};

interface TypographyFieldRowProps {
  label: string;
  htmlFor: string;
  fieldKey: string;
  style: BookFrontMatterStyle;
  fieldStyles?: Record<string, FrontMatterFieldTypography>;
  expanded: boolean;
  onToggleExpand: () => void;
  onUpdateTypography: (patch: Partial<FrontMatterFieldTypography>) => void;
  hint?: string;
  children: React.ReactNode;
}

const TypographyFieldRow: React.FC<TypographyFieldRowProps> = ({
  label,
  htmlFor,
  fieldKey,
  style,
  fieldStyles,
  expanded,
  onToggleExpand,
  onUpdateTypography,
  hint,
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
          className="text-[12px] font-medium text-foreground"
        >
          {label}
        </label>
        <button
          type="button"
          onClick={onToggleExpand}
          aria-expanded={expanded}
          aria-label={`${label}字体与字号设置`}
          className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[12px] transition-colors cursor-pointer ${
            expanded || isCustomized
              ? 'bg-primary/10 text-primary font-medium'
              : 'text-muted-foreground hover:bg-muted hover:text-foreground'
          }`}
        >
          <Type size={11} />
          <span>
            {fontOption.shortLabel} {resolved.fontSize}
          </span>
        </button>
      </div>

      {children}

      {hint && <p className="text-[12px] text-muted-foreground">{hint}</p>}

      {expanded && (
        <div
          data-typography-panel={fieldKey}
          className="grid grid-cols-[1fr_62px_62px] gap-1.5 rounded-md border border-border/80 bg-[var(--surface-subtle)] p-2"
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
            <input
              type="number"
              aria-label={`${label}字号`}
              min={8}
              max={72}
              value={resolved.fontSize}
              onChange={(e) => {
                const v = Number(e.target.value);
                if (Number.isFinite(v) && v >= 8 && v <= 72) {
                  onUpdateTypography({ fontSize: v });
                }
              }}
              className="h-7 w-full rounded border border-border bg-background px-1.5 text-[12px] text-foreground tabular-nums focus:outline-none focus:ring-1 focus:ring-ring"
            />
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

interface ScaledPageCardProps {
  label: string;
  page: CompiledPage;
  book: BookRecord;
  resolvedHall: string;
  highlightedField: string | null;
  qrImageDataUrl?: string;
  scale: number;
  fontFamilyCss: string;
}

const ScaledPageCard: React.FC<ScaledPageCardProps> = ({
  label,
  page,
  book,
  resolvedHall,
  highlightedField,
  qrImageDataUrl,
  scale,
  fontFamilyCss,
}) => {
  const scaledW = Math.round(VIRTUAL_PAGE_W * scale);
  const scaledH = Math.round(VIRTUAL_PAGE_H * scale);

  return (
    <div className="flex flex-col items-center gap-2 shrink-0">
      <div
        className="relative overflow-hidden rounded-[4px] border border-border/90 shadow-[0_6px_22px_rgba(15,23,42,0.12)] bg-[#fffdf8]"
        style={{ width: scaledW, height: scaledH }}
      >
        <div
          className="origin-top-left flex flex-col"
          style={{
            width: VIRTUAL_PAGE_W,
            height: VIRTUAL_PAGE_H,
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
      <span className="text-[12px] text-muted-foreground font-medium">
        {label}
      </span>
    </div>
  );
};

interface CoverTemplateSelectorProps {
  activeStyle: BookFrontMatterStyle;
  onSelectStyle: (style: BookFrontMatterStyle) => void;
  compact?: boolean;
}

const CoverTemplateSelector: React.FC<CoverTemplateSelectorProps> = ({
  activeStyle,
  onSelectStyle,
  compact = false,
}) => {
  const normalized = normalizeCoverStyle(activeStyle);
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
            tabIndex={selected ? 0 : -1}
            onClick={() => onSelectStyle(tpl.style)}
            onKeyDown={(e) => handleKeyDown(e, idx)}
            className={`yp-touch-target text-left rounded-lg border p-2 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
              selected
                ? 'border-primary bg-primary/[0.06] ring-1 ring-primary/25'
                : 'border-border bg-background hover:border-primary/45'
            }`}
          >
            {/* 成对双页微缩示意（左封面 + 右封底） */}
            <div className="flex items-center justify-center gap-1.5 mb-1.5 py-1.5 px-1 rounded bg-[var(--surface-subtle)] border border-border/60">
              {tpl.isThreadBound ? (
                <>
                  {/* 左微缩：四眼线装封面 + 右上双线书签 */}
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
                  {/* 右微缩：对称四眼线装封底 */}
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
            <p className="text-[12px] text-muted-foreground mt-0.5 leading-snug">
              {tpl.subtitle}
            </p>
          </button>
        );
      })}
    </div>
  );
};

interface TitleTemplateSelectorProps {
  activeStyle: BookFrontMatterStyle;
  onSelectStyle: (style: BookFrontMatterStyle) => void;
  compact?: boolean;
}

const TitleTemplateSelector: React.FC<TitleTemplateSelectorProps> = ({
  activeStyle,
  onSelectStyle,
  compact = false,
}) => {
  const normalized = normalizeTitleStyle(activeStyle);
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
        const isTrad = tpl.style === 'traditional';
        return (
          <button
            key={tpl.style}
            ref={(el) => {
              optionRefs.current[tpl.style] = el;
            }}
            type="button"
            role="radio"
            aria-checked={selected}
            tabIndex={selected ? 0 : -1}
            onClick={() => onSelectStyle(tpl.style)}
            onKeyDown={(e) => handleKeyDown(e, idx)}
            className={`yp-touch-target text-left rounded-lg border p-2 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
              selected
                ? 'border-primary bg-primary/[0.06] ring-1 ring-primary/25'
                : 'border-border bg-background hover:border-primary/45'
            }`}
          >
            <div className="flex items-center justify-center gap-1.5 mb-1.5 py-1.5 px-1 rounded bg-[var(--surface-subtle)] border border-border/60">
              {/* 扉页正面微缩 */}
              <div
                className="relative w-[42px] h-[58px] rounded-[2px] shadow-xs flex items-center justify-center border border-border/80"
                style={{ backgroundColor: tpl.surfaceBg }}
              >
                {isTrad ? (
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
              {/* 版权页微缩 */}
              <div
                className="relative w-[42px] h-[58px] rounded-[2px] shadow-xs flex flex-col items-center justify-between p-1.5 border border-border/80"
                style={{ backgroundColor: tpl.surfaceBg }}
              >
                <span
                  className="block w-full h-[3px] rounded-full opacity-55"
                  style={{ backgroundColor: isTrad ? '#333' : '#52606D' }}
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
            <p className="text-[12px] text-muted-foreground mt-0.5 leading-snug">
              {tpl.subtitle}
            </p>
          </button>
        );
      })}
    </div>
  );
};

/**
 * 谱书生成第一步「封面与扉页」（ADR-0102 + ADR-0103）：
 * - 封面 · 封底：5 项精简字段（标题、副标题、郡望、堂号、卷号），无复选框，空即不显示；4 套模板（3 套四眼线装 + 现代素雅）。
 * - 扉页 · 版权：共享 5 项 + 主编、责任编辑、编修日期，自动附带微信小程序码；2 套模板（古籍雅韵 + 现代素雅）。
 * - 每项均支持独立调节字体（内置黄令东齐伋复刻体 QIJIC）、字号与字间距。
 */
export const BookCoverStep: React.FC<BookCoverStepProps> = ({
  book,
  resolvedHall,
  qrImageDataUrl,
  qrUrl,
  onLayoutPatch,
  onUpdateBookMeta,
  onPrintPdf,
  onNextStep,
}) => {
  const [activeTab, setActiveTab] = useState<FrontMatterTabId>('cover');
  const [focusedField, setFocusedField] = useState<string | null>(null);
  const [expandedTypographyField, setExpandedTypographyField] = useState<
    string | null
  >(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const tabRefs = useRef<Record<FrontMatterTabId, HTMLButtonElement | null>>({
    cover: null,
    title: null,
  });
  const isVolumeComposingRef = useRef(false);
  const [bookNameDraft, setBookNameDraft] = useState<string | null>(null);
  const [hallNameDraft, setHallNameDraft] = useState<string | null>(null);
  const [volumeNoDraft, setVolumeNoDraft] = useState<string | null>(null);
  const [editorDraft, setEditorDraft] = useState<string | null>(null);
  const [stageSize, setStageSize] = useState({ width: 780, height: 560 });

  useEffect(() => {
    const el = stageRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const update = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setStageSize({ width: rect.width, height: rect.height });
      }
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const layout = book.layoutConfig;
  const pub: BookPublishingMeta =
    layout.publishingMeta ?? EMPTY_PUBLISHING_META;

  const previewBook = useMemo<BookRecord>(() => {
    if (
      bookNameDraft === null &&
      hallNameDraft === null &&
      volumeNoDraft === null &&
      editorDraft === null
    ) {
      return book;
    }
    return {
      ...book,
      bookName: bookNameDraft !== null ? bookNameDraft : book.bookName,
      hallName: hallNameDraft !== null ? hallNameDraft : book.hallName,
      volumeNo: volumeNoDraft !== null ? volumeNoDraft : book.volumeNo,
      editor: editorDraft !== null ? editorDraft : book.editor,
    };
  }, [book, bookNameDraft, hallNameDraft, volumeNoDraft, editorDraft]);

  const frontMatter = useMemo(
    () =>
      buildFrontMatterPages(previewBook, {
        resolvedHall,
        qrImageDataUrl,
        qrUrl,
      }),
    [previewBook, resolvedHall, qrImageDataUrl, qrUrl],
  );

  const fontFamilyCss = getBookFontStack(layout.fontFamily);

  const spreadScale = useMemo(() => {
    const padX = 40;
    const padY = 60;
    const availW = Math.max(240, stageSize.width - padX);
    const availH = Math.max(240, stageSize.height - padY);
    const twoPageW = VIRTUAL_PAGE_W * 2 + SPREAD_GAP_PX;
    const byWidth = availW / twoPageW;
    const byHeight = availH / VIRTUAL_PAGE_H;
    return Math.max(0.32, Math.min(0.76, byWidth, byHeight));
  }, [stageSize]);

  const patchPublishingMeta = useCallback(
    (patch: Partial<BookPublishingMeta>) => {
      onLayoutPatch({
        publishingMeta: {
          ...pub,
          ...patch,
        },
      });
    },
    [onLayoutPatch, pub],
  );

  const handleFieldTypographyPatch = useCallback(
    (fieldKey: string, patch: Partial<FrontMatterFieldTypography>) => {
      const currentStyles = pub.fieldStyles ?? {};
      const nextField: FrontMatterFieldTypography = {
        ...currentStyles[fieldKey],
        ...patch,
      };
      patchPublishingMeta({
        fieldStyles: {
          ...currentStyles,
          [fieldKey]: nextField,
        },
      });
    },
    [patchPublishingMeta, pub.fieldStyles],
  );

  const handleResetTypography = useCallback(() => {
    patchPublishingMeta({ fieldStyles: undefined });
    setExpandedTypographyField(null);
  }, [patchPublishingMeta]);

  const hasCustomTypography = Boolean(
    pub.fieldStyles && Object.keys(pub.fieldStyles).length > 0,
  );

  const handleSelectStyle = useCallback(
    (style: BookFrontMatterStyle) => {
      patchPublishingMeta({
        pageTemplates: {
          ...pub.pageTemplates,
          [activeTab]: style,
        },
      });
    },
    [activeTab, patchPublishingMeta, pub.pageTemplates],
  );

  const handleToggleGroup = useCallback(
    (checked: boolean) => {
      if (activeTab === 'cover') {
        patchPublishingMeta({ showCoverPage: checked });
      } else {
        patchPublishingMeta({ showTitlePage: checked });
      }
    },
    [activeTab, patchPublishingMeta],
  );

  const currentTabDef =
    FRONT_MATTER_TABS.find((t) => t.id === activeTab) ?? FRONT_MATTER_TABS[0];
  const groupEnabled =
    activeTab === 'cover' ? frontMatter.showCoverPage : frontMatter.showTitlePage;
  const activeStyle: BookFrontMatterStyle =
    activeTab === 'cover' ? frontMatter.coverStyle : frontMatter.titleStyle;

  // 左页 = 封面 / 扉页正面，右页 = 封底 / 扉页背面（版权页）
  const leftPage =
    activeTab === 'cover'
      ? frontMatter.coverSpread[0]
      : frontMatter.titleSpread[0];
  const rightPage =
    activeTab === 'cover'
      ? frontMatter.coverSpread[1]
      : frontMatter.titleSpread[1];

  const bookNameValue =
    bookNameDraft !== null ? bookNameDraft : book.bookName;
  const hallNameValue =
    hallNameDraft !== null
      ? hallNameDraft
      : book.hallName !== undefined
        ? book.hallName
        : resolvedHall;
  const volumeNoValue =
    volumeNoDraft !== null ? volumeNoDraft : (book.volumeNo ?? '');
  const editorValue =
    editorDraft !== null ? editorDraft : (book.editor ?? '');
  const subtitleValue = resolveCoverSubtitle(pub, book.compilationDate);
  const compilationDateHint = book.compilationDate
    ? `扉页显示：${formatChineseYearMonth(book.compilationDate)}`
    : '留空不显示，支持如 2026-10 或 二零二六年十月';

  const commitBookName = (raw: string) => {
    setBookNameDraft(null);
    const trimmed = raw.trim();
    if (!trimmed) {
      return;
    }
    if (trimmed !== book.bookName) {
      onUpdateBookMeta({ bookName: trimmed });
    }
  };

  const commitHallName = (raw: string) => {
    setHallNameDraft(null);
    const trimmed = raw.trim();
    const baseline =
      book.hallName !== undefined ? book.hallName : resolvedHall;
    if (trimmed !== baseline) {
      onUpdateBookMeta({ hallName: trimmed });
    }
  };

  const commitVolumeNo = (raw: string) => {
    setVolumeNoDraft(null);
    const cleaned = sanitizeVolumeNo(raw);
    if (cleaned !== (book.volumeNo ?? '')) {
      onUpdateBookMeta({ volumeNo: cleaned });
    }
  };

  const commitEditor = (raw: string) => {
    setEditorDraft(null);
    const trimmed = raw.trim();
    if (trimmed !== (book.editor ?? '')) {
      onUpdateBookMeta({ editor: trimmed });
    }
  };

  const fieldPrefix = activeTab === 'cover' ? 'cover' : 'title';

  const handleTabKeyDown = (
    e: React.KeyboardEvent<HTMLButtonElement>,
    idx: number,
  ) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault();
      const delta = e.key === 'ArrowRight' ? 1 : -1;
      const nextTab =
        FRONT_MATTER_TABS[
          (idx + delta + FRONT_MATTER_TABS.length) % FRONT_MATTER_TABS.length
        ];
      setActiveTab(nextTab.id);
      setFocusedField(null);
      setExpandedTypographyField(null);
      tabRefs.current[nextTab.id]?.focus();
    }
  };

  const sharedFiveFields = (
    <>
      <TypographyFieldRow
        label="标题"
        htmlFor={`fm-${fieldPrefix}-title`}
        fieldKey={`${fieldPrefix}.title`}
        style={activeStyle}
        fieldStyles={pub.fieldStyles}
        expanded={expandedTypographyField === `${fieldPrefix}.title`}
        onToggleExpand={() =>
          setExpandedTypographyField((cur) =>
            cur === `${fieldPrefix}.title` ? null : `${fieldPrefix}.title`,
          )
        }
        onUpdateTypography={(patch) =>
          handleFieldTypographyPatch(`${fieldPrefix}.title`, patch)
        }
      >
        <Input
          id={`fm-${fieldPrefix}-title`}
          value={bookNameValue}
          maxLength={40}
          onFocus={() => setFocusedField(`${fieldPrefix}.title`)}
          onBlur={(e) => {
            setFocusedField(null);
            commitBookName(e.target.value);
          }}
          onChange={(e) => setBookNameDraft(e.target.value)}
          placeholder="如：桐梓毛台陈氏宗谱"
          className="h-8 text-[13px]"
        />
      </TypographyFieldRow>

      <TypographyFieldRow
        label="副标题"
        htmlFor={`fm-${fieldPrefix}-subtitle`}
        fieldKey={`${fieldPrefix}.subtitle`}
        style={activeStyle}
        fieldStyles={pub.fieldStyles}
        expanded={expandedTypographyField === `${fieldPrefix}.subtitle`}
        onToggleExpand={() =>
          setExpandedTypographyField((cur) =>
            cur === `${fieldPrefix}.subtitle`
              ? null
              : `${fieldPrefix}.subtitle`,
          )
        }
        onUpdateTypography={(patch) =>
          handleFieldTypographyPatch(`${fieldPrefix}.subtitle`, patch)
        }
      >
        <Input
          id={`fm-${fieldPrefix}-subtitle`}
          value={subtitleValue}
          maxLength={80}
          onFocus={() => setFocusedField(`${fieldPrefix}.subtitle`)}
          onBlur={() => setFocusedField(null)}
          onChange={(e) =>
            patchPublishingMeta({ coverSubtitle: e.target.value })
          }
          placeholder="留空不显示，如：箕公支系 · 丙午三修"
          className="h-8 text-[13px]"
        />
      </TypographyFieldRow>

      <TypographyFieldRow
        label="郡望"
        htmlFor={`fm-${fieldPrefix}-junwang`}
        fieldKey={`${fieldPrefix}.junwang`}
        style={activeStyle}
        fieldStyles={pub.fieldStyles}
        expanded={expandedTypographyField === `${fieldPrefix}.junwang`}
        onToggleExpand={() =>
          setExpandedTypographyField((cur) =>
            cur === `${fieldPrefix}.junwang` ? null : `${fieldPrefix}.junwang`,
          )
        }
        onUpdateTypography={(patch) =>
          handleFieldTypographyPatch(`${fieldPrefix}.junwang`, patch)
        }
      >
        <Input
          id={`fm-${fieldPrefix}-junwang`}
          value={pub.junwang ?? ''}
          maxLength={60}
          onFocus={() => setFocusedField(`${fieldPrefix}.junwang`)}
          onBlur={() => setFocusedField(null)}
          onChange={(e) => patchPublishingMeta({ junwang: e.target.value })}
          placeholder="留空不显示，如：颍川郡 / 清河郡"
          className="h-8 text-[13px]"
        />
      </TypographyFieldRow>

      <TypographyFieldRow
        label="堂号"
        htmlFor={`fm-${fieldPrefix}-hall`}
        fieldKey={`${fieldPrefix}.hall`}
        style={activeStyle}
        fieldStyles={pub.fieldStyles}
        expanded={expandedTypographyField === `${fieldPrefix}.hall`}
        onToggleExpand={() =>
          setExpandedTypographyField((cur) =>
            cur === `${fieldPrefix}.hall` ? null : `${fieldPrefix}.hall`,
          )
        }
        onUpdateTypography={(patch) =>
          handleFieldTypographyPatch(`${fieldPrefix}.hall`, patch)
        }
      >
        <Input
          id={`fm-${fieldPrefix}-hall`}
          value={hallNameValue}
          maxLength={40}
          onFocus={() => setFocusedField(`${fieldPrefix}.hall`)}
          onBlur={(e) => {
            setFocusedField(null);
            commitHallName(e.target.value);
          }}
          onChange={(e) => setHallNameDraft(e.target.value)}
          placeholder="留空不显示，如：聚兴堂"
          className="h-8 text-[13px]"
        />
      </TypographyFieldRow>

      <TypographyFieldRow
        label="卷号"
        htmlFor={`fm-${fieldPrefix}-volume`}
        fieldKey={`${fieldPrefix}.volume`}
        style={activeStyle}
        fieldStyles={pub.fieldStyles}
        expanded={expandedTypographyField === `${fieldPrefix}.volume`}
        onToggleExpand={() =>
          setExpandedTypographyField((cur) =>
            cur === `${fieldPrefix}.volume` ? null : `${fieldPrefix}.volume`,
          )
        }
        onUpdateTypography={(patch) =>
          handleFieldTypographyPatch(`${fieldPrefix}.volume`, patch)
        }
      >
        <Input
          id={`fm-${fieldPrefix}-volume`}
          value={volumeNoValue}
          maxLength={20}
          onFocus={() => setFocusedField(`${fieldPrefix}.volume`)}
          onCompositionStart={() => {
            isVolumeComposingRef.current = true;
          }}
          onCompositionEnd={(e) => {
            isVolumeComposingRef.current = false;
            setVolumeNoDraft(sanitizeVolumeNo(e.currentTarget.value));
          }}
          onBlur={(e) => {
            setFocusedField(null);
            commitVolumeNo(e.target.value);
          }}
          onChange={(e) => {
            if (isVolumeComposingRef.current) {
              setVolumeNoDraft(e.target.value);
              return;
            }
            setVolumeNoDraft(sanitizeVolumeNo(e.target.value));
          }}
          placeholder="留空不显示，如：卷一"
          className="h-8 text-[13px]"
        />
      </TypographyFieldRow>
    </>
  );

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-background overflow-hidden">
      {/* 顶栏：组级双标签 + 动作 */}
      <div className="shrink-0 min-h-[52px] px-4 py-2 border-b border-border bg-background flex items-center justify-between gap-3 flex-wrap">
        <div
          className="inline-flex items-center gap-1 rounded-lg bg-[var(--surface-subtle)] p-1 border border-border/70"
          role="tablist"
          aria-label="封面与扉页配置分组"
        >
          {FRONT_MATTER_TABS.map((tab, idx) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                ref={(el) => {
                  tabRefs.current[tab.id] = el;
                }}
                id={`tab-fm-${tab.id}`}
                type="button"
                role="tab"
                aria-selected={active}
                aria-controls={`panel-fm-${tab.id}`}
                tabIndex={active ? 0 : -1}
                onClick={() => {
                  setActiveTab(tab.id);
                  setFocusedField(null);
                  setExpandedTypographyField(null);
                }}
                onKeyDown={(e) => handleTabKeyDown(e, idx)}
                className={`yp-touch-target inline-flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-[13px] font-medium transition-colors cursor-pointer ${
                  active
                    ? 'bg-background text-foreground shadow-xs'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                <BookMarked size={14} className={active ? 'text-primary' : ''} />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {hasCustomTypography && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={handleResetTypography}
              className="gap-1.5 text-[12px] text-muted-foreground hover:text-foreground"
            >
              <RotateCcw size={13} />
              恢复默认排版
            </Button>
          )}
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onPrintPdf}
            className="gap-1.5"
          >
            <Printer size={14} />
            打印 / 导出 PDF
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={onNextStep}
            className="gap-1.5"
          >
            下一步：目录编排
            <ArrowRight size={14} />
          </Button>
        </div>
      </div>

      {/* 主体三栏：左 310px 内容与排版表单 | 中 flex-1 双页并排实时舞台 | 右 184px 模板选择器 */}
      <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-y-auto lg:overflow-hidden">
        {/* 左栏：文字内容与字段级排版（无复选框，留空即隐藏） */}
        <aside
          id={`panel-fm-${activeTab}`}
          role="tabpanel"
          aria-labelledby={`tab-fm-${activeTab}`}
          className="w-full lg:w-[312px] shrink-0 lg:border-r border-b lg:border-b-0 border-border bg-background lg:overflow-y-auto p-4 space-y-4"
        >
          {/* 组级总开关 */}
          <label className="yp-touch-target flex items-center justify-between gap-2 rounded-lg border border-border/80 bg-[var(--surface-subtle)] px-3 py-2 cursor-pointer select-none">
            <span className="text-[13px] font-medium text-foreground">
              {currentTabDef.groupToggleLabel}
            </span>
            <input
              type="checkbox"
              checked={groupEnabled}
              onChange={(e) => handleToggleGroup(e.target.checked)}
              aria-label={currentTabDef.groupToggleLabel}
              className="h-4 w-4 accent-primary cursor-pointer"
            />
          </label>

          <p className="text-[12px] leading-relaxed text-muted-foreground">
            输入框留空自动隐藏；点击每项右侧字体标签可单独调节字体（含齐伋复刻体
            QIJIC）、字号与字间距。
          </p>

          {activeTab === 'cover' ? (
            <div className="space-y-3">{sharedFiveFields}</div>
          ) : (
            <div className="space-y-3">
              {sharedFiveFields}

              <div className="pt-2 border-t border-border/70 space-y-3">
                <div className="text-[12px] font-semibold tracking-wider text-muted-foreground">
                  版权页信息（自动附带小程序码）
                </div>

                <TypographyFieldRow
                  label="主编"
                  htmlFor="fm-title-editor"
                  fieldKey="title.editor"
                  style={activeStyle}
                  fieldStyles={pub.fieldStyles}
                  expanded={expandedTypographyField === 'title.editor'}
                  onToggleExpand={() =>
                    setExpandedTypographyField((cur) =>
                      cur === 'title.editor' ? null : 'title.editor',
                    )
                  }
                  onUpdateTypography={(patch) =>
                    handleFieldTypographyPatch('title.editor', patch)
                  }
                >
                  <Input
                    id="fm-title-editor"
                    value={editorValue}
                    maxLength={60}
                    onFocus={() => setFocusedField('title.editor')}
                    onBlur={(e) => {
                      setFocusedField(null);
                      commitEditor(e.target.value);
                    }}
                    onChange={(e) => setEditorDraft(e.target.value)}
                    placeholder="留空不显示，如：陈氏编委会"
                    className="h-8 text-[13px]"
                  />
                </TypographyFieldRow>

                <TypographyFieldRow
                  label="责任编辑"
                  htmlFor="fm-title-responsible-editor"
                  fieldKey="title.responsibleEditor"
                  style={activeStyle}
                  fieldStyles={pub.fieldStyles}
                  expanded={
                    expandedTypographyField === 'title.responsibleEditor'
                  }
                  onToggleExpand={() =>
                    setExpandedTypographyField((cur) =>
                      cur === 'title.responsibleEditor'
                        ? null
                        : 'title.responsibleEditor',
                    )
                  }
                  onUpdateTypography={(patch) =>
                    handleFieldTypographyPatch(
                      'title.responsibleEditor',
                      patch,
                    )
                  }
                >
                  <Input
                    id="fm-title-responsible-editor"
                    value={pub.responsibleEditor ?? ''}
                    maxLength={60}
                    onFocus={() => setFocusedField('title.responsibleEditor')}
                    onBlur={() => setFocusedField(null)}
                    onChange={(e) =>
                      patchPublishingMeta({ responsibleEditor: e.target.value })
                    }
                    placeholder="留空不显示，如：陈兴恕"
                    className="h-8 text-[13px]"
                  />
                </TypographyFieldRow>

                <TypographyFieldRow
                  label="编修日期"
                  htmlFor="fm-title-date"
                  fieldKey="title.compilationDate"
                  style={activeStyle}
                  fieldStyles={pub.fieldStyles}
                  expanded={expandedTypographyField === 'title.compilationDate'}
                  onToggleExpand={() =>
                    setExpandedTypographyField((cur) =>
                      cur === 'title.compilationDate'
                        ? null
                        : 'title.compilationDate',
                    )
                  }
                  onUpdateTypography={(patch) =>
                    handleFieldTypographyPatch('title.compilationDate', patch)
                  }
                  hint={compilationDateHint}
                >
                  <Input
                    id="fm-title-date"
                    value={book.compilationDate ?? ''}
                    maxLength={40}
                    onFocus={() => setFocusedField('title.compilationDate')}
                    onBlur={() => setFocusedField(null)}
                    onChange={(e) =>
                      onUpdateBookMeta({ compilationDate: e.target.value })
                    }
                    placeholder="如：2026-10 或 二零二六年十月"
                    className="h-8 text-[13px]"
                  />
                </TypographyFieldRow>
              </div>
            </div>
          )}

          {/* 窄屏内联模板选择 */}
          <div className="lg:hidden pt-3 border-t border-border/70 space-y-2">
            <div className="text-[12px] font-semibold tracking-wider text-muted-foreground">
              {activeTab === 'cover' ? '封面 · 封底模板' : '扉页 · 版权模板'}
            </div>
            {activeTab === 'cover' ? (
              <CoverTemplateSelector
                activeStyle={activeStyle}
                onSelectStyle={handleSelectStyle}
                compact
              />
            ) : (
              <TitleTemplateSelector
                activeStyle={activeStyle}
                onSelectStyle={handleSelectStyle}
                compact
              />
            )}
          </div>
        </aside>

        {/* 中栏：双页并排实时舞台 */}
        <section
          ref={stageRef}
          aria-label="双页实时预览舞台"
          className="flex-1 min-w-0 min-h-[420px] bg-[var(--surface-canvas)] flex flex-col items-center justify-center p-5 overflow-auto relative"
        >
          {!groupEnabled && (
            <div
              role="status"
              className="mb-3 rounded-full border border-border bg-background/90 px-3.5 py-1 text-[12px] text-muted-foreground shadow-xs"
            >
              当前已关闭「{currentTabDef.label}
              」—— 下方预览仅供参考，导出与印刷时将跳过这两页
            </div>
          )}

          <div
            className={`flex items-center justify-center transition-opacity duration-200 ${
              groupEnabled ? 'opacity-100' : 'opacity-45'
            }`}
            style={{ gap: SPREAD_GAP_PX }}
          >
            <ScaledPageCard
              label={currentTabDef.leftPageLabel}
              page={leftPage}
              book={previewBook}
              resolvedHall={resolvedHall}
              highlightedField={focusedField}
              qrImageDataUrl={qrImageDataUrl}
              scale={spreadScale}
              fontFamilyCss={fontFamilyCss}
            />
            <ScaledPageCard
              label={currentTabDef.rightPageLabel}
              page={rightPage}
              book={previewBook}
              resolvedHall={resolvedHall}
              highlightedField={focusedField}
              qrImageDataUrl={qrImageDataUrl}
              scale={spreadScale}
              fontFamilyCss={fontFamilyCss}
            />
          </div>
        </section>

        {/* 右栏：桌面端模板选择器 */}
        <aside className="hidden lg:flex lg:w-[196px] shrink-0 border-l border-border bg-background overflow-y-auto flex-col p-3.5 space-y-2.5">
          <div className="text-[12px] font-semibold text-foreground">
            {activeTab === 'cover' ? '封面 · 封底模板' : '扉页 · 版权模板'}
          </div>
          {activeTab === 'cover' ? (
            <CoverTemplateSelector
              activeStyle={activeStyle}
              onSelectStyle={handleSelectStyle}
            />
          ) : (
            <TitleTemplateSelector
              activeStyle={activeStyle}
              onSelectStyle={handleSelectStyle}
            />
          )}
        </aside>
      </div>
    </div>
  );
};
