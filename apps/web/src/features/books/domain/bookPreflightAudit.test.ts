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
import { runBookPreflightAudit } from './bookPreflightAudit';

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
});
