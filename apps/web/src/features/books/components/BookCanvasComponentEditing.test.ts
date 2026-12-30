import { describe, expect, it } from 'vitest';
import { createEmptyBookSections, DEFAULT_BOOK_LAYOUT } from '@yunpu/shared';
import { BOOK_WIDGET_DEFINITIONS } from '../domain/bookWidgetRegistry';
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
import { useBookSidebarSlotStore } from '../store/useBookSidebarSlotStore';
import type { BookRecord } from '../types';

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

  it('封底组件默认显隐口径与 buildFrontMatterPages 保持一致（#686）', () => {
    const eyebrowSpec = resolveCanvasComponentSpec('back.eyebrow')!;
    const sealSpec = resolveCanvasComponentSpec('back.seal')!;
    const custodySpec = resolveCanvasComponentSpec('back.custodyNote')!;

    const baseLayout = makeBook().layoutConfig;

    // 传统预设下未显式配置时，封底郡望堂号/印章/藏书注记默认不渲染（隐藏）
    const suLayout = { ...baseLayout, lineageStyle: 'su' as const, publishingMeta: {} };
    expect(isCanvasComponentHidden(eyebrowSpec, suLayout)).toBe(true);
    expect(isCanvasComponentHidden(sealSpec, suLayout)).toBe(true);
    expect(isCanvasComponentHidden(custodySpec, suLayout)).toBe(true);

    // 现代预设下郡望堂号与藏书注记默认可见，印章仍默认隐藏
    const modernLayout = { ...baseLayout, lineageStyle: 'modern_double' as const, publishingMeta: {} };
    expect(isCanvasComponentHidden(eyebrowSpec, modernLayout)).toBe(false);
    expect(isCanvasComponentHidden(sealSpec, modernLayout)).toBe(true);
    expect(isCanvasComponentHidden(custodySpec, modernLayout)).toBe(false);

    // 显式开启后均可见（与 buildFrontMatterPages 保持 layout 优先于 publishingMeta 一致）
    const enabledLayout = {
      ...baseLayout,
      lineageStyle: 'su' as const,
      showBackCoverHallName: true,
      showBackCoverSeal: true,
      showBackCoverCustodyNote: true,
      publishingMeta: {
        showBackCoverHallName: true,
        showBackCoverSeal: true,
        showBackCoverCustodyNote: true,
      },
    };
    expect(isCanvasComponentHidden(eyebrowSpec, enabledLayout)).toBe(false);
    expect(isCanvasComponentHidden(sealSpec, enabledLayout)).toBe(false);
    expect(isCanvasComponentHidden(custodySpec, enabledLayout)).toBe(false);
  });

  it('新建标准文本组件默认正文为「文本组件」（ADR-0224）', () => {
    const textDef = BOOK_WIDGET_DEFINITIONS.find((d) => d.type === 'text')!;
    const widget = textDef.createDefault('w-text-1');
    expect(widget.body).toBe('文本组件');
  });

  it('useBookSidebarSlotStore 同步子节点选中态用于侧栏单高亮收敛（ADR-0224）', () => {
    const store = useBookSidebarSlotStore.getState();
    store.setActiveItemKey('book-1', 'node:art-1');
    expect(useBookSidebarSlotStore.getState().activeItemBookId).toBe('book-1');
    expect(useBookSidebarSlotStore.getState().activeItemKey).toBe('node:art-1');
    store.setActiveItemKey('book-1', null);
    expect(useBookSidebarSlotStore.getState().activeItemKey).toBeNull();

    const beforeVersion = useBookSidebarSlotStore.getState().historyVersion;
    store.bumpHistoryVersion();
    expect(useBookSidebarSlotStore.getState().historyVersion).toBe(beforeVersion + 1);
  });

});
