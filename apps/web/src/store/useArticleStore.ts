import { create } from 'zustand';
import type { ArticleDocument } from '../features/articles/types';
import {
  createProjectTreeUiSlice,
  type ProjectTreeUiSlice,
} from './createProjectTreeUiSlice';

export type EditorViewMode = 'edit' | 'preview';

export type ArticleSaveStatus =
  | 'idle'
  | 'saving'
  | 'saved'
  | 'offline-local'
  | 'error'
  | 'conflict';

export interface ArticleConflictState {
  projectId: string;
  articleId: string;
  local: ArticleDocument;
  server: ArticleDocument;
}

export interface ArticleUiState extends ProjectTreeUiSlice {
  articleConflict: ArticleConflictState | null;
  saveError: string | null;
  saveStatus: ArticleSaveStatus;
  lastSavedAt: string | null;
  viewMode: EditorViewMode;
  printHandler: (() => void) | null;

  setArticleConflict: (conflict: ArticleConflictState | null) => void;
  setSaveError: (error: string | null) => void;
  setSaveStatus: (status: ArticleSaveStatus) => void;
  setLastSavedAt: (timestamp: string | null) => void;
  clearSaveError: () => void;
  setViewMode: (mode: EditorViewMode) => void;
  setPrintHandler: (handler: (() => void) | null) => void;
}

export const useArticleStore = create<ArticleUiState>()((set) => ({
  ...createProjectTreeUiSlice(set),
  articleConflict: null,
  saveError: null,
  saveStatus: 'idle',
  lastSavedAt: null,
  viewMode: 'edit',
  printHandler: null,

  setArticleConflict: (articleConflict) => set({ articleConflict }),

  setSaveError: (saveError) => set({ saveError }),

  setSaveStatus: (saveStatus) => set({ saveStatus }),

  setLastSavedAt: (lastSavedAt) => set({ lastSavedAt }),

  clearSaveError: () => set({ saveError: null }),

  setViewMode: (viewMode) => set({ viewMode }),

  setPrintHandler: (printHandler) => set({ printHandler }),
}));
