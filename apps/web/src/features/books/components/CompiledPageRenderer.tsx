import React, { useMemo } from 'react';
import {
  convertBookRecordScript,
  convertCompiledPageScript,
  useBookScriptConverter,
} from '../domain/bookScriptConverter';
import type { BanxinSide } from '../domain/bookFlipReaderModel';
import { isFrontMatterPageType } from '../domain/bookFrontMatter';
import { buildPageRenderScene } from '../domain/bookPageScene';
import {
  getBookFontStack,
  resolveDensityToken,
} from '../domain/bookTypesettingEngine';
import {
  resolvePageEdgeMarginsMm,
  resolvePaperDimensionsMm,
} from '../domain/bookTypesettingSpec';
import type {
  BookLayoutConfig,
  BookRecord,
  CompiledPage,
} from '../types';
import { CompiledPageBody } from './CompiledPageBody';
import { FrontMatterPage } from './FrontMatterPage';

export { getBookFontStack };

export interface CompiledPageRendererProps {
  page: CompiledPage;
  book: BookRecord;
  layout: BookLayoutConfig;
  /** 整本已编译页列表（用于在 tocEntries 为空时推导 DOM/PDF 一致的回退目录）。 */
  allPages?: CompiledPage[];
  resolvedHall?: string;
  /** 版心（页眉）所在书口侧：left=最左，right=最右；未传时按开本方向默认。 */
  banxinSide?: BanxinSide;
  highlightedField?: string | null;
  qrImageDataUrl?: string;
  onJumpToPage?: (pageNo: number) => void;
}

function resolveOuterBorderClass(
  borderStyle: BookLayoutConfig['borderStyle'],
  variant: 'banxin' | 'modern_header',
): string {
  if (borderStyle === 'none') return '';
  if (borderStyle === 'single') {
    return variant === 'banxin'
      ? 'border border-[#111827] dark:border-foreground/70'
      : 'border border-[#2b2118] dark:border-foreground/60';
  }
  if (borderStyle === 'ornate') {
    return 'border-[3px] border-double border-[#7c2d23] outline outline-1 outline-offset-[-6px] outline-[#b97a6b]';
  }
  return variant === 'banxin'
    ? 'border-[4px] border-double border-[#111827] dark:border-foreground/70'
    : 'border-[3px] border-double border-[#2b2118] dark:border-foreground/60';
}

function calcVerticalFontSize(
  text: string,
  basePx: number,
  maxPx: number,
  maxSpanPx: number,
): number {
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
  allPages,
  resolvedHall,
  banxinSide,
  highlightedField,
  qrImageDataUrl,
  onJumpToPage,
}) => {
  const convertScript = useBookScriptConverter(layout.scriptConversion);
  const effectiveBook = useMemo(
    () => convertBookRecordScript(book, convertScript),
    [book, convertScript],
  );
  const effectivePage = useMemo(
    () => convertCompiledPageScript(page, convertScript),
    [page, convertScript],
  );
  const effectiveAllPages = useMemo(
    () =>
      allPages
        ? allPages.map((p) => convertCompiledPageScript(p, convertScript))
        : undefined,
    [allPages, convertScript],
  );
  const effectiveResolvedHall =
    resolvedHall !== undefined ? convertScript(resolvedHall) : undefined;

  if (isFrontMatterPageType(effectivePage.type)) {
    return (
      <FrontMatterPage
        page={effectivePage}
        book={effectiveBook}
        resolvedHall={effectiveResolvedHall}
        highlightedField={highlightedField}
        qrImageDataUrl={qrImageDataUrl}
      />
    );
  }

  const scene = buildPageRenderScene({
    page: effectivePage,
    book: effectiveBook,
    layout,
    allPages: effectiveAllPages,
    resolvedHall: effectiveResolvedHall,
    banxinSide,
  });
  const { chrome, pageNumberStyle } = scene;
  const {
    headerStyle,
    banxinLayout,
    isSplitTongzi,
    isModernBook,
    isWhiteFishtail,
    effectiveBanxinSide,
    banxinText,
    headerNameText: resolvedBookTitle,
    hallNameText: hallName,
    pageCode,
    pageNumberLabel,
  } = chrome;
  const useBanxinHeader =
    chrome.variant === 'modern_banxin' || chrome.variant === 'classical_banxin';

  const densityClass = resolveDensityToken(layout.density).previewClassName;
  const paperMm = resolvePaperDimensionsMm(layout.paperSize);
  const edgeMm = resolvePageEdgeMarginsMm(layout, banxinSide);
  const pageMarginStyle: React.CSSProperties = {
    paddingTop: `${((edgeMm.topMm / paperMm.heightMm) * 100).toFixed(2)}%`,
    paddingBottom: `${((edgeMm.bottomMm / paperMm.heightMm) * 100).toFixed(2)}%`,
    paddingLeft: `${((edgeMm.leftMm / paperMm.widthMm) * 100).toFixed(2)}%`,
    paddingRight: `${((edgeMm.rightMm / paperMm.widthMm) * 100).toFixed(2)}%`,
  };
  const wrapWithPaperMargins = (content: React.ReactNode) => (
    <div
      data-page-margins={`${edgeMm.topMm}/${edgeMm.rightMm}/${edgeMm.bottomMm}/${edgeMm.leftMm}`}
      className="h-full min-h-0 flex-1 flex flex-col bg-white overflow-hidden"
      style={pageMarginStyle}
    >
      {content}
    </div>
  );

  const body = (
    <CompiledPageBody
      body={scene.body}
      pageNumberStyle={pageNumberStyle}
      densityClass={densityClass}
      onJumpToPage={onJumpToPage}
    />
  );

  if (chrome.variant === 'none') {
    return wrapWithPaperMargins(
      <div
        data-header-style={headerStyle}
        className={`h-full min-h-0 flex-1 flex flex-col overflow-hidden bg-white text-[#1c1917] ${
          layout.borderStyle === 'none' ? '' : 'p-5'
        } ${resolveOuterBorderClass(layout.borderStyle, 'modern_header')}`}
      >
        <div
          className={`flex-1 min-h-0 ${
            page.type === 'lineage_table'
              ? 'overflow-y-auto'
              : 'overflow-hidden'
          }`}
        >
          {body}
        </div>
      </div>,
    );
  }

  if (useBanxinHeader) {
    const railOnLeft = effectiveBanxinSide === 'left';
    const fishtailWrapClass = isWhiteFishtail
      ? 'border-y border-[#111827] dark:border-foreground/60 bg-white dark:bg-card px-1 py-2.5'
      : 'bg-[#111827] dark:bg-foreground px-1 py-2.5';
    const activeMidParts = {
      volumeNo: chrome.middleVolumeNo,
      bodyText: chrome.middleBodyText,
    };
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

    // 筒子页 / 筒子页-居中：大字书名、双黑鱼尾与堂号以对折边为中心半裁（ADR-0126）
    if (isSplitTongzi) {
      const tongziTitleFontPx = calcVerticalFontSize(
        resolvedBookTitle,
        24,
        24,
        236,
      );
      const tongziTitleBoxMinH = Math.max(
        112,
        Math.min(
          252,
          Math.ceil(bookTitleCharCount * tongziTitleFontPx * 1.18) + 18,
        ),
      );
      const tongziHallFontPx = calcVerticalFontSize(hallName, 20, 20, 108);
      const tongziMidFontPx = calcVerticalFontSize(
        activeMidParts.bodyText || activeMidParts.volumeNo,
        11.5,
        11.5,
        210,
      );
      // railOnLeft=true 时折边在左缘（展示右半）；railOnLeft=false 时折边在右缘（展示左半）
      const splitOffsetStyle: React.CSSProperties = railOnLeft
        ? { width: '200%', marginLeft: '-100%' }
        : { width: '200%', marginLeft: '0%' };

      return wrapWithPaperMargins(
        <div
          data-banxin-side={effectiveBanxinSide}
          data-header-style={headerStyle}
          className={`h-full min-h-0 flex-1 flex overflow-hidden bg-white text-[#1c1917] ${
            railOnLeft ? 'flex-row' : 'flex-row-reverse'
          } ${resolveOuterBorderClass(layout.borderStyle, 'banxin')}`}
        >
          <aside
            aria-label={
              banxinLayout === 'tongzi_center' ? '筒子页-居中版心' : '筒子页版心'
            }
            title={banxinText}
            className={`w-8 shrink-0 overflow-hidden ${
              railOnLeft ? 'border-r' : 'border-l'
            } border-[#111827] dark:border-foreground/60 flex flex-col items-stretch justify-between bg-white dark:bg-card`}
          >
            {/* 顶部：对折半裁大字书名 + 上向黑口与下向黑鱼尾 */}
            <div className="shrink-0 flex flex-col items-stretch pt-2.5 overflow-hidden">
              <div
                className="flex items-center justify-center overflow-hidden py-1"
                style={{
                  ...splitOffsetStyle,
                  minHeight: `${tongziTitleBoxMinH}px`,
                }}
              >
                <span
                  className="font-bold tracking-[0.1em] text-[#111827] dark:text-foreground leading-none whitespace-nowrap"
                  style={{
                    writingMode: 'vertical-rl',
                    textOrientation: 'upright',
                    fontSize: `${tongziTitleFontPx}px`,
                    fontFamily: banxinTitleFontFamily,
                  }}
                >
                  {layout.showHeaderName ? resolvedBookTitle : ''}
                </span>
              </div>
              <div style={splitOffsetStyle} className="shrink-0">
                <div className="w-full h-1 bg-[#111827] mb-0.5" />
                <div
                  className="w-full h-5 bg-[#111827]"
                  style={{
                    clipPath:
                      'polygon(0% 0%, 100% 0%, 100% 100%, 50% 42%, 0% 100%)',
                  }}
                />
              </div>
            </div>

            {/* 中段：可读单竖行篇名/支系名 + 紧凑页码 */}
            <div className="flex-1 min-h-0 flex flex-col items-center justify-between py-3 px-0.5 overflow-hidden">
              <div className="flex flex-col items-center gap-1.5 min-h-0 overflow-hidden">
                {activeMidParts.volumeNo && (
                  <span
                    className="font-bold tracking-[0.1em] text-[#111827] dark:text-foreground leading-none whitespace-nowrap shrink-0"
                    style={{
                      writingMode: 'vertical-rl',
                      textOrientation: 'upright',
                      fontSize: `${Math.min(11.5, volumeFontPx)}px`,
                      fontFamily: banxinTitleFontFamily,
                    }}
                  >
                    {activeMidParts.volumeNo}
                  </span>
                )}
                {activeMidParts.bodyText && (
                  <span
                    className="font-normal tracking-[0.1em] text-[#111827] dark:text-foreground leading-none whitespace-nowrap max-h-[210px] overflow-hidden text-ellipsis"
                    style={{
                      writingMode: 'vertical-rl',
                      textOrientation: 'upright',
                      fontSize: `${tongziMidFontPx}px`,
                      fontFamily: banxinBodyFontFamily,
                    }}
                  >
                    {activeMidParts.bodyText}
                  </span>
                )}
              </div>
              <span
                className="tracking-[0.1em] text-[#111827] dark:text-foreground leading-none whitespace-nowrap shrink-0 pt-2"
                style={{
                  writingMode: 'vertical-rl',
                  textOrientation: 'upright',
                  fontSize: `${pageCodeFontPx}px`,
                  fontFamily: banxinBodyFontFamily,
                }}
              >
                {pageCode}
              </span>
            </div>

            {/* 底部：上向黑鱼尾 + 对折半裁大字堂号 */}
            <div className="shrink-0 flex flex-col items-stretch pb-2.5 overflow-hidden">
              <div style={splitOffsetStyle} className="shrink-0">
                <div
                  className="w-full h-5 bg-[#111827]"
                  style={{
                    clipPath:
                      'polygon(0% 0%, 50% 58%, 100% 0%, 100% 100%, 0% 100%)',
                  }}
                />
                <div className="w-full h-1 bg-[#111827] mt-0.5" />
              </div>
              <div
                className="h-[108px] flex items-center justify-center overflow-hidden mt-1"
                style={splitOffsetStyle}
              >
                <span
                  className="font-bold tracking-[0.12em] text-[#111827] dark:text-foreground leading-none whitespace-nowrap"
                  style={{
                    writingMode: 'vertical-rl',
                    textOrientation: 'upright',
                    fontSize: `${tongziHallFontPx}px`,
                    fontFamily: banxinTitleFontFamily,
                  }}
                >
                  {layout.showHallName ? hallName : ''}
                </span>
              </div>
            </div>
          </aside>

          <div
            className={`flex-1 min-h-0 p-5 min-w-0 ${
              page.type === 'lineage_table'
                ? 'overflow-y-auto'
                : 'overflow-hidden'
            }`}
          >
            {body}
          </div>
        </div>
      );
    }

    // 古典三：上下方框书名/堂号 + 对向斜切实心黑栏版心（ADR-0132）
    if (banxinLayout === 'classical_3') {
      const upperSlantClip = railOnLeft
        ? 'polygon(0% 0%, 100% 0%, 100% 100%, 0% 34%)'
        : 'polygon(0% 0%, 100% 0%, 100% 34%, 0% 100%)';
      const lowerSlantClip = railOnLeft
        ? 'polygon(0% 66%, 100% 0%, 100% 100%, 0% 100%)'
        : 'polygon(0% 0%, 100% 66%, 100% 100%, 0% 100%)';

      return wrapWithPaperMargins(
        <div
          data-banxin-side={effectiveBanxinSide}
          data-header-style={headerStyle}
          className={`h-full min-h-0 flex-1 flex overflow-hidden bg-white text-[#1c1917] ${
            railOnLeft ? 'flex-row' : 'flex-row-reverse'
          } ${resolveOuterBorderClass(layout.borderStyle, 'banxin')}`}
        >
          <aside
            aria-label="古典三版心"
            title={banxinText}
            className={`w-12 shrink-0 overflow-hidden ${
              railOnLeft ? 'border-r' : 'border-l'
            } border-[#111827] dark:border-foreground/60 flex flex-col items-stretch justify-between bg-white dark:bg-card`}
          >
            {/* 顶部白底黑框书名 + 斜切实心黑栏 */}
            <div className="shrink-0 flex flex-col items-stretch">
              <div
                className="flex items-center justify-center overflow-hidden px-1 py-2 border-b-[1.5px] border-[#111827] dark:border-foreground/75 bg-white dark:bg-card"
                style={{ minHeight: `${bookTitleBoxMinH}px` }}
              >
                <span
                  className="font-bold tracking-[0.14em] text-[#111827] dark:text-foreground leading-none whitespace-nowrap"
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
                className="w-full h-11 bg-[#111827] dark:bg-foreground"
                style={{ clipPath: upperSlantClip }}
              />
            </div>

            {/* 中段留白：上排卷次/篇名，下排页码 */}
            <div className="flex-1 min-h-0 flex flex-col items-center justify-between py-3 px-1 overflow-hidden">
              <div className="flex flex-col items-center gap-2 min-h-0 overflow-hidden">
                {activeMidParts.volumeNo && (
                  <span
                    className="font-normal tracking-[0.12em] text-[#111827] dark:text-foreground leading-none whitespace-nowrap shrink-0"
                    style={{
                      writingMode: 'vertical-rl',
                      textOrientation: 'upright',
                      fontSize: `${volumeFontPx}px`,
                      fontFamily: banxinBodyFontFamily,
                    }}
                  >
                    {activeMidParts.volumeNo}
                  </span>
                )}
                {activeMidParts.bodyText && (
                  <span
                    className="font-normal tracking-[0.12em] text-[#111827] dark:text-foreground leading-none whitespace-nowrap max-h-[220px] overflow-hidden text-ellipsis"
                    style={{
                      writingMode: 'vertical-rl',
                      textOrientation: 'upright',
                      fontSize: `${railTitleFontPx}px`,
                      fontFamily: banxinBodyFontFamily,
                    }}
                  >
                    {activeMidParts.bodyText}
                  </span>
                )}
              </div>
              <span
                className="tracking-[0.12em] text-[#111827] dark:text-foreground leading-none whitespace-nowrap shrink-0 pt-2"
                style={{
                  writingMode: 'vertical-rl',
                  textOrientation: 'upright',
                  fontSize: `${pageCodeFontPx}px`,
                  fontFamily: banxinBodyFontFamily,
                }}
              >
                {pageCode}
              </span>
            </div>

            {/* 底部对向斜切实心黑栏 + 白底黑框堂号 */}
            <div className="shrink-0 flex flex-col items-stretch">
              <div
                className="w-full h-11 bg-[#111827] dark:bg-foreground"
                style={{ clipPath: lowerSlantClip }}
              />
              <div className="h-[88px] flex items-center justify-center overflow-hidden px-1 py-2 border-t-[1.5px] border-[#111827] dark:border-foreground/75 bg-white dark:bg-card">
                <span
                  className="font-bold tracking-[0.14em] text-[#111827] dark:text-foreground leading-none whitespace-nowrap"
                  style={{
                    writingMode: 'vertical-rl',
                    textOrientation: 'upright',
                    fontSize: `${hallFontPx}px`,
                    fontFamily: banxinTitleFontFamily,
                  }}
                >
                  {layout.showHallName ? hallName : ''}
                </span>
              </div>
            </div>
          </aside>

          <div
            className={`flex-1 min-h-0 p-5 min-w-0 ${
              page.type === 'lineage_table'
                ? 'overflow-y-auto'
                : 'overflow-hidden'
            }`}
          >
            {body}
          </div>
        </div>,
      );
    }

    // 古典二：上下对向双黑鱼尾完整外版心（ADR-0126）
    if (banxinLayout === 'double_black_fishtail') {
      return wrapWithPaperMargins(
        <div
          data-banxin-side={effectiveBanxinSide}
          data-header-style={headerStyle}
          className={`h-full min-h-0 flex-1 flex overflow-hidden bg-white text-[#1c1917] ${
            railOnLeft ? 'flex-row' : 'flex-row-reverse'
          } ${resolveOuterBorderClass(layout.borderStyle, 'banxin')}`}
        >
          <aside
            aria-label="古典二版心"
            title={banxinText}
            className={`w-12 shrink-0 overflow-hidden ${
              railOnLeft ? 'border-r' : 'border-l'
            } border-[#111827] dark:border-foreground/60 flex flex-col items-stretch justify-between bg-white dark:bg-card`}
          >
            {/* 顶部书名 + 横杠 + 下向实心黑鱼尾 */}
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
              <div className="w-full h-1 bg-[#111827] mb-0.5" />
              <div
                className="w-full h-5 bg-[#111827]"
                style={{
                  clipPath:
                    'polygon(0% 0%, 100% 0%, 100% 100%, 50% 42%, 0% 100%)',
                }}
              />
            </div>

            {/* 中段：双鱼尾夹排卷次/支系篇名 + 页码 */}
            <div className="flex-1 min-h-0 flex flex-col items-center justify-between py-3 px-1 overflow-hidden">
              <div className="flex flex-col items-center gap-2 min-h-0 overflow-hidden">
                {activeMidParts.volumeNo && (
                  <span
                    className="font-bold tracking-[0.12em] text-[#111827] dark:text-foreground leading-none whitespace-nowrap shrink-0"
                    style={{
                      writingMode: 'vertical-rl',
                      textOrientation: 'upright',
                      fontSize: `${volumeFontPx}px`,
                      fontFamily: banxinTitleFontFamily,
                    }}
                  >
                    {activeMidParts.volumeNo}
                  </span>
                )}
                {activeMidParts.bodyText && (
                  <span
                    className="font-normal tracking-[0.12em] text-[#111827] dark:text-foreground leading-none whitespace-nowrap max-h-[220px] overflow-hidden text-ellipsis"
                    style={{
                      writingMode: 'vertical-rl',
                      textOrientation: 'upright',
                      fontSize: `${railTitleFontPx}px`,
                      fontFamily: banxinBodyFontFamily,
                    }}
                  >
                    {activeMidParts.bodyText}
                  </span>
                )}
              </div>
              <span
                className="tracking-[0.12em] text-[#111827] dark:text-foreground leading-none whitespace-nowrap shrink-0 pt-2"
                style={{
                  writingMode: 'vertical-rl',
                  textOrientation: 'upright',
                  fontSize: `${pageCodeFontPx}px`,
                  fontFamily: banxinBodyFontFamily,
                }}
              >
                {pageCode}
              </span>
            </div>

            {/* 底部：上向实心黑鱼尾 + 横杠 + 堂号 */}
            <div className="shrink-0 flex flex-col items-center pb-2.5">
              <div
                className="w-full h-5 bg-[#111827]"
                style={{
                  clipPath:
                    'polygon(0% 0%, 50% 58%, 100% 0%, 100% 100%, 0% 100%)',
                }}
              />
              <div className="w-full h-1 bg-[#111827] mt-0.5" />
              <div className="h-[78px] flex items-center justify-center overflow-hidden px-1 mt-1">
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

          <div
            className={`flex-1 min-h-0 p-5 min-w-0 ${
              page.type === 'lineage_table'
                ? 'overflow-y-auto'
                : 'overflow-hidden'
            }`}
          >
            {body}
          </div>
        </div>
      );
    }

    if (isModernBook) {
      return wrapWithPaperMargins(
        <div
          data-banxin-side={effectiveBanxinSide}
          data-header-style={headerStyle}
          className={`h-full min-h-0 flex-1 flex overflow-hidden bg-white text-[#1c1917] ${
            railOnLeft ? 'flex-row' : 'flex-row-reverse'
          } ${resolveOuterBorderClass(layout.borderStyle, 'banxin')}`}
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

            {/* Middle: left = [bold volumeNo] + 章节 · 谱文标题; right = subtitle (or fallback) */}
            <div className="flex-1 min-h-0 flex flex-col items-center justify-start gap-2 pt-4 px-1 overflow-hidden">
              {activeMidParts.volumeNo && (
                <span
                  className="font-bold tracking-[0.12em] text-[#111827] dark:text-foreground leading-none whitespace-nowrap shrink-0"
                  style={{
                    writingMode: 'vertical-rl',
                    textOrientation: 'upright',
                    fontSize: `${volumeFontPx}px`,
                    fontFamily: banxinTitleFontFamily,
                  }}
                >
                  {activeMidParts.volumeNo}
                </span>
              )}
              {activeMidParts.bodyText && (
                <span
                  className="font-normal tracking-[0.12em] text-[#111827] dark:text-foreground leading-none whitespace-nowrap max-h-[240px] overflow-hidden text-ellipsis"
                  style={{
                    writingMode: 'vertical-rl',
                    textOrientation: 'upright',
                    fontSize: `${railTitleFontPx}px`,
                    fontFamily: banxinBodyFontFamily,
                  }}
                >
                  {activeMidParts.bodyText}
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

          <div
            className={`flex-1 min-h-0 p-5 min-w-0 ${
              page.type === 'lineage_table'
                ? 'overflow-y-auto'
                : 'overflow-hidden'
            }`}
          >
            {body}
          </div>
        </div>
      );
    }

    return wrapWithPaperMargins(
      <div
        data-banxin-side={effectiveBanxinSide}
        data-header-style={headerStyle}
        className={`h-full min-h-0 flex-1 flex overflow-hidden bg-white text-[#1c1917] ${
          railOnLeft ? 'flex-row' : 'flex-row-reverse'
        } ${resolveOuterBorderClass(layout.borderStyle, 'banxin')}`}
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
              {activeMidParts.volumeNo && (
                <span
                  className="font-bold tracking-[0.12em] text-[#111827] dark:text-foreground leading-none whitespace-nowrap shrink-0"
                  style={{
                    writingMode: 'vertical-rl',
                    textOrientation: 'upright',
                    fontSize: `${volumeFontPx}px`,
                    fontFamily: banxinTitleFontFamily,
                  }}
                >
                  {activeMidParts.volumeNo}
                </span>
              )}
              {activeMidParts.bodyText && (
                <span
                  className="font-normal tracking-[0.12em] text-[#111827] dark:text-foreground leading-none whitespace-nowrap max-h-[220px] overflow-hidden text-ellipsis"
                  style={{
                    writingMode: 'vertical-rl',
                    textOrientation: 'upright',
                    fontSize: `${railTitleFontPx}px`,
                    fontFamily: banxinBodyFontFamily,
                  }}
                >
                  {activeMidParts.bodyText}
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

          <div
            className={`${fishtailWrapClass} h-[112px] shrink-0 flex items-center justify-center`}
          >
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

        <div
          className={`flex-1 min-h-0 p-5 min-w-0 ${
            page.type === 'lineage_table'
              ? 'overflow-y-auto'
              : 'overflow-hidden'
          }`}
        >
          {body}
        </div>
      </div>
    );
  }

  return wrapWithPaperMargins(
    <div
      data-header-style={headerStyle}
      className={`h-full min-h-0 flex-1 flex flex-col p-5 overflow-hidden bg-white text-[#1c1917] ${resolveOuterBorderClass(layout.borderStyle, 'modern_header')}`}
    >
      <div
        className="flex items-center justify-between text-[11px] text-[#6b5c4d] dark:text-muted-foreground border-b border-current/30 pb-2 mb-3"
        style={{ fontFamily: "'Noto Serif SC', 'Songti SC', 'SimSun', serif" }}
      >
        <span className="font-bold text-[#111827] dark:text-foreground">
          {layout.showHeaderName ? resolvedBookTitle : ''}
          {layout.showHeaderName && layout.showHallName && hallName
            ? ` · ${hallName}`
            : ''}
        </span>
        <span>{chrome.middleCombinedText}</span>
      </div>
      <div
        className={`flex-1 min-h-0 ${
          page.type === 'lineage_table'
            ? 'overflow-y-auto'
            : 'overflow-hidden'
        }`}
      >
        {body}
      </div>
      <div className="text-center text-[11px] text-[#6b5c4d] dark:text-muted-foreground pt-2.5 mt-2.5 border-t border-current/15">
        {pageNumberLabel}
      </div>
    </div>
  );
};
