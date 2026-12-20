import {
  DEFAULT_BOOK_LAYOUT,
  type BookHeaderStyle,
} from '@yunpu/shared';
import type { BookLayoutConfig, BookRecord } from '../../books/types';
import { iterCatalogLeaves } from '../../books/domain/bookCatalog';
import type { BanxinSide } from '../../books/domain/bookFlipReaderModel';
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

export interface ArticleSheetSpec {
  pageWidth: number;
  pageHeight: number;
  pageGap: number;
  marginLeft: number;
  marginRight: number;
  marginTop: number;
  marginBottom: number;
  contentMarginTop: number;
  contentMarginBottom: number;
  /** Physical outer paper margins converted to editor reference px */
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
  /** Shared chrome & content-box geometry from banxinChromeModel (96dpi). */
  chromeGeometry: PageChromeGeometry;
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
 * Computes outer frame padding for an individual page overlay so alternating
 * left/right Banxin rails keep the exact same frame width and wrap the fixed
 * ProseMirror text column `[marginLeft, pageWidth - marginRight]` with zero
 * text-to-rail or text-to-border collision.
 */
export function resolveArticlePageFramePadding(
  spec: ArticleSheetSpec,
  banxinSide: BanxinSide,
): ArticlePageFramePadding {
  if (banxinSide === 'left' || spec.railWidthPx <= 0) {
    return {
      top: spec.frameTopPx,
      right: spec.frameRightPx,
      bottom: spec.frameBottomPx,
      left: spec.frameLeftPx,
    };
  }
  const innerOffset =
    spec.chromeGeometry.innerInsetPx + spec.chromeGeometry.contentPadPx;
  return {
    top: spec.frameTopPx,
    left: Math.max(0, spec.marginLeft - innerOffset),
    right: Math.max(0, spec.marginRight - innerOffset - spec.railWidthPx),
    bottom: spec.frameBottomPx,
  };
}

/**
 * Derives single-source-of-truth pagination & chrome geometry for the Word-like
 * article editor from a book's BookLayoutConfig (ADR-0128 / ADR-0134 Rev 2).
 *
 * Keeps a single uniform ProseMirror column width matching PDF `computePageContentBox`
 * 1:1 while delegating per-page left/right Banxin alternation to
 * `resolveArticlePageBanxinSide` and `resolveArticlePageFramePadding`.
 */
export function resolveArticleSheetSpec(
  layout?: BookLayoutConfig | null,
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

  const chromeGeometry = resolvePageChromeGeometry({
    layout: effectiveLayout,
    widthPx: pageWidth,
    heightPx: pageHeight,
    pxPerMm,
    banxinSide: 'left',
    mirrorCenterTongzi: false,
  });

  const { contentBox } = chromeGeometry;

  return {
    pageWidth,
    pageHeight,
    pageGap,
    marginLeft: contentBox.x,
    marginRight: Math.max(0, pageWidth - (contentBox.x + contentBox.w)),
    marginTop: contentBox.y,
    marginBottom: Math.max(0, pageHeight - (contentBox.y + contentBox.h)),
    contentMarginTop: 0,
    contentMarginBottom: 0,
    frameTopPx: chromeGeometry.marginTopPx,
    frameBottomPx: chromeGeometry.marginBottomPx,
    frameLeftPx: chromeGeometry.marginLeftPx,
    frameRightPx: chromeGeometry.marginRightPx,
    railWidthPx: chromeGeometry.railWidthPx,
    headerStyle: chromeGeometry.headerStyle,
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
    chromeGeometry,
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
export function getArticleSheetSpecKey(spec: ArticleSheetSpec): string {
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
  ].join(':');
}

function bookContainsArticle(book: BookRecord, articleId: string): boolean {
  let found = false;
  iterCatalogLeaves(book.sections, (leaf) => {
    if (leaf.nodeType === 'article' && leaf.sourceArticleId === articleId) {
      found = true;
    }
  });
  return found;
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
  if (!books || books.length === 0 || !articleId) return [];
  return books.filter((book) => bookContainsArticle(book, articleId));
}

/**
 * 4-tier active book resolution for an article in the editor (ADR-0128):
 * 1. Books whose catalog sections reference `articleId` (if multiple, prefer `selectedBookId`, else first match)
 * 2. Else the currently selected book (`selectedBookId`) if present in `books`
 * 3. Else the first book in the project
 * 4. Else `null` (caller falls back to DEFAULT_BOOK_LAYOUT)
 */
export function resolveActiveBookForArticle(
  books: readonly BookRecord[] | undefined,
  articleId: string | undefined,
  selectedBookId?: string | null,
): BookRecord | null {
  if (!books || books.length === 0) return null;

  if (articleId) {
    const referencing = books.filter((book) =>
      bookContainsArticle(book, articleId),
    );
    if (referencing.length > 0) {
      if (selectedBookId) {
        const preferred = referencing.find((b) => b.id === selectedBookId);
        if (preferred) return preferred;
      }
      return referencing[0];
    }
  }

  if (selectedBookId) {
    const selected = books.find((b) => b.id === selectedBookId);
    if (selected) return selected;
  }

  return books[0];
}

export interface ArticleHeaderMeta {
  bookName: string;
  volumeNo: string;
  hallName: string;
}

export function resolveArticleHeaderMeta(params: {
  book?: BookRecord | null;
  familyName?: string;
  hallName?: string;
}): ArticleHeaderMeta {
  const { book, familyName, hallName } = params;
  const fallbackBookName = familyName
    ? familyName.endsWith('谱')
      ? familyName
      : `${familyName}族谱`
    : '家族族谱';

  return {
    bookName:
      book?.headerName?.trim() || book?.bookName?.trim() || fallbackBookName,
    volumeNo: book?.volumeNo?.trim() || '卷一',
    hallName: book?.hallName?.trim() || hallName?.trim() || '家族堂号',
  };
}

/**
 * Resolves unified `PageChromeSpec` for the Puwen editor overlay with
 * physical odd/even alternating Banxin side.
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
    mirrorCenterTongzi: false,
  });
}
