import { create } from 'zustand';
import type { ArticleDocument } from '../features/articles/types';
import {
  createProjectTreeUiSlice,
  type ProjectTreeUiSlice,
} from './createProjectTreeUiSlice';

export interface ArticleConflictState {
  projectId: string;
  articleId: string;
  local: ArticleDocument;
  server: ArticleDocument;
}

export interface ArticleUiState extends ProjectTreeUiSlice {
  articleConflict: ArticleConflictState | null;
  saveError: string | null;

  setArticleConflict: (conflict: ArticleConflictState | null) => void;
  setSaveError: (error: string | null) => void;
  clearSaveError: () => void;
}

export const useArticleStore = create<ArticleUiState>()((set) => ({
  ...createProjectTreeUiSlice(set),
  articleConflict: null,
  saveError: null,

  setArticleConflict: (articleConflict) => set({ articleConflict }),

  setSaveError: (saveError) => set({ saveError }),

  clearSaveError: () => set({ saveError: null }),
}));
