import type { FrontMatterBgPageKey } from '@yunpu/shared';
import { makeArticleStorageKey } from '../../articles/articleData';
import type { ArticleDocument } from '../../articles/types';
import type {
  BookLayoutConfig,
  BookRecord,
  CatalogChapterNode,
  CatalogLeafNode,
  CatalogLineageNode,
  CatalogVolume,
  CompiledPage,
} from '../types';
import { getCatalogVolumes } from './bookCatalog';
import { resolveBookLayoutOptions } from './bookLayoutPresets';
import type {
  BookWorkspaceSearch,
  BookWorkspaceUrlTarget,
} from './bookWorkspaceStep';

export type BookWorkspaceTarget =
  | { kind: 'global' }
  | { kind: 'front_matter'; pageKey: FrontMatterBgPageKey }
  | { kind: 'blank_spacer' }
  | { kind: 'toc' }
  | { kind: 'index' }
  | { kind: 'article'; nodeId: string; articleId: string }
  | { kind: 'chapter'; volumeId: string; chapterId: string }
  | { kind: 'lineage_node'; nodeId: string }
  | { kind: 'lineage_tree'; nodeId?: string }
  | { kind: 'lineage_table'; nodeId?: string }
  | { kind: 'canvas_page'; nodeId: string; widgetId?: string };

const FRONT_MATTER_KEYS: ReadonlySet<string> = new Set<FrontMatterBgPageKey>([
  'cover',
  'cover_inside',
  'title_page',
  'copyright',
  'back_cover_inside',
  'back_cover',
]);

function isFrontMatterBgPageKey(value: string): value is FrontMatterBgPageKey {
  return FRONT_MATTER_KEYS.has(value);
}

export function findCatalogNode(
  book: BookRecord,
  nodeId: string,
): {
  volume: CatalogVolume;
  leaf?: CatalogLeafNode;
  chapter?: CatalogChapterNode;
} | null {
  for (const volume of getCatalogVolumes(book.sections)) {
    for (const item of volume.items) {
      if (item.id === nodeId) {
        if (item.nodeType === 'chapter') {
          return { volume, chapter: item };
        }
        return { volume, leaf: item };
      }
      if (item.nodeType === 'chapter') {
        const child = item.children.find((c) => c.id === nodeId);
        if (child) {
          return { volume, chapter: item, leaf: child };
        }
      }
    }
  }
  return null;
}

/**
 * 将工作台 URL 搜索参数解析为初始选中节点（ADR-0188）：
 * - `?target=global` 或旧链接 `?panel=layout` → 全局设置；
 * - 旧链接 `?panel=cover` → 封一；
 * - 其他默认封一。
 */
export function resolveInitialWorkspaceTarget(
  search: Pick<BookWorkspaceSearch, 'target' | 'panel'>,
): BookWorkspaceTarget {
  if (search.target === 'global' || search.panel === 'layout') {
    return { kind: 'global' };
  }
  if (search.target === 'toc') return { kind: 'toc' };
  if (search.target === 'index') return { kind: 'index' };
  if (search.target === 'blank_spacer') return { kind: 'blank_spacer' };
  if (search.target === 'lineage_tree') return { kind: 'lineage_tree' };
  if (search.target === 'lineage_table') return { kind: 'lineage_table' };
  if (search.target && isFrontMatterBgPageKey(search.target)) {
    return { kind: 'front_matter', pageKey: search.target };
  }
  if (search.panel === 'cover') {
    return { kind: 'front_matter', pageKey: 'cover' };
  }
  return { kind: 'front_matter', pageKey: 'cover' };
}

/** 从 `articlesByKey`（键为 `makeArticleStorageKey(projectId, articleId)`）安全查找谱文，兼容裸 `articleId` 键。 */
export function resolveArticleFromStorageMap(
  projectId: string | undefined,
  articleId: string,
  articlesByKey: Record<string, ArticleDocument>,
): ArticleDocument | undefined {
  if (!articleId) return undefined;
  return (
    (projectId ? articlesByKey[makeArticleStorageKey(projectId, articleId)] : undefined) ??
    articlesByKey[articleId]
  );
}

/** 将内部 target 编码为简洁 URL target 参数（仅对稳定固定节点写回 URL）。 */
export function serializeWorkspaceTargetParam(
  target: BookWorkspaceTarget,
): BookWorkspaceUrlTarget | undefined {
  switch (target.kind) {
    case 'global':
      return 'global';
    case 'front_matter':
      return target.pageKey;
    case 'toc':
      return 'toc';
    case 'index':
      return 'index';
    case 'blank_spacer':
      return 'blank_spacer';
    case 'lineage_tree':
      return 'lineage_tree';
    case 'lineage_table':
      return 'lineage_table';
    default:
      return undefined;
  }
}

/** 将内部 target 中的谱文目录节点编码为 URL `node` 参数（用于谱文库返回原位与刷新保持，ADR-0196）。 */
export function serializeWorkspaceNodeParam(
  target: BookWorkspaceTarget,
): string | undefined {
  return target.kind === 'article' || target.kind === 'canvas_page'
    ? target.nodeId
    : undefined;
}

/** 根据 URL `node` 参数在当前谱书中解析出精确目标节点（找不到返回 null，由调用方静默回退）。 */
export function resolveWorkspaceTargetFromNodeId(
  book: BookRecord,
  nodeId: string | undefined,
): BookWorkspaceTarget | null {
  if (!nodeId) return null;
  const found = findCatalogNode(book, nodeId);
  if (!found) return null;
  if (found.leaf?.nodeType === 'article') {
    return {
      kind: 'article',
      nodeId: found.leaf.id,
      articleId: found.leaf.sourceArticleId,
    };
  }
  if (found.leaf?.nodeType === 'lineage') {
    return { kind: 'lineage_node', nodeId: found.leaf.id };
  }
  if (found.leaf?.nodeType === 'canvas_page') {
    return { kind: 'canvas_page', nodeId: found.leaf.id };
  }
  if (found.chapter) {
    return {
      kind: 'chapter',
      volumeId: found.volume.id,
      chapterId: found.chapter.id,
    };
  }
  return null;
}

/** 将左侧清单 key（binding:* / node:* / chapter:*）解析为精确上下文选区。 */
export function resolveTargetFromChecklistKey(
  key: string,
  book: BookRecord,
): BookWorkspaceTarget {
  if (key.startsWith('binding:')) {
    const raw = key.slice('binding:'.length);
    const base = raw.split('-')[0] ?? raw;
    if (base === 'toc') return { kind: 'toc' };
    if (base === 'index') return { kind: 'index' };
    if (base === 'blank_spacer') return { kind: 'blank_spacer' };
    if (isFrontMatterBgPageKey(base)) {
      return { kind: 'front_matter', pageKey: base };
    }
    return { kind: 'front_matter', pageKey: 'cover' };
  }

  if (key.startsWith('chapter:')) {
    const rest = key.slice('chapter:'.length);
    const sep = rest.indexOf(':');
    if (sep > 0) {
      return {
        kind: 'chapter',
        volumeId: rest.slice(0, sep),
        chapterId: rest.slice(sep + 1),
      };
    }
  }

  if (key.startsWith('node:')) {
    const rest = key.slice('node:'.length);
    if (rest.endsWith(':tree')) {
      return { kind: 'lineage_tree', nodeId: rest.slice(0, -5) };
    }
    if (rest.endsWith(':table')) {
      return { kind: 'lineage_table', nodeId: rest.slice(0, -6) };
    }
    const found = findCatalogNode(book, rest);
    if (found?.leaf?.nodeType === 'article') {
      return {
        kind: 'article',
        nodeId: found.leaf.id,
        articleId: found.leaf.sourceArticleId,
      };
    }
    if (found?.leaf?.nodeType === 'lineage') {
      return { kind: 'lineage_node', nodeId: found.leaf.id };
    }
    if (found?.leaf?.nodeType === 'canvas_page') {
      return { kind: 'canvas_page', nodeId: found.leaf.id };
    }
  }

  return { kind: 'global' };
}

/** 判断清单装帧行 key（如 binding:cover-1）是否与目标高亮 key（如 binding:cover）匹配。 */
export function matchesChecklistItemKey(
  itemKey: string,
  activeKey: string | null,
): boolean {
  if (!activeKey) return false;
  if (itemKey === activeKey) return true;
  if (itemKey.startsWith('binding:') && activeKey.startsWith('binding:')) {
    return itemKey.split('-')[0] === activeKey.split('-')[0];
  }
  return false;
}

/** 将上下文选区反查为左侧清单高亮 key前缀。 */
export function resolveChecklistKeyFromTarget(
  target: BookWorkspaceTarget,
): string | null {
  switch (target.kind) {
    case 'global':
      return null;
    case 'front_matter':
      return `binding:${target.pageKey}`;
    case 'blank_spacer':
      return 'binding:blank_spacer';
    case 'toc':
      return 'binding:toc';
    case 'index':
      return 'binding:index';
    case 'article':
    case 'lineage_node':
    case 'canvas_page':
      return `node:${target.nodeId}`;
    case 'lineage_tree':
      return target.nodeId ? `node:${target.nodeId}:tree` : null;
    case 'lineage_table':
      return target.nodeId ? `node:${target.nodeId}:table` : null;
    case 'chapter':
      return `chapter:${target.volumeId}:${target.chapterId}`;
  }
}

const FRONT_MATTER_BREADCRUMBS: Record<
  FrontMatterBgPageKey,
  { section: string; title: string }
> = {
  cover: { section: '封面', title: '封面（封一）' },
  cover_inside: { section: '封面', title: '内页（封二）' },
  title_page: { section: '扉页', title: '扉页（正面）' },
  copyright: { section: '扉页', title: '扉页（反面）' },
  back_cover_inside: { section: '封底', title: '内页（封三）' },
  back_cover: { section: '封底', title: '封底（封四）' },
};

export function resolveTargetBreadcrumb(
  target: BookWorkspaceTarget,
  book: BookRecord,
  articlesByKey: Record<string, ArticleDocument>,
): { section: string; title: string; scopeBadge?: string } {
  switch (target.kind) {
    case 'global':
      return { section: '谱书设置', title: '全局参数' };
    case 'front_matter':
      return FRONT_MATTER_BREADCRUMBS[target.pageKey];
    case 'blank_spacer':
      return { section: '封底', title: '空白衬页' };
    case 'toc':
      return { section: '目录', title: '目录样式' };
    case 'index':
      return { section: '索引', title: '检索表设置' };
    case 'lineage_tree':
      return {
        section: '世系',
        title: '世系图设置',
        scopeBadge: '作用于全书世系图',
      };
    case 'lineage_table':
      return {
        section: '世系',
        title: '世系表设置',
        scopeBadge: '作用于全书世系表',
      };
    case 'lineage_node': {
      const found = findCatalogNode(book, target.nodeId);
      const leaf = found?.leaf;
      const label =
        leaf?.nodeType === 'lineage'
          ? leaf.totalTitle || leaf.eyebrowTitle || leaf.chartName || '支系'
          : '支系';
      return { section: '世系', title: label };
    }
    case 'article': {
      const found = findCatalogNode(book, target.nodeId);
      const doc = resolveArticleFromStorageMap(
        book.projectId,
        target.articleId,
        articlesByKey,
      );
      const title =
        doc?.title ||
        (found?.leaf?.nodeType === 'article'
          ? found.leaf.displayTitle || found.leaf.sourceTitle
          : '') ||
        '未命名谱文';
      return { section: found?.volume.title || '正文', title };
    }
    case 'chapter': {
      const found = findCatalogNode(book, target.chapterId);
      return {
        section: found?.volume.title || '正文',
        title: found?.chapter?.title || '章节',
      };
    }
    case 'canvas_page': {
      const found = findCatalogNode(book, target.nodeId);
      const title =
        found?.leaf?.nodeType === 'canvas_page'
          ? found.leaf.displayTitle || '自定义组件页'
          : '自定义组件页';
      return { section: found?.volume.title || '正文', title };
    }
  }
}

export interface LineageNodeOutputState {
  styleHasChart: boolean;
  effectiveDiaoxianEnabled: boolean;
  effectiveShixiEnabled: boolean;
  needsEnableLayoutDiaoxian: boolean;
  needsEnableLayoutShixi: boolean;
}

/**
 * 解析单册支系节点「世系图 / 世系表」的真实生效开关状态：
 * - 体例不支持世系图（如谍记体）时 `styleHasChart = false`；
 * - 若体例支持但整书版式关闭了 `showDiaoxian` / `showShixi`，打开支系开关时需同步补开整书覆写，避免死锁。
 */
export function resolveLineageNodeOutputState(
  node: Pick<CatalogLineageNode, 'diaoxianConfig' | 'shixiConfig'>,
  layout: BookLayoutConfig,
): LineageNodeOutputState {
  const resolved = resolveBookLayoutOptions(layout);
  const styleHasChart = resolved.styleCapabilities.hasChart;
  return {
    styleHasChart,
    effectiveDiaoxianEnabled:
      styleHasChart && resolved.showDiaoxian && node.diaoxianConfig.enabled,
    effectiveShixiEnabled: resolved.showShixi && node.shixiConfig.enabled,
    needsEnableLayoutDiaoxian: styleHasChart && !resolved.showDiaoxian,
    needsEnableLayoutShixi: !resolved.showShixi,
  };
}

/**
 * 将中央成书预览画布当前可见的编译页反查为对应的工作台上下文选区（ADR-0196）：
 * 用于画布翻页与左右两栏（书目大纲 + 上下文属性栏）的双向联动。
 */
export function resolveTargetFromCompiledPage(
  page: CompiledPage | undefined,
  book: BookRecord,
): BookWorkspaceTarget | null {
  if (!page) return null;
  switch (page.type) {
    case 'cover':
    case 'cover_inside':
    case 'title_page':
    case 'copyright':
    case 'back_cover_inside':
    case 'back_cover':
      return { kind: 'front_matter', pageKey: page.type };
    case 'blank_spacer':
      return { kind: 'blank_spacer' };
    case 'toc':
      return { kind: 'toc' };
    case 'lineage_index':
      return { kind: 'index' };
    case 'lineage_tree':
      return { kind: 'lineage_tree', nodeId: page.sourceNodeId };
    case 'lineage_table':
      return { kind: 'lineage_table', nodeId: page.sourceNodeId };
    case 'article': {
      if (page.sourceNodeId) {
        const found = findCatalogNode(book, page.sourceNodeId);
        if (found?.leaf?.nodeType === 'article') {
          return {
            kind: 'article',
            nodeId: found.leaf.id,
            articleId: found.leaf.sourceArticleId,
          };
        }
      }
      return null;
    }
    case 'canvas_page': {
      if (page.sourceNodeId) {
        const found = findCatalogNode(book, page.sourceNodeId);
        if (found?.leaf?.nodeType === 'canvas_page') {
          return { kind: 'canvas_page', nodeId: found.leaf.id };
        }
      }
      return null;
    }
    default:
      return null;
  }
}

export function isSameWorkspaceTarget(
  a: BookWorkspaceTarget,
  b: BookWorkspaceTarget,
): boolean {
  if (a.kind !== b.kind) return false;
  if (a.kind === 'front_matter' && b.kind === 'front_matter') {
    return a.pageKey === b.pageKey;
  }
  if (a.kind === 'article' && b.kind === 'article') {
    return a.nodeId === b.nodeId && a.articleId === b.articleId;
  }
  if (a.kind === 'chapter' && b.kind === 'chapter') {
    return a.chapterId === b.chapterId && a.volumeId === b.volumeId;
  }
  if (a.kind === 'lineage_node' && b.kind === 'lineage_node') {
    return a.nodeId === b.nodeId;
  }
  if (a.kind === 'canvas_page' && b.kind === 'canvas_page') {
    return (
      a.nodeId === b.nodeId && (a.widgetId ?? null) === (b.widgetId ?? null)
    );
  }
  if (
    (a.kind === 'lineage_tree' && b.kind === 'lineage_tree') ||
    (a.kind === 'lineage_table' && b.kind === 'lineage_table')
  ) {
    return a.nodeId === b.nodeId;
  }
  return true;
}
