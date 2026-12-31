import { DEFAULT_BOOK_LAYOUT, createEmptyBookSections } from '@yunpu/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { BookEditionSummary, BookRecord } from '../types';
import {
  BookOverviewHub,
  formatBookStyleSummary,
  formatPaperSizeCmLabel,
} from './BookOverviewHub';

function makeBook(overrides: Partial<BookRecord> = {}): BookRecord {
  return {
    id: 'book-1',
    bookName: '陈氏家谱',
    headerName: '陈氏家谱',
    hallName: '聚兴堂',
    volumeNo: '箕公支系',
    editor: '陈博',
    compilationDate: '2026',
    sections: createEmptyBookSections(),
    layoutConfig: { ...DEFAULT_BOOK_LAYOUT },
    updatedAt: '2026-12-31T00:00:00.000Z',
    ...overrides,
  };
}

function makeEdition(
  overrides: Partial<BookEditionSummary> = {},
): BookEditionSummary {
  return {
    id: 'ed-1',
    bookId: 'book-1',
    editionSeq: 1,
    bindingStyle: DEFAULT_BOOK_LAYOUT.bindingStyle,
    lineageStyle: DEFAULT_BOOK_LAYOUT.lineageStyle,
    paperSize: DEFAULT_BOOK_LAYOUT.paperSize,
    printStatus: 'none',
    pageCount: 14,
    memberCount: 40,
    wordCount: 29,
    layoutSnapshot: { ...DEFAULT_BOOK_LAYOUT },
    publishedAt: '2026-12-31T07:11:00.000Z',
    createdAt: '2026-12-31T07:11:00.000Z',
    ...overrides,
  };
}

function renderHub(
  props: Partial<React.ComponentProps<typeof BookOverviewHub>> = {},
): string {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const book = props.book ?? makeBook();
  return renderToStaticMarkup(
    React.createElement(
      QueryClientProvider,
      { client },
      React.createElement(BookOverviewHub, {
        projectId: 'proj-1',
        books: [book],
        book,
        editions: [],
        surname: '陈',
        resolvedHall: '聚兴堂',
        livePageCount: 14,
        currentBookLayout: book.layoutConfig,
        onSelectBook: vi.fn(),
        onOpenCreateBook: vi.fn(),
        onEnterEditor: vi.fn(),
        onGenerateNewEdition: vi.fn(async () => null),
        ...props,
      }),
    ),
  );
}

describe('BookOverviewHub (ADR-0229)', () => {
  it('formats paper size cm label and book style summary cleanly', () => {
    expect(formatPaperSizeCmLabel('thread_185x290')).toBe(
      '标准线装 (18.5cm × 29.0cm)',
    );
    expect(formatPaperSizeCmLabel('d16_210x285')).toBe(
      '大度16开 (21.0cm × 28.5cm)',
    );
    const summary = formatBookStyleSummary({
      ...DEFAULT_BOOK_LAYOUT,
      bindingStyle: 'thread',
      lineageStyle: 'euler',
      paperSize: 'thread_185x290',
    });
    expect(summary).toContain('古籍线装');
    expect(summary).toContain('欧式');
    expect(summary).toContain('标准线装');
  });

  it('renders hero metadata, actions, permanent link, and edition cards', () => {
    const edition = makeEdition({
      id: 'ed-published',
      pageCount: 14,
      memberCount: 40,
      wordCount: 29,
    });
    const html = renderHub({
      editions: [edition],
    });
    expect(html).toContain('data-testid="book-overview-hub"');
    expect(html).toContain('陈氏家谱');
    expect(html).toContain('箕公支系');
    expect(html).toContain('聚兴堂');
    expect(html).toContain('立即生成');
    expect(html).toContain('编辑谱书');
    expect(html).toContain('/book-reader/proj-1/book-1/ed-published');
    expect(html).toContain('data-testid="book-overview-edition-card"');
    expect(html).toContain('14 P');
    expect(html).toContain('40 人');
    expect(html).toContain('29 字');
    expect(html).toContain('在线预览');
    expect(html).toContain('下载校对稿');
    expect(html).toContain('生成高清印刷版');
  });

  it('renders empty editions prompt when no edition has been generated yet', () => {
    const html = renderHub({ editions: [] });
    expect(html).toContain('data-testid="book-overview-empty-editions"');
    expect(html).toContain('尚未生成谱书版本');
  });
});
