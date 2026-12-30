import type { FlattenedItem, TreeItem } from '@/components/common/Tree/types';
import type { ArticleDocument } from '../../articles/types';
import type { BookArticleAuditIssue, BookLineageAuditIssue } from './bookArticleAudit';
import type { BookCatalogCommand } from './bookCatalog';
import type {
  BindingChecklistItem,
  ClassifiedBookFixedParts,
} from './bookStructureBlueprint';
import { formatCatalogPageRange } from '../bookFormat';
import type {
  CatalogChapterNode,
  CatalogLeafNode,
  CatalogVolume,
  FixedBookPageKey,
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

function buildBindingFolderItem(
  groupKey: 'front_cover' | 'title_page' | 'back_cover',
  title: string,
  items: readonly BindingChecklistItem[],
  collapsedFolders: Record<string, boolean>,
  testId: string,
): TreeItem | null {
  if (items.length === 0) return null;
  const folderId = `folder:${groupKey}`;
  return {
    id: folderId,
    type: 'folder',
    collapsed: Boolean(collapsedFolders[folderId]),
    data: {
      name: title,
      kind: 'binding_folder',
      bindingGroupKey: groupKey,
      fixedPageKey:
        groupKey === 'front_cover'
          ? 'cover'
          : groupKey === 'title_page'
            ? 'title_page'
            : 'back_cover',
      testId,
    } satisfies BookSidebarTreeNodeData,
    children: items.map((item) => ({
      id: `binding:${item.key}`,
      type: 'page',
      data: {
        name: item.label,
        kind: 'fixed_page',
        fixedPageKey: FIXED_PAGE_KEY_BY_BINDING_KEY[item.key],
        physicalPage: item.physicalPage,
        pageRangeLabel:
          item.physicalPage > 0 ? `${item.physicalPage}` : undefined,
      } satisfies BookSidebarTreeNodeData,
      children: [],
    })),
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
    volumes,
    fixedParts,
    hasTocFixedPage,
    hasIndexFixedPage,
    collapsedFolders,
  } = params;
  const items: TreeItem[] = [];

  const frontCover = buildBindingFolderItem(
    'front_cover',
    '封面',
    fixedParts.coverItems,
    collapsedFolders,
    'book-checklist-front-matter',
  );
  if (frontCover) items.push(frontCover);

  const titlePage = buildBindingFolderItem(
    'title_page',
    '扉页',
    fixedParts.titlePageItems,
    collapsedFolders,
    'book-checklist-title-page',
  );
  if (titlePage) items.push(titlePage);

  if (hasTocFixedPage) {
    const tocRange = fixedParts.tocInfo
      ? formatCatalogPageRange({
          start: fixedParts.tocInfo.startPhysicalPage,
          end: fixedParts.tocInfo.endPhysicalPage,
        })
      : undefined;
    items.push({
      id: 'binding:toc',
      type: 'page',
      data: {
        name: '目录',
        kind: 'fixed_page',
        fixedPageKey: 'toc',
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
    items.push({
      id: volId,
      type: 'folder',
      collapsed: Boolean(collapsedFolders[volId]),
      data: {
        name: volume.title,
        kind: 'volume_folder',
        volumeId: volume.id,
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
    items.push({
      id: 'binding:index',
      type: 'page',
      data: {
        name: '检索表',
        kind: 'fixed_page',
        fixedPageKey: 'index',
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
  );
  if (backCover) items.push(backCover);

  return items;
}

export function getBookSidebarNodeData(
  item: FlattenedItem | TreeItem,
): BookSidebarTreeNodeData | null {
  const data = item.data as BookSidebarTreeNodeData | undefined;
  return data && typeof data.kind === 'string' ? data : null;
}

/** 仅允许卷段内的章节文件夹与内容叶节点参与拖拽重排；固定封面/扉页/目录/封底保持锚定。 */
export function canBookSidebarItemDrag(item: FlattenedItem): boolean {
  const data = getBookSidebarNodeData(item);
  if (!data) return false;
  return data.kind === 'content_node' || data.kind === 'chapter_folder';
}

/** 拖拽目标父节点校验：章节只能落在卷段下，叶节点可落在卷段或章节下。 */
export function validateBookSidebarParent(
  item: FlattenedItem,
  parentId: string | number | null,
): boolean {
  const data = getBookSidebarNodeData(item);
  if (!data) return false;
  const pid = parentId === null ? null : String(parentId);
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
 * 对比拖拽前后的 `TreeItem[]`，提炼出单步 `reorder_node` 目录命令（ADR-0209）。
 */
export function diffBookSidebarTreeMove(
  prevTree: readonly TreeItem[],
  nextTree: readonly TreeItem[],
): Extract<BookCatalogCommand, { type: 'reorder_node' }> | null {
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
