import {
  DEFAULT_BOOK_LAYOUT,
  type BookHeaderStyle,
} from '@yunpu/shared';
import type { BookLayoutConfig, BookRecord } from '../../books/types';
import { iterCatalogLeaves } from '../../books/domain/bookCatalog';
import { resolveBookLayoutOptions } from '../../books/domain/bookLayoutPresets';
import {
  EDITOR_CSS_PX_PER_MM,
  resolveClassicInnerInsetPx,
  resolveNoneBorderPadPx,
  resolvePageMarginsMm,
  resolvePaperDimensionsMm,
  type PageMarginsMm,
} from '../../books/domain/bookTypesettingSpec';

export const ARTICLE_REFERENCE_PAGE_WIDTH = 720;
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
}

/**
 * Derives single-source-of-truth pagination & chrome geometry for the Word-like
 * article editor from a book's BookLayoutConfig (ADR-0128).
 *
 * Uses a consistent single-column alignment (header/banxin rail on left = foreEdgeMm,
 * binding spine on right = spineMm) so pages never jitter left/right while typing.
 */
export function resolveArticleSheetSpec(
  layout?: BookLayoutConfig | null,
): ArticleSheetSpec {
  const effectiveLayout = layout ?? DEFAULT_BOOK_LAYOUT;
  const opts = resolveBookLayoutOptions(effectiveLayout);
  const paperMm = resolvePaperDimensionsMm(effectiveLayout.paperSize);
  const marginsMm = resolvePageMarginsMm(effectiveLayout);
  // True 96dpi physical canvas (1pt = 4/3px) so GB/T CSS sizes (e.g. 29px=22pt, 19px=14pt)
  // match physical PDF output 1:1 across every paper size (ADR-0134 Rev 2).
  const pxPerMm = EDITOR_CSS_PX_PER_MM;

  const pageWidth = Math.round(paperMm.widthMm * pxPerMm);
  const pageHeight = Math.round(paperMm.heightMm * pxPerMm);
  const pageGap = ARTICLE_PAGE_GAP;

  const frameTopPx = Math.round(marginsMm.topMm * pxPerMm);
  const frameBottomPx = Math.round(marginsMm.bottomMm * pxPerMm);
  const frameLeftPx = Math.round(marginsMm.foreEdgeMm * pxPerMm);
  const frameRightPx = Math.round(marginsMm.spineMm * pxPerMm);

  if (opts.headerStyle === 'none') {
    const nonePad =
      effectiveLayout.borderStyle === 'none'
        ? 0
        : resolveNoneBorderPadPx(pxPerMm);
    const innerPadX = nonePad;
    const innerPadY = nonePad;
    return {
      pageWidth,
      pageHeight,
      pageGap,
      marginLeft: frameLeftPx + innerPadX,
      marginRight: frameRightPx + innerPadX,
      marginTop: frameTopPx + innerPadY,
      marginBottom: frameBottomPx + innerPadY,
      contentMarginTop: 0,
      contentMarginBottom: 0,
      frameTopPx,
      frameBottomPx,
      frameLeftPx,
      frameRightPx,
      railWidthPx: 0,
      headerStyle: opts.headerStyle,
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
    };
  }

  if (opts.headerStyle === 'style_3') {
    const headerStripPx = 30;
    const footerStripPx = 26;
    const innerPadX = effectiveLayout.borderStyle === 'none' ? 4 : 18;
    return {
      pageWidth,
      pageHeight,
      pageGap,
      marginLeft: frameLeftPx + innerPadX,
      marginRight: frameRightPx + innerPadX,
      marginTop: frameTopPx + headerStripPx,
      marginBottom: frameBottomPx + footerStripPx,
      contentMarginTop: 10,
      contentMarginBottom: 10,
      frameTopPx,
      frameBottomPx,
      frameLeftPx,
      frameRightPx,
      railWidthPx: 0,
      headerStyle: opts.headerStyle,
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
    };
  }

  const isSplitTongzi =
    opts.headerStyle === 'tongzi' || opts.headerStyle === 'tongzi_center';
  const innerInset = resolveClassicInnerInsetPx(pxPerMm);
  const railWidthPx = isSplitTongzi
    ? Math.round(pageWidth * 0.044)
    : Math.round(pageWidth * 0.064);
  const contentPad = Math.round(pageWidth * 0.022);
  const innerPadX = innerInset + contentPad;
  const innerPadY = innerInset + contentPad;

  return {
    pageWidth,
    pageHeight,
    pageGap,
    marginLeft: frameLeftPx + innerInset + railWidthPx + contentPad,
    marginRight: frameRightPx + innerPadX,
    marginTop: frameTopPx + innerPadY,
    marginBottom: frameBottomPx + innerPadY,
    contentMarginTop: 0,
    contentMarginBottom: 0,
    frameTopPx,
    frameBottomPx,
    frameLeftPx,
    frameRightPx,
    railWidthPx,
    headerStyle: opts.headerStyle,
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
  };
}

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
