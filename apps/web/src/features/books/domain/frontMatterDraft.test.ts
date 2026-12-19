import { resolveFrontMatterPreviewGeometry } from '../components/FrontMatterTemplateSelectors';
import { describe, expect, it } from 'vitest';
import { buildInitialFrontMatterDraft } from './frontMatterDraft';

describe('frontMatterDraft', () => {
  it('defaults create-mode binding, direction, paper size, volume, and date', () => {
    const draft = buildInitialFrontMatterDraft('create', undefined, undefined, '2026-12-18');
    expect(draft.volumeNo).toBe('卷一');
    expect(draft.compilationDate).toBe('2026-12-18');
    expect(draft.openDirection).toBe(draft.bindingStyle === 'thread' ? 'right' : 'left');
  });

  it('sanitizes volumeNo and preserves edit-mode empty defaults', () => {
    const draft = buildInitialFrontMatterDraft('edit', {
      bookName: '毛台陈氏宗谱',
      volumeNo: '  卷一二三四五六七  ',
      bindingStyle: 'thread',
    });
    expect(draft.volumeNo).toBe('卷一二三四');
    expect(draft.compilationDate).toBe('');
    expect(draft.openDirection).toBe('right');
    expect(draft.paperSize).toBe('thread_185x290');
  });
});

describe('resolveFrontMatterPreviewGeometry', () => {
  it('uses a shared max-envelope scale so all 3 canonical paper sizes reflect real aspect ratio and relative size', () => {
    const stage = { width: 820, height: 640 };
    const thread = resolveFrontMatterPreviewGeometry('thread_185x290', stage);
    const d16 = resolveFrontMatterPreviewGeometry('d16_210x285', stage);
    const k16 = resolveFrontMatterPreviewGeometry('k16_185x260', stage);

    // Same px-per-mm scale across all 3 sizes
    expect(thread.scale).toBe(d16.scale);
    expect(d16.scale).toBe(k16.scale);

    // Real relative physical dimensions
    expect(d16.scaledWidth).toBeGreaterThan(thread.scaledWidth);
    expect(thread.scaledHeight).toBeGreaterThan(d16.scaledHeight);
    expect(d16.scaledWidth).toBeGreaterThan(k16.scaledWidth);
    expect(d16.scaledHeight).toBeGreaterThan(k16.scaledHeight);
    expect(thread.scaledWidth).toBe(k16.scaledWidth);
    expect(thread.scaledHeight).toBeGreaterThan(k16.scaledHeight);
  });
});
