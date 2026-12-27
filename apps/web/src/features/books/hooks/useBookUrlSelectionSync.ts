import { useEffect, useRef } from 'react';
import type { BookWorkspaceSearch } from '../domain/bookWorkspaceStep';
import type { BookRecord } from '../types';

export interface UseBookUrlSelectionSyncParams {
  activeProjectId: string;
  books: readonly BookRecord[];
  search: BookWorkspaceSearch;
  selectedBookIdByProject: Record<string, string>;
  selectBook: (projectId: string, bookId: string) => void;
  onSearchChange: (
    next: BookWorkspaceSearch,
    options?: { replace?: boolean },
  ) => void;
}

/**
 * URL `?book=<id>` 与 `useBookStore.selectedBookIdByProject` 双向同步（ADR-0099）。
 */
export function useBookUrlSelectionSync({
  activeProjectId,
  books,
  search,
  selectedBookIdByProject,
  selectBook,
  onSearchChange,
}: UseBookUrlSelectionSyncParams) {
  const lastUrlBookRef = useRef<string | undefined>(undefined);

  useEffect(() => {
    if (!activeProjectId) {
      lastUrlBookRef.current = search.book;
      return;
    }
    const urlBook = search.book;
    const previousUrlBook = lastUrlBookRef.current;
    lastUrlBookRef.current = urlBook;
    const validUrlBook =
      urlBook && books.some((b) => b.id === urlBook) ? urlBook : '';
    const storeBook = selectedBookIdByProject[activeProjectId] ?? '';
    let targetBookId: string;
    if (urlBook && urlBook !== previousUrlBook && validUrlBook) {
      targetBookId = urlBook;
      if (storeBook !== urlBook) selectBook(activeProjectId, urlBook);
    } else if (
      validUrlBook &&
      (previousUrlBook === undefined || previousUrlBook === urlBook) &&
      storeBook === urlBook
    ) {
      targetBookId = urlBook;
    } else {
      const storeValid = books.some((b) => b.id === storeBook);
      targetBookId = storeValid
        ? storeBook
        : validUrlBook || books[0]?.id || '';
      if (targetBookId && storeBook !== targetBookId) {
        selectBook(activeProjectId, targetBookId);
      }
    }
    if (!targetBookId) return;
    if (search.book !== targetBookId) {
      onSearchChange(
        {
          book: targetBookId,
          ...(search.mode ? { mode: search.mode } : {}),
          ...(search.target ? { target: search.target } : {}),
          ...(search.node ? { node: search.node } : {}),
        },
        { replace: true },
      );
    }
  }, [
    activeProjectId,
    books,
    search.book,
    search.mode,
    search.target,
    search.node,
    selectedBookIdByProject,
    selectBook,
    onSearchChange,
  ]);
}
