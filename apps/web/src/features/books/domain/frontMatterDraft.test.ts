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
