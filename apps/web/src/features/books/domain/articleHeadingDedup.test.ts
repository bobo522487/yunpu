import { describe, expect, it } from 'vitest';
import {
  normalizeBookArticleHtml,
  shouldSuppressArticlePageTitle,
} from './articleHeadingDedup';
import { splitHtmlIntoPages } from '../bookCompiler';
import {
  articleBlocksToHtml,
  htmlToArticleBlocks,
  splitArticleBlocksToFitCanvas,
} from './bookPdfGenerator';
import type { BookLayoutConfig } from '../types';

const MODERN_LAYOUT: BookLayoutConfig = {
  lineageStyle: 'modern_double',
  paperSize: 'a4_210x297',
  bindingStyle: 'hardcover',
  openDirection: 'left',
  headerStyle: 'style_1',
  borderStyle: 'double',
  fishtailStyle: 'black',
  density: 'standard',
  fontFamily: 'song',
  pageNumberStyle: 'arabic',
  showHallName: true,
  showHeaderName: true,
};

describe('articleHeadingDedup & non-truncating pagination (ADR-0113 / ADR-0114)', () => {
  it('suppresses page.title when content starts with <h1> even if wording differs', () => {
    expect(
      shouldSuppressArticlePageTitle(
        '序言',
        '<h1>清河张氏云岭支系谱序</h1><p>盖闻木发千枝，必有其本。</p>',
      ),
    ).toBe(true);
  });

  it('suppresses page.title when content starts with matching <h2>', () => {
    expect(
      shouldSuppressArticlePageTitle('凡例', '<h2>《凡例》</h2><p>一、本谱...</p>'),
    ).toBe(true);
    expect(
      shouldSuppressArticlePageTitle('序言', '<h2>第一章 缘起</h2><p>正文</p>'),
    ).toBe(false);
  });

  it('keeps page.title when content starts with a plain paragraph', () => {
    expect(
      shouldSuppressArticlePageTitle('序言', '<p>盖闻木发千枝，必有其本。</p>'),
    ).toBe(false);
  });

  it('preserves text-align center and right across HTML block parsing and serialization (ADR-0114)', () => {
    const html = [
      '<h1>凡例</h1>',
      '<p style="text-align: center">凡例副标题</p>',
      '<p>一、本谱以云岭张氏始迁祖文远公为始祖。</p>',
      '<p style="text-align: right">公元二〇二六年岁次丙午 孟冬之月</p>',
      '<p align="right">云岭张氏第十一代孙 某某 敬撰</p>',
    ].join('');

    const blocks = htmlToArticleBlocks(html);
    expect(blocks).toEqual([
      { kind: 'h1', text: '凡例' },
      { kind: 'p', text: '凡例副标题', align: 'center' },
      { kind: 'p', text: '一、本谱以云岭张氏始迁祖文远公为始祖。' },
      { kind: 'p', text: '公元二〇二六年岁次丙午 孟冬之月', align: 'right' },
      { kind: 'p', text: '云岭张氏第十一代孙 某某 敬撰', align: 'right' },
    ]);

    const serialized = articleBlocksToHtml(blocks);
    expect(serialized).toContain('style="text-align: center"');
    expect(serialized).toContain('style="text-align: right"');
    expect(htmlToArticleBlocks(serialized)).toEqual(blocks);
  });

  it('splits a single ultra-long paragraph across multiple pages without dropping text', () => {
    const sentence = '盖闻木发千枝必有其本，川流万派必溯其源。';
    const longText = sentence.repeat(120);
    const html = `<p>${longText}</p>`;
    const pages = splitHtmlIntoPages(html, {
      charsPerLine: 26,
      maxLinesPerPage: 12,
      firstPageReservedLines: 2,
    });
    expect(pages.length).toBeGreaterThan(2);
    expect(pages[1]).toContain('data-cont="1"');
    const reassembled = pages
      .map((chunk) =>
        htmlToArticleBlocks(chunk)
          .map((b) => ('text' in b ? b.text : ''))
          .join(''),
      )
      .join('');
    expect(reassembled).toBe(longText);
  });

  it('Canvas overflow paginator splits overflowing article blocks cleanly with zero loss', () => {
    const fakeCtx = {
      font: '',
      measureText: (str: string) => ({ width: Array.from(str).length * 22 }),
    } as unknown as CanvasRenderingContext2D;

    const paragraphs = Array.from({ length: 18 }, (_, i) => ({
      kind: 'p' as const,
      text: `第${i + 1}段：先世本居江南，明末避乱迁徙黔中云岭山下，垦荒立业以耕读传家。`,
    }));

    const chunks = splitArticleBlocksToFitCanvas(
      fakeCtx,
      { x: 100, y: 100, w: 600, h: 420 },
      '序言',
      '',
      paragraphs,
      false,
      MODERN_LAYOUT,
      5.5,
    );

    expect(chunks.length).toBeGreaterThan(1);
    const originalText = paragraphs.map((b) => ('text' in b ? b.text : '')).join('');
    const paginatedText = chunks
      .flat()
      .map((b) => ('text' in b ? b.text : ''))
      .join('');
    expect(paginatedText).toBe(originalText);

    // Round-trip HTML preserves data-cont="1" noIndent flag
    const contBlocks = chunks.flat().filter((b) => b.kind === 'p' && b.noIndent);
    if (contBlocks.length > 0) {
      const roundTripped = htmlToArticleBlocks(articleBlocksToHtml(contBlocks));
      expect(roundTripped[0].kind === 'p' && roundTripped[0].noIndent).toBe(true);
    }
  });

  it('normalizeBookArticleHtml strips inline line-height/font-size/font-family while preserving alignment and system tables', () => {
    const dirtyHtml = [
      '<p style="line-height: 1.15; text-align: center"><span style="font-size: 18px; font-family: SimHei; color: #333">重修谱序</span></p>',
      '<p style="line-height: 18px">正文第一段<span style="font-size: 16px">带字号</span>。</p>',
      '<p style="text-align: right; line-height: 1.2">公元二〇二六年</p>',
      '<table><tbody><tr><td><div style="font-size:18px;font-weight:700">寿</div></td></tr></tbody></table>',
    ].join('');

    const normalized = normalizeBookArticleHtml(dirtyHtml);
    expect(normalized).not.toContain('line-height');
    expect(normalized).not.toContain('font-family');
    expect(normalized).not.toContain('font-size: 18px');
    expect(normalized).not.toContain('font-size: 16px');
    // Preserves alignment, color, and system zibei table div styling
    expect(normalized).toContain('text-align: center');
    expect(normalized).toContain('text-align: right');
    expect(normalized).toContain('color: #333');
    expect(normalized).toContain('<div style="font-size:18px;font-weight:700">寿</div>');
  });
});
