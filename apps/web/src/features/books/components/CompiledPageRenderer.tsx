import React, { useMemo } from 'react';
import { PageChromeFrame } from '@/components/PageChromeFrame';
import {
  convertBookRecordScript,
  convertCompiledPageScript,
  useBookScriptConverter,
} from '../domain/bookScriptConverter';
import type { BanxinSide } from '../domain/bookFlipReaderModel';
import {
  isFrontMatterScenePageType,
} from '../domain/frontMatterScene';
import { resolveArticleEffectiveLayout } from '../domain/bookArticleLayoutOverride';
import { isCoverBgPresetToken, resolveCoverBgImageUrl } from '../domain/bookCoverBgPresets';
import { buildPageRenderScene } from '../domain/bookPageScene';
import {
  getBookFontStack,
  resolveDensityToken,
} from '../domain/bookTypesettingEngine';
import { resolvePageChromeGeometry } from '../domain/banxinChromeModel';
import {
  EDITOR_CSS_PX_PER_MM,
  resolveBookCustomPageMarginTransform,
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
  /** Preview reference page width in px (defaults to 560). */
  basePageWidth?: number;
  onJumpToPage?: (pageNo: number) => void;
}

export const CompiledPageRenderer: React.FC<CompiledPageRendererProps> = ({
  page,
  book,
  layout: rawLayout,
  allPages,
  resolvedHall,
  banxinSide,
  highlightedField,
  qrImageDataUrl,
  basePageWidth = 560,
  onJumpToPage,
}) => {
  const layout = useMemo(
    () =>
      page.type === 'article' && page.articleLayoutOverride
        ? resolveArticleEffectiveLayout(rawLayout, page.articleLayoutOverride)
        : rawLayout,
    [page.type, page.articleLayoutOverride, rawLayout],
  );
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

  if (effectivePage.type === 'blank_spacer') {
    return (
      <div
        data-blank-liner-type="blank_spacer"
        aria-label={effectivePage.title || '空白内衬页'}
        className="relative h-full min-h-0 flex-1 overflow-hidden bg-white"
      />
    );
  }

  if (isFrontMatterScenePageType(effectivePage.type)) {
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
  const basePageHeight = Math.round(
    (basePageWidth * paperMm.heightMm) / paperMm.widthMm,
  );
  const previewPxPerMm = basePageWidth / paperMm.widthMm;
  const previewGeometry = resolvePageChromeGeometry({
    layout,
    widthPx: basePageWidth,
    heightPx: basePageHeight,
    pxPerMm: previewPxPerMm,
    banxinSide,
  });
  const isArticlePage = scene.body.kind === 'article';
  const isLineageTablePage = scene.body.kind === 'lineage_table';
  const isEulerVerticalTable =
    scene.body.kind === 'lineage_table' &&
    (scene.body.variant === 'euler_vertical_grid' ||
      scene.body.variant === 'euler_horizontal_grid');
  const articleRenderContext = isArticlePage
    ? (() => {
        const editorWidthPx = Math.round(paperMm.widthMm * EDITOR_CSS_PX_PER_MM);
        const editorHeightPx = Math.round(paperMm.heightMm * EDITOR_CSS_PX_PER_MM);
        const editorGeometry = resolvePageChromeGeometry({
          layout,
          widthPx: editorWidthPx,
          heightPx: editorHeightPx,
          pxPerMm: EDITOR_CSS_PX_PER_MM,
          banxinSide,
        });
        return {
          layout,
          editorContentWidth: editorGeometry.contentBox.w,
          editorContentHeight: editorGeometry.contentBox.h,
          scale: previewPxPerMm / EDITOR_CSS_PX_PER_MM,
        };
      })()
    : undefined;

  const articleBgColor =
    effectivePage.type === 'article'
      ? effectivePage.articleLayoutOverride?.backgroundColor
      : undefined;
  const articleBgImageRaw =
    effectivePage.type === 'article'
      ? effectivePage.articleLayoutOverride?.backgroundImage
      : undefined;
  const articleBgImageUrl = articleBgImageRaw
    ? isCoverBgPresetToken(articleBgImageRaw)
      ? resolveCoverBgImageUrl(articleBgImageRaw)
      : articleBgImageRaw
    : undefined;

  const marginTransform = resolveBookCustomPageMarginTransform(
    layout,
    banxinSide,
  );
  const paperBgStyle: React.CSSProperties = {
    ...(articleBgColor ? { backgroundColor: articleBgColor } : {}),
    ...(articleBgImageUrl
      ? {
          backgroundImage: `url("${articleBgImageUrl}")`,
          backgroundSize: 'cover',
          backgroundPosition: 'center',
        }
      : {}),
  };
  const defaultPaddingStyle: React.CSSProperties = {
    paddingTop: `${previewGeometry.marginTopPx}px`,
    paddingBottom: `${previewGeometry.marginBottomPx}px`,
    paddingLeft: `${previewGeometry.marginLeftPx}px`,
    paddingRight: `${previewGeometry.marginRightPx}px`,
  };
  const pageMarginStyle: React.CSSProperties = marginTransform
    ? paperBgStyle
    : { ...defaultPaddingStyle, ...paperBgStyle };

  const registerRenderContext = isLineageTablePage
    ? {
        layout,
        pxPerMm: previewPxPerMm,
        contentHeightPx: previewGeometry.contentBox.h,
      }
    : undefined;

  const overflowClass =
    page.type === 'lineage_table' && !isEulerVerticalTable
      ? 'overflow-y-auto'
      : 'overflow-hidden';
  const isBanxinChrome =
    chrome.variant === 'modern_banxin' || chrome.variant === 'classical_banxin';
  const useUnifiedContentPad = isArticlePage || isLineageTablePage;
  const bodyClassName = isBanxinChrome
    ? useUnifiedContentPad
      ? `flex-1 min-h-0 min-w-0 ${overflowClass}`
      : `flex-1 min-h-0 p-5 min-w-0 ${overflowClass}`
    : `flex-1 min-h-0 ${overflowClass}`;
  const bodyStyle: React.CSSProperties | undefined =
    isBanxinChrome && useUnifiedContentPad
      ? { padding: `${previewGeometry.contentPadPx}px` }
      : undefined;

  const interiorBlockId =
    scene.body.kind === 'lineage_index'
      ? 'block.index'
      : `block.${scene.body.kind}`;

  const frameElement = (
    <PageChromeFrame
      chrome={chrome}
      surface="book"
      railWidthPx={
        useUnifiedContentPad && previewGeometry.railWidthPx > 0
          ? previewGeometry.railWidthPx
          : undefined
      }
      bodyClassName={bodyClassName}
      bodyStyle={bodyStyle}
    >
      <div
        data-canvas-block={interiorBlockId}
        className="flex-1 min-h-0 min-w-0 flex flex-col h-full"
      >
        <CompiledPageBody
          body={scene.body}
          pageNumberStyle={pageNumberStyle}
          densityClass={densityClass}
          articleRenderContext={articleRenderContext}
          registerRenderContext={registerRenderContext}
          onJumpToPage={onJumpToPage}
        />
      </div>
    </PageChromeFrame>
  );

  return (
    <div
      data-page-margins={`${edgeMm.topMm}/${edgeMm.rightMm}/${edgeMm.bottomMm}/${edgeMm.leftMm}`}
      data-custom-page-margins={
        marginTransform
          ? `${marginTransform.margins.topMm}/${marginTransform.margins.rightMm}/${marginTransform.margins.bottomMm}/${marginTransform.margins.leftMm}`
          : undefined
      }
      data-margin-scale={
        marginTransform ? marginTransform.scale.toFixed(4) : undefined
      }
      data-canvas-block="block.banxin"
      className={
        marginTransform
          ? 'relative h-full min-h-0 flex-1 bg-white overflow-hidden'
          : 'h-full min-h-0 flex-1 flex flex-col bg-white overflow-hidden'
      }
      style={pageMarginStyle}
    >
      {marginTransform ? (
        <div
          data-custom-margin-stage="true"
          className="flex flex-col"
          style={{
            position: 'absolute',
            left: 0,
            top: 0,
            width: `${basePageWidth}px`,
            height: `${basePageHeight}px`,
            ...defaultPaddingStyle,
            transform: `translate(${(marginTransform.translateXMm * previewPxPerMm).toFixed(2)}px, ${(marginTransform.translateYMm * previewPxPerMm).toFixed(2)}px) scale(${marginTransform.scale.toFixed(6)})`,
            transformOrigin: '0 0',
          }}
        >
          {frameElement}
        </div>
      ) : (
        frameElement
      )}
    </div>
  );
};
