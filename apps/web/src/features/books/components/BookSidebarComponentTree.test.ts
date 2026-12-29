import { describe, expect, it } from 'vitest';
import type { TreeItem } from '@/components/common/Tree/types';
import { createEmptyBookSections } from '@yunpu/shared';
import { resolveTargetBreadcrumb } from '../domain/bookWorkspaceSelection';
import type { BookRecord, BookWidgetInstance } from '../types';
import {
  reorderCanvasWidgetsByTreeItems,
  resolveCanvasWidgetDisplayLabel,
} from './BookSidebarComponentTree';

function makeBook(): BookRecord {
  return {
    id: 'book-adr-0210',
    projectId: 'proj-1',
    bookName: '桐梓毛台陈氏宗谱',
    headerName: '陈氏宗谱',
    hallName: '颖川堂',
    volumeNo: '卷一',
    editor: '',
    compilationDate: '',
    sections: createEmptyBookSections(),
    layoutConfig: {},
    seq: 1,
  } as unknown as BookRecord;
}

describe('ADR-0210 BookSidebarComponentTree pure helpers & direct inspector titles', () => {
  it('resolves canvas widget display labels cleanly from title, text body snippet, or widget default label', () => {
    const titled: BookWidgetInstance = {
      id: 'w1',
      type: 'text',
      title: '卷首题词',
      body: '正本清源',
    };
    expect(resolveCanvasWidgetDisplayLabel(titled)).toBe('卷首题词');

    const bodyOnly: BookWidgetInstance = {
      id: 'w2',
      type: 'text',
      body: '  慎终追远  敬宗收族  源远流长代有传人  ',
    };
    expect(resolveCanvasWidgetDisplayLabel(bodyOnly)).toBe(
      '慎终追远 敬宗收族 源远流长代有…',
    );

    const imageDefault: BookWidgetInstance = {
      id: 'w3',
      type: 'image',
    };
    expect(resolveCanvasWidgetDisplayLabel(imageDefault)).toBe('图片');
  });

  it('reorders canvas widgets accurately from Tree drag output and returns null when unchanged', () => {
    const widgets: BookWidgetInstance[] = [
      { id: 'w1', type: 'text', title: '文本一' },
      { id: 'w2', type: 'image', title: '图片二' },
      { id: 'w3', type: 'text', title: '文本三' },
    ];

    const sameOrder: TreeItem[] = [
      { id: 'w1', type: 'item', data: { name: '文本一' }, children: [] },
      { id: 'w2', type: 'item', data: { name: '图片二' }, children: [] },
      { id: 'w3', type: 'item', data: { name: '文本三' }, children: [] },
    ];
    expect(reorderCanvasWidgetsByTreeItems(widgets, sameOrder)).toBeNull();

    const moved: TreeItem[] = [
      { id: 'w3', type: 'item', data: { name: '文本三' }, children: [] },
      { id: 'w1', type: 'item', data: { name: '文本一' }, children: [] },
      { id: 'w2', type: 'item', data: { name: '图片二' }, children: [] },
    ];
    expect(
      reorderCanvasWidgetsByTreeItems(widgets, moved)?.map((w) => w.id),
    ).toEqual(['w3', 'w1', 'w2']);
  });

  it('returns direct sidebar directory names for page targets in resolveTargetBreadcrumb', () => {
    const book = makeBook();
    expect(resolveTargetBreadcrumb({ kind: 'toc' }, book, {}).title).toBe('目录');
    expect(resolveTargetBreadcrumb({ kind: 'index' }, book, {}).title).toBe(
      '检索表',
    );
    expect(
      resolveTargetBreadcrumb({ kind: 'front_matter', pageKey: 'back_cover' }, book, {})
        .title,
    ).toBe('封底（封四）');
    expect(resolveTargetBreadcrumb({ kind: 'lineage_tree' }, book, {}).title).toBe(
      '世系图',
    );
    expect(
      resolveTargetBreadcrumb({ kind: 'lineage_table' }, book, {}).title,
    ).toBe('世系表');
    expect(resolveTargetBreadcrumb({ kind: 'global' }, book, {}).title).toBe(
      '全书设置',
    );
  });

});
