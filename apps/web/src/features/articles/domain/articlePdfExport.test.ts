import { describe, expect, test } from 'vitest';
import { resolveArticleSheetSpec } from './articleBookLayout';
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
    expect(html).toContain('zoom: 0.9708;');
    expect(html).toContain('top:-1157px;');
  });

  test('snaps true 96dpi sheet specs to exact zoom: 1 without subpixel rounding blur', () => {
    const sheetSpec = resolveArticleSheetSpec();
    const html = buildVectorPrintDocumentHtml({
      stageHtml: '<div data-article-paper="true">九十六DPI正文</div>',
      headStylesHtml: '',
      pageCount: 2,
      title: '九十六DPI谱文',
      spec: sheetSpec,
    });

    expect(html).toContain('zoom: 1;');
    expect(html).toContain(`width:${sheetSpec.pageWidth}px;height:${sheetSpec.pageHeight}px;`);
  });

  test('slices vertical writing mode using active 96dpi spec width and margins', () => {
    const sheetSpec = resolveArticleSheetSpec();
    const expectedProseW =
      sheetSpec.pageWidth - sheetSpec.marginLeft - sheetSpec.marginRight;
    const expectedTotalW =
      expectedProseW * 2 + sheetSpec.marginLeft + sheetSpec.marginRight;

    const html = buildVectorPrintDocumentHtml({
      stageHtml: '<div data-article-paper="true">竖排正文</div>',
      headStylesHtml: '',
      pageCount: 2,
      title: '竖排谱序',
      writingMode: 'vertical',
      spec: sheetSpec,
    });

    expect(html).toContain(
      `width:${expectedTotalW}px;height:${sheetSpec.pageHeight}px;right:-0px;`,
    );
    expect(html).toContain(
      `width:${expectedTotalW}px;height:${sheetSpec.pageHeight}px;right:-${expectedProseW}px;`,
    );
  });
});
