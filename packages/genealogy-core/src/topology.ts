/**
 * 谱系拓扑索引：把人物、亲子关系、配偶关系、世系投影整理为 O(1) 邻接结构，
 * 并给出「依附配偶（入嫁/入赘）」「根节点」「折叠后可见家族树」的共享判定。
 *
 * 与 Web 端 `lineageGraphIndex` / `canvasLayoutEngine.buildVisibleFamilyTree`
 * 保持同一套规则（ADR-0084 折叠口径、ADR-0081 窗口化子图、#236 顶层夫妻锚点）。
 */
import type { CorePerson, CoreRelationKind, TopologyInput } from "./types";

const PARENT_RELATION_KINDS = new Set<CoreRelationKind>([
  "biological_parent",
  "adoptive_parent",
  "ritual_heir",
  "step_parent",
  "foster_parent",
]);

/** 主父关系白名单（与 `@yunpu/shared` 的 `LINEAGE_PARENT_RELATION_KINDS` 等值，此处内联以避免运行时依赖）。 */
const PRIMARY_PARENT_RELATION_KINDS: ReadonlySet<string> = new Set([
  "biological_parent",
  "adoptive_parent",
  "ritual_heir",
]);

const SPOUSE_RELATION_KINDS = new Set<CoreRelationKind>(["spouse", "partner"]);

export interface ParentEdge {
  relationId?: string;
  parentId: string;
  childId: string;
  kind: CoreRelationKind;
  isPrimary: boolean;
  sortOrder: number | null;
  toRoleLabel?: string | null;
}

export interface SpouseEdge {
  relationId?: string;
  personId: string;
  spouseId: string;
  kind: "spouse" | "partner";
  sortOrder: number | null;
  /** 原始关系方向，供无父辈夫妻的锚点判定使用稳定次序。 */
  fromPersonId: string;
  toPersonId: string;
}

export interface Topology {
  /** 谱系起始世次（绝对世次基准）。 */
  readonly startGeneration: number;
  readonly personById: ReadonlyMap<string, CorePerson>;
  readonly parentsByChild: ReadonlyMap<string, readonly ParentEdge[]>;
  readonly primaryParentByChild: ReadonlyMap<string, ParentEdge>;
  readonly childrenByParent: ReadonlyMap<string, readonly ParentEdge[]>;
  readonly spousesByPerson: ReadonlyMap<string, readonly SpouseEdge[]>;
  readonly projectionByPerson: ReadonlyMap<
    string,
    { personId: string; generation: number }
  >;
  readonly parentCountsByPerson: ReadonlyMap<string, number>;
}

const EMPTY_PARENT_EDGES: readonly ParentEdge[] = [];
const EMPTY_SPOUSE_EDGES: readonly SpouseEdge[] = [];

function appendToMap<T>(map: Map<string, T[]>, key: string, value: T): void {
  const existing = map.get(key);
  if (existing) existing.push(value);
  else map.set(key, [value]);
}

/** 构建拓扑索引：同一谱系图内只保留两端人物都存在的关系。 */
export function buildTopology(input: TopologyInput): Topology {
  const personById = new Map(
    input.persons.map((person) => [person.id, person]),
  );
  const parentsByChild = new Map<string, ParentEdge[]>();
  const primaryParentByChild = new Map<string, ParentEdge>();
  const childrenByParent = new Map<string, ParentEdge[]>();
  const spousesByPerson = new Map<string, SpouseEdge[]>();
  const projectionByPerson = new Map(
    (input.projections ?? []).map((item) => [
      item.personId,
      { personId: item.personId, generation: item.generation },
    ]),
  );
  const parentCountsByPerson = new Map<string, number>(
    Object.entries(input.parentCounts ?? {}).filter(
      ([, count]) => typeof count === "number" && count > 0,
    ),
  );

  for (const relation of input.relations) {
    if (!personById.has(relation.fromPersonId)) continue;
    if (!personById.has(relation.toPersonId)) continue;

    if (SPOUSE_RELATION_KINDS.has(relation.kind)) {
      const { id, fromPersonId, toPersonId, kind, sortOrder } = relation;
      appendToMap(spousesByPerson, fromPersonId, {
        relationId: id,
        personId: fromPersonId,
        spouseId: toPersonId,
        kind: kind as "spouse" | "partner",
        sortOrder: sortOrder ?? null,
        fromPersonId,
        toPersonId,
      });
      appendToMap(spousesByPerson, toPersonId, {
        relationId: id,
        personId: toPersonId,
        spouseId: fromPersonId,
        kind: kind as "spouse" | "partner",
        sortOrder: sortOrder ?? null,
        fromPersonId,
        toPersonId,
      });
      continue;
    }

    if (!PARENT_RELATION_KINDS.has(relation.kind)) continue;
    const edge: ParentEdge = {
      relationId: relation.id,
      parentId: relation.fromPersonId,
      childId: relation.toPersonId,
      kind: relation.kind,
      isPrimary: Boolean(relation.isPrimary),
      sortOrder: relation.sortOrder ?? null,
      toRoleLabel: relation.toRoleLabel ?? null,
    };
    appendToMap(parentsByChild, edge.childId, edge);
    appendToMap(childrenByParent, edge.parentId, edge);
    if (
      edge.isPrimary &&
      PRIMARY_PARENT_RELATION_KINDS.has(edge.kind) &&
      !primaryParentByChild.has(edge.childId)
    ) {
      primaryParentByChild.set(edge.childId, edge);
    }
  }

  const rawStart = input.startGeneration ?? 1;
  const startGeneration = Math.max(1, Math.trunc(rawStart || 1));

  return {
    startGeneration,
    personById,
    parentsByChild,
    primaryParentByChild,
    childrenByParent,
    spousesByPerson,
    projectionByPerson,
    parentCountsByPerson,
  };
}

export function getParents(
  topology: Topology,
  personId: string,
): readonly ParentEdge[] {
  return topology.parentsByChild.get(personId) ?? EMPTY_PARENT_EDGES;
}

export function getChildren(
  topology: Topology,
  personId: string,
): readonly ParentEdge[] {
  return topology.childrenByParent.get(personId) ?? EMPTY_PARENT_EDGES;
}

export function getSpouses(
  topology: Topology,
  personId: string,
): readonly SpouseEdge[] {
  return topology.spousesByPerson.get(personId) ?? EMPTY_SPOUSE_EDGES;
}

/** 主脉父辈：优先显式 `is_primary`，否则取第一位非依附配偶父辈。 */
export function getPrimaryParentId(
  topology: Topology,
  personId: string,
): string | null {
  const explicit = topology.primaryParentByChild.get(personId)?.parentId;
  if (explicit) return explicit;
  const parents = getParents(topology, personId);
  if (parents.length === 0) return null;
  const mainLineParent = parents.find(
    (edge) => !resolveAttachedSpouseAnchorId(topology, edge.parentId),
  );
  return (mainLineParent ?? parents[0]).parentId;
}

/**
 * 两位无父辈夫妻之间的稳定锚点排序（严格反对称，杜绝互相认领的死循环）：
 * 图谱外仍有父辈 > 有世系投影 > 显式主父 > 有子女 > 男性 > 原始关系方向 > ID。
 */
function compareRootSpouseAnchorPriority(
  topology: Topology,
  aId: string,
  bId: string,
  edge: SpouseEdge,
): number {
  const aExternalParents =
    (topology.parentCountsByPerson.get(aId) ?? 0) > 0 ? 1 : 0;
  const bExternalParents =
    (topology.parentCountsByPerson.get(bId) ?? 0) > 0 ? 1 : 0;
  if (aExternalParents !== bExternalParents)
    return bExternalParents - aExternalParents;

  const aHasProjection = topology.projectionByPerson.has(aId) ? 1 : 0;
  const bHasProjection = topology.projectionByPerson.has(bId) ? 1 : 0;
  if (aHasProjection !== bHasProjection) return bHasProjection - aHasProjection;

  const aPrimaryParent = getChildren(topology, aId).some(
    (child) => child.isPrimary,
  )
    ? 1
    : 0;
  const bPrimaryParent = getChildren(topology, bId).some(
    (child) => child.isPrimary,
  )
    ? 1
    : 0;
  if (aPrimaryParent !== bPrimaryParent) return bPrimaryParent - aPrimaryParent;

  const aHasChildren = getChildren(topology, aId).length > 0 ? 1 : 0;
  const bHasChildren = getChildren(topology, bId).length > 0 ? 1 : 0;
  if (aHasChildren !== bHasChildren) return bHasChildren - aHasChildren;

  const aMale = topology.personById.get(aId)?.sex === "male" ? 1 : 0;
  const bMale = topology.personById.get(bId)?.sex === "male" ? 1 : 0;
  if (aMale !== bMale) return bMale - aMale;

  if (edge.fromPersonId === aId && edge.toPersonId === bId) return -1;
  if (edge.fromPersonId === bId && edge.toPersonId === aId) return 1;
  return aId.localeCompare(bId);
}

/**
 * 判定 `personId` 是否为依附配偶（入嫁 / 入赘）：
 * 图谱内无父辈，且配偶有父辈或严格赢得根级锚点比较。
 */
export function resolveAttachedSpouseAnchorId(
  topology: Topology,
  personId: string,
): string | null {
  if (getParents(topology, personId).length > 0) return null;
  const spouses = getSpouses(topology, personId);
  if (spouses.length === 0) return null;

  for (const edge of spouses) {
    if (getParents(topology, edge.spouseId).length > 0) return edge.spouseId;
  }
  for (const edge of spouses) {
    if (
      compareRootSpouseAnchorPriority(topology, personId, edge.spouseId, edge) >
      0
    ) {
      return edge.spouseId;
    }
  }
  return null;
}

export function isAttachedSpouseNode(
  topology: Topology,
  personId: string,
): boolean {
  return Boolean(resolveAttachedSpouseAnchorId(topology, personId));
}

/** 绝对世次：依附配偶继承主脉伴侣的投影世次，再叠加起始世次。 */
export function getPersonGeneration(
  topology: Topology,
  personId: string,
): number {
  const baseGeneration = Math.max(1, Math.trunc(topology.startGeneration || 1));
  const anchorId =
    resolveAttachedSpouseAnchorId(topology, personId) ?? personId;
  const generation = topology.projectionByPerson.get(anchorId)?.generation;
  return typeof generation === "number"
    ? generation + baseGeneration
    : baseGeneration;
}

/** 双端一致的默认视图范围：已绑定本人 → 五服，否则 → 全谱。 */
export function resolveDefaultScope(hasBoundPerson: boolean): "wufu" | "full" {
  return hasBoundPerson ? "wufu" : "full";
}

export interface FamilyTree {
  readonly topology: Topology;
  /** 主脉子女（仅 `is_primary` 主父），按 sortOrder 升序、ID 兜底。 */
  readonly childrenByParent: ReadonlyMap<string, readonly CorePerson[]>;
  /** 依附配偶：按配偶关系 sortOrder（缺省 50）升序、ID 兜底。 */
  readonly spousesByPartner: ReadonlyMap<string, readonly CorePerson[]>;
  readonly roots: readonly CorePerson[];
  countDescendants(personId: string): number;
}

interface TreeTopology {
  personById: Map<string, CorePerson>;
  childrenByParent: Map<string, CorePerson[]>;
  spousesByPartner: Map<string, CorePerson[]>;
  roots: CorePerson[];
  countDescendants: (personId: string) => number;
}

function buildTreeTopology(topology: Topology): TreeTopology {
  const { personById: indexById } = topology;
  const personById = new Map(indexById);
  const childrenByParent = new Map<string, CorePerson[]>();
  const spousesByPartner = new Map<string, CorePerson[]>();

  for (const person of personById.values()) {
    const primaryKids: Array<{ kid: CorePerson; order: number }> = [];
    for (const edge of getChildren(topology, person.id)) {
      if (getPrimaryParentId(topology, edge.childId) !== person.id) continue;
      const kid = personById.get(edge.childId);
      if (kid)
        primaryKids.push({
          kid,
          order: edge.sortOrder ?? Number.MAX_SAFE_INTEGER,
        });
    }
    if (primaryKids.length > 0) {
      primaryKids.sort((a, b) =>
        a.order !== b.order
          ? a.order - b.order
          : a.kid.id.localeCompare(b.kid.id),
      );
      childrenByParent.set(
        person.id,
        primaryKids.map((entry) => entry.kid),
      );
    }

    const attachedSpouses: Array<{ spouse: CorePerson; order: number }> = [];
    for (const edge of getSpouses(topology, person.id)) {
      if (resolveAttachedSpouseAnchorId(topology, edge.spouseId) !== person.id)
        continue;
      const spouse = personById.get(edge.spouseId);
      if (spouse) attachedSpouses.push({ spouse, order: edge.sortOrder ?? 50 });
    }
    if (attachedSpouses.length > 0) {
      attachedSpouses.sort((a, b) =>
        a.order !== b.order
          ? a.order - b.order
          : a.spouse.id.localeCompare(b.spouse.id),
      );
      spousesByPartner.set(
        person.id,
        attachedSpouses.map((entry) => entry.spouse),
      );
    }
  }

  const memo = new Map<string, number>();
  const count = (personId: string, stack: Set<string>): number => {
    const cached = memo.get(personId);
    if (cached !== undefined) return cached;
    if (stack.has(personId)) return 0;
    stack.add(personId);
    let total = 0;
    for (const kid of childrenByParent.get(personId) ?? []) {
      if (stack.has(kid.id)) continue;
      total += 1 + count(kid.id, stack);
    }
    stack.delete(personId);
    memo.set(personId, total);
    return total;
  };

  const roots = [...personById.values()]
    .filter((person) => {
      const anchorId = resolveAttachedSpouseAnchorId(topology, person.id);
      if (anchorId && personById.has(anchorId)) return false;
      const primaryParent = getPrimaryParentId(topology, person.id);
      return !primaryParent || !personById.has(primaryParent);
    })
    .sort((a, b) => {
      const generationDiff =
        getPersonGeneration(topology, a.id) -
        getPersonGeneration(topology, b.id);
      if (generationDiff !== 0) return generationDiff;
      const descendantsDiff =
        count(b.id, new Set<string>()) - count(a.id, new Set<string>());
      if (descendantsDiff !== 0) return descendantsDiff;
      return a.id.localeCompare(b.id);
    });

  return {
    personById,
    childrenByParent,
    spousesByPartner,
    roots,
    countDescendants: (personId: string) => count(personId, new Set<string>()),
  };
}

/** 构建竖版 / 横版共享的规范家族树（未考虑折叠）。 */
export function buildFamilyTree(topology: Topology): FamilyTree {
  const tree = buildTreeTopology(topology);
  return {
    topology,
    childrenByParent: tree.childrenByParent,
    spousesByPartner: tree.spousesByPartner,
    roots: tree.roots,
    countDescendants: tree.countDescendants,
  };
}

export interface VisibleTreeOptions {
  /** 可选局部可见树顶（ADR-0092）：仅展示该节点及其下属子树，上方祖先隐藏并可逐级向上展开。 */
  visibleRootId?: string | null;
}

export interface VisibleTree extends FamilyTree {
  readonly visibleRootId: string | null;
  readonly hasHiddenAncestors: boolean;
  readonly hiddenParentId: string | null;
  readonly hiddenPersonIds: ReadonlySet<string>;
  readonly visiblePersons: readonly CorePerson[];
  readonly allVisibleIds: ReadonlySet<string>;
  readonly visibleSpousesByPartner: ReadonlyMap<string, readonly CorePerson[]>;
  readonly visibleRoots: readonly CorePerson[];
  readonly firstAncestorIds: ReadonlySet<string>;
  readonly minGeneration: number;
  readonly maxGeneration: number;
  getVisibleChildren(personId: string): readonly CorePerson[];
}

function resolveMinGeneration(
  persons: readonly CorePerson[],
  topology: Topology,
): number {
  const baseGeneration = Math.max(1, Math.trunc(topology.startGeneration || 1));
  if (persons.length === 0) return baseGeneration;
  let min = Number.POSITIVE_INFINITY;
  for (const person of persons) {
    const generation = Math.max(1, getPersonGeneration(topology, person.id));
    if (generation < min) min = generation;
  }
  return Number.isFinite(min) ? min : baseGeneration;
}

/**
 * 折叠裁剪后的可见家族树（ADR-0084 统一口径）：
 * - 主脉父辈折叠：隐藏其全部依附配偶与全部后代；
 * - 依附配偶折叠：只隐藏「该配偶所出」的子女分支，不影响其他配偶与主脉。
 */
export function buildVisibleTree(
  topology: Topology,
  collapsedPersonIds: Iterable<string> = [],
  options: VisibleTreeOptions = {},
): VisibleTree {
  const tree = buildFamilyTree(topology);
  const collapsed =
    collapsedPersonIds instanceof Set
      ? (collapsedPersonIds as ReadonlySet<string>)
      : new Set(collapsedPersonIds);
  const { childrenByParent, spousesByPartner } = tree;

  const hiddenPersonIds = new Set<string>();

  const markDescendantsHidden = (
    personId: string,
    stack: Set<string>,
  ): void => {
    if (stack.has(personId)) return;
    stack.add(personId);
    const anchorId = resolveAttachedSpouseAnchorId(topology, personId);
    if (anchorId) {
      for (const child of childrenByParent.get(anchorId) ?? []) {
        const isThisSpouseChild = getParents(topology, child.id).some(
          (edge) => edge.parentId === personId,
        );
        if (isThisSpouseChild) markChildAndSubtreeHidden(child, stack);
      }
    } else {
      for (const spouse of spousesByPartner.get(personId) ?? []) {
        hiddenPersonIds.add(spouse.id);
      }
      for (const child of childrenByParent.get(personId) ?? []) {
        markChildAndSubtreeHidden(child, stack);
      }
    }
    stack.delete(personId);
  };

  const markChildAndSubtreeHidden = (
    child: CorePerson,
    stack: Set<string>,
  ): void => {
    hiddenPersonIds.add(child.id);
    for (const spouse of spousesByPartner.get(child.id) ?? []) {
      hiddenPersonIds.add(spouse.id);
      markDescendantsHidden(spouse.id, stack);
    }
    markDescendantsHidden(child.id, stack);
  };

  const rawVisibleRootId = options.visibleRootId ?? null;
  const effectiveVisibleRootId =
    rawVisibleRootId && topology.personById.has(rawVisibleRootId)
      ? rawVisibleRootId
      : null;

  if (effectiveVisibleRootId) {
    const subtreeIds = new Set<string>();
    const collectSubtree = (personId: string): void => {
      if (subtreeIds.has(personId)) return;
      subtreeIds.add(personId);
      for (const spouse of spousesByPartner.get(personId) ?? []) {
        subtreeIds.add(spouse.id);
      }
      for (const child of childrenByParent.get(personId) ?? []) {
        collectSubtree(child.id);
      }
    };
    collectSubtree(effectiveVisibleRootId);
    for (const personId of topology.personById.keys()) {
      if (!subtreeIds.has(personId)) {
        hiddenPersonIds.add(personId);
      }
    }
  }

  for (const personId of collapsed)
    markDescendantsHidden(personId, new Set<string>());

  const visiblePersons = [...topology.personById.values()].filter(
    (person) => !hiddenPersonIds.has(person.id),
  );
  const allVisibleIds = new Set(visiblePersons.map((person) => person.id));

  const visibleSpousesByPartner = new Map<string, CorePerson[]>();
  for (const [partnerId, spouses] of spousesByPartner) {
    if (!allVisibleIds.has(partnerId)) continue;
    const visibleSpouses = spouses.filter((spouse) =>
      allVisibleIds.has(spouse.id),
    );
    if (visibleSpouses.length > 0)
      visibleSpousesByPartner.set(partnerId, visibleSpouses);
  }

  const minGeneration = resolveMinGeneration(visiblePersons, topology);
  const maxGeneration = visiblePersons.reduce(
    (max, person) => Math.max(max, getPersonGeneration(topology, person.id)),
    minGeneration,
  );

  const effectiveRootPerson = effectiveVisibleRootId
    ? topology.personById.get(effectiveVisibleRootId)
    : undefined;
  const filteredRoots = effectiveRootPerson
    ? [effectiveRootPerson].filter((root) => allVisibleIds.has(root.id))
    : tree.roots.filter((root) => allVisibleIds.has(root.id));
  const visibleRoots =
    filteredRoots.length > 0
      ? filteredRoots
      : visiblePersons.filter((person) => {
          const anchor = resolveAttachedSpouseAnchorId(topology, person.id);
          return (
            getPersonGeneration(topology, person.id) === minGeneration &&
            !(anchor && allVisibleIds.has(anchor))
          );
        });

  const rawHiddenParentId = effectiveVisibleRootId
    ? getPrimaryParentId(topology, effectiveVisibleRootId)
    : null;
  const hiddenParentId =
    rawHiddenParentId && topology.personById.has(rawHiddenParentId)
      ? rawHiddenParentId
      : null;
  const hasHiddenAncestors = Boolean(hiddenParentId);

  const getVisibleChildren = (personId: string): readonly CorePerson[] => {
    if (collapsed.has(personId)) return [];
    return (childrenByParent.get(personId) ?? []).filter((child) => {
      const anchor = resolveAttachedSpouseAnchorId(topology, child.id);
      return (
        !hiddenPersonIds.has(child.id) && !(anchor && allVisibleIds.has(anchor))
      );
    });
  };

  const primaryRootId =
    visibleRoots.find(
      (root) => getPersonGeneration(topology, root.id) === minGeneration,
    )?.id ??
    visibleRoots[0]?.id ??
    null;

  const firstAncestorIds = new Set<string>();
  if (primaryRootId) {
    const rootGen = getPersonGeneration(topology, primaryRootId);
    if (
      rootGen === minGeneration &&
      rootGen === topology.startGeneration &&
      getParents(topology, primaryRootId).length === 0 &&
      // 窗口化子图（limit 截断）中仍有图谱外父辈的节点不是真始祖
      (topology.parentCountsByPerson.get(primaryRootId) ?? 0) === 0 &&
      !resolveAttachedSpouseAnchorId(topology, primaryRootId)
    ) {
      firstAncestorIds.add(primaryRootId);
    }
  }

  return {
    topology,
    childrenByParent,
    spousesByPartner,
    roots: tree.roots,
    countDescendants: tree.countDescendants,
    visibleRootId: effectiveVisibleRootId,
    hasHiddenAncestors,
    hiddenParentId,
    hiddenPersonIds,
    visiblePersons,
    allVisibleIds,
    visibleSpousesByPartner,
    visibleRoots,
    firstAncestorIds,
    minGeneration,
    maxGeneration,
    getVisibleChildren,
  };
}

/**
 * 按子女实际记录的另一位父辈，把主脉子女拆成「各依附配偶所出」与「生母/生父不详」两组。
 * Web 画布引擎与核心结构布局共享同一实现（ADR-0085）。
 */
export function groupChildrenBySpouse<T extends { id: string }>(
  personId: string,
  children: readonly T[],
  attachedSpouses: readonly { id: string }[],
  topology: Topology,
): {
  childrenBySpouse: Map<string, T[]>;
  unassignedChildren: T[];
} {
  const childrenBySpouse = new Map<string, T[]>();
  const spouseIdSet = new Set(attachedSpouses.map((spouse) => spouse.id));
  for (const spouse of attachedSpouses) childrenBySpouse.set(spouse.id, []);

  const unassignedChildren: T[] = [];
  for (const child of children) {
    const matchedSpouseEdge = getParents(topology, child.id).find(
      (edge) => edge.parentId !== personId && spouseIdSet.has(edge.parentId),
    );
    if (matchedSpouseEdge)
      childrenBySpouse.get(matchedSpouseEdge.parentId)?.push(child);
    else unassignedChildren.push(child);
  }
  return { childrenBySpouse, unassignedChildren };
}
