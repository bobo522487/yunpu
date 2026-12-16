import { create } from 'zustand';

export type BookSaveStatus = 'idle' | 'saving' | 'saved' | 'error';

export interface BookSaveEntry {
  status: BookSaveStatus;
  pending: number;
  savedAt?: string;
  error?: string;
}

export interface BookUiState {
  selectedBookIdByProject: Record<string, string>;
  collapsedFoldersByProject: Record<string, Record<string, boolean>>;
  bookSaveByKey: Record<string, BookSaveEntry>;

  beginBookSave: (key: string) => void;
  finishBookSave: (key: string, error?: string) => void;
  resetBookSave: (key: string) => void;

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
}

function formatClockNow(): string {
  const now = new Date();
  const hours = String(now.getHours()).padStart(2, '0');
  const minutes = String(now.getMinutes()).padStart(2, '0');
  return `${hours}:${minutes}`;
}

export const useBookStore = create<BookUiState>()((set) => ({
  selectedBookIdByProject: {},
  collapsedFoldersByProject: {},
  bookSaveByKey: {},

  beginBookSave: (key) =>
    set((state) => {
      const current = state.bookSaveByKey[key] ?? {
        status: 'idle',
        pending: 0,
      };
      return {
        bookSaveByKey: {
          ...state.bookSaveByKey,
          [key]: {
            status: 'saving',
            pending: current.pending + 1,
            savedAt: current.savedAt,
          },
        },
      };
    }),

  finishBookSave: (key, error) =>
    set((state) => {
      const current = state.bookSaveByKey[key] ?? {
        status: 'saving',
        pending: 1,
      };
      const pending = Math.max(0, current.pending - 1);
      const next: BookSaveEntry = error
        ? {
            status: 'error',
            pending,
            savedAt: current.savedAt,
            error,
          }
        : pending > 0
          ? { status: 'saving', pending, savedAt: current.savedAt }
          : { status: 'saved', pending: 0, savedAt: formatClockNow() };
      return {
        bookSaveByKey: {
          ...state.bookSaveByKey,
          [key]: next,
        },
      };
    }),

  resetBookSave: (key) =>
    set((state) => ({
      bookSaveByKey: {
        ...state.bookSaveByKey,
        [key]: { status: 'idle', pending: 0 },
      },
    })),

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
}));
