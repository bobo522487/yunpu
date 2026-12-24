import assert from 'node:assert/strict';
import { test } from 'vitest';
import { pruneDeletedBookSectionRefs } from '@yunpu/shared';
import type { ArticleDocument } from '../../articles/types';
import type { PersonDto } from '../../lineage/api';
import type { BookRecord } from '../types';
import {
  auditBookArticles,
  auditBookLineages,
  collectExistingChartIds,
  findArticlesReferencingPerson,
  findBooksReferencingArticle,
  findBooksReferencingLineage,
  formatBookReferenceWarning,
} from './bookArticleAudit.ts';

function article(
  partial: Partial<ArticleDocument> & Pick<ArticleDocument, 'id' | 'status'>,
): ArticleDocument {
  return {
    title: partial.id,
    docType: 'custom',
    privacy: 'clan',
    linkedPersonIds: [],
    linkedChartIds: [],
    citations: [],
    version: 1,
    wordCount: 0,
    updatedAt: '',
    ...partial,
  };
}

function makeLineageNode(overrides: Record<string, unknown> = {}) {
  return {
    id: 'ln-1',
    nodeType: 'lineage' as const,
    totalTitle: '长房支系',
    eyebrowTitle: '长房支系',
    chartId: 'chart-1',
    chartName: '主世系',
    startMemberId: 'p-1',
    startMemberName: '始祖',
    descendantScope: 'member_inclusive' as const,
    endMemberId: 'p-2',
    endMemberName: '二世',
    indexConfig: { enabled: true, inToc: true, tocTitle: '' },
    diaoxianConfig: { enabled: true, inToc: true, tocTitle: '' },
    shixiConfig: { enabled: true, inToc: true, tocTitle: '' },
    ...overrides,
  };
}

test('谱书巡检仅校验已删谱文，不再将草稿或待校状态标为告警', () => {
  const book = {
    id: 'b1',
    bookName: '陈氏族谱',
    volumeNo: '卷一',
    sections: {
      preface: {
        items: [
          { id: 'n1', nodeType: 'article', sourceArticleId: 'a1', sourceTitle: '序', displayTitle: '序' },
          { id: 'n2', nodeType: 'article', sourceArticleId: 'a2', sourceTitle: '凡例', displayTitle: '凡例' },
        ],
      },
      body: {
        items: [
          {
            id: 'n3',
            nodeType: 'chapter',
            title: '卷一',
            children: [
              { id: 'n4', nodeType: 'article', sourceArticleId: 'missing', sourceTitle: '传', displayTitle: '传' },
            ],
          },
        ],
      },
      lineage: { items: [] },
      appendix: { items: [] },
    },
  } as unknown as BookRecord;

  const issues = auditBookArticles('p1', book, {
    'p1::a1': article({ id: 'a1', status: 'draft', title: '序' }),
    'p1::a2': article({ id: 'a2', status: 'review', title: '凡例' }),
  });

  assert.deepEqual(issues, [
    { sourceArticleId: 'missing', displayTitle: '传', reason: 'missing' },
  ]);
});

test('谱书世系巡检检测原世系已删、起始族人已删与结束族人已删', () => {
  const book = {
    id: 'b1',
    bookName: '陈氏族谱',
    volumeNo: '卷一',
    sections: {
      preface: { code: 'preface', label: '卷首', hint: '', collapsed: false, items: [] },
      body: { code: 'body', label: '正文', hint: '', collapsed: false, items: [] },
      lineage: {
        code: 'lineage',
        label: '世系',
        hint: '',
        collapsed: false,
        items: [
          makeLineageNode({ id: 'ln-missing', chartId: 'chart-gone', totalTitle: '旧支系' }),
          makeLineageNode({ id: 'ln-start', chartId: 'chart-1', startMemberId: 'p-gone', totalTitle: '断根支系' }),
          makeLineageNode({ id: 'ln-end', chartId: 'chart-1', startMemberId: 'p-1', endMemberId: 'p-gone', totalTitle: '断尾支系' }),
          makeLineageNode({ id: 'ln-ok', chartId: 'chart-1', startMemberId: 'p-1', endMemberId: 'p-2', totalTitle: '正常支系' }),
        ],
      },
      appendix: { code: 'appendix', label: '附录', hint: '', collapsed: false, items: [] },
    },
  } as unknown as BookRecord;

  const existingCharts = collectExistingChartIds([
    { id: 'folder-1', type: 'folder', children: [{ id: 'chart-1', type: 'chart', children: [] }] },
  ]);
  const issues = auditBookLineages('proj-1', book, existingCharts, {
    'proj-1::chart-1': [
      { id: 'p-1' } as PersonDto,
      { id: 'p-2' } as PersonDto,
    ],
  });
  assert.deepEqual(issues, [
    { nodeId: 'ln-missing', chartId: 'chart-gone', displayTitle: '旧支系', reason: 'lineage_missing' },
    { nodeId: 'ln-start', chartId: 'chart-1', displayTitle: '断根支系', reason: 'start_member_missing' },
    { nodeId: 'ln-end', chartId: 'chart-1', displayTitle: '断尾支系', reason: 'end_member_missing' },
  ]);
});

test('pruneDeletedBookSectionRefs 同步清理 volumes 与四段镜像、保留空章节并回退 endMemberId', () => {
  const sections = {
    preface: { code: 'preface' as const, label: '卷首', hint: '', collapsed: false, items: [] },
    body: {
      code: 'body' as const,
      label: '正文',
      hint: '',
      collapsed: false,
      items: [
        {
          id: 'ch-1',
          nodeType: 'chapter' as const,
          title: '第一章',
          children: [
            { id: 'n1', nodeType: 'article' as const, sourceArticleId: 'a-del', sourceTitle: '待删', displayTitle: '待删' },
          ],
        },
      ],
    },
    lineage: {
      code: 'lineage' as const,
      label: '世系',
      hint: '',
      collapsed: false,
      items: [
        makeLineageNode({ id: 'ln-1', chartId: 'c-keep', startMemberId: 'p-1', endMemberId: 'p-end', endMemberName: '二世' }),
        makeLineageNode({ id: 'ln-2', chartId: 'c-del', startMemberId: 'p-1' }),
      ],
    },
    appendix: { code: 'appendix' as const, label: '附录', hint: '', collapsed: false, items: [] },
  };
  const withVolumes = {
    ...sections,
    volumes: [
      { id: 'preface', title: '卷首', collapsed: false, items: [] },
      { id: 'body', title: '正文', collapsed: false, items: sections.body.items },
      { id: 'lineage', title: '世系', collapsed: false, items: sections.lineage.items },
      { id: 'appendix', title: '附录', collapsed: false, items: [] },
    ],
  };

  const afterArticle = pruneDeletedBookSectionRefs(withVolumes, { articleId: 'a-del' });
  assert.equal(afterArticle.changed, true);
  // 空章节必须保留
  assert.equal(afterArticle.sections.body.items.length, 1);
  assert.equal(
    (afterArticle.sections.body.items[0] as { children: unknown[] }).children.length,
    0,
  );

  const afterLineage = pruneDeletedBookSectionRefs(afterArticle.sections, { lineageId: 'c-del' });
  assert.equal(afterLineage.changed, true);
  assert.equal(afterLineage.sections.lineage.items.length, 1);

  const afterPerson = pruneDeletedBookSectionRefs(afterLineage.sections, { personId: 'p-end' });
  assert.equal(afterPerson.changed, true);
  const kept = afterPerson.sections.lineage.items[0] as ReturnType<typeof makeLineageNode>;
  assert.equal(kept.endMemberId, undefined);
  assert.equal(kept.endMemberName, undefined);
  assert.equal(kept.descendantScope, 'all');
  assert.equal(kept.startMemberId, 'p-1');
  // 镜像一致
  assert.deepEqual(
    afterPerson.sections.volumes?.find((v) => v.id === 'lineage')?.items,
    afterPerson.sections.lineage.items,
  );
});

test('反查谱书（含世系）和人物及警告文案', () => {
  const book = {
    id: 'b1',
    bookName: '陈氏族谱',
    volumeNo: '卷一',
    sections: {
      preface: { items: [] },
      body: { items: [{ id: 'n1', nodeType: 'article', sourceArticleId: 'a1', sourceTitle: '传', displayTitle: '传' }] },
      lineage: { items: [makeLineageNode({ id: 'ln1', chartId: 'c1' })] },
      appendix: { items: [] },
    },
  } as unknown as BookRecord;
  const artRefs = findBooksReferencingArticle('a1', [book]);
  assert.equal(artRefs[0]?.bookName, '陈氏族谱');
  assert.equal(findBooksReferencingLineage('c1', [book])[0]?.bookName, '陈氏族谱');
  assert.equal(
    formatBookReferenceWarning(artRefs),
    '正被 《陈氏族谱》引用，删除后将同步移出。',
  );
  const found = findArticlesReferencingPerson('person-1', {
    'p1::a1': article({ id: 'a1', status: 'approved', title: '伯温公传', linkedPersonIds: ['person-1'] }),
  });
  assert.equal(found[0]?.title, '伯温公传');
});
