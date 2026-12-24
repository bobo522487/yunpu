import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import {
  createEmptyBookSections as createEmptySections,
  DEFAULT_BOOK_LAYOUT,
} from '@yunpu/shared';
import type { BookEditionSummary, BookRecord } from '../types';

const mocks = vi.hoisted(() => ({
  editions: [] as BookEditionSummary[],
}));

vi.mock('../../../hooks/useProjectId', () => ({
  useProjectId: () => 'p1',
}));

vi.mock('../queries', () => ({
  useBookEditionsQuery: () => ({ data: mocks.editions }),
  useBookActions: () => ({
    deleteEdition: vi.fn(),
    setEditionPublished: vi.fn(),
    uploadEditionPdf: vi.fn(),
    createEditionPrintJob: vi.fn(),
    fetchEditionPrintJob: vi.fn(),
    downloadEditionPrintPdf: vi.fn(),
    loadEditionDetail: vi.fn(),
  }),
}));

import { buildBookEditionReaderUrl } from '../editions';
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

function makeEdition(index: number, published = true): BookEditionSummary {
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
    printStatus: 'none',
    publishedAt: published ? '2026-12-16T02:00:00.000Z' : null,
    contentHash: null,
    layoutSnapshot: DEFAULT_BOOK_LAYOUT,
    createdAt: `2026-12-16 10:0${index}`,
  };
}

describe('BookEditionsStep (ADR-0173 compact history list)', () => {
  it('renders compact edition rows with preview, overflow actions trigger, and single online badge', () => {
    mocks.editions = [
      { ...makeEdition(2, true), hasPrintPdf: true, hasPdf: true },
      { ...makeEdition(1, false), hasPrintPdf: false, hasPdf: false },
    ];
    const html = renderToStaticMarkup(
      React.createElement(BookEditionsStep, {
        book: makeBook(),
        onGenerateNewEdition: vi.fn(async () => null),
      }),
    );
    expect(html).toContain('2 / 9 份版本');
    expect(html).toContain('制作新草稿');
    expect(html).toContain('已发布 · 族人可见');
    expect(html).toContain('草稿');
    expect(html).toContain('data-testid="edition-publish-toggle-ed-1"');
    expect(html).toContain('已备印刷稿');
    expect(html).toContain('data-testid="edition-preview-pdf-button-ed-2"');
    expect(html).toContain('data-testid="edition-actions-menu-ed-2"');
    expect(html).toContain('data-testid="edition-actions-menu-ed-1"');
    // Removed clutter: crop-marks toggle, back button, duplicate title, unused "未发布" pill, raw ISO timestamp
    expect(html).not.toContain('附带裁切标记与套印准星');
    expect(html).not.toContain('print-pdf-crop-marks-toggle');
    expect(html).not.toContain('上一步');
    expect(html).not.toContain('未发布');
    expect(html).not.toContain('清河张氏宗谱 · 谱书版本');
    expect(html).not.toContain('2026-12-16T02:00:00.000Z');
  });

  it('shows 缺 PDF badge only when published edition lacks hosted PDF', () => {
    mocks.editions = [{ ...makeEdition(1, true), hasPdf: false }];
    const html = renderToStaticMarkup(
      React.createElement(BookEditionsStep, {
        book: makeBook(),
        onGenerateNewEdition: vi.fn(async () => null),
      }),
    );
    expect(html).toContain('已发布 · 族人可见');
    expect(html).toContain('缺 PDF');
  });

  it('renders minimal empty state CTA when no editions exist', () => {
    mocks.editions = [];
    const html = renderToStaticMarkup(
      React.createElement(BookEditionsStep, {
        book: makeBook(),
        onGenerateNewEdition: vi.fn(async () => null),
      }),
    );
    expect(html).toContain('还没有谱书草稿');
    expect(html).toContain('制作新草稿');
  });

  it('disables snapshot creation when the 9-version limit is reached', () => {
    mocks.editions = Array.from({ length: 9 }, (_, i) =>
      makeEdition(i + 1, false),
    );
    const html = renderToStaticMarkup(
      React.createElement(BookEditionsStep, {
        book: makeBook(),
        onGenerateNewEdition: vi.fn(async () => null),
      }),
    );
    expect(html).toContain('已达 9 份上限');
    const generateTag =
      html.match(
        /<button[^>]*data-testid="generate-edition-button"[^>]*>/,
      )?.[0] ?? '';
    expect(generateTag).toContain('disabled');
  });

  it('shows 版式已更新 badge only when effective layout differs from snapshot', () => {
    mocks.editions = [makeEdition(1, true)];
    const sameHtml = renderToStaticMarkup(
      React.createElement(BookEditionsStep, {
        book: makeBook(),
        currentBookLayout: {
          ...DEFAULT_BOOK_LAYOUT,
          publishingMeta: { summary: '' },
        },
        onGenerateNewEdition: vi.fn(async () => null),
      }),
    );
    expect(sameHtml).toContain('edition-stale-layout-badge-ed-1');

    const cleanHtml = renderToStaticMarkup(
      React.createElement(BookEditionsStep, {
        book: makeBook(),
        currentBookLayout: DEFAULT_BOOK_LAYOUT,
        onGenerateNewEdition: vi.fn(async () => null),
      }),
    );
    expect(cleanHtml).not.toContain('edition-stale-layout-badge-ed-1');
  });

  it('displays permanent #editionSeq numbers that do not shift when older drafts are deleted', () => {
    mocks.editions = [
      { ...makeEdition(5, true), editionSeq: 5 },
      { ...makeEdition(3, false), editionSeq: 3 },
    ];
    const html = renderToStaticMarkup(
      React.createElement(BookEditionsStep, {
        book: makeBook(),
        embeddedInBuildModal: true,
        onGenerateNewEdition: vi.fn(async () => null),
      }),
    );
    expect(html).toContain('data-testid="edition-seq-ed-5"');
    expect(html).toContain('>#5<');
    expect(html).toContain('data-testid="edition-seq-ed-3"');
    expect(html).toContain('>#3<');
    expect(html).not.toContain('>#2<');
    expect(html).not.toContain('>#1<');
  });

  it('builds edition preview URL pointing to the real /book-reader route', () => {
    expect(buildBookEditionReaderUrl('p/1', 'book 1', 'ed-9')).toBe(
      '/book-reader/p%2F1/book%201/ed-9',
    );
  });
});
