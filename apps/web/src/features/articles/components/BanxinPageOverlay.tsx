import React from 'react';
import { toChineseNumeral } from '@yunpu/genealogy-core';
import {
  BANXIN_SERIF_FONT_STACK,
  formatBanxinPageNumber,
} from '@/lib/banxinTypography';
import { PAGINATED_SHEET_SPEC } from '../extensions/createArticleExtensions';
import type { ArticleWritingMode } from '../extensions/ArticleDocument';
import type { ArticleSheetSpec } from '../domain/articleBookLayout';
import {
  computeVerticalLayoutMetrics,
  computeVerticalStageWidth,
} from '../domain/articleVerticalLayout';

export interface BanxinPageOverlayProps {
  pageCount: number;
  bookName: string;
  volumeNo: string;
  articleTitle: string;
  hallName: string;
  writingMode?: ArticleWritingMode;
  sheetSpec?: ArticleSheetSpec;
}

const LEGACY_OVERLAY_SPEC: ArticleSheetSpec = {
  ...PAGINATED_SHEET_SPEC,
  frameTopPx: 12,
  frameBottomPx: 12,
  frameLeftPx: 0,
  frameRightPx: 14,
  railWidthPx: 52,
  headerStyle: 'style_1',
  borderStyle: 'double',
  fishtailStyle: 'black',
  pageNumberStyle: 'chinese',
  showHeaderName: true,
  showHallName: true,
  paperSize: 'd16_210x285',
  paperWidthMm: 210,
  paperHeightMm: 285,
  bindingStyle: 'thread',
  marginsMm: {
    topMm: 4,
    bottomMm: 4,
    spineMm: 4,
    foreEdgeMm: 0,
  },
};

function resolveOuterBorderClass(
  borderStyle: ArticleSheetSpec['borderStyle'],
  variant: 'banxin' | 'modern_header',
): string {
  if (borderStyle === 'none') return '';
  if (borderStyle === 'single') {
    return variant === 'banxin'
      ? 'border border-[#111827] dark:border-foreground/75'
      : 'border border-[#2b2118] dark:border-foreground/60';
  }
  if (borderStyle === 'ornate') {
    return 'border-[3px] border-double border-[#7c2d23] outline outline-1 outline-offset-[-6px] outline-[#b97a6b]';
  }
  return variant === 'banxin'
    ? 'border-y-[4px] border-r-[4px] border-l border-double border-[#111827] dark:border-foreground/75'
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
  const fitted = Math.floor(maxSpanPx / (len * 1.18));
  return Math.max(9, Math.min(maxPx, Math.min(basePx, fitted)));
}

function formatOverlayPageCode(
  pageNo: number,
  style: ArticleSheetSpec['pageNumberStyle'],
): string {
  return style === 'arabic' ? String(pageNo) : formatBanxinPageNumber(pageNo);
}

function formatModernFooterPageLabel(
  pageNo: number,
  style: ArticleSheetSpec['pageNumberStyle'],
): string {
  return style === 'arabic'
    ? `第 ${pageNo} 页`
    : `第 ${toChineseNumeral(pageNo)} 页`;
}

interface RailProps {
  bookName: string;
  volumeNo: string;
  articleTitle: string;
  hallName: string;
  pageCode: string;
  spec: ArticleSheetSpec;
}

/** 古典一：上下鱼尾框完整外版心（支持黑鱼尾 / 白鱼尾） */
const Style1BanxinRail: React.FC<RailProps> = ({
  bookName,
  volumeNo,
  articleTitle,
  hallName,
  pageCode,
  spec,
}) => {
  const isWhiteFishtail = spec.fishtailStyle === 'white';
  const fishtailWrapClass = isWhiteFishtail
    ? 'border-y border-[#111827] dark:border-foreground/75 bg-white dark:bg-card px-[3px] py-3'
    : 'bg-[#111827] dark:bg-foreground px-[3px] py-3';
  const titleFontPx = calcVerticalFontSize(bookName, 18, 18, 175);
  const hallFontPx = calcVerticalFontSize(hallName, 16, 16, 115);

  return (
    <div
      style={{
        width: `${spec.railWidthPx}px`,
        fontFamily: BANXIN_SERIF_FONT_STACK,
      }}
      className="shrink-0 border-r-[1.5px] border-[#111827] dark:border-foreground/75 flex flex-col items-stretch justify-between bg-white dark:bg-card box-border overflow-hidden"
    >
      <div
        className={`${fishtailWrapClass} min-h-[168px] flex items-center justify-center border-b border-[#111827]`}
      >
        <div
          className="w-full h-full min-h-[118px] bg-white dark:bg-card flex items-center justify-center py-2.5 px-0.5 overflow-hidden"
          style={{
            clipPath:
              'polygon(50% 0%, 100% 10%, 100% 90%, 50% 100%, 0% 90%, 0% 10%)',
          }}
        >
          <span
            className="font-bold tracking-[3px] text-[#111827] dark:text-foreground leading-none whitespace-nowrap"
            style={{
              writingMode: 'vertical-rl',
              textOrientation: 'upright',
              fontSize: `${titleFontPx}px`,
            }}
          >
            {spec.showHeaderName ? bookName : ''}
          </span>
        </div>
      </div>

      <div className="flex-1 flex flex-col items-center justify-between py-3.5 px-1 min-h-0 overflow-hidden">
        <div className="flex flex-col items-center gap-3 min-h-0 overflow-hidden">
          {volumeNo && (
            <span
              className="text-[15px] font-bold tracking-[3px] text-[#111827] dark:text-foreground leading-none whitespace-nowrap shrink-0"
              style={{
                writingMode: 'vertical-rl',
                textOrientation: 'upright',
              }}
            >
              {volumeNo}
            </span>
          )}
          {articleTitle && (
            <span
              className="text-[14px] font-medium tracking-[3px] text-[#111827] dark:text-foreground leading-[1.25] max-h-[210px] overflow-hidden"
              style={{
                writingMode: 'vertical-rl',
                textOrientation: 'upright',
              }}
            >
              {articleTitle}
            </span>
          )}
        </div>
        <span
          className="text-[12px] tracking-[2px] text-[#111827] dark:text-foreground pb-1 whitespace-nowrap shrink-0"
          style={{
            writingMode: 'vertical-rl',
            textOrientation: 'upright',
          }}
        >
          {pageCode}
        </span>
      </div>

      <div
        className={`${fishtailWrapClass} min-h-[136px] flex items-center justify-center border-t border-[#111827]`}
      >
        <div
          className="w-full h-full min-h-[92px] bg-white dark:bg-card flex items-center justify-center py-2.5 px-0.5 overflow-hidden"
          style={{
            clipPath:
              'polygon(50% 0%, 100% 10%, 100% 90%, 50% 100%, 0% 90%, 0% 10%)',
          }}
        >
          <span
            className="font-bold tracking-[3px] text-[#111827] dark:text-foreground leading-none whitespace-nowrap"
            style={{
              writingMode: 'vertical-rl',
              textOrientation: 'upright',
              fontSize: `${hallFontPx}px`,
            }}
          >
            {spec.showHallName ? hallName : ''}
          </span>
        </div>
      </div>
    </div>
  );
};

/** 古典二：上下对向双黑鱼尾完整外版心（与 CompiledPageRenderer double_black_fishtail 1:1） */
const Style2BanxinRail: React.FC<RailProps> = ({
  bookName,
  volumeNo,
  articleTitle,
  hallName,
  pageCode,
  spec,
}) => {
  const titleFontPx = calcVerticalFontSize(bookName, 17, 17, 190);
  const hallFontPx = calcVerticalFontSize(hallName, 14, 14, 96);

  return (
    <div
      style={{
        width: `${spec.railWidthPx}px`,
        fontFamily: BANXIN_SERIF_FONT_STACK,
      }}
      className="shrink-0 border-r-[1.5px] border-[#111827] dark:border-foreground/75 flex flex-col items-stretch justify-between bg-white dark:bg-card box-border overflow-hidden"
    >
      <div className="shrink-0 flex flex-col items-center pt-3">
        <div className="min-h-[120px] flex items-center justify-center overflow-hidden px-1 py-1.5">
          <span
            className="font-bold tracking-[3px] text-[#111827] dark:text-foreground leading-none whitespace-nowrap"
            style={{
              writingMode: 'vertical-rl',
              textOrientation: 'upright',
              fontSize: `${titleFontPx}px`,
            }}
          >
            {spec.showHeaderName ? bookName : ''}
          </span>
        </div>
        <div className="w-full h-1 bg-[#111827] dark:bg-foreground mb-0.5" />
        <div
          className="w-full h-5 bg-[#111827] dark:bg-foreground"
          style={{
            clipPath: 'polygon(0% 0%, 100% 0%, 100% 100%, 50% 42%, 0% 100%)',
          }}
        />
      </div>

      <div className="flex-1 min-h-0 flex flex-col items-center justify-between py-3 px-1 overflow-hidden">
        <div className="flex flex-col items-center gap-2.5 min-h-0 overflow-hidden">
          {volumeNo && (
            <span
              className="text-[14px] font-bold tracking-[2px] text-[#111827] dark:text-foreground leading-none whitespace-nowrap shrink-0"
              style={{
                writingMode: 'vertical-rl',
                textOrientation: 'upright',
              }}
            >
              {volumeNo}
            </span>
          )}
          {articleTitle && (
            <span
              className="text-[13px] font-normal tracking-[2px] text-[#111827] dark:text-foreground leading-[1.25] max-h-[210px] overflow-hidden"
              style={{
                writingMode: 'vertical-rl',
                textOrientation: 'upright',
              }}
            >
              {articleTitle}
            </span>
          )}
        </div>
        <span
          className="text-[12px] tracking-[2px] text-[#111827] dark:text-foreground leading-none whitespace-nowrap shrink-0 pt-2"
          style={{
            writingMode: 'vertical-rl',
            textOrientation: 'upright',
          }}
        >
          {pageCode}
        </span>
      </div>

      <div className="shrink-0 flex flex-col items-center pb-2.5">
        <div
          className="w-full h-5 bg-[#111827] dark:bg-foreground"
          style={{
            clipPath: 'polygon(0% 0%, 50% 58%, 100% 0%, 100% 100%, 0% 100%)',
          }}
        />
        <div className="w-full h-1 bg-[#111827] dark:bg-foreground mt-0.5" />
        <div className="h-[88px] flex items-center justify-center overflow-hidden px-1 mt-1">
          <span
            className="font-normal tracking-[3px] text-[#111827] dark:text-foreground leading-none whitespace-nowrap"
            style={{
              writingMode: 'vertical-rl',
              textOrientation: 'upright',
              fontSize: `${hallFontPx}px`,
            }}
          >
            {spec.showHallName ? hallName : ''}
          </span>
        </div>
      </div>
    </div>
  );
};

/** 筒子页 / 筒子页-居中：大字书名、双黑鱼尾与堂号以左折边为中心半裁（ADR-0126 / ADR-0128） */
const SplitTongziBanxinRail: React.FC<RailProps> = ({
  bookName,
  volumeNo,
  articleTitle,
  hallName,
  pageCode,
  spec,
}) => {
  const titleFontPx = calcVerticalFontSize(bookName, 24, 24, 210);
  const hallFontPx = calcVerticalFontSize(hallName, 20, 20, 108);
  const splitOffsetStyle: React.CSSProperties = {
    width: '200%',
    marginLeft: '-100%',
  };

  return (
    <div
      style={{
        width: `${spec.railWidthPx}px`,
        fontFamily: BANXIN_SERIF_FONT_STACK,
      }}
      className="shrink-0 border-r-[1.5px] border-[#111827] dark:border-foreground/75 flex flex-col items-stretch justify-between bg-white dark:bg-card box-border overflow-hidden"
    >
      <div className="shrink-0 flex flex-col items-stretch pt-2.5 overflow-hidden">
        <div
          className="min-h-[120px] flex items-center justify-center overflow-hidden py-1"
          style={splitOffsetStyle}
        >
          <span
            className="font-bold tracking-[0.1em] text-[#111827] dark:text-foreground leading-none whitespace-nowrap"
            style={{
              writingMode: 'vertical-rl',
              textOrientation: 'upright',
              fontSize: `${titleFontPx}px`,
            }}
          >
            {spec.showHeaderName ? bookName : ''}
          </span>
        </div>
        <div style={splitOffsetStyle} className="shrink-0">
          <div className="w-full h-1 bg-[#111827] dark:bg-foreground mb-0.5" />
          <div
            className="w-full h-5 bg-[#111827] dark:bg-foreground"
            style={{
              clipPath: 'polygon(0% 0%, 100% 0%, 100% 100%, 50% 42%, 0% 100%)',
            }}
          />
        </div>
      </div>

      <div className="flex-1 min-h-0 flex flex-col items-center justify-between py-3 px-0.5 overflow-hidden">
        <div className="flex flex-col items-center gap-1.5 min-h-0 overflow-hidden">
          {volumeNo && (
            <span
              className="text-[12px] font-bold tracking-[0.1em] text-[#111827] dark:text-foreground leading-none whitespace-nowrap shrink-0"
              style={{
                writingMode: 'vertical-rl',
                textOrientation: 'upright',
              }}
            >
              {volumeNo}
            </span>
          )}
          {articleTitle && (
            <span
              className="text-[12px] font-normal tracking-[0.1em] text-[#111827] dark:text-foreground leading-none whitespace-nowrap max-h-[200px] overflow-hidden"
              style={{
                writingMode: 'vertical-rl',
                textOrientation: 'upright',
              }}
            >
              {articleTitle}
            </span>
          )}
        </div>
        <span
          className="text-[12px] tracking-[0.1em] text-[#111827] dark:text-foreground leading-none whitespace-nowrap shrink-0 pt-2"
          style={{
            writingMode: 'vertical-rl',
            textOrientation: 'upright',
          }}
        >
          {pageCode}
        </span>
      </div>

      <div className="shrink-0 flex flex-col items-stretch pb-2.5 overflow-hidden">
        <div style={splitOffsetStyle} className="shrink-0">
          <div
            className="w-full h-5 bg-[#111827] dark:bg-foreground"
            style={{
              clipPath: 'polygon(0% 0%, 50% 58%, 100% 0%, 100% 100%, 0% 100%)',
            }}
          />
          <div className="w-full h-1 bg-[#111827] dark:bg-foreground mt-0.5" />
        </div>
        <div
          className="h-[104px] flex items-center justify-center overflow-hidden mt-1"
          style={splitOffsetStyle}
        >
          <span
            className="font-bold tracking-[0.12em] text-[#111827] dark:text-foreground leading-none whitespace-nowrap"
            style={{
              writingMode: 'vertical-rl',
              textOrientation: 'upright',
              fontSize: `${hallFontPx}px`,
            }}
          >
            {spec.showHallName ? hallName : ''}
          </span>
        </div>
      </div>
    </div>
  );
};

/** 古典三：上下方框书名/堂号 + 对向斜切实心黑栏（ADR-0132） */
const Classical3BanxinRail: React.FC<RailProps> = ({
  bookName,
  volumeNo,
  articleTitle,
  hallName,
  pageCode,
  spec,
}) => {
  const titleFontPx = calcVerticalFontSize(bookName, 18, 18, 175);
  const hallFontPx = calcVerticalFontSize(hallName, 16, 16, 108);

  return (
    <div
      style={{
        width: `${spec.railWidthPx}px`,
        fontFamily: BANXIN_SERIF_FONT_STACK,
      }}
      className="shrink-0 border-r-[1.5px] border-[#111827] dark:border-foreground/75 flex flex-col items-stretch justify-between bg-white dark:bg-card box-border overflow-hidden"
    >
      <div className="shrink-0 flex flex-col items-stretch">
        <div className="min-h-[144px] flex items-center justify-center overflow-hidden px-1 py-2.5 border-b-[1.5px] border-[#111827] dark:border-foreground/75 bg-white dark:bg-card">
          <span
            className="font-bold tracking-[3px] text-[#111827] dark:text-foreground leading-none whitespace-nowrap"
            style={{
              writingMode: 'vertical-rl',
              textOrientation: 'upright',
              fontSize: `${titleFontPx}px`,
            }}
          >
            {spec.showHeaderName ? bookName : ''}
          </span>
        </div>
        <div
          className="w-full h-11 bg-[#111827] dark:bg-foreground"
          style={{
            clipPath: 'polygon(0% 0%, 100% 0%, 100% 100%, 0% 34%)',
          }}
        />
      </div>

      <div className="flex-1 flex flex-col items-center justify-between py-3.5 px-1 min-h-0 overflow-hidden">
        <div className="flex flex-col items-center gap-3 min-h-0 overflow-hidden">
          {volumeNo && (
            <span
              className="text-[14px] font-normal tracking-[2px] text-[#111827] dark:text-foreground leading-none whitespace-nowrap shrink-0"
              style={{
                writingMode: 'vertical-rl',
                textOrientation: 'upright',
              }}
            >
              {volumeNo}
            </span>
          )}
          {articleTitle && (
            <span
              className="text-[14px] font-normal tracking-[2px] text-[#111827] dark:text-foreground leading-none whitespace-nowrap max-h-[260px] overflow-hidden"
              style={{
                writingMode: 'vertical-rl',
                textOrientation: 'upright',
              }}
            >
              {articleTitle}
            </span>
          )}
        </div>
        <span
          className="text-[13px] font-normal tracking-[2px] text-[#111827] dark:text-foreground leading-none whitespace-nowrap shrink-0 pt-2"
          style={{
            writingMode: 'vertical-rl',
            textOrientation: 'upright',
          }}
        >
          {pageCode}
        </span>
      </div>

      <div className="shrink-0 flex flex-col items-stretch">
        <div
          className="w-full h-11 bg-[#111827] dark:bg-foreground"
          style={{
            clipPath: 'polygon(0% 66%, 100% 0%, 100% 100%, 0% 100%)',
          }}
        />
        <div className="h-[104px] flex items-center justify-center overflow-hidden px-1 py-2 border-t-[1.5px] border-[#111827] dark:border-foreground/75 bg-white dark:bg-card">
          <span
            className="font-bold tracking-[3px] text-[#111827] dark:text-foreground leading-none whitespace-nowrap"
            style={{
              writingMode: 'vertical-rl',
              textOrientation: 'upright',
              fontSize: `${hallFontPx}px`,
            }}
          >
            {spec.showHallName ? hallName : ''}
          </span>
        </div>
      </div>
    </div>
  );
};

const ActiveBanxinRail: React.FC<RailProps> = (props) => {
  const { headerStyle } = props.spec;
  if (headerStyle === 'tongzi' || headerStyle === 'tongzi_center') {
    return <SplitTongziBanxinRail {...props} />;
  }
  if (headerStyle === 'classical_3') {
    return <Classical3BanxinRail {...props} />;
  }
  if (headerStyle === 'style_2') {
    return <Style2BanxinRail {...props} />;
  }
  return <Style1BanxinRail {...props} />;
};

/** 现代单线页眉（style_3）：顶部单线页眉 + 底部居中页码 */
const ModernHeaderFrame: React.FC<{
  bookName: string;
  volumeNo: string;
  articleTitle: string;
  hallName: string;
  pageNo: number;
  spec: ArticleSheetSpec;
}> = ({ bookName, volumeNo, articleTitle, hallName, pageNo, spec }) => {
  const borderClass = resolveOuterBorderClass(spec.borderStyle, 'modern_header');
  const leftTitle = [
    spec.showHeaderName ? bookName : '',
    spec.showHallName ? hallName : '',
  ]
    .filter(Boolean)
    .join(' · ');
  const rightTitle = [volumeNo, articleTitle].filter(Boolean).join(' · ');

  return (
    <div
      className={`w-full h-full flex flex-col justify-between box-border ${
        spec.borderStyle === 'none' ? 'px-1' : 'px-4 py-2'
      } ${borderClass}`}
      style={{ fontFamily: BANXIN_SERIF_FONT_STACK }}
    >
      <div className="flex items-center justify-between text-[12px] text-[#6b5c4d] dark:text-muted-foreground border-b border-current/30 pb-1.5">
        <span className="font-bold text-[#111827] dark:text-foreground truncate">
          {leftTitle}
        </span>
        <span className="truncate ml-4">{rightTitle}</span>
      </div>
      <div className="flex-1 min-h-0" />
      <div className="text-center text-[12px] text-[#6b5c4d] dark:text-muted-foreground pt-1.5 border-t border-current/15">
        {formatModernFooterPageLabel(pageNo, spec.pageNumberStyle)}
      </div>
    </div>
  );
};

/**
 * Renders 1:1 per-page book chrome (7 header styles + outer border + exact physical
 * page margins) aligned directly over horizontal tiptap-pagination-plus sheets OR
 * vertical-rl ancient book pages (ADR-0063 / ADR-0067 / ADR-0128).
 */
export const BanxinPageOverlay: React.FC<BanxinPageOverlayProps> = ({
  pageCount,
  bookName,
  volumeNo,
  articleTitle,
  hallName,
  writingMode = 'horizontal',
  sheetSpec,
}) => {
  const safeCount = Math.max(1, pageCount);
  const spec = sheetSpec ?? LEGACY_OVERLAY_SPEC;
  const {
    pageWidth,
    pageHeight,
    pageGap,
    marginRight,
    frameTopPx,
    frameRightPx,
    frameBottomPx,
    frameLeftPx,
    headerStyle,
    marginsMm,
  } = spec;
  const pagePadding = `${frameTopPx}px ${frameRightPx}px ${frameBottomPx}px ${frameLeftPx}px`;
  const marginDataAttr = `${marginsMm.topMm}/${marginsMm.spineMm}/${marginsMm.bottomMm}/${marginsMm.foreEdgeMm}`;
  const isModernHeader = headerStyle === 'style_3';
  const isNoHeader = headerStyle === 'none';

  if (writingMode === 'vertical') {
    const verticalMetrics = computeVerticalLayoutMetrics(spec);
    const totalWidth = computeVerticalStageWidth(
      safeCount,
      verticalMetrics.prosePageWidth,
      spec,
    );
    const pageCode = formatOverlayPageCode(1, spec.pageNumberStyle);
    return (
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-20 select-none"
        style={{ width: `${totalWidth}px`, height: `${pageHeight}px` }}
      >
        <div
          data-banxin-page={1}
          data-header-style={headerStyle}
          data-page-margins={marginDataAttr}
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            width: `${totalWidth}px`,
            height: `${pageHeight}px`,
            boxSizing: 'border-box',
            padding: pagePadding,
          }}
        >
          {isNoHeader ? (
            <div
              className={`relative w-full h-full box-border ${resolveOuterBorderClass(
                spec.borderStyle,
                'modern_header',
              )}`}
            >
              {safeCount > 1 &&
                Array.from({ length: safeCount - 1 }, (_, idx) => {
                  const boundaryIndex = idx + 1;
                  const rightOffset =
                    Math.max(0, marginRight - frameRightPx) +
                    boundaryIndex * verticalMetrics.prosePageWidth;
                  return (
                    <div
                      key={boundaryIndex}
                      data-no-print="true"
                      style={{ right: `${rightOffset}px` }}
                      className="absolute inset-y-0 w-[3px] border-x border-dashed border-primary/35 bg-primary/[0.04] flex flex-col items-center justify-between py-2"
                    >
                      <span className="px-1.5 py-0.5 rounded bg-card/95 border border-border text-[12px] font-medium text-muted-foreground whitespace-nowrap shadow-2xs">
                        第 {boundaryIndex + 1} 页 ← 第 {boundaryIndex} 页
                      </span>
                      <span className="px-1.5 py-0.5 rounded bg-card/95 border border-border text-[12px] font-mono text-muted-foreground whitespace-nowrap">
                        {formatOverlayPageCode(
                          boundaryIndex + 1,
                          spec.pageNumberStyle,
                        )}{' '}
                        /{' '}
                        {formatOverlayPageCode(
                          boundaryIndex,
                          spec.pageNumberStyle,
                        )}
                      </span>
                    </div>
                  );
                })}
            </div>
          ) : isModernHeader ? (
            <ModernHeaderFrame
              bookName={bookName}
              volumeNo={volumeNo}
              articleTitle={articleTitle}
              hallName={hallName}
              pageNo={1}
              spec={spec}
            />
          ) : (
            <div
              className={`relative w-full h-full flex box-border ${resolveOuterBorderClass(
                spec.borderStyle,
                'banxin',
              )}`}
            >
              <ActiveBanxinRail
                bookName={bookName}
                volumeNo={volumeNo}
                articleTitle={articleTitle}
                hallName={hallName}
                pageCode={pageCode}
                spec={spec}
              />
              <div className="flex-1 min-w-0 relative">
                {safeCount > 1 &&
                  Array.from({ length: safeCount - 1 }, (_, idx) => {
                    const boundaryIndex = idx + 1;
                    const rightOffset =
                      Math.max(0, marginRight - frameRightPx) +
                      boundaryIndex * verticalMetrics.prosePageWidth;
                    return (
                      <div
                        key={boundaryIndex}
                        data-no-print="true"
                        style={{ right: `${rightOffset}px` }}
                        className="absolute inset-y-0 w-[3px] border-x border-dashed border-primary/35 bg-primary/[0.04] flex flex-col items-center justify-between py-2"
                      >
                        <span className="px-1.5 py-0.5 rounded bg-card/95 border border-border text-[12px] font-medium text-muted-foreground whitespace-nowrap shadow-2xs">
                          第 {boundaryIndex + 1} 页 ← 第 {boundaryIndex} 页
                        </span>
                        <span className="px-1.5 py-0.5 rounded bg-card/95 border border-border text-[12px] font-mono text-muted-foreground whitespace-nowrap">
                          {formatOverlayPageCode(
                            boundaryIndex + 1,
                            spec.pageNumberStyle,
                          )}{' '}
                          /{' '}
                          {formatOverlayPageCode(
                            boundaryIndex,
                            spec.pageNumberStyle,
                          )}
                        </span>
                      </div>
                    );
                  })}
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  const stride = pageHeight + pageGap;

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-x-0 top-0 z-20 select-none"
      style={{ width: `${pageWidth}px` }}
    >
      {Array.from({ length: safeCount }, (_, idx) => {
        const pageNo = idx + 1;
        const pageCode = formatOverlayPageCode(pageNo, spec.pageNumberStyle);
        return (
          <div
            key={pageNo}
            data-banxin-page={pageNo}
            data-header-style={headerStyle}
            data-page-margins={marginDataAttr}
            style={{
              position: 'absolute',
              top: `${idx * stride}px`,
              left: 0,
              width: `${pageWidth}px`,
              height: `${pageHeight}px`,
              boxSizing: 'border-box',
              padding: pagePadding,
            }}
          >
            {isNoHeader ? (
              <div
                className={`w-full h-full box-border ${resolveOuterBorderClass(
                  spec.borderStyle,
                  'modern_header',
                )}`}
              />
            ) : isModernHeader ? (
              <ModernHeaderFrame
                bookName={bookName}
                volumeNo={volumeNo}
                articleTitle={articleTitle}
                hallName={hallName}
                pageNo={pageNo}
                spec={spec}
              />
            ) : (
              <div
                className={`w-full h-full flex box-border ${resolveOuterBorderClass(
                  spec.borderStyle,
                  'banxin',
                )}`}
              >
                <ActiveBanxinRail
                  bookName={bookName}
                  volumeNo={volumeNo}
                  articleTitle={articleTitle}
                  hallName={hallName}
                  pageCode={pageCode}
                  spec={spec}
                />
                <div className="flex-1 min-w-0" />
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
};
