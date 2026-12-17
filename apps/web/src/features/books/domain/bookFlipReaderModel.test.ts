import { describe, expect, it } from 'vitest';
import type { CompiledPage } from '../types';
import {
  buildFlipSpreads,
  extractFlipReaderToc,
  findSpreadIndexForPage,
  resolveDirectionStep,
  resolveSpreadVisualSlots,
} from './bookFlipReaderModel';

function makePage(
  partial: Partial<CompiledPage> & Pick<CompiledPage, 'pageNo' | 'type'>,
): CompiledPage {
  return {
    sectionCode: 'body',
    headerTitle: '',
    eyebrowTitle: '',
    hallName: '',
    ...partial,
  };
}

describe('bookFlipReaderModel', () => {
  it('keeps cover single and pairs inside pages in spread mode', () => {
    const spreads = buildFlipSpreads(6, true);
    expect(spreads).toEqual([
      { indices: [0], isCover: true },
      { indices: [1, 2] },
      { indices: [3, 4] },
      { indices: [5], isBackCover: true },
    ]);
    expect(findSpreadIndexForPage(spreads, 0)).toBe(0);
    expect(findSpreadIndexForPage(spreads, 2)).toBe(1);
    expect(findSpreadIndexForPage(spreads, 5)).toBe(3);
  });

  it('orders facing pages according to right-open vs left-open binding', () => {
    const spread = { indices: [1, 2] };
    // 仿古右开：右页放较早页（1），左页放较后页（2）
    expect(resolveSpreadVisualSlots(spread, 'right')).toEqual({
      rightIndex: 1,
      leftIndex: 2,
    });
    // 现代左开：左页放较早页（1），右页放较后页（2）
    expect(resolveSpreadVisualSlots(spread, 'left')).toEqual({
      leftIndex: 1,
      rightIndex: 2,
    });
  });

  it('maps left/right navigation arrows respecting right-open vs left-open direction', () => {
    expect(resolveDirectionStep('left', 'right')).toBe(1);
    expect(resolveDirectionStep('right', 'right')).toBe(-1);
    expect(resolveDirectionStep('right', 'left')).toBe(1);
    expect(resolveDirectionStep('left', 'left')).toBe(-1);
  });

  it('extracts deduplicated TOC items from compiled pages', () => {
    const pages: CompiledPage[] = [
      makePage({ pageNo: 1, type: 'cover', title: '封面' }),
      makePage({ pageNo: 2, type: 'title_page', title: '扉页' }),
      makePage({ pageNo: 3, type: 'toc', title: '目录' }),
      makePage({
        pageNo: 4,
        type: 'article',
        sectionCode: 'preface',
        chapterTitle: '修谱序',
      }),
      makePage({
        pageNo: 5,
        type: 'article',
        sectionCode: 'preface',
        chapterTitle: '修谱序',
      }),
      makePage({
        pageNo: 6,
        type: 'lineage_table',
        sectionCode: 'lineage',
        chapterTitle: '世系表',
      }),
      makePage({ pageNo: 7, type: 'back_cover', title: '封底' }),
    ];
    const toc = extractFlipReaderToc(pages);
    expect(toc.map((t) => [t.label, t.pageIndex])).toEqual([
      ['封面', 0],
      ['扉页', 1],
      ['目录', 2],
      ['修谱序', 3],
      ['世系表', 5],
      ['封底', 6],
    ]);
  });
});
