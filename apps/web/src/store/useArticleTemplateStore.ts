import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import {
  ARTICLE_TEMPLATES,
  type ArticleTemplate,
} from '../features/articles/domain/articleTemplates';
import type { ProjectArticleSeedContext } from '../features/articles/types';

export type ArticleTemplateCategory = '卷首体例' | '宗族文化' | '传记附录';

export const ARTICLE_TEMPLATE_CATEGORIES: ArticleTemplateCategory[] = [
  '卷首体例',
  '宗族文化',
  '传记附录',
];

export interface StoredArticleTemplate {
  id: string;
  name: string;
  category: ArticleTemplateCategory;
  description: string;
  /** Optional custom HTML overriding the built-in generator */
  customHtml?: string;
  /** Built-in template id if derived from ARTICLE_TEMPLATES */
  builtinId?: string;
}

function categoryForBuiltin(tpl: ArticleTemplate): ArticleTemplateCategory {
  if (tpl.id === 'preface' || tpl.id === 'rules') return '卷首体例';
  if (tpl.id === 'origin' || tpl.id === 'motto' || tpl.id === 'inscription') {
    return '宗族文化';
  }
  return '传记附录';
}

export function buildDefaultStoredTemplates(): StoredArticleTemplate[] {
  return ARTICLE_TEMPLATES.filter((t) => t.id !== 'blank').map((tpl) => ({
    id: tpl.id,
    name: tpl.name,
    category: categoryForBuiltin(tpl),
    description: tpl.description,
    builtinId: tpl.id,
  }));
}

export function resolveTemplateHtml(
  tpl: StoredArticleTemplate,
  ctx: ProjectArticleSeedContext,
): string {
  if (typeof tpl.customHtml === 'string') {
    return tpl.customHtml;
  }
  const builtin = ARTICLE_TEMPLATES.find((b) => b.id === (tpl.builtinId ?? tpl.id));
  return builtin ? builtin.buildContent(ctx) : '<p></p>';
}

interface ArticleTemplateStoreState {
  templates: StoredArticleTemplate[];
  hasCustomized: boolean;
  renameTemplate: (id: string, nextName: string) => void;
  updateTemplate: (
    id: string,
    patch: Partial<Pick<StoredArticleTemplate, 'name' | 'category' | 'description' | 'customHtml'>>,
  ) => void;
  deleteTemplate: (id: string) => void;
  addTemplate: (input: {
    name: string;
    category: ArticleTemplateCategory;
    description: string;
    customHtml: string;
  }) => StoredArticleTemplate;
  resetDefaults: () => void;
}

export const useArticleTemplateStore = create<ArticleTemplateStoreState>()(
  persist(
    (set) => ({
      templates: buildDefaultStoredTemplates(),
      hasCustomized: false,

      renameTemplate: (id, nextName) => {
        const trimmed = nextName.trim();
        if (!trimmed) return;
        set((state) => ({
          hasCustomized: true,
          templates: state.templates.map((tpl) =>
            tpl.id === id ? { ...tpl, name: trimmed } : tpl,
          ),
        }));
      },

      updateTemplate: (id, patch) => {
        set((state) => ({
          hasCustomized: true,
          templates: state.templates.map((tpl) =>
            tpl.id === id
              ? {
                  ...tpl,
                  ...patch,
                  name: patch.name !== undefined ? patch.name.trim() || tpl.name : tpl.name,
                }
              : tpl,
          ),
        }));
      },

      deleteTemplate: (id) => {
        set((state) => ({
          hasCustomized: true,
          templates: state.templates.filter((tpl) => tpl.id !== id),
        }));
      },

      addTemplate: (input) => {
        const created: StoredArticleTemplate = {
          id: `custom-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          name: input.name.trim() || '自定义模板',
          category: input.category,
          description: input.description.trim() || '自定义谱文模板',
          customHtml: input.customHtml,
        };
        set((state) => ({
          hasCustomized: true,
          templates: [...state.templates, created],
        }));
        return created;
      },

      resetDefaults: () => {
        set({
          templates: buildDefaultStoredTemplates(),
          hasCustomized: false,
        });
      },
    }),
    {
      name: 'yunpu-article-templates-v1',
    },
  ),
);
