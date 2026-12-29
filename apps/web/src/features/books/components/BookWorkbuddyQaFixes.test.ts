import { describe, expect, it } from 'vitest';
import { listCanvasComponentSpecs } from '../domain/bookCanvasComponentRegistry';
import { extractFlipReaderToc } from '../domain/bookFlipReaderModel';

describe('WorkBuddy QA issues #650 & #652 pure domain checks', () => {
  it('#650 enforces ADR-0105 copy restraint in canvas component registry placeholders', () => {
    for (const spec of listCanvasComponentSpecs()) {
      expect(spec.placeholder ?? '').not.toMatch(/^(请输入|例如：|如：)/);
    }
  });

  it('#652 uses 扉页（反面） instead of 牌记 in extractFlipReaderToc', () => {
    const mockPages = [
      { id: 'p1', pageNo: 1, type: 'cover' },
      { id: 'p2', pageNo: 2, type: 'title_page' },
      { id: 'p3', pageNo: 3, type: 'copyright' },
    ];
    const toc = extractFlipReaderToc(
      mockPages as unknown as Parameters<typeof extractFlipReaderToc>[0],
    );
    expect(toc.some((item) => item.label === '牌记')).toBe(false);
    expect(toc.some((item) => item.label === '扉页（反面）')).toBe(true);
  });
});
