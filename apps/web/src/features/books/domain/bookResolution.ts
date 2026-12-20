import type { BookRecord } from '../types';
import { iterCatalogLeaves } from './bookCatalog';

/**
 * Authoritative 4-tier active-book resolution & default book/header metadata
 * fallback module shared across the Puwen editor, typeset slice compiler, and
 * book reader (ADR-0128 / ADR-0135).
 */

export function bookContainsArticle(
  book: BookRecord,
  articleId: string,
): boolean {
  let found = false;
  iterCatalogLeaves(book.sections, (leaf) => {
    if (leaf.nodeType === 'article' && leaf.sourceArticleId === articleId) {
      found = true;
    }
  });
  return found;
}

export function bookContainsLineageChart(
  book: BookRecord,
  chartId: string,
): boolean {
  let found = false;
  iterCatalogLeaves(book.sections, (leaf) => {
    if (leaf.nodeType === 'lineage' && leaf.chartId === chartId) {
      found = true;
    }
  });
  return found;
}

/**
 * Returns all books whose catalog sections reference the given `articleId`
 * and/or `chartId`.
 */
export function resolveReferencingBooks(
  books: readonly BookRecord[] | undefined,
  target: { articleId?: string; chartId?: string },
): BookRecord[] {
  if (!books || books.length === 0) return [];
  const { articleId, chartId } = target;
  if (!articleId && !chartId) return [];
  return books.filter(
    (book) =>
      (articleId ? bookContainsArticle(book, articleId) : false) ||
      (chartId ? bookContainsLineageChart(book, chartId) : false),
  );
}

/**
 * 4-tier active book resolution (ADR-0128 / ADR-0135):
 * 1. Books referencing `articleId` (if multiple, prefer `selectedBookId`, else first match)
 * 2. Books referencing `chartId` (if multiple, prefer `selectedBookId`, else first match)
 * 3. Currently selected book (`selectedBookId`) if present in `books`
 * 4. First book in the project, or `null` when the project has no books yet
 */
export function resolveActiveBook(params: {
  books?: readonly BookRecord[];
  articleId?: string;
  chartId?: string;
  selectedBookId?: string | null;
}): BookRecord | null {
  const { books, articleId, chartId, selectedBookId } = params;
  if (!books || books.length === 0) return null;

  if (articleId) {
    const referencing = books.filter((book) =>
      bookContainsArticle(book, articleId),
    );
    if (referencing.length > 0) {
      const preferred = selectedBookId
        ? referencing.find((book) => book.id === selectedBookId)
        : undefined;
      return preferred ?? referencing[0];
    }
  }

  if (chartId) {
    const referencing = books.filter((book) =>
      bookContainsLineageChart(book, chartId),
    );
    if (referencing.length > 0) {
      const preferred = selectedBookId
        ? referencing.find((book) => book.id === selectedBookId)
        : undefined;
      return preferred ?? referencing[0];
    }
  }

  if (selectedBookId) {
    const selected = books.find((book) => book.id === selectedBookId);
    if (selected) return selected;
  }

  return books[0];
}

/**
 * Derives the canonical fallback book name from a family name when no explicit
 * book title exists (e.g. "清河张氏" -> "清河张氏族谱", "陈氏宗谱" -> "陈氏宗谱").
 */
export function resolveDefaultBookName(familyName?: string | null): string {
  const trimmed = familyName?.trim();
  if (!trimmed) return '家族族谱';
  return trimmed.endsWith('谱') ? trimmed : `${trimmed}族谱`;
}

export interface BookHeaderMeta {
  bookName: string;
  volumeNo: string;
  hallName: string;
}

export function resolveBookHeaderMeta(params: {
  book?: BookRecord | null;
  bookName?: string | null;
  volumeNo?: string | null;
  familyName?: string | null;
  hallName?: string | null;
}): BookHeaderMeta {
  const { book, bookName, volumeNo, familyName, hallName } = params;
  return {
    bookName:
      book?.headerName?.trim() ||
      book?.bookName?.trim() ||
      bookName?.trim() ||
      resolveDefaultBookName(familyName),
    volumeNo: book?.volumeNo?.trim() || volumeNo?.trim() || '卷一',
    hallName: book?.hallName?.trim() || hallName?.trim() || '家族堂号',
  };
}
