import { create } from 'zustand';
import type { TypesetSliceResult } from '../features/books/domain/typesetSliceCompiler';
import type { BookRecord } from '../features/books/types';

export interface TypesetSlicePreviewSession {
  slice: TypesetSliceResult;
  returnTo: string;
  availableBooks?: readonly BookRecord[];
  selectedBookId?: string | null;
  onSelectBook?: (bookId: string) => TypesetSliceResult | null;
}

interface TypesetSlicePreviewStoreState {
  session: TypesetSlicePreviewSession | null;
  openSlice: (session: TypesetSlicePreviewSession) => void;
  updateSlice: (slice: TypesetSliceResult, selectedBookId?: string | null) => void;
  clear: () => void;
}

/**
 * 纯内存无状态排印切片预览 Store（ADR-0135 / ADR-0138）：
 * 承载封面 / 谱文 / 谱系即时切片进入同标签独立预览页 `/book-reader/slice`，
 * 不落库、不占用 BookEdition 配额。
 */
export const useTypesetSlicePreviewStore =
  create<TypesetSlicePreviewStoreState>((set) => ({
    session: null,
    openSlice: (session) => set({ session }),
    updateSlice: (slice, selectedBookId) =>
      set((state) =>
        state.session
          ? {
              session: {
                ...state.session,
                slice,
                selectedBookId:
                  selectedBookId !== undefined
                    ? selectedBookId
                    : state.session.selectedBookId,
              },
            }
          : state,
      ),
    clear: () => set({ session: null }),
  }));
