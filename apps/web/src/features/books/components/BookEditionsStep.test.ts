import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import {
  createEmptyBookSections as createEmptySections,
  DEFAULT_BOOK_LAYOUT,
} from '@yunpu/shared';
import type { BookEdition, BookRecord } from '../types';

const mocks = vi.hoisted(() => ({
  editions: [] as BookEdition[],
}));

vi.mock('../../../hooks/useProjectId', () => ({
  useProjectId: () => 'p1',
}));

vi.mock('../queries', () => ({
  useBookEditionsQuery: () => ({ data: mocks.editions }),
  useBookActions: () => ({
    deleteEdition: vi.fn(),
    finalizeEditionPrint: vi.fn(),
    setEditionPublished: vi.fn(),
  }),
}));

import { BookEditionsStep } from './BookEditionsStep';

function makeBook(): BookRecord {
  return {
    id: 'book-1',
    bookName: '清河张氏宗谱',
    headerName: '清河张氏',
    hallName: '百忍堂',
    volumeNo: '卷一',
    editor: '编委会',
    compilationDate: '2026',
    sections: createEmptySections(),
    layoutConfig: DEFAULT_BOOK_LAYOUT,
    updatedAt: '2026-12-16T00:00:00Z',
  };
}

function makeEdition(index: number, published = true): BookEdition {
  return {
    id: `ed-${index}`,
    projectId: 'p1',
    bookId: 'book-1',
    bindingStyle: 'thread',
    lineageStyle: 'euler',
    paperSize: 'k16_185x260',
    pageCount: index,
    memberCount: index,
    wordCount: index * 100,
    printStatus: index === 1 ? 'finalized' : 'none',
    publishedAt: published ? '2026-12-16T02:00:00.000Z' : null,
    layoutSnapshot: DEFAULT_BOOK_LAYOUT,
    pages: [],
    createdAt: `2026-12-16 10:0${index}`,
  };
}

describe('BookEditionsStep (ADR-0110)', () => {
  it('renders single-column edition cards with new-window PDF preview and download actions', () => {
    mocks.editions = [makeEdition(1, true)];
    const html = renderToStaticMarkup(
      React.createElement(BookEditionsStep, {
        book: makeBook(),
        onGenerateNewEdition: vi.fn(async () => null),
        onPrevStep: vi.fn(),
      }),
    );
    expect(html).toContain('谱书版本');
    expect(html).toContain('生成谱书版本');
    expect(html).toContain('在线预览');
    expect(html).toContain('data-testid="edition-preview-pdf-button-ed-1"');
    expect(html).toContain('data-testid="edition-download-pdf-button-ed-1"');
    expect(html).toContain('下载 PDF');
    expect(html).toContain('下载高清印刷 PDF');
    expect(html).toContain('已同步手机端');
    expect(html).toContain('取消同步');
    expect(html).toContain('同步到手机端');
    expect(html).toContain('已定稿');
    expect(html).not.toContain('data-testid="book-pdf-preview-pane"');
    expect(html).not.toContain('下载校对稿');
    expect(html).not.toContain('谱例');
    expect(html).not.toContain('余额');
    expect(html).not.toContain('微信支付');
  });

  it('renders empty state CTA when no editions exist', () => {
    mocks.editions = [];
    const html = renderToStaticMarkup(
      React.createElement(BookEditionsStep, {
        book: makeBook(),
        onGenerateNewEdition: vi.fn(async () => null),
        onPrevStep: vi.fn(),
      }),
    );
    expect(html).toContain('立即生成第一份谱书版本');
  });

  it('explains the 9-version limit and disables generation when reached', () => {
    mocks.editions = Array.from({ length: 9 }, (_, i) =>
      makeEdition(i + 1, false),
    );
    const html = renderToStaticMarkup(
      React.createElement(BookEditionsStep, {
        book: makeBook(),
        onGenerateNewEdition: vi.fn(async () => null),
        onPrevStep: vi.fn(),
      }),
    );
    expect(html).toContain('已达 9 份上限');
    expect(html).toContain('未同步手机端');
    const generateTag =
      html.match(
        /<button[^>]*data-testid="generate-edition-button"[^>]*>/,
      )?.[0] ?? '';
    expect(generateTag).toContain('data-testid="generate-edition-button"');
    expect(generateTag).toContain('disabled');
  });
});
