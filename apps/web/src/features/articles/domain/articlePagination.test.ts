import { describe, expect, it } from 'vitest';
import type { JSONContent } from '@tiptap/core';
import {
  computeArticlePages,
  extractArticleAssetIds,
  mergeAssetLibraryWithDoc,
} from './articlePagination';

describe('articlePagination', () => {
  it('returns a single empty page for empty documents', () => {
    const pages = computeArticlePages({ type: 'doc', content: [] });
    expect(pages).toHaveLength(1);
    expect(pages[0]).toMatchObject({
      pageNumber: 1,
      startBlockIndex: 0,
      startsWithExplicitBreak: false,
      charCount: 0,
      imageCount: 0,
    });
  });

  it('splits pages cleanly on explicit pageBreak nodes', () => {
    const doc: JSONContent = {
      type: 'doc',
      content: [
        {
          type: 'heading',
          attrs: { level: 1 },
          content: [{ type: 'text', text: '重修谱序' }],
        },
        {
          type: 'paragraph',
          content: [{ type: 'text', text: '第一页正文内容。' }],
        },
        { type: 'pageBreak' },
        {
          type: 'paragraph',
          content: [{ type: 'text', text: '第二页正文内容。' }],
        },
      ],
    };

    const pages = computeArticlePages(doc);
    expect(pages).toHaveLength(2);
    expect(pages[0].pageNumber).toBe(1);
    expect(pages[0].startsWithExplicitBreak).toBe(false);
    expect(pages[0].previewLines).toEqual(['重修谱序', '第一页正文内容。']);
    expect(pages[1].pageNumber).toBe(2);
    expect(pages[1].startsWithExplicitBreak).toBe(true);
    expect(pages[1].startBlockIndex).toBe(3);
    expect(pages[1].previewLines).toEqual(['第二页正文内容。']);
  });

  it('auto-paginates long flowing content without explicit page breaks', () => {
    const longParagraph = '清河张氏世系源流考。'.repeat(60); // 600 chars
    const doc: JSONContent = {
      type: 'doc',
      content: [
        { type: 'paragraph', content: [{ type: 'text', text: longParagraph }] },
        { type: 'paragraph', content: [{ type: 'text', text: longParagraph }] },
      ],
    };

    const pages = computeArticlePages(doc, 900);
    expect(pages).toHaveLength(2);
    expect(pages[0].startsWithExplicitBreak).toBe(false);
    expect(pages[1].startsWithExplicitBreak).toBe(false);
    expect(pages[1].startBlockIndex).toBe(1);
  });

  it('extracts deduplicated figureImage assetIds and merges with stored library', () => {
    const doc: JSONContent = {
      type: 'doc',
      content: [
        {
          type: 'figureImage',
          attrs: { assetId: 'asset-1', caption: '宗祠大门' },
        },
        {
          type: 'figureImage',
          attrs: { assetId: 'asset-2', caption: '旧谱影印' },
        },
        {
          type: 'figureImage',
          attrs: { assetId: 'asset-1', caption: '重复引用' },
        },
      ],
    };

    const ids = extractArticleAssetIds(doc);
    expect(ids).toEqual(['asset-1', 'asset-2']);

    const merged = mergeAssetLibraryWithDoc(
      [{ assetId: 'asset-1', name: '宗祠正门', uploadedAt: '2026-12-03' }],
      ids,
    );
    expect(merged).toHaveLength(2);
    expect(merged[0].name).toBe('宗祠正门');
    expect(merged[1]).toMatchObject({ assetId: 'asset-2', name: '谱文插图' });
  });
});

describe('planMeasuredPages (ADR-0060 SSOT block-level pagination)', () => {
  it('pushes overflowing blocks cleanly to the next page without slicing text', async () => {
    const { planMeasuredPages } = await import('./articlePagination');
    const plan = planMeasuredPages(
      [
        { index: 0, pos: 0, type: 'paragraph', sizePx: 400 },
        { index: 1, pos: 20, type: 'paragraph', sizePx: 300 },
        { index: 2, pos: 40, type: 'paragraph', sizePx: 250 },
      ],
      768,
      860,
    );

    expect(plan.slices).toEqual([
      {
        pageNumber: 1,
        startBlockIndex: 0,
        endBlockIndex: 2,
        startsWithExplicitBreak: false,
      },
      {
        pageNumber: 2,
        startBlockIndex: 2,
        endBlockIndex: 3,
        startsWithExplicitBreak: false,
      },
    ]);
    expect(plan.spacers).toEqual([
      {
        beforePos: 40,
        endedPageNumber: 1,
        nextPageNumber: 2,
        remainingPx: 68,
      },
    ]);
  });

  it('respects explicit pageBreak nodes cleanly without emitting duplicate spacers', async () => {
    const { planMeasuredPages } = await import('./articlePagination');
    const plan = planMeasuredPages(
      [
        { index: 0, pos: 0, type: 'paragraph', sizePx: 200 },
        { index: 1, pos: 15, type: 'pageBreak', sizePx: 20 },
        { index: 2, pos: 16, type: 'paragraph', sizePx: 200 },
      ],
      768,
      860,
    );

    expect(plan.slices).toHaveLength(2);
    expect(plan.slices[0]).toMatchObject({
      pageNumber: 1,
      startBlockIndex: 0,
      endBlockIndex: 1,
    });
    expect(plan.slices[1]).toMatchObject({
      pageNumber: 2,
      startBlockIndex: 2,
      endBlockIndex: 3,
      startsWithExplicitBreak: true,
    });
    expect(plan.spacers).toHaveLength(0);
  });
});
