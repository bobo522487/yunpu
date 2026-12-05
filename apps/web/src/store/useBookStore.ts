import { create } from 'zustand';
import type { BookStep } from '../features/books/types';

export type BookViewMode = 'edit' | 'preview';

export interface BookUiState {
  selectedBookIdByProject: Record<string, string>;
  collapsedFoldersByProject: Record<string, Record<string, boolean>>;
  activeStepByBook: Record<string, BookStep>;
  viewMode: BookViewMode;

  selectBook: (projectId: string, bookId: string) => void;
  setFolderCollapsed: (
    projectId: string,
    folderId: string,
    collapsed: boolean,
  ) => void;
  setCollapsedFolders: (
    projectId: string,
    collapsedMap: Record<string, boolean>,
  ) => void;
  setActiveStep: (bookId: string, step: BookStep) => void;
  setViewMode: (mode: BookViewMode) => void;
}

export const useBookStore = create<BookUiState>()((set) => ({
  selectedBookIdByProject: {},
  collapsedFoldersByProject: {},
  activeStepByBook: {},
  viewMode: 'edit',

  selectBook: (projectId, bookId) =>
    set((state) => ({
      selectedBookIdByProject: {
        ...state.selectedBookIdByProject,
        [projectId]: bookId,
      },
    })),

  setFolderCollapsed: (projectId, folderId, collapsed) =>
    set((state) => ({
      collapsedFoldersByProject: {
        ...state.collapsedFoldersByProject,
        [projectId]: {
          ...(state.collapsedFoldersByProject[projectId] ?? {}),
          [folderId]: collapsed,
        },
      },
    })),

  setCollapsedFolders: (projectId, collapsedMap) =>
    set((state) => ({
      collapsedFoldersByProject: {
        ...state.collapsedFoldersByProject,
        [projectId]: collapsedMap,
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
