import { createEmptyBookSections, DEFAULT_BOOK_LAYOUT } from '@yunpu/shared';
import { buildFrontMatterPages } from '@/features/books/domain/bookFrontMatter';
import type { BookLayoutConfig, BookRecord, CompiledPage } from '@/features/books/types';
import type { ProjectRecord } from '../api';

export type FamilyCoverSource = Pick<
  ProjectRecord,
  'id' | 'name' | 'hallName' | 'junwang' | 'ancestor' | 'latestBookCover'
> & {
  defaultLayoutConfig?: Partial<BookLayoutConfig> | null;
  createdAt?: string;
  updatedAt?: string;
};

/**
 * 由家族信息（及家族默认封面版式 / 最新自定义谱书配置）派生与谱书 100% 同源的封面模型，
 * 并显式剔除谱书专有字段（如卷号）。
 */
export function buildFamilyCoverPreview(project: FamilyCoverSource): {
  book: BookRecord;
  coverPage: CompiledPage;
} {
  const latest = project.latestBookCover;
  const familyDefaultLayout = (project.defaultLayoutConfig ??
    {}) as Partial<BookLayoutConfig>;
  const latestLayout = (latest?.layoutConfig ?? {}) as Partial<BookLayoutConfig>;
  const familyPub = familyDefaultLayout.publishingMeta;
  const latestPub = latestLayout.publishingMeta;

  const mergedLayout: BookLayoutConfig = latest
    ? {
        ...DEFAULT_BOOK_LAYOUT,
        ...familyDefaultLayout,
        ...latestLayout,
        publishingMeta: {
          ...DEFAULT_BOOK_LAYOUT.publishingMeta,
          ...(familyPub ?? {}),
          ...(latestPub ?? {}),
          pageTemplates: {
            ...(DEFAULT_BOOK_LAYOUT.publishingMeta?.pageTemplates ?? {}),
            ...(familyPub?.pageTemplates ?? {}),
            ...(latestPub?.pageTemplates ?? {}),
          },
        },
      }
    : {
        ...DEFAULT_BOOK_LAYOUT,
        ...familyDefaultLayout,
        publishingMeta: {
          ...DEFAULT_BOOK_LAYOUT.publishingMeta,
          junwang: project.junwang?.trim() || '',
          coverSubtitle: project.ancestor?.trim() || '',
          ...(familyPub ?? {}),
          pageTemplates: {
            ...(DEFAULT_BOOK_LAYOUT.publishingMeta?.pageTemplates ?? {}),
            ...(familyPub?.pageTemplates ?? {}),
          },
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
    createdAt: project.createdAt ?? '',
    updatedAt: project.updatedAt ?? '',
  };

  const built = buildFrontMatterPages(syntheticBook, {
    resolvedHall: project.hallName?.trim() || '',
  });

  return {
    book: syntheticBook,
    coverPage: built.coverSpread[0],
  };
}

function getBookTimestamp(book: BookRecord): number {
  const raw = book.updatedAt || book.createdAt;
  if (!raw) return 0;
  const parsed = Date.parse(raw);
  return Number.isNaN(parsed) ? 0 : parsed;
}

/** 按更新时间（回退创建时间）倒序选取最新一本谱书；无谱书时返回 null。 */
export function pickLatestBook(books: readonly BookRecord[]): BookRecord | null {
  if (books.length === 0) return null;
  let latest = books[0];
  let latestTime = getBookTimestamp(latest);
  for (let i = 1; i < books.length; i += 1) {
    const candidate = books[i];
    const candidateTime = getBookTimestamp(candidate);
    if (candidateTime > latestTime) {
      latest = candidate;
      latestTime = candidateTime;
    }
  }
  return latest;
}
