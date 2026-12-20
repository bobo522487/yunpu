import React from 'react';
import { PageChromeFrame } from '@/components/PageChromeFrame';
import { formatBanxinPageNumber } from '@/lib/banxinTypography';
import type { ArticleWritingMode } from '../extensions/ArticleDocument';
import {
  resolveArticleOverlayChromeSpec,
  resolveArticlePageBanxinSide,
  resolveArticlePageFramePadding,
  resolveArticleSheetSpec,
  type ArticleSheetSpec,
} from '../domain/articleBookLayout';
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

function formatDividerPageCode(
  pageNo: number,
  style: ArticleSheetSpec['pageNumberStyle'],
): string {
  return style === 'arabic' ? String(pageNo) : formatBanxinPageNumber(pageNo);
}

/**
 * Renders 1:1 per-page book chrome (7 header styles + outer border + alternating
 * odd/even Banxin sides) aligned directly over horizontal pagination sheets OR
 * vertical-rl ancient book pages (ADR-0063 / ADR-0067 / ADR-0128 / ADR-0134).
 *
 * Delegates all 7 chrome styles & specs to shared `PageChromeFrame` +
 * `banxinChromeModel.ts` instead of maintaining a parallel implementation.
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
  const spec = sheetSpec ?? resolveArticleSheetSpec();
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
    railWidthPx,
    chromeGeometry,
  } = spec;
  const pagePadding = `${frameTopPx}px ${frameRightPx}px ${frameBottomPx}px ${frameLeftPx}px`;
  const marginDataAttr = `${marginsMm.topMm}/${marginsMm.spineMm}/${marginsMm.bottomMm}/${marginsMm.foreEdgeMm}`;
  const style3InsetPx = chromeGeometry.style3?.frameInsetPx;

  if (writingMode === 'vertical') {
    const verticalMetrics = computeVerticalLayoutMetrics(spec);
    const totalWidth = computeVerticalStageWidth(
      safeCount,
      verticalMetrics.prosePageWidth,
      spec,
    );
    const chrome = resolveArticleOverlayChromeSpec({
      pageNo: 1,
      bookName,
      volumeNo,
      articleTitle,
      hallName,
      spec,
      banxinSide: 'left',
    });
    const verticalDividers =
      safeCount > 1 && chrome.variant !== 'borderless_header'
        ? Array.from({ length: safeCount - 1 }, (_, idx) => {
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
                  {formatDividerPageCode(
                    boundaryIndex + 1,
                    spec.pageNumberStyle,
                  )}{' '}
                  /{' '}
                  {formatDividerPageCode(boundaryIndex, spec.pageNumberStyle)}
                </span>
              </div>
            );
          })
        : null;

    return (
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-20 select-none"
        style={{ width: `${totalWidth}px`, height: `${pageHeight}px` }}
      >
        <div
          data-banxin-page={1}
          data-banxin-side="left"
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
          <PageChromeFrame
            chrome={chrome}
            surface="editor"
            railWidthPx={railWidthPx}
            style3InsetPx={style3InsetPx}
          >
            {verticalDividers}
          </PageChromeFrame>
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
        const pageBanxinSide = resolveArticlePageBanxinSide(
          pageNo,
          spec.bindingStyle,
        );
        const framePad = resolveArticlePageFramePadding(spec, pageBanxinSide);
        const chrome = resolveArticleOverlayChromeSpec({
          pageNo,
          bookName,
          volumeNo,
          articleTitle,
          hallName,
          spec,
          banxinSide: pageBanxinSide,
        });
        return (
          <div
            key={pageNo}
            data-banxin-page={pageNo}
            data-banxin-side={pageBanxinSide}
            data-header-style={headerStyle}
            data-page-margins={marginDataAttr}
            style={{
              position: 'absolute',
              top: `${idx * stride}px`,
              left: 0,
              width: `${pageWidth}px`,
              height: `${pageHeight}px`,
              boxSizing: 'border-box',
              padding: `${framePad.top}px ${framePad.right}px ${framePad.bottom}px ${framePad.left}px`,
            }}
          >
            <PageChromeFrame
              chrome={chrome}
              surface="editor"
              railWidthPx={railWidthPx}
              style3InsetPx={style3InsetPx}
            />
          </div>
        );
      })}
    </div>
  );
};
