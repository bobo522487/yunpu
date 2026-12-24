import type {
  BookSectionsInput,
  CatalogNode,
  CatalogSectionCode,
  CatalogVolume,
} from "./schemas";

const SECTION_CODES: readonly CatalogSectionCode[] = [
  "preface",
  "body",
  "lineage",
  "appendix",
];

export interface PruneBookSectionRefsTarget {
  articleId?: string;
  lineageId?: string;
  personId?: string;
  personIds?: readonly string[];
}

export interface PruneBookSectionRefsResult {
  sections: BookSectionsInput;
  changed: boolean;
}

function pruneNodeList(
  items: readonly CatalogNode[],
  target: PruneBookSectionRefsTarget,
  personIdSet: ReadonlySet<string> | null,
): { items: CatalogNode[]; changed: boolean } {
  let changed = false;
  const next: CatalogNode[] = [];

  for (const node of items) {
    if (node.nodeType === "chapter") {
      const prunedChildren = pruneNodeList(node.children, target, personIdSet);
      if (prunedChildren.changed) {
        changed = true;
        // 保留空章节结构，避免用户命名的章节标题无声消失。
        next.push({
          ...node,
          children: prunedChildren.items as typeof node.children,
        });
      } else {
        next.push(node);
      }
      continue;
    }

    if (
      target.articleId &&
      node.nodeType === "article" &&
      node.sourceArticleId === target.articleId
    ) {
      changed = true;
      continue;
    }

    if (
      target.lineageId &&
      node.nodeType === "lineage" &&
      node.chartId === target.lineageId
    ) {
      changed = true;
      continue;
    }

    if (
      personIdSet &&
      node.nodeType === "lineage" &&
      node.endMemberId &&
      personIdSet.has(node.endMemberId)
    ) {
      changed = true;
      const { endMemberId: _endId, endMemberName: _endName, ...rest } = node;
      next.push({
        ...rest,
        descendantScope:
          node.descendantScope === "member" ||
          node.descendantScope === "member_inclusive"
            ? "all"
            : node.descendantScope,
      });
      continue;
    }

    next.push(node);
  }

  return { items: changed ? next : (items as CatalogNode[]), changed };
}

/**
 * 级联清理谱书 `sections`（同步覆盖 `volumes` 与四段旧镜像，保留空章节）中
 * 已删除谱文、世系或结束族人的悬空引用。
 * 注意：`startMemberId` 在 Schema 中为必填，故不在数据库层清空，由巡检告警且编译期禁止静默回退。
 */
export function pruneDeletedBookSectionRefs(
  sections: BookSectionsInput,
  target: PruneBookSectionRefsTarget,
): PruneBookSectionRefsResult {
  const personIds: string[] = [];
  if (target.personId) personIds.push(target.personId);
  if (target.personIds && target.personIds.length > 0) {
    personIds.push(...target.personIds);
  }
  const personIdSet = personIds.length > 0 ? new Set(personIds) : null;
  if (!target.articleId && !target.lineageId && !personIdSet) {
    return { sections, changed: false };
  }

  let changed = false;
  let nextVolumes: CatalogVolume[] | undefined = sections.volumes;
  if (Array.isArray(sections.volumes)) {
    const mapped = sections.volumes.map((vol) => {
      const res = pruneNodeList(vol.items, target, personIdSet);
      if (res.changed) {
        changed = true;
        return { ...vol, items: res.items };
      }
      return vol;
    });
    if (changed) nextVolumes = mapped;
  }

  const nextSections: BookSectionsInput = {
    ...sections,
    ...(nextVolumes !== undefined ? { volumes: nextVolumes } : {}),
  };

  for (const code of SECTION_CODES) {
    const section = sections[code];
    if (!section) continue;
    const res = pruneNodeList(section.items, target, personIdSet);
    if (res.changed) {
      changed = true;
      nextSections[code] = { ...section, items: res.items };
    }
  }

  if (!changed) return { sections, changed: false };

  // 若存在 volumes，则将四段镜像与 volumes 保持严格一致。
  if (Array.isArray(nextSections.volumes)) {
    const byId = new Map(nextSections.volumes.map((v) => [v.id, v]));
    for (const code of SECTION_CODES) {
      const vol = byId.get(code);
      if (vol && nextSections[code]) {
        nextSections[code] = {
          ...nextSections[code],
          collapsed: vol.collapsed,
          items: vol.items,
        };
      }
    }
  }

  return { sections: nextSections, changed: true };
}
