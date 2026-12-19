import { describe, expect, test } from 'vitest';
import {
  buildVectorPrintDocumentHtml,
  sanitizePdfFileName,
} from './articlePdfExport';

describe('articlePdfExport', () => {
  test('sanitizePdfFileName strips illegal characters and appends .pdf', () => {
    expect(sanitizePdfFileName('苏氏族谱引')).toBe('苏氏族谱引.pdf');
    expect(sanitizePdfFileName('  第一卷/序言:*?"<>|  ')).toBe('第一卷 序言.pdf');
    expect(sanitizePdfFileName('')).toBe('未命名谱文.pdf');
    expect(sanitizePdfFileName('家训.PDF')).toBe('家训.PDF');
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

  test('buildVectorPrintDocumentHtml adapts @page size and zoom for non-A4 book paper sizes (ADR-0134)', () => {
    const html = buildVectorPrintDocumentHtml({
      stageHtml: '<div data-article-paper="true">古籍谱文</div>',
      headStylesHtml: '',
      pageCount: 2,
      title: '古籍谱序',
      spec: {
        pageWidth: 720,
        pageHeight: 1129,
        pageGap: 28,
        paperWidthMm: 185,
        paperHeightMm: 290,
      },
    });

    expect(html).toContain('size: 185mm 290mm;');
    expect(html).toContain('width: 185mm;');
    expect(html).toContain('height: 290mm;');
    expect(html).toContain('zoom: 0.9712;');
    expect(html).toContain('top:-1157px;');
  });
});
