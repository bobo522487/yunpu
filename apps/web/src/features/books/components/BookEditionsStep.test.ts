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
    downloadEditionDigitalPdf: vi.fn(),
    loadEditionDetail: vi.fn(),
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
    layoutSnapshot: DEFAULT_BOOK_LAYOUT,
    createdAt: `2026-12-16 10:0${index}`,
  };
}

describe('BookEditionsStep (ADR-0110 & ADR-0152)', () => {
  it('renders clean edition cards with preview, digital PDF export, print PDF export, and publish toggle', () => {
    mocks.editions = [makeEdition(1, true), makeEdition(2, false)];
    const html = renderToStaticMarkup(
      React.createElement(BookEditionsStep, {
        book: makeBook(),
        onGenerateNewEdition: vi.fn(async () => null),
        onPrevStep: vi.fn(),
      }),
    );
    expect(html).toContain('谱书版本');
    expect(html).toContain('生成新版本');
    expect(html).toContain('在线预览');
    expect(html).toContain('data-testid="edition-preview-pdf-button-ed-1"');
    expect(html).toContain('data-testid="edition-download-pdf-button-ed-1"');
    expect(html).toContain('data-testid="edition-publish-toggle-ed-1"');
    expect(html).toContain('data-testid="edition-publish-toggle-ed-2"');
    expect(html).toContain('导出电子版');
    expect(html).toContain('已发布');
    expect(html).toContain('未发布');
    expect(html).not.toContain('同步到手机端');
    expect(html).not.toContain('生成高清印刷 PDF');
    expect(html).not.toContain('下载高清印刷 PDF');
    expect(html).not.toContain('已定稿');
    expect(html).not.toContain('data-testid="book-pdf-preview-pane"');
    expect(html).not.toContain('下载校对稿');
    expect(html).not.toContain('谱例');
    expect(html).not.toContain('余额');
    expect(html).not.toContain('微信支付');
  });

  it('renders minimal empty state CTA when no editions exist', () => {
    mocks.editions = [];
    const html = renderToStaticMarkup(
      React.createElement(BookEditionsStep, {
        book: makeBook(),
        onGenerateNewEdition: vi.fn(async () => null),
        onPrevStep: vi.fn(),
      }),
    );
    expect(html).toContain('暂无谱书版本');
    expect(html).toContain('生成第一个版本');
  });

  it('disables generation when the 9-version limit is reached', () => {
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
    expect(html).toContain('未发布');
    const generateTag =
      html.match(
        /<button[^>]*data-testid="generate-edition-button"[^>]*>/,
      )?.[0] ?? '';
    expect(generateTag).toContain('data-testid="generate-edition-button"');
    expect(generateTag).toContain('disabled');
  });

  it('renders print-ready CMYK PDF export button, default-off trim+registration marks toggle, and ready badge (ADR-0152 Slice D)', () => {
    mocks.editions = [
      { ...makeEdition(1, true), hasPrintPdf: true },
      { ...makeEdition(2, false), hasPrintPdf: false },
    ];
    const html = renderToStaticMarkup(
      React.createElement(BookEditionsStep, {
        book: makeBook(),
        onGenerateNewEdition: vi.fn(async () => null),
        onPrevStep: vi.fn(),
      }),
    );
    expect(html).toContain('附带裁切标记与套印准星');
    expect(html).toContain('data-testid="print-pdf-crop-marks-toggle"');
    const toggleTag =
      html.match(
        /<input[^>]*data-testid="print-pdf-crop-marks-toggle"[^>]*>/,
      )?.[0] ?? '';
    expect(toggleTag).not.toContain('checked');
    expect(html).toContain('导出印刷级 PDF');
    expect(html).toContain('data-testid="edition-export-print-pdf-button-ed-1"');
    expect(html).toContain('data-testid="edition-export-print-pdf-button-ed-2"');
    expect(html).toContain('已备印刷稿');
  });
});
