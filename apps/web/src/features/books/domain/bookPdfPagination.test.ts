import { describe, expect, it } from 'vitest';
import { createEmptyBookSections, DEFAULT_BOOK_LAYOUT } from '@yunpu/shared';
import type { BookLayoutConfig, BookRecord, CompiledPage } from '../types';
import { computeCatalogPageRanges } from './bookCompilerHelpers';
import {
  paginateCompiledPagesWithPdfMetrics,
  PRINT_PDF_PX_PER_MM,
} from './bookPdfPagination';
import { paginateArticlePages, type TextMeasurer } from './bookTypesettingEngine';

let currentFontPx = 32;
const FIXED_MEASURER: TextMeasurer = {
  setFont(fontSpec: string) {
    const match = /(\d+(?:\.\d+)?)px/.exec(fontSpec);
    if (match) currentFontPx = Number(match[1]);
  },
  measureWidth: (text: string) => Array.from(text).length * currentFontPx,
};

describe('bookPdfPagination (ADR-0184)', () => {
  it('uses print-grade pxPerMm = 7 and degrades safely when document is unavailable or aborted', async () => {
    expect(PRINT_PDF_PX_PER_MM).toBe(7);
    const pages: CompiledPage[] = [
      {
        pageNo: 1,
        type: 'article',
        sectionCode: 'body',
        sourceNodeId: 'art-1',
        headerTitle: '清河张氏',
        eyebrowTitle: '正文',
        hallName: '百忍堂',
        title: '谱序',
        contentHtml: '<p>正文一段。</p>',
      },
    ];
    const controller = new AbortController();
    controller.abort();
    const aborted = await paginateCompiledPagesWithPdfMetrics({
      pages,
      layout: DEFAULT_BOOK_LAYOUT,
      signal: controller.signal,
    });
    expect(aborted).toBe(pages);

    const noDom = await paginateCompiledPagesWithPdfMetrics({
      pages,
      layout: DEFAULT_BOOK_LAYOUT,
    });
    expect(noDom).toBe(pages);
  });

  it('keeps computeCatalogPageRanges aligned with paginateArticlePages expansion & TOC remapping', () => {
    const layout: BookLayoutConfig = {
      ...DEFAULT_BOOK_LAYOUT,
      paperSize: 'thread_185x290',
      pageNumberStyle: 'chinese',
      startPageNo: 1,
    };
    const longParagraph = `<p>${'修谱纪要内容绵长需要跨页排版验证。'.repeat(120)}</p>`;
    const pages: CompiledPage[] = [
      {
        pageNo: 1,
        type: 'cover',
        sectionCode: 'cover',
        headerTitle: '清河张氏',
        eyebrowTitle: '封面',
        hallName: '百忍堂',
        title: '清河张氏宗谱',
      },
      {
        pageNo: 2,
        type: 'toc',
        sectionCode: 'toc',
        headerTitle: '清河张氏',
        eyebrowTitle: '目录',
        hallName: '百忍堂',
        title: '目录',
        tocEntries: [
          { title: '长篇谱序', sectionLabel: '正文', level: 2, pageNo: 1 },
          { title: '家训十则', sectionLabel: '正文', level: 2, pageNo: 2 },
        ],
      },
      {
        pageNo: 1,
        type: 'article',
        sectionCode: 'body',
        sourceNodeId: 'node-long',
        headerTitle: '清河张氏',
        eyebrowTitle: '正文',
        hallName: '百忍堂',
        title: '长篇谱序',
        contentHtml: longParagraph,
      },
      {
        pageNo: 2,
        type: 'article',
        sectionCode: 'body',
        sourceNodeId: 'node-next',
        headerTitle: '清河张氏',
        eyebrowTitle: '正文',
        hallName: '百忍堂',
        title: '家训十则',
        contentHtml: '<p>孝悌忠信。</p>',
      },
    ];

    const sections: BookRecord['sections'] = createEmptyBookSections();
    sections.body.items = [
      {
        id: 'node-long',
        nodeType: 'article',
        sourceArticleId: 'a1',
        sourceTitle: '长篇谱序',
        displayTitle: '长篇谱序',
      },
      {
        id: 'node-next',
        nodeType: 'article',
        sourceArticleId: 'a2',
        sourceTitle: '家训十则',
        displayTitle: '家训十则',
      },
    ];

    const pxPerMm = PRINT_PDF_PX_PER_MM;
    const paginated = paginateArticlePages(
      FIXED_MEASURER,
      pages,
      layout,
      Math.round(185 * pxPerMm),
      Math.round(290 * pxPerMm),
      pxPerMm,
    );

    const longPages = paginated.filter((p) => p.sourceNodeId === 'node-long');
    expect(longPages.length).toBeGreaterThan(1);

    const ranges = computeCatalogPageRanges(paginated, sections);
    expect(ranges['node-long']).toEqual({ start: 1, end: longPages.length });
    expect(ranges['node-next']).toEqual({
      start: longPages.length + 1,
      end: longPages.length + 1,
    });

    const tocPage = paginated.find((p) => p.type === 'toc');
    expect(tocPage?.tocEntries?.[0]?.pageNo).toBe(1);
    expect(tocPage?.tocEntries?.[1]?.pageNo).toBe(longPages.length + 1);
  });
});
