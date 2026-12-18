import { normalizeCompiledPage } from '@yunpu/genealogy-core';
import React from 'react';
import { formatPageNumberLabel, toChineseNumeral } from '@/lib/banxinTypography';
import { resolvePageChromeSpec } from '../domain/banxinChromeModel';

import type { BanxinSide } from '../domain/bookFlipReaderModel';
import { isFrontMatterPageType } from '../domain/bookFrontMatter';
import {
  resolveBookLayoutOptions,
  type ResolvedBookLayoutOptions,
} from '../domain/bookLayoutPresets';
import {
  partitionChildrenRefsBySex,
  mergeBiographyRunsWithBoldNames,
} from '../domain/bookBiographyHighlight';
import {
  formatDiaoxianSpouseCaption,
  formatSpouseFallbackLine,
} from '../domain/bookSpouseFormat';
import {
  formatCompactPageNo,
  getBookFontStack,
  normalizeBookArticleHtml,
  resolveDensityToken,
  shouldSuppressArticlePageTitle,
} from '../domain/bookTypesettingEngine';
import { groupIndexRowsByStrokeAndPinyin } from '../domain/chineseIndexGrouper';
import {
  computeHorizontalDiaoxianLayout,
  computeVerticalDiaoxianLayout,
} from '../domain/diaoxianLayout';
import { FrontMatterPage } from './FrontMatterPage';
import type {
  BookLayoutConfig,
  BookRecord,
  CompiledLineageEntry,
  CompiledPage,
} from '../types';

export { getBookFontStack };

export interface CompiledPageRendererProps {
  page: CompiledPage;
  book: BookRecord;
  layout: BookLayoutConfig;
  resolvedHall?: string;
  /** 版心（谱眉）所在书口侧：left=最左，right=最右；未传时按开本方向默认。 */
  banxinSide?: BanxinSide;
  highlightedField?: string | null;
  qrImageDataUrl?: string;
  onJumpToPage?: (pageNo: number) => void;
}

function calcVerticalFontSize(text: string, basePx: number, maxPx: number, maxSpanPx: number): number {
  const len = Array.from(text.trim()).length;
  if (len <= 0) return basePx;
  // 按字数与字距(约 1.18 倍字号)估算单竖行所需高度，自动微缩避免折行或裁切
  const fitted = Math.floor(maxSpanPx / (len * 1.18));
  return Math.max(8, Math.min(maxPx, Math.min(basePx, fitted)));
}

export const CompiledPageRenderer: React.FC<CompiledPageRendererProps> = ({
  page,
  book,
  layout,
  resolvedHall,
  banxinSide,
  highlightedField,
  qrImageDataUrl,
  onJumpToPage,
}) => {
  const resolved = resolveBookLayoutOptions(layout);
  const chrome = resolvePageChromeSpec({
    page,
    book,
    layout,
    resolvedHall,
    banxinSide,
  });
  const {
    isModernBook,
    isWhiteFishtail,
    effectiveBanxinSide,
    banxinText,
    headerNameText: resolvedBookTitle,
    hallNameText: hallName,
    pageCode,
    pageNumberLabel,
  } = chrome;
  const useBanxinHeader = chrome.variant !== 'borderless_header';

  const densityClass = resolveDensityToken(layout.density).previewClassName;

  if (isFrontMatterPageType(page.type)) {
    return (
      <FrontMatterPage
        page={page}
        book={book}
        resolvedHall={resolvedHall}
        highlightedField={highlightedField}
        qrImageDataUrl={qrImageDataUrl}
      />
    );
  }

  const body = (
    <CompiledPageBody
      page={page}
      pageNumberStyle={layout.pageNumberStyle}
      densityClass={densityClass}
      resolved={resolved}
      isModernBook={isModernBook}
      onJumpToPage={onJumpToPage}
    />
  );

  if (useBanxinHeader) {
    const railOnLeft = effectiveBanxinSide === 'left';
    const fishtailWrapClass = isWhiteFishtail
      ? 'border-y border-[#111827] dark:border-foreground/60 bg-white dark:bg-card px-1 py-2.5'
      : 'bg-[#111827] dark:bg-foreground px-1 py-2.5';
    const activeMidParts = {
      volumeNo: chrome.middleVolumeNo,
      bodyText: chrome.middleBodyText,
    };
    const modernMidParts = activeMidParts;
    const classicalMidParts = activeMidParts;
    const bookTitleCharCount = layout.showHeaderName
      ? Array.from(resolvedBookTitle.trim()).length
      : 0;
    const BOOK_TITLE_MAX_SPAN_PX = 240;
    const bookTitleFontPx = calcVerticalFontSize(
      resolvedBookTitle,
      16,
      16,
      BOOK_TITLE_MAX_SPAN_PX,
    );
    const bookTitleBoxMinH = Math.max(
      96,
      Math.min(
        BOOK_TITLE_MAX_SPAN_PX + 12,
        Math.ceil(bookTitleCharCount * bookTitleFontPx * 1.22) + 16,
      ),
    );
    const volumeFontPx = calcVerticalFontSize(activeMidParts.volumeNo, 12.5, 12.5, 84);
    const railTitleFontPx = calcVerticalFontSize(
      activeMidParts.bodyText,
      12.5,
      12.5,
      activeMidParts.volumeNo ? 190 : 230,
    );
    const pageCodeFontPx = calcVerticalFontSize(pageCode, 11, 11, 72);
    const hallFontPx = calcVerticalFontSize(hallName, 12.5, 12.5, 88);
    // All banxin typography uses unified Songti (distinguished by size & weight, ADR-0114)
    const banxinTitleFontFamily = "'Noto Serif SC', 'Songti SC', 'SimSun', serif";
    const banxinBodyFontFamily = "'Noto Serif SC', 'Songti SC', 'SimSun', serif";

    if (isModernBook) {
      return (
        <div
          data-banxin-side={effectiveBanxinSide}
          className={`h-full min-h-0 flex-1 flex overflow-hidden bg-white text-[#1c1917] ${
            railOnLeft ? 'flex-row' : 'flex-row-reverse'
          } ${
            layout.borderStyle === 'double'
              ? 'border-[4px] border-double border-[#111827] dark:border-foreground/70'
              : layout.borderStyle === 'single'
                ? 'border border-[#111827] dark:border-foreground/70'
                : ''
          }`}
        >
          <aside
            aria-label="古典一版心"
            title={banxinText}
            className={`w-12 shrink-0 overflow-hidden ${
              railOnLeft ? 'border-r' : 'border-l'
            } border-[#111827] dark:border-foreground/60 flex flex-col items-stretch justify-between bg-white dark:bg-card`}
          >
            {/* Top book title + upper fishtail (auto-expands downward for longer titles) */}
            <div className="shrink-0 flex flex-col items-center pt-3">
              <div
                className="flex items-center justify-center overflow-hidden px-1 py-1"
                style={{ minHeight: `${bookTitleBoxMinH}px` }}
              >
                <span
                  className="font-bold tracking-[0.12em] text-[#111827] dark:text-foreground leading-none whitespace-nowrap"
                  style={{
                    writingMode: 'vertical-rl',
                    textOrientation: 'upright',
                    fontSize: `${bookTitleFontPx}px`,
                    fontFamily: banxinTitleFontFamily,
                  }}
                >
                  {layout.showHeaderName ? resolvedBookTitle : ''}
                </span>
              </div>
              <div
                className={`w-full h-5 ${
                  isWhiteFishtail
                    ? 'border-y border-[#111827] bg-white'
                    : 'bg-[#111827]'
                }`}
                style={{
                  clipPath: 'polygon(0% 0%, 100% 0%, 100% 62%, 50% 100%, 0% 62%)',
                }}
              />
            </div>

            {/* Middle: left = [bold Heiti volumeNo] + 章节 · 谱文标题; right = subtitle (or fallback) */}
            <div className="flex-1 min-h-0 flex flex-col items-center justify-start gap-2 pt-4 px-1 overflow-hidden">
              {modernMidParts.volumeNo && (
                <span
                  className="font-bold tracking-[0.12em] text-[#111827] dark:text-foreground leading-none whitespace-nowrap shrink-0"
                  style={{
                    writingMode: 'vertical-rl',
                    textOrientation: 'upright',
                    fontSize: `${volumeFontPx}px`,
                    fontFamily: banxinTitleFontFamily,
                  }}
                >
                  {modernMidParts.volumeNo}
                </span>
              )}
              {modernMidParts.bodyText && (
                <span
                  className="font-normal tracking-[0.12em] text-[#111827] dark:text-foreground leading-none whitespace-nowrap max-h-[240px] overflow-hidden text-ellipsis"
                  style={{
                    writingMode: 'vertical-rl',
                    textOrientation: 'upright',
                    fontSize: `${railTitleFontPx}px`,
                    fontFamily: banxinBodyFontFamily,
                  }}
                >
                  {modernMidParts.bodyText}
                </span>
              )}
            </div>

            {/* Lower bar + Hall name + Arabic page number at foot */}
            <div className="shrink-0 flex flex-col items-center pb-2.5">
              <div className="w-full border-t border-[#111827] mb-0.5" />
              <div
                className={`w-full h-3.5 ${
                  isWhiteFishtail
                    ? 'border-y border-[#111827] bg-white'
                    : 'bg-[#111827]'
                }`}
              />
              <div className="h-[74px] flex items-center justify-center overflow-hidden px-1 mt-1">
                <span
                  className="font-normal tracking-[0.14em] text-[#111827] dark:text-foreground leading-none whitespace-nowrap"
                  style={{
                    writingMode: 'vertical-rl',
                    textOrientation: 'upright',
                    fontSize: `${hallFontPx}px`,
                    fontFamily: "'Noto Serif SC', 'Songti SC', 'SimSun', serif",
                  }}
                >
                  {layout.showHallName ? hallName : ''}
                </span>
              </div>
              <span className="text-[11px] tabular-nums text-[#111827] dark:text-foreground leading-none mt-1">
                {pageCode}
              </span>
            </div>
          </aside>

          <div className={`flex-1 min-h-0 p-5 min-w-0 ${page.type === 'lineage_table' ? 'overflow-y-auto' : 'overflow-hidden'}`}>{body}</div>
        </div>
      );
    }

    return (
      <div
        data-banxin-side={effectiveBanxinSide}
        className={`h-full min-h-0 flex-1 flex overflow-hidden bg-white text-[#1c1917] ${
          railOnLeft ? 'flex-row' : 'flex-row-reverse'
        } ${
          layout.borderStyle === 'double'
            ? 'border-[4px] border-double border-[#111827] dark:border-foreground/70'
            : layout.borderStyle === 'single'
              ? 'border border-[#111827] dark:border-foreground/70'
              : ''
        }`}
      >
        <aside
          aria-label="古籍版心"
          title={banxinText}
          className={`w-12 shrink-0 overflow-hidden ${
            railOnLeft ? 'border-r' : 'border-l'
          } border-[#111827] dark:border-foreground/60 flex flex-col items-stretch justify-between bg-white dark:bg-card`}
        >
          <div
            className={`${fishtailWrapClass} shrink-0 flex items-center justify-center`}
            style={{ minHeight: `${bookTitleBoxMinH + 24}px` }}
          >
            <div
              className="w-full h-full bg-white dark:bg-card flex items-center justify-center py-2 overflow-hidden"
              style={{
                clipPath:
                  'polygon(50% 0%, 100% 10%, 100% 90%, 50% 100%, 0% 90%, 0% 10%)',
              }}
            >
              <span
                className="font-bold tracking-[0.12em] text-[#111827] dark:text-foreground leading-none whitespace-nowrap"
                style={{
                  writingMode: 'vertical-rl',
                  textOrientation: 'upright',
                  fontSize: `${bookTitleFontPx}px`,
                  fontFamily: banxinTitleFontFamily,
                }}
              >
                {layout.showHeaderName ? resolvedBookTitle : ''}
              </span>
            </div>
          </div>

          <div className="flex-1 min-h-0 flex flex-col items-center justify-between py-2.5 px-1 overflow-hidden">
            <div className="flex flex-col items-center gap-2 min-h-0 overflow-hidden">
              {classicalMidParts.volumeNo && (
                <span
                  className="font-bold tracking-[0.12em] text-[#111827] dark:text-foreground leading-none whitespace-nowrap shrink-0"
                  style={{
                    writingMode: 'vertical-rl',
                    textOrientation: 'upright',
                    fontSize: `${volumeFontPx}px`,
                    fontFamily: banxinTitleFontFamily,
                  }}
                >
                  {classicalMidParts.volumeNo}
                </span>
              )}
              {classicalMidParts.bodyText && (
                <span
                  className="font-normal tracking-[0.12em] text-[#111827] dark:text-foreground leading-none whitespace-nowrap max-h-[220px] overflow-hidden text-ellipsis"
                  style={{
                    writingMode: 'vertical-rl',
                    textOrientation: 'upright',
                    fontSize: `${railTitleFontPx}px`,
                    fontFamily: banxinBodyFontFamily,
                  }}
                >
                  {classicalMidParts.bodyText}
                </span>
              )}
            </div>
            <span
              className="tracking-[0.12em] text-[#111827] dark:text-foreground leading-none whitespace-nowrap shrink-0 pt-2"
              style={{
                writingMode: 'vertical-rl',
                textOrientation: 'upright',
                fontSize: `${pageCodeFontPx}px`,
              }}
            >
              {pageCode}
            </span>
          </div>

          <div className={`${fishtailWrapClass} h-[112px] shrink-0 flex items-center justify-center`}>
            <div
              className="w-full h-full bg-white dark:bg-card flex items-center justify-center py-2 overflow-hidden"
              style={{
                clipPath:
                  'polygon(50% 0%, 100% 10%, 100% 90%, 50% 100%, 0% 90%, 0% 10%)',
              }}
            >
              <span
                className="font-normal tracking-[0.14em] text-[#111827] dark:text-foreground leading-none whitespace-nowrap"
                style={{
                  writingMode: 'vertical-rl',
                  textOrientation: 'upright',
                  fontSize: `${hallFontPx}px`,
                  fontFamily: banxinBodyFontFamily,
                }}
              >
                {layout.showHallName ? hallName : ''}
              </span>
            </div>
          </div>
        </aside>

        <div className={`flex-1 min-h-0 p-5 min-w-0 ${page.type === 'lineage_table' ? 'overflow-y-auto' : 'overflow-hidden'}`}>{body}</div>
      </div>
    );
  }

  return (
    <div
      className={`h-full min-h-0 flex-1 flex flex-col p-5 overflow-hidden bg-white text-[#1c1917] ${
        layout.borderStyle === 'double'
          ? 'border-[3px] border-double border-[#2b2118] dark:border-foreground/60'
          : layout.borderStyle === 'single'
            ? 'border border-[#2b2118] dark:border-foreground/60'
            : ''
      }`}
    >
      <div
        className="flex items-center justify-between text-[11px] text-[#6b5c4d] dark:text-muted-foreground border-b border-current/30 pb-2 mb-3"
        style={{ fontFamily: "'Noto Serif SC', 'Songti SC', 'SimSun', serif" }}
      >
        <span className="font-bold text-[#111827] dark:text-foreground">
          {layout.showHeaderName ? resolvedBookTitle : ''}
          {layout.showHeaderName && layout.showHallName && hallName ? ` · ${hallName}` : ''}
        </span>
        <span>
{chrome.middleCombinedText}
        </span>
      </div>
      <div className={`flex-1 min-h-0 ${page.type === 'lineage_table' ? 'overflow-y-auto' : 'overflow-hidden'}`}>{body}</div>
      <div className="text-center text-[11px] text-[#6b5c4d] dark:text-muted-foreground pt-2.5 mt-2.5 border-t border-current/15">
        {pageNumberLabel}
      </div>
    </div>
  );
};



const CompiledPageBody: React.FC<{
  page: CompiledPage;
  pageNumberStyle: 'chinese' | 'arabic';
  densityClass: string;
  resolved: ResolvedBookLayoutOptions;
  isModernBook: boolean;
  onJumpToPage?: (pageNo: number) => void;
}> = ({
  page,
  pageNumberStyle,
  densityClass,
  resolved,
  isModernBook,
  onJumpToPage,
}) => {
  const vm = normalizeCompiledPage(page, Math.max(0, (page.pageNo || 1) - 1));

  if (vm.type === 'toc') {
    const entries = vm.tocEntries;
    const isVertical = resolved.tocStyle === 'vertical';
    return (
      <div className="h-full flex flex-col">
        <h2
          className={`text-[17px] font-bold pb-2 mb-3 ${
            isModernBook ? 'text-center' : 'border-b border-current/40'
          }`}
        >
          {isModernBook ? '目录' : '谱书总目'}
        </h2>
        {entries.length === 0 ? (
          <p className="text-[13px] opacity-60">
            在目录编排中添加谱文或谱系后，此处自动生成页码总目。
          </p>
        ) : isVertical ? (
          <div
            className="flex-1 overflow-x-auto flex gap-3 py-1 text-[13px]"
            style={{ writingMode: 'vertical-rl' }}
          >
            {entries.map((entry) => (
              <div
                key={entry.key}
                className="flex items-center justify-between gap-2 border-l border-dashed border-current/20 pl-2"
              >
                <span className={entry.level === 1 ? 'font-bold' : ''}>
                  {entry.title}
                </span>
                <span className="tabular-nums opacity-75">
                  {formatPageNumberLabel(entry.pageNo, pageNumberStyle)}
                </span>
              </div>
            ))}
          </div>
        ) : (
          <div className="space-y-1.5 text-[13px]">
            {entries.map((entry) => {
              const rowContent = (
                <>
                  <span className="truncate">
                    {!isModernBook && entry.sectionLabel && entry.level === 1
                      ? `[${entry.sectionLabel}] `
                      : ''}
                    {entry.title}
                  </span>
                  <span className="tabular-nums shrink-0 ml-3">
                    {formatPageNumberLabel(entry.pageNo, pageNumberStyle)}
                  </span>
                </>
              );

              if (onJumpToPage) {
                return (
                  <button
                    key={entry.key}
                    type="button"
                    onClick={() => onJumpToPage(entry.pageNo)}
                    style={{ paddingLeft: entry.level === 2 ? '18px' : '0' }}
                    className="w-full flex items-center justify-between py-1 border-b border-dotted border-current/25 hover:text-primary transition-colors text-left cursor-pointer"
                  >
                    {rowContent}
                  </button>
                );
              }

              return (
                <div
                  key={entry.key}
                  style={{ paddingLeft: entry.level === 2 ? '18px' : '0' }}
                  className="flex items-center justify-between py-1 border-b border-dotted border-current/25"
                >
                  {rowContent}
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  if (vm.type === 'article') {
    const normalizedHtml = normalizeBookArticleHtml(vm.contentHtml);
    const suppressTitle = shouldSuppressArticlePageTitle(page.title, normalizedHtml);
    return (
      <div>
        {page.title && !suppressTitle && (
          <h2
            className={`text-[16px] font-bold mb-2 ${
              isModernBook ? 'text-center' : ''
            }`}
          >
            {page.title}
          </h2>
        )}
        {page.author && !suppressTitle && (
          <div
            className={`text-[12px] opacity-70 mb-3 ${
              isModernBook ? 'text-center' : ''
            }`}
          >
            {page.author}
          </div>
        )}
        <div
          className={`${densityClass} space-y-2 [&_p]:indent-6 [&_p]:leading-[inherit] [&_li]:leading-[inherit] [&_p[data-cont='1']]:indent-0 [&_p[style*='center']]:indent-0 [&_p[style*='right']]:indent-0 [&_h1]:text-[16px] [&_h1]:font-bold [&_h1]:leading-[1.4] [&_h1]:mt-3 [&_h1]:mb-1.5 [&_h2]:text-[14.5px] [&_h2]:font-bold [&_h2]:leading-[1.45] [&_h2]:mt-2.5 [&_h2]:mb-1 [&_h3]:text-[13.5px] [&_h3]:font-bold [&_h3]:leading-[1.5] [&_h3]:mt-2 [&_h3]:mb-1 [&_ul]:list-disc [&_ul]:pl-5 [&_ul]:space-y-1 [&_ol]:list-decimal [&_ol]:pl-5 [&_ol]:space-y-1 [&_table]:w-full [&_table]:border-collapse [&_table]:my-2 [&_table]:text-[11px] [&_th]:border [&_th]:border-[#7c746a] [&_th]:bg-[#f3efe6] [&_th]:px-1.5 [&_th]:py-1 [&_th]:font-bold [&_td]:border [&_td]:border-[#7c746a] [&_td]:px-1.5 [&_td]:py-1 [&_figure]:my-2 [&_figure]:flex [&_figure]:flex-col [&_figure]:items-center [&_img]:max-w-full [&_img]:max-h-[260px] [&_img]:object-contain [&_figcaption]:text-[11px] [&_figcaption]:opacity-75 [&_figcaption]:mt-1 [&_hr]:border-t [&_hr]:border-[#b8b0a4] [&_hr]:my-2 ${
            suppressTitle
              ? '[&_h1:first-child]:mt-0 [&_h1:first-child]:text-center [&_h1:first-child]:text-[16px] [&_h1:first-child]:font-bold [&_h1:first-child]:mb-2 [&_h2:first-child]:mt-0 [&_h2:first-child]:text-center [&_h2:first-child]:text-[16px] [&_h2:first-child]:font-bold [&_h2:first-child]:mb-2'
              : ''
          }`}
          dangerouslySetInnerHTML={{ __html: normalizedHtml }}
        />
      </div>
    );
  }

  if (vm.type === 'lineage_index') {
    if (isModernBook) {
      const rawRows = page.indexRows ?? [];
      const groups = groupIndexRowsByStrokeAndPinyin(rawRows);
      return (
        <div className="h-full flex flex-col">
          <h2 className="text-[17px] font-bold text-center mb-3">
            {page.title || '索引'}
          </h2>
          <div className="columns-2 sm:columns-4 gap-3 text-[11px] [column-rule:1px_solid_#c8c2ba] flex-1 overflow-hidden">
            {groups.map((g) => (
              <div key={g.strokeCount} className="mb-2 break-inside-avoid-column">
                <div className="bg-[#1c1815] text-white text-center font-bold text-[10px] py-0.5 rounded-[3px] mb-1">
                  {g.strokeLabel}
                </div>
                {g.initialGroups.map((ig) => (
                  <div key={ig.initial} className="mb-1">
                    <div className="text-center font-bold text-[10px] text-[#1c1815] mb-0.5">
                      【 {ig.initial} 】
                    </div>
                    {ig.rows.map((r, rIdx) => (
                      <div
                        key={`${r.name}-${r.pageRef}-${rIdx}`}
                        className="flex items-center justify-between py-0.5 px-0.5"
                      >
                        <span className="truncate">{r.name}</span>
                        {onJumpToPage && r.pageRef > 0 ? (
                          <button
                            type="button"
                            onClick={() => onJumpToPage(r.pageRef)}
                            className="tabular-nums text-[#1c1815] hover:text-primary cursor-pointer shrink-0 ml-1"
                          >
                            {formatCompactPageNo(r.pageRef, pageNumberStyle)}
                          </button>
                        ) : (
                          <span className="tabular-nums shrink-0 ml-1">
                            {formatCompactPageNo(r.pageRef, pageNumberStyle)}
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            ))}
          </div>
        </div>
      );
    }

    const rows = vm.indexRows;
    const colsClass =
      resolved.indexTableColumns === 6
        ? 'grid-cols-3 sm:grid-cols-6'
        : resolved.indexTableColumns === 4
          ? 'grid-cols-2 sm:grid-cols-4'
          : 'grid-cols-3';
    return (
      <div>
        <h2 className="text-[16px] font-bold mb-3">
          {page.title || '族丁检索表'}
        </h2>
        {resolved.indexTableStyle === 'vertical' ? (
          <div className={`grid ${colsClass} gap-2 text-[12px]`}>
            {rows.map((r) => (
              <div
                key={r.key}
                className="border border-current/20 rounded px-2 py-1.5 flex items-center justify-between gap-1"
              >
                <span className="truncate font-semibold">{r.name}</span>
                <span className="tabular-nums opacity-75 shrink-0">
                  {formatPageNumberLabel(r.targetPageNo || 1, pageNumberStyle)}
                </span>
              </div>
            ))}
          </div>
        ) : (
          <table className="w-full border-collapse text-[12px]">
            <thead>
              <tr className="border-b border-current/50">
                <th className="text-left py-1.5">世次</th>
                <th className="text-left py-1.5">谱名</th>
                <th className="text-left py-1.5">父讳</th>
                <th className="text-right py-1.5">页码</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.key} className="border-b border-current/15">
                  <td className="py-1">{r.generationLabel}</td>
                  <td className="py-1 font-semibold">{r.name}</td>
                  <td className="py-1">{r.fatherName}</td>
                  <td className="py-1 text-right tabular-nums">
                    {onJumpToPage && r.targetPageNo > 0 ? (
                      <button
                        type="button"
                        onClick={() => onJumpToPage(r.targetPageNo)}
                        className="text-primary hover:underline cursor-pointer"
                      >
                        {formatPageNumberLabel(r.targetPageNo, pageNumberStyle)}
                      </button>
                    ) : (
                      r.refLabel
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    );
  }

  if (vm.type === 'lineage_tree') {
    const rawPersons = page.treePersons ?? [];
    if (isModernBook || resolved.lineageTreeStyle === 'horizontal') {
      const hLayout = computeHorizontalDiaoxianLayout(
        rawPersons,
        resolved.lineageTreeGenerations || 9,
      );
      const {
        minGen,
        colCount,
        totalRows,
        nodes,
        edges,
        nodeById,
        topContinuationNodes,
      } = hLayout;
      const genCols = Array.from({ length: colCount }, (_, idx) => minGen + idx);

      // Full-width responsive coordinate system: all 9 generations fit 100% of page width without horizontal clipping (ADR-0114)
      const COL_UNIT = 52;
      const ROW_PX = resolved.showTreeSpouse ? 50 : 38;
      const DOT_R = 2.6;
      const DOT_CY_IN_ROW = 9;
      const NAME_BOX_LEFT_IN_COL = 10;
      const NAME_BOX_W = 32; // centered at colIdx * 52 + 26 === exact column/plaque center
      const PARENT_LINE_START_IN_COL = 43.5;
      const SPINE_X_IN_COL = 1.5;
      const svgW = colCount * COL_UNIT;
      const svgH = Math.max(ROW_PX, totalRows * ROW_PX + 8);
      const toPct = (x: number) => `${(x / svgW) * 100}%`;
      const treeTitleText = (page.title ?? '吊线图').trim();
      const getDotCenterX = (colIdx: number, name: string) => {
        const colCenterX = colIdx * COL_UNIT + COL_UNIT / 2;
        const approxNameUnits = Math.min(
          NAME_BOX_W,
          Math.max(10, Array.from(name).length * 8.2),
        );
        return Math.max(
          colIdx * COL_UNIT + 5.5,
          colCenterX - approxNameUnits / 2 - 5.4,
        );
      };

      // Group vertical top-continuation nodes by column so each column gets one clean vertical red spine
      const topContByCol = new Map<
        number,
        Array<{ cy: number; dotCenterX: number }>
      >();
      for (const tn of topContinuationNodes) {
        const list = topContByCol.get(tn.colIdx) ?? [];
        list.push({
          cy: tn.rowIdx * ROW_PX + DOT_CY_IN_ROW,
          dotCenterX: getDotCenterX(tn.colIdx, tn.person.name),
        });
        topContByCol.set(tn.colIdx, list);
      }

      return (
        <div className="h-full flex flex-col">
          {treeTitleText && (
            <h2 className="text-[16px] font-bold text-center mb-2">
              {treeTitleText}
            </h2>
          )}
          <div className="flex-1 overflow-y-auto overflow-x-hidden">
            <div className="w-full">
              <div
                className="grid mb-2"
                style={{ gridTemplateColumns: `repeat(${colCount}, minmax(0, 1fr))` }}
              >
                {genCols.map((g) => (
                  <div key={g} className="px-[1.5px]">
                    <div className="bg-[#1c1815] text-white text-center text-[10px] font-bold py-0.5 border border-[#1c1815] outline outline-1 outline-offset-[-2px] outline-white/80 rounded-[3px] whitespace-nowrap">
                      {g}世
                    </div>
                  </div>
                ))}
              </div>
              <div
                className="relative w-full"
                style={{ height: `${svgH}px` }}
              >
                <svg
                  className="absolute inset-0 w-full h-full pointer-events-none"
                  viewBox={`0 0 ${svgW} ${svgH}`}
                  preserveAspectRatio="none"
                  aria-hidden="true"
                  data-testid="diaoxian-connectors-horizontal"
                >
                  {edges.map((edge) => {
                    const parentNode = nodeById.get(edge.parentId);
                    if (!parentNode) return null;
                    const childNodes = edge.childIds
                      .map((id) => nodeById.get(id))
                      .filter((n): n is NonNullable<typeof n> => Boolean(n));
                    if (childNodes.length === 0) return null;

                    const parentStartX =
                      parentNode.colIdx * COL_UNIT + PARENT_LINE_START_IN_COL;
                    const parentY = parentNode.rowIdx * ROW_PX + DOT_CY_IN_ROW;
                    const minChildCol = Math.min(...childNodes.map((c) => c.colIdx));
                    const spineX = Math.max(
                      parentStartX + 2,
                      minChildCol * COL_UNIT + SPINE_X_IN_COL,
                    );
                    const minY = Math.min(
                      parentY,
                      ...childNodes.map((c) => c.rowIdx * ROW_PX + DOT_CY_IN_ROW),
                    );
                    const maxY = Math.max(
                      parentY,
                      ...childNodes.map((c) => c.rowIdx * ROW_PX + DOT_CY_IN_ROW),
                    );

                    return (
                      <g
                        key={edge.parentId}
                        stroke="#c81e1e"
                        strokeWidth="1.2"
                        fill="none"
                      >
                        <line
                          x1={parentStartX}
                          y1={parentY}
                          x2={spineX}
                          y2={parentY}
                          vectorEffect="non-scaling-stroke"
                        />
                        {maxY > minY && (
                          <line
                            x1={spineX}
                            y1={minY}
                            x2={spineX}
                            y2={maxY}
                            vectorEffect="non-scaling-stroke"
                          />
                        )}
                        {childNodes.map((cn) => {
                          const cy = cn.rowIdx * ROW_PX + DOT_CY_IN_ROW;
                          const dotCenterX = getDotCenterX(cn.colIdx, cn.person.name);
                          return (
                            <line
                              key={cn.person.id}
                              x1={spineX}
                              y1={cy}
                              x2={dotCenterX}
                              y2={cy}
                              vectorEffect="non-scaling-stroke"
                            />
                          );
                        })}
                      </g>
                    );
                  })}
                  {Array.from(topContByCol.entries()).map(([colIdx, items]) => {
                    const spineX = colIdx * COL_UNIT + SPINE_X_IN_COL;
                    const maxY = Math.max(...items.map((it) => it.cy));
                    return (
                      <g
                        key={`top-cont-${colIdx}`}
                        stroke="#c81e1e"
                        strokeWidth="1.2"
                        fill="none"
                      >
                        <line
                          x1={spineX}
                          y1={0}
                          x2={spineX}
                          y2={maxY}
                          vectorEffect="non-scaling-stroke"
                        />
                        {items.map((it, idx) => (
                          <line
                            key={idx}
                            x1={spineX}
                            y1={it.cy}
                            x2={it.dotCenterX}
                            y2={it.cy}
                            vectorEffect="non-scaling-stroke"
                          />
                        ))}
                      </g>
                    );
                  })}
                  {nodes
                    .filter((n) => Boolean(n.person.continuationFromPageRef))
                    .map((n) => {
                      const cy = n.rowIdx * ROW_PX + DOT_CY_IN_ROW;
                      const dotCenterX = getDotCenterX(n.colIdx, n.person.name);
                      const stubStartX = Math.max(0.5, n.colIdx * COL_UNIT + SPINE_X_IN_COL);
                      return (
                        <line
                          key={`anchor-stub-${n.person.id}`}
                          x1={stubStartX}
                          y1={cy}
                          x2={dotCenterX}
                          y2={cy}
                          stroke="#c81e1e"
                          strokeWidth="1.2"
                          vectorEffect="non-scaling-stroke"
                        />
                      );
                    })}
                </svg>
                {nodes.map(({ person: p, colIdx, rowIdx }) => {
                  const isFemale = p.sex === 'female';
                  const dotCenterX = getDotCenterX(colIdx, p.name);
                  const dotCenterY = rowIdx * ROW_PX + DOT_CY_IN_ROW;
                  const textLeftX = colIdx * COL_UNIT + NAME_BOX_LEFT_IN_COL;
                  const textTop = rowIdx * ROW_PX + 1;
                  return (
                    <React.Fragment key={p.id}>
                      <span
                        className={`absolute rounded-full -translate-x-1/2 -translate-y-1/2 ${
                          isFemale
                            ? 'bg-white border-[1.5px] border-[#c81e1e]'
                            : 'bg-[#c81e1e]'
                        }`}
                        style={{
                          left: toPct(dotCenterX),
                          top: `${dotCenterY}px`,
                          width: `${DOT_R * 2}px`,
                          height: `${DOT_R * 2}px`,
                        }}
                      />
                      <div
                        className="absolute leading-tight text-center"
                        style={{
                          left: toPct(textLeftX),
                          top: `${textTop}px`,
                          width: toPct(NAME_BOX_W),
                        }}
                      >
                        <div
                          className="font-bold text-[12px] leading-[16px] text-[#1c1815] truncate"
                          style={{ fontFamily: "'Noto Serif SC', 'Songti SC', 'SimSun', serif" }}
                        >
                          {p.name}
                        </div>
                        {resolved.showTreeSpouse &&
                          (() => {
                            const spouseCaption = formatDiaoxianSpouseCaption(
                              p.spousesText,
                              6,
                            );
                            return spouseCaption ? (
                              <div className="text-[9px] leading-[11px] text-[#5c544d] truncate">
                                {spouseCaption}
                              </div>
                            ) : null;
                          })()}
                        {p.continuationPageRef && (
                          <div className="text-[9px] leading-[11px] text-[#6b635b] tabular-nums">
                            {onJumpToPage ? (
                              <button
                                type="button"
                                onClick={() => onJumpToPage(p.continuationPageRef!)}
                                className="hover:text-primary cursor-pointer"
                              >
                                ↘{formatCompactPageNo(p.continuationPageRef, pageNumberStyle)}
                              </button>
                            ) : (
                              <>↘{formatCompactPageNo(p.continuationPageRef, pageNumberStyle)}</>
                            )}
                          </div>
                        )}
                        {p.continuationFromPageRef && (
                          <div className="text-[9px] leading-[11px] text-[#6b635b] tabular-nums">
                            {onJumpToPage ? (
                              <button
                                type="button"
                                onClick={() => onJumpToPage(p.continuationFromPageRef!)}
                                className="hover:text-primary cursor-pointer"
                              >
                                ↖{formatCompactPageNo(p.continuationFromPageRef, pageNumberStyle)}
                              </button>
                            ) : (
                              <>↖{formatCompactPageNo(p.continuationFromPageRef, pageNumberStyle)}</>
                            )}
                          </div>
                        )}
                      </div>
                    </React.Fragment>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      );
    }

    const vLayout = computeVerticalDiaoxianLayout(rawPersons);
    const TIER_H = resolved.showTreeSpouse ? 82 : 68;
    const SVG_W = 1000;
    const svgH = Math.max(TIER_H, vLayout.generations.length * TIER_H);

    return (
      <div className="h-full flex flex-col">
        <h2 className="text-[16px] font-bold text-center mb-3">
          {page.title || '吊线图'}
        </h2>
        <div className="flex-1 overflow-auto">
          <div className="relative w-full" style={{ height: `${svgH}px` }}>
            <svg
              className="absolute inset-0 w-full pointer-events-none"
              height={svgH}
              viewBox={`0 0 ${SVG_W} ${svgH}`}
              preserveAspectRatio="none"
              aria-hidden="true"
              data-testid="diaoxian-connectors-vertical"
            >
              {vLayout.edges.map((edge) => {
                const pNode = vLayout.nodeById.get(edge.parentId);
                const cNode = vLayout.nodeById.get(edge.childId);
                if (!pNode || !cNode) return null;
                const px = pNode.centerRatio * SVG_W * 0.88;
                const cx = cNode.centerRatio * SVG_W * 0.88;
                const py = pNode.tierIdx * TIER_H + (resolved.showTreeSpouse ? 50 : 38);
                const cy = cNode.tierIdx * TIER_H + 10;
                const midY = (py + cy) / 2;
                return (
                  <path
                    key={`${edge.parentId}-${edge.childId}`}
                    d={`M ${px} ${py} L ${px} ${midY} L ${cx} ${midY} L ${cx} ${cy}`}
                    stroke="#c81e1e"
                    strokeWidth="1.25"
                    fill="none"
                    vectorEffect="non-scaling-stroke"
                  />
                );
              })}
            </svg>
            {vLayout.generations.map((gen, tierIdx) => (
              <div
                key={gen}
                className="absolute left-0 right-0 flex items-center border-t border-dashed border-[#d6cfc7] first:border-t-0"
                style={{ top: `${tierIdx * TIER_H}px`, height: `${TIER_H}px` }}
              >
                <div className="relative flex-1 h-full">
                  {vLayout.nodes
                    .filter((n) => n.tierIdx === tierIdx)
                    .map((n) => (
                      <div
                        key={n.person.id}
                        className="absolute top-[10px] -translate-x-1/2 bg-white border border-[#1c1815] px-2.5 py-1 text-[13px] font-bold text-center whitespace-nowrap rounded-[2px]"
                        style={{ left: `${n.centerRatio * 88}%` }}
                      >
                        <div>{n.person.name}</div>
                        {resolved.showTreeSpouse &&
                          (() => {
                            const spouseCaption = formatDiaoxianSpouseCaption(
                              n.person.spousesText,
                              6,
                            );
                            return spouseCaption ? (
                              <div className="text-[10px] font-normal text-[#5c544d] leading-tight mt-0.5">
                                {spouseCaption}
                              </div>
                            ) : null;
                          })()}
                      </div>
                    ))}
                </div>
                <div className="w-[12%] text-right text-[11px] font-semibold text-[#6b635b] pr-1">
                  {toChineseNumeral(gen)}世
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (vm.type === 'lineage_table') {
    if (isModernBook) {
      const rawEntries: CompiledLineageEntry[] = page.lineageEntries ?? [];
      const grouped = new Map<number, CompiledLineageEntry[]>();
      for (const entry of rawEntries) {
        const list = grouped.get(entry.generation) ?? [];
        list.push(entry);
        grouped.set(entry.generation, list);
      }
      const gens = Array.from(grouped.keys()).sort((a, b) => a - b);
      const cnCount = (n: number) => {
        const digits = ['〇', '一', '二', '三', '四', '五', '六', '七', '八', '九', '十'];
        return n <= 10 ? digits[n] : String(n);
      };
      return (
        <div className="space-y-3">
          {page.title && (
            <h2 className="text-[16px] font-bold text-center">
              {page.title}
              {gens.length > 1
                ? `  第${toChineseNumeral(gens[0])}世—第${toChineseNumeral(gens[gens.length - 1])}世`
                : ''}
            </h2>
          )}
          {gens.map((gen) => (
            <div key={gen} className="space-y-2">
              <div className="flex justify-center">
                <span className="inline-block bg-[#1c1815] text-white text-[11px] font-bold px-5 py-0.5 rounded-[3px] outline outline-1 outline-offset-[-2px] outline-white/80">
                  第{toChineseNumeral(gen)}世
                </span>
              </div>
              {(grouped.get(gen) ?? []).map((entry) => {
                const hasRenderedBio = Boolean(
                  resolved.showBiography && entry.summaryText,
                );
                const { sons, daughters } = partitionChildrenRefsBySex(
                  entry.childrenRefs,
                );
                const spouseFallback = !hasRenderedBio
                  ? formatSpouseFallbackLine(entry)
                  : null;
                return (
                  <div key={entry.id} className="space-y-0.5">
                    <div className="font-bold text-[15px] text-[#1c1815]">
                      {entry.name}
                    </div>
                    <div className="pl-5 text-[13px] text-[#2c2724] space-y-0.5 leading-[1.75]">
                      {hasRenderedBio ? (
                        <div className="whitespace-pre-line">
                          {mergeBiographyRunsWithBoldNames(
                            entry.summaryRuns,
                            entry.summaryText,
                            entry.highlightNames,
                          ).map((seg, sIdx) =>
                            seg.bold ? (
                              <strong key={sIdx} className="font-bold text-[#1c1815]">
                                {seg.text}
                              </strong>
                            ) : (
                              <React.Fragment key={sIdx}>{seg.text}</React.Fragment>
                            ),
                          )}
                        </div>
                      ) : (
                        <>
                          {entry.fatherName && (
                            <div>
                              <strong className="font-bold">{entry.fatherName}</strong>
                              {entry.rank ? entry.rank : '之子'}
                              {entry.fatherPageRef && (
                                <span className="ml-1 text-[10px] text-[#6b635b] tabular-nums">
                                  P{formatCompactPageNo(entry.fatherPageRef, pageNumberStyle)}
                                </span>
                              )}
                            </div>
                          )}
                          {spouseFallback && (
                            <div>
                              {spouseFallback.prefix}{' '}
                              <strong className="font-bold">
                                {spouseFallback.names}
                              </strong>
                            </div>
                          )}
                          {(sons.length > 0 || daughters.length > 0) && (
                            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
                              {sons.length > 0 && (
                                <span className="inline-flex flex-wrap items-baseline gap-x-1.5">
                                  <span>子{cnCount(sons.length)}</span>
                                  {sons.map((c, idx) => (
                                    <span key={`son-${c.name}-${idx}`}>
                                      <strong className="font-bold">{c.name}</strong>
                                      {c.pageRef && (
                                        <span className="ml-0.5 text-[10px] text-[#6b635b] tabular-nums">
                                          P{formatCompactPageNo(c.pageRef, pageNumberStyle)}
                                        </span>
                                      )}
                                    </span>
                                  ))}
                                </span>
                              )}
                              {daughters.length > 0 && (
                                <span className="inline-flex flex-wrap items-baseline gap-x-1.5">
                                  <span>女{cnCount(daughters.length)}</span>
                                  {daughters.map((c, idx) => (
                                    <span key={`dau-${c.name}-${idx}`}>
                                      <strong className="font-bold">{c.name}</strong>
                                      {c.pageRef && (
                                        <span className="ml-0.5 text-[10px] text-[#6b635b] tabular-nums">
                                          P{formatCompactPageNo(c.pageRef, pageNumberStyle)}
                                        </span>
                                      )}
                                    </span>
                                  ))}
                                </span>
                              )}
                            </div>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      );
    }

    return (
      <div>
        <h2 className="text-[16px] font-bold mb-3">{page.title || '谱系表'}</h2>
        <div className="space-y-2.5">
          {vm.lineageEntries.map((e, idx) => {
            const rawEntry = page.lineageEntries?.[idx];
            const avatarUrl =
              resolved.photoDisplayMode !== 'none'
                ? rawEntry?.avatarUrl
                : undefined;
            return (
              <div
                key={e.key}
                className={`pb-2 border-b border-dashed border-current/20 ${
                  avatarUrl && resolved.photoDisplayMode === 'inline_euler'
                    ? 'flex items-start gap-2.5'
                    : ''
                }`}
              >
                {avatarUrl && (
                  <img
                    src={avatarUrl}
                    alt={e.name}
                    className={`rounded object-cover border border-current/20 shrink-0 ${
                      resolved.photoDisplayMode === 'standalone'
                        ? 'w-14 h-16 mb-1.5'
                        : 'w-10 h-12 mt-0.5'
                    }`}
                  />
                )}
                <div className="min-w-0 flex-1">
                  <div className="font-bold text-[14px]">
                    {e.bracketGenerationLabel} {e.name} {e.fatherText}
                  </div>
                  {resolved.showBiography && e.summaryText ? (
                    <div className="text-[13px] opacity-85 mt-0.5 leading-relaxed whitespace-pre-line">
                      {mergeBiographyRunsWithBoldNames(
                        rawEntry?.summaryRuns,
                        e.summaryText,
                        rawEntry?.highlightNames,
                      ).map((seg, sIdx) =>
                        seg.bold ? (
                          <strong key={sIdx} className="font-bold">
                            {seg.text}
                          </strong>
                        ) : (
                          <React.Fragment key={sIdx}>{seg.text}</React.Fragment>
                        ),
                      )}
                    </div>
                  ) : (() => {
                    const spouseFallback = rawEntry
                      ? formatSpouseFallbackLine(rawEntry)
                      : null;
                    return spouseFallback ? (
                      <div className="text-[13px] opacity-85 mt-0.5 leading-relaxed">
                        {spouseFallback.prefix}{' '}
                        <strong className="font-semibold">
                          {spouseFallback.names}
                        </strong>
                      </div>
                    ) : null;
                  })()}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  return null;
};
