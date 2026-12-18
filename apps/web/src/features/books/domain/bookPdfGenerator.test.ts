import { describe, expect, it } from 'vitest';
import {
  htmlToArticleBlocks,
  PDF_TYPOGRAPHY_PT,
  resolvePaperDimensionsMm,
  toChineseGenerationLabel,
} from './bookPdfGenerator';
import { buildPdfDocument, mmToPt } from './pdfBinaryWriter';

describe('pdfBinaryWriter & bookPdfGenerator helpers (ADR-0110)', () => {
  it('converts paper sizes to exact physical dimensions in mm and pt', () => {
    const k16 = resolvePaperDimensionsMm('k16_185x260');
    expect(k16).toEqual({ widthMm: 185, heightMm: 260 });
    expect(mmToPt(k16.widthMm)).toBeCloseTo(524.41, 1);
    expect(mmToPt(k16.heightMm)).toBeCloseTo(737.01, 1);

    const a4 = resolvePaperDimensionsMm('a4_210x297');
    expect(a4).toEqual({ widthMm: 210, heightMm: 297 });
    expect(mmToPt(a4.widthMm)).toBeCloseTo(595.28, 1);
    expect(mmToPt(a4.heightMm)).toBeCloseTo(841.89, 1);
  });

  it('builds a standards-compliant multi-page PDF 1.4 binary with xref and MediaBox', () => {
    const fakeJpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0xff, 0xd9]);
    const pdfBytes = buildPdfDocument(
      [
        {
          jpegBytes: fakeJpeg,
          pixelWidth: 1000,
          pixelHeight: 1400,
          widthPt: 524.41,
          heightPt: 737.01,
        },
        {
          jpegBytes: fakeJpeg,
          pixelWidth: 1000,
          pixelHeight: 1400,
          widthPt: 524.41,
          heightPt: 737.01,
        },
      ],
      { title: '毛台陈氏宗谱' },
    );

    const text = new TextDecoder('latin1').decode(pdfBytes);
    expect(text.startsWith('%PDF-1.4\n')).toBe(true);
    expect(text).toContain('/Type /Catalog /Pages 2 0 R');
    expect(text).toContain('/Kids [6 0 R 9 0 R] /Count 2');
    expect(text).toContain('/MediaBox [0 0 524.41 737.01]');
    expect(text).toContain('/Filter /DCTDecode');
    expect(text).toContain('xref\n0 10\n');
    expect(text.trimEnd().endsWith('%%EOF')).toBe(true);
  });

  it('formats Chinese generation labels cleanly', () => {
    expect(toChineseGenerationLabel(1)).toBe('一世');
    expect(toChineseGenerationLabel(10)).toBe('十世');
    expect(toChineseGenerationLabel(13)).toBe('十三世');
    expect(toChineseGenerationLabel(20)).toBe('二十世');
    expect(toChineseGenerationLabel(24)).toBe('二十四世');
  });

  it('writes valid PDF 1.4 /Outlines bookmarks when outlines are provided', () => {
    const fakeJpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0xff, 0xd9]);
    const pdfBytes = buildPdfDocument(
      [
        {
          jpegBytes: fakeJpeg,
          pixelWidth: 1000,
          pixelHeight: 1400,
          widthPt: 524.41,
          heightPt: 737.01,
        },
        {
          jpegBytes: fakeJpeg,
          pixelWidth: 1000,
          pixelHeight: 1400,
          widthPt: 524.41,
          heightPt: 737.01,
        },
      ],
      {
        title: '毛台陈氏宗谱',
        outlines: [
          { title: '封面', pageIndex: 0 },
          { title: '谱书总目', pageIndex: 1 },
        ],
      },
    );

    const text = new TextDecoder('latin1').decode(pdfBytes);
    expect(text).toContain('/Type /Catalog /Pages 2 0 R /Outlines 10 0 R');
    expect(text).toContain('/Type /Outlines /First 11 0 R /Last 12 0 R /Count 2');
    expect(text).toContain('/Dest [6 0 R /Fit]');
    expect(text).toContain('/Dest [9 0 R /Fit]');
    expect(text).toContain('xref\n0 13\n');
  });

  it('parses H1/H2/H3 and body paragraphs cleanly for PDF article rendering (ADR-0111 / ADR-0114)', () => {
    const blocks = htmlToArticleBlocks(
      '<h1>源流考</h1><p>陈氏自颍川迁黔。</p><h2>毛台支系</h2><h3>文祥五房</h3><p>世代耕读传家。</p>',
    );
    expect(blocks).toEqual([
      { kind: 'h1', text: '源流考' },
      { kind: 'p', text: '陈氏自颍川迁黔。' },
      { kind: 'h2', text: '毛台支系' },
      { kind: 'h3', text: '文祥五房' },
      { kind: 'p', text: '世代耕读传家。' },
    ]);
    expect(PDF_TYPOGRAPHY_PT.article).toMatchObject({
      pageTitle: 18,
      h1: 16,
      h2: 14.5,
      h3: 13.5,
      bodyCompact: 11.5,
      bodyStandard: 13.5,
      bodyLoose: 14.5,
      author: 11,
    });
    expect(PDF_TYPOGRAPHY_PT.toc).toEqual({ title: 18, volume: 12.5, item: 11 });
    expect(PDF_TYPOGRAPHY_PT.index).toEqual({ title: 18, cell: 10.5, cellMin: 9 });
    expect(PDF_TYPOGRAPHY_PT.diaoxian).toEqual({
      title: 18,
      genBadge: 11,
      nodeName: 12.5,
      nodeNameMin: 9.5,
    });
    expect(PDF_TYPOGRAPHY_PT.shixi).toEqual({
      modernGenHeader: 13,
      modernName: 14,
      modernBody: 12,
      classicalName: 13.5,
      classicalBio: 11.5,
      classicalBioMin: 9.5,
    });
  });
});
