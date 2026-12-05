import { describe, expect, it } from 'vitest';
import { DEFAULT_BOOK_LAYOUT, createEmptySections } from '../bookDefaults';
import {
  compileBookEdition,
  computeCatalogPageRanges,
} from '../bookCompiler';
import {
  buildPresetBookSections,
  isPlaceholderArticleNode,
} from './bookCatalogPresets';
import { auditBookArticles } from './bookArticleAudit';
import type { BookRecord } from '../types';

function makeBook(): BookRecord {
  return {
    id: 'book-preset-1',
    bookName: '文祥房宗谱',
    headerName: '文祥房宗谱',
    hallName: '颍川堂',
    volumeNo: '卷一',
    editor: '文祥房编委会',
    compilationDate: '2026-12-05',
    sections: createEmptySections(),
    layoutConfig: {
      ...DEFAULT_BOOK_LAYOUT,
      publishingMeta: {
        junwang: '颍川郡',
        editionRound: '第三届续修',
        publisher: '文祥房宗谱编纂委员会',
        archiveCode: 'WX-2026-01',
      },
    },
    updatedAt: '2026-12-05T00:00:00Z',
  };
}

describe('P0+P1 谱书标准目录骨架、占位槽与活数据块编译', () => {
  it('套用欧式全谱体例保留已有谱系节点，占位槽不触发已删告警', () => {
    const base = makeBook();
    base.sections.lineage.items = [
      {
        id: 'lin-keep',
        nodeType: 'lineage',
        chartId: 'c1',
        chartName: '主支谱系',
        startMemberId: 'p1',
        startMemberName: '陈文祥',
        descendantScope: 'all',
        totalTitle: '文祥房总谱',
        eyebrowTitle: '文祥公支',
        indexConfig: { enabled: true, inToc: true, tocTitle: '检索表' },
        diaoxianConfig: { enabled: true, inToc: true, tocTitle: '吊线图' },
        shixiConfig: { enabled: true, inToc: true, tocTitle: '谱系表' },
      },
    ];

    const sections = buildPresetBookSections('ou_full', base.sections);
    expect(sections.lineage.items).toHaveLength(1);
    expect(sections.lineage.items[0].id).toBe('lin-keep');
    expect(sections.body.items.filter((n) => n.nodeType === 'chapter')).toHaveLength(4);

    const prefacePlaceholders = sections.preface.items.filter(
      (n) => n.nodeType === 'article' && isPlaceholderArticleNode(n),
    );
    expect(prefacePlaceholders.length).toBeGreaterThan(0);

    // 未关联占位槽不应被审计为 missing
    const issues = auditBookArticles('proj-1', { ...base, sections }, {});
    expect(issues).toHaveLength(0);
  });

  it('编译器跳过空占位槽，自动渲染字辈/扉页/付印活数据块并计算节点页码区间', () => {
    const base = makeBook();
    const sections = buildPresetBookSections('ou_full', base.sections);
    const book: BookRecord = { ...base, sections };

    const edition = compileBookEdition({
      projectId: 'proj-1',
      book,
      articlesByKey: {},
      lineageTree: [],
      personsByChart: {},
      graphIndexByChart: {},
      generationWords: ['文', '明', '启', '世', '泽', '德', '厚', '传', '家', '邦'],
    });

    const htmlAll = edition.pages.map((p) => p.contentHtml ?? '').join('\n');
    expect(htmlAll).toContain('颍川郡');
    expect(htmlAll).toContain('第三届续修');
    expect(htmlAll).toContain('WX-2026-01');
    expect(htmlAll).toContain('本族字辈全文共');
    expect(htmlAll).toContain('第 1 世');

    // 扉页与付印默认不进总目，字辈谱默认进总目
    const tocPage = edition.pages.find((p) => p.type === 'toc');
    const tocTitles = (tocPage?.tocEntries ?? []).map((e) => e.title);
    expect(tocTitles).toContain('字辈来源与字辈谱');
    expect(tocTitles).not.toContain('扉页与编委');
    expect(tocTitles).not.toContain('付印事项登记');

    // 计算节点与章的实时页码区间
    const ranges = computeCatalogPageRanges(edition.pages, sections);
    const originChapter = sections.body.items[0];
    expect(originChapter.nodeType).toBe('chapter');
    expect(ranges[originChapter.id]).toBeDefined();
    expect(ranges[originChapter.id].start).toBeGreaterThan(2);
  });
});
