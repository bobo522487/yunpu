import { describe, expect, it } from 'vitest';
import type { CompiledPage, CompiledTocEntry } from '../types';
import {
  computePreLineageParityShift,
  finalizeCompiledBookPages,
} from './bookCompilerHelpers';
import { remapCompiledPageCrossRefs } from './bookPageNumbering';

function makeBasePage(
  partial: Partial<CompiledPage> & Pick<CompiledPage, 'pageNo' | 'type'>,
): CompiledPage {
  return {
    headerTitle: '清河张氏宗谱',
    eyebrowTitle: '',
    hallName: '百忍堂',
    title: '',
    ...partial,
  };
}

describe('book finalization pipeline (Candidate 05)', () => {
  it('remapCompiledPageCrossRefs remaps all cross-reference fields consistently and respects remapTocEntries', () => {
    const page = makeBasePage({
      pageNo: 10,
      type: 'lineage_tree',
      sectionCode: 'lineage',
      tocEntries: [{ title: '世系', sectionLabel: '世系', pageNo: 10, level: 1 }],
      indexRows: [
        {
          personId: 'p1',
          name: '张明',
          generation: 1,
          pageRef: 11,
        } as NonNullable<CompiledPage['indexRows']>[number],
      ],
      treePersons: [
        {
          id: 'p1',
          name: '张明',
          gen: 1,
          shixiPageRef: 12,
          continuationPageRef: 13,
          continuationFromPageRef: 9,
        } as NonNullable<CompiledPage['treePersons']>[number],
      ],
      lineageEntries: [
        {
          personId: 'p1',
          displayName: '张明',
          generation: 1,
          fatherPageRef: 10,
          childrenRefs: [{ id: 'p2', name: '张华', pageRef: 14 }],
        } as NonNullable<CompiledPage['lineageEntries']>[number],
      ],
    });

    const shift = (n: number) => (n >= 10 ? n + 3 : n);
    const withoutToc = remapCompiledPageCrossRefs(page, shift, { pageNo: 13 });
    expect(withoutToc.pageNo).toBe(13);
    expect(withoutToc.tocEntries?.[0]?.pageNo).toBe(10);
    expect(withoutToc.indexRows?.[0]?.pageRef).toBe(14);
    expect(withoutToc.treePersons?.[0]?.shixiPageRef).toBe(15);
    expect(withoutToc.treePersons?.[0]?.continuationPageRef).toBe(16);
    expect(withoutToc.treePersons?.[0]?.continuationFromPageRef).toBe(9);
    expect(withoutToc.lineageEntries?.[0]?.fatherPageRef).toBe(13);
    expect(withoutToc.lineageEntries?.[0]?.childrenRefs?.[0]?.pageRef).toBe(17);

    const withToc = remapCompiledPageCrossRefs(page, shift, {
      pageNo: 13,
      remapTocEntries: true,
    });
    expect(withToc.tocEntries?.[0]?.pageNo).toBe(13);
  });

  it('computePreLineageParityShift projects index + extra TOC pages accurately', () => {
    const res = computePreLineageParityShift({
      deferredIndexRowsCount: 25,
      hasLineageAnchor: true,
      tocEntriesCount: 10,
      prefaceTocEntriesCount: 0,
      tocCapacity: { firstPage: 8, continuationPage: 10 },
      indexRowsPerPage: 20,
    });
    // 25 rows / 20 per page = 2 index pages; 10 + 1 index TOC entry = 11 > 8 => 1 extra TOC page
    expect(res.projectedIdxPages).toBe(2);
    expect(res.projectedExtraTocPages).toBe(1);
    expect(res.preLineageParityShift).toBe(3);
  });

  it('finalizeCompiledBookPages runs index insertion, TOC expansion, duplex blank spacer, back pages, and startPageNo numbering in strict order', () => {
    const pages: CompiledPage[] = [
      makeBasePage({ pageNo: 1, type: 'cover', sectionCode: 'cover' }),
      makeBasePage({ pageNo: 2, type: 'toc', sectionCode: 'toc', title: '谱书总目', tocEntries: [] }),
      makeBasePage({ pageNo: 3, type: 'article', sectionCode: 'body', title: '序言' }),
      makeBasePage({
        pageNo: 4,
        type: 'lineage_tree',
        sectionCode: 'lineage',
        treePersons: [
          {
            id: 'p1',
            name: '张明',
            gen: 1,
            shixiPageRef: 5,
          } as NonNullable<CompiledPage['treePersons']>[number],
        ],
      }),
      makeBasePage({
        pageNo: 5,
        type: 'lineage_table',
        sectionCode: 'lineage',
        lineageEntries: [
          {
            personId: 'p1',
            displayName: '张明',
            generation: 1,
            fatherPageRef: 4,
          } as NonNullable<CompiledPage['lineageEntries']>[number],
        ],
      }),
    ];

    const tocEntries: CompiledTocEntry[] = [
      { title: '正文', sectionLabel: '正文', pageNo: 3, level: 1 },
      { title: '序言', sectionLabel: '正文', pageNo: 3, level: 2 },
      { title: '世系', sectionLabel: '世系', pageNo: 4, level: 1 },
    ];

    const backPages: CompiledPage[] = [
      makeBasePage({ pageNo: 1, type: 'back_cover_inside', sectionCode: 'back_cover' }),
      makeBasePage({ pageNo: 2, type: 'back_cover', sectionCode: 'back_cover' }),
    ];

    const result = finalizeCompiledBookPages({
      book: { bookName: '清河张氏宗谱', headerName: '清河张氏宗谱', hallName: '百忍堂' },
      pages,
      tocPageIndex: 1,
      tocEntries,
      prefaceTocEntries: [],
      tocCapacity: { firstPage: 2, continuationPage: 2 },
      deferredIndexRows: [
        {
          personId: 'p1',
          name: '张明',
          generation: 1,
          pageRef: 5,
        } as NonNullable<CompiledPage['indexRows']>[number],
      ],
      indexRowsPerPage: 20,
      lineageStartPageIndex: 3,
      lineageTocInsertIndex: 2,
      backPages,
      startPageNo: 10,
    });

    // Layout before backPages: cover(1), toc(2), toc(3), article(4), index(5), tree(6), table(7) => 7 (odd) => blank_spacer(8)
    // Back pages: back_cover_inside(9), back_cover(10)
    expect(result.map((p) => p.type)).toEqual([
      'cover',
      'toc',
      'toc',
      'article',
      'lineage_index',
      'lineage_tree',
      'lineage_table',
      'blank_spacer',
      'back_cover_inside',
      'back_cover',
    ]);

    // Interior numbered pages start at startPageNo=10: article=10, index=11, tree=12, table=13
    const articlePage = result.find((p) => p.type === 'article')!;
    const indexPage = result.find((p) => p.type === 'lineage_index')!;
    const treePage = result.find((p) => p.type === 'lineage_tree')!;
    const tablePage = result.find((p) => p.type === 'lineage_table')!;
    expect(articlePage.pageNo).toBe(10);
    expect(indexPage.pageNo).toBe(11);
    expect(treePage.pageNo).toBe(12);
    expect(tablePage.pageNo).toBe(13);

    // Cross-references point to final startPageNo-based interior numbers
    expect(indexPage.indexRows?.[0]?.pageRef).toBe(13);
    expect(treePage.treePersons?.[0]?.shixiPageRef).toBe(13);
    expect(tablePage.lineageEntries?.[0]?.fatherPageRef).toBe(12);

    // TOC entries across expanded TOC pages reflect final interior numbers
    const allTocEntries = result
      .filter((p) => p.type === 'toc')
      .flatMap((p) => p.tocEntries ?? []);
    expect(allTocEntries.find((e) => e.title === '正文')?.pageNo).toBe(10);
    expect(allTocEntries.find((e) => e.title === '索引')?.pageNo).toBe(11);
    expect(allTocEntries.find((e) => e.title === '世系')?.pageNo).toBe(12);
  });
});
