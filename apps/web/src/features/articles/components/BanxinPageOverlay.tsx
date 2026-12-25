import React from 'react';
import { PageChromeFrame } from '@/components/PageChromeFrame';
import type { BanxinSide } from '../../books/domain/bookFlipReaderModel';
import type { ArticleWritingMode } from '../extensions/ArticleDocument';
import {
  resolveArticleOverlayChromeSpec,
  resolveArticlePageBanxinSide,
  resolveArticlePageFramePadding,
  resolveArticleSheetSpec,
  type ArticleSheetSpec,
} from '../domain/articleBookLayout';

export interface BanxinPageOverlayProps {
  pageCount: number;
  bookName: string;
  volumeNo: string;
  articleTitle: string;
  hallName: string;
  writingMode?: ArticleWritingMode;
  sheetSpec?: ArticleSheetSpec;
  startPageNo?: number;
  initialBanxinSide?: BanxinSide;
}

/**
 * Renders 1:1 per-page book chrome (7 header styles + outer border + alternating
 * odd/even Banxin sides) aligned directly over top-to-bottom stacked sheets in
 * both horizontal and vertical-rl writing modes (ADR-0067 rev3 / ADR-0128 / ADR-0134 Rev 3).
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
  startPageNo = 1,
  initialBanxinSide,
}) => {
  const safeCount = Math.max(1, pageCount);
  const safeStartPageNo = Math.max(1, Math.floor(startPageNo));
  const spec = sheetSpec ?? resolveArticleSheetSpec();
  const {
    pageWidth,
    pageHeight,
    pageGap,
    headerStyle,
    marginsMm,
    railWidthPx,
    chromeGeometry,
  } = spec;
  const marginDataAttr = `${marginsMm.topMm}/${marginsMm.spineMm}/${marginsMm.bottomMm}/${marginsMm.foreEdgeMm}`;
  const style3InsetPx = chromeGeometry.style3?.frameInsetPx;
  const stride = pageHeight + pageGap;

  return (
    <div
      aria-hidden="true"
      data-overlay-writing-mode={writingMode}
      className="pointer-events-none absolute inset-x-0 top-0 z-20 select-none"
      style={{ width: `${pageWidth}px` }}
    >
      {Array.from({ length: safeCount }, (_, idx) => {
        const pageNo = safeStartPageNo + idx;
        // 竖排多栏编辑态为单一连续容器，无法按页切换左右内边距；统一对齐首屏版心避免偶数页压字（ADR-0185 / ADR-0189）。
        // 单篇预览、谱书在线预览与 PDF 均按单页独立渲染并保留完整奇偶镜像版心。
        const pageBanxinSide =
          writingMode === 'vertical'
            ? (initialBanxinSide ??
              resolveArticlePageBanxinSide(1, spec.bindingStyle))
            : initialBanxinSide
              ? idx % 2 === 0
                ? initialBanxinSide
                : initialBanxinSide === 'left'
                  ? 'right'
                  : 'left'
              : resolveArticlePageBanxinSide(pageNo, spec.bindingStyle);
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
