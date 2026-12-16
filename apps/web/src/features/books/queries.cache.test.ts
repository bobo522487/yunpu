import { QueryClient } from '@tanstack/react-query';
import { createEmptyBookSections, DEFAULT_BOOK_LAYOUT } from '@yunpu/shared';
import { describe, expect, it } from 'vitest';
import {
  type BookDirectoryData,
  booksKeys,
  captureBookListSnapshot,
  restoreBookListSnapshot,
  setBooksCaches,
  updateBooksCaches,
} from './queries';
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

    // 捕获快照、重排并验证回滚同时恢复两份缓存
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
});
