import { describe, expect, it } from 'vitest';
import {
  DEFAULT_FAMILY_LAYOUT,
  createEmptyBookSections,
} from '@yunpu/shared';
import { compileBookEdition } from '../bookCompiler';
import {
  ALL_FIXED_BOOK_PAGE_KEYS,
  applyBookCatalogCommand,
  hasEnabledFixedPage,
  isBookContainerEmpty,
  resolveEnabledFixedPages,
} from '../domain/bookCatalog';
import {
  getFocusedSubPageLabel,
  resolveFixedPageKeyFromTarget,
  resolveFocusedCanvasPages,
  resolveTargetForFixedPage,
} from '../domain/bookFocusedCanvas';
import type { BookRecord } from '../types';

function makeTestBook(overrides?: Partial<BookRecord>): BookRecord {
  return {
    id: 'book-test-1',
    projectId: 'proj-1',
    bookName: '陈氏宗谱',
    headerName: '陈氏宗谱',
    hallName: '聚兴堂',
    volumeNo: '卷一',
    editor: '编委会',
    compilationDate: '2026年',
    seq: 1,
    layoutConfig: {
      ...DEFAULT_FAMILY_LAYOUT,
      publishingMeta: {},
    },
    sections: createEmptyBookSections({ enabledFixedPages: [] }),
    createdAt: '2026-12-27T00:00:00.000Z',
    updatedAt: '2026-12-27T00:00:00.000Z',
    ...overrides,
  } as BookRecord;
}

describe('ADR-0204: 空谱书容器、按需固定页与单页聚焦画布', () => {
  it('新建空谱书（enabledFixedPages: []）编译产出 0 页且判定为空容器', () => {
    const book = makeTestBook();
    expect(resolveEnabledFixedPages(book.sections)).toEqual([]);
    expect(isBookContainerEmpty(book.sections)).toBe(true);

    const edition = compileBookEdition({
      projectId: 'proj-1',
      book,
      articlesByKey: {},
      lineageTree: [],
      personsByChart: {},
      graphIndexByChart: {},
      resolvedHall: '聚兴堂',
    });

    expect(edition.pages).toHaveLength(0);
    expect(edition.pageCount).toBe(0);
  });

  it('存量老谱书（enabledFixedPages 缺省）自动兼容启用全部 5 类固定页', () => {
    const legacyBook = makeTestBook({
      sections: createEmptyBookSections(),
    });
    expect(resolveEnabledFixedPages(legacyBook.sections)).toEqual([
      ...ALL_FIXED_BOOK_PAGE_KEYS,
    ]);
    expect(hasEnabledFixedPage(legacyBook.sections, 'cover')).toBe(true);
    expect(hasEnabledFixedPage(legacyBook.sections, 'back_cover')).toBe(true);

    const edition = compileBookEdition({
      projectId: 'proj-1',
      book: legacyBook,
      articlesByKey: {},
      lineageTree: [],
      personsByChart: {},
      graphIndexByChart: {},
      resolvedHall: '聚兴堂',
    });

    const types = (edition.pages ?? []).map((p) => p.type);
    expect(types).toContain('cover');
    expect(types).toContain('title_page');
    expect(types).toContain('toc');
    expect(types).toContain('back_cover');
  });

  it('add_fixed_page / remove_fixed_page 按需控制固定页，单独添加封面不强塞封底与扉页', () => {
    const blank = createEmptyBookSections({ enabledFixedPages: [] });
    const addedCover = applyBookCatalogCommand(blank, {
      type: 'add_fixed_page',
      pageKey: 'cover',
    });
    expect(addedCover.changed).toBe(true);
    expect(addedCover.sections.enabledFixedPages).toEqual(['cover']);

    // 重复添加幂等
    const dupCover = applyBookCatalogCommand(addedCover.sections, {
      type: 'add_fixed_page',
      pageKey: 'cover',
    });
    expect(dupCover.changed).toBe(false);

    const bookWithCover = makeTestBook({ sections: addedCover.sections });
    const edition = compileBookEdition({
      projectId: 'proj-1',
      book: bookWithCover,
      articlesByKey: {},
      lineageTree: [],
      personsByChart: {},
      graphIndexByChart: {},
      resolvedHall: '聚兴堂',
    });

    const types = (edition.pages ?? []).map((p) => p.type);
    expect(types).toEqual(['cover', 'cover_inside']);

    const removed = applyBookCatalogCommand(addedCover.sections, {
      type: 'remove_fixed_page',
      pageKey: 'cover',
    });
    expect(removed.changed).toBe(true);
    expect(removed.sections.enabledFixedPages).toEqual([]);
  });

  it('resolveFocusedCanvasPages 严格隔离当前选中节点并正确计算双面默认下标', () => {
    const legacyBook = makeTestBook({ sections: createEmptyBookSections() });
    const edition = compileBookEdition({
      projectId: 'proj-1',
      book: legacyBook,
      articlesByKey: {},
      lineageTree: [],
      personsByChart: {},
      graphIndexByChart: {},
      resolvedHall: '聚兴堂',
    });
    const pages = edition.pages ?? [];

    const coverSlice = resolveFocusedCanvasPages(
      pages,
      resolveTargetForFixedPage('cover'),
      legacyBook,
    );
    expect(coverSlice.pages.map((p) => p.type)).toEqual([
      'cover',
      'cover_inside',
    ]);
    expect(coverSlice.defaultSubIndex).toBe(0);
    expect(getFocusedSubPageLabel(coverSlice.pages[0]!, 0, 2)).toBe(
      '封面（封一）',
    );
    expect(getFocusedSubPageLabel(coverSlice.pages[1]!, 1, 2)).toBe('封二内衬');

    const backSlice = resolveFocusedCanvasPages(
      pages,
      resolveTargetForFixedPage('back_cover'),
      legacyBook,
    );
    expect(backSlice.pages.map((p) => p.type)).toEqual([
      'back_cover_inside',
      'back_cover',
    ]);
    expect(backSlice.defaultSubIndex).toBe(1);

    const indexSlice = resolveFocusedCanvasPages(
      pages,
      resolveTargetForFixedPage('index'),
      legacyBook,
    );
    expect(indexSlice.pages).toHaveLength(0);
    expect(indexSlice.emptyHint).toContain('世系');

    expect(
      resolveFixedPageKeyFromTarget({ kind: 'front_matter', pageKey: 'cover' }),
    ).toBe('cover');
    expect(
      resolveFixedPageKeyFromTarget({
        kind: 'front_matter',
        pageKey: 'copyright',
      }),
    ).toBe('title_page');
    expect(resolveFixedPageKeyFromTarget({ kind: 'toc' })).toBe('toc');
  });
});
