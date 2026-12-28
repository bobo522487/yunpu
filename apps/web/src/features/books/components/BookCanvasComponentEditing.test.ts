import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { createEmptyBookSections, DEFAULT_BOOK_LAYOUT } from '@yunpu/shared';
import {
  buildCanvasComponentStylePatch,
  buildCanvasComponentTextPatch,
  buildCanvasComponentVisibilityPatch,
  hasCanvasComponentStyleOverride,
  isCanvasComponentHidden,
  readCanvasComponentText,
  resolveCanvasComponentSpec,
} from '../domain/bookCanvasComponentRegistry';
import {
  BOOK_EDIT_HISTORY_LIMIT,
  captureBookEditSnapshot,
  createBookHistoryStack,
  pushBookHistory,
  redoBookHistory,
  undoBookHistory,
} from '../hooks/useBookEditHistory';
import type { BookRecord } from '../types';

function readLocal(relativePath: string): string {
  return readFileSync(fileURLToPath(new URL(relativePath, import.meta.url)), 'utf8');
}

function makeBook(overrides?: Partial<BookRecord>): BookRecord {
  return {
    id: 'book-1',
    bookName: '桐梓毛台陈氏宗谱',
    headerName: '陈氏宗谱',
    hallName: '聚兴堂',
    volumeNo: '卷一',
    editor: '陈氏编委会',
    compilationDate: '2026年秋',
    layoutConfig: {
      ...DEFAULT_BOOK_LAYOUT,
      publishingMeta: {
        junwang: '颍川郡',
        coverSubtitle: '丙午三修',
        archiveCode: 'YP-2026-001',
      },
    },
    sections: createEmptyBookSections(),
    updatedAt: '2026-12-27T00:00:00.000Z',
    ...overrides,
  };
}

describe('NocoDB 风格编辑态画布组件点选、样式覆盖与撤销栈（ADR-0201）', () => {
  it('画布组件注册表覆盖装帧单字段与内文语义区块两类粒度', () => {
    const coverTitle = resolveCanvasComponentSpec('cover.title');
    expect(coverTitle?.category).toBe('front_matter_field');
    expect(coverTitle?.fieldStyleKey).toBe('cover.title');

    const banxin = resolveCanvasComponentSpec('block.banxin');
    expect(banxin?.category).toBe('interior_block');
    expect(banxin?.targetKind).toBe('global');

    const lineageTree = resolveCanvasComponentSpec('block.lineage_tree');
    expect(lineageTree?.category).toBe('interior_block');
    expect(lineageTree?.targetKind).toBe('lineage_tree');
  });

  it('支持装帧字段文本读写、显隐切换与样式覆盖一键恢复默认', () => {
    const book = makeBook();
    const layout = book.layoutConfig;

    const junwangSpec = resolveCanvasComponentSpec('cover.junwang')!;
    expect(readCanvasComponentText(junwangSpec, book, layout)).toBe('颍川郡');

    const textPatch = buildCanvasComponentTextPatch(junwangSpec, book, '太原郡');
    expect(textPatch?.publishingMeta?.junwang).toBe('太原郡');

    expect(isCanvasComponentHidden(junwangSpec, layout)).toBe(false);
    const hidePatch = buildCanvasComponentVisibilityPatch(
      junwangSpec,
      book,
      layout,
      false,
    );
    expect(hidePatch?.publishingMeta?.showCoverJunwang).toBe(false);

    expect(hasCanvasComponentStyleOverride(junwangSpec, layout)).toBe(false);
    const stylePatch = buildCanvasComponentStylePatch(junwangSpec, book, layout, {
      fontSize: 28,
    });
    expect(stylePatch?.publishingMeta?.fieldStyles?.['cover.junwang']?.fontSize).toBe(
      28,
    );

    const customizedLayout = {
      ...layout,
      publishingMeta: stylePatch?.publishingMeta,
    };
    expect(hasCanvasComponentStyleOverride(junwangSpec, customizedLayout)).toBe(true);

    const resetPatch = buildCanvasComponentStylePatch(
      junwangSpec,
      book,
      customizedLayout,
      null,
    );
    expect(resetPatch?.publishingMeta?.fieldStyles?.['cover.junwang']).toBeUndefined();
  });

  it('会话级撤销/重做栈遵循 50 步上限、分支截断与无损往返', () => {
    let stack = createBookHistoryStack();
    const s1 = captureBookEditSnapshot(makeBook({ bookName: '第一版' }));
    const s2 = captureBookEditSnapshot(makeBook({ bookName: '第二版' }));
    const s3 = captureBookEditSnapshot(makeBook({ bookName: '第三版' }));

    stack = pushBookHistory(stack, s1);
    stack = pushBookHistory(stack, s2);
    expect(stack.past).toHaveLength(2);
    expect(stack.future).toHaveLength(0);

    const undone = undoBookHistory(stack, s3);
    expect(undone.target?.bookName).toBe('第二版');
    expect(undone.stack.past).toHaveLength(1);
    expect(undone.stack.future).toHaveLength(1);

    const redone = redoBookHistory(undone.stack, undone.target!);
    expect(redone.target?.bookName).toBe('第三版');
    expect(redone.stack.future).toHaveLength(0);

    // 上限 50 步校验
    let capped = createBookHistoryStack();
    for (let i = 0; i < BOOK_EDIT_HISTORY_LIMIT + 10; i += 1) {
      capped = pushBookHistory(
        capped,
        captureBookEditSnapshot(makeBook({ bookName: `版本-${i}` })),
      );
    }
    expect(capped.past).toHaveLength(BOOK_EDIT_HISTORY_LIMIT);
    expect(capped.past[0]?.bookName).toBe('版本-10');
  });

  it('源码契约：编辑态开启覆层、沉浸预览关闭覆层、顶栏具备撤销重做且内文页埋有语义块标记', () => {
    const workspaceSrc = readLocal('./BookWorkspace.tsx');
    const launchSrc = readLocal('./BookLaunchPreviewOverlay.tsx');
    const rendererSrc = readLocal('./CompiledPageRenderer.tsx');
    const topBarSrc = readLocal('./BookWorkspaceTopBar.tsx');
    const overlaySrc = readLocal('./BookCanvasDesignOverlay.tsx');
    const inspectorSrc = readLocal('./BookCanvasComponentInspector.tsx');

    expect(workspaceSrc).toContain('designMode={!launchPreviewOpen}');
    expect(workspaceSrc.split('\n').length).toBeLessThan(900);
    expect(launchSrc).not.toContain('designMode={true}');
    expect(rendererSrc).toContain('data-canvas-block="block.banxin"');
    expect(rendererSrc).toContain('data-canvas-block={interiorBlockId}');
    expect(topBarSrc).toContain('data-testid="book-undo-btn"');
    expect(topBarSrc).toContain('data-testid="book-redo-btn"');
    expect(overlaySrc).toContain('data-testid="canvas-component-floating-toolbar"');
    expect(overlaySrc).toContain('data-testid="canvas-inline-edit-popover"');
    expect(inspectorSrc).not.toContain('data-testid="canvas-style-override-dot"');
    expect(inspectorSrc).not.toContain('已覆盖全书默认样式');
    expect(inspectorSrc).toContain('data-testid="canvas-style-reset-btn"');

    // 响应性与字体守卫（禁止 text-[10px]/text-[11px] 与禁用术语）
    for (const src of [overlaySrc, inspectorSrc]) {
      expect(src).not.toMatch(/text-\[1[01]px\]/);
      expect(src).toContain('yp-touch-target');
      expect(src).not.toContain('谱系');
      expect(src).not.toContain('族员');
    }
  });
});
