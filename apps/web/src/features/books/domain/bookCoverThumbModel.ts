import { createEmptyBookSections, DEFAULT_BOOK_LAYOUT } from '@yunpu/shared';
import type {
  BookBindingStyle,
  BookEdition,
  BookEditionSummary,
  BookLayoutConfig,
  BookRecord,
  CompiledPage,
} from '../types';
import { buildFrontMatterPages } from './bookFrontMatter';

export interface BookCoverThumbModelInput {
  book?: BookRecord;
  edition?: BookEdition | BookEditionSummary;
  bookName?: string;
  volumeNo?: string;
  hallName?: string;
  resolvedHall?: string;
  bindingStyle?: BookBindingStyle;
  layoutConfig?: BookLayoutConfig;
}

export interface BookCoverThumbModel {
  book: BookRecord;
  coverPage: CompiledPage;
}

function mergeLayoutWithDefaults(
  rawLayout?: Partial<BookLayoutConfig>,
  bindingStyle?: BookBindingStyle,
): BookLayoutConfig {
  const rawPub = rawLayout?.publishingMeta;
  return {
    ...DEFAULT_BOOK_LAYOUT,
    ...(rawLayout ?? {}),
    ...(bindingStyle ? { bindingStyle } : {}),
    publishingMeta: {
      ...DEFAULT_BOOK_LAYOUT.publishingMeta,
      ...(rawPub ?? {}),
      pageTemplates: {
        ...(DEFAULT_BOOK_LAYOUT.publishingMeta?.pageTemplates ?? {}),
        ...(rawPub?.pageTemplates ?? {}),
      },
    },
  };
}

function createSyntheticBook(input: BookCoverThumbModelInput): BookRecord {
  const bookName = input.bookName?.trim() || '家族谱书';
  return {
    id: 'book-thumb-fallback',
    bookName,
    headerName: bookName,
    hallName: input.hallName ?? input.resolvedHall ?? '',
    volumeNo: input.volumeNo ?? '',
    editor: '',
    compilationDate: '',
    sections: createEmptyBookSections(),
    layoutConfig: mergeLayoutWithDefaults(
      input.layoutConfig,
      input.bindingStyle,
    ),
    updatedAt: '',
  };
}

/**
 * 谱书缩略图唯一模型推导：
 * - 成谱版本（edition）优先复用版本生成时的快照封面页或 layoutSnapshot，忠实呈现定稿外观；
 * - 常规谱书直接复用完整 BookRecord（保留卷号等谱书字段），初始化使用默认模板，封面修改立即同步；
 * - 兼容仅传基础字段的调用方。
 */
export function buildBookCoverThumbModel(
  input: BookCoverThumbModelInput,
): BookCoverThumbModel {
  const baseBook = input.book ?? createSyntheticBook(input);
  const resolvedHall = input.resolvedHall ?? input.hallName ?? baseBook.hallName;

  if (input.edition) {
    const snapshotLayout = mergeLayoutWithDefaults(
      input.edition.layoutSnapshot ?? baseBook.layoutConfig,
      input.edition.bindingStyle,
    );
    const snapshotBook: BookRecord = {
      ...baseBook,
      layoutConfig: snapshotLayout,
    };
    const editionPages =
      'pages' in input.edition ? input.edition.pages : undefined;
    const editionCoverPage = editionPages?.find(
      (p) => p.type === 'cover' && Boolean(p.frontMatter),
    );
    if (editionCoverPage) {
      return {
        book: snapshotBook,
        coverPage: editionCoverPage,
      };
    }
    const builtSnapshot = buildFrontMatterPages(snapshotBook, {
      resolvedHall,
    });
    return {
      book: snapshotBook,
      coverPage: builtSnapshot.coverSpread[0],
    };
  }

  const normalizedBook: BookRecord = {
    ...baseBook,
    layoutConfig: mergeLayoutWithDefaults(
      baseBook.layoutConfig,
      input.bindingStyle,
    ),
  };
  const built = buildFrontMatterPages(normalizedBook, { resolvedHall });
  return {
    book: normalizedBook,
    coverPage: built.coverSpread[0],
  };
}
