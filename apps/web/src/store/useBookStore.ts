import { create } from 'zustand';

export interface BookUiState {
  selectedBookIdByProject: Record<string, string>;
  collapsedFoldersByProject: Record<string, Record<string, boolean>>;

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

export const useBookStore = create<BookUiState>()((set) => ({
  selectedBookIdByProject: {},
  collapsedFoldersByProject: {},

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
