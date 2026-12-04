import { describe, expect, test } from 'vitest';
import {
  buildVectorPrintDocumentHtml,
  computePageSliceRects,
  computePaginatedTotalHeight,
  sanitizePdfFileName,
} from './articlePdfExport';

describe('articlePdfExport', () => {
  test('sanitizePdfFileName strips illegal characters and appends .pdf', () => {
    expect(sanitizePdfFileName('苏氏族谱引')).toBe('苏氏族谱引.pdf');
    expect(sanitizePdfFileName('  第一卷/序言:*?"<>|  ')).toBe('第一卷 序言.pdf');
    expect(sanitizePdfFileName('')).toBe('未命名谱文.pdf');
    expect(sanitizePdfFileName('家训.PDF')).toBe('家训.PDF');
  });

  test('computePaginatedTotalHeight and computePageSliceRects align with sheet spec', () => {
    const spec = { pageWidth: 720, pageHeight: 1020, pageGap: 28 };
    expect(computePaginatedTotalHeight(1, spec)).toBe(1020);
    expect(computePaginatedTotalHeight(3, spec)).toBe(3 * 1020 + 2 * 28);

    const rects = computePageSliceRects(2, spec, 2);
    expect(rects).toEqual([
      { pageNumber: 1, sourceY: 0, sourceHeight: 2040, sourceWidth: 1440 },
      { pageNumber: 2, sourceY: 2096, sourceHeight: 2040, sourceWidth: 1440 },
    ]);
  });

  test('buildVectorPrintDocumentHtml creates one A4 print sheet per page with exact vertical offsets', () => {
    const html = buildVectorPrintDocumentHtml({
      stageHtml: '<div data-article-paper="true">正文</div>',
      headStylesHtml: '<style>.test{}</style>',
      pageCount: 2,
      title: '苏氏<族谱>引',
      spec: { pageWidth: 720, pageHeight: 1020, pageGap: 28 },
    });

    expect(html).toContain('<title>苏氏&lt;族谱&gt;引</title>');
    expect(html).toContain('size: A4 portrait;');
    expect(html).toContain('data-print-page="1"');
    expect(html).toContain('top:-0px;');
    expect(html).toContain('data-print-page="2"');
    expect(html).toContain('top:-1048px;');
  });
});
