import { createEntityId } from '../../../lib/id';
import { cloneCanvasPageNode } from './bookWidgetRegistry';
import { normalizeArticleLayoutOverride } from './bookArticleLayoutOverride';
import type {
  ArticleLayoutOverride,
  CatalogCanvasPageNode,
  CatalogChapterNode,
  CatalogLeafNode,
  CatalogLineageNode,
  CatalogNode,
  CatalogSectionCode,
  CatalogSystemNode,
  CatalogVolume,
  FixedBookPageKey,
} from '../types';
import {
  type BookCatalogSections,
  getCatalogVolumes,
  getVolumeItems,
  ALL_FIXED_BOOK_PAGE_KEYS,
  normalizeBookCatalogSections,
  resolveEnabledFixedPages,
  resolveTargetVolumeId,
  syncLegacyMirror,
} from './bookCatalogNormalize';

/**
 * 谱书目录变更命令执行器与拖拽落点解析层。
 */

function mapVolumes(
  sections: BookCatalogSections,
  fn: (vol: CatalogVolume) => CatalogVolume,
): BookCatalogSections {
  const volumes = getCatalogVolumes(sections).map(fn);
  return syncLegacyMirror(sections, volumes);
}

function mapVolumeItems(
  sections: BookCatalogSections,
  fn: (items: CatalogNode[], vol: CatalogVolume) => CatalogNode[],
): BookCatalogSections {
  return mapVolumes(sections, (vol) => ({
    ...vol,
    items: fn(vol.items, vol),
  }));
}

function mapSectionLeafNodes(
  items: CatalogNode[],
  fn: (node: CatalogLeafNode) => CatalogLeafNode,
): CatalogNode[] {
  return items.map((item) => {
    if (item.nodeType === 'chapter') {
      return { ...item, children: item.children.map(fn) };
    }
    return fn(item);
  });
}

function appendNodesToVolume(
  sections: BookCatalogSections,
  volumeId: string,
  chapterId: string | undefined,
  newNodes: CatalogLeafNode[],
): BookCatalogSections {
  return mapVolumes(sections, (vol) => {
    if (vol.id !== volumeId) return vol;
    let items: CatalogNode[];
    if (chapterId) {
      let inserted = false;
      items = vol.items.map((item) => {
        if (item.nodeType === 'chapter' && item.id === chapterId) {
          inserted = true;
          return {
            ...item,
            collapsed: false,
            children: [...item.children, ...newNodes],
          };
        }
        return item;
      });
      if (!inserted) items = [...vol.items, ...newNodes];
    } else {
      items = [...vol.items, ...newNodes];
    }
    return { ...vol, collapsed: false, items };
  });
}

function moveInArray<T extends { id: string }>(
  list: T[],
  id: string,
  direction: 'up' | 'down',
): T[] {
  const idx = list.findIndex((x) => x.id === id);
  if (idx < 0) return list;
  const target = direction === 'up' ? idx - 1 : idx + 1;
  if (target < 0 || target >= list.length) return list;
  const copy = [...list];
  const [moved] = copy.splice(idx, 1);
  copy.splice(target, 0, moved);
  return copy;
}

function insertAtClamped<T>(list: readonly T[], index: number, item: T): T[] {
  const copy = [...list];
  const safeIdx = Math.max(0, Math.min(index, copy.length));
  copy.splice(safeIdx, 0, item);
  return copy;
}

export type BookCatalogCommand =
  | { type: 'toggle_volume_collapsed'; volumeId: string }
  | { type: 'toggle_section_collapsed'; sectionCode: CatalogSectionCode }
  | {
      type: 'toggle_chapter_collapsed';
      volumeId?: string;
      sectionCode?: CatalogSectionCode;
      chapterId: string;
    }
  | {
      type: 'add_chapter';
      volumeId?: string;
      sectionCode?: CatalogSectionCode;
      title: string;
    }
  | { type: 'rename_chapter'; chapterId: string; title: string }
  | {
      type: 'update_chapter_meta';
      chapterId: string;
      inToc?: boolean;
      pageBreakBefore?: boolean;
    }
  | {
      type: 'update_system_node';
      nodeId: string;
      updates: Partial<
        Pick<CatalogSystemNode, 'displayTitle' | 'inToc' | 'pageBreakBefore'>
      >;
    }
  | {
      type: 'add_canvas_page';
      volumeId?: string;
      sectionCode?: CatalogSectionCode;
      chapterId?: string;
      node: CatalogCanvasPageNode;
    }
  | {
      type: 'update_canvas_page';
      nodeId: string;
      updates: Partial<
        Pick<
          CatalogCanvasPageNode,
          | 'displayTitle'
          | 'inToc'
          | 'pageBreakBefore'
          | 'gridLayout'
          | 'preset'
          | 'direction'
          | 'backgroundColor'
          | 'backgroundImage'
          | 'widgets'
        >
      >;
    }
  | {
      type: 'add_articles';
      volumeId?: string;
      sectionCode?: CatalogSectionCode;
      chapterId?: string;
      articles: Array<{ sourceArticleId: string; sourceTitle: string }>;
    }
  | {
      type: 'add_article_folder';
      volumeId?: string;
      sectionCode?: CatalogSectionCode;
      folderName: string;
      articles: Array<{ sourceArticleId: string; sourceTitle: string }>;
    }
  | {
      type: 'update_article_ref';
      nodeId: string;
      updates: {
        displayTitle?: string;
        sourceArticleId?: string;
        sourceTitle?: string;
        inToc?: boolean;
        pageBreakBefore?: boolean;
        layoutOverride?: ArticleLayoutOverride | null;
      };
    }
  | {
      type: 'add_lineage_ref';
      volumeId?: string;
      sectionCode?: CatalogSectionCode;
      chapterId?: string;
      payload: Omit<CatalogLineageNode, 'id' | 'nodeType'>;
    }
  | {
      type: 'update_lineage_ref';
      nodeId: string;
      updates: Partial<Omit<CatalogLineageNode, 'id' | 'nodeType'>>;
    }
  | {
      type: 'move_node';
      volumeId?: string;
      sectionCode?: CatalogSectionCode;
      parentChapterId?: string;
      nodeId: string;
      direction: 'up' | 'down';
    }
  | {
      type: 'reorder_node';
      sourceNodeId: string;
      targetVolumeId?: string;
      targetSectionCode?: CatalogSectionCode;
      targetChapterId?: string;
      targetIndex: number;
    }
  | {
      type: 'duplicate_canvas_page';
      nodeId: string;
      newNodeId?: string;
    }
  | {
      type: 'reorder_canvas_widgets';
      nodeId: string;
      activeWidgetId: string;
      overWidgetId: string;
    }
  | { type: 'add_fixed_page'; pageKey: FixedBookPageKey }
  | { type: 'remove_fixed_page'; pageKey: FixedBookPageKey }
  | { type: 'remove_node'; nodeId: string };

export interface BookCatalogCommandResult {
  sections: BookCatalogSections;
  blockedReason?: string;
  changed: boolean;
}

/** 按命令纯函数式变更谱书目录并返回新状态与变更标记。 */
export function applyBookCatalogCommand(
  rawSections: BookCatalogSections,
  command: BookCatalogCommand,
): BookCatalogCommandResult {
  const sections = normalizeBookCatalogSections(rawSections);
  const volumes = sections.volumes ?? [];

  switch (command.type) {
    case 'add_fixed_page': {
      const current = resolveEnabledFixedPages(sections);
      if (current.includes(command.pageKey)) {
        return { sections, changed: false };
      }
      const nextSet = new Set<FixedBookPageKey>([...current, command.pageKey]);
      const next = ALL_FIXED_BOOK_PAGE_KEYS.filter((k) => nextSet.has(k));
      return {
        sections: {
          ...sections,
          enabledFixedPages: next,
        },
        changed: true,
      };
    }

    case 'remove_fixed_page': {
      const current = resolveEnabledFixedPages(sections);
      if (!current.includes(command.pageKey)) {
        return { sections, changed: false };
      }
      const next = current.filter((k) => k !== command.pageKey);
      return {
        sections: {
          ...sections,
          enabledFixedPages: next,
        },
        changed: true,
      };
    }

    case 'toggle_volume_collapsed': {
      return {
        sections: mapVolumes(sections, (vol) =>
          vol.id === command.volumeId
            ? { ...vol, collapsed: !vol.collapsed }
            : vol,
        ),
        changed: true,
      };
    }

    case 'toggle_section_collapsed': {
      const targetId = resolveTargetVolumeId(
        volumes,
        undefined,
        command.sectionCode,
      );
      return {
        sections: mapVolumes(sections, (vol) =>
          vol.id === targetId ? { ...vol, collapsed: !vol.collapsed } : vol,
        ),
        changed: true,
      };
    }

    case 'toggle_chapter_collapsed': {
      const targetId = resolveTargetVolumeId(
        volumes,
        command.volumeId,
        command.sectionCode,
      );
      return {
        sections: mapVolumes(sections, (vol) =>
          vol.id === targetId
            ? {
                ...vol,
                items: vol.items.map((item) =>
                  item.nodeType === 'chapter' && item.id === command.chapterId
                    ? { ...item, collapsed: !item.collapsed }
                    : item,
                ),
              }
            : vol,
        ),
        changed: true,
      };
    }

    case 'add_chapter': {
      const targetId = resolveTargetVolumeId(
        volumes,
        command.volumeId,
        command.sectionCode,
      );
      const newChapter: CatalogChapterNode = {
        id: createEntityId('cat-ch'),
        nodeType: 'chapter',
        title: command.title.trim() || '新建章节',
        collapsed: false,
        inToc: targetId !== 'preface',
        children: [],
      };
      return {
        sections: mapVolumes(sections, (vol) =>
          vol.id === targetId
            ? { ...vol, collapsed: false, items: [...vol.items, newChapter] }
            : vol,
        ),
        changed: true,
      };
    }

    case 'rename_chapter': {
      const trimmed = command.title.trim();
      if (!trimmed) return { sections, changed: false };
      return {
        sections: mapVolumeItems(sections, (items) =>
          items.map((item) =>
            item.nodeType === 'chapter' && item.id === command.chapterId
              ? { ...item, title: trimmed }
              : item,
          ),
        ),
        changed: true,
      };
    }

    case 'update_chapter_meta': {
      return {
        sections: mapVolumeItems(sections, (items) =>
          items.map((item) =>
            item.nodeType === 'chapter' && item.id === command.chapterId
              ? {
                  ...item,
                  ...(command.inToc !== undefined
                    ? { inToc: command.inToc }
                    : {}),
                  ...(command.pageBreakBefore !== undefined
                    ? { pageBreakBefore: command.pageBreakBefore }
                    : {}),
                }
              : item,
          ),
        ),
        changed: true,
      };
    }

    case 'add_canvas_page': {
      const volumeId = command.volumeId ?? command.sectionCode ?? 'body';
      return {
        sections: appendNodesToVolume(
          sections,
          volumeId,
          command.chapterId,
          [command.node],
        ),
        changed: true,
      };
    }

    case 'duplicate_canvas_page': {
      let duplicated = false;
      const insertDuplicateInItems = (items: CatalogNode[]): CatalogNode[] => {
        const next: CatalogNode[] = [];
        for (const item of items) {
          if (item.nodeType === 'chapter') {
            const nextChildren: CatalogLeafNode[] = [];
            for (const child of item.children) {
              nextChildren.push(child);
              if (child.id === command.nodeId && child.nodeType === 'canvas_page') {
                const clone = cloneCanvasPageNode(child);
                if (command.newNodeId) clone.id = command.newNodeId;
                nextChildren.push(clone);
                duplicated = true;
              }
            }
            next.push({ ...item, children: nextChildren });
          } else {
            next.push(item);
            if (item.id === command.nodeId && item.nodeType === 'canvas_page') {
              const clone = cloneCanvasPageNode(item);
              if (command.newNodeId) clone.id = command.newNodeId;
              next.push(clone);
              duplicated = true;
            }
          }
        }
        return next;
      };
      const nextSections = mapVolumeItems(sections, insertDuplicateInItems);
      return { sections: nextSections, changed: duplicated };
    }

    case 'reorder_canvas_widgets': {
      const { nodeId, activeWidgetId, overWidgetId } = command;
      if (activeWidgetId === overWidgetId) {
        return { sections, changed: false };
      }
      let moved = false;
      const nextSections = mapVolumeItems(sections, (items) =>
        mapSectionLeafNodes(items, (node) => {
          if (node.id !== nodeId || node.nodeType !== 'canvas_page') return node;
          const list = [...(node.widgets ?? [])];
          const fromIdx = list.findIndex((w) => w.id === activeWidgetId);
          const toIdx = list.findIndex((w) => w.id === overWidgetId);
          if (fromIdx < 0 || toIdx < 0 || fromIdx === toIdx) return node;
          const [picked] = list.splice(fromIdx, 1);
          if (!picked) return node;
          list.splice(toIdx, 0, picked);
          moved = true;
          return { ...node, widgets: list };
        }),
      );
      return { sections: nextSections, changed: moved };
    }

    case 'update_canvas_page': {
      const { nodeId, updates } = command;
      return {
        sections: mapVolumeItems(sections, (items) =>
          mapSectionLeafNodes(items, (node) =>
            node.id === nodeId && node.nodeType === 'canvas_page'
              ? {
                  ...node,
                  ...updates,
                  displayTitle:
                    updates.displayTitle !== undefined
                      ? updates.displayTitle.trim() || node.displayTitle
                      : node.displayTitle,
                }
              : node,
          ),
        ),
        changed: true,
      };
    }

    case 'update_system_node': {
      const { nodeId, updates } = command;
      return {
        sections: mapVolumeItems(sections, (items) =>
          mapSectionLeafNodes(items, (node) =>
            node.id === nodeId && node.nodeType === 'system'
              ? {
                  ...node,
                  ...updates,
                  displayTitle:
                    updates.displayTitle !== undefined
                      ? updates.displayTitle.trim() || node.displayTitle
                      : node.displayTitle,
                }
              : node,
          ),
        ),
        changed: true,
      };
    }

    case 'add_articles': {
      if (!command.articles.length) return { sections, changed: false };
      const targetId = resolveTargetVolumeId(
        volumes,
        command.volumeId,
        command.sectionCode,
      );
      const defaultInToc = targetId !== 'preface';
      const newNodes: CatalogLeafNode[] = command.articles.map((a) => ({
        id: createEntityId('cat-art'),
        nodeType: 'article',
        sourceArticleId: a.sourceArticleId,
        sourceTitle: a.sourceTitle,
        displayTitle: a.sourceTitle,
        inToc: defaultInToc,
      }));
      return {
        sections: appendNodesToVolume(
          sections,
          targetId,
          command.chapterId,
          newNodes,
        ),
        changed: true,
      };
    }

    case 'add_article_folder': {
      const targetId = resolveTargetVolumeId(
        volumes,
        command.volumeId,
        command.sectionCode,
      );
      const defaultInToc = targetId !== 'preface';
      const chapter: CatalogChapterNode = {
        id: createEntityId('cat-ch'),
        nodeType: 'chapter',
        title: command.folderName.trim() || '新建章节',
        collapsed: false,
        inToc: defaultInToc,
        children: command.articles.map((a) => ({
          id: createEntityId('cat-art'),
          nodeType: 'article',
          sourceArticleId: a.sourceArticleId,
          sourceTitle: a.sourceTitle,
          displayTitle: a.sourceTitle,
          inToc: defaultInToc,
        })),
      };
      return {
        sections: mapVolumes(sections, (vol) =>
          vol.id === targetId
            ? { ...vol, collapsed: false, items: [...vol.items, chapter] }
            : vol,
        ),
        changed: true,
      };
    }

    case 'update_article_ref': {
      const { nodeId, updates } = command;
      return {
        sections: mapVolumeItems(sections, (items) =>
          mapSectionLeafNodes(items, (node) =>
            node.id === nodeId && node.nodeType === 'article'
              ? {
                  ...node,
                  ...(updates.displayTitle !== undefined
                    ? {
                        displayTitle:
                          updates.displayTitle.trim() || node.displayTitle,
                      }
                    : {}),
                  ...(updates.sourceArticleId !== undefined
                    ? { sourceArticleId: updates.sourceArticleId }
                    : {}),
                  ...(updates.sourceTitle !== undefined
                    ? { sourceTitle: updates.sourceTitle }
                    : {}),
                  ...(updates.inToc !== undefined
                    ? { inToc: updates.inToc }
                    : {}),
                  ...(updates.pageBreakBefore !== undefined
                    ? { pageBreakBefore: updates.pageBreakBefore }
                    : {}),
                  ...(updates.layoutOverride !== undefined
                    ? {
                        layoutOverride: normalizeArticleLayoutOverride(
                          updates.layoutOverride,
                        ),
                      }
                    : {}),
                }
              : node,
          ),
        ),
        changed: true,
      };
    }

    case 'add_lineage_ref': {
      const targetId = resolveTargetVolumeId(
        volumes,
        command.volumeId,
        command.sectionCode ?? 'lineage',
      );
      const newNode: CatalogLineageNode = {
        ...command.payload,
        id: createEntityId('cat-lin'),
        nodeType: 'lineage',
      };
      return {
        sections: appendNodesToVolume(
          sections,
          targetId,
          command.chapterId,
          [newNode],
        ),
        changed: true,
      };
    }

    case 'update_lineage_ref': {
      const { nodeId, updates } = command;
      return {
        sections: mapVolumeItems(sections, (items) =>
          mapSectionLeafNodes(items, (node) =>
            node.id === nodeId && node.nodeType === 'lineage'
              ? {
                  ...node,
                  ...updates,
                  totalTitle:
                    updates.totalTitle !== undefined
                      ? updates.totalTitle.trim() || node.totalTitle
                      : node.totalTitle,
                  eyebrowTitle:
                    updates.eyebrowTitle !== undefined
                      ? updates.eyebrowTitle.trim() || node.eyebrowTitle
                      : node.eyebrowTitle,
                }
              : node,
          ),
        ),
        changed: true,
      };
    }

    case 'move_node': {
      const targetId = resolveTargetVolumeId(
        volumes,
        command.volumeId,
        command.sectionCode,
      );
      return {
        sections: mapVolumes(sections, (vol) => {
          if (vol.id !== targetId) return vol;
          const nextItems = command.parentChapterId
            ? vol.items.map((item) =>
                item.nodeType === 'chapter' &&
                item.id === command.parentChapterId
                  ? {
                      ...item,
                      children: moveInArray(
                        item.children,
                        command.nodeId,
                        command.direction,
                      ),
                    }
                  : item,
              )
            : moveInArray(vol.items, command.nodeId, command.direction);
          return { ...vol, items: nextItems };
        }),
        changed: true,
      };
    }

    case 'reorder_node': {
      const targetVolumeId = resolveTargetVolumeId(
        volumes,
        command.targetVolumeId,
        command.targetSectionCode,
      );
      let extracted: CatalogNode | null = null;
      const strippedSections = mapVolumeItems(sections, (items) => {
        const out: CatalogNode[] = [];
        for (const item of items) {
          if (item.id === command.sourceNodeId) {
            extracted = item;
            continue;
          }
          if (item.nodeType === 'chapter') {
            const nextChildren: CatalogLeafNode[] = [];
            for (const ch of item.children) {
              if (ch.id === command.sourceNodeId) {
                extracted = ch;
              } else {
                nextChildren.push(ch);
              }
            }
            out.push({ ...item, children: nextChildren });
          } else {
            out.push(item);
          }
        }
        return out;
      });
      if (!extracted) return { sections, changed: false };
      const nodeToInsert = extracted as CatalogNode;

      return {
        sections: mapVolumes(strippedSections, (vol) => {
          if (vol.id !== targetVolumeId) return vol;
          if (nodeToInsert.nodeType === 'chapter') {
            return {
              ...vol,
              collapsed: false,
              items: insertAtClamped(
                vol.items,
                command.targetIndex,
                nodeToInsert,
              ),
            };
          }
          if (command.targetChapterId) {
            let inserted = false;
            const nextItems = vol.items.map((item) => {
              if (
                item.nodeType === 'chapter' &&
                item.id === command.targetChapterId
              ) {
                inserted = true;
                return {
                  ...item,
                  collapsed: false,
                  children: insertAtClamped(
                    item.children,
                    command.targetIndex,
                    nodeToInsert,
                  ),
                };
              }
              return item;
            });
            if (inserted) {
              return { ...vol, collapsed: false, items: nextItems };
            }
          }
          return {
            ...vol,
            collapsed: false,
            items: insertAtClamped(
              vol.items,
              command.targetIndex,
              nodeToInsert,
            ),
          };
        }),
        changed: true,
      };
    }

    case 'remove_node': {
      for (const vol of volumes) {
        for (const item of vol.items) {
          if (item.id === command.nodeId && item.nodeType === 'chapter') {
            if (item.children.length > 0) {
              return {
                sections,
                blockedReason:
                  '该章节下仍有条目，请先移出或删除子条目后再删除章节',
                changed: false,
              };
            }
          }
        }
      }
      return {
        sections: mapVolumeItems(sections, (items) =>
          items
            .filter((item) => item.id !== command.nodeId)
            .map((item) =>
              item.nodeType === 'chapter'
                ? {
                    ...item,
                    children: item.children.filter(
                      (c) => c.id !== command.nodeId,
                    ),
                  }
                : item,
            ),
        ),
        changed: true,
      };
    }
  }
}

export interface CatalogDragSource {
  id: string;
  volumeId?: string;
  sectionCode?: CatalogSectionCode;
  parentChapterId?: string;
  nodeType: CatalogNode['nodeType'];
  index: number;
}

export interface CatalogDropTarget {
  id: string;
  kind?: 'section' | 'chapter';
  volumeId?: string;
  sectionCode?: CatalogSectionCode;
  chapterId?: string;
  parentChapterId?: string;
  nodeType?: CatalogNode['nodeType'];
  index?: number;
}

/**
 * 纯拖拽落点解析：将 UI 层的拖拽源与落点元数据转换为标准 `reorder_node` 目录命令。
 * 返回 `null` 表示无效或无变化的拖拽落点（如原地释放、将编章拖入编章内部）。
 */
export function resolveCatalogDropCommand(
  sections: BookCatalogSections,
  active: CatalogDragSource,
  over: CatalogDropTarget,
): Extract<BookCatalogCommand, { type: 'reorder_node' }> | null {
  if (active.id === over.id) return null;
  const targetVolumeId =
    over.volumeId ??
    over.sectionCode ??
    getCatalogVolumes(sections)[0]?.id ??
    'preface';
  const targetItems = getVolumeItems(sections, targetVolumeId);

  // 1. 落到空白或容器级 droppable（分节 / 章节）
  if (over.kind === 'section') {
    return {
      type: 'reorder_node',
      sourceNodeId: active.id,
      targetVolumeId,
      targetChapterId: undefined,
      targetIndex: targetItems.length,
    };
  }
  if (over.kind === 'chapter') {
    if (active.nodeType === 'chapter') return null;
    const targetCh = targetItems.find(
      (n): n is CatalogChapterNode =>
        n.id === over.chapterId && n.nodeType === 'chapter',
    );
    return {
      type: 'reorder_node',
      sourceNodeId: active.id,
      targetVolumeId,
      targetChapterId: over.chapterId,
      targetIndex: targetCh ? targetCh.children.length : 0,
    };
  }

  // 2. 落到另一个可排序节点上
  if (active.nodeType === 'chapter') {
    const targetIndex = over.parentChapterId
      ? targetItems.findIndex((n) => n.id === over.parentChapterId)
      : (over.index ?? 0);
    return {
      type: 'reorder_node',
      sourceNodeId: active.id,
      targetVolumeId,
      targetChapterId: undefined,
      targetIndex: Math.max(0, targetIndex),
    };
  }

  // 叶子节点落到章节标题上 -> 追加至该章节末尾
  if (over.nodeType === 'chapter') {
    const targetCh = targetItems.find(
      (n): n is CatalogChapterNode =>
        n.id === over.id && n.nodeType === 'chapter',
    );
    return {
      type: 'reorder_node',
      sourceNodeId: active.id,
      targetVolumeId,
      targetChapterId: over.id,
      targetIndex: targetCh ? targetCh.children.length : 0,
    };
  }

  // 叶子节点落到另一个叶子节点上
  return {
    type: 'reorder_node',
    sourceNodeId: active.id,
    targetVolumeId,
    targetChapterId: over.parentChapterId,
    targetIndex: over.index ?? 0,
  };
}
