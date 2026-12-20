import React, { useMemo } from 'react';
import { PageChromeFrame } from '@/components/PageChromeFrame';
import {
  convertBookRecordScript,
  convertCompiledPageScript,
  useBookScriptConverter,
} from '../domain/bookScriptConverter';
import type { BanxinSide } from '../domain/bookFlipReaderModel';
import {
  isBlankLinerPageType,
  isFrontMatterPageType,
} from '../domain/bookFrontMatter';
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

  if (isBlankLinerPageType(effectivePage.type)) {
    return (
      <div
        data-blank-liner-type={effectivePage.type}
        aria-label={effectivePage.title || '空白内衬页'}
        className="h-full min-h-0 flex-1 bg-white"
      />
    );
  }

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
  const densityClass = resolveDensityToken(layout.density).previewClassName;
  const paperMm = resolvePaperDimensionsMm(layout.paperSize);
  const edgeMm = resolvePageEdgeMarginsMm(layout, banxinSide);
  const pageMarginStyle: React.CSSProperties = {
    paddingTop: `${((edgeMm.topMm / paperMm.heightMm) * 100).toFixed(2)}%`,
    paddingBottom: `${((edgeMm.bottomMm / paperMm.heightMm) * 100).toFixed(2)}%`,
    paddingLeft: `${((edgeMm.leftMm / paperMm.widthMm) * 100).toFixed(2)}%`,
    paddingRight: `${((edgeMm.rightMm / paperMm.widthMm) * 100).toFixed(2)}%`,
  };

  const overflowClass =
    page.type === 'lineage_table' ? 'overflow-y-auto' : 'overflow-hidden';
  const bodyClassName =
    chrome.variant === 'modern_banxin' || chrome.variant === 'classical_banxin'
      ? `flex-1 min-h-0 p-5 min-w-0 ${overflowClass}`
      : `flex-1 min-h-0 ${overflowClass}`;

  return (
    <div
      data-page-margins={`${edgeMm.topMm}/${edgeMm.rightMm}/${edgeMm.bottomMm}/${edgeMm.leftMm}`}
      className="h-full min-h-0 flex-1 flex flex-col bg-white overflow-hidden"
      style={pageMarginStyle}
    >
      <PageChromeFrame
        chrome={chrome}
        surface="book"
        bodyClassName={bodyClassName}
      >
        <CompiledPageBody
          body={scene.body}
          pageNumberStyle={pageNumberStyle}
          densityClass={densityClass}
          onJumpToPage={onJumpToPage}
        />
      </PageChromeFrame>
    </div>
  );
};
