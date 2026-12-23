import { describe, expect, it } from 'vitest';
import type { TreeItem } from '../../../../components/common/Tree/types';
import type { ArticleDocument } from '../../../articles/types';
import type { PersonDto } from '../../../lineage/api';
import {
  buildAutoAssembledBookSections,
  classifyArticleSection,
  countFamilyBookableAssets,
} from '../bookAutoAssemble';

const makeArticleDoc = (id: string, title: string): ArticleDocument =>
  ({
    id,
    projectId: 'p1',
    folderId: null,
    title,
    author: '',
    seq: 0,
    updatedAt: '2026-12-23T00:00:00Z',
  }) as ArticleDocument;

const makePerson = (id: string, displayName: string): PersonDto =>
  ({
    id,
    projectId: 'p1',
    chartId: 'c1',
    displayName,
    sex: 'male',
  }) as unknown as PersonDto;

describe('bookAutoAssemble', () => {
  it('classifies preface-like titles into preface and others into body', () => {
    expect(classifyArticleSection('重修族谱序')).toBe('preface');
    expect(classifyArticleSection('凡例')).toBe('preface');
    expect(classifyArticleSection('陈氏源流考')).toBe('preface');
    expect(classifyArticleSection('家规家训')).toBe('preface');
    expect(classifyArticleSection('字辈派语')).toBe('preface');
    expect(classifyArticleSection('先祖传记')).toBe('body');
    expect(classifyArticleSection('故居老照片记')).toBe('body');
  });

  it('auto-assembles articles and lineage charts from empty sections', () => {
    const articleTree: TreeItem[] = [
      {
        id: 'folder-1',
        type: 'folder',
        data: { name: '谱文' },
        children: [
          { id: 'a1', type: 'article', data: { title: '重修谱序' }, children: [] },
          { id: 'a2', type: 'article', data: { title: '先祖生平记' }, children: [] },
        ],
      },
    ];
    const lineageTree: TreeItem[] = [
      { id: 'c1', type: 'chart', data: { name: '长房世系' }, children: [] },
    ];

    const result = buildAutoAssembledBookSections({
      projectId: 'p1',
      articleTree,
      articlesByKey: {
        'p1::a1': makeArticleDoc('a1', '重修谱序'),
        'p1::a2': makeArticleDoc('a2', '先祖生平记'),
      },
      lineageTree,
      personsByChart: {
        'p1::c1': [makePerson('m1', '陈文祥'), makePerson('m2', '陈大郎')],
      },
    });

    expect(result.addedArticlesCount).toBe(2);
    expect(result.addedLineagesCount).toBe(1);
    expect(result.totalAdded).toBe(3);

    const preface = result.sections.volumes?.find((v) => v.id === 'preface');
    const body = result.sections.volumes?.find((v) => v.id === 'body');
    const lineage = result.sections.volumes?.find((v) => v.id === 'lineage');

    expect(preface?.items).toHaveLength(1);
    expect(preface?.items[0]?.nodeType === 'article' && preface.items[0].displayTitle).toBe('重修谱序');
    expect(body?.items).toHaveLength(1);
    expect(body?.items[0]?.nodeType === 'article' && body.items[0].displayTitle).toBe('先祖生平记');
    expect(lineage?.items).toHaveLength(1);
    expect(lineage?.items[0]?.nodeType).toBe('lineage');
    if (lineage?.items[0]?.nodeType === 'lineage') {
      expect(lineage.items[0].chartId).toBe('c1');
      expect(lineage.items[0].startMemberId).toBe('m2'); // alphabetical tie-break when no graphIndex
      expect(lineage.items[0].descendantScope).toBe('all');
    }
  });

  it('skips already-referenced articles and charts during incremental sync', () => {
    const articleTree: TreeItem[] = [
      { id: 'a1', type: 'article', data: { title: '凡例' }, children: [] },
      { id: 'a2', type: 'article', data: { title: '新增人物传' }, children: [] },
    ];
    const lineageTree: TreeItem[] = [
      { id: 'c1', type: 'chart', data: { name: '主支世系' }, children: [] },
      { id: 'c2', type: 'chart', data: { name: '二房世系' }, children: [] },
    ];

    const first = buildAutoAssembledBookSections({
      projectId: 'p1',
      articleTree: [articleTree[0]!],
      articlesByKey: { 'p1::a1': makeArticleDoc('a1', '凡例') },
      lineageTree: [lineageTree[0]!],
      personsByChart: { 'p1::c1': [makePerson('m1', '始祖')] },
    });

    const synced = buildAutoAssembledBookSections({
      projectId: 'p1',
      articleTree,
      articlesByKey: {
        'p1::a1': makeArticleDoc('a1', '凡例'),
        'p1::a2': makeArticleDoc('a2', '新增人物传'),
      },
      lineageTree,
      personsByChart: {
        'p1::c1': [makePerson('m1', '始祖')],
        'p1::c2': [makePerson('m2', '二房祖')],
      },
      existingSections: first.sections,
    });

    expect(synced.addedArticlesCount).toBe(1);
    expect(synced.addedLineagesCount).toBe(1);
    expect(synced.totalAdded).toBe(2);

    // Running sync again with same data is a no-op
    const noOp = buildAutoAssembledBookSections({
      projectId: 'p1',
      articleTree,
      articlesByKey: {
        'p1::a1': makeArticleDoc('a1', '凡例'),
        'p1::a2': makeArticleDoc('a2', '新增人物传'),
      },
      lineageTree,
      personsByChart: {
        'p1::c1': [makePerson('m1', '始祖')],
        'p1::c2': [makePerson('m2', '二房祖')],
      },
      existingSections: synced.sections,
    });
    expect(noOp.totalAdded).toBe(0);
  });

  it('counts family bookable assets recursively', () => {
    const counts = countFamilyBookableAssets({
      articleTree: [
        {
          id: 'f1',
          type: 'folder',
          data: {},
          children: [
            { id: 'a1', type: 'article', data: {}, children: [] },
            { id: 'a2', type: 'article', data: {}, children: [] },
          ],
        },
      ],
      lineageTree: [{ id: 'c1', type: 'chart', data: {}, children: [] }],
    });
    expect(counts).toEqual({ articleCount: 2, chartCount: 1, totalCount: 3 });
  });
});
