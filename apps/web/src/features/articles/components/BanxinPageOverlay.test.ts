import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { DEFAULT_BOOK_LAYOUT } from '@yunpu/shared';
import { BanxinPageOverlay } from './BanxinPageOverlay';
import {
  resolveArticlePageFramePadding,
  resolveArticleSheetSpec,
} from '../domain/articleBookLayout';

describe('BanxinPageOverlay odd/even layout parity', () => {
  it('renders mirrored physical frame padding on odd and even pages for hardcover style_1', () => {
    const spec = resolveArticleSheetSpec({
      ...DEFAULT_BOOK_LAYOUT,
      bindingStyle: 'hardcover',
      paperSize: 'd16_210x285',
      headerStyle: 'style_1',
    });
    const html = renderToStaticMarkup(
      React.createElement(BanxinPageOverlay, {
        pageCount: 2,
        bookName: '桐梓毛台陈氏宗谱',
        volumeNo: '卷一',
        articleTitle: '序言',
        hallName: '聚兴堂',
        sheetSpec: spec,
      }),
    );

    const oddPad = resolveArticlePageFramePadding(spec, 'left');
    const evenPad = resolveArticlePageFramePadding(spec, 'right');

    expect(html).toContain('data-banxin-page="1"');
    expect(html).toContain('data-banxin-page="2"');
    expect(html).toContain(
      `padding:${oddPad.top}px ${oddPad.right}px ${oddPad.bottom}px ${oddPad.left}px`,
    );
    expect(html).toContain(
      `padding:${evenPad.top}px ${evenPad.right}px ${evenPad.bottom}px ${evenPad.left}px`,
    );
    expect(evenPad.left).toBe(oddPad.right);
    expect(evenPad.right).toBe(oddPad.left);
  });

  it('mirrors spine/fore-edge padding on even pages for style_3 borderless header', () => {
    const spec = resolveArticleSheetSpec({
      ...DEFAULT_BOOK_LAYOUT,
      bindingStyle: 'hardcover',
      paperSize: 'd16_210x285',
      headerStyle: 'style_3',
    });
    const html = renderToStaticMarkup(
      React.createElement(BanxinPageOverlay, {
        pageCount: 2,
        bookName: '桐梓毛台陈氏宗谱',
        volumeNo: '卷一',
        articleTitle: '序言',
        hallName: '聚兴堂',
        sheetSpec: spec,
      }),
    );

    const oddPad = resolveArticlePageFramePadding(spec, 'left');
    const evenPad = resolveArticlePageFramePadding(spec, 'right');

    expect(oddPad.left).not.toBe(evenPad.left);
    expect(html).toContain(
      `padding:${oddPad.top}px ${oddPad.right}px ${oddPad.bottom}px ${oddPad.left}px`,
    );
    expect(html).toContain(
      `padding:${evenPad.top}px ${evenPad.right}px ${evenPad.bottom}px ${evenPad.left}px`,
    );
  });

  it('pins all vertical editor overlays to odd-page Banxin side to avoid even-page text overlap (ADR-0185)', () => {
    const spec = resolveArticleSheetSpec({
      ...DEFAULT_BOOK_LAYOUT,
      bindingStyle: 'thread',
      paperSize: 'thread_185x290',
      headerStyle: 'style_1',
    });
    const html = renderToStaticMarkup(
      React.createElement(BanxinPageOverlay, {
        pageCount: 3,
        bookName: '桐梓毛台陈氏宗谱',
        volumeNo: '卷一',
        articleTitle: '凡例',
        hallName: '聚兴堂',
        writingMode: 'vertical',
        sheetSpec: spec,
      }),
    );

    expect(html).toContain('data-overlay-writing-mode="vertical"');
    expect(html).toContain('data-banxin-page="1" data-banxin-side="right"');
    expect(html).toContain('data-banxin-page="2" data-banxin-side="right"');
    expect(html).toContain('data-banxin-page="3" data-banxin-side="right"');
  });
});
