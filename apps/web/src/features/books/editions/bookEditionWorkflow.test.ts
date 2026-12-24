import { describe, expect, it } from 'vitest';
import {
  computeBookEditionFingerprint,
  DEFAULT_BOOK_LAYOUT,
} from '@yunpu/shared';
import type { BookEditionSummary } from '../types';
import {
  buildBookEditionReaderUrl,
  buildBuildAndPublishSuccessMessage,
  buildDraftCreatedMessage,
  buildPublishSuccessMessage,
  buildUnpublishSuccessMessage,
  isEditionLimitReached,
  resolveEditionFreshness,
  resolveEditionSeq,
  resolvePublishedEdition,
} from './bookEditionWorkflow';

function makeEdition(
  overrides: Partial<BookEditionSummary> = {},
): BookEditionSummary {
  return {
    id: 'ed-1',
    projectId: 'p1',
    bookId: 'book-1',
    editionSeq: 1,
    bindingStyle: 'thread',
    lineageStyle: 'euler',
    paperSize: 'thread_185x290',
    pageCount: 12,
    memberCount: 24,
    wordCount: 1200,
    printStatus: 'none',
    publishedAt: null,
    contentHash: null,
    layoutSnapshot: DEFAULT_BOOK_LAYOUT,
    createdAt: '2026-12-24 10:00:00',
    ...overrides,
  };
}

describe('bookEditionWorkflow (deep module interface)', () => {
  it('resolves permanent #editionSeq with monotonic fallback when legacy records omit it', () => {
    expect(resolveEditionSeq({ editionSeq: 7 }, 2)).toBe(7);
    expect(resolveEditionSeq({ editionSeq: undefined }, 3)).toBe(3);
    expect(resolveEditionSeq({ editionSeq: 0 }, 0)).toBe(1);
  });

  it('builds URL-encoded reader routes for /book-reader', () => {
    expect(buildBookEditionReaderUrl('p/1', 'book 1', 'ed-9')).toBe(
      '/book-reader/p%2F1/book%201/ed-9',
    );
  });

  it('resolves the single published edition and its permanent seq consistently across callers', () => {
    const editions = [
      makeEdition({ id: 'ed-5', editionSeq: 5, publishedAt: null }),
      makeEdition({
        id: 'ed-3',
        editionSeq: 3,
        publishedAt: '2026-12-24T01:00:00.000Z',
      }),
      makeEdition({ id: 'ed-1', editionSeq: 1, publishedAt: null }),
    ];

    const resolved = resolvePublishedEdition(editions);
    expect(resolved).not.toBeNull();
    expect(resolved?.edition.id).toBe('ed-3');
    expect(resolved?.seq).toBe(3);
    expect(resolved?.index).toBe(1);

    // Fallback when editionSeq is missing preserves descending index order (len - idx)
    const legacyResolved = resolvePublishedEdition([
      makeEdition({ id: 'ed-top', editionSeq: undefined, publishedAt: null }),
      makeEdition({
        id: 'ed-mid',
        editionSeq: undefined,
        publishedAt: '2026-12-24T01:00:00.000Z',
      }),
      makeEdition({ id: 'ed-bot', editionSeq: undefined, publishedAt: null }),
    ]);
    expect(legacyResolved?.seq).toBe(2);
    expect(resolvePublishedEdition([makeEdition()])).toBeNull();
  });

  it('unifies freshness checks across modal header and edition rows using content fingerprint first, layout fallback second', () => {
    const pages = [{ pageNo: 1, type: 'cover' }];
    const hash = computeBookEditionFingerprint({
      layoutSnapshot: DEFAULT_BOOK_LAYOUT,
      pages,
    });
    const published = makeEdition({
      id: 'ed-pub',
      publishedAt: '2026-12-24T01:00:00.000Z',
      pageCount: 1,
      contentHash: hash,
      layoutSnapshot: DEFAULT_BOOK_LAYOUT,
    });

    // 1. Fresh when content hash and layout match
    expect(
      resolveEditionFreshness(published, {
        liveContentHash: hash,
        livePageCount: 1,
        currentBookLayout: DEFAULT_BOOK_LAYOUT,
      }),
    ).toEqual({ isOutdated: false, reason: 'fresh', badgeLabel: null });

    // 2. Content changed while layout is identical -> both modal & row detect content staleness
    expect(
      resolveEditionFreshness(published, {
        liveContentHash: 'different-hash',
        livePageCount: 2,
        currentBookLayout: DEFAULT_BOOK_LAYOUT,
      }),
    ).toEqual({
      isOutdated: true,
      reason: 'content',
      badgeLabel: '内容已更新',
    });

    // 3. Layout changed with live context -> flags layout staleness
    const changedLayout = {
      ...DEFAULT_BOOK_LAYOUT,
      publishingMeta: { summary: '新提要' },
    };
    expect(
      resolveEditionFreshness(published, {
        liveContentHash: 'different-hash',
        livePageCount: 1,
        currentBookLayout: changedLayout,
      }),
    ).toEqual({
      isOutdated: true,
      reason: 'layout',
      badgeLabel: '版式已更新',
    });

    // 4. Without live context -> gracefully falls back to layout-only comparison
    expect(
      resolveEditionFreshness(published, {
        currentBookLayout: changedLayout,
      }),
    ).toEqual({
      isOutdated: true,
      reason: 'layout',
      badgeLabel: '版式已更新',
    });
    expect(
      resolveEditionFreshness(published, {
        currentBookLayout: DEFAULT_BOOK_LAYOUT,
      }),
    ).toEqual({ isOutdated: false, reason: 'fresh', badgeLabel: null });
  });

  it('checks edition quota and formats consistent Chinese publication messages', () => {
    expect(isEditionLimitReached(Array.from({ length: 8 }, () => makeEdition()))).toBe(
      false,
    );
    expect(isEditionLimitReached(Array.from({ length: 9 }, () => makeEdition()))).toBe(
      true,
    );
    expect(buildDraftCreatedMessage(4, true)).toBe('已制作草稿 #4（仅编纂者可见）');
    expect(buildDraftCreatedMessage(4, false)).toBe('已生成草稿 #4');
    expect(buildPublishSuccessMessage(5, 3)).toBe(
      '已发布 #5，原 #3 已转为草稿',
    );
    expect(buildPublishSuccessMessage(5, null)).toBe(
      '已发布 #5，族人现可查阅',
    );
    expect(buildBuildAndPublishSuccessMessage(6, 5)).toBe(
      '已制作并发布 #6，原 #5 已转为草稿',
    );
    expect(buildUnpublishSuccessMessage(6)).toBe(
      '已取消发布 #6，现已转为草稿',
    );
  });
});
