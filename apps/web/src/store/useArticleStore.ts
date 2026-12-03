import { create } from 'zustand';
import type { ArticleDocument } from '../features/articles/types';
import {
  createProjectTreeUiSlice,
  type ProjectTreeUiSlice,
} from './createProjectTreeUiSlice';

export type EditorViewMode = 'edit' | 'preview';

export interface ArticleConflictState {
  projectId: string;
  articleId: string;
  local: ArticleDocument;
  server: ArticleDocument;
}

export interface ArticleUiState extends ProjectTreeUiSlice {
  articleConflict: ArticleConflictState | null;
  saveError: string | null;
  viewMode: EditorViewMode;

  setArticleConflict: (conflict: ArticleConflictState | null) => void;
  setSaveError: (error: string | null) => void;
  clearSaveError: () => void;
  setViewMode: (mode: EditorViewMode) => void;
}

export const useArticleStore = create<ArticleUiState>()((set) => ({
  ...createProjectTreeUiSlice(set),
  articleConflict: null,
  saveError: null,
  viewMode: 'edit',

  setArticleConflict: (articleConflict) => set({ articleConflict }),

  setSaveError: (saveError) => set({ saveError }),

  clearSaveError: () => set({ saveError: null }),

  setViewMode: (viewMode) => set({ viewMode }),
}));
