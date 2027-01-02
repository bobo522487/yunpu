import { describe, expect, it } from 'vitest';
import type { TreeItem } from '../../../components/common/Tree/types';
import { makeArticleStorageKey } from '../../articles/articleData';
import type { ArticleDocument } from '../../articles/types';
import type { PersonDto } from '../../lineage/api';
import {
  buildLineageGraphIndex,
  type IndexRelation,
} from '../../lineage/domain/lineageGraphIndex';
import type { BookRecord } from '../types';
import {
  formatBookPreflightReportMarkdown,
  runBookPreflightAudit,
} from './bookPreflightAudit';

function makeSections(
  prefaceItems: BookRecord['sections']['preface']['items'] = [],
  lineageItems: BookRecord['sections']['lineage']['items'] = [],
): BookRecord['sections'] {
  return {
    preface: {
      code: 'preface',
      label: '卷首',
      hint: '',
      collapsed: false,
      items: prefaceItems,
    },
    body: {
      code: 'body',
      label: '正文',
      hint: '',
      collapsed: false,
      items: [],
    },
    lineage: {
      code: 'lineage',
      label: '世系',
      hint: '',
      collapsed: false,
      items: lineageItems,
    },
    appendix: {
      code: 'appendix',
      label: '卷尾',
      hint: '',
      collapsed: false,
      items: [],
    },
  };
}

function makeBook(overrides: Partial<BookRecord> = {}): BookRecord {
  return {
    id: 'book-1',
    bookName: '桐梓毛台陈氏宗谱',
    volumeNo: '卷一',
    sections: makeSections(
      [
        {
          id: 'sec-art',
          nodeType: 'article',
          sourceArticleId: 'art-1',
          sourceTitle: '序言',
          displayTitle: '序言',
          inToc: true,
        },
      ],
      [
        {
          id: 'sec-lin',
          nodeType: 'lineage',
          chartId: 'chart-1',
          chartName: '文祥公房',
          totalTitle: '文祥公房世系',
          inToc: true,
        } as BookRecord['sections']['lineage']['items'][number],
      ],
    ),
    layoutConfig: {} as BookRecord['layoutConfig'],
    ...overrides,
  } as BookRecord;
}

function makePerson(overrides: Partial<PersonDto> = {}): PersonDto {
  return {
    id: 'p-1',
    projectId: 'proj-1',
    displayName: '陈伯温',
    surname: '陈',
    sex: 'male',
    isLiving: false,
    birthYear: 1920,
    deathYear: 1998,
    avatarKey: 'portraits/p-1.jpg',
    version: 1,
    names: [],
    events: [],
    attributes: [],
    ...overrides,
  } as PersonDto;
}

function makeArticle(
  text: string,
  overrides: Partial<ArticleDocument> = {},
): ArticleDocument {
  return {
    id: 'art-1',
    title: '序言',
    docType: 'preface',
    status: 'published',
    privacy: 'family',
    contentJson: text
      ? {
          type: 'doc',
          content: [
            { type: 'paragraph', content: [{ type: 'text', text }] },
          ],
        }
      : { type: 'doc', content: [{ type: 'paragraph', content: [] }] },
    linkedPersonIds: [],
    updatedAt: '2027-01-01T00:00:00.000Z',
    ...overrides,
  } as ArticleDocument;
}

function makeFatherRel(
  id: string,
  fatherId: string,
  childId: string,
): IndexRelation {
  return {
    id,
    fromPersonId: fatherId,
    toPersonId: childId,
    kind: 'biological_parent',
    isPrimary: true,
    fromRoleLabel: null,
    toRoleLabel: null,
    sortOrder: null,
  };
}

const DEFAULT_LINEAGE_TREE: TreeItem[] = [
  { id: 'chart-1', type: 'chart' } as TreeItem,
];

describe('runBookPreflightAudit (ADR-0238)', () => {
  it('全部数据规范且为偶数页时返回 passed=true 且零问题', () => {
    const father = makePerson({
      id: 'p-father',
      displayName: '陈文祥',
      birthYear: 1900,
      deathYear: 1970,
    });
    const son = makePerson({
      id: 'p-son',
      displayName: '陈伯温',
      birthYear: 1925,
      deathYear: 1998,
    });
    const persons = [father, son];
    const graphIndex = buildLineageGraphIndex({
      persons,
      relations: [makeFatherRel('rel-1', 'p-father', 'p-son')],
    });

    const report = runBookPreflightAudit({
      projectId: 'proj-1',
      book: makeBook(),
      surname: '陈',
      livePageCount: 24,
      articlesByKey: {
        [makeArticleStorageKey('proj-1', 'art-1')]:
          makeArticle('先祖自江西迁黔。'),
      },
      lineageTree: DEFAULT_LINEAGE_TREE,
      personsByChart: { 'proj-1::chart-1': persons },
      graphIndexByChart: { 'proj-1::chart-1': graphIndex },
    });

    expect(report.passed).toBe(true);
    expect(report.errorCount).toBe(0);
    expect(report.warningCount).toBe(0);
    expect(report.scannedPersonCount).toBe(2);
    expect(report.issues).toEqual([]);
  });

  it('检出谱名缺失、谱文断链/空白、世系断链及奇数页警告', () => {
    const book = makeBook({
      bookName: '   ',
      sections: makeSections(
        [
          {
            id: 'sec-missing',
            nodeType: 'article',
            sourceArticleId: 'art-deleted',
            sourceTitle: '已删序言',
            displayTitle: '已删序言',
            inToc: true,
          },
          {
            id: 'sec-empty',
            nodeType: 'article',
            sourceArticleId: 'art-empty',
            sourceTitle: '空白凡例',
            displayTitle: '空白凡例',
            inToc: true,
          },
        ],
        [
          {
            id: 'sec-lin-missing',
            nodeType: 'lineage',
            chartId: 'chart-deleted',
            chartName: '旧支系',
            inToc: true,
          } as BookRecord['sections']['lineage']['items'][number],
        ],
      ),
    });

    const report = runBookPreflightAudit({
      projectId: 'proj-1',
      book,
      livePageCount: 15,
      articlesByKey: {
        [makeArticleStorageKey('proj-1', 'art-empty')]: makeArticle('', {
          id: 'art-empty',
          title: '空白凡例',
        }),
      },
      lineageTree: DEFAULT_LINEAGE_TREE,
      personsByChart: {},
    });

    const codes = report.issues.map((i) => i.code);
    expect(codes).toContain('book_name_missing');
    expect(codes).toContain('article_missing');
    expect(codes).toContain('lineage_missing');
    expect(codes).toContain('article_empty');
    expect(codes).toContain('odd_page_count');
    expect(report.errorCount).toBe(3);
    expect(report.warningCount).toBe(2);
    expect(report.issues[0]?.severity).toBe('error');
    expect(report.issues[report.issues.length - 1]?.severity).toBe('warning');
  });

  it('检出父子生年倒挂、在世状态与卒年冲突、生晚于卒、孤立人物与同父重名', () => {
    const father = makePerson({
      id: 'p-father',
      displayName: '陈大',
      birthYear: 1960,
      deathYear: 1950,
    });
    const son1 = makePerson({
      id: 'p-son-1',
      displayName: '陈明',
      isLiving: true,
      birthYear: 1955,
      deathYear: 2020,
    });
    const son2 = makePerson({
      id: 'p-son-2',
      displayName: '陈明',
      isLiving: true,
      birthYear: 1985,
      deathYear: null,
    });
    const isolated = makePerson({
      id: 'p-isolated',
      displayName: '陈孤',
      sex: 'unknown',
      birthYear: null,
      deathYear: null,
      avatarKey: null,
    });
    const persons = [father, son1, son2, isolated];
    const graphIndex = buildLineageGraphIndex({
      persons,
      relations: [
        makeFatherRel('rel-1', 'p-father', 'p-son-1'),
        makeFatherRel('rel-2', 'p-father', 'p-son-2'),
      ],
    });

    const report = runBookPreflightAudit({
      projectId: 'proj-1',
      book: makeBook(),
      surname: '陈',
      livePageCount: 20,
      articlesByKey: {
        [makeArticleStorageKey('proj-1', 'art-1')]:
          makeArticle('先祖自江西迁黔。'),
      },
      lineageTree: DEFAULT_LINEAGE_TREE,
      personsByChart: { 'proj-1::chart-1': persons },
      graphIndexByChart: { 'proj-1::chart-1': graphIndex },
    });

    const codes = report.issues.map((i) => i.code);
    expect(codes).toContain('birth_after_death');
    expect(codes).toContain('parent_child_birth_inversion');
    expect(codes).toContain('living_with_death_year');
    expect(codes).toContain('isolated_person');
    expect(codes).toContain('sibling_duplicate_name');
    expect(codes).toContain('missing_gender');
    expect(codes).toContain('missing_lifespan');
    expect(codes).toContain('missing_portrait');

    const portraitIssue = report.issues.find(
      (i) => i.code === 'missing_portrait',
    );
    expect(portraitIssue?.totalAffectedCount).toBe(1);
    expect(portraitIssue?.items?.[0]?.label).toBe('陈孤');
    expect(portraitIssue?.items?.[0]?.action).toEqual({
      kind: 'open_person',
      chartId: 'chart-1',
      personId: 'p-isolated',
      label: '传肖像',
    });
  });

  it('检出代际年龄差异常、超常寿命、在世超高龄与多人断链分支（ADR-0240）', () => {
    const mainRoot = makePerson({
      id: 'p-root',
      displayName: '陈始祖',
      birthYear: 1800,
      deathYear: 1940, // 享年 140 岁 -> implausible_lifespan
    });
    const youngFather = makePerson({
      id: 'p-mid',
      displayName: '陈中',
      birthYear: 1885, // 父亲比儿子大 85 岁 -> implausible_parent_age
      deathYear: 1960,
    });
    const veryYoungChild = makePerson({
      id: 'p-leaf',
      displayName: '陈幼',
      isLiving: true,
      birthYear: 1894, // 父亲 9 岁生子 -> implausible_parent_age；且 2027 - 1894 = 133 岁仍在世 -> likely_deceased_living
      deathYear: null,
    });

    // 另一支 2 人互相相连但与主树断开 -> disconnected_branch
    const branchFather = makePerson({
      id: 'p-branch-1',
      displayName: '陈支父',
      birthYear: 1940,
      deathYear: 2010,
    });
    const branchSon = makePerson({
      id: 'p-branch-2',
      displayName: '陈支子',
      isLiving: true,
      birthYear: 1970,
      deathYear: null,
    });

    const persons = [mainRoot, youngFather, veryYoungChild, branchFather, branchSon];
    const graphIndex = buildLineageGraphIndex({
      persons,
      relations: [
        makeFatherRel('rel-m1', 'p-root', 'p-mid'),
        makeFatherRel('rel-m2', 'p-mid', 'p-leaf'),
        makeFatherRel('rel-b1', 'p-branch-1', 'p-branch-2'),
      ],
    });

    const report = runBookPreflightAudit({
      projectId: 'proj-1',
      book: makeBook(),
      surname: '陈',
      livePageCount: 20,
      nowYear: 2027,
      articlesByKey: {
        [makeArticleStorageKey('proj-1', 'art-1')]:
          makeArticle('先祖自江西迁黔。'),
      },
      lineageTree: DEFAULT_LINEAGE_TREE,
      personsByChart: { 'proj-1::chart-1': persons },
      graphIndexByChart: { 'proj-1::chart-1': graphIndex },
    });

    const codes = report.issues.map((i) => i.code);
    expect(codes).toContain('implausible_lifespan');
    expect(codes).toContain('likely_deceased_living');
    expect(codes.filter((c) => c === 'implausible_parent_age')).toHaveLength(2);
    expect(codes).toContain('disconnected_branch');
    expect(codes).not.toContain('isolated_person');

    const branchIssue = report.issues.find((i) => i.code === 'disconnected_branch');
    expect(branchIssue?.totalAffectedCount).toBe(2);
    expect(branchIssue?.items?.map((i) => i.label)).toEqual(['陈支父', '陈支子']);

    const md = formatBookPreflightReportMarkdown(
      '桐梓毛台陈氏宗谱',
      report,
      new Date('2027-01-02T00:00:00Z'),
    );
    expect(md).toContain('# 《桐梓毛台陈氏宗谱》印前体检校对清单');
    expect(md).toContain('导出日期：2027-01-02');
    expect(md).toContain('世系断链分支：陈支父、陈支子');
    expect(md).toContain('涉及名单：陈支父、陈支子');
  });
});
