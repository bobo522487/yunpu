import { normalizeCompiledPage } from '@yunpu/genealogy-core';
import React from 'react';
import {
  formatBanxinPageNumber,
  formatBanxinText,
  formatPageNumberLabel,
  toChineseNumeral,
} from '../bookFormat';
import { getPublicationFontStack } from '@/lib/banxinTypography';
import { resolveCoverSubtitle } from '../domain/bookCover';
import type { BanxinSide } from '../domain/bookFlipReaderModel';
import { isFrontMatterPageType } from '../domain/bookFrontMatter';
import {
  resolveBookLayoutOptions,
  type ResolvedBookLayoutOptions,
} from '../domain/bookLayoutPresets';
import { groupIndexRowsByStrokeAndPinyin } from '../domain/chineseIndexGrouper';
import { FrontMatterPage } from './FrontMatterPage';
import type {
  BookLayoutConfig,
  BookRecord,
  CompiledLineageEntry,
  CompiledPage,
} from '../types';

export const getBookFontStack = getPublicationFontStack;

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
  const isModernBook = layout.lineageStyle === 'modern_double';
  const useBanxinHeader =
    resolved.headerStyle === 'style_1' ||
    resolved.headerStyle === 'style_2' ||
    (layout.bindingStyle === 'thread' && resolved.headerStyle !== 'style_3');
  const isWhiteFishtail = resolved.headerStyle === 'style_2';

  const resolvedBookTitle = (page.headerTitle || book.headerName || book.bookName || '').trim();
  const resolvedVolume = (book.volumeNo ?? '').trim();
  const resolvedSubtitle =
    resolveCoverSubtitle(book.layoutConfig?.publishingMeta, book.compilationDate) ||
    resolvedVolume;
  const hallName = (page.hallName || book.hallName || resolvedHall || '').trim();
  const effectiveBanxinSide: BanxinSide =
    banxinSide ?? (resolved.openDirection === 'left' ? 'right' : 'left');

  const banxinText = formatBanxinText({
    bookName: resolvedBookTitle,
    volumeNo: resolvedVolume,
    pageNo: page.pageNo,
    hallName,
    showHeaderName: layout.showHeaderName,
    showHallName: layout.showHallName,
    pageNumberStyle: layout.pageNumberStyle,
  });

  const pageCode =
    layout.pageNumberStyle === 'arabic'
      ? isModernBook
        ? String(page.pageNo)
        : String(page.pageNo).padStart(3, '0')
      : formatBanxinPageNumber(page.pageNo);

  const densityClass =
    layout.density === 'loose'
      ? 'text-[14px] leading-[2.05]'
      : layout.density === 'compact'
        ? 'text-[12px] leading-[1.7]'
        : 'text-[13px] leading-[1.9]';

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
    const railTitle = (page.eyebrowTitle || page.chapterTitle || page.title || '').trim();
    const modernMidText = railOnLeft ? railTitle : resolvedSubtitle || railTitle;
    const bookTitleFontPx = calcVerticalFontSize(resolvedBookTitle, 14, 14, 112);
    const volumeFontPx = calcVerticalFontSize(resolvedVolume, 12, 12, 84);
    const railTitleFontPx = calcVerticalFontSize(
      isModernBook ? modernMidText : railTitle,
      12,
      12,
      230,
    );
    const pageCodeFontPx = calcVerticalFontSize(pageCode, 11, 11, 72);
    const hallFontPx = calcVerticalFontSize(hallName, 14, 14, 88);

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
            className={`w-11 shrink-0 overflow-hidden ${
              railOnLeft ? 'border-r' : 'border-l'
            } border-[#111827] dark:border-foreground/60 flex flex-col items-stretch justify-between bg-white dark:bg-card`}
          >
            {/* Top book title + upper fishtail */}
            <div className="shrink-0 flex flex-col items-center pt-3">
              <div className="h-[104px] flex items-center justify-center overflow-hidden px-1">
                <span
                  className="font-bold tracking-[0.14em] text-[#111827] dark:text-foreground leading-none whitespace-nowrap"
                  style={{
                    writingMode: 'vertical-rl',
                    textOrientation: 'upright',
                    fontSize: `${bookTitleFontPx}px`,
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

            {/* Middle: left page = chapter name, right page = book subtitle */}
            <div className="flex-1 min-h-0 flex flex-col items-center justify-start pt-4 px-1 overflow-hidden">
              {modernMidText && (
                <span
                  className="font-normal tracking-[0.12em] text-[#111827] dark:text-foreground leading-none whitespace-nowrap max-h-[260px] overflow-hidden text-ellipsis"
                  style={{
                    writingMode: 'vertical-rl',
                    textOrientation: 'upright',
                    fontSize: `${railTitleFontPx}px`,
                    fontFamily: "'Noto Serif SC', 'Songti SC', 'SimSun', serif",
                  }}
                >
                  {modernMidText}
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

          <div className="flex-1 min-h-0 p-5 min-w-0 overflow-hidden">{body}</div>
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
          className={`w-11 shrink-0 overflow-hidden ${
            railOnLeft ? 'border-r' : 'border-l'
          } border-[#111827] dark:border-foreground/60 flex flex-col items-stretch justify-between bg-white dark:bg-card`}
        >
          <div className={`${fishtailWrapClass} h-[142px] shrink-0 flex items-center justify-center`}>
            <div
              className="w-full h-full bg-white dark:bg-card flex items-center justify-center py-2 overflow-hidden"
              style={{
                clipPath:
                  'polygon(50% 0%, 100% 10%, 100% 90%, 50% 100%, 0% 90%, 0% 10%)',
              }}
            >
              <span
                className="font-bold tracking-[0.14em] text-[#111827] dark:text-foreground leading-none whitespace-nowrap"
                style={{
                  writingMode: 'vertical-rl',
                  textOrientation: 'upright',
                  fontSize: `${bookTitleFontPx}px`,
                }}
              >
                {layout.showHeaderName ? resolvedBookTitle : ''}
              </span>
            </div>
          </div>

          <div className="flex-1 min-h-0 flex flex-col items-center justify-between py-2.5 px-1 overflow-hidden">
            <div className="flex flex-col items-center gap-2 min-h-0 overflow-hidden">
              {layout.showHeaderName && resolvedVolume && (
                <span
                  className="font-bold tracking-[0.14em] text-[#111827] dark:text-foreground leading-none whitespace-nowrap shrink-0"
                  style={{
                    writingMode: 'vertical-rl',
                    textOrientation: 'upright',
                    fontSize: `${volumeFontPx}px`,
                  }}
                >
                  {resolvedVolume}
                </span>
              )}
              {railTitle && (
                <span
                  className="font-medium tracking-[0.12em] text-[#111827] dark:text-foreground leading-none whitespace-nowrap max-h-[240px] overflow-hidden text-ellipsis"
                  style={{
                    writingMode: 'vertical-rl',
                    textOrientation: 'upright',
                    fontSize: `${railTitleFontPx}px`,
                    fontFamily: "'Noto Serif SC', 'Songti SC', 'SimSun', serif",
                  }}
                >
                  {railTitle}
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
                className="font-bold tracking-[0.14em] text-[#111827] dark:text-foreground leading-none whitespace-nowrap"
                style={{
                  writingMode: 'vertical-rl',
                  textOrientation: 'upright',
                  fontSize: `${hallFontPx}px`,
                }}
              >
                {layout.showHallName ? hallName : ''}
              </span>
            </div>
          </div>
        </aside>

        <div className="flex-1 min-h-0 p-5 min-w-0 overflow-hidden">{body}</div>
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
      <div className="flex items-center justify-between text-[11px] text-[#6b5c4d] dark:text-muted-foreground border-b border-current/30 pb-2 mb-3">
        <span>
          {layout.showHeaderName ? `${resolvedBookTitle} ${resolvedVolume}` : ''}
        </span>
        <span>{page.eyebrowTitle}</span>
        <span>{layout.showHallName ? hallName : ''}</span>
      </div>
      <div className="flex-1 min-h-0 overflow-hidden">{body}</div>
      <div className="text-center text-[11px] text-[#6b5c4d] dark:text-muted-foreground pt-2.5 mt-2.5 border-t border-current/15">
        {formatPageNumberLabel(page.pageNo, layout.pageNumberStyle)}
      </div>
    </div>
  );
};

const PREVIEW_TREE_INDENT_STEP_PX = 14;

function formatCompactPageNo(pageNo: number, style: 'chinese' | 'arabic'): string {
  return style === 'chinese' ? toChineseNumeral(pageNo) : String(pageNo);
}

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
    return (
      <div>
        {page.title && (
          <h2
            className={`text-[17px] font-bold mb-2 ${
              isModernBook ? 'text-center' : ''
            }`}
          >
            {page.title}
          </h2>
        )}
        {page.author && (
          <div
            className={`text-[12px] opacity-70 mb-3 ${
              isModernBook ? 'text-center' : ''
            }`}
          >
            {page.author}
          </div>
        )}
        <div
          className={`${densityClass} space-y-2 [&_p]:indent-6`}
          dangerouslySetInnerHTML={{ __html: vm.contentHtml }}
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
    if (isModernBook || resolved.lineageTreeStyle === 'horizontal') {
      const rawPersons = page.treePersons ?? [];
      const minGen =
        rawPersons.length > 0
          ? Math.min(...rawPersons.map((p) => p.generation))
          : 1;
      const colCount = Math.min(9, Math.max(1, resolved.lineageTreeGenerations || 9));
      const genCols = Array.from({ length: colCount }, (_, idx) => minGen + idx);
      return (
        <div className="h-full flex flex-col">
          <h2 className="text-[16px] font-bold text-center mb-2.5">
            {page.title || '吊线图'}
          </h2>
          <div
            className="grid gap-1 mb-2.5"
            style={{ gridTemplateColumns: `repeat(${colCount}, minmax(0, 1fr))` }}
          >
            {genCols.map((g) => (
              <div
                key={g}
                className="bg-[#1c1815] text-white text-center text-[10px] font-bold py-1 border border-[#1c1815] outline outline-1 outline-offset-[-2px] outline-white/80 rounded-[3px]"
              >
                {g}世
              </div>
            ))}
          </div>
          <div
            className="grid gap-1 flex-1 overflow-hidden"
            style={{ gridTemplateColumns: `repeat(${colCount}, minmax(0, 1fr))` }}
          >
            {genCols.map((g) => {
              const colPersons = rawPersons.filter((p) => p.generation === g);
              return (
                <div key={g} className="space-y-2">
                  {colPersons.map((p) => (
                    <div key={p.id} className="leading-tight">
                      <div className="flex items-center gap-1">
                        <span className="w-1.5 h-1.5 rounded-full bg-[#c81e1e] shrink-0" />
                        <span className="font-bold text-[11px] truncate">
                          {p.name}
                        </span>
                      </div>
                      {p.shixiPageRef && (
                        <div className="pl-2.5 text-[9px] text-[#6b635b] tabular-nums">
                          {onJumpToPage ? (
                            <button
                              type="button"
                              onClick={() => onJumpToPage(p.shixiPageRef!)}
                              className="hover:text-primary cursor-pointer"
                            >
                              图{formatCompactPageNo(p.shixiPageRef, pageNumberStyle)}
                            </button>
                          ) : (
                            <>图{formatCompactPageNo(p.shixiPageRef, pageNumberStyle)}</>
                          )}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              );
            })}
          </div>
        </div>
      );
    }

    return (
      <div>
        <h2 className="text-[16px] font-bold mb-3">{page.title || '吊线图'}</h2>
        <div className="space-y-1.5 text-[13px]">
          {vm.treePersons.map((tp) => (
            <div
              key={tp.key}
              className="flex items-center gap-1.5"
              style={{
                marginLeft: `${tp.indentLevel * PREVIEW_TREE_INDENT_STEP_PX}px`,
              }}
            >
              <span className="text-[#8c2d25] dark:text-primary shrink-0">
                {tp.generationLabel}
              </span>
              <strong>{tp.name}</strong>
              {tp.rank && <span className="opacity-70">({tp.rank})</span>}
            </div>
          ))}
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
              {(grouped.get(gen) ?? []).map((entry) => (
                <div key={entry.id} className="space-y-0.5">
                  <div className="font-bold text-[14px] text-[#1c1815]">
                    {entry.name}
                  </div>
                  <div className="pl-5 text-[12px] text-[#2c2724] space-y-0.5 leading-relaxed">
                    {entry.fatherName && (
                      <div>
                        {entry.fatherName}
                        {entry.rank ? entry.rank : '之子'}
                        {entry.fatherPageRef && (
                          <span className="ml-1 text-[10px] text-[#6b635b] tabular-nums">
                            P{formatCompactPageNo(entry.fatherPageRef, pageNumberStyle)}
                          </span>
                        )}
                      </div>
                    )}
                    {resolved.showBiography && entry.summaryText ? (
                      <div>{entry.summaryText}</div>
                    ) : entry.spousesText ? (
                      <div>
                        妣 <strong className="font-bold">{entry.spousesText}</strong>
                      </div>
                    ) : null}
                    {entry.childrenRefs && entry.childrenRefs.length > 0 && (
                      <div className="flex flex-wrap items-baseline gap-x-2">
                        <span>子{cnCount(entry.childrenRefs.length)}</span>
                        {entry.childrenRefs.map((c, idx) => (
                          <span key={`${c.name}-${idx}`}>
                            <strong className="font-bold">{c.name}</strong>
                            {c.pageRef && (
                              <span className="ml-0.5 text-[10px] text-[#6b635b] tabular-nums">
                                P{formatCompactPageNo(c.pageRef, pageNumberStyle)}
                              </span>
                            )}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              ))}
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
                  {resolved.showBiography && e.summaryText && (
                    <div className="text-[13px] opacity-85 mt-0.5 leading-relaxed">
                      {e.summaryText}
                    </div>
                  )}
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
