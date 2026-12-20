import React from 'react';
import { BANXIN_SERIF_FONT_STACK } from '@/lib/banxinTypography';
import {
  calcVerticalFontSize,
  type PageChromeSpec,
} from '@/features/books/domain/banxinChromeModel';
import type { BookLayoutConfig } from '@/features/books/types';

/**
 * Shared thin React DOM adapter for all 7 Banxin / borderless header styles
 * and outer page borders (ADR-0114, ADR-0122, ADR-0126, ADR-0128, ADR-0132).
 *
 * Consumes `PageChromeSpec` from `banxinChromeModel.ts` and is shared by both
 * `CompiledPageRenderer.tsx` (book preview) and `BanxinPageOverlay.tsx`
 * (Puwen editor overlay).
 */

export function resolveOuterBorderClass(
  borderStyle: BookLayoutConfig['borderStyle'],
  variant: 'banxin' | 'modern_header',
  surface: 'book' | 'editor' = 'book',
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
  if (variant === 'banxin') {
    return surface === 'editor'
      ? 'border-y-[4px] border-r-[4px] border-l border-double border-[#111827] dark:border-foreground/75'
      : 'border-[4px] border-double border-[#111827] dark:border-foreground/70';
  }
  return 'border-[3px] border-double border-[#2b2118] dark:border-foreground/60';
}

export interface BanxinRailViewProps {
  chrome: PageChromeSpec;
  /** Exact px width when driven by 96dpi editor sheet spec; omits to use Tailwind w-8/w-12 in preview. */
  railWidthPx?: number;
  surface?: 'book' | 'editor';
}

export const BanxinRailView: React.FC<BanxinRailViewProps> = ({
  chrome,
  railWidthPx,
  surface = 'book',
}) => {
  const {
    banxinLayout,
    isSplitTongzi,
    isModernBook,
    isWhiteFishtail,
    railOnLeft,
    banxinText,
    headerNameText,
    hallNameText,
    showHeaderName,
    showHallName,
    middleVolumeNo,
    middleBodyText,
    pageCode,
  } = chrome;

  const isEditor = surface === 'editor';
  const minFontPx = isEditor ? 9 : 8;
  const railWidthStyle: React.CSSProperties = {
    ...(railWidthPx !== undefined ? { width: `${railWidthPx}px` } : {}),
    fontFamily: BANXIN_SERIF_FONT_STACK,
  };
  const railWidthClass =
    railWidthPx !== undefined ? '' : isSplitTongzi ? 'w-8' : 'w-12';
  const railEdgeBorderClass = railOnLeft
    ? isEditor
      ? 'border-r-[1.5px]'
      : 'border-r'
    : isEditor
      ? 'border-l-[1.5px]'
      : 'border-l';
  const railBaseClass = `${railWidthClass} shrink-0 overflow-hidden ${railEdgeBorderClass} border-[#111827] dark:border-foreground/70 flex flex-col items-stretch justify-between bg-white dark:bg-card box-border`;

  const bookTitleCharCount = showHeaderName
    ? Array.from(headerNameText.trim()).length
    : 0;
  const bookTitleMaxSpan = isEditor ? 175 : 240;
  const bookTitleBasePx = isEditor ? 18 : 16;
  const bookTitleFontPx = calcVerticalFontSize(
    headerNameText,
    bookTitleBasePx,
    bookTitleBasePx,
    bookTitleMaxSpan,
    minFontPx,
  );
  const bookTitleBoxMinH = isEditor
    ? 144
    : Math.max(
        96,
        Math.min(
          bookTitleMaxSpan + 12,
          Math.ceil(bookTitleCharCount * bookTitleFontPx * 1.22) + 16,
        ),
      );
  const volumeFontPx = calcVerticalFontSize(
    middleVolumeNo,
    isEditor ? 14 : 12.5,
    isEditor ? 14 : 12.5,
    84,
    minFontPx,
  );
  const railTitleFontPx = calcVerticalFontSize(
    middleBodyText,
    isEditor ? 14 : 12.5,
    isEditor ? 14 : 12.5,
    middleVolumeNo ? 190 : 230,
    minFontPx,
  );
  const pageCodeFontPx = calcVerticalFontSize(
    pageCode,
    isEditor ? 12 : 11,
    isEditor ? 12 : 11,
    72,
    minFontPx,
  );
  const hallFontPx = calcVerticalFontSize(
    hallNameText,
    isEditor ? 16 : 12.5,
    isEditor ? 16 : 12.5,
    isEditor ? 115 : 88,
    minFontPx,
  );

  // 1. 筒子页 / 筒子页-居中：大字书名、双黑鱼尾与堂号以对折边为中心半裁（ADR-0126）
  if (isSplitTongzi) {
    const tongziTitleFontPx = calcVerticalFontSize(
      headerNameText,
      24,
      24,
      isEditor ? 210 : 236,
      minFontPx,
    );
    const tongziTitleBoxMinH = isEditor
      ? 120
      : Math.max(
          112,
          Math.min(
            252,
            Math.ceil(bookTitleCharCount * tongziTitleFontPx * 1.18) + 18,
          ),
        );
    const tongziHallFontPx = calcVerticalFontSize(
      hallNameText,
      20,
      20,
      108,
      minFontPx,
    );
    const tongziMidFontPx = calcVerticalFontSize(
      middleBodyText || middleVolumeNo,
      isEditor ? 12 : 11.5,
      isEditor ? 12 : 11.5,
      210,
      minFontPx,
    );
    const splitOffsetStyle: React.CSSProperties = railOnLeft
      ? { width: '200%', marginLeft: '-100%' }
      : { width: '200%', marginLeft: '0%' };

    return (
      <aside
        aria-label={
          banxinLayout === 'tongzi_center' ? '筒子页-居中版心' : '筒子页版心'
        }
        title={banxinText}
        style={railWidthStyle}
        className={railBaseClass}
      >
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
              }}
            >
              {showHeaderName ? headerNameText : ''}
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
            {middleVolumeNo && (
              <span
                className="font-bold tracking-[0.1em] text-[#111827] dark:text-foreground leading-none whitespace-nowrap shrink-0"
                style={{
                  writingMode: 'vertical-rl',
                  textOrientation: 'upright',
                  fontSize: `${Math.min(isEditor ? 12 : 11.5, volumeFontPx)}px`,
                }}
              >
                {middleVolumeNo}
              </span>
            )}
            {middleBodyText && (
              <span
                className="font-normal tracking-[0.1em] text-[#111827] dark:text-foreground leading-none whitespace-nowrap max-h-[210px] overflow-hidden text-ellipsis"
                style={{
                  writingMode: 'vertical-rl',
                  textOrientation: 'upright',
                  fontSize: `${tongziMidFontPx}px`,
                }}
              >
                {middleBodyText}
              </span>
            )}
          </div>
          <span
            className="tracking-[0.1em] text-[#111827] dark:text-foreground leading-none whitespace-nowrap shrink-0 pt-2"
            style={{
              writingMode: 'vertical-rl',
              textOrientation: 'upright',
              fontSize: `${pageCodeFontPx}px`,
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
            className={`${isEditor ? 'h-[104px]' : 'h-[108px]'} flex items-center justify-center overflow-hidden mt-1`}
            style={splitOffsetStyle}
          >
            <span
              className="font-bold tracking-[0.12em] text-[#111827] dark:text-foreground leading-none whitespace-nowrap"
              style={{
                writingMode: 'vertical-rl',
                textOrientation: 'upright',
                fontSize: `${tongziHallFontPx}px`,
              }}
            >
              {showHallName ? hallNameText : ''}
            </span>
          </div>
        </div>
      </aside>
    );
  }

  // 2. 古典三：上下方框书名/堂号 + 对向斜切实心黑栏版心（ADR-0132）
  if (banxinLayout === 'classical_3') {
    const upperSlantClip = railOnLeft
      ? 'polygon(0% 0%, 100% 0%, 100% 100%, 0% 34%)'
      : 'polygon(0% 0%, 100% 0%, 100% 34%, 0% 100%)';
    const lowerSlantClip = railOnLeft
      ? 'polygon(0% 66%, 100% 0%, 100% 100%, 0% 100%)'
      : 'polygon(0% 0%, 100% 66%, 100% 100%, 0% 100%)';

    return (
      <aside
        aria-label="古典三版心"
        title={banxinText}
        style={railWidthStyle}
        className={railBaseClass}
      >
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
              }}
            >
              {showHeaderName ? headerNameText : ''}
            </span>
          </div>
          <div
            className="w-full h-11 bg-[#111827] dark:bg-foreground"
            style={{ clipPath: upperSlantClip }}
          />
        </div>

        <div className="flex-1 min-h-0 flex flex-col items-center justify-between py-3 px-1 overflow-hidden">
          <div className="flex flex-col items-center gap-2 min-h-0 overflow-hidden">
            {middleVolumeNo && (
              <span
                className="font-normal tracking-[0.12em] text-[#111827] dark:text-foreground leading-none whitespace-nowrap shrink-0"
                style={{
                  writingMode: 'vertical-rl',
                  textOrientation: 'upright',
                  fontSize: `${volumeFontPx}px`,
                }}
              >
                {middleVolumeNo}
              </span>
            )}
            {middleBodyText && (
              <span
                className="font-normal tracking-[0.12em] text-[#111827] dark:text-foreground leading-none whitespace-nowrap max-h-[220px] overflow-hidden text-ellipsis"
                style={{
                  writingMode: 'vertical-rl',
                  textOrientation: 'upright',
                  fontSize: `${railTitleFontPx}px`,
                }}
              >
                {middleBodyText}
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

        <div className="shrink-0 flex flex-col items-stretch">
          <div
            className="w-full h-11 bg-[#111827] dark:bg-foreground"
            style={{ clipPath: lowerSlantClip }}
          />
          <div
            className={`${isEditor ? 'h-[104px]' : 'h-[88px]'} flex items-center justify-center overflow-hidden px-1 py-2 border-t-[1.5px] border-[#111827] dark:border-foreground/75 bg-white dark:bg-card`}
          >
            <span
              className="font-bold tracking-[0.14em] text-[#111827] dark:text-foreground leading-none whitespace-nowrap"
              style={{
                writingMode: 'vertical-rl',
                textOrientation: 'upright',
                fontSize: `${hallFontPx}px`,
              }}
            >
              {showHallName ? hallNameText : ''}
            </span>
          </div>
        </div>
      </aside>
    );
  }

  // 3. 古典二：上下对向双黑鱼尾完整外版心（ADR-0126）
  if (banxinLayout === 'double_black_fishtail') {
    const style2TitleFontPx = calcVerticalFontSize(
      headerNameText,
      isEditor ? 17 : 16,
      isEditor ? 17 : 16,
      isEditor ? 190 : 240,
      minFontPx,
    );
    const style2HallFontPx = calcVerticalFontSize(
      hallNameText,
      isEditor ? 14 : 12.5,
      isEditor ? 14 : 12.5,
      isEditor ? 96 : 88,
      minFontPx,
    );

    return (
      <aside
        aria-label="古典二版心"
        title={banxinText}
        style={railWidthStyle}
        className={railBaseClass}
      >
        <div className="shrink-0 flex flex-col items-center pt-3">
          <div
            className="flex items-center justify-center overflow-hidden px-1 py-1"
            style={{ minHeight: `${isEditor ? 120 : bookTitleBoxMinH}px` }}
          >
            <span
              className="font-bold tracking-[0.12em] text-[#111827] dark:text-foreground leading-none whitespace-nowrap"
              style={{
                writingMode: 'vertical-rl',
                textOrientation: 'upright',
                fontSize: `${style2TitleFontPx}px`,
              }}
            >
              {showHeaderName ? headerNameText : ''}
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
          <div className="flex flex-col items-center gap-2 min-h-0 overflow-hidden">
            {middleVolumeNo && (
              <span
                className="font-bold tracking-[0.12em] text-[#111827] dark:text-foreground leading-none whitespace-nowrap shrink-0"
                style={{
                  writingMode: 'vertical-rl',
                  textOrientation: 'upright',
                  fontSize: `${volumeFontPx}px`,
                }}
              >
                {middleVolumeNo}
              </span>
            )}
            {middleBodyText && (
              <span
                className="font-normal tracking-[0.12em] text-[#111827] dark:text-foreground leading-none whitespace-nowrap max-h-[220px] overflow-hidden text-ellipsis"
                style={{
                  writingMode: 'vertical-rl',
                  textOrientation: 'upright',
                  fontSize: `${railTitleFontPx}px`,
                }}
              >
                {middleBodyText}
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

        <div className="shrink-0 flex flex-col items-center pb-2.5">
          <div
            className="w-full h-5 bg-[#111827] dark:bg-foreground"
            style={{
              clipPath: 'polygon(0% 0%, 50% 58%, 100% 0%, 100% 100%, 0% 100%)',
            }}
          />
          <div className="w-full h-1 bg-[#111827] dark:bg-foreground mt-0.5" />
          <div
            className={`${isEditor ? 'h-[88px]' : 'h-[78px]'} flex items-center justify-center overflow-hidden px-1 mt-1`}
          >
            <span
              className="font-normal tracking-[0.14em] text-[#111827] dark:text-foreground leading-none whitespace-nowrap"
              style={{
                writingMode: 'vertical-rl',
                textOrientation: 'upright',
                fontSize: `${style2HallFontPx}px`,
              }}
            >
              {showHallName ? hallNameText : ''}
            </span>
          </div>
        </div>
      </aside>
    );
  }

  // 4. 古典一（现代双页体例）
  if (isModernBook && !isEditor) {
    return (
      <aside
        aria-label="古典一版心"
        title={banxinText}
        style={railWidthStyle}
        className={railBaseClass}
      >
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
              }}
            >
              {showHeaderName ? headerNameText : ''}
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

        <div className="flex-1 min-h-0 flex flex-col items-center justify-start gap-2 pt-4 px-1 overflow-hidden">
          {middleVolumeNo && (
            <span
              className="font-bold tracking-[0.12em] text-[#111827] dark:text-foreground leading-none whitespace-nowrap shrink-0"
              style={{
                writingMode: 'vertical-rl',
                textOrientation: 'upright',
                fontSize: `${volumeFontPx}px`,
              }}
            >
              {middleVolumeNo}
            </span>
          )}
          {middleBodyText && (
            <span
              className="font-normal tracking-[0.12em] text-[#111827] dark:text-foreground leading-none whitespace-nowrap max-h-[240px] overflow-hidden text-ellipsis"
              style={{
                writingMode: 'vertical-rl',
                textOrientation: 'upright',
                fontSize: `${railTitleFontPx}px`,
              }}
            >
              {middleBodyText}
            </span>
          )}
        </div>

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
              }}
            >
              {showHallName ? hallNameText : ''}
            </span>
          </div>
          <span className="text-[11px] tabular-nums text-[#111827] dark:text-foreground leading-none mt-1">
            {pageCode}
          </span>
        </div>
      </aside>
    );
  }

  // 5. 古典一（古籍上下六边鱼尾框完整外版心，支持黑鱼尾 / 白鱼尾）
  const fishtailWrapClass = isWhiteFishtail
    ? 'border-y border-[#111827] dark:border-foreground/75 bg-white dark:bg-card px-1 py-2.5'
    : 'bg-[#111827] dark:bg-foreground px-1 py-2.5';

  return (
    <aside
      aria-label="古籍版心"
      title={banxinText}
      style={railWidthStyle}
      className={railBaseClass}
    >
      <div
        className={`${fishtailWrapClass} shrink-0 flex items-center justify-center ${isEditor ? 'border-b border-[#111827]' : ''}`}
        style={{ minHeight: `${isEditor ? 168 : bookTitleBoxMinH + 24}px` }}
      >
        <div
          className={`w-full h-full ${isEditor ? 'min-h-[118px]' : ''} bg-white dark:bg-card flex items-center justify-center py-2 px-0.5 overflow-hidden`}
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
            }}
          >
            {showHeaderName ? headerNameText : ''}
          </span>
        </div>
      </div>

      <div className="flex-1 min-h-0 flex flex-col items-center justify-between py-3 px-1 overflow-hidden">
        <div className="flex flex-col items-center gap-2 min-h-0 overflow-hidden">
          {middleVolumeNo && (
            <span
              className="font-bold tracking-[0.12em] text-[#111827] dark:text-foreground leading-none whitespace-nowrap shrink-0"
              style={{
                writingMode: 'vertical-rl',
                textOrientation: 'upright',
                fontSize: `${volumeFontPx}px`,
              }}
            >
              {middleVolumeNo}
            </span>
          )}
          {middleBodyText && (
            <span
              className="font-normal tracking-[0.12em] text-[#111827] dark:text-foreground leading-none whitespace-nowrap max-h-[220px] overflow-hidden text-ellipsis"
              style={{
                writingMode: 'vertical-rl',
                textOrientation: 'upright',
                fontSize: `${railTitleFontPx}px`,
              }}
            >
              {middleBodyText}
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
        className={`${fishtailWrapClass} ${isEditor ? 'min-h-[136px] border-t border-[#111827]' : 'h-[112px]'} shrink-0 flex items-center justify-center`}
      >
        <div
          className={`w-full h-full ${isEditor ? 'min-h-[92px]' : ''} bg-white dark:bg-card flex items-center justify-center py-2 px-0.5 overflow-hidden`}
          style={{
            clipPath:
              'polygon(50% 0%, 100% 10%, 100% 90%, 50% 100%, 0% 90%, 0% 10%)',
          }}
        >
          <span
            className={`${isEditor ? 'font-bold' : 'font-normal'} tracking-[0.14em] text-[#111827] dark:text-foreground leading-none whitespace-nowrap`}
            style={{
              writingMode: 'vertical-rl',
              textOrientation: 'upright',
              fontSize: `${hallFontPx}px`,
            }}
          >
            {showHallName ? hallNameText : ''}
          </span>
        </div>
      </div>
    </aside>
  );
};

export interface PageChromeFrameProps {
  chrome: PageChromeSpec;
  surface?: 'book' | 'editor';
  /** Exact px rail width for 96dpi editor overlay; omitted in responsive book preview. */
  railWidthPx?: number;
  /** Optional className for the inner body container. */
  bodyClassName?: string;
  /** Optional inline style for the inner body container (e.g. exact physical padding). */
  bodyStyle?: React.CSSProperties;
  /** Optional style for style_3 inner frame inset (in px) when driven by 96dpi geometry. */
  style3InsetPx?: number;
  children?: React.ReactNode;
}

/**
 * Unified outer border + Banxin rail / style_3 modern header / none chrome shell.
 */
export const PageChromeFrame: React.FC<PageChromeFrameProps> = ({
  chrome,
  surface = 'book',
  railWidthPx,
  bodyClassName,
  bodyStyle,
  style3InsetPx,
  children,
}) => {
  const isEditor = surface === 'editor';

  if (chrome.variant === 'none') {
    return (
      <div
        data-header-style={chrome.headerStyle}
        className={`relative w-full h-full min-h-0 flex-1 flex flex-col box-border overflow-hidden ${
          isEditor ? '' : 'bg-white text-[#1c1917]'
        } ${
          !isEditor && chrome.borderStyle !== 'none' ? 'p-5' : ''
        } ${resolveOuterBorderClass(chrome.borderStyle, 'modern_header', surface)}`}
      >
        {children}
      </div>
    );
  }

  if (chrome.variant === 'borderless_header') {
    const leftTitle = [
      chrome.showHeaderName ? chrome.headerNameText : '',
      chrome.showHallName ? chrome.hallNameText : '',
    ]
      .filter(Boolean)
      .join(' · ');

    const padStyle: React.CSSProperties =
      isEditor && style3InsetPx !== undefined
        ? {
            padding: `${style3InsetPx}px`,
            fontFamily: BANXIN_SERIF_FONT_STACK,
          }
        : { fontFamily: BANXIN_SERIF_FONT_STACK };

    return (
      <div
        data-header-style={chrome.headerStyle}
        style={padStyle}
        className={`w-full h-full min-h-0 flex-1 flex flex-col justify-between box-border overflow-hidden ${
          isEditor ? '' : 'p-5 bg-white text-[#1c1917]'
        } ${resolveOuterBorderClass(chrome.borderStyle, 'modern_header', surface)}`}
      >
        <div
          className={`flex items-center justify-between ${
            isEditor ? 'text-[12px] pb-1.5' : 'text-[11px] pb-2 mb-3'
          } text-[#6b5c4d] dark:text-muted-foreground border-b border-current/30 shrink-0`}
        >
          <span className="font-bold text-[#111827] dark:text-foreground truncate">
            {leftTitle}
          </span>
          <span className="truncate ml-4">{chrome.middleCombinedText}</span>
        </div>

        <div className={bodyClassName ?? 'flex-1 min-h-0'} style={bodyStyle}>{children}</div>

        <div
          className={`text-center ${
            isEditor ? 'text-[12px] pt-1.5' : 'text-[11px] pt-2.5 mt-2.5'
          } text-[#6b5c4d] dark:text-muted-foreground border-t border-current/15 shrink-0`}
        >
          {chrome.pageNumberLabel}
        </div>
      </div>
    );
  }

  return (
    <div
      data-banxin-side={chrome.effectiveBanxinSide}
      data-header-style={chrome.headerStyle}
      className={`relative w-full h-full min-h-0 flex-1 flex box-border overflow-hidden ${
        isEditor ? '' : 'bg-white text-[#1c1917]'
      } ${chrome.railOnLeft ? 'flex-row' : 'flex-row-reverse'} ${resolveOuterBorderClass(
        chrome.borderStyle,
        'banxin',
        surface,
      )}`}
    >
      <BanxinRailView
        chrome={chrome}
        railWidthPx={railWidthPx}
        surface={surface}
      />
      <div className={bodyClassName ?? 'flex-1 min-h-0 min-w-0 relative'} style={bodyStyle}>
        {children}
      </div>
    </div>
  );
};
