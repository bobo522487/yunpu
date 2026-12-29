import {
  DEFAULT_BOOK_LAYOUT,
  type BookHeaderStyle,
} from '@yunpu/shared';
import type { BookLayoutConfig, BookRecord } from '../../books/types';
import {
  resolveActiveBook,
  resolveBookHeaderMeta,
  resolveReferencingBooks,
  type BookHeaderMeta,
} from '../../books/domain/bookResolution';
import type { BanxinSide } from '@/lib/banxinTypography';
import {
  resolvePageChromeGeometry,
  resolvePageChromeSpec,
  type PageChromeGeometry,
  type PageChromeSpec,
} from '../../books/domain/banxinChromeModel';
import {
  EDITOR_CSS_PX_PER_MM,
  resolvePageMarginsMm,
  resolvePaperDimensionsMm,
  type PageMarginsMm,
} from '../../books/domain/bookTypesettingSpec';

export const ARTICLE_PAGE_GAP = 28;

export interface PaginatedSheetDimensions {
  pageWidth: number;
  pageHeight: number;
  pageGap: number;
  /** Union outer left padding of the ProseMirror editor canvas (`min(oddLeft, evenLeft)`). */
  marginLeft: number;
  /** Union outer right padding of the ProseMirror editor canvas (`min(oddRight, evenRight)`). */
  marginRight: number;
  marginTop: number;
  marginBottom: number;
  contentMarginTop: number;
  contentMarginBottom: number;
  /** Per-page float gutter inset on odd pages (1, 3, 5...) to restore exact 1:1 contentBox. */
  oddExtraMarginLeft?: number;
  oddExtraMarginRight?: number;
  /** Per-page float gutter inset on even pages (2, 4, 6...) to restore exact 1:1 contentBox. */
  evenExtraMarginLeft?: number;
  evenExtraMarginRight?: number;
}

export interface ArticleSheetSpec extends PaginatedSheetDimensions {
  oddExtraMarginLeft: number;
  oddExtraMarginRight: number;
  evenExtraMarginLeft: number;
  evenExtraMarginRight: number;
  /** Physical outer paper margins converted to editor reference px (left-side reference) */
  frameTopPx: number;
  frameBottomPx: number;
  frameLeftPx: number;
  frameRightPx: number;
  /** Side banxin rail width in px (0 for style_3 modern borderless header) */
  railWidthPx: number;
  headerStyle: BookHeaderStyle;
  borderStyle: BookLayoutConfig['borderStyle'];
  fishtailStyle: BookLayoutConfig['fishtailStyle'];
  pageNumberStyle: BookLayoutConfig['pageNumberStyle'];
  showHeaderName: boolean;
  showHallName: boolean;
  paperSize: BookLayoutConfig['paperSize'];
  paperWidthMm: number;
  paperHeightMm: number;
  bindingStyle: BookLayoutConfig['bindingStyle'];
  marginsMm: PageMarginsMm;
  /** Effective BookLayoutConfig driving this sheet (for shared chrome adapter). */
  layoutConfig: BookLayoutConfig;
  /** Shared chrome & content-box geometry from banxinChromeModel (96dpi, left-side reference). */
  chromeGeometry: PageChromeGeometry;
  /** Per-side exact chrome & content-box geometry shared with Preview and PDF (ADR-0134 Rev 3). */
  chromeGeometryBySide: Record<BanxinSide, PageChromeGeometry>;
}

/**
 * Resolves the alternating Banxin (版心) side for a 1-indexed page inside the
 * continuous vertical Puwen editor, matching physical book spread alternation:
 * - Modern left-open (hardcover/paperback): odd pages -> left, even pages -> right
 * - Traditional right-open (thread): odd pages -> right, even pages -> left
 */
export function resolveArticlePageBanxinSide(
  pageNo: number,
  bindingStyle: BookLayoutConfig['bindingStyle'],
): BanxinSide {
  const isOdd = Math.max(1, pageNo) % 2 === 1;
  if (bindingStyle === 'thread') {
    return isOdd ? 'right' : 'left';
  }
  return isOdd ? 'left' : 'right';
}

export interface ArticlePageFramePadding {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

/**
 * Returns the exact outer frame padding for an individual page overlay directly
 * from `resolvePageChromeGeometry(banxinSide)` (ADR-0134 Rev 3).
 *
 * Ensures odd and even pages mirror spine/fore-edge margins and Banxin rails
 * 1:1 with Preview (`CompiledPageRenderer`) and PDF (`pdfChromeRenderer`) across
 * all header styles (including `style_3`, `none`, and `tongzi_center`).
 */
export function resolveArticlePageFramePadding(
  spec: ArticleSheetSpec,
  banxinSide: BanxinSide,
): ArticlePageFramePadding {
  const geom = spec.chromeGeometryBySide[banxinSide];
  return {
    top: geom.marginTopPx,
    right: geom.marginRightPx,
    bottom: geom.marginBottomPx,
    left: geom.marginLeftPx,
  };
}

/**
 * Derives single-source-of-truth pagination & chrome geometry for the Word-like
 * article editor from a book's BookLayoutConfig (ADR-0128 / ADR-0134 Rev 3).
 *
 * Per-page overlays mirror `resolvePageChromeGeometry('left' | 'right')` 1:1
 * with Preview and PDF (`mirrorCenterTongzi: true`). The ProseMirror canvas
 * uses the horizontal union (`min(odd, even)`) while `StablePaginationPlus`
 * injects per-page CSS float gutter spacers (`oddExtraMargin*` / `evenExtraMargin*`)
 * so BOTH odd and even pages achieve exact 1:1 physical `contentBox.x` and
 * `contentBox.w` with zero dead gap next to the Banxin rail.
 */
export function resolveArticleSheetSpec(
  layout?: BookLayoutConfig | null,
  initialBanxinSide?: BanxinSide,
): ArticleSheetSpec {
  const effectiveLayout = layout ?? DEFAULT_BOOK_LAYOUT;
  const paperMm = resolvePaperDimensionsMm(effectiveLayout.paperSize);
  const marginsMm = resolvePageMarginsMm(effectiveLayout);
  // True 96dpi physical canvas (1pt = 4/3px) so GB/T CSS sizes (e.g. 29px=22pt, 19px=14pt)
  // match physical PDF output 1:1 across every paper size (ADR-0134 Rev 2).
  const pxPerMm = EDITOR_CSS_PX_PER_MM;

  const pageWidth = Math.round(paperMm.widthMm * pxPerMm);
  const pageHeight = Math.round(paperMm.heightMm * pxPerMm);
  const pageGap = ARTICLE_PAGE_GAP;

  const leftChromeGeometry = resolvePageChromeGeometry({
    layout: effectiveLayout,
    widthPx: pageWidth,
    heightPx: pageHeight,
    pxPerMm,
    banxinSide: 'left',
    mirrorCenterTongzi: true,
  });

  const rightChromeGeometry = resolvePageChromeGeometry({
    layout: effectiveLayout,
    widthPx: pageWidth,
    heightPx: pageHeight,
    pxPerMm,
    banxinSide: 'right',
    mirrorCenterTongzi: true,
  });

  const chromeGeometryBySide: Record<BanxinSide, PageChromeGeometry> = {
    left: leftChromeGeometry,
    right: rightChromeGeometry,
  };

  const firstSide: BanxinSide =
    initialBanxinSide ??
    resolveArticlePageBanxinSide(1, effectiveLayout.bindingStyle);
  const secondSide: BanxinSide = firstSide === 'left' ? 'right' : 'left';
  const oddGeom = chromeGeometryBySide[firstSide];
  const evenGeom = chromeGeometryBySide[secondSide];

  const oddLeft = oddGeom.contentBox.x;
  const oddRight = Math.max(
    0,
    pageWidth - (oddGeom.contentBox.x + oddGeom.contentBox.w),
  );
  const evenLeft = evenGeom.contentBox.x;
  const evenRight = Math.max(
    0,
    pageWidth - (evenGeom.contentBox.x + evenGeom.contentBox.w),
  );

  // Horizontal union outer margins + per-page CSS float gutter offsets (ADR-0134 Rev 3)
  const marginLeft = Math.min(oddLeft, evenLeft);
  const marginRight = Math.min(oddRight, evenRight);
  const oddExtraMarginLeft = Math.max(0, oddLeft - marginLeft);
  const oddExtraMarginRight = Math.max(0, oddRight - marginRight);
  const evenExtraMarginLeft = Math.max(0, evenLeft - marginLeft);
  const evenExtraMarginRight = Math.max(0, evenRight - marginRight);

  const marginTop = Math.max(
    leftChromeGeometry.contentBox.y,
    rightChromeGeometry.contentBox.y,
  );
  const marginBottom = Math.max(
    Math.max(
      0,
      pageHeight - (leftChromeGeometry.contentBox.y + leftChromeGeometry.contentBox.h),
    ),
    Math.max(
      0,
      pageHeight - (rightChromeGeometry.contentBox.y + rightChromeGeometry.contentBox.h),
    ),
  );

  return {
    pageWidth,
    pageHeight,
    pageGap,
    marginLeft,
    marginRight,
    marginTop,
    marginBottom,
    contentMarginTop: 0,
    contentMarginBottom: 0,
    oddExtraMarginLeft,
    oddExtraMarginRight,
    evenExtraMarginLeft,
    evenExtraMarginRight,
    frameTopPx: leftChromeGeometry.marginTopPx,
    frameBottomPx: leftChromeGeometry.marginBottomPx,
    frameLeftPx: leftChromeGeometry.marginLeftPx,
    frameRightPx: leftChromeGeometry.marginRightPx,
    railWidthPx: leftChromeGeometry.railWidthPx,
    headerStyle: leftChromeGeometry.headerStyle,
    borderStyle: effectiveLayout.borderStyle,
    fishtailStyle: effectiveLayout.fishtailStyle,
    pageNumberStyle: effectiveLayout.pageNumberStyle,
    showHeaderName: effectiveLayout.showHeaderName,
    showHallName: effectiveLayout.showHallName,
    paperSize: effectiveLayout.paperSize,
    paperWidthMm: paperMm.widthMm,
    paperHeightMm: paperMm.heightMm,
    bindingStyle: effectiveLayout.bindingStyle,
    marginsMm,
    layoutConfig: effectiveLayout,
    chromeGeometry: leftChromeGeometry,
    chromeGeometryBySide,
  };
}

/**
 * Canonical 96dpi default sheet spec derived from `DEFAULT_BOOK_LAYOUT`.
 * Shared by TipTap PaginationPlus defaults, vertical layout, and PDF print export.
 */
export const DEFAULT_ARTICLE_SHEET_SPEC: ArticleSheetSpec =
  resolveArticleSheetSpec();

/**
 * Primitive cache key capturing only the pagination box dimensions that require
 * re-configuring TipTap PaginationPlus. Purely visual chrome toggles (e.g.
 * showHallName, fishtailStyle) do not change this key.
 */
export function getArticleSheetSpecKey(spec: PaginatedSheetDimensions): string {
  return [
    spec.pageWidth,
    spec.pageHeight,
    spec.pageGap,
    spec.marginLeft,
    spec.marginRight,
    spec.marginTop,
    spec.marginBottom,
    spec.contentMarginTop,
    spec.contentMarginBottom,
    spec.oddExtraMarginLeft ?? 0,
    spec.oddExtraMarginRight ?? 0,
    spec.evenExtraMarginLeft ?? 0,
    spec.evenExtraMarginRight ?? 0,
  ].join(':');
}

/**
 * Returns all books whose catalog sections explicitly include `articleId`.
 * When 2+ books include the same article, the editor status bar allows switching
 * which referencing book drives the live canvas geometry.
 */
export function resolveReferencingBooksForArticle(
  books: readonly BookRecord[] | undefined,
  articleId: string | undefined,
): BookRecord[] {
  return resolveReferencingBooks(books, { articleId });
}

/**
 * 4-tier active book resolution for an article in the editor (ADR-0128 / ADR-0135).
 */
export function resolveActiveBookForArticle(
  books: readonly BookRecord[] | undefined,
  articleId: string | undefined,
  selectedBookId?: string | null,
): BookRecord | null {
  return resolveActiveBook({ books, articleId, selectedBookId });
}

export type ArticleHeaderMeta = BookHeaderMeta;

export function resolveArticleHeaderMeta(params: {
  book?: BookRecord | null;
  familyName?: string;
  hallName?: string;
}): ArticleHeaderMeta {
  return resolveBookHeaderMeta(params);
}

/**
 * Resolves unified `PageChromeSpec` for the Puwen editor overlay with
 * physical odd/even alternating Banxin side and Preview-aligned
 * `mirrorCenterTongzi: true`.
 */
export function resolveArticleOverlayChromeSpec(params: {
  pageNo: number;
  bookName: string;
  volumeNo: string;
  articleTitle: string;
  hallName: string;
  spec: ArticleSheetSpec;
  banxinSide?: BanxinSide;
}): PageChromeSpec {
  const effectiveBanxinSide =
    params.banxinSide ??
    resolveArticlePageBanxinSide(params.pageNo, params.spec.bindingStyle);
  return resolvePageChromeSpec({
    pageNo: params.pageNo,
    bookName: params.bookName,
    volumeNo: params.volumeNo,
    articleTitle: params.articleTitle,
    hallName: params.hallName,
    layout: params.spec.layoutConfig,
    banxinSide: effectiveBanxinSide,
    mirrorCenterTongzi: true,
  });
}
