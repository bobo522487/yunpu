// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import {
  createEmptyBookSections,
  DEFAULT_BOOK_LAYOUT,
  type PersonDto,
} from '@yunpu/shared';
import type { TreeItem } from '../../../components/common/Tree/types';
import { makeArticleStorageKey } from '../../articles/articleData';
import type { ArticleDocument } from '../../articles/types';
import {
  buildLineageGraphIndex,
  type IndexRelation,
  type LineageGraphIndex,
} from '../../lineage/domain/lineageGraphIndex';
import {
  compileBookEdition,
  computeCatalogPageRanges,
} from '../bookCompiler';
import type { BookRecord, CatalogLineageNode } from '../types';
import {
  buildFlipSpreads,
  resolveSpreadVisualSlots,
} from './bookFlipReaderModel';
import {
  classifyBookFixedParts,
  computeLineageSubSegmentRanges,
} from './bookStructureBlueprint';

const PROJECT_ID = '00000000-0000-4000-8000-000000000001';
const ISO = '2026-01-01T00:00:00.000Z';

function makePerson(id: string, lineageId: string, givenName: string): PersonDto {
  return {
    id,
    projectId: PROJECT_ID,
    lineageId,
    surname: '陈',
    givenName,
    displayName: `陈${givenName}`,
    sex: 'male',
    isLiving: false,
    privacy: 'family',
    biography: `${givenName}，勤勉持家。`,
    biographySource: null,
    avatarKey: null,
    version: 1,
    createdAt: ISO,
    updatedAt: ISO,
    names: [],
    events: [],
  } as unknown as PersonDto;
}

function makeRel(
  id: string,
  fromPersonId: string,
  toPersonId: string,
): IndexRelation {
  return {
    id,
    fromPersonId,
    toPersonId,
    kind: 'biological_parent',
    isPrimary: true,
    fromRoleLabel: '父',
    toRoleLabel: null,
    sortOrder: 0,
  };
}

describe('compileBookEdition unified book-level index (ADR-0186)', () => {
  it('places a single book-level 索引 section between 正文 and 世系, includes level-1 索引 in TOC, and keeps cross-lineage pageRef accurate', () => {
    const chart1 = 'chart-1';
    const chart2 = 'chart-2';

    const p1Root = makePerson('p1-root', chart1, '文祥');
    const p1Son = makePerson('p1-son', chart1, '长房');
    const p2Root = makePerson('p2-root', chart2, '文瑞');
    const p2Son = makePerson('p2-son', chart2, '次房');

    const personsByChart: Record<string, PersonDto[]> = {
      [`${PROJECT_ID}::${chart1}`]: [p1Root, p1Son],
      [`${PROJECT_ID}::${chart2}`]: [p2Root, p2Son],
    };

    const graphIndexByChart: Record<string, LineageGraphIndex> = {
      [`${PROJECT_ID}::${chart1}`]: buildLineageGraphIndex({
        persons: [p1Root, p1Son],
        relations: [makeRel('r1', p1Root.id, p1Son.id)],
      }),
      [`${PROJECT_ID}::${chart2}`]: buildLineageGraphIndex({
        persons: [p2Root, p2Son],
        relations: [makeRel('r2', p2Root.id, p2Son.id)],
      }),
    };

    const lineageTree: TreeItem[] = [
      { id: chart1, title: '文祥公支', type: 'item' } as unknown as TreeItem,
      { id: chart2, title: '文瑞公支', type: 'item' } as unknown as TreeItem,
    ];

    const sections = createEmptyBookSections();
    const bodyVol = sections.body;
    const lineageVol = sections.lineage;
    const appendixVol = sections.appendix;

    bodyVol.items.push({
      id: 'node-body-art',
      nodeType: 'article',
      sourceArticleId: 'art-body',
      sourceTitle: '源流考',
      displayTitle: '源流考',
    });

    const linNode1: CatalogLineageNode = {
      id: 'node-lin-1',
      nodeType: 'lineage',
      totalTitle: '文祥公支世系',
      eyebrowTitle: '文祥公支',
      chartId: chart1,
      chartName: '文祥公支',
      startMemberId: p1Root.id,
      startMemberName: '文祥',
      descendantScope: 'all',
      indexConfig: { enabled: true, inToc: true, tocTitle: '族丁检索表' },
      diaoxianConfig: { enabled: true, inToc: true, tocTitle: '世系图' },
      shixiConfig: { enabled: true, inToc: true, tocTitle: '世系表' },
    };

    const linNode2: CatalogLineageNode = {
      id: 'node-lin-2',
      nodeType: 'lineage',
      totalTitle: '文瑞公支世系',
      eyebrowTitle: '文瑞公支',
      chartId: chart2,
      chartName: '文瑞公支',
      startMemberId: p2Root.id,
      startMemberName: '文瑞',
      descendantScope: 'all',
      indexConfig: { enabled: false, inToc: true, tocTitle: '族丁检索表' },
      diaoxianConfig: { enabled: true, inToc: true, tocTitle: '世系图' },
      shixiConfig: { enabled: true, inToc: true, tocTitle: '世系表' },
    };

    lineageVol.items.push(linNode1, linNode2);

    appendixVol.items.push({
      id: 'node-app-art',
      nodeType: 'article',
      sourceArticleId: 'art-app',
      sourceTitle: '编后记',
      displayTitle: '编后记',
    });

    const articlesByKey: Record<string, ArticleDocument> = {
      [makeArticleStorageKey(PROJECT_ID, 'art-body')]: {
        id: 'art-body',
        title: '源流考',
        contentJson: {
          type: 'doc',
          content: [
            { type: 'paragraph', content: [{ type: 'text', text: '清河陈氏源流。' }] },
          ],
        },
        wordCount: 7,
        updatedAt: ISO,
      } as unknown as ArticleDocument,
      [makeArticleStorageKey(PROJECT_ID, 'art-app')]: {
        id: 'art-app',
        title: '编后记',
        contentJson: {
          type: 'doc',
          content: [
            { type: 'paragraph', content: [{ type: 'text', text: '续修后记。' }] },
          ],
        },
        wordCount: 5,
        updatedAt: ISO,
      } as unknown as ArticleDocument,
    };

    const book: BookRecord = {
      id: 'book-1',
      projectId: PROJECT_ID,
      bookName: '毛台陈氏宗谱',
      headerName: '毛台陈氏宗谱',
      hallName: '颍川堂',
      volumeNo: '卷一',
      editor: '陈主编',
      compilationDate: '2026',
      sections,
      layoutConfig: {
        ...DEFAULT_BOOK_LAYOUT,
        showIndexTable: true,
        showDiaoxian: true,
        showShixi: true,
        startPageNo: 1,
      },
      createdAt: ISO,
      updatedAt: ISO,
    } as unknown as BookRecord;

    const edition = compileBookEdition({
      projectId: PROJECT_ID,
      book,
      articlesByKey,
      lineageTree,
      personsByChart,
      graphIndexByChart,
      projectSurname: '陈',
      resolvedHall: '颍川堂',
    });

    const pages = edition.pages;
    const bodyIdx = pages.findIndex((p) => p.sourceNodeId === 'node-body-art');
    const firstIndexIdx = pages.findIndex((p) => p.type === 'lineage_index');
    const lastIndexIdx = pages.map((p) => p.type).lastIndexOf('lineage_index');
    const firstLineageIdx = pages.findIndex(
      (p) => p.type === 'lineage_tree' || p.type === 'lineage_table',
    );
    const appendixIdx = pages.findIndex((p) => p.sourceNodeId === 'node-app-art');

    // Canonical order: 正文 → 索引 → 世系 → 附录
    expect(bodyIdx).toBeGreaterThan(-1);
    expect(firstIndexIdx).toBeGreaterThan(bodyIdx);
    expect(firstLineageIdx).toBeGreaterThan(lastIndexIdx);
    expect(appendixIdx).toBeGreaterThan(firstLineageIdx);

    // Unified index has no per-lineage sourceNodeId and aggregates members from BOTH lineages
    const indexPages = pages.filter((p) => p.type === 'lineage_index');
    expect(indexPages.length).toBeGreaterThan(0);
    for (const ip of indexPages) {
      expect(ip.sourceNodeId).toBeUndefined();
    }
    const allIndexRows = indexPages.flatMap((p) => p.indexRows ?? []);
    expect(allIndexRows.map((r) => r.name)).toEqual(
      expect.arrayContaining(['文祥', '长房', '文瑞', '次房']),
    );
    // Unified index page title & banxinTitle are canonically '检索表' (ADR-0188)
    for (const ip of indexPages) {
      expect(ip.title).toBe('检索表');
      expect(ip.banxinTitle).toBe('检索表');
    }

    // Verify each index row's pageRef points to the actual lineage_table printed pageNo containing that person
    for (const row of allIndexRows) {
      const targetTablePage = pages.find(
        (p) =>
          p.type === 'lineage_table' &&
          p.pageNo === row.pageRef &&
          p.lineageEntries?.some((e) => e.name === row.name),
      );
      expect(targetTablePage).toBeDefined();
    }

    // Verify TOC contains a level-1 '索引' entry pointing to the unified index printed pageNo
    const tocEntries = pages
      .filter((p) => p.type === 'toc')
      .flatMap((p) => p.tocEntries ?? []);
    const indexToc = tocEntries.find(
      (e) => e.level === 1 && e.title === '索引',
    );
    expect(indexToc).toBeDefined();
    expect(indexToc?.pageNo).toBe(indexPages[0]!.pageNo);

    // Verify fixed parts & sub-segment ranges
    const fixedParts = classifyBookFixedParts(pages);
    expect(fixedParts.indexInfo?.printedRange?.start).toBe(indexPages[0]!.pageNo);

    const catalogRanges = computeCatalogPageRanges(pages, sections);
    expect(catalogRanges['node-lin-1']!.start).toBeGreaterThan(
      indexPages[indexPages.length - 1]!.pageNo,
    );

    const subRanges = computeLineageSubSegmentRanges(pages);
    expect(subRanges['node-lin-1']?.tree).toBeDefined();
    expect(subRanges['node-lin-1']?.table).toBeDefined();
    expect(subRanges['node-lin-2']?.tree).toBeDefined();
    expect(subRanges['node-lin-2']?.table).toBeDefined();
  });

  it('keeps right-page-only tier plaques on same-generation thread-bound spreads even after inserting an odd number of unified index pages (ADR-0186 Rev 2026-12-25)', () => {
    const chart1 = 'chart-wide';
    const rootP = makePerson('w-root', chart1, '始祖');
    const persons: PersonDto[] = [rootP];
    const relations: IndexRelation[] = [];
    // Create 16 children so Euler vertical lineage tree splits across 2 pages in gens 1..2
    // while total members (17) fits in exactly 1 unified index page (odd parity shift!).
    for (let i = 1; i <= 16; i += 1) {
      const child = makePerson(`w-c${i}`, chart1, `房${i}`);
      persons.push(child);
      relations.push(makeRel(`w-r${i}`, rootP.id, child.id));
    }

    const sections = createEmptyBookSections();
    // 1 body article page + 1 unified index page ensures tree page 0 lands at odd index 7
    // (right page of spread [7, 8]) and tree page 1 lands at even index 8 (left page of [7, 8]).
    sections.body.items.push({
      id: 'node-wide-body',
      nodeType: 'article',
      sourceArticleId: 'art-wide-body',
      sourceTitle: '源流考',
      displayTitle: '源流考',
    });
    sections.lineage.items.push({
      id: 'node-lin-wide',
      nodeType: 'lineage',
      totalTitle: '陈氏总世系',
      eyebrowTitle: '陈氏总世系',
      chartId: chart1,
      chartName: '陈氏总世系',
      startMemberId: rootP.id,
      startMemberName: '始祖',
      descendantScope: 'all',
      indexConfig: { enabled: true, inToc: true, tocTitle: '族丁检索表' },
      diaoxianConfig: { enabled: true, inToc: true, tocTitle: '世系图' },
      shixiConfig: { enabled: true, inToc: true, tocTitle: '世系表' },
    });

    const book: BookRecord = {
      id: 'book-wide',
      projectId: PROJECT_ID,
      bookName: '毛台陈氏宗谱',
      headerName: '毛台陈氏宗谱',
      hallName: '颍川堂',
      volumeNo: '卷一',
      editor: '陈主编',
      compilationDate: '2026',
      sections,
      layoutConfig: {
        ...DEFAULT_BOOK_LAYOUT,
        bindingStyle: 'thread',
        openDirection: 'right',
        lineageStyle: 'ou_classic',
        showIndexTable: true,
        showDiaoxian: true,
        showShixi: true,
        startPageNo: 1,
      },
      createdAt: ISO,
      updatedAt: ISO,
    } as unknown as BookRecord;

    const edition = compileBookEdition({
      projectId: PROJECT_ID,
      book,
      articlesByKey: {
        [makeArticleStorageKey(PROJECT_ID, 'art-wide-body')]: {
          id: 'art-wide-body',
          title: '源流考',
          contentJson: {
            type: 'doc',
            content: [
              { type: 'paragraph', content: [{ type: 'text', text: '清河陈氏源流。' }] },
            ],
          },
          wordCount: 7,
          updatedAt: ISO,
        } as unknown as ArticleDocument,
      },
      lineageTree: [{ id: chart1, title: '陈氏总世系', type: 'item' } as unknown as TreeItem],
      personsByChart: { [`${PROJECT_ID}::${chart1}`]: persons },
      graphIndexByChart: {
        [`${PROJECT_ID}::${chart1}`]: buildLineageGraphIndex({ persons, relations }),
      },
      projectSurname: '陈',
      resolvedHall: '颍川堂',
    });

    const pages = edition.pages;
    const indexPages = pages.filter((p) => p.type === 'lineage_index');
    expect(indexPages.length % 2).toBe(1); // confirm odd index page insertion occurred

    const treePages = pages.filter((p) => p.type === 'lineage_tree');
    expect(treePages.length).toBeGreaterThanOrEqual(2);

    const spreads = buildFlipSpreads(pages.length, true, pages);
    let checkedSameGenTreeSpread = false;
    for (const spread of spreads) {
      if (spread.indices.length !== 2) continue;
      const slots = resolveSpreadVisualSlots(spread, 'right');
      const rightPage =
        typeof slots.rightIndex === 'number' ? pages[slots.rightIndex] : undefined;
      const leftPage =
        typeof slots.leftIndex === 'number' ? pages[slots.leftIndex] : undefined;
      if (!rightPage || !leftPage) continue;

      if (
        rightPage.type === 'lineage_tree' &&
        leftPage.type === 'lineage_tree' &&
        (rightPage.treeGenerations ?? []).join(',') ===
          (leftPage.treeGenerations ?? []).join(',')
      ) {
        checkedSameGenTreeSpread = true;
        // Thread-bound right-opening: ONLY the right page shows tier plaques; left page omits them
        expect(rightPage.showTierPlaques).toBe(true);
        expect(leftPage.showTierPlaques).toBe(false);
      }

      if (
        rightPage.type === 'lineage_table' &&
        leftPage.type === 'lineage_table' &&
        rightPage.eulerGridPage &&
        leftPage.eulerGridPage &&
        rightPage.eulerGridPage.tiers.map((t) => t.generation).join(',') ===
          leftPage.eulerGridPage.tiers.map((t) => t.generation).join(',')
      ) {
        expect(rightPage.eulerGridPage.showTierPlaques).toBe(true);
        expect(leftPage.eulerGridPage.showTierPlaques).toBe(false);
      }
    }
    expect(checkedSameGenTreeSpread).toBe(true);
  });

  it('always emits canonical 世系图 and 世系表 TOC entries and page titles regardless of legacy tocTitle values', () => {
    const chart1 = 'chart-canonical-titles';
    const persons = [
      makePerson('p1', '陈箕', 1, 'M'),
      makePerson('p2', '陈文', 2, 'M', 'p1'),
    ];
    const relations = [makeParentChild('p1', 'p2')];
    const lineageNode: CatalogLineageNode = {
      id: 'lin-canonical',
      nodeType: 'lineage',
      chartId: chart1,
      totalTitle: '桐梓毛台箕公',
      eyebrowTitle: '桐梓毛台箕公',
      startMemberId: 'p1',
      startMemberName: '陈箕',
      indexConfig: { enabled: true, inToc: true, tocTitle: '旧族丁检索表' },
      diaoxianConfig: { enabled: true, inToc: true, tocTitle: '旧吊线图' },
      shixiConfig: { enabled: true, inToc: true, tocTitle: '旧世系录' },
    };
    const book: BookRecord = {
      id: 'book-canonical-titles',
      projectId: PROJECT_ID,
      bookName: '陈氏宗谱',
      volumeNo: '全一卷',
      hallName: '聚兴堂',
      editor: '陈氏编委会',
      compilationDate: '2026',
      sections: [
        {
          id: 'sec-lineage',
          code: 'lineage',
          title: '世系',
          volumeNo: '全一卷',
          items: [lineageNode],
        },
      ],
      layoutConfig: {
        ...DEFAULT_BOOK_LAYOUT,
        lineageStyle: 'modern_double',
        showDiaoxian: true,
        showShixi: true,
      },
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
    };

    const edition = compileBookEdition({
      projectId: PROJECT_ID,
      book,
      articlesByKey: {},
      lineageTree: [{ id: chart1, title: '桐梓毛台箕公', type: 'item' } as unknown as TreeItem],
      personsByChart: { [`${PROJECT_ID}::${chart1}`]: persons },
      graphIndexByChart: {
        [`${PROJECT_ID}::${chart1}`]: buildLineageGraphIndex({ persons, relations }),
      },
      projectSurname: '陈',
      resolvedHall: '聚兴堂',
    });

    const tocEntries = edition.pages
      .filter((p) => p.type === 'toc')
      .flatMap((p) => p.tocEntries ?? []);
    expect(tocEntries.some((e) => e.title === '桐梓毛台箕公 · 世系图')).toBe(true);
    expect(tocEntries.some((e) => e.title === '桐梓毛台箕公 · 世系表')).toBe(true);
    expect(tocEntries.some((e) => e.title.includes('旧吊线图'))).toBe(false);
    expect(tocEntries.some((e) => e.title.includes('旧世系录'))).toBe(false);

    const firstTree = edition.pages.find((p) => p.type === 'lineage_tree');
    const firstTable = edition.pages.find((p) => p.type === 'lineage_table');
    expect(firstTree?.title).toBe('桐梓毛台箕公 · 世系图');
    expect(firstTable?.title).toBe('桐梓毛台箕公 · 世系表');
  });
});
