import type { FlattenedItem, TreeItem } from '@/components/common/Tree/types';
import type { ArticleDocument } from '../../articles/types';
import type { BookArticleAuditIssue, BookLineageAuditIssue } from './bookArticleAudit';
import {
  resolveFixedInToc,
  resolveFixedLabel,
  resolveTopLevelCatalogOrder,
  resolveVolumeInToc,
  type BookCatalogCommand,
} from './bookCatalog';
import type {
  BindingChecklistItem,
  ClassifiedBookFixedParts,
} from './bookStructureBlueprint';
import { formatCatalogPageRange } from '../bookFormat';
import type {
  BookRecord,
  CatalogChapterNode,
  CatalogLeafNode,
  CatalogVolume,
  FixedBookPageKey,
  FixedBookSubPageKey,
} from '../types';

export type BookSidebarNodeKind =
  | 'binding_folder'
  | 'fixed_page'
  | 'volume_folder'
  | 'chapter_folder'
  | 'content_node';

export interface BookSidebarTreeNodeData {
  name: string;
  kind: BookSidebarNodeKind;
  fixedPageKey?: FixedBookPageKey;
  subPageKey?: FixedBookSubPageKey;
  fixedNodeKey?: string;
  bindingGroupKey?: 'front_cover' | 'title_page' | 'back_cover';
  volumeId?: string;
  chapterId?: string;
  sourceNodeId?: string;
  leafNodeType?: CatalogLeafNode['nodeType'];
  physicalPage?: number;
  pageRangeLabel?: string;
  hasIssue?: boolean;
  issueTooltip?: string;
  inToc?: boolean;
  isHiddenFixed?: boolean;
  testId?: string;
  [key: string]: unknown;
}

export interface BuildBookSidebarTreeParams {
  sections?: BookRecord['sections'];
  volumes: readonly CatalogVolume[];
  fixedParts: ClassifiedBookFixedParts;
  hasTocFixedPage: boolean;
  tocHidden?: boolean;
  hasIndexFixedPage: boolean;
  collapsedFolders: Record<string, boolean>;
  pageRanges: Record<string, { start: number; end: number }>;
  physicalPageRanges?: Record<string, { start: number; end: number }>;
  articlesByKey: Record<string, ArticleDocument>;
  lineageNameById: ReadonlyMap<string, string>;
  issueByArticleId: ReadonlyMap<string, BookArticleAuditIssue>;
  lineageIssueByNodeId: ReadonlyMap<string, BookLineageAuditIssue>;
}

const FIXED_PAGE_KEY_BY_BINDING_KEY: Record<string, FixedBookPageKey> = {
  cover: 'cover',
  cover_inside: 'cover',
  title_page: 'title_page',
  copyright: 'title_page',
  back_cover_inside: 'back_cover',
  back_cover: 'back_cover',
  toc: 'toc',
  index: 'index',
};

function resolveLeafTitle(
  leaf: CatalogLeafNode,
  articlesByKey: Record<string, ArticleDocument>,
  lineageNameById: ReadonlyMap<string, string>,
): string {
  if (leaf.nodeType === 'article') {
    if (leaf.displayTitle?.trim()) return leaf.displayTitle.trim();
    const doc = articlesByKey[leaf.sourceArticleId];
    return doc?.title || leaf.sourceTitle || '未命名谱文';
  }
  if (leaf.nodeType === 'lineage') {
    return (
      leaf.totalTitle?.trim() ||
      lineageNameById.get(leaf.chartId) ||
      leaf.chartName ||
      '未命名世系'
    );
  }
  if (leaf.nodeType === 'canvas_page') {
    return leaf.displayTitle?.trim() || '自定义页面';
  }
  return leaf.displayTitle?.trim() || (leaf.kind === 'title_page' ? '扉页' : '字辈派语');
}

const VALID_SUB_PAGE_KEYS = new Set<FixedBookSubPageKey>([
  'cover',
  'cover_inside',
  'title_page',
  'copyright',
  'back_cover_inside',
  'back_cover',
]);

function extractFixedSubPageKey(itemKey: string): FixedBookSubPageKey | undefined {
  const base = itemKey.replace(/-\d+$/, '') as FixedBookSubPageKey;
  return VALID_SUB_PAGE_KEYS.has(base) ? base : undefined;
}

function buildBindingFolderItem(
  groupKey: 'front_cover' | 'title_page' | 'back_cover',
  title: string,
  items: readonly BindingChecklistItem[],
  collapsedFolders: Record<string, boolean>,
  testId: string,
  sections?: BookRecord['sections'],
): TreeItem | null {
  if (items.length === 0) return null;
  const folderId = `folder:${groupKey}`;
  const groupFixedPageKey: FixedBookPageKey =
    groupKey === 'front_cover'
      ? 'cover'
      : groupKey === 'title_page'
        ? 'title_page'
        : 'back_cover';
  return {
    id: folderId,
    type: 'folder',
    collapsed: Boolean(collapsedFolders[folderId]),
    data: {
      name: resolveFixedLabel(sections, folderId, title),
      kind: 'binding_folder',
      bindingGroupKey: groupKey,
      fixedPageKey: groupFixedPageKey,
      fixedNodeKey: folderId,
      inToc: resolveFixedInToc(sections, folderId, false),
      testId,
    } satisfies BookSidebarTreeNodeData,
    children: items.map((item) => {
      const subPageKey = extractFixedSubPageKey(item.key);
      const fixedNodeKey = subPageKey ?? item.key;
      return {
        id: `binding:${item.key}`,
        type: 'page',
        data: {
          name: resolveFixedLabel(sections, fixedNodeKey, item.label),
          kind: 'fixed_page',
          fixedPageKey:
            (subPageKey ? FIXED_PAGE_KEY_BY_BINDING_KEY[subPageKey] : undefined) ??
            FIXED_PAGE_KEY_BY_BINDING_KEY[item.key] ??
            groupFixedPageKey,
          subPageKey,
          fixedNodeKey,
          inToc: resolveFixedInToc(sections, fixedNodeKey, false),
          physicalPage: item.physicalPage,
          pageRangeLabel:
            item.physicalPage > 0 ? `${item.physicalPage}` : undefined,
        } satisfies BookSidebarTreeNodeData,
        children: [],
      };
    }),
  };
}

function buildLeafTreeItem(
  leaf: CatalogLeafNode,
  volumeId: string,
  chapterId: string | undefined,
  params: BuildBookSidebarTreeParams,
): TreeItem {
  const {
    pageRanges,
    physicalPageRanges,
    articlesByKey,
    lineageNameById,
    issueByArticleId,
    lineageIssueByNodeId,
  } = params;
  const physical = physicalPageRanges?.[leaf.id];
  const range = physical ?? pageRanges[leaf.id];
  const pageRangeLabel = range ? formatCatalogPageRange(range) : undefined;

  let hasIssue = false;
  let issueTooltip: string | undefined;
  if (leaf.nodeType === 'article') {
    const issue = issueByArticleId.get(leaf.sourceArticleId);
    if (issue) {
      hasIssue = true;
      issueTooltip = '关联谱文已删除';
    }
  } else if (leaf.nodeType === 'lineage') {
    const issue = lineageIssueByNodeId.get(leaf.id);
    if (issue) {
      hasIssue = true;
      issueTooltip =
        issue.reason === 'lineage_missing'
          ? '关联世系已删除'
          : issue.reason === 'start_member_missing'
            ? '起始人物不存在'
            : '截止人物不存在';
    }
  }

  return {
    id: `node:${leaf.id}`,
    type: leaf.nodeType,
    data: {
      name: resolveLeafTitle(leaf, articlesByKey, lineageNameById),
      kind: 'content_node',
      volumeId,
      chapterId,
      sourceNodeId: leaf.id,
      leafNodeType: leaf.nodeType,
      physicalPage: physical?.start,
      pageRangeLabel,
      hasIssue,
      issueTooltip,
      inToc: 'inToc' in leaf ? leaf.inToc : true,
      testId: `book-checklist-item-${leaf.id}`,
    } satisfies BookSidebarTreeNodeData,
    children: [],
  };
}

function buildChapterTreeItem(
  chapter: CatalogChapterNode,
  volumeId: string,
  params: BuildBookSidebarTreeParams,
): TreeItem {
  const folderId = `chapter:${volumeId}:${chapter.id}`;
  return {
    id: folderId,
    type: 'folder',
    collapsed: Boolean(params.collapsedFolders[folderId]),
    data: {
      name: chapter.title || '未命名章节',
      kind: 'chapter_folder',
      volumeId,
      chapterId: chapter.id,
      sourceNodeId: chapter.id,
      inToc: chapter.inToc,
    } satisfies BookSidebarTreeNodeData,
    children: chapter.children.map((child) =>
      buildLeafTreeItem(child, volumeId, chapter.id, params),
    ),
  };
}

/**
 * 将谱书目录与固定页面映射为与世系、谱文同构的 `TreeItem[]` 模型（ADR-0209）。
 */
export function buildBookSidebarTreeItems(
  params: BuildBookSidebarTreeParams,
): TreeItem[] {
  const {
    sections,
    volumes,
    fixedParts,
    hasTocFixedPage,
    hasIndexFixedPage,
    collapsedFolders,
  } = params;

  const nodeById = new Map<string, TreeItem>();

  const frontCover = buildBindingFolderItem(
    'front_cover',
    '封面',
    fixedParts.coverItems,
    collapsedFolders,
    'book-checklist-front-matter',
    sections,
  );
  if (frontCover) nodeById.set(String(frontCover.id), frontCover);

  const titlePage = buildBindingFolderItem(
    'title_page',
    '扉页',
    fixedParts.titlePageItems,
    collapsedFolders,
    'book-checklist-title-page',
    sections,
  );
  if (titlePage) nodeById.set(String(titlePage.id), titlePage);

  if (hasTocFixedPage) {
    const tocRange = fixedParts.tocInfo
      ? formatCatalogPageRange({
          start: fixedParts.tocInfo.startPhysicalPage,
          end: fixedParts.tocInfo.endPhysicalPage,
        })
      : undefined;
    nodeById.set('binding:toc', {
      id: 'binding:toc',
      type: 'page',
      data: {
        name: resolveFixedLabel(sections, 'binding:toc', '目录'),
        kind: 'fixed_page',
        fixedPageKey: 'toc',
        fixedNodeKey: 'binding:toc',
        inToc: resolveFixedInToc(sections, 'binding:toc', false),
        physicalPage: fixedParts.tocInfo?.startPhysicalPage,
        pageRangeLabel: tocRange,
        isHiddenFixed: Boolean(params.tocHidden),
        testId: 'book-checklist-toc',
      } satisfies BookSidebarTreeNodeData,
      children: [],
    });
  }

  for (const volume of volumes) {
    const volId = `vol:${volume.id}`;
    nodeById.set(volId, {
      id: volId,
      type: 'folder',
      collapsed: Boolean(collapsedFolders[volId]),
      data: {
        name: volume.title,
        kind: 'volume_folder',
        volumeId: volume.id,
        inToc: resolveVolumeInToc(volume),
      } satisfies BookSidebarTreeNodeData,
      children: volume.items.map((node) =>
        node.nodeType === 'chapter'
          ? buildChapterTreeItem(node, volume.id, params)
          : buildLeafTreeItem(node, volume.id, undefined, params),
      ),
    });
  }

  if (hasIndexFixedPage) {
    const indexRange = fixedParts.indexInfo
      ? formatCatalogPageRange({
          start: fixedParts.indexInfo.startPhysicalPage,
          end: fixedParts.indexInfo.endPhysicalPage,
        })
      : undefined;
    nodeById.set('binding:index', {
      id: 'binding:index',
      type: 'page',
      data: {
        name: resolveFixedLabel(sections, 'binding:index', '检索表'),
        kind: 'fixed_page',
        fixedPageKey: 'index',
        fixedNodeKey: 'binding:index',
        inToc: resolveFixedInToc(sections, 'binding:index', true),
        physicalPage: fixedParts.indexInfo?.startPhysicalPage,
        pageRangeLabel: indexRange,
        isHiddenFixed: !fixedParts.indexInfo,
        testId: 'book-checklist-index',
      } satisfies BookSidebarTreeNodeData,
      children: [],
    });
  }

  const backCover = buildBindingFolderItem(
    'back_cover',
    '封底',
    fixedParts.backCoverItems,
    collapsedFolders,
    'book-checklist-back-matter',
    sections,
  );
  if (backCover) nodeById.set(String(backCover.id), backCover);

  // 按顶层目录树顺序组装（ADR-0236：支持自由重排，默认对齐九段模板）
  const orderedIds = sections
    ? resolveTopLevelCatalogOrder(sections)
    : (() => {
        const fallback: string[] = [];
        if (nodeById.has('folder:front_cover')) fallback.push('folder:front_cover');
        if (nodeById.has('folder:title_page')) fallback.push('folder:title_page');
        if (nodeById.has('vol:preface')) fallback.push('vol:preface');
        if (nodeById.has('binding:toc')) fallback.push('binding:toc');
        let idxInserted = false;
        for (const vol of volumes) {
          if (vol.id === 'preface') continue;
          if (vol.id === 'lineage' && nodeById.has('binding:index') && !idxInserted) {
            fallback.push('binding:index');
            idxInserted = true;
          }
          fallback.push(`vol:${vol.id}`);
        }
        if (nodeById.has('binding:index') && !idxInserted) {
          fallback.push('binding:index');
        }
        if (nodeById.has('folder:back_cover')) fallback.push('folder:back_cover');
        return fallback;
      })();

  const items: TreeItem[] = [];
  const emitted = new Set<string>();
  for (const id of orderedIds) {
    const node = nodeById.get(id);
    if (node && !emitted.has(id)) {
      emitted.add(id);
      items.push(node);
    }
  }
  for (const [id, node] of nodeById.entries()) {
    if (!emitted.has(id)) {
      items.push(node);
    }
  }
  return items;
}

export function getBookSidebarNodeData(
  item: FlattenedItem | TreeItem,
): BookSidebarTreeNodeData | null {
  const data = item.data as BookSidebarTreeNodeData | undefined;
  return data && typeof data.kind === 'string' ? data : null;
}

function isTopLevelDraggableData(data: BookSidebarTreeNodeData): boolean {
  if (data.kind === 'volume_folder' || data.kind === 'binding_folder') {
    return true;
  }
  if (data.kind === 'fixed_page' && !data.subPageKey) {
    return true;
  }
  return false;
}

/** 允许顶层节点（固定文件夹/顶层固定页/顶层文件夹）、二级章节文件夹与内容叶节点参与拖拽重排（ADR-0236）；装帧子页保持在其固定文件夹内。 */
export function canBookSidebarItemDrag(item: FlattenedItem): boolean {
  const data = getBookSidebarNodeData(item);
  if (!data) return false;
  return (
    data.kind === 'content_node' ||
    data.kind === 'chapter_folder' ||
    isTopLevelDraggableData(data)
  );
}

/** 拖拽目标父节点校验：顶层节点仅能落在根级，章节只能落在顶层文件夹下，叶节点可落在顶层文件夹或章节下。 */
export function validateBookSidebarParent(
  item: FlattenedItem,
  parentId: string | number | null,
): boolean {
  const data = getBookSidebarNodeData(item);
  if (!data) return false;
  const pid = parentId === null ? null : String(parentId);
  if (isTopLevelDraggableData(data)) {
    return pid === null;
  }
  if (data.kind === 'chapter_folder') {
    return pid !== null && pid.startsWith('vol:');
  }
  if (data.kind === 'content_node') {
    return (
      pid !== null &&
      (pid.startsWith('vol:') || pid.startsWith('chapter:'))
    );
  }
  return false;
}

interface PositionedNode {
  sourceNodeId: string;
  volumeId: string;
  chapterId?: string;
  index: number;
}

function collectMovablePositions(
  tree: readonly TreeItem[],
): Map<string, PositionedNode> {
  const result = new Map<string, PositionedNode>();
  for (const top of tree) {
    const topData = getBookSidebarNodeData(top);
    if (!topData || topData.kind !== 'volume_folder' || !topData.volumeId) {
      continue;
    }
    const volumeId = topData.volumeId;
    top.children.forEach((child, idx) => {
      const childData = getBookSidebarNodeData(child);
      if (!childData?.sourceNodeId) return;
      if (childData.kind === 'chapter_folder') {
        result.set(childData.sourceNodeId, {
          sourceNodeId: childData.sourceNodeId,
          volumeId,
          index: idx,
        });
        child.children.forEach((leaf, leafIdx) => {
          const leafData = getBookSidebarNodeData(leaf);
          if (!leafData?.sourceNodeId) return;
          result.set(leafData.sourceNodeId, {
            sourceNodeId: leafData.sourceNodeId,
            volumeId,
            chapterId: childData.chapterId,
            index: leafIdx,
          });
        });
      } else if (childData.kind === 'content_node') {
        result.set(childData.sourceNodeId, {
          sourceNodeId: childData.sourceNodeId,
          volumeId,
          index: idx,
        });
      }
    });
  }
  return result;
}

/**
 * 对比拖拽前后的 `TreeItem[]`，提炼出单步 `reorder_top_level` 或 `reorder_node` 目录命令（ADR-0209 / ADR-0236）。
 */
export function diffBookSidebarTreeMove(
  prevTree: readonly TreeItem[],
  nextTree: readonly TreeItem[],
):
  | Extract<BookCatalogCommand, { type: 'reorder_node' }>
  | Extract<BookCatalogCommand, { type: 'reorder_top_level' }>
  | null {
  const prevTopIds = prevTree.map((item) => String(item.id));
  const nextTopIds = nextTree.map((item) => String(item.id));
  if (
    prevTopIds.length === nextTopIds.length &&
    prevTopIds.some((id, idx) => id !== nextTopIds[idx])
  ) {
    const prevSet = new Set(prevTopIds);
    if (nextTopIds.every((id) => prevSet.has(id))) {
      return {
        type: 'reorder_top_level',
        orderedIds: nextTopIds,
      };
    }
  }

  const prevMap = collectMovablePositions(prevTree);
  const nextMap = collectMovablePositions(nextTree);

  // 优先查找跨容器移动的节点（volumeId 或 chapterId 变化）
  for (const [nodeId, nextPos] of nextMap.entries()) {
    const prevPos = prevMap.get(nodeId);
    if (!prevPos) continue;
    if (
      prevPos.volumeId !== nextPos.volumeId ||
      prevPos.chapterId !== nextPos.chapterId
    ) {
      return {
        type: 'reorder_node',
        sourceNodeId: nodeId,
        targetVolumeId: nextPos.volumeId,
        targetChapterId: nextPos.chapterId,
        targetIndex: nextPos.index,
      };
    }
  }

  // 同容器内顺序变化：找位移幅度最大的节点（即被拖拽节点）
  let bestMove: { node: PositionedNode; delta: number } | null = null;
  for (const [nodeId, nextPos] of nextMap.entries()) {
    const prevPos = prevMap.get(nodeId);
    if (!prevPos) continue;
    const delta = Math.abs(nextPos.index - prevPos.index);
    if (delta > 0 && (!bestMove || delta > bestMove.delta)) {
      bestMove = { node: nextPos, delta };
    }
  }

  if (!bestMove) return null;
  return {
    type: 'reorder_node',
    sourceNodeId: bestMove.node.sourceNodeId,
    targetVolumeId: bestMove.node.volumeId,
    targetChapterId: bestMove.node.chapterId,
    targetIndex: bestMove.node.index,
  };
}
