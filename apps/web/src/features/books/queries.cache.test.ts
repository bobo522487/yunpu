import { QueryClient } from '@tanstack/react-query';
import { createEmptyBookSections, DEFAULT_BOOK_LAYOUT } from '@yunpu/shared';
import { describe, expect, it } from 'vitest';
import {
  type BookDirectoryData,
  booksKeys,
  captureBookListSnapshot,
  getCachedBooks,
  restoreBookListSnapshot,
  setBooksCaches,
  updateBooksCaches,
} from './queries';
import {
  dashboardKeys,
  syncVisibleProjectLatestBookCover,
} from '../dashboard/queries';
import type { VisibleProjectsPayload } from '../dashboard/api';
import type { BookRecord } from './types';

function makeBook(id: string, bookName: string): BookRecord {
  return {
    id,
    bookName,
    headerName: bookName,
    hallName: '颍川堂',
    volumeNo: '卷一',
    editor: '编委会',
    compilationDate: '2026-12-16',
    sections: createEmptyBookSections(),
    layoutConfig: { ...DEFAULT_BOOK_LAYOUT },
    version: 1,
    updatedAt: '2026-12-16 10:00',
  };
}

describe('booksKeys.list 与 booksKeys.directory 双缓存原子同步', () => {
  it('updateBooksCaches 与 setBooksCaches 同步更新 list 与 directory 缓存并保留 folders', () => {
    const queryClient = new QueryClient();
    const b1 = makeBook('b1', '甲谱');
    const b2 = makeBook('b2', '乙谱');
    const folders = [
      {
        id: 'f1',
        projectId: 'p1',
        kind: 'book' as const,
        parentId: null,
        name: '总谱',
        seq: 0,
        createdAt: '2026-12-16',
        updatedAt: '2026-12-16',
      },
    ];

    queryClient.setQueryData(booksKeys.list('p1'), [b1, b2]);
    queryClient.setQueryData<BookDirectoryData>(booksKeys.directory('p1'), {
      books: [b1, b2],
      folders,
    });

    updateBooksCaches(queryClient, 'p1', (prev) =>
      prev.map((b) => (b.id === 'b1' ? { ...b, bookName: '甲谱修订版' } : b)),
    );

    expect(
      queryClient.getQueryData<BookRecord[]>(booksKeys.list('p1'))?.[0]
        ?.bookName,
    ).toBe('甲谱修订版');
    const dirAfterUpdate = queryClient.getQueryData<BookDirectoryData>(
      booksKeys.directory('p1'),
    );
    expect(dirAfterUpdate?.books[0]?.bookName).toBe('甲谱修订版');
    expect(dirAfterUpdate?.folders).toEqual(folders);

    const snapshot = captureBookListSnapshot(queryClient, 'p1');
    setBooksCaches(queryClient, 'p1', [b2, b1]);

    expect(
      queryClient
        .getQueryData<BookRecord[]>(booksKeys.list('p1'))
        ?.map((b) => b.id),
    ).toEqual(['b2', 'b1']);
    expect(
      queryClient
        .getQueryData<BookDirectoryData>(booksKeys.directory('p1'))
        ?.books.map((b) => b.id),
    ).toEqual(['b2', 'b1']);

    restoreBookListSnapshot(queryClient, snapshot);
    expect(
      queryClient
        .getQueryData<BookRecord[]>(booksKeys.list('p1'))
        ?.map((b) => b.bookName),
    ).toEqual(['甲谱修订版', '乙谱']);
    expect(
      queryClient
        .getQueryData<BookDirectoryData>(booksKeys.directory('p1'))
        ?.books.map((b) => b.bookName),
    ).toEqual(['甲谱修订版', '乙谱']);
  });

  it('仅 directory 缓存存在时 getCachedBooks 可回退读取，且回滚不会残留未缓存的 list key', () => {
    const queryClient = new QueryClient();
    const b1 = makeBook('b1', '甲谱');
    const b2 = makeBook('b2', '乙谱');

    queryClient.setQueryData<BookDirectoryData>(booksKeys.directory('p1'), {
      books: [b1, b2],
      folders: [],
    });

    expect(getCachedBooks(queryClient, 'p1').map((b) => b.id)).toEqual([
      'b1',
      'b2',
    ]);

    const snapshot = captureBookListSnapshot(queryClient, 'p1');
    setBooksCaches(queryClient, 'p1', [b2, b1]);
    expect(queryClient.getQueryData(booksKeys.list('p1'))).toBeUndefined();
    expect(
      queryClient
        .getQueryData<BookDirectoryData>(booksKeys.directory('p1'))
        ?.books.map((b) => b.id),
    ).toEqual(['b2', 'b1']);

    // 即使外部曾写入过 list，restoreBookListSnapshot 也会清回 undefined
    queryClient.setQueryData(booksKeys.list('p1'), [b2, b1]);
    restoreBookListSnapshot(queryClient, snapshot);
    expect(queryClient.getQueryData(booksKeys.list('p1'))).toBeUndefined();
    expect(
      queryClient
        .getQueryData<BookDirectoryData>(booksKeys.directory('p1'))
        ?.books.map((b) => b.id),
    ).toEqual(['b1', 'b2']);
  });

  it('syncVisibleProjectLatestBookCover 同步更新目标家族的最新谱书封面且不影响其他家族', () => {
    const queryClient = new QueryClient();
    const initial: VisibleProjectsPayload = {
      items: [
        {
          id: 'p1',
          name: '陈氏宗谱',
          surname: '陈',
          hallName: '颍川堂',
          junwang: '颍川',
          ancestor: '',
          description: '',
          generationWords: [],
          originText: '',
          projectLevel: 0,
          iconKey: null,
          version: 1,
          status: 'in_progress',
          myRole: 'owner',
          createdAt: '2026-12-16T00:00:00Z',
          updatedAt: '2026-12-16T00:00:00Z',
          latestBookCover: null,
        },
        {
          id: 'p2',
          name: '林氏宗谱',
          surname: '林',
          hallName: '西河堂',
          junwang: '西河',
          ancestor: '',
          description: '',
          generationWords: [],
          originText: '',
          projectLevel: 0,
          iconKey: null,
          version: 1,
          status: 'in_progress',
          myRole: 'owner',
          createdAt: '2026-12-15T00:00:00Z',
          updatedAt: '2026-12-15T00:00:00Z',
          latestBookCover: null,
        },
      ],
    };

    queryClient.setQueryData(dashboardKeys.visibleProjects, initial);
    syncVisibleProjectLatestBookCover(queryClient, 'p1', {
      bookName: '陈氏重修宗谱',
      hallName: '聚兴堂',
      compilationDate: '2026-12-17',
      layoutConfig: {
        publishingMeta: { pageTemplates: { cover: 'vermilion_gold' } },
      },
    });

    const updated = queryClient.getQueryData<VisibleProjectsPayload>(
      dashboardKeys.visibleProjects,
    );
    expect(updated?.items[0]?.latestBookCover?.bookName).toBe('陈氏重修宗谱');
    expect(updated?.items[0]?.latestBookCover?.hallName).toBe('聚兴堂');
    expect(updated?.items[1]?.latestBookCover).toBeNull();
  });
});
