import { describe, expect, it } from 'vitest';
import type { CatalogVolume } from '../types';
import {
  resolveFollowLeafNodeId,
  resolveSingleActiveChecklistKey,
  type ChecklistPageEntry,
} from './bookChecklistSelection';

const SAMPLE_ENTRIES: ChecklistPageEntry[] = [
  { key: 'binding:cover-1', start: 1, end: 1 },
  { key: 'binding:cover_inside-2', start: 2, end: 2 },
  { key: 'binding:title_page-3', start: 3, end: 3 },
  { key: 'node:art-1', start: 5, end: 5 },
  { key: 'node:art-2', start: 6, end: 6 },
  { key: 'node:art-3', start: 7, end: 9 },
];

describe('bookChecklistSelection（左侧谱书目录严格单高亮与排序跟随）', () => {
  it('双页展开时，点击右侧页对应的谱文只高亮这一篇，不同时高亮左侧页谱文', () => {
    const activeKey = resolveSingleActiveChecklistKey({
      selectedKey: 'node:art-2',
      activePreviewPages: [5, 6],
      entries: SAMPLE_ENTRIES,
    });
    expect(activeKey).toBe('node:art-2');
  });

  it('双页展开时，点击扉页（正面）只高亮扉页，不同时高亮同屏的内页（封二）', () => {
    const activeKey = resolveSingleActiveChecklistKey({
      selectedKey: 'binding:title_page-3',
      activePreviewPages: [2, 3],
      entries: SAMPLE_ENTRIES,
    });
    expect(activeKey).toBe('binding:title_page-3');
  });

  it('右侧手动翻页离开原选中条目后，自动切换为高亮当前双页首页对应的唯一条目', () => {
    const activeKey = resolveSingleActiveChecklistKey({
      selectedKey: 'node:art-2',
      activePreviewPages: [7, 8],
      entries: SAMPLE_ENTRIES,
    });
    expect(activeKey).toBe('node:art-3');
  });

  it('无显式选中项时，双页预览只高亮首页（lead page）对应的唯一条目', () => {
    const activeKey = resolveSingleActiveChecklistKey({
      selectedKey: null,
      activePreviewPages: [5, 6],
      entries: SAMPLE_ENTRIES,
    });
    expect(activeKey).toBe('node:art-1');
  });

  it('双页首页为未映射空白页时，回退到同屏另一页对应的条目', () => {
    const activeKey = resolveSingleActiveChecklistKey({
      selectedKey: null,
      activePreviewPages: [4, 5],
      entries: SAMPLE_ENTRIES,
    });
    expect(activeKey).toBe('node:art-1');
  });

  it('拖拽或上移/下移叶子节点与章节时，能解析出应跟随预览的叶子节点 ID', () => {
    const volumes: CatalogVolume[] = [
      {
        id: 'body',
        title: '正文',
        collapsed: false,
        items: [
          {
            id: 'chap-1',
            nodeType: 'chapter',
            title: '第一章',
            collapsed: false,
            inToc: true,
            pageBreakBefore: true,
            children: [
              {
                id: 'art-1',
                nodeType: 'article',
                sourceArticleId: 'src-1',
                sourceTitle: '序言',
                displayTitle: '序言',
                inToc: true,
                pageBreakBefore: true,
              },
            ],
          },
          {
            id: 'art-2',
            nodeType: 'article',
            sourceArticleId: 'src-2',
            sourceTitle: '凡例',
            displayTitle: '凡例',
            inToc: true,
            pageBreakBefore: true,
          },
        ],
      },
    ];

    expect(resolveFollowLeafNodeId(volumes, 'art-2')).toBe('art-2');
    expect(resolveFollowLeafNodeId(volumes, 'art-1')).toBe('art-1');
    expect(resolveFollowLeafNodeId(volumes, 'chap-1')).toBe('art-1');
    expect(resolveFollowLeafNodeId(volumes, 'missing')).toBeNull();
  });
});
