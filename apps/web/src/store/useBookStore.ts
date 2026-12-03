import { create } from 'zustand';
import type { BookStep } from '../features/books/types';

export type BookViewMode = 'edit' | 'preview';

export interface BookUiState {
  selectedBookIdByProject: Record<string, string>;
  activeStepByBook: Record<string, BookStep>;
  viewMode: BookViewMode;

  selectBook: (projectId: string, bookId: string) => void;
  setActiveStep: (bookId: string, step: BookStep) => void;
  setViewMode: (mode: BookViewMode) => void;
}

export const useBookStore = create<BookUiState>()((set) => ({
  selectedBookIdByProject: {},
  activeStepByBook: {},
  viewMode: 'edit',

  selectBook: (projectId, bookId) =>
    set((state) => ({
      selectedBookIdByProject: {
        ...state.selectedBookIdByProject,
        [projectId]: bookId,
      },
    })),

  setActiveStep: (bookId, step) =>
    set((state) => ({
      activeStepByBook: {
        ...state.activeStepByBook,
        [bookId]: step,
      },
    })),

  setViewMode: (viewMode) => set({ viewMode }),
}));
