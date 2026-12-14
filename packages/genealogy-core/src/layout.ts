/**
 * 双端共享的谱系布局：只产出结构与次序（世次 / 行 / 列 / 行内序），不产出像素。
 *
 * - 竖版（世系树）：`row` = 世次带，`lane` = 夫妻块列序，`order` = 行内序号；
 * - 横版（大纲）：`row` = 大纲行，`lane` = 世次列，`order` = 行内序号（每行仅一人）。
 *
 * 具体卡片宽高、间距、连线曲率由端侧按设计令牌决定（ADR-0085）。
 */

import {
  buildVisibleTree,
  getParents,
  getPersonGeneration,
  resolveAttachedSpouseAnchorId,
  type Topology,
  type VisibleTree,
} from "./topology";
import type { CorePerson, LayoutDirection, LineageScope } from "./types";

export interface LayoutOptions {
  direction?: LayoutDirection;
  collapsedPersonIds?: Iterable<string>;
  /** 视图范围仅作标注：五服 / 全谱的节点集合由后端 `/subgraph` 决定。 */
  scope?: LineageScope;
}

export interface LayoutNode {
  personId: string;
  /** 绝对世次（第 X 世）。 */
  generation: number;
  row: number;
  lane: number;
  order: number;
  /** 依附配偶所属的夫妻组合并 ID（= 主脉伴侣 personId）；主脉本人为 null。 */
  spouseGroupId: string | null;
  isAttachedSpouse: boolean;
  isFirstAncestor: boolean;
}

export type LayoutEdgeKind = "bloodline" | "marriage";

export interface LayoutEdge {
  from: string;
  to: string;
  kind: LayoutEdgeKind;
}

export interface LayoutResult {
  nodes: LayoutNode[];
  edges: LayoutEdge[];
  minGeneration: number;
  maxGeneration: number;
  rows: number;
  columns: number;
  direction: LayoutDirection;
  scope: LineageScope;
}

interface DraftNode {
  personId: string;
  generation: number;
  row: number;
  lane: number;
  spouseGroupId: string | null;
  isAttachedSpouse: boolean;
}

/**
 * 按子女实际记录的另一位父辈，把主脉子女拆成「各依附配偶所出」与「生母/生父不详」两组，
 * 与 Web 端 `groupChildrenBySpouse` 完全一致。
 */
function groupChildrenBySpouse(
  personId: string,
  children: readonly CorePerson[],
  attachedSpouses: readonly CorePerson[],
  topology: Topology,
): {
  childrenBySpouse: Map<string, CorePerson[]>;
  unassignedChildren: CorePerson[];
} {
  const childrenBySpouse = new Map<string, CorePerson[]>();
  const spouseIdSet = new Set(attachedSpouses.map((spouse) => spouse.id));
  for (const spouse of attachedSpouses) childrenBySpouse.set(spouse.id, []);

  const unassignedChildren: CorePerson[] = [];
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

function resolvePrimaryRootId(visible: VisibleTree): string | null {
  const found = visible.visibleRoots.find(
    (root) =>
      getPersonGeneration(visible.topology, root.id) === visible.minGeneration,
  );
  return found?.id ?? visible.visibleRoots[0]?.id ?? null;
}

function isFirstAncestorPerson(
  visible: VisibleTree,
  personId: string,
  primaryRootId: string | null,
  generation: number,
): boolean {
  if (personId !== primaryRootId) return false;
  if (generation !== visible.minGeneration) return false;
  if (generation !== visible.topology.startGeneration) return false;
  if (getParents(visible.topology, personId).length > 0) return false;
  // 窗口化子图（limit 截断）中仍有图谱外父辈的节点不是真始祖
  if ((visible.topology.parentCountsByPerson.get(personId) ?? 0) > 0)
    return false;
  return !resolveAttachedSpouseAnchorId(visible.topology, personId);
}

function assignOrder(nodes: DraftNode[]): Array<DraftNode & { order: number }> {
  const byRow = new Map<number, DraftNode[]>();
  for (const node of nodes) {
    const bucket = byRow.get(node.row);
    if (bucket) bucket.push(node);
    else byRow.set(node.row, [node]);
  }
  const ordered = new Map<string, number>();
  for (const bucket of byRow.values()) {
    bucket
      .slice()
      .sort((a, b) => a.lane - b.lane || a.personId.localeCompare(b.personId))
      .forEach((node, index) => {
        ordered.set(node.personId, index);
      });
  }
  return nodes.map((node) => ({
    ...node,
    order: ordered.get(node.personId) ?? 0,
  }));
}

function layoutVertical(visible: VisibleTree): {
  nodes: LayoutNode[];
  edges: LayoutEdge[];
  rows: number;
  columns: number;
} {
  const {
    topology,
    visiblePersons,
    visibleRoots,
    minGeneration,
    maxGeneration,
  } = visible;
  const primaryRootId = resolvePrimaryRootId(visible);

  const drafts: DraftNode[] = [];
  const edges: LayoutEdge[] = [];
  const placed = new Set<string>();
  let laneCursor = 0;

  const placeCard = (
    person: CorePerson,
    spouseGroupId: string | null,
    isAttachedSpouse: boolean,
  ): void => {
    const generation = getPersonGeneration(topology, person.id);
    drafts.push({
      personId: person.id,
      generation,
      row: generation - minGeneration,
      lane: laneCursor,
      spouseGroupId,
      isAttachedSpouse,
    });
    laneCursor += 1;
  };

  const layoutBlock = (person: CorePerson): void => {
    if (placed.has(person.id)) return;
    placed.add(person.id);
    placeCard(person, null, false);

    const attachedSpouses =
      visible.visibleSpousesByPartner.get(person.id) ?? [];
    for (const spouse of attachedSpouses) {
      if (placed.has(spouse.id)) continue;
      placed.add(spouse.id);
      placeCard(spouse, person.id, true);
      edges.push({ from: person.id, to: spouse.id, kind: "marriage" });
    }

    const visibleChildren = visible.getVisibleChildren(person.id);
    const { childrenBySpouse, unassignedChildren } = groupChildrenBySpouse(
      person.id,
      visibleChildren,
      attachedSpouses,
      topology,
    );

    for (const child of unassignedChildren) {
      edges.push({ from: person.id, to: child.id, kind: "bloodline" });
      layoutBlock(child);
    }
    for (const spouse of attachedSpouses) {
      for (const child of childrenBySpouse.get(spouse.id) ?? []) {
        edges.push({ from: spouse.id, to: child.id, kind: "bloodline" });
        layoutBlock(child);
      }
    }
  };

  for (const root of visibleRoots) layoutBlock(root);

  // 兜底：未连通的可见孤立人物单独占列
  for (const person of visiblePersons) {
    if (placed.has(person.id)) continue;
    placeCard(person, null, false);
    placed.add(person.id);
  }

  const nodes = assignOrder(drafts).map((node) => ({
    ...node,
    isFirstAncestor: isFirstAncestorPerson(
      visible,
      node.personId,
      primaryRootId,
      node.generation,
    ),
  }));

  const columns = nodes.reduce((max, node) => Math.max(max, node.lane + 1), 0);
  return {
    nodes,
    edges,
    rows: maxGeneration - minGeneration + 1,
    columns,
  };
}

function layoutHorizontal(
  visible: VisibleTree,
  collapsedPersonIds: ReadonlySet<string>,
): { nodes: LayoutNode[]; edges: LayoutEdge[]; rows: number; columns: number } {
  const { topology, visibleRoots, minGeneration, maxGeneration } = visible;
  const primaryRootId = resolvePrimaryRootId(visible);

  const drafts: DraftNode[] = [];
  const edges: LayoutEdge[] = [];
  const visited = new Set<string>();
  let rowCursor = 0;

  const traverse = (person: CorePerson, parentId: string | null): void => {
    if (visited.has(person.id)) return;
    visited.add(person.id);

    const generation = Math.max(
      getPersonGeneration(topology, person.id),
      minGeneration,
    );
    const row = rowCursor;
    rowCursor += 1;
    drafts.push({
      personId: person.id,
      generation,
      row,
      lane: generation - minGeneration,
      spouseGroupId: null,
      isAttachedSpouse: false,
    });
    if (parentId)
      edges.push({ from: parentId, to: person.id, kind: "bloodline" });

    const attachedSpouses =
      visible.visibleSpousesByPartner.get(person.id) ?? [];
    const visibleChildren = visible.getVisibleChildren(person.id);
    const { childrenBySpouse, unassignedChildren } = groupChildrenBySpouse(
      person.id,
      visibleChildren,
      attachedSpouses,
      topology,
    );

    for (const spouse of attachedSpouses) {
      if (visited.has(spouse.id)) continue;
      visited.add(spouse.id);
      const spouseRow = rowCursor;
      rowCursor += 1;
      drafts.push({
        personId: spouse.id,
        generation,
        row: spouseRow,
        lane: generation - minGeneration,
        spouseGroupId: person.id,
        isAttachedSpouse: true,
      });
      edges.push({ from: person.id, to: spouse.id, kind: "marriage" });
      if (collapsedPersonIds.has(spouse.id)) continue;
      for (const child of childrenBySpouse.get(spouse.id) ?? []) {
        traverse(child, spouse.id);
      }
    }

    if (collapsedPersonIds.has(person.id)) return;
    for (const child of unassignedChildren) traverse(child, person.id);
  };

  for (const root of visibleRoots) traverse(root, null);

  const nodes = assignOrder(drafts).map((node) => ({
    ...node,
    isFirstAncestor: isFirstAncestorPerson(
      visible,
      node.personId,
      primaryRootId,
      node.generation,
    ),
  }));

  const columns = nodes.reduce((max, node) => Math.max(max, node.lane + 1), 0);
  return {
    nodes,
    edges,
    rows: rowCursor,
    columns: Math.max(columns, maxGeneration - minGeneration + 1),
  };
}

/** 计算给定拓扑（及其折叠状态）下的结构与次序布局。 */
export function layoutTree(
  topology: Topology,
  options: LayoutOptions = {},
): LayoutResult {
  const direction: LayoutDirection = options.direction ?? "vertical";
  const scope: LineageScope = options.scope ?? "full";
  const collapsedPersonIds =
    options.collapsedPersonIds instanceof Set
      ? (options.collapsedPersonIds as ReadonlySet<string>)
      : new Set(options.collapsedPersonIds ?? []);

  const visible = buildVisibleTree(topology, collapsedPersonIds);
  const result =
    direction === "horizontal"
      ? layoutHorizontal(visible, collapsedPersonIds)
      : layoutVertical(visible);

  return {
    ...result,
    direction,
    scope,
    minGeneration: visible.minGeneration,
    maxGeneration: visible.maxGeneration,
  };
}
