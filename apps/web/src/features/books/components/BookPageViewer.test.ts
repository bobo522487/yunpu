import { BookPageViewer } from './BookPageViewer';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { createEmptyBookSections as createEmptySections, DEFAULT_BOOK_LAYOUT } from '@yunpu/shared';
import type { BookEdition, BookRecord, CompiledPage } from '../types';
import {
  BOOK_PAGE_BASE_WIDTH_PX,
  BOOK_PAGE_SPREAD_GAP_PX,
  BOOK_VIEWER_MAX_ZOOM_PCT,
  BOOK_VIEWER_MIN_ZOOM_PCT,
  clampPageIndex,
  clampZoomPct,
  computeStageWidthPx,
  getEndPageIndex,
  resolveJumpPageIndex,
  stepPageIndex,
} from './bookPageViewerUtils';
import { BookViewerReader } from './BookViewerReader';

const __dirname = dirname(fileURLToPath(import.meta.url));

function makeBook(): BookRecord {
  return {
    id: 'book-viewer-1',
    bookName: '清河张氏宗谱',
    headerName: '清河张氏',
    volumeNo: '卷一',
    hallName: '百忍堂',
    editor: '张氏编委会',
    compilationDate: '2026',
    layoutConfig: DEFAULT_BOOK_LAYOUT,
    sections: createEmptySections(),
    editions: [],
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
}

function makePages(): CompiledPage[] {
  return [
    {
      pageNo: 1,
      type: 'cover',
      sectionCode: 'cover',
      title: '封面',
      headerTitle: '清河张氏',
      eyebrowTitle: '封面',
      hallName: '百忍堂',
    },
    {
      pageNo: 2,
      type: 'toc',
      sectionCode: 'toc',
      title: '总目',
      headerTitle: '清河张氏',
      eyebrowTitle: '总目',
      hallName: '百忍堂',
      tocEntries: [{ title: '重修谱序', sectionLabel: '卷首', pageNo: 3, level: 1 }],
    },
    {
      pageNo: 3,
      type: 'article',
      sectionCode: 'preface',
      title: '重修谱序',
      headerTitle: '清河张氏',
      eyebrowTitle: '卷首',
      hallName: '百忍堂',
      articleTitle: '重修谱序',
      articleLines: ['夫家之有谱，犹国之有史也。'],
    },
    {
      pageNo: 4,
      type: 'article',
      sectionCode: 'appendix',
      title: '编后记',
      headerTitle: '清河张氏',
      eyebrowTitle: '卷末',
      hallName: '百忍堂',
      articleTitle: '编后记',
      articleLines: ['谨记此次修谱始末。'],
    },
  ];
}

describe('BookPageViewer pure helpers', () => {
  it('clamps page index and zoom percentage safely', () => {
    expect(clampPageIndex(-3, 4)).toBe(0);
    expect(clampPageIndex(99, 4)).toBe(3);
    expect(clampPageIndex(2, 0)).toBe(0);

    expect(clampZoomPct(20)).toBe(BOOK_VIEWER_MIN_ZOOM_PCT);
    expect(clampZoomPct(200)).toBe(BOOK_VIEWER_MAX_ZOOM_PCT);
    expect(clampZoomPct(115)).toBe(115);
  });

  it('steps pages and resolves End / jump indices in single and spread modes', () => {
    const pages = makePages();

    expect(stepPageIndex(0, 1, 4, false)).toBe(1);
    expect(stepPageIndex(3, 1, 4, false)).toBe(3);
    expect(stepPageIndex(0, -1, 4, false)).toBe(0);
    expect(getEndPageIndex(4, false)).toBe(3);

    expect(stepPageIndex(0, 1, 4, true)).toBe(2);
    expect(stepPageIndex(2, 1, 4, true)).toBe(2);
    expect(getEndPageIndex(4, true)).toBe(2);
    expect(getEndPageIndex(5, true)).toBe(4);

    expect(resolveJumpPageIndex(pages, 3, false)).toBe(2);
    expect(resolveJumpPageIndex(pages, 4, true)).toBe(2);
    expect(resolveJumpPageIndex(pages, 99, false)).toBe(-1);
  });

  it('computes 560px baseline stage width for single and spread pages', () => {
    expect(computeStageWidthPx(100, 1)).toBe(BOOK_PAGE_BASE_WIDTH_PX);
    expect(computeStageWidthPx(50, 1)).toBe(280);
    expect(computeStageWidthPx(160, 1)).toBe(896);
    expect(computeStageWidthPx(100, 2)).toBe(
      BOOK_PAGE_BASE_WIDTH_PX * 2 + BOOK_PAGE_SPREAD_GAP_PX,
    );
  });
});

describe('BookPageViewer & thin shells', () => {
  it('renders single page, spread mode, and empty state with Banxin bar and 50%-160% zoom', () => {
    const book = makeBook();
    const pages = makePages();

    const singleHtml = renderToStaticMarkup(
      React.createElement(BookPageViewer, {
        book,
        pages,
        layout: book.layoutConfig,
        resolvedHall: '百忍堂',
        activePageIndex: 2,
      }),
    );
    expect(singleHtml).toContain('data-testid="book-page-viewer"');
    expect(singleHtml).toContain('第 3 / 4 页');
    expect(singleHtml).toContain('版心：');
    expect(singleHtml).toContain('min="50"');
    expect(singleHtml).toContain('max="160"');
    expect(singleHtml).toContain('重修谱序');

    const spreadHtml = renderToStaticMarkup(
      React.createElement(BookPageViewer, {
        book,
        pages,
        layout: book.layoutConfig,
        resolvedHall: '百忍堂',
        activePageIndex: 2,
        spreadMode: true,
      }),
    );
    expect(spreadHtml).toContain('第 3–4 / 4 页');
    expect(spreadHtml).toContain('重修谱序');
    expect(spreadHtml).toContain('编后记');

    const emptyHtml = renderToStaticMarkup(
      React.createElement(BookPageViewer, {
        book,
        pages: [],
        layout: book.layoutConfig,
        resolvedHall: '百忍堂',
      }),
    );
    expect(emptyHtml).toContain('当前谱书暂无可阅览页面');
  });

  it('renders BookViewerReader as a thin shell over BookPageViewer', () => {
    const book = makeBook();
    const pages = makePages();
    const edition: BookEdition = {
      id: 'ed-1',
      bindingStyle: book.layoutConfig.bindingStyle,
      lineageStyle: book.layoutConfig.lineageStyle,
      paperSize: book.layoutConfig.paperSize,
      pageCount: pages.length,
      memberCount: 0,
      wordCount: 120,
      printStatus: 'finalized',
      publishedAt: null,
      createdAt: '2026-01-01T00:00:00.000Z',
      layoutSnapshot: book.layoutConfig,
      pages,
    };

    const html = renderToStaticMarkup(
      React.createElement(BookViewerReader, {
        book,
        edition,
        resolvedHall: '百忍堂',
      }),
    );
    expect(html).toContain('data-testid="book-viewer-reader"');
    expect(html).toContain('data-testid="book-page-viewer"');
    expect(html).toContain('页码导航');
    expect(html).toContain('在线阅览');
  });

  it('ensures all three reader shells delegate rendering to BookPageViewer without legacy transform scale or forbidden terms', () => {
    const shells = [
      'BookLayoutStep.tsx',
      'BookViewerReader.tsx',
      'BookReaderModal.tsx',
    ];
    for (const file of shells) {
      const content = readFileSync(resolve(__dirname, file), 'utf-8');
      expect(content, `${file} should delegate to BookPageViewer`).toContain(
        'BookPageViewer',
      );
      expect(
        content,
        `${file} should not directly import CompiledPageRenderer`,
      ).not.toContain('CompiledPageRenderer');
      expect(
        content,
        `${file} should not use legacy transform scale`,
      ).not.toContain('scale(');
      expect(content, `${file} should not contain 世系`).not.toContain('世系');
      expect(content, `${file} should not contain 族员`).not.toContain('族员');
    }

    const viewerContent = readFileSync(
      resolve(__dirname, 'BookPageViewer.tsx'),
      'utf-8',
    );
    expect(viewerContent).not.toContain('世系');
    expect(viewerContent).not.toContain('族员');
  });
});
