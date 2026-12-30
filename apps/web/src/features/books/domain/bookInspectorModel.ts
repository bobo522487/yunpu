import type { ArticleDocument } from '../../articles/types';
import type { BookContextualSettingsSection } from '../workbench';
import type { FrontMatterSurfaceMode } from '../workbench/FrontMatterSettingsForm';
import type {
  BookLayoutConfig,
  BookRecord,
  CatalogArticleNode,
  CatalogCanvasPageNode,
  CatalogChapterNode,
  CatalogLineageNode,
  CompiledPage,
  FixedBookPageKey,
  FrontMatterBgPageKey,
} from '../types';
import {
  resolveCanvasComponentSpec,
  resolveClickableCanvasSpecsForTarget,
  type CanvasComponentSpec,
} from './bookCanvasComponentRegistry';
import { parseSelectedCanvasItem } from './pageWidgetHost';
import { resolveFixedPageKeyFromTarget } from './bookFocusedCanvas';
import { resolveBookStylePreset } from './bookLayoutPresets';
import {
  findCatalogNode,
  resolveArticleFromStorageMap,
  resolveTargetBreadcrumb,
  type BookWorkspaceTarget,
} from './bookWorkspaceSelection';

export interface BookInspectorInput {
  projectId: string;
  book: BookRecord;
  layout: BookLayoutConfig;
  compiledPages: readonly CompiledPage[];
  target: BookWorkspaceTarget;
  articlesByKey: Record<string, ArticleDocument>;
  selectedComponentId?: string | null;
  canEditFamilyLayout?: boolean;
}

export type BookInspectorUpperPane =
  | {
      kind: 'component_detail';
      spec: CanvasComponentSpec;
    }
  | {
      kind: 'front_matter_widget';
      pageKey: FrontMatterBgPageKey;
      widgetId: string;
    }
  | {
      kind: 'canvas_page';
      node: CatalogCanvasPageNode;
      selectedWidgetId: string | null;
    }
  | {
      kind: 'canvas_page_missing';
    }
  | {
      kind: 'article';
      node: CatalogArticleNode;
      articleDoc: ArticleDocument;
      volumeTitle: string;
      chapterTitle?: string;
      pageRangeLabel: string;
    }
  | {
      kind: 'article_missing';
      nodeId: string;
    }
  | {
      kind: 'blank_spacer';
    }
  | {
      kind: 'lineage_node';
      node: CatalogLineageNode;
    }
  | {
      kind: 'lineage_node_missing';
    }
  | {
      kind: 'chapter';
      chapter: CatalogChapterNode;
      volumeId: string;
    }
  | {
      kind: 'chapter_missing';
    }
  | {
      kind: 'family_style';
      mode: 'toc' | 'index' | 'lineage_tree' | 'lineage_table';
      editable: boolean;
      sectionPageCount: number;
      presetName: string;
    }
  | {
      kind: 'settings_page';
      contextSection: BookContextualSettingsSection;
      isFrontMatterPage: boolean;
      frontMatterSurfaceMode: FrontMatterSurfaceMode;
      showGlobalFamilyFooter: boolean;
    };

export type BookInspectorBreadcrumb = ReturnType<typeof resolveTargetBreadcrumb>;

export interface BookInspectorState {
  breadcrumb: BookInspectorBreadcrumb;
  fixedPageKey: FixedBookPageKey | null;
  /** 下半区常驻可折叠「组件清单」；无可点击组件的页面自动为空数组（ADR-0206） */
  bottomComponents: readonly CanvasComponentSpec[];
  /** 上半区互斥视图模型：页面设置 与 组件设置 严格互斥 */
  upperPane: BookInspectorUpperPane;
}

export type InspectorEscapeAction =
  | { type: 'none' }
  | { type: 'clear_component' }
  | { type: 'clear_canvas_widget'; nodeId: string };

function formatArticlePageRange(
  compiledPages: readonly CompiledPage[],
  nodeId: string,
): string {
  const matching = compiledPages.filter(
    (p) => p.type === 'article' && p.sourceNodeId === nodeId,
  );
  if (matching.length === 0) return '未编排页码';
  const firstNo = matching[0]!.pageNo;
  const lastNo = matching[matching.length - 1]!.pageNo;
  return firstNo === lastNo ? `第 ${firstNo} 页` : `第 ${firstNo}–${lastNo} 页`;
}

function countFamilyStylePages(
  compiledPages: readonly CompiledPage[],
  target: Extract<
    BookWorkspaceTarget,
    { kind: 'toc' | 'index' | 'lineage_tree' | 'lineage_table' }
  >,
): number {
  return compiledPages.filter((p) => {
    if (target.kind === 'toc') return p.type === 'toc';
    if (target.kind === 'index') return p.type === 'lineage_index';
    if (target.kind === 'lineage_tree') {
      return (
        p.type === 'lineage_tree' &&
        (!target.nodeId || p.sourceNodeId === target.nodeId)
      );
    }
    return (
      p.type === 'lineage_table' &&
      (!target.nodeId || p.sourceNodeId === target.nodeId)
    );
  }).length;
}

/**
 * 谱书右侧属性检查器深模块（ADR-0206）：
 * 将目标节点、画布组件选中态与权限收敛为单一不可变视图模型，
 * 供 UI 适配器直接渲染并作为纯域测试的唯一接口面。
 */
export function resolveBookInspectorState(
  input: BookInspectorInput,
): BookInspectorState {
  const {
    projectId,
    book,
    layout,
    compiledPages,
    target,
    articlesByKey,
    selectedComponentId = null,
    canEditFamilyLayout = false,
  } = input;

  const breadcrumb = resolveTargetBreadcrumb(target, book, articlesByKey);
  const fixedPageKey = resolveFixedPageKeyFromTarget(target);
  const bottomComponents = resolveClickableCanvasSpecsForTarget(target);

  const parsedSelection = parseSelectedCanvasItem(selectedComponentId);
  const spec =
    parsedSelection?.kind === 'spec'
      ? resolveCanvasComponentSpec(parsedSelection.specId)
      : null;
  const focusedCanvasSpec =
    spec?.category === 'front_matter_field' ? spec : null;

  // 1. 互斥优先：选中画布组件时，上半区仅展示「组件设置」（不与页面设置并存）
  if (
    target.kind === 'front_matter' &&
    parsedSelection?.kind === 'widget'
  ) {
    return {
      breadcrumb,
      fixedPageKey,
      bottomComponents,
      upperPane: {
        kind: 'front_matter_widget',
        pageKey: target.pageKey,
        widgetId: parsedSelection.widgetId,
      },
    };
  }

  if (focusedCanvasSpec && target.kind !== 'canvas_page') {
    return {
      breadcrumb,
      fixedPageKey,
      bottomComponents,
      upperPane: {
        kind: 'component_detail',
        spec: focusedCanvasSpec,
      },
    };
  }

  // 2. 自由组件页
  if (target.kind === 'canvas_page') {
    const found = findCatalogNode(book, target.nodeId);
    const canvasNode =
      found?.leaf?.nodeType === 'canvas_page' ? found.leaf : null;
    return {
      breadcrumb,
      fixedPageKey,
      bottomComponents,
      upperPane: canvasNode
        ? {
            kind: 'canvas_page',
            node: canvasNode,
            selectedWidgetId: target.widgetId ?? null,
          }
        : { kind: 'canvas_page_missing' },
    };
  }

  // 3. 谱文页（流式篇目）
  if (target.kind === 'article') {
    const found = findCatalogNode(book, target.nodeId);
    const articleNode =
      found?.leaf?.nodeType === 'article' ? found.leaf : null;
    const articleDoc = resolveArticleFromStorageMap(
      projectId,
      target.articleId,
      articlesByKey,
    );
    if (!articleNode || !articleDoc) {
      return {
        breadcrumb,
        fixedPageKey,
        bottomComponents,
        upperPane: { kind: 'article_missing', nodeId: target.nodeId },
      };
    }
    return {
      breadcrumb,
      fixedPageKey,
      bottomComponents,
      upperPane: {
        kind: 'article',
        node: articleNode,
        articleDoc,
        volumeTitle: found?.volume.title ?? '正文',
        chapterTitle: found?.chapter?.title,
        pageRangeLabel: formatArticlePageRange(compiledPages, target.nodeId),
      },
    };
  }

  // 4. 自动补白页
  if (target.kind === 'blank_spacer') {
    return {
      breadcrumb,
      fixedPageKey,
      bottomComponents,
      upperPane: { kind: 'blank_spacer' },
    };
  }

  // 5. 世系支系主行
  if (target.kind === 'lineage_node') {
    const found = findCatalogNode(book, target.nodeId);
    const foundNode = found?.leaf?.nodeType === 'lineage' ? found.leaf : null;
    return {
      breadcrumb,
      fixedPageKey,
      bottomComponents,
      upperPane: foundNode
        ? { kind: 'lineage_node', node: foundNode }
        : { kind: 'lineage_node_missing' },
    };
  }

  // 6. 章节节点
  if (target.kind === 'chapter') {
    const chapter = findCatalogNode(book, target.chapterId)?.chapter ?? null;
    return {
      breadcrumb,
      fixedPageKey,
      bottomComponents,
      upperPane: chapter
        ? { kind: 'chapter', chapter, volumeId: target.volumeId }
        : { kind: 'chapter_missing' },
    };
  }

  // 7. 家族体例驱动的自动生成页（总目 / 检索表 / 世系图 / 世系表）
  if (
    target.kind === 'toc' ||
    target.kind === 'index' ||
    target.kind === 'lineage_tree' ||
    target.kind === 'lineage_table'
  ) {
    const activePreset = resolveBookStylePreset(layout);
    return {
      breadcrumb,
      fixedPageKey,
      bottomComponents,
      upperPane: {
        kind: 'family_style',
        mode: target.kind,
        editable: canEditFamilyLayout,
        sectionPageCount: countFamilyStylePages(compiledPages, target),
        presetName: activePreset.name,
      },
    };
  }

  // 8. 装帧页面与全书设置页（装帧页采用 page_visual 模式，仅展示非画布点击的页面视觉属性）
  const contextSection: BookContextualSettingsSection =
    target.kind === 'front_matter' ? target.pageKey : target.kind;
  const isFrontMatterPage = target.kind === 'front_matter';

  return {
    breadcrumb,
    fixedPageKey,
    bottomComponents,
    upperPane: {
      kind: 'settings_page',
      contextSection,
      isFrontMatterPage,
      frontMatterSurfaceMode: isFrontMatterPage ? 'page_visual' : 'full',
      showGlobalFamilyFooter: contextSection === 'global' && canEditFamilyLayout,
    },
  };
}

/**
 * 解析按下 Esc 键时的退回动作（从组件设置退回页面设置）。
 */
export function resolveInspectorEscapeAction(
  state: BookInspectorState,
): InspectorEscapeAction {
  if (
    state.upperPane.kind === 'component_detail' ||
    state.upperPane.kind === 'front_matter_widget'
  ) {
    return { type: 'clear_component' };
  }
  if (
    state.upperPane.kind === 'canvas_page' &&
    state.upperPane.selectedWidgetId
  ) {
    return { type: 'clear_canvas_widget', nodeId: state.upperPane.node.id };
  }
  return { type: 'none' };
}
