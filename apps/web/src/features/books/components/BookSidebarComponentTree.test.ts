import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { TreeItem } from '@/components/common/Tree/types';
import { createEmptyBookSections } from '@yunpu/shared';
import { resolveTargetBreadcrumb } from '../domain/bookWorkspaceSelection';
import type { BookRecord, BookWidgetInstance } from '../types';
import {
  reorderCanvasWidgetsByTreeItems,
  resolveCanvasWidgetDisplayLabel,
} from './BookSidebarComponentTree';

const __dirname = dirname(fileURLToPath(import.meta.url));
const read = (relPath: string) =>
  readFileSync(resolve(__dirname, relPath), 'utf-8');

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

  it('enforces ADR-0210 structural guardrails across sidebar split, collapse deduplication, inspector headers, and docs', () => {
    const compTreeSrc = read('./BookSidebarComponentTree.tsx');
    const listPanelSrc = read('./BookListPanel.tsx');
    const workspaceSrc = read('./BookWorkspace.tsx');
    const slotStoreSrc = read('../store/useBookSidebarSlotStore.ts');
    const bridgeSrc = read('../hooks/useBookWorkspacePublishBridge.ts');
    const editPaneSrc = read('./BookContextualEditPane.tsx');
    const compInspectorSrc = read('./BookCanvasComponentInspector.tsx');
    const pageInspectorSrc = read('./BookCanvasPageInspector.tsx');
    const paletteSrc = read('./BookWidgetPaletteModal.tsx');

    // 1. 组件目录树复用共享 Tree / StaticTree 原语
    expect(compTreeSrc).toContain("from '@/components/common/Tree/StaticTree'");
    expect(compTreeSrc).toContain("from '@/components/common/Tree/Tree'");
    expect(compTreeSrc).toContain('book-sidebar-component-tree');

    // 2. 左侧栏上下分栏 + 可拖动水平分隔条 + 双 Portal 槽位
    expect(listPanelSrc).toContain('book-sidebar-pages-pane');
    expect(listPanelSrc).toContain('book-sidebar-split-handle');
    expect(listPanelSrc).toContain('book-sidebar-components-pane');
    expect(listPanelSrc).toContain('book-tree-components-slot');
    expect(listPanelSrc).toContain('setSidebarMounted(true)');

    // 3. 桌面端谱书折叠不再回退渲染旧版 standalone 内容编辑页
    expect(slotStoreSrc).toContain('sidebarMounted');
    expect(bridgeSrc).toContain('isSidebarMounted');
    expect(workspaceSrc).toContain('{!isSidebarMounted && (');
    expect(workspaceSrc).not.toContain('{!isPortaledToSidebar && (');
    expect(workspaceSrc).toContain('BookSidebarComponentTree');

    // 4. 右侧属性栏首行直显目录名 / 组件名（无冗余前缀与重复组件卡片列表）
    expect(editPaneSrc).not.toContain('book-inspector-component-list-pane');
    expect(editPaneSrc).not.toContain('section={section}');
    expect(compInspectorSrc).not.toContain('族谱组件`');
    expect(pageInspectorSrc).not.toContain('section="组件页"');
    expect(pageInspectorSrc).not.toContain('基础组件');
    expect(paletteSrc).toContain('标准组件');
    expect(paletteSrc).not.toContain('基础组件');

    // 5. ADR-0210 & GLOSSARY 术语护栏 + 禁止 10/11px 字号与禁用词
    const repoRoot = resolve(process.cwd(), '../..');
    const adr = readFileSync(
      resolve(
        repoRoot,
        'docs/adr/ADR-0210-book-sidebar-component-tree-and-direct-inspector-titles.md',
      ),
      'utf-8',
    );
    const glossary = readFileSync(resolve(repoRoot, 'GLOSSARY.md'), 'utf-8');
    expect(adr).toContain('ADR-0210');
    expect(glossary).toContain('标准组件（Standard Component）');

    for (const src of [compTreeSrc, listPanelSrc, compInspectorSrc, pageInspectorSrc]) {
      expect(src).not.toMatch(/text-\[1[01]px\]/);
      expect(src).not.toContain('谱系');
      expect(src).not.toContain('族员');
    }
  });
});
