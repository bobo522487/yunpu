import { createEmptyBookSections, DEFAULT_BOOK_LAYOUT } from '@yunpu/shared';
import { buildFrontMatterPages } from '@/features/books/domain/bookFrontMatter';
import type { BookLayoutConfig, BookRecord, CompiledPage } from '@/features/books/types';
import type { ProjectRecord } from '../api';

/**
 * 由家族信息（及最新自定义谱书配置）派生与谱书 100% 同源的封面模型，
 * 并显式剔除谱书专有字段（如卷号）。
 */
export function buildFamilyCoverPreview(project: ProjectRecord): {
  book: BookRecord;
  coverPage: CompiledPage;
} {
  const latest = project.latestBookCover;
  const rawLayout = (latest?.layoutConfig ?? {}) as Partial<BookLayoutConfig>;
  const rawPub = rawLayout.publishingMeta;

  const mergedLayout: BookLayoutConfig = latest
    ? {
        ...DEFAULT_BOOK_LAYOUT,
        ...rawLayout,
        publishingMeta: {
          ...DEFAULT_BOOK_LAYOUT.publishingMeta,
          ...(rawPub ?? {}),
          pageTemplates: {
            ...(DEFAULT_BOOK_LAYOUT.publishingMeta?.pageTemplates ?? {}),
            ...(rawPub?.pageTemplates ?? {}),
          },
        },
      }
    : {
        ...DEFAULT_BOOK_LAYOUT,
        publishingMeta: {
          ...DEFAULT_BOOK_LAYOUT.publishingMeta,
          junwang: project.junwang?.trim() || '',
          coverSubtitle: project.ancestor?.trim() || '',
        },
      };

  const bookName = latest
    ? latest.bookName.trim() || project.name
    : project.name;
  const hallName = latest ? latest.hallName : (project.hallName?.trim() || '');

  const syntheticBook: BookRecord = {
    id: `family-cover-${project.id}`,
    projectId: project.id,
    bookName,
    headerName: bookName,
    hallName,
    volumeNo: '',
    editor: '',
    compilationDate: latest?.compilationDate ?? '',
    sections: createEmptyBookSections(),
    layoutConfig: mergedLayout,
    createdAt: project.createdAt,
    updatedAt: project.updatedAt,
  };

  const built = buildFrontMatterPages(syntheticBook, {
    resolvedHall: project.hallName?.trim() || '',
  });

  return {
    book: syntheticBook,
    coverPage: built.coverSpread[0],
  };
}
