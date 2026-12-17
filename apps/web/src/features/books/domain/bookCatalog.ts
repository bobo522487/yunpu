import { createEntityId } from '../../../lib/id';
import type {
  BookRecord,
  CatalogArticleNode,
  CatalogChapterNode,
  CatalogLeafNode,
  CatalogLineageNode,
  CatalogNode,
  CatalogSectionCode,
  CatalogSectionState,
  CatalogSystemNode,
  SystemBookNodeKind,
} from '../types';

export type BookCatalogSections = BookRecord['sections'];

export const ACTIVE_CATALOG_SECTION_CODES: readonly CatalogSectionCode[] = [
  'preface',
  'body',
  'appendix',
] as const;

const ALL_SECTION_CODES: readonly CatalogSectionCode[] = [
  'preface',
  'body',
  'lineage',
  'appendix',
] as const;

export const SECTION_META: Record<
  CatalogSectionCode,
  { title: string; tips: string }
> = {
  preface: {
    title: '卷首 · 源流与规制',
    tips: '（如谱序与凡例、姓氏源流与迁徙、字辈派语、家训与宗族文化等）',
  },
  body: {
    title: '正文 · 谱系图录',
    tips: '（如谱系总图、分房谱系图与传记等，支持谱系与谱文混排）',
  },
  lineage: {
    title: '正文 · 谱系图录',
    tips: '（已合并至正文）',
  },
  appendix: {
    title: '卷末 · 人物、文献与纪实',
    tips: '（如人物志与艺文录、老照片、捐赠名录、编委会、后记、领谱登记等）',
  },
};

export const SYSTEM_NODE_META: Record<
  SystemBookNodeKind,
  { badgeLabel: string; defaultTitle: string; description: string }
> = {
  zibei: {
    badgeLabel: '字辈活数据',
    defaultTitle: '字辈派语表',
    description: '实时读取家族设置中的字辈班派，成书时自动按五言/七言排版',
  },
  title_page: {
    badgeLabel: '扉页编委',
    defaultTitle: '扉页与编委版权页',
    description: '实时读取谱书郡望、堂号、修次与编委会信息，自动生成扉页',
  },
};

export function isPlaceholderArticleNode(node: CatalogNode): boolean {
  return node.nodeType === 'article' && !node.sourceArticleId.trim();
}

function resolveActiveSectionCode(code: CatalogSectionCode): CatalogSectionCode {
  return code === 'lineage' ? 'body' : code;
}

/**
 * 唯一真相源：将历史谱书中残留的 `sections.lineage.items` 无损归并到 `body`，
 * 并清空 `lineage.items`，保证全链路统一按「卷首 / 正文 / 卷末」三节处理。
 */
function stripRemovedSystemNodes(items: CatalogNode[]): CatalogNode[] {
  let changed = false;
  const out: CatalogNode[] = [];
  for (const item of items) {
    if (
      item.nodeType === 'system' &&
      (item.kind as string) === 'colophon'
    ) {
      changed = true;
      continue;
    }
    if (item.nodeType === 'chapter') {
      const nextChildren = item.children.filter(
        (c) => !(c.nodeType === 'system' && (c.kind as string) === 'colophon'),
      );
      if (nextChildren.length !== item.children.length) {
        changed = true;
        out.push({ ...item, children: nextChildren });
      } else {
        out.push(item);
      }
      continue;
    }
    out.push(item);
  }
  return changed ? out : items;
}

export function normalizeBookCatalogSections(
  sections: BookCatalogSections,
): BookCatalogSections {
  const legacyLineageItems = sections.lineage?.items ?? [];
  const prefaceItems = stripRemovedSystemNodes(sections.preface.items);
  const bodyBase =
    legacyLineageItems.length > 0
      ? [...sections.body.items, ...legacyLineageItems]
      : sections.body.items;
  const bodyItems = stripRemovedSystemNodes(bodyBase);
  const appendixItems = stripRemovedSystemNodes(sections.appendix.items);

  if (
    legacyLineageItems.length === 0 &&
    prefaceItems === sections.preface.items &&
    bodyItems === sections.body.items &&
    appendixItems === sections.appendix.items
  ) {
    return sections;
  }
  return {
    ...sections,
    preface:
      prefaceItems === sections.preface.items
        ? sections.preface
        : { ...sections.preface, items: prefaceItems },
    body: {
      ...sections.body,
      items: bodyItems,
    },
    lineage: {
      ...sections.lineage,
      items: [],
    },
    appendix:
      appendixItems === sections.appendix.items
        ? sections.appendix
        : { ...sections.appendix, items: appendixItems },
  };
}

export function getSectionItems(
  sections: BookCatalogSections,
  code: CatalogSectionCode,
): CatalogNode[] {
  const normalized = normalizeBookCatalogSections(sections);
  return normalized[resolveActiveSectionCode(code)].items;
}

export interface FlattenedCatalogLeaf {
  leaf: CatalogLeafNode;
  chapterId?: string;
  chapterTitle?: string;
}

export function flattenCatalogLeaves(
  items: CatalogNode[],
): FlattenedCatalogLeaf[] {
  const out: FlattenedCatalogLeaf[] = [];
  for (const node of items) {
    if (node.nodeType === 'chapter') {
      for (const child of node.children) {
        out.push({
          leaf: child,
          chapterId: node.id,
          chapterTitle: node.title,
        });
      }
    } else {
      out.push({ leaf: node });
    }
  }
  return out;
}

export function iterCatalogLeaves(
  sections: BookCatalogSections,
  visit: (
    leaf: CatalogLeafNode,
    ctx: { sectionCode: CatalogSectionCode; chapterId?: string; chapterTitle?: string },
  ) => void,
): void {
  const normalized = normalizeBookCatalogSections(sections);
  for (const sectionCode of ACTIVE_CATALOG_SECTION_CODES) {
    for (const entry of flattenCatalogLeaves(normalized[sectionCode].items)) {
      visit(entry.leaf, {
        sectionCode,
        chapterId: entry.chapterId,
        chapterTitle: entry.chapterTitle,
      });
    }
  }
}

export function findArticleNodeById(
  sections: BookCatalogSections,
  nodeId: string,
): CatalogArticleNode | null {
  let found: CatalogArticleNode | null = null;
  iterCatalogLeaves(sections, (leaf) => {
    if (!found && leaf.nodeType === 'article' && leaf.id === nodeId) {
      found = leaf;
    }
  });
  return found;
}

export function collectReferencedArticleIds(
  sections: BookCatalogSections,
): Set<string> {
  const ids = new Set<string>();
  iterCatalogLeaves(sections, (leaf) => {
    if (leaf.nodeType === 'article' && leaf.sourceArticleId.trim()) {
      ids.add(leaf.sourceArticleId);
    }
  });
  return ids;
}

function mapBookSections(
  sections: BookCatalogSections,
  fn: (sec: CatalogSectionState, code: CatalogSectionCode) => CatalogNode[],
): BookCatalogSections {
  const next: BookCatalogSections = { ...sections };
  for (const code of ALL_SECTION_CODES) {
    next[code] = { ...sections[code], items: fn(sections[code], code) };
  }
  return next;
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

function appendNodesToSection(
  sections: BookCatalogSections,
  sectionCode: CatalogSectionCode,
  chapterId: string | undefined,
  newNodes: CatalogLeafNode[],
): BookCatalogSections {
  const targetCode = resolveActiveSectionCode(sectionCode);
  const sec = sections[targetCode];
  let items: CatalogNode[];
  if (chapterId) {
    let inserted = false;
    items = sec.items.map((item) => {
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
    if (!inserted) items = [...sec.items, ...newNodes];
  } else {
    items = [...sec.items, ...newNodes];
  }
  return {
    ...sections,
    [targetCode]: { ...sec, collapsed: false, items },
  };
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

export type BookCatalogCommand =
  | { type: 'toggle_section_collapsed'; sectionCode: CatalogSectionCode }
  | {
      type: 'toggle_chapter_collapsed';
      sectionCode: CatalogSectionCode;
      chapterId: string;
    }
  | { type: 'add_chapter'; sectionCode: CatalogSectionCode; title: string }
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
      type: 'add_articles';
      sectionCode: CatalogSectionCode;
      chapterId?: string;
      articles: Array<{ sourceArticleId: string; sourceTitle: string }>;
    }
  | {
      type: 'add_article_folder';
      sectionCode: CatalogSectionCode;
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
      };
    }
  | {
      type: 'add_lineage_ref';
      sectionCode: CatalogSectionCode;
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
      sectionCode: CatalogSectionCode;
      parentChapterId?: string;
      nodeId: string;
      direction: 'up' | 'down';
    }
  | {
      type: 'reorder_node';
      sourceNodeId: string;
      targetSectionCode: CatalogSectionCode;
      targetChapterId?: string;
      targetIndex: number;
    }
  | { type: 'remove_node'; nodeId: string };

export interface BookCatalogCommandResult {
  sections: BookCatalogSections;
  blockedReason?: string;
  changed: boolean;
}

export function applyBookCatalogCommand(
  rawSections: BookCatalogSections,
  command: BookCatalogCommand,
): BookCatalogCommandResult {
  const sections = normalizeBookCatalogSections(rawSections);

  switch (command.type) {
    case 'toggle_section_collapsed': {
      const code = resolveActiveSectionCode(command.sectionCode);
      const sec = sections[code];
      return {
        sections: {
          ...sections,
          [code]: { ...sec, collapsed: !sec.collapsed },
        },
        changed: true,
      };
    }

    case 'toggle_chapter_collapsed': {
      const code = resolveActiveSectionCode(command.sectionCode);
      const sec = sections[code];
      return {
        sections: {
          ...sections,
          [code]: {
            ...sec,
            items: sec.items.map((item) =>
              item.nodeType === 'chapter' && item.id === command.chapterId
                ? { ...item, collapsed: !item.collapsed }
                : item,
            ),
          },
        },
        changed: true,
      };
    }

    case 'add_chapter': {
      const code = resolveActiveSectionCode(command.sectionCode);
      const sec = sections[code];
      const newChapter: CatalogChapterNode = {
        id: createEntityId('cat-ch'),
        nodeType: 'chapter',
        title: command.title.trim() || '新建章节',
        collapsed: false,
        inToc: true,
        children: [],
      };
      return {
        sections: {
          ...sections,
          [code]: {
            ...sec,
            collapsed: false,
            items: [...sec.items, newChapter],
          },
        },
        changed: true,
      };
    }

    case 'rename_chapter': {
      const trimmed = command.title.trim();
      if (!trimmed) return { sections, changed: false };
      return {
        sections: mapBookSections(sections, (sec) =>
          sec.items.map((item) =>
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
        sections: mapBookSections(sections, (sec) =>
          sec.items.map((item) =>
            item.nodeType === 'chapter' && item.id === command.chapterId
              ? {
                  ...item,
                  ...(command.inToc !== undefined ? { inToc: command.inToc } : {}),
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

    case 'update_system_node': {
      const { nodeId, updates } = command;
      return {
        sections: mapBookSections(sections, (sec) =>
          mapSectionLeafNodes(sec.items, (node) =>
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
      const newNodes: CatalogLeafNode[] = command.articles.map((a) => ({
        id: createEntityId('cat-art'),
        nodeType: 'article',
        sourceArticleId: a.sourceArticleId,
        sourceTitle: a.sourceTitle,
        displayTitle: a.sourceTitle,
      }));
      return {
        sections: appendNodesToSection(
          sections,
          command.sectionCode,
          command.chapterId,
          newNodes,
        ),
        changed: true,
      };
    }

    case 'add_article_folder': {
      const code = resolveActiveSectionCode(command.sectionCode);
      const sec = sections[code];
      const chapter: CatalogChapterNode = {
        id: createEntityId('cat-ch'),
        nodeType: 'chapter',
        title: command.folderName.trim() || '新建编章',
        collapsed: false,
        inToc: true,
        children: command.articles.map((a) => ({
          id: createEntityId('cat-art'),
          nodeType: 'article',
          sourceArticleId: a.sourceArticleId,
          sourceTitle: a.sourceTitle,
          displayTitle: a.sourceTitle,
        })),
      };
      return {
        sections: {
          ...sections,
          [code]: {
            ...sec,
            collapsed: false,
            items: [...sec.items, chapter],
          },
        },
        changed: true,
      };
    }

    case 'update_article_ref': {
      const { nodeId, updates } = command;
      return {
        sections: mapBookSections(sections, (sec) =>
          mapSectionLeafNodes(sec.items, (node) =>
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
                  ...(updates.inToc !== undefined ? { inToc: updates.inToc } : {}),
                  ...(updates.pageBreakBefore !== undefined
                    ? { pageBreakBefore: updates.pageBreakBefore }
                    : {}),
                }
              : node,
          ),
        ),
        changed: true,
      };
    }

    case 'add_lineage_ref': {
      const newNode: CatalogLineageNode = {
        ...command.payload,
        id: createEntityId('cat-lin'),
        nodeType: 'lineage',
      };
      return {
        sections: appendNodesToSection(
          sections,
          command.sectionCode,
          command.chapterId,
          [newNode],
        ),
        changed: true,
      };
    }

    case 'update_lineage_ref': {
      const { nodeId, updates } = command;
      return {
        sections: mapBookSections(sections, (sec) =>
          mapSectionLeafNodes(sec.items, (node) =>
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
      const code = resolveActiveSectionCode(command.sectionCode);
      const sec = sections[code];
      const nextItems = command.parentChapterId
        ? sec.items.map((item) =>
            item.nodeType === 'chapter' && item.id === command.parentChapterId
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
        : moveInArray(sec.items, command.nodeId, command.direction);
      return {
        sections: {
          ...sections,
          [code]: { ...sec, items: nextItems },
        },
        changed: true,
      };
    }

    case 'reorder_node': {
      const targetCode = resolveActiveSectionCode(command.targetSectionCode);
      let extracted: CatalogNode | null = null;
      const strippedSections = mapBookSections(sections, (sec) => {
        const out: CatalogNode[] = [];
        for (const item of sec.items) {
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

      const targetSec = strippedSections[targetCode];
      if (nodeToInsert.nodeType === 'chapter') {
        const nextItems = [...targetSec.items];
        const safeIdx = Math.max(
          0,
          Math.min(command.targetIndex, nextItems.length),
        );
        nextItems.splice(safeIdx, 0, nodeToInsert);
        return {
          sections: {
            ...strippedSections,
            [targetCode]: {
              ...targetSec,
              collapsed: false,
              items: nextItems,
            },
          },
          changed: true,
        };
      }

      if (command.targetChapterId) {
        let inserted = false;
        const nextItems = targetSec.items.map((item) => {
          if (
            item.nodeType === 'chapter' &&
            item.id === command.targetChapterId
          ) {
            inserted = true;
            const nextChildren = [...item.children];
            const safeIdx = Math.max(
              0,
              Math.min(command.targetIndex, nextChildren.length),
            );
            nextChildren.splice(safeIdx, 0, nodeToInsert);
            return { ...item, collapsed: false, children: nextChildren };
          }
          return item;
        });
        if (inserted) {
          return {
            sections: {
              ...strippedSections,
              [targetCode]: {
                ...targetSec,
                collapsed: false,
                items: nextItems,
              },
            },
            changed: true,
          };
        }
      }

      const nextItems = [...targetSec.items];
      const safeIdx = Math.max(
        0,
        Math.min(command.targetIndex, nextItems.length),
      );
      nextItems.splice(safeIdx, 0, nodeToInsert);
      return {
        sections: {
          ...strippedSections,
          [targetCode]: {
            ...targetSec,
            collapsed: false,
            items: nextItems,
          },
        },
        changed: true,
      };
    }

    case 'remove_node': {
      for (const code of ACTIVE_CATALOG_SECTION_CODES) {
        for (const item of sections[code].items) {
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
        sections: mapBookSections(sections, (sec) =>
          sec.items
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
  sectionCode: CatalogSectionCode;
  parentChapterId?: string;
  nodeType: CatalogNode['nodeType'];
  index: number;
}

export interface CatalogDropTarget {
  id: string;
  kind?: 'section' | 'chapter';
  sectionCode: CatalogSectionCode;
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

  // 1. 落到空白或容器级 droppable（卷节 / 编章）
  if (over.kind === 'section') {
    return {
      type: 'reorder_node',
      sourceNodeId: active.id,
      targetSectionCode: over.sectionCode,
      targetChapterId: undefined,
      targetIndex: getSectionItems(sections, over.sectionCode).length,
    };
  }
  if (over.kind === 'chapter') {
    if (active.nodeType === 'chapter') return null;
    const targetCh = getSectionItems(sections, over.sectionCode).find(
      (n): n is CatalogChapterNode =>
        n.id === over.chapterId && n.nodeType === 'chapter',
    );
    return {
      type: 'reorder_node',
      sourceNodeId: active.id,
      targetSectionCode: over.sectionCode,
      targetChapterId: over.chapterId,
      targetIndex: targetCh ? targetCh.children.length : 0,
    };
  }

  // 2. 落到另一个可排序节点上
  if (active.nodeType === 'chapter') {
    // 编章始终位于卷节顶层
    const targetIndex = over.parentChapterId
      ? getSectionItems(sections, over.sectionCode).findIndex(
          (n) => n.id === over.parentChapterId,
        )
      : (over.index ?? 0);
    return {
      type: 'reorder_node',
      sourceNodeId: active.id,
      targetSectionCode: over.sectionCode,
      targetChapterId: undefined,
      targetIndex: Math.max(0, targetIndex),
    };
  }

  // 叶子节点落到编章标题上 -> 追加至该编章末尾
  if (over.nodeType === 'chapter') {
    const targetCh = getSectionItems(sections, over.sectionCode).find(
      (n): n is CatalogChapterNode =>
        n.id === over.id && n.nodeType === 'chapter',
    );
    return {
      type: 'reorder_node',
      sourceNodeId: active.id,
      targetSectionCode: over.sectionCode,
      targetChapterId: over.id,
      targetIndex: targetCh ? targetCh.children.length : 0,
    };
  }

  // 叶子节点落到另一个叶子节点上
  return {
    type: 'reorder_node',
    sourceNodeId: active.id,
    targetSectionCode: over.sectionCode,
    targetChapterId: over.parentChapterId,
    targetIndex: over.index ?? 0,
  };
}
