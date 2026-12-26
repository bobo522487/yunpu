import { describe, expect, it } from 'vitest';
import type { CompiledPage } from '../types';
import {
  buildFlipSpreads,
  buildSampleFlipSpreads,
  extractFlipReaderToc,
  findSpreadIndexForPage,
  resolveDirectionStep,
  resolvePageBanxinSide,
  resolveSingleBookPageReservedSide,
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
  it('follows physical book binding: cover -> [inside-cover, title] -> [copyright, toc] -> ... -> back_cover', () => {
    const spreads7 = buildFlipSpreads(7, true);
    expect(spreads7).toEqual([
      { indices: [0], isCover: true },
      { indices: [null, 1] },
      { indices: [2, 3] },
      { indices: [4, 5] },
      { indices: [6], isBackCover: true },
    ]);
    expect(findSpreadIndexForPage(spreads7, 0)).toBe(0);
    expect(findSpreadIndexForPage(spreads7, 1)).toBe(1);
    expect(findSpreadIndexForPage(spreads7, 2)).toBe(2);
    expect(findSpreadIndexForPage(spreads7, 3)).toBe(2);
    expect(findSpreadIndexForPage(spreads7, 6)).toBe(4);

    // 偶数页数时在封底前补封三衬页，保证扉页正面/背面绝不同屏并列
    const spreads6 = buildFlipSpreads(6, true);
    expect(spreads6).toEqual([
      { indices: [0], isCover: true },
      { indices: [null, 1] },
      { indices: [2, 3] },
      { indices: [4, null] },
      { indices: [5], isBackCover: true },
    ]);
  });

  it('orders facing pages according to right-open vs left-open binding', () => {
    // 翻开封面：封二衬页 + 扉页正面
    const titleSpread = { indices: [null, 1] };
    // 仿古右开：右侧为封二衬页，左侧为扉页正面
    expect(resolveSpreadVisualSlots(titleSpread, 'right')).toEqual({
      rightIndex: null,
      leftIndex: 1,
    });
    // 现代左开：左侧为封二衬页，右侧为扉页正面
    expect(resolveSpreadVisualSlots(titleSpread, 'left')).toEqual({
      leftIndex: null,
      rightIndex: 1,
    });

    // 翻过扉页：扉页背面（版权页 2）+ 目录（3）
    const copyrightSpread = { indices: [2, 3] };
    expect(resolveSpreadVisualSlots(copyrightSpread, 'right')).toEqual({
      rightIndex: 2,
      leftIndex: 3,
    });
    expect(resolveSpreadVisualSlots(copyrightSpread, 'left')).toEqual({
      leftIndex: 2,
      rightIndex: 3,
    });
  });

  it('pairs template samples for center flip-book preview', () => {
    expect(buildSampleFlipSpreads(6)).toEqual([
      { indices: [0, 1] },
      { indices: [2, 3] },
      { indices: [4, 5] },
    ]);
    expect(buildSampleFlipSpreads(1)).toEqual([{ indices: [0] }]);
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

  it('mirrors banxin side onto outer fore-edges for facing spreads', () => {
    // 7-page book: [0] | [null, 1] | [2, 3] | [4, 5] | [6]
    // 右开：索引 3 在左页(最左)、索引 4 在右页(最右)、索引 5 在左页(最左)
    expect(resolvePageBanxinSide(3, 7, 'right')).toBe('left');
    expect(resolvePageBanxinSide(4, 7, 'right')).toBe('right');
    expect(resolvePageBanxinSide(5, 7, 'right')).toBe('left');

    // 左开：索引 3 在右页(最右)、索引 4 在左页(最左)、索引 5 在右页(最右)
    expect(resolvePageBanxinSide(3, 7, 'left')).toBe('right');
    expect(resolvePageBanxinSide(4, 7, 'left')).toBe('left');
    expect(resolvePageBanxinSide(5, 7, 'left')).toBe('right');
  });

  it('keeps banxin side parity aligned when real cover_inside page is present (including dynamic pagination growth)', () => {
    const pages: CompiledPage[] = [
      makePage({ pageNo: 1, type: 'cover' }),
      makePage({ pageNo: 2, type: 'cover_inside' }),
      makePage({ pageNo: 3, type: 'title_page' }),
      makePage({ pageNo: 4, type: 'toc' }),
      makePage({ pageNo: 5, type: 'article' }),
      makePage({ pageNo: 6, type: 'lineage_tree' }),
      makePage({ pageNo: 7, type: 'back_cover_inside' }),
      makePage({ pageNo: 8, type: 'back_cover' }),
    ];
    // [0] | [1, 2] | [3, 4] | [5, 6] | [7]
    // 右开：索引 3(toc) 在右页(right)、索引 4(article) 在左页(left)、索引 5(tree) 在右页(right)
    expect(resolvePageBanxinSide(3, pages.length, 'right', pages)).toBe('right');
    expect(resolvePageBanxinSide(4, pages.length, 'right', pages)).toBe('left');
    expect(resolvePageBanxinSide(5, pages.length, 'right', pages)).toBe('right');

    // 动态分页扩容（totalPages > pages.length）仍保持真实封二奇偶一致
    expect(resolvePageBanxinSide(3, pages.length + 2, 'right', pages)).toBe('right');
    expect(resolvePageBanxinSide(4, pages.length + 2, 'right', pages)).toBe('left');

    // 左开：索引 3(toc) 在左页(left)、索引 4(article) 在右页(right)
    expect(resolvePageBanxinSide(3, pages.length, 'left', pages)).toBe('left');
    expect(resolvePageBanxinSide(4, pages.length, 'left', pages)).toBe('right');
  });
});

describe('resolveSingleBookPageReservedSide', () => {
  it('returns null outside spreadMode or for interior spreads', () => {
    expect(
      resolveSingleBookPageReservedSide({
        spreadMode: false,
        isCover: true,
        openDirection: 'left',
      }),
    ).toBeNull();
    expect(
      resolveSingleBookPageReservedSide({
        spreadMode: true,
        isCover: false,
        isBackCover: false,
        openDirection: 'right',
      }),
    ).toBeNull();
  });

  it('reserves opposite slot according to physical open direction', () => {
    expect(
      resolveSingleBookPageReservedSide({
        spreadMode: true,
        isCover: true,
        openDirection: 'left',
      }),
    ).toBe('left');
    expect(
      resolveSingleBookPageReservedSide({
        spreadMode: true,
        isBackCover: true,
        openDirection: 'left',
      }),
    ).toBe('right');
    expect(
      resolveSingleBookPageReservedSide({
        spreadMode: true,
        isCover: true,
        openDirection: 'right',
      }),
    ).toBe('right');
    expect(
      resolveSingleBookPageReservedSide({
        spreadMode: true,
        isBackCover: true,
        openDirection: 'right',
      }),
    ).toBe('left');
  });
});
