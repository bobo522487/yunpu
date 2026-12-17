import { CANONICAL_BOOK_SECTIONS } from '@yunpu/shared';
import { createEntityId } from '../../../lib/id';
import type {
  BookRecord,
  CatalogArticleNode,
  CatalogChapterNode,
  CatalogLeafNode,
  CatalogLineageNode,
  CatalogNode,
  CatalogSectionCode,
  CatalogSystemNode,
  CatalogVolume,
  SystemBookNodeKind,
} from '../types';

export { CANONICAL_BOOK_SECTIONS };

export type BookCatalogSections = BookRecord['sections'];

export const ACTIVE_CATALOG_SECTION_CODES: readonly CatalogSectionCode[] = [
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
    title: '卷首',
    tips: '显示在目录之前的内容',
  },
  body: {
    title: '正文',
    tips: '建议放源流、字辈、碑文等',
  },
  lineage: {
    title: '谱系',
    tips: '族丁检索表、吊线图、谱系表',
  },
  appendix: {
    title: '附录',
    tips: '',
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

function isCanonicalSectionCode(value: string): value is CatalogSectionCode {
  return (
    value === 'preface' ||
    value === 'body' ||
    value === 'lineage' ||
    value === 'appendix'
  );
}

function resolveTargetVolumeId(
  volumes: CatalogVolume[],
  volumeId?: string,
  sectionCode?: CatalogSectionCode,
): CatalogSectionCode {
  const raw = volumeId ?? sectionCode;
  if (raw && isCanonicalSectionCode(raw) && volumes.some((v) => v.id === raw)) {
    return raw;
  }
  return 'body';
}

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

function nodeContainsLineage(node: CatalogNode): boolean {
  if (node.nodeType === 'lineage') return true;
  if (node.nodeType === 'chapter') {
    return node.children.some((child) => child.nodeType === 'lineage');
  }
  return false;
}

function syncLegacyMirror(
  sections: BookCatalogSections,
  volumes: CatalogVolume[],
): BookCatalogSections {
  const prefaceVol = volumes.find((v) => v.id === 'preface');
  const bodyVol = volumes.find((v) => v.id === 'body');
  const lineageVol = volumes.find((v) => v.id === 'lineage');
  const appendixVol = volumes.find((v) => v.id === 'appendix');
  return {
    ...sections,
    preface: {
      ...sections.preface,
      code: 'preface',
      label: SECTION_META.preface.title,
      hint: SECTION_META.preface.tips,
      collapsed: prefaceVol?.collapsed ?? false,
      items: prefaceVol?.items ?? [],
    },
    body: {
      ...sections.body,
      code: 'body',
      label: SECTION_META.body.title,
      hint: SECTION_META.body.tips,
      collapsed: bodyVol?.collapsed ?? false,
      items: bodyVol?.items ?? [],
    },
    lineage: {
      ...sections.lineage,
      code: 'lineage',
      label: SECTION_META.lineage.title,
      hint: SECTION_META.lineage.tips,
      collapsed: lineageVol?.collapsed ?? false,
      items: lineageVol?.items ?? [],
    },
    appendix: {
      ...sections.appendix,
      code: 'appendix',
      label: SECTION_META.appendix.title,
      hint: SECTION_META.appendix.tips,
      collapsed: appendixVol?.collapsed ?? false,
      items: appendixVol?.items ?? [],
    },
    volumes,
  };
}

/**
 * 唯一真相源（ADR-0108）：
 * 固定为「卷首 / 正文 / 谱系 / 附录」四段结构；
 * 兼容历史自定义分卷（ADR-0106）与旧四段槽位数据，无损归一化至四段。
 */
export function normalizeBookCatalogSections(
  sections: BookCatalogSections,
): BookCatalogSections {
  const rawVolumes = sections.volumes;
  const legacyPreface = sections.preface?.items ?? [];
  const legacyBody = sections.body?.items ?? [];
  const legacyLineage = sections.lineage?.items ?? [];
  const legacyAppendix = sections.appendix?.items ?? [];

  if (rawVolumes && rawVolumes.length > 0) {
    const isAlreadyCanonical =
      rawVolumes.length === ACTIVE_CATALOG_SECTION_CODES.length &&
      ACTIVE_CATALOG_SECTION_CODES.every(
        (code, idx) =>
          rawVolumes[idx].id === code &&
          rawVolumes[idx].title === SECTION_META[code].title,
      );

    const volumesHaveAnyItems = rawVolumes.some((vol) => vol.items.length > 0);
    const legacySlotsHaveItems =
      legacyPreface.length > 0 ||
      legacyBody.length > 0 ||
      legacyLineage.length > 0 ||
      legacyAppendix.length > 0;

    if (!volumesHaveAnyItems && legacySlotsHaveItems) {
      const hydrated: CatalogVolume[] = [
        {
          id: 'preface',
          title: SECTION_META.preface.title,
          collapsed: Boolean(sections.preface?.collapsed),
          items: stripRemovedSystemNodes(legacyPreface),
        },
        {
          id: 'body',
          title: SECTION_META.body.title,
          collapsed: Boolean(sections.body?.collapsed),
          items: stripRemovedSystemNodes(legacyBody),
        },
        {
          id: 'lineage',
          title: SECTION_META.lineage.title,
          collapsed: Boolean(sections.lineage?.collapsed),
          items: stripRemovedSystemNodes(legacyLineage),
        },
        {
          id: 'appendix',
          title: SECTION_META.appendix.title,
          collapsed: Boolean(sections.appendix?.collapsed),
          items: stripRemovedSystemNodes(legacyAppendix),
        },
      ];
      return syncLegacyMirror(sections, hydrated);
    }

    if (isAlreadyCanonical) {
      let changed = false;
      const cleanedVolumes = rawVolumes.map((vol) => {
        const cleaned = stripRemovedSystemNodes(vol.items);
        if (cleaned !== vol.items) {
          changed = true;
          return { ...vol, items: cleaned };
        }
        return vol;
      });
      if (!changed) return sections;
      return syncLegacyMirror(sections, cleanedVolumes);
    }

    // 迁移历史自定义分卷（如三卷本 / 八卷本 / 自定义卷）至固定四段
    const prefaceItems: CatalogNode[] = [];
    const bodyItems: CatalogNode[] = [];
    const lineageItems: CatalogNode[] = [];
    const appendixItems: CatalogNode[] = [];
    const seenIds = new Set<string>();

    const pushUnique = (target: CatalogNode[], items: CatalogNode[]) => {
      for (const item of items) {
        if (seenIds.has(item.id)) continue;
        seenIds.add(item.id);
        target.push(item);
      }
    };

    for (const vol of rawVolumes) {
      const cleaned = stripRemovedSystemNodes(vol.items);
      if (vol.id === 'preface') {
        pushUnique(prefaceItems, cleaned);
      } else if (vol.id === 'appendix') {
        pushUnique(appendixItems, cleaned);
      } else if (vol.id === 'lineage') {
        pushUnique(lineageItems, cleaned);
      } else {
        for (const item of cleaned) {
          if (nodeContainsLineage(item)) {
            pushUnique(lineageItems, [item]);
          } else {
            pushUnique(bodyItems, [item]);
          }
        }
      }
    }

    if (legacyLineage.length > 0) {
      pushUnique(lineageItems, stripRemovedSystemNodes(legacyLineage));
    }

    const collapsedById = new Map(
      rawVolumes.map((vol) => [vol.id, Boolean(vol.collapsed)]),
    );

    const normalizedVolumes: CatalogVolume[] = [
      {
        id: 'preface',
        title: SECTION_META.preface.title,
        collapsed: collapsedById.get('preface') ?? false,
        items: prefaceItems,
      },
      {
        id: 'body',
        title: SECTION_META.body.title,
        collapsed: collapsedById.get('body') ?? false,
        items: bodyItems,
      },
      {
        id: 'lineage',
        title: SECTION_META.lineage.title,
        collapsed: collapsedById.get('lineage') ?? false,
        items: lineageItems,
      },
      {
        id: 'appendix',
        title: SECTION_META.appendix.title,
        collapsed: collapsedById.get('appendix') ?? false,
        items: appendixItems,
      },
    ];
    return syncLegacyMirror(sections, normalizedVolumes);
  }

  const migratedVolumes: CatalogVolume[] = [
    {
      id: 'preface',
      title: SECTION_META.preface.title,
      collapsed: Boolean(sections.preface?.collapsed),
      items: stripRemovedSystemNodes(legacyPreface),
    },
    {
      id: 'body',
      title: SECTION_META.body.title,
      collapsed: Boolean(sections.body?.collapsed),
      items: stripRemovedSystemNodes(legacyBody),
    },
    {
      id: 'lineage',
      title: SECTION_META.lineage.title,
      collapsed: Boolean(sections.lineage?.collapsed),
      items: stripRemovedSystemNodes(legacyLineage),
    },
    {
      id: 'appendix',
      title: SECTION_META.appendix.title,
      collapsed: Boolean(sections.appendix?.collapsed),
      items: stripRemovedSystemNodes(legacyAppendix),
    },
  ];

  return syncLegacyMirror(sections, migratedVolumes);
}

export function getCatalogVolumes(
  sections: BookCatalogSections,
): CatalogVolume[] {
  return normalizeBookCatalogSections(sections).volumes ?? [];
}

export function findCatalogVolume(
  sections: BookCatalogSections,
  volumeId: string,
): CatalogVolume | undefined {
  const volumes = getCatalogVolumes(sections);
  return volumes.find((v) => v.id === volumeId);
}

export function getVolumeItems(
  sections: BookCatalogSections,
  volumeId: string,
): CatalogNode[] {
  return findCatalogVolume(sections, volumeId)?.items ?? [];
}

export function getSectionItems(
  sections: BookCatalogSections,
  code: CatalogSectionCode,
): CatalogNode[] {
  return getVolumeItems(sections, code);
}

export function countCatalogItems(sections: BookCatalogSections): number {
  return getCatalogVolumes(sections).reduce(
    (sum, vol) => sum + vol.items.length,
    0,
  );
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
    ctx: {
      volumeId: string;
      volumeTitle: string;
      sectionCode: CatalogSectionCode;
      chapterId?: string;
      chapterTitle?: string;
    },
  ) => void,
): void {
  const volumes = getCatalogVolumes(sections);
  for (const vol of volumes) {
    const sectionCode: CatalogSectionCode = isCanonicalSectionCode(vol.id)
      ? vol.id
      : 'body';
    for (const entry of flattenCatalogLeaves(vol.items)) {
      visit(entry.leaf, {
        volumeId: vol.id,
        volumeTitle: vol.title,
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
  const volumes = sections.volumes ?? [];

  switch (command.type) {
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
            const nextItems = [...vol.items];
            const safeIdx = Math.max(
              0,
              Math.min(command.targetIndex, nextItems.length),
            );
            nextItems.splice(safeIdx, 0, nodeToInsert);
            return { ...vol, collapsed: false, items: nextItems };
          }
          if (command.targetChapterId) {
            let inserted = false;
            const nextItems = vol.items.map((item) => {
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
              return { ...vol, collapsed: false, items: nextItems };
            }
          }
          const nextItems = [...vol.items];
          const safeIdx = Math.max(
            0,
            Math.min(command.targetIndex, nextItems.length),
          );
          nextItems.splice(safeIdx, 0, nodeToInsert);
          return { ...vol, collapsed: false, items: nextItems };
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
