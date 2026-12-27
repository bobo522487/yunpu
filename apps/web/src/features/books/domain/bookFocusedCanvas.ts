import type { BookRecord, CompiledPage, FixedBookPageKey } from '../types';
import { findCatalogNode, type BookWorkspaceTarget } from './bookWorkspaceSelection';

export interface FocusedCanvasSlice {
  /** 当前选中页面节点对应的编译页列表（编辑态仅聚焦此切片，不越界串页） */
  pages: CompiledPage[];
  /** 每个切片页在整本谱书中的 1-based 物理页码（用于篇内连续流页签标尺，ADR-0205） */
  globalPageNumbers: number[];
  /** 是否为流式篇目（长谱文、世系、总目、检索表等由单一逻辑节点动态溢页的篇目，ADR-0205） */
  isFlowSection: boolean;
  /** 进入该切片时的默认激活子页下标（例如封底默认落在封四而非封三内衬） */
  defaultSubIndex: number;
  /** 切片标题 */
  label: string;
  /** 目标页面已启用但尚无编译内容时的提示文案（如尚未加入世系时的检索表） */
  emptyHint?: string;
}

const SUB_PAGE_TYPE_LABELS: Partial<Record<CompiledPage['type'], string>> = {
  cover: '封面（封一）',
  cover_inside: '封二内衬',
  title_page: '扉页正面',
  copyright: '版权牌记',
  back_cover_inside: '封三内衬',
  back_cover: '封底（封四）',
  toc: '总目',
  lineage_index: '检索表',
};

/** 为单页聚焦编辑画布底部切换条生成可读面/页标签（ADR-0204）。 */
export function getFocusedSubPageLabel(
  page: CompiledPage,
  index: number,
  total: number,
): string {
  const fixed = SUB_PAGE_TYPE_LABELS[page.type];
  if (fixed && total <= 2) {
    return fixed;
  }
  return `第 ${index + 1} / ${total} 页`;
}

/** 为篇内连续流页签标尺生成页面角色标签（起首页 / 续页，ADR-0205）。 */
export function getFocusedPageRoleLabel(
  page: CompiledPage,
  index: number,
  total: number,
  isFlowSection: boolean,
): string {
  if (isFlowSection) {
    if (total <= 1) return '单页';
    return index === 0 ? '起首页' : '续页';
  }
  return SUB_PAGE_TYPE_LABELS[page.type] ?? '定页';
}

/** 篇内连续流画布视口窗口挂载判断（默认挂载可见页 ±2 页，保障 50+ 页零卡顿，ADR-0205）。 */
export function shouldMountFlowPage(
  pageIndex: number,
  activeIndex: number,
  windowRadius = 2,
): boolean {
  return Math.abs(pageIndex - activeIndex) <= windowRadius;
}

function pickCompiledSlice(
  compiledPages: readonly CompiledPage[],
  predicate: (page: CompiledPage) => boolean,
): { pages: CompiledPage[]; globalPageNumbers: number[] } {
  const pages: CompiledPage[] = [];
  const globalPageNumbers: number[] = [];
  for (let i = 0; i < compiledPages.length; i += 1) {
    const page = compiledPages[i];
    if (predicate(page)) {
      pages.push(page);
      globalPageNumbers.push(i + 1);
    }
  }
  return { pages, globalPageNumbers };
}

/** 将固定页 key 映射为工作台选中目标。 */
export function resolveTargetForFixedPage(
  pageKey: FixedBookPageKey,
): BookWorkspaceTarget {
  switch (pageKey) {
    case 'cover':
      return { kind: 'front_matter', pageKey: 'cover' };
    case 'title_page':
      return { kind: 'front_matter', pageKey: 'title_page' };
    case 'back_cover':
      return { kind: 'front_matter', pageKey: 'back_cover' };
    case 'toc':
      return { kind: 'toc' };
    case 'index':
      return { kind: 'index' };
  }
}

/** 将工作台选中目标解析为对应的固定页 key（若为固定页）。 */
export function resolveFixedPageKeyFromTarget(
  target: BookWorkspaceTarget,
): FixedBookPageKey | null {
  if (target.kind === 'front_matter') {
    if (target.pageKey === 'cover' || target.pageKey === 'cover_inside') {
      return 'cover';
    }
    if (target.pageKey === 'title_page' || target.pageKey === 'copyright') {
      return 'title_page';
    }
    if (
      target.pageKey === 'back_cover' ||
      target.pageKey === 'back_cover_inside'
    ) {
      return 'back_cover';
    }
  }
  if (target.kind === 'toc') return 'toc';
  if (target.kind === 'index') return 'index';
  return null;
}

/**
 * 单页聚焦 / 流式篇内连续编辑画布切片解析器（ADR-0204 / ADR-0205）：
 * 根据左侧页面树选中的 target，从整书 compiledPages 中提取仅属于该节点的页面子集与全书物理页码。
 */
export function resolveFocusedCanvasPages(
  compiledPages: readonly CompiledPage[],
  target: BookWorkspaceTarget,
  book: BookRecord | null,
): FocusedCanvasSlice {
  if (compiledPages.length === 0) {
    return {
      pages: [],
      globalPageNumbers: [],
      isFlowSection: false,
      defaultSubIndex: 0,
      label: '空白谱书',
    };
  }

  if (target.kind === 'front_matter') {
    if (target.pageKey === 'cover' || target.pageKey === 'cover_inside') {
      const picked = pickCompiledSlice(
        compiledPages,
        (p) => p.type === 'cover' || p.type === 'cover_inside',
      );
      const preferredIdx =
        target.pageKey === 'cover_inside'
          ? Math.max(
              0,
              picked.pages.findIndex((p) => p.type === 'cover_inside'),
            )
          : 0;
      return {
        ...picked,
        isFlowSection: false,
        defaultSubIndex: preferredIdx,
        label: target.pageKey === 'cover_inside' ? '封二内衬' : '封面',
      };
    }
    if (target.pageKey === 'title_page' || target.pageKey === 'copyright') {
      const picked = pickCompiledSlice(
        compiledPages,
        (p) => p.type === 'title_page' || p.type === 'copyright',
      );
      const preferredIdx =
        target.pageKey === 'copyright'
          ? Math.max(
              0,
              picked.pages.findIndex((p) => p.type === 'copyright'),
            )
          : 0;
      return {
        ...picked,
        isFlowSection: false,
        defaultSubIndex: preferredIdx,
        label: target.pageKey === 'copyright' ? '版权牌记' : '扉页',
      };
    }
    const picked = pickCompiledSlice(
      compiledPages,
      (p) => p.type === 'back_cover_inside' || p.type === 'back_cover',
    );
    const preferredIdx =
      target.pageKey === 'back_cover_inside'
        ? Math.max(
            0,
            picked.pages.findIndex((p) => p.type === 'back_cover_inside'),
          )
        : Math.max(
            0,
            picked.pages.findIndex((p) => p.type === 'back_cover'),
          );
    return {
      ...picked,
      isFlowSection: false,
      defaultSubIndex: preferredIdx,
      label: target.pageKey === 'back_cover_inside' ? '封三内衬' : '封底',
    };
  }

  if (target.kind === 'toc') {
    const picked = pickCompiledSlice(compiledPages, (p) => p.type === 'toc');
    return {
      ...picked,
      isFlowSection: true,
      defaultSubIndex: 0,
      label: '总目',
      emptyHint:
        picked.pages.length === 0
          ? '加入谱文或世系后，总目会自动汇总全部目录项。'
          : undefined,
    };
  }

  if (target.kind === 'index') {
    const picked = pickCompiledSlice(
      compiledPages,
      (p) => p.type === 'lineage_index',
    );
    return {
      ...picked,
      isFlowSection: true,
      defaultSubIndex: 0,
      label: '检索表',
      emptyHint:
        picked.pages.length === 0
          ? '检索表已启用；请先添加至少一个世系页面，系统会自动生成族人检索表。'
          : undefined,
    };
  }

  if (target.kind === 'article') {
    const picked = pickCompiledSlice(
      compiledPages,
      (p) => p.type === 'article' && p.sourceNodeId === target.nodeId,
    );
    return {
      ...picked,
      isFlowSection: true,
      defaultSubIndex: 0,
      label: picked.pages[0]?.title || picked.pages[0]?.banxinTitle || '谱文页',
      emptyHint:
        picked.pages.length === 0
          ? '该谱文暂无可排版内容，可前往谱文库补充正文。'
          : undefined,
    };
  }

  if (target.kind === 'canvas_page') {
    const picked = pickCompiledSlice(
      compiledPages,
      (p) => p.type === 'canvas_page' && p.sourceNodeId === target.nodeId,
    );
    return {
      ...picked,
      isFlowSection: false,
      defaultSubIndex: 0,
      label: picked.pages[0]?.title || '组件页',
    };
  }

  if (target.kind === 'lineage_node') {
    const picked = pickCompiledSlice(
      compiledPages,
      (p) => p.sourceNodeId === target.nodeId,
    );
    return {
      ...picked,
      isFlowSection: true,
      defaultSubIndex: 0,
      label: picked.pages[0]?.title || '世系页',
      emptyHint:
        picked.pages.length === 0
          ? '该世系支系暂无可排版的族人数据。'
          : undefined,
    };
  }

  if (target.kind === 'lineage_tree') {
    const picked = pickCompiledSlice(
      compiledPages,
      (p) =>
        p.type === 'lineage_tree' &&
        (!target.nodeId || p.sourceNodeId === target.nodeId),
    );
    return {
      ...picked,
      isFlowSection: true,
      defaultSubIndex: 0,
      label: '世系图',
      emptyHint:
        picked.pages.length === 0 ? '当前支系未开启世系图输出。' : undefined,
    };
  }

  if (target.kind === 'lineage_table') {
    const picked = pickCompiledSlice(
      compiledPages,
      (p) =>
        p.type === 'lineage_table' &&
        (!target.nodeId || p.sourceNodeId === target.nodeId),
    );
    return {
      ...picked,
      isFlowSection: true,
      defaultSubIndex: 0,
      label: '世系表',
      emptyHint:
        picked.pages.length === 0 ? '当前支系未开启世系表输出。' : undefined,
    };
  }

  if (target.kind === 'chapter' && book) {
    const found = findCatalogNode(book, target.chapterId)?.chapter;
    const childIds = new Set((found?.children ?? []).map((c) => c.id));
    const picked = pickCompiledSlice(
      compiledPages,
      (p) => Boolean(p.sourceNodeId && childIds.has(p.sourceNodeId)),
    );
    return {
      pages: picked.pages.length > 0 ? picked.pages : [compiledPages[0]!],
      globalPageNumbers:
        picked.globalPageNumbers.length > 0 ? picked.globalPageNumbers : [1],
      isFlowSection: picked.pages.length > 1,
      defaultSubIndex: 0,
      label: found?.title || '章节',
    };
  }

  return {
    pages: [compiledPages[0]!],
    globalPageNumbers: [1],
    isFlowSection: false,
    defaultSubIndex: 0,
    label: compiledPages[0]?.title || '全书设置',
  };
}
