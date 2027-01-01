import { CANONICAL_BOOK_SECTIONS, FIXED_BOOK_PAGE_KEYS } from '@yunpu/shared';
import type {
  BookRecord,
  CatalogArticleNode,
  CatalogLeafNode,
  CatalogNode,
  CatalogSectionCode,
  CatalogVolume,
  FixedBookPageKey,
  FixedBookSubPageKey,
  SystemBookNodeKind,
} from '../types';

/**
 * 谱书目录结构归一化、元信息常量与查询遍历层（ADR-0108）。
 */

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
    title: '世系',
    tips: '世系图、世系表',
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

export function isCanonicalSectionCode(
  value: string,
): value is CatalogSectionCode {
  return (
    value === 'preface' ||
    value === 'body' ||
    value === 'lineage' ||
    value === 'appendix'
  );
}

export function resolveTargetVolumeId(
  volumes: CatalogVolume[],
  volumeId?: string,
  sectionCode?: CatalogSectionCode,
): string {
  const raw = volumeId ?? sectionCode;
  if (raw && volumes.some((v) => v.id === raw)) {
    return raw;
  }
  if (volumes.some((v) => v.id === 'body')) {
    return 'body';
  }
  return volumes[0]?.id ?? 'body';
}

function stripRemovedSystemNodes(items: CatalogNode[]): CatalogNode[] {
  let changed = false;
  const out: CatalogNode[] = [];
  for (const item of items) {
    if (item.nodeType === 'system' && (item.kind as string) === 'colophon') {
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

function buildCanonicalVolumes(
  itemsByCode: Record<CatalogSectionCode, CatalogNode[]>,
  collapsedByCode: Record<CatalogSectionCode, boolean>,
): CatalogVolume[] {
  return ACTIVE_CATALOG_SECTION_CODES.map((code) => ({
    id: code,
    title: SECTION_META[code].title,
    collapsed: collapsedByCode[code],
    items: itemsByCode[code],
  }));
}

export function syncLegacyMirror(
  sections: BookCatalogSections,
  volumes: CatalogVolume[],
): BookCatalogSections {
  const byId = new Map(volumes.map((v) => [v.id, v]));
  const slot = (code: CatalogSectionCode) => {
    const vol = byId.get(code);
    return {
      ...sections[code],
      code,
      label: SECTION_META[code].title,
      hint: SECTION_META[code].tips,
      collapsed: vol?.collapsed ?? false,
      items: vol?.items ?? [],
    };
  };
  return {
    ...sections,
    preface: slot('preface'),
    body: slot('body'),
    lineage: slot('lineage'),
    appendix: slot('appendix'),
    volumes,
  };
}

/**
 * 唯一真相源（ADR-0108）：
 * 固定为「卷首 / 正文 / 世系 / 附录」四段结构；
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

  const legacyCollapsed: Record<CatalogSectionCode, boolean> = {
    preface: Boolean(sections.preface?.collapsed),
    body: Boolean(sections.body?.collapsed),
    lineage: Boolean(sections.lineage?.collapsed),
    appendix: Boolean(sections.appendix?.collapsed),
  };

  if (sections.freeformCatalog && Array.isArray(rawVolumes)) {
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
      return syncLegacyMirror(
        sections,
        buildCanonicalVolumes(
          {
            preface: stripRemovedSystemNodes(legacyPreface),
            body: stripRemovedSystemNodes(legacyBody),
            lineage: stripRemovedSystemNodes(legacyLineage),
            appendix: stripRemovedSystemNodes(legacyAppendix),
          },
          legacyCollapsed,
        ),
      );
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

    return syncLegacyMirror(
      sections,
      buildCanonicalVolumes(
        {
          preface: prefaceItems,
          body: bodyItems,
          lineage: lineageItems,
          appendix: appendixItems,
        },
        {
          preface: collapsedById.get('preface') ?? false,
          body: collapsedById.get('body') ?? false,
          lineage: collapsedById.get('lineage') ?? false,
          appendix: collapsedById.get('appendix') ?? false,
        },
      ),
    );
  }

  return syncLegacyMirror(
    sections,
    buildCanonicalVolumes(
      {
        preface: stripRemovedSystemNodes(legacyPreface),
        body: stripRemovedSystemNodes(legacyBody),
        lineage: stripRemovedSystemNodes(legacyLineage),
        appendix: stripRemovedSystemNodes(legacyAppendix),
      },
      legacyCollapsed,
    ),
  );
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
  return getCatalogVolumes(sections).find((v) => v.id === volumeId);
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

export const ALL_FIXED_BOOK_PAGE_KEYS: readonly FixedBookPageKey[] =
  FIXED_BOOK_PAGE_KEYS;

export const FIXED_BOOK_PAGE_META: Record<
  FixedBookPageKey,
  { label: string; description: string }
> = {
  cover: {
    label: '封面',
    description: '封一主封面与封二内衬页',
  },
  title_page: {
    label: '扉页',
    description: '扉页正面与版权牌记反面',
  },
  toc: {
    label: '总目',
    description: '自动汇总本册各卷目与页码',
  },
  index: {
    label: '检索表',
    description: '按世次与姓名自动生成族人检索',
  },
  back_cover: {
    label: '封底',
    description: '封三内衬与封底提要存档号',
  },
};

const FIXED_BOOK_PAGE_REMOVE_MEMBERS: Partial<Record<FixedBookPageKey, readonly string[]>> = {
  cover: ['封面（封一）', '内页（封二）'],
  title_page: ['扉页（正面）', '版权牌记（反面）'],
  back_cover: ['内页（封三）', '封底（封四）'],
};

/** 移出固定页二次确认弹窗文案（明确列出成组一并移出的页面，避免误删）。 */
export function getRemoveFixedPageDialogCopy(pageKey: FixedBookPageKey): {
  title: string;
  description: string;
  confirmLabel: string;
} {
  const meta = FIXED_BOOK_PAGE_META[pageKey];
  const members = FIXED_BOOK_PAGE_REMOVE_MEMBERS[pageKey];
  return {
    title: `移出固定页「${meta.label}」？`,
    description: members
      ? `「${meta.label}」为成组固定页，确认后将同时从本册移出「${members.join('」与「')}」。后续可通过「添加固定页」重新启用。`
      : `确认后将从本册移出「${meta.label}」。后续可通过「添加固定页」重新启用。`,
    confirmLabel: '确认移出',
  };
}

/**
 * 解析当前谱书已启用的固定页清单（ADR-0204）：
 * - 缺省（undefined）视为存量老谱书，自动兼容启用全部 5 类固定页；
 * - 显式传入数组（如新建空谱书 `[]`）时，按标准书目顺序去重返回。
 */
export function resolveEnabledFixedPages(
  sections: BookCatalogSections | undefined,
): FixedBookPageKey[] {
  const raw = sections?.enabledFixedPages;
  if (raw === undefined) {
    return [...ALL_FIXED_BOOK_PAGE_KEYS];
  }
  const set = new Set<FixedBookPageKey>(raw);
  return ALL_FIXED_BOOK_PAGE_KEYS.filter((key) => set.has(key));
}

export function hasEnabledFixedPage(
  sections: BookCatalogSections | undefined,
  key: FixedBookPageKey,
): boolean {
  return resolveEnabledFixedPages(sections).includes(key);
}

export function isBookContainerEmpty(
  sections: BookCatalogSections | undefined,
): boolean {
  if (!sections) return true;
  return (
    resolveEnabledFixedPages(sections).length === 0 &&
    countCatalogItems(sections) === 0
  );
}

export const FIXED_SUB_PAGES_BY_GROUP: Record<
  'cover' | 'title_page' | 'back_cover',
  readonly FixedBookSubPageKey[]
> = {
  cover: ['cover', 'cover_inside'],
  title_page: ['title_page', 'copyright'],
  back_cover: ['back_cover_inside', 'back_cover'],
};

export const FIXED_SUB_PAGE_GROUP_MAP: Record<
  FixedBookSubPageKey,
  'cover' | 'title_page' | 'back_cover'
> = {
  cover: 'cover',
  cover_inside: 'cover',
  title_page: 'title_page',
  copyright: 'title_page',
  back_cover_inside: 'back_cover',
  back_cover: 'back_cover',
};

export const FIXED_SUB_PAGE_LABELS: Record<FixedBookSubPageKey, string> = {
  cover: '封面（封一）',
  cover_inside: '内页（封二）',
  title_page: '扉页（正面）',
  copyright: '扉页（反面）',
  back_cover_inside: '内页（封三）',
  back_cover: '封底（封四）',
};

export function resolveVolumeInToc(vol: Pick<CatalogVolume, 'id' | 'inToc'>): boolean {
  if (typeof vol.inToc === 'boolean') return vol.inToc;
  return vol.id !== 'preface';
}

export function resolveFixedLabel(
  sections: BookCatalogSections | undefined,
  key: string,
  fallback: string,
): string {
  const custom = sections?.fixedLabels?.[key]?.trim();
  return custom || fallback;
}

export function resolveFixedInToc(
  sections: BookCatalogSections | undefined,
  key: string,
  fallback: boolean,
): boolean {
  const custom = sections?.fixedInToc?.[key];
  return typeof custom === 'boolean' ? custom : fallback;
}

export function resolveDisabledFixedSubPages(
  sections: BookCatalogSections | undefined,
): Set<FixedBookSubPageKey> {
  return new Set(sections?.disabledFixedSubPages ?? []);
}

export function isFixedSubPageEnabled(
  sections: BookCatalogSections | undefined,
  subPageKey: FixedBookSubPageKey,
): boolean {
  const groupKey = FIXED_SUB_PAGE_GROUP_MAP[subPageKey];
  if (!hasEnabledFixedPage(sections, groupKey)) return false;
  return !resolveDisabledFixedSubPages(sections).has(subPageKey);
}

/**
 * 解析顶层目录树节点有序 ID 清单（ADR-0236）：
 * - 缺省 `topLevelOrder` 时按默认九段模板派生：`folder:front_cover` → `folder:title_page` → `vol:preface` → `binding:toc` → 其余 `vol:*`（`lineage` 前插 `binding:index`）→ `folder:back_cover`；
 * - 显式提供 `topLevelOrder` 时优先保留用户排序，并将新增节点安全补入（置于 `folder:back_cover` 之前）且过滤已删节点。
 */
export function resolveTopLevelCatalogOrder(
  sections: BookCatalogSections,
): string[] {
  const normalized = normalizeBookCatalogSections(sections);
  const volumes = normalized.volumes ?? [];
  const enabledFixed = new Set(resolveEnabledFixedPages(normalized));

  const canonical: string[] = [];
  if (enabledFixed.has('cover')) canonical.push('folder:front_cover');
  if (enabledFixed.has('title_page')) canonical.push('folder:title_page');

  const hasPreface = volumes.some((v) => v.id === 'preface');
  if (hasPreface) canonical.push('vol:preface');
  if (enabledFixed.has('toc')) canonical.push('binding:toc');

  let indexInserted = false;
  for (const vol of volumes) {
    if (vol.id === 'preface') continue;
    if (vol.id === 'lineage' && enabledFixed.has('index') && !indexInserted) {
      canonical.push('binding:index');
      indexInserted = true;
    }
    canonical.push(`vol:${vol.id}`);
  }
  if (enabledFixed.has('index') && !indexInserted) {
    canonical.push('binding:index');
  }
  if (enabledFixed.has('back_cover')) canonical.push('folder:back_cover');

  const savedOrder = normalized.topLevelOrder;
  if (!savedOrder || savedOrder.length === 0) {
    return canonical;
  }

  const validSet = new Set(canonical);
  const seen = new Set<string>();
  const ordered: string[] = [];
  for (const id of savedOrder) {
    if (validSet.has(id) && !seen.has(id)) {
      seen.add(id);
      ordered.push(id);
    }
  }
  const missing = canonical.filter((id) => !seen.has(id));
  if (missing.length > 0) {
    const backIdx = ordered.indexOf('folder:back_cover');
    if (backIdx >= 0) {
      ordered.splice(backIdx, 0, ...missing);
    } else {
      ordered.push(...missing);
    }
  }
  return ordered;
}
