import {
  createEmptyBookSections,
  DEFAULT_BOOK_LAYOUT,
  MAX_EDITIONS_PER_BOOK,
  type UpdateBookInput,
} from '@yunpu/shared';
import { describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../../lib/api';
import type { BookEdition, BookRecord } from '../types';
import {
  type BookTransport,
  createBookPersistence,
} from './bookPersistence';

function makeBook(overrides: Partial<BookRecord> = {}): BookRecord {
  return {
    id: 'book-1',
    bookName: '陈氏宗谱',
    headerName: '陈氏宗谱',
    hallName: '颍川堂',
    volumeNo: '卷一',
    editor: '陈氏编委会',
    compilationDate: '2026-12-16',
    sections: createEmptyBookSections(),
    layoutConfig: { ...DEFAULT_BOOK_LAYOUT },
    version: 1,
    updatedAt: '2026-12-16 10:00',
    ...overrides,
  };
}

function makeEdition(book: BookRecord, id = 'ed-live'): BookEdition {
  return {
    id,
    projectId: 'p1',
    bookId: book.id,
    bindingStyle: book.layoutConfig.bindingStyle,
    lineageStyle: book.layoutConfig.lineageStyle,
    paperSize: book.layoutConfig.paperSize,
    pageCount: 2,
    memberCount: 10,
    wordCount: 500,
    printStatus: 'none' as const,
    publishedAt: null,
    layoutSnapshot: book.layoutConfig,
    pages: [
      {
        pageNo: 1,
        type: 'cover',
        sectionCode: 'cover',
        headerTitle: book.headerName,
        eyebrowTitle: book.volumeNo,
        hallName: book.hallName,
        title: book.bookName,
      },
    ],
    createdAt: '2026-12-16 10:00',
  };
}

function createInMemoryTransport(
  overrides: Partial<BookTransport> = {},
): BookTransport {
  return {
    fetchBooks: vi.fn(async () => ({ books: [] })),
    createBook: vi.fn(async (_projectId, payload) => ({
      book: makeBook({ bookName: payload.bookName }),
    })),
    updateBook: vi.fn(async (_projectId, _bookId, payload) => ({
      book: makeBook({
        version: payload.version + 1,
        ...(payload.bookName !== undefined
          ? { bookName: payload.bookName }
          : {}),
        ...(payload.volumeNo !== undefined
          ? { volumeNo: payload.volumeNo }
          : {}),
        updatedAt: `2026-12-16 10:0${payload.version + 1}`,
      }),
    })),
    duplicateBook: vi.fn(async () => ({ book: makeBook({ id: 'book-copy' }) })),
    reorderBooks: vi.fn(async () => ({ books: [] })),
    deleteBook: vi.fn(async () => ({ deleted: true })),
    fetchBookEditions: vi.fn(async () => ({ editions: [] })),
    fetchBookEdition: vi.fn(async (_projectId, _bookId, editionId) => ({
      edition: makeEdition(makeBook(), editionId),
    })),
    createBookEdition: vi.fn(async (projectId, bookId, payload) => ({
      edition: {
        id: 'ed-server-1',
        projectId,
        bookId,
        bindingStyle: payload.layoutSnapshot.bindingStyle,
        lineageStyle: payload.layoutSnapshot.lineageStyle,
        paperSize: payload.layoutSnapshot.paperSize,
        pageCount: payload.pageCount,
        memberCount: payload.memberCount,
        wordCount: payload.wordCount,
        printStatus: 'none' as const,
        publishedAt: payload.publishToMobile ? '2026-12-16T10:05:00Z' : null,
        layoutSnapshot: payload.layoutSnapshot,
        createdAt: '2026-12-16 10:05',
      },
    })),
    updateBookEdition: vi.fn(async () => ({
      edition: makeEdition(makeBook(), 'ed-updated'),
    })),
    deleteBookEdition: vi.fn(async () => ({ deleted: true })),
    ...overrides,
  };
}

describe('BookPersistence 深模块', () => {
  it('按谱书串行执行并发 CAS 写入并推进版本号', async () => {
    let cached = makeBook({ version: 1, bookName: '初版', volumeNo: '卷一' });
    const receivedVersions: number[] = [];
    const resolvers: Array<() => void> = [];

    const transport = createInMemoryTransport({
      updateBook: vi.fn(async (_projectId, _bookId, payload: UpdateBookInput) => {
        receivedVersions.push(payload.version);
        await new Promise<void>((resolve) => {
          resolvers.push(resolve);
        });
        return {
          book: {
            ...cached,
            ...(payload.bookName !== undefined
              ? { bookName: payload.bookName }
              : {}),
            ...(payload.volumeNo !== undefined
              ? { volumeNo: payload.volumeNo }
              : {}),
            version: payload.version + 1,
            updatedAt: `2026-12-16 10:0${payload.version + 1}`,
          },
        };
      }),
    });

    const persistence = createBookPersistence(transport, {
      formatClockNow: () => '10:05',
      formatTimestampNow: () => '2026-12-16 10:05',
    });

    const notifications: string[] = [];
    const unsub = persistence.subscribeSaveState('p1', 'book-1', () => {
      const s = persistence.getSaveState('p1', 'book-1');
      notifications.push(`${s.status}:${s.pending}`);
    });

    const p1 = persistence.patchBook({
      projectId: 'p1',
      bookId: 'book-1',
      getCurrent: () => cached,
      buildPatch: () => ({ bookName: '二版' }),
      applyOptimistic: (opt) => {
        cached = opt;
      },
      applyServer: (saved) => {
        cached = saved;
      },
    });

    const p2 = persistence.patchBook({
      projectId: 'p1',
      bookId: 'book-1',
      getCurrent: () => cached,
      buildPatch: () => ({ volumeNo: '卷二' }),
      applyOptimistic: (opt) => {
        cached = opt;
      },
      applyServer: (saved) => {
        cached = saved;
      },
    });

    expect(persistence.getSaveState('p1', 'book-1')).toMatchObject({
      status: 'saving',
      pending: 2,
    });

    await Promise.resolve();
    await Promise.resolve();
    expect(receivedVersions).toEqual([1]);

    resolvers.shift()?.();
    await p1;

    expect(persistence.getSaveState('p1', 'book-1')).toMatchObject({
      status: 'saving',
      pending: 1,
    });

    await Promise.resolve();
    await Promise.resolve();
    expect(receivedVersions).toEqual([1, 2]);

    resolvers.shift()?.();
    await p2;

    const finalState = await persistence.waitForSave('p1', 'book-1');
    expect(finalState).toEqual({
      status: 'saved',
      pending: 0,
      savedAt: '10:05',
    });
    expect(cached.version).toBe(3);
    expect(cached.bookName).toBe('二版');
    expect(cached.volumeNo).toBe('卷二');
    expect(notifications).toEqual([
      'saving:1',
      'saving:2',
      'saving:1',
      'saved:0',
    ]);
    unsub();
  });

  it('前序保存失败时暂停后续排队写入，并在 retrySave 时按 FIFO 顺序完整重放', async () => {
    let cached = makeBook({ version: 1, bookName: '原名', volumeNo: '卷一' });
    let shouldFail = true;
    const onFailureRollback = vi.fn(() => {
      cached = makeBook({ version: 1, bookName: '原名', volumeNo: '卷一' });
      throw new Error('回滚刷新失败不应掩盖原始错误');
    });

    const transport = createInMemoryTransport({
      updateBook: vi.fn(async (_projectId, _bookId, payload) => {
        if (shouldFail) {
          throw new Error('网络中断');
        }
        return {
          book: {
            ...cached,
            ...(payload.bookName !== undefined
              ? { bookName: payload.bookName }
              : {}),
            ...(payload.volumeNo !== undefined
              ? { volumeNo: payload.volumeNo }
              : {}),
            version: payload.version + 1,
          },
        };
      }),
    });

    const persistence = createBookPersistence(transport, {
      formatClockNow: () => '10:08',
    });

    const first = persistence.patchBook({
      projectId: 'p1',
      bookId: 'book-1',
      getCurrent: () => cached,
      buildPatch: () => ({ bookName: '新名' }),
      applyOptimistic: (opt) => {
        cached = opt;
      },
      applyServer: (saved) => {
        cached = saved;
      },
      onFailureRollback,
    });

    const second = persistence.patchBook({
      projectId: 'p1',
      bookId: 'book-1',
      getCurrent: () => cached,
      buildPatch: () => ({ volumeNo: '卷二' }),
      applyOptimistic: (opt) => {
        cached = opt;
      },
      applyServer: (saved) => {
        cached = saved;
      },
    });

    await expect(first).rejects.toThrow('网络中断');
    expect(await second).toBeNull();
    expect(onFailureRollback).toHaveBeenCalledTimes(1);
    expect(transport.updateBook).toHaveBeenCalledTimes(1);
    expect(persistence.getSaveState('p1', 'book-1')).toMatchObject({
      status: 'error',
      pending: 0,
      error: '网络中断',
    });

    shouldFail = false;
    const retried = await persistence.retrySave('p1', 'book-1');
    expect(retried?.bookName).toBe('新名');
    expect(retried?.volumeNo).toBe('卷二');
    expect(retried?.version).toBe(3);
    expect(persistence.getSaveState('p1', 'book-1')).toEqual({
      status: 'saved',
      pending: 0,
      savedAt: '10:08',
    });
    expect(await persistence.retrySave('p1', 'book-1')).toBeNull();
  });

  it('resetSave 会作废在途写入响应，空 patch 不会伪造 saved 状态', async () => {
    let cached = makeBook({ version: 1, bookName: '原名' });
    const releaseQueue: Array<() => void> = [];
    const applyServer = vi.fn((saved: BookRecord) => {
      cached = saved;
    });

    const transport = createInMemoryTransport({
      updateBook: vi.fn(async (_projectId, _bookId, payload) => {
        await new Promise<void>((resolve) => {
          releaseQueue.push(resolve);
        });
        return {
          book: makeBook({
            version: payload.version + 1,
            bookName: '过期写回',
          }),
        };
      }),
    });

    const persistence = createBookPersistence(transport, {
      formatClockNow: () => '10:09',
    });

    // 空 patch 不应触发网络请求也不应翻转为 saved
    const noopResult = await persistence.patchBook({
      projectId: 'p1',
      bookId: 'book-1',
      getCurrent: () => cached,
      buildPatch: () => ({}),
      applyOptimistic: () => {},
      applyServer,
    });
    expect(noopResult).toBe(cached);
    expect(transport.updateBook).not.toHaveBeenCalled();
    expect(persistence.getSaveState('p1', 'book-1')).toEqual({
      status: 'idle',
      pending: 0,
    });

    // 在途请求被 resetSave 作废
    const inFlight = persistence.patchBook({
      projectId: 'p1',
      bookId: 'book-1',
      getCurrent: () => cached,
      buildPatch: () => ({ bookName: '待作废' }),
      applyOptimistic: () => {},
      applyServer,
    });
    await Promise.resolve();
    await Promise.resolve();
    persistence.resetSave('p1', 'book-1');
    releaseQueue.shift()?.();
    expect(await inFlight).toBeNull();
    expect(applyServer).not.toHaveBeenCalled();
    expect(persistence.getSaveState('p1', 'book-1')).toEqual({
      status: 'idle',
      pending: 0,
    });
  });

  it('generateEdition 在未发生新写入时复用 liveEditionSnapshot，不触发二次编译', async () => {
    const cached = makeBook({ version: 2, updatedAt: '2026-12-16 10:00' });
    const liveEdition = makeEdition(cached);
    const compileBook = vi.fn(() => makeEdition(cached, 'ed-recompiled'));
    const onEditionCreated = vi.fn();
    const transport = createInMemoryTransport();
    const persistence = createBookPersistence(transport);

    const result = await persistence.generateEdition({
      projectId: 'p1',
      bookId: 'book-1',
      getCurrent: () => cached,
      compileBook,
      liveEditionSnapshot: { book: cached, edition: liveEdition },
      publishToMobile: true,
      onEditionCreated,
    });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.reusedLiveEdition).toBe(true);
      expect(result.edition.id).toBe('ed-server-1');
    }
    expect(compileBook).not.toHaveBeenCalled();
    expect(onEditionCreated).toHaveBeenCalledTimes(1);
    expect(transport.createBookEdition).toHaveBeenCalledWith(
      'p1',
      'book-1',
      expect.objectContaining({
        pageCount: liveEdition.pageCount,
        publishToMobile: true,
      }),
    );
  });

  it('generateEdition 在 flush 期间谱书引用更新时自动回退重新编译', async () => {
    const staleBook = makeBook({ version: 1, updatedAt: '2026-12-16 10:00' });
    let cached = staleBook;
    const staleLiveEdition = makeEdition(staleBook, 'ed-stale');
    const compileBook = vi.fn((b: BookRecord) =>
      makeEdition(b, 'ed-recompiled'),
    );
    const transport = createInMemoryTransport();
    const persistence = createBookPersistence(transport);

    void persistence.patchBook({
      projectId: 'p1',
      bookId: 'book-1',
      getCurrent: () => cached,
      buildPatch: () => ({ bookName: '最新宗谱' }),
      applyOptimistic: (opt) => {
        cached = opt;
      },
      applyServer: (saved) => {
        cached = saved;
      },
    });

    const result = await persistence.generateEdition({
      projectId: 'p1',
      bookId: 'book-1',
      getCurrent: () => cached,
      compileBook,
      liveEditionSnapshot: { book: staleBook, edition: staleLiveEdition },
    });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.reusedLiveEdition).toBe(false);
      expect(result.edition.pages).toEqual(
        expect.arrayContaining([expect.objectContaining({ type: 'cover' })]),
      );
    }
    expect(compileBook).toHaveBeenCalledTimes(1);
    expect(compileBook).toHaveBeenCalledWith(
      expect.objectContaining({ version: 2, bookName: '最新宗谱' }),
    );
  });

  it('generateEdition 遇到保存失败或 9 份版本上限时返回结构化错误并触发回调', async () => {
    let cached = makeBook({ version: 1 });
    const onEditionLimitReached = vi.fn();
    const transport = createInMemoryTransport({
      updateBook: vi.fn(async () => {
        throw new Error('保存超时');
      }),
      createBookEdition: vi.fn(async () => {
        throw new ApiError(
          'edition limit reached',
          'BOOK_EDITION_LIMIT_REACHED',
          400,
        );
      }),
    });

    const persistence = createBookPersistence(transport);

    await expect(
      persistence.patchBook({
        projectId: 'p1',
        bookId: 'book-1',
        getCurrent: () => cached,
        buildPatch: () => ({ bookName: '失败稿' }),
        applyOptimistic: (opt) => {
          cached = opt;
        },
        applyServer: (saved) => {
          cached = saved;
        },
      }),
    ).rejects.toThrow('保存超时');

    const blocked = await persistence.generateEdition({
      projectId: 'p1',
      bookId: 'book-1',
      getCurrent: () => cached,
      compileBook: (b) => makeEdition(b),
    });
    expect(blocked).toMatchObject({
      ok: false,
      reason: 'save_error',
    });

    persistence.resetSave('p1', 'book-1');
    const limitResult = await persistence.generateEdition({
      projectId: 'p1',
      bookId: 'book-1',
      getCurrent: () => cached,
      compileBook: (b) => makeEdition(b),
      onEditionLimitReached,
    });
    expect(limitResult).toMatchObject({
      ok: false,
      reason: 'edition_limit_reached',
      message: `谱书版本已达 ${MAX_EDITIONS_PER_BOOK} 份上限，请先删除旧谱书版本后再生成`,
    });
    expect(onEditionLimitReached).toHaveBeenCalledTimes(1);
  });
});
