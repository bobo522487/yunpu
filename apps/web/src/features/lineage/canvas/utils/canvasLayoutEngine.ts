import {
  getChildren,
  getParents,
  getPrimaryParentId,
  getSpouses,
  resolveAttachedSpouseAnchorId,
  type LineageGraphIndex,
} from '../../domain/lineageGraphIndex';
import { createLineageReadModel } from '../../domain/lineageReadModel';
import type { PersonDto } from '../../api';
import type { SubgraphMeta } from '../../domain/lineageSession';
import { getBirthComparableRange } from '../../utils/dateRange';
import { resolvePersonCardName } from '../../utils/nameUtils';
import {
  getPersonGeneration,
  getPersonSiblingSortOrder,
} from '../../utils/personDisplay';
import type { LineageViewDirection } from '../components/CanvasToolbar';
import type {
  GenealogyFlowEdge,
  GenealogyFlowNode,
  HorizontalActionFlowNode,
  HorizontalCollapseFlowNode,
  HorizontalPersonFlowNode,
  PersonFlowNode,
} from '../types';

// 竖向谱系图几何常量
export const FS_CARD_W = 132;
export const FS_CARD_H = 196;
const FS_SPOUSE_GAP = 16;
export const FS_SPOUSE_STEP_X = FS_CARD_W + FS_SPOUSE_GAP; // 148px
const FS_SIBLING_STEP_X = FS_CARD_W + 28; // 160px
const FS_BRANCH_GAP = 48;
const FS_GEN_STEP_Y = 296;

// 横向谱系图几何常量（供 GenerationRuler 与测试共享水平步距）
export const H_CARD_W = 260;
export const H_CARD_H = 44;
export const H_SPOUSE_GAP_X = 16;
export const H_GEN_STEP_X = 180;
export const H_SPOUSE_INDENT_X = 48; // 紧贴丈夫右下方，一眼成对
const H_ROW_GAP_Y = 10;
export const H_ROW_STEP_Y = H_CARD_H + H_ROW_GAP_Y; // 54px
export const H_TRUNK_OFFSET_X = 24;
export const H_COLLAPSE_SIZE = 24;
export const H_COLLAPSE_OFFSET_X = -24;
const H_ACTION_H = 30;
const H_ACTION_ROW_STEP_Y = H_ACTION_H + 10; // 40px
export const H_ORIGIN_X = 56;
const H_ORIGIN_Y = 56;

export interface CanvasActions {
  onSelectPerson?: (id: string) => void;
  onAddChild?: (fatherId: string, gender?: 'male' | 'female') => void;
  onAddSibling?: (refPersonId: string, gender?: 'male' | 'female') => void;
  onAddSpouse?: (personId: string) => void;
  onAddParent?: (personId: string) => void;
  onDeletePerson?: (id: string) => void;
  onToggleCollapse?: (personId: string) => void;
  onToggleAddMenu?: (personId: string | null) => void;
  onExpandBranch?: (personId: string, direction: 'up' | 'down') => void;
}

export interface CanvasSignatureOptions {
  viewDirection: LineageViewDirection;
  collapsedNodeIds: Set<string>;
  selectedPersonId?: string | null;
  clanSurname?: string;
  graphIndex: LineageGraphIndex;
  subgraphMeta?: SubgraphMeta | null;
  readOnly?: boolean;
}

export interface CanvasBuildOptions {
  projectId?: string;
  viewDirection: LineageViewDirection;
  graphIndex: LineageGraphIndex;
  collapsedNodeIds?: Set<string>;
  selectedPersonId?: string | null;
  openMenuPersonId?: string | null;
  clanSurname?: string;
  actions?: CanvasActions;
  subgraphMeta?: SubgraphMeta | null;
  readOnly?: boolean;
}

export interface CanvasGraphResult {
  nodes: GenealogyFlowNode[];
  edges: GenealogyFlowEdge[];
  minGeneration: number;
  maxGeneration: number;
}


function computeBoundaryCounts(
  personId: string,
  graphIndex: LineageGraphIndex,
  subgraphMeta?: SubgraphMeta | null,
  isAttachedSpouse = false
): { unexpandedParentCount: number; unexpandedChildCount: number } {
  if (!subgraphMeta) {
    return { unexpandedParentCount: 0, unexpandedChildCount: 0 };
  }
  const totalParents = subgraphMeta.parentCounts?.[personId] ?? 0;
  const loadedParents = graphIndex.parentsByChild.get(personId)?.length ?? 0;
  if (isAttachedSpouse) {
    return {
      unexpandedParentCount: Math.max(0, totalParents - loadedParents),
      unexpandedChildCount: 0,
    };
  }
  const totalChildren = subgraphMeta.childCounts?.[personId] ?? 0;
  const loadedChildren = (graphIndex.childrenByParent.get(personId) ?? []).filter(
    (e) => getPrimaryParentId(graphIndex, e.childId) === personId
  ).length;
  return {
    unexpandedParentCount: Math.max(0, totalParents - loadedParents),
    unexpandedChildCount: Math.max(0, totalChildren - loadedChildren),
  };
}

function resolveMinGeneration(
  persons: readonly PersonDto[],
  graphIndex: LineageGraphIndex
): number {
  const baseGen = Math.max(1, Math.trunc(graphIndex.startGeneration || 1));
  if (persons.length === 0) return baseGen;
  let min = Number.POSITIVE_INFINITY;
  for (const person of persons) {
    const gen = Math.max(1, getPersonGeneration(person.id, graphIndex));
    if (gen < min) min = gen;
  }
  return Number.isFinite(min) ? min : baseGen;
}

export interface CanvasPatchOptions {
  projectId?: string;
  persons: PersonDto[];
  graphIndex: LineageGraphIndex;
  selectedPersonId?: string | null;
  openMenuPersonId?: string | null;
  clanSurname?: string;
  subgraphMeta?: SubgraphMeta | null;
}

interface CanvasTreeTopology {
  personById: Map<string, PersonDto>;
  childrenByParent: Map<string, PersonDto[]>;
  spousesByPartner: Map<string, PersonDto[]>;
  roots: PersonDto[];
  countDescendants: (personId: string) => number;
}

/**
 * 构建竖向/横向谱系图共享的单一树拓扑真源：
 * 统一主脉子女排序、依附配偶排序、防环记忆化后代统计与根节点识别。
 */
function buildCanvasTreeTopology(
  persons: PersonDto[],
  graphIndex: LineageGraphIndex
): CanvasTreeTopology {
  const personById = new Map(persons.map((p) => [p.id, p]));
  const childrenByParent = new Map<string, PersonDto[]>();
  const spousesByPartner = new Map<string, PersonDto[]>();

  for (const p of persons) {
    const primaryKids: Array<{ kid: PersonDto; order: number }> = [];
    for (const edge of getChildren(graphIndex, p.id)) {
      if (getPrimaryParentId(graphIndex, edge.childId) !== p.id) continue;
      const kid = personById.get(edge.childId);
      if (kid) {
        primaryKids.push({
          kid,
          order: edge.sortOrder ?? Number.MAX_SAFE_INTEGER,
        });
      }
    }
    if (primaryKids.length > 0) {
      primaryKids.sort((a, b) => {
        if (a.order !== b.order) return a.order - b.order;
        return a.kid.id.localeCompare(b.kid.id);
      });
      childrenByParent.set(
        p.id,
        primaryKids.map((entry) => entry.kid)
      );
    }

    const attachedSpouses: Array<{ spouse: PersonDto; order: number }> = [];
    for (const spEdge of getSpouses(graphIndex, p.id)) {
      if (resolveAttachedSpouseAnchorId(graphIndex, spEdge.spouseId) === p.id) {
        const sp = personById.get(spEdge.spouseId);
        if (sp) {
          attachedSpouses.push({
            spouse: sp,
            order: spEdge.sortOrder ?? 50,
          });
        }
      }
    }
    if (attachedSpouses.length > 0) {
      attachedSpouses.sort((a, b) => {
        if (a.order !== b.order) return a.order - b.order;
        return a.spouse.id.localeCompare(b.spouse.id);
      });
      spousesByPartner.set(
        p.id,
        attachedSpouses.map((entry) => entry.spouse)
      );
    }
  }

  // 防环 + 记忆化后代统计，竖向与横向视图共享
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

  const roots = persons.filter((p) => {
    const anchorId = resolveAttachedSpouseAnchorId(graphIndex, p.id);
    if (anchorId && personById.has(anchorId)) return false;
    const primaryParent = getPrimaryParentId(graphIndex, p.id);
    return !primaryParent || !personById.has(primaryParent);
  });

  return {
    personById,
    childrenByParent,
    spousesByPartner,
    roots,
    countDescendants: (personId: string) => count(personId, new Set<string>()),
  };
}

export interface VisibleFamilyTree extends CanvasTreeTopology {
  hiddenPersonIds: Set<string>;
  visiblePersons: PersonDto[];
  allVisibleIds: Set<string>;
  visibleSpousesByPartner: Map<string, PersonDto[]>;
  visibleRoots: PersonDto[];
  minGeneration: number;
  maxGeneration: number;
  getVisibleChildren: (personId: string) => PersonDto[];
}

/**
 * 构建竖向/横向双引擎共享的规范化可见家族树（VisibleFamilyTree）：
 * 统一折叠裁剪、可见配偶归组、根节点筛选与世代边界计算，
 * 使横竖布局退化为纯二维坐标投影，从数据结构上锁死 ADR-0049 双视图一致。
 */
export function buildVisibleFamilyTree(
  persons: PersonDto[],
  graphIndex: LineageGraphIndex,
  collapsedNodeIds: ReadonlySet<string> = new Set<string>(),
  subgraphMeta?: SubgraphMeta | null
): VisibleFamilyTree {
  const topology = buildCanvasTreeTopology(persons, graphIndex);
  const { childrenByParent, spousesByPartner } = topology;

  const hiddenPersonIds = new Set<string>();
  const markChildAndSubtreeHidden = (child: PersonDto, stack: Set<string>) => {
    hiddenPersonIds.add(child.id);
    for (const sp of spousesByPartner.get(child.id) ?? []) {
      hiddenPersonIds.add(sp.id);
      markDescendantsHidden(sp.id, stack);
    }
    markDescendantsHidden(child.id, stack);
  };
  const markDescendantsHidden = (personId: string, stack: Set<string>) => {
    if (stack.has(personId)) return;
    stack.add(personId);
    const anchorId = resolveAttachedSpouseAnchorId(graphIndex, personId);
    if (anchorId) {
      // 1. 作为依附配偶：仅隐藏归属该配偶所出的子女，不影响其他未折叠配偶或主脉
      for (const child of childrenByParent.get(anchorId) ?? []) {
        const isThisSpouseChild = getParents(graphIndex, child.id).some(
          (e) => e.parentId === personId
        );
        if (isThisSpouseChild) {
          markChildAndSubtreeHidden(child, stack);
        }
      }
    } else {
      // 2. 作为主脉父辈：连带隐藏其名下全部依附配偶及全部后代（与横向图 100% 一致）
      for (const sp of spousesByPartner.get(personId) ?? []) {
        hiddenPersonIds.add(sp.id);
      }
      for (const child of childrenByParent.get(personId) ?? []) {
        markChildAndSubtreeHidden(child, stack);
      }
    }
    stack.delete(personId);
  };
  collapsedNodeIds.forEach((id) => markDescendantsHidden(id, new Set<string>()));

  // ADR-0083 §2：窗口底边界上存在未加载子女且本地尚未加载任何子女的主脉族人，
  // 不提前裸露「无子女的空配偶」，保持整体未展开态，点击主脉 + 一次性展开配偶与下一代子女。
  if (subgraphMeta) {
    for (const p of persons) {
      if (resolveAttachedSpouseAnchorId(graphIndex, p.id)) continue;
      const loadedKids = childrenByParent.get(p.id)?.length ?? 0;
      if (loadedKids > 0) continue;
      const boundary = computeBoundaryCounts(p.id, graphIndex, subgraphMeta, false);
      if (boundary.unexpandedChildCount > 0) {
        for (const sp of spousesByPartner.get(p.id) ?? []) {
          hiddenPersonIds.add(sp.id);
        }
      }
    }
  }

  const visiblePersons = persons.filter((p) => !hiddenPersonIds.has(p.id));
  const allVisibleIds = new Set(visiblePersons.map((p) => p.id));

  const visibleSpousesByPartner = new Map<string, PersonDto[]>();
  spousesByPartner.forEach((list, partnerId) => {
    if (!allVisibleIds.has(partnerId)) return;
    const visibleSpouses = list.filter((sp) => allVisibleIds.has(sp.id));
    if (visibleSpouses.length > 0) {
      visibleSpousesByPartner.set(partnerId, visibleSpouses);
    }
  });

  const minGeneration = resolveMinGeneration(visiblePersons, graphIndex);
  const maxGeneration = visiblePersons.reduce(
    (max, p) => Math.max(max, getPersonGeneration(p.id, graphIndex)),
    minGeneration
  );

  const filteredRoots = topology.roots.filter((r) => allVisibleIds.has(r.id));
  const visibleRoots =
    filteredRoots.length > 0
      ? filteredRoots
      : visiblePersons.filter((p) => {
          const anchor = resolveAttachedSpouseAnchorId(graphIndex, p.id);
          return (
            getPersonGeneration(p.id, graphIndex) === minGeneration &&
            !(anchor && allVisibleIds.has(anchor))
          );
        });

  const getVisibleChildren = (personId: string): PersonDto[] => {
    if (collapsedNodeIds.has(personId)) return [];
    return (childrenByParent.get(personId) ?? []).filter((c) => {
      const anchor = resolveAttachedSpouseAnchorId(graphIndex, c.id);
      return !hiddenPersonIds.has(c.id) && !(anchor && allVisibleIds.has(anchor));
    });
  };

  return {
    ...topology,
    hiddenPersonIds,
    visiblePersons,
    allVisibleIds,
    visibleSpousesByPartner,
    visibleRoots,
    minGeneration,
    maxGeneration,
    getVisibleChildren,
  };
}

function formatCanvasMemberName(
  member: PersonDto,
  isSpouse: boolean,
  clanSurname: string
): string {
  const { displayName } = resolvePersonCardName(member, isSpouse, clanSurname);
  return displayName || member.displayName;
}

/**
 * 计算画布拓扑签名：结构未变时走 patchCanvasNodes 原地更新，避免重算布局与丢失拖拽位置。
 * 横向视图下选中人物会动态增删上下文快捷操作节点，因此纳入 selectedPersonId。
 */
export function computeCanvasSignature(
  persons: PersonDto[],
  options: CanvasSignatureOptions
): string {
  const {
    viewDirection,
    collapsedNodeIds,
    selectedPersonId = null,
    clanSurname = '',
    graphIndex,
    subgraphMeta = null,
    readOnly = false,
  } = options;

  const sortedPersons = [...persons].sort((a, b) => a.id.localeCompare(b.id));
  const personEntries = sortedPersons.map((p) => {
    const birthRange = getBirthComparableRange(p);
    const birthKey = birthRange ? `${birthRange.start}:${birthRange.end}` : '';
    const parentIdsKey = getParents(graphIndex, p.id)
      .map((e) => `${e.parentId}:${e.kind}:${e.isPrimary ? 1 : 0}`)
      .sort()
      .join(',');
    const spouseAnchorKey =
      resolveAttachedSpouseAnchorId(graphIndex, p.id) ?? '';
    const hasNoRelations =
      getParents(graphIndex, p.id).length === 0 && !spouseAnchorKey;
    const rootHasSurname = hasNoRelations
      ? p.surname?.trim()
        ? '1'
        : '0'
      : '';
    return [
      p.id,
      getPersonGeneration(p.id, graphIndex),
      parentIdsKey,
      spouseAnchorKey,
      getPersonSiblingSortOrder(p.id, graphIndex) ?? '',
      birthKey,
      rootHasSurname,
    ].join('|');
  });

  const collapsedKey = Array.from(collapsedNodeIds).sort().join(',');
  const hasClanSurname = clanSurname.trim() ? '1' : '0';
  const boundaryKey = subgraphMeta
    ? sortedPersons
        .map((p) => {
          const anchor = resolveAttachedSpouseAnchorId(graphIndex, p.id);
          const b = computeBoundaryCounts(
            p.id,
            graphIndex,
            subgraphMeta,
            Boolean(anchor)
          );
          return b.unexpandedParentCount > 0 || b.unexpandedChildCount > 0
            ? `${p.id}:${b.unexpandedParentCount}:${b.unexpandedChildCount}`
            : '';
        })
        .filter(Boolean)
        .join(',')
    : '';
  const base = `${hasClanSurname}::${collapsedKey}::${boundaryKey}::${personEntries.join(';')}`;

  const modeTag = readOnly ? 'ro' : 'rw';
  return viewDirection === 'horizontal'
    ? `H|${modeTag}|${selectedPersonId ?? ''}|${base}`
    : `V|${modeTag}|${base}`;
}

/**
 * 按子女实际记录的生母/另一位父辈，将主脉本人的子女拆分为：
 * - 归属各依附配偶的子女列表（用于「主脉本人 → 配偶 → 各自所出子女」连线）
 * - 未指定配偶/无配偶记录的子女列表（直接从主脉本人连出）
 */
function groupChildrenBySpouse(
  personId: string,
  children: PersonDto[],
  attachedSpouses: PersonDto[],
  graphIndex: LineageGraphIndex
): {
  childrenBySpouse: Map<string, PersonDto[]>;
  unassignedChildren: PersonDto[];
} {
  const childrenBySpouse = new Map<string, PersonDto[]>();
  const spouseIdSet = new Set(attachedSpouses.map((s) => s.id));
  for (const sp of attachedSpouses) {
    childrenBySpouse.set(sp.id, []);
  }
  const unassignedChildren: PersonDto[] = [];

  for (const child of children) {
    const parents = getParents(graphIndex, child.id);
    const matchedSpouseEdge = parents.find(
      (e) => e.parentId !== personId && spouseIdSet.has(e.parentId)
    );
    if (matchedSpouseEdge) {
      childrenBySpouse.get(matchedSpouseEdge.parentId)?.push(child);
    } else {
      unassignedChildren.push(child);
    }
  }

  return { childrenBySpouse, unassignedChildren };
}

function buildVerticalGraph(
  tree: VisibleFamilyTree,
  options: CanvasBuildOptions
): CanvasGraphResult {
  const {
    projectId,
    collapsedNodeIds = new Set<string>(),
    selectedPersonId = null,
    openMenuPersonId = null,
    clanSurname = '',
    graphIndex,
    actions = {},
  } = options;

  const {
    childrenByParent,
    spousesByPartner,
    countDescendants,
    visiblePersons,
    allVisibleIds,
    visibleSpousesByPartner,
    visibleRoots: roots,
    minGeneration,
    maxGeneration,
    getVisibleChildren,
  } = tree;

  const positions = new Map<string, { x: number; y: number }>();
  const subtreePlacedIds = new Map<string, string[]>();
  const placed = new Set<string>();
  let currentLeafX = 0;

  const shiftSubtree = (nodeId: string, deltaX: number, seen: Set<string>) => {
    if (Math.abs(deltaX) < 0.1 || seen.has(nodeId)) return;
    seen.add(nodeId);
    const pos = positions.get(nodeId);
    if (pos) positions.set(nodeId, { x: pos.x + deltaX, y: pos.y });
    for (const sp of visibleSpousesByPartner.get(nodeId) ?? []) {
      const spPos = positions.get(sp.id);
      if (spPos) positions.set(sp.id, { x: spPos.x + deltaX, y: spPos.y });
    }
    for (const dId of subtreePlacedIds.get(nodeId) ?? []) {
      shiftSubtree(dId, deltaX, seen);
    }
  };

  const layoutPersonBlock = (person: PersonDto): number => {
    if (placed.has(person.id)) {
      const existing = positions.get(person.id);
      return (existing?.x ?? currentLeafX) + FS_CARD_W / 2;
    }
    placed.add(person.id);

    const y = (getPersonGeneration(person.id, graphIndex) - minGeneration) * FS_GEN_STEP_Y;
    const attachedSpouses = visibleSpousesByPartner.get(person.id) ?? [];
    const spouseCount = attachedSpouses.length;
    const coupleWidth = FS_CARD_W + spouseCount * FS_SPOUSE_STEP_X;
    const occupiedWidth =
      spouseCount > 0 ? coupleWidth + 28 : FS_SIBLING_STEP_X;

    const visibleChildren = getVisibleChildren(person.id);
    const { childrenBySpouse, unassignedChildren } = groupChildrenBySpouse(
      person.id,
      visibleChildren,
      attachedSpouses,
      graphIndex
    );

    // 固定将父亲与所有依附配偶紧挨排成一排（固定 FS_SPOUSE_GAP = 16px）
    const placeRowCards = (personX: number) => {
      positions.set(person.id, { x: personX, y });
      attachedSpouses.forEach((spouse, sIdx) => {
        placed.add(spouse.id);
        positions.set(spouse.id, {
          x: personX + (sIdx + 1) * FS_SPOUSE_STEP_X,
          y,
        });
      });
    };

    // 按「生母不详子女 → 各配偶所出子女」自左向右顺序排布子女子树，避免连线交叉
    const orderedChildren: PersonDto[] = [
      ...unassignedChildren,
      ...attachedSpouses.flatMap((sp) => childrenBySpouse.get(sp.id) ?? []),
    ];

    if (orderedChildren.length === 0) {
      const x = currentLeafX;
      placeRowCards(x);
      currentLeafX += occupiedWidth;
      return x + coupleWidth / 2;
    }

    const subtreeStartX = currentLeafX;
    const childCenters: number[] = [];
    const childIds: string[] = [];
    for (const child of orderedChildren) {
      if (placed.has(child.id)) continue;
      childCenters.push(layoutPersonBlock(child));
      childIds.push(child.id);
    }
    subtreePlacedIds.set(person.id, childIds);

    if (childCenters.length === 0) {
      const x = currentLeafX;
      placeRowCards(x);
      currentLeafX += occupiedWidth;
      return x + coupleWidth / 2;
    }

    const minChildCenter = Math.min(...childCenters);
    const maxChildCenter = Math.max(...childCenters);
    const childrenMidCenter = (minChildCenter + maxChildCenter) / 2;

    let personX = childrenMidCenter - coupleWidth / 2;
    if (personX < subtreeStartX) {
      const shift = subtreeStartX - personX;
      childIds.forEach((cId) => shiftSubtree(cId, shift, new Set<string>()));
      currentLeafX += shift;
      personX = subtreeStartX;
    }

    placeRowCards(personX);
    currentLeafX = Math.max(currentLeafX, personX + occupiedWidth);
    return personX + coupleWidth / 2;
  };

  roots.forEach((root, idx) => {
    if (idx > 0) currentLeafX += FS_BRANCH_GAP;
    layoutPersonBlock(root);
  });

  // 兜底放置未连通的孤立可见节点
  visiblePersons.forEach((person) => {
    if (!positions.has(person.id)) {
      const y = (getPersonGeneration(person.id, graphIndex) - minGeneration) * FS_GEN_STEP_Y;
      positions.set(person.id, { x: currentLeafX, y });
      currentLeafX += FS_SIBLING_STEP_X;
    }
  });

  const nodes: GenealogyFlowNode[] = [];
  const edges: GenealogyFlowEdge[] = [];
  const primaryRootId =
    roots.find((r) => getPersonGeneration(r.id, graphIndex) === minGeneration)?.id ??
    roots[0]?.id ??
    null;

  visiblePersons.forEach((person) => {
    const generation = getPersonGeneration(person.id, graphIndex);
    const pos = positions.get(person.id) || { x: 0, y: 0 };
    const allChildren = childrenByParent.get(person.id) ?? [];
    const allSpouses = spousesByPartner.get(person.id) ?? [];
    const hasAnyParents = getParents(graphIndex, person.id).length > 0;
    const anchor = resolveAttachedSpouseAnchorId(graphIndex, person.id);
    const isAttachedSpouse = Boolean(anchor && allVisibleIds.has(anchor));

    const isFirstAncestor =
      person.id === primaryRootId &&
      generation === minGeneration &&
      !hasAnyParents &&
      !anchor;

    // 统一折叠口径（ADR-0083）：
    // 1. 主脉族人（非始祖）有配偶或子女即可折叠，一键收放配偶与全部后代；始祖不提供本地收起（仅在有未加载子女时展示 +）；
    // 2. 单配偶家庭移除配偶折叠按钮；仅多配偶（>=2）且本地已加载归属子女时，配偶保留纯本地分房折叠。
    let hasExpandable: boolean;
    let collapseBadgeCount: number;
    if (isAttachedSpouse && anchor) {
      const anchorSpouses = spousesByPartner.get(anchor) ?? [];
      const isMultiSpouse = anchorSpouses.length >= 2;
      const anchorKids = childrenByParent.get(anchor) ?? [];
      const spAllKids = anchorKids.filter((kid) =>
        getParents(graphIndex, kid.id).some((e) => e.parentId === person.id)
      );
      hasExpandable = isMultiSpouse && spAllKids.length > 0;
      collapseBadgeCount = hasExpandable
        ? spAllKids.reduce((acc, kid) => acc + 1 + countDescendants(kid.id), 0)
        : 0;
    } else {
      const descendantsCount = countDescendants(person.id);
      hasExpandable =
        !isFirstAncestor && (allChildren.length > 0 || allSpouses.length > 0);
      collapseBadgeCount =
        descendantsCount > 0 ? descendantsCount : allSpouses.length;
    }
    const isCollapsed = hasExpandable && collapsedNodeIds.has(person.id);

    const personNode: PersonFlowNode = {
      id: person.id,
      type: 'person',
      initialWidth: FS_CARD_W,
      initialHeight: FS_CARD_H,
      position: pos,
      zIndex: person.id === openMenuPersonId ? 1000 : 15,
      data: {
        person,
        projectId,
        generation,
        isAttachedSpouse,
        clanSurname,
        isSelected: person.id === selectedPersonId,
        isFirstAncestor,
        canAddParent: !options.readOnly,
        isAddMenuOpen: !options.readOnly && person.id === openMenuPersonId,
        hasChildren: isAttachedSpouse ? hasExpandable : allChildren.length > 0,
        hasExpandable,
        isCollapsed,
        childrenCount: collapseBadgeCount,
        onSelect: actions.onSelectPerson,
        onAddChild: options.readOnly ? undefined : actions.onAddChild,
        onAddSibling: options.readOnly ? undefined : actions.onAddSibling,
        onAddSpouse: options.readOnly ? undefined : actions.onAddSpouse,
        onAddParent: options.readOnly ? undefined : actions.onAddParent,
        onToggleAddMenu: options.readOnly ? undefined : actions.onToggleAddMenu,
        onDelete: options.readOnly ? undefined : actions.onDeletePerson,
        onToggleCollapse: actions.onToggleCollapse,
        ...computeBoundaryCounts(
          person.id,
          graphIndex,
          options.subgraphMeta,
          isAttachedSpouse
        ),
        onExpandBranch: actions.onExpandBranch,
      },
    };
    nodes.push(personNode);

    if (isAttachedSpouse) return;

    const attachedSpouses = visibleSpousesByPartner.get(person.id) ?? [];
    const visibleChildren = getVisibleChildren(person.id);

    const visibleGrouped = groupChildrenBySpouse(
      person.id,
      visibleChildren,
      attachedSpouses,
      graphIndex
    );

    // 1. 父亲分别直连每位依附配偶（底部微圆角 U 型婚姻连线，走卡片下方 24px 处）
    attachedSpouses.forEach((spouse) => {
      edges.push({
        id: `e-marriage-${person.id}-${spouse.id}`,
        source: person.id,
        sourceHandle: 'child-out',
        target: spouse.id,
        targetHandle: 'spouse-bottom-in',
        type: 'genealogy',
        data: { relationship: 'marriage' },
      });
    });

    // 2. 收集本家庭所有有可见子女的出线源（生母不详 → 各依附配偶），
    //    彻底移除中间 UnionNode 改为单条完整 SVG 路径直连，并为多配偶错开各自专属水平总线高度 busOffsetY，防止连线重叠
    const childLanes: Array<{ sourceId: string; children: PersonDto[] }> = [];
    if (visibleGrouped.unassignedChildren.length > 0) {
      childLanes.push({
        sourceId: person.id,
        children: visibleGrouped.unassignedChildren,
      });
    }
    attachedSpouses.forEach((spouse) => {
      const spVisibleKids = visibleGrouped.childrenBySpouse.get(spouse.id) ?? [];
      if (spVisibleKids.length > 0) {
        childLanes.push({
          sourceId: spouse.id,
          children: spVisibleKids,
        });
      }
    });

    const laneCount = childLanes.length;
    const laneStep =
      laneCount > 1 ? Math.min(14, Math.floor(36 / (laneCount - 1))) : 0;
    const firstLaneOffset =
      laneCount > 1 ? Math.round(58 - ((laneCount - 1) * laneStep) / 2) : 56;

    childLanes.forEach((lane, laneIdx) => {
      const busOffsetY = firstLaneOffset + laneIdx * laneStep;
      lane.children.forEach((child) => {
        edges.push({
          id: `e-bloodline-${lane.sourceId}-${child.id}`,
          source: lane.sourceId,
          sourceHandle: 'child-out',
          target: child.id,
          targetHandle: 'parent-in',
          type: 'genealogy',
          data: { relationship: 'bloodline', busOffsetY },
        });
      });
    });
  });

  return { nodes, edges, minGeneration, maxGeneration };
}

function appendHorizontalActionNode(
  nodes: GenealogyFlowNode[],
  edges: GenealogyFlowEdge[],
  params: {
    id: string;
    kind: HorizontalActionFlowNode['data']['actionKind'];
    targetPersonId: string;
    label: string;
    x: number;
    y: number;
    onTrigger: (() => void) | undefined;
    edgeSourceId: string;
    edgeSourceHandle: string;
  }
): void {
  nodes.push({
    id: params.id,
    type: 'horizontalAction',
    position: { x: params.x, y: params.y },
    draggable: false,
    selectable: false,
    // @xyflow/react 在 draggable=false && selectable=false 且无 onNodeClick 时会自动注入 pointerEvents: 'none'，
    // 显式覆盖为 'all' 确保快捷操作按钮可点击
    style: { pointerEvents: 'all' },
    data: {
      actionKind: params.kind,
      targetPersonId: params.targetPersonId,
      label: params.label,
      onTrigger: params.onTrigger,
    },
  });
  edges.push({
    id: `e-act-${params.id}`,
    source: params.edgeSourceId,
    sourceHandle: params.edgeSourceHandle,
    target: params.id,
    targetHandle: 'left-in',
    type: 'genealogy',
    data: { relationship: 'horizontal_action' },
  });
}

function buildHorizontalGraph(
  persons: PersonDto[],
  topology: VisibleFamilyTree,
  options: CanvasBuildOptions
): CanvasGraphResult {
  const {
    projectId,
    collapsedNodeIds = new Set<string>(),
    selectedPersonId = null,
    clanSurname = '',
    graphIndex,
    actions = {},
  } = options;

  const { childrenByParent, spousesByPartner, roots, countDescendants } = topology;
  const readModel = createLineageReadModel(persons, graphIndex, clanSurname, projectId);

  const nodes: GenealogyFlowNode[] = [];
  const edges: GenealogyFlowEdge[] = [];
  const visited = new Set<string>();
  const minGeneration = resolveMinGeneration(persons, graphIndex);
  const primaryRootId =
    roots.find((r) => getPersonGeneration(r.id, graphIndex) === minGeneration)?.id ??
    roots[0]?.id ??
    null;
  let maxGeneration = minGeneration;
  let cursorY = H_ORIGIN_Y;

  const traverse = (
    person: PersonDto,
    depth: number,
    parentId: string | null,
    parentX: number | null
  ) => {
    if (visited.has(person.id)) return;
    visited.add(person.id);

    const effectiveGen = Math.max(
      getPersonGeneration(person.id, graphIndex) || depth,
      minGeneration
    );
    if (effectiveGen > maxGeneration) maxGeneration = effectiveGen;

    const x = H_ORIGIN_X + (effectiveGen - minGeneration) * H_GEN_STEP_X;
    const y = cursorY;
    cursorY += H_ROW_STEP_Y;

    const children = childrenByParent.get(person.id) ?? [];
    const attachedSpouses = spousesByPartner.get(person.id) ?? [];
    const { childrenBySpouse, unassignedChildren } = groupChildrenBySpouse(
      person.id,
      children,
      attachedSpouses,
      graphIndex
    );

    const hasChildren = children.length > 0;
    const hasSpouses = attachedSpouses.length > 0;
    const hasExpandable = hasChildren || hasSpouses;
    const descendantCount = hasChildren ? countDescendants(person.id) : 0;
    const hasParents = getParents(graphIndex, person.id).length > 0;
    const isFirstAncestor = person.id === primaryRootId && effectiveGen === minGeneration && !hasParents;
    const canCollapse = hasExpandable && !isFirstAncestor;
    const isCollapsed = canCollapse && collapsedNodeIds.has(person.id);

    const rankBadge = isFirstAncestor
      ? person.relationTitle?.trim() || '始祖'
      : readModel.getRankLabel(person.id) || undefined;
    const boundary = computeBoundaryCounts(
      person.id,
      graphIndex,
      options.subgraphMeta
    );

    const personNode: HorizontalPersonFlowNode = {
      id: person.id,
      type: 'horizontalPerson',
      position: { x, y },
      draggable: false,
      data: {
        person,
        projectId,
        generation: effectiveGen,
        isAttachedSpouse: false,
        clanSurname,
        isSelected: selectedPersonId === person.id,
        isFirstAncestor,
        rankBadge,
        hasChildren,
        isCollapsed,
        childrenCount: children.length,
        descendantCount,
        onSelect: actions.onSelectPerson,
        onToggleCollapse: actions.onToggleCollapse,
        ...boundary,
        onExpandBranch: actions.onExpandBranch,
      },
    };
    nodes.push(personNode);

    if (parentId) {
      edges.push({
        id: `e-htree-${parentId}-${person.id}`,
        source: parentId,
        sourceHandle: 'children-out',
        target: person.id,
        targetHandle: 'parent-in',
        type: 'genealogy',
        data: { relationship: 'horizontal_tree' },
      });
    }

    const showCollapseNode =
      canCollapse ||
      (boundary.unexpandedChildCount > 0 && Boolean(actions.onExpandBranch));

    if (showCollapseNode) {
      const placeOnBottomTrunk =
        parentX === null && boundary.unexpandedParentCount > 0;
      const collapseCenterX =
        parentX !== null
          ? parentX + H_TRUNK_OFFSET_X
          : placeOnBottomTrunk
            ? x + H_TRUNK_OFFSET_X
            : x + H_COLLAPSE_OFFSET_X;
      const collapseCenterY = placeOnBottomTrunk
        ? y + H_CARD_H
        : y + H_CARD_H / 2;
      const collapseNode: HorizontalCollapseFlowNode = {
        id: `hcollapse-${person.id}`,
        type: 'horizontalCollapse',
        position: {
          x: collapseCenterX - H_COLLAPSE_SIZE / 2,
          y: collapseCenterY - H_COLLAPSE_SIZE / 2,
        },
        draggable: false,
        selectable: false,
        zIndex: 20,
        style: { pointerEvents: 'all' },
        data: {
          personId: person.id,
          personName: formatCanvasMemberName(person, false, clanSurname),
          isCollapsed,
          descendantCount:
            descendantCount > 0 ? descendantCount : attachedSpouses.length,
          onToggleCollapse: actions.onToggleCollapse,
          unexpandedChildCount: boundary.unexpandedChildCount,
          onExpandBranch: actions.onExpandBranch,
        },
      };
      nodes.push(collapseNode);
    }

    const isSelfSelected = selectedPersonId === person.id;
    const spouseX = x + H_SPOUSE_INDENT_X;

    // 1. 依附配偶（ADR-0083）：
    //    - 主脉折叠，或主脉处于窗口底边界（有未加载子女且本地尚无子女）时，隐藏依附配偶；
    //    - 单配偶家庭不显示配偶折叠按钮；仅多配偶（>=2）且本地已加载归属子女时，配偶保留纯本地分房折叠（永不挂远端展开 +）。
    const isBoundaryCollapsed = boundary.unexpandedChildCount > 0 && !hasChildren;
    const isMultiSpouse = attachedSpouses.length >= 2;
    if (!isCollapsed && !isBoundaryCollapsed) {
      attachedSpouses.forEach((sp) => {
        if (visited.has(sp.id)) return;
        visited.add(sp.id);

        const spY = cursorY;
        cursorY += H_ROW_STEP_Y;

        const spKids = childrenBySpouse.get(sp.id) ?? [];
        const spHasChildren = spKids.length > 0;
        const spCanCollapse = isMultiSpouse && spHasChildren;
        const spIsCollapsed = spCanCollapse && collapsedNodeIds.has(sp.id);
        const spDescendantCount = spHasChildren
          ? spKids.reduce((acc, kid) => acc + 1 + countDescendants(kid.id), 0)
          : 0;
        const spBoundary = computeBoundaryCounts(
          sp.id,
          graphIndex,
          options.subgraphMeta,
          true
        );

        const spNode: HorizontalPersonFlowNode = {
          id: sp.id,
          type: 'horizontalPerson',
          position: { x: spouseX, y: spY },
          draggable: false,
          data: {
            person: sp,
            projectId,
            generation: effectiveGen,
            isAttachedSpouse: true,
            clanSurname,
            isSelected: selectedPersonId === sp.id,
            isFirstAncestor: false,
            hasChildren: spHasChildren,
            isCollapsed: spIsCollapsed,
            childrenCount: spKids.length,
            descendantCount: spDescendantCount,
            onSelect: actions.onSelectPerson,
            onToggleCollapse: actions.onToggleCollapse,
            ...spBoundary,
            onExpandBranch: actions.onExpandBranch,
          },
        };
        nodes.push(spNode);

        // 父亲分别直连至每位配偶
        edges.push({
          id: `e-hspouse-${person.id}-${sp.id}`,
          source: person.id,
          sourceHandle: 'children-out',
          target: sp.id,
          targetHandle: 'parent-in',
          type: 'genealogy',
          data: { relationship: 'horizontal_spouse' },
        });

        // 多配偶分房纯本地折叠按钮（ADR-0083：单配偶不渲染，配偶永不触发远端 expandBranch）
        if (spCanCollapse) {
          const spPlaceOnBottomTrunk = spBoundary.unexpandedParentCount > 0;
          const spCollapseCenterX = spPlaceOnBottomTrunk
            ? spouseX + H_TRUNK_OFFSET_X
            : x + H_TRUNK_OFFSET_X;
          const spCollapseCenterY = spPlaceOnBottomTrunk
            ? spY + H_CARD_H
            : spY + H_CARD_H / 2;
          const spCollapseNode: HorizontalCollapseFlowNode = {
            id: `hcollapse-${sp.id}`,
            type: 'horizontalCollapse',
            position: {
              x: spCollapseCenterX - H_COLLAPSE_SIZE / 2,
              y: spCollapseCenterY - H_COLLAPSE_SIZE / 2,
            },
            draggable: false,
            selectable: false,
            zIndex: 20,
            style: { pointerEvents: 'all' },
            data: {
              personId: sp.id,
              personName: formatCanvasMemberName(sp, true, clanSurname),
              isCollapsed: spIsCollapsed,
              descendantCount: spDescendantCount,
              onToggleCollapse: actions.onToggleCollapse,
              unexpandedChildCount: 0,
              onExpandBranch: undefined,
            },
          };
          nodes.push(spCollapseNode);
        }

        // 由该配偶向右下方缩进至下一世标尺，连出其所出子女
        if (!spIsCollapsed) {
          for (const child of spKids) {
            traverse(child, effectiveGen + 1, sp.id, spouseX);
          }
        }

        // 选中该配偶且未折叠时：在其下方挂出「+ 添加儿女」，并透传该配偶 ID
        if (!options.readOnly && selectedPersonId === sp.id && !spIsCollapsed) {
          const childGen = effectiveGen + 1;
          if (childGen > maxGeneration) maxGeneration = childGen;
          const childActionX = H_ORIGIN_X + (childGen - minGeneration) * H_GEN_STEP_X;
          const childActionY = cursorY;
          cursorY += H_ACTION_ROW_STEP_Y;
          appendHorizontalActionNode(nodes, edges, {
            id: `action-child-${sp.id}`,
            kind: 'child',
            targetPersonId: person.id,
            label: '添加儿女',
            x: childActionX,
            y: childActionY,
            onTrigger: actions.onAddChild
              ? () => actions.onAddChild?.(sp.id)
              : undefined,
            edgeSourceId: sp.id,
            edgeSourceHandle: 'children-out',
          });
        }
      });
    }

    // 激活态快捷操作 1：选中主脉本人且未折叠时，在配偶缩进列挂出「+ 添加配偶」
    if (!options.readOnly && isSelfSelected && !isCollapsed) {
      const spouseActionY = cursorY;
      cursorY += H_ACTION_ROW_STEP_Y;
      appendHorizontalActionNode(nodes, edges, {
        id: `action-spouse-${person.id}`,
        kind: 'spouse',
        targetPersonId: person.id,
        label: '添加配偶',
        x: spouseX,
        y: spouseActionY,
        onTrigger: actions.onAddSpouse
          ? () => actions.onAddSpouse?.(person.id)
          : undefined,
        edgeSourceId: person.id,
        edgeSourceHandle: 'children-out',
      });
    }

    // 2. 无配偶或生母不详的子女：直接从父亲连出至下一世标尺
    if (!isCollapsed) {
      for (const child of unassignedChildren) {
        traverse(child, effectiveGen + 1, person.id, x);
      }
    }

    // 激活态快捷操作 2：选中主脉本人且未折叠时，在下一世标尺挂出「+ 添加儿女」
    if (!options.readOnly && isSelfSelected && !isCollapsed) {
      const childGen = effectiveGen + 1;
      if (childGen > maxGeneration) maxGeneration = childGen;
      const childActionX = H_ORIGIN_X + (childGen - minGeneration) * H_GEN_STEP_X;
      const childActionY = cursorY;
      cursorY += H_ACTION_ROW_STEP_Y;
      appendHorizontalActionNode(nodes, edges, {
        id: `action-child-${person.id}`,
        kind: 'child',
        targetPersonId: person.id,
        label: '添加儿女',
        x: childActionX,
        y: childActionY,
        onTrigger: actions.onAddChild
          ? () => actions.onAddChild?.(person.id)
          : undefined,
        edgeSourceId: person.id,
        edgeSourceHandle: 'children-out',
      });
    }

    // 激活态快捷操作 3：同世下方「+ 添加兄妹」（仅选中本人且存在父母时）
    if (!options.readOnly && isSelfSelected && hasParents && parentId) {
      const siblingActionY = cursorY;
      cursorY += H_ACTION_ROW_STEP_Y;
      appendHorizontalActionNode(nodes, edges, {
        id: `action-sibling-${person.id}`,
        kind: 'sibling',
        targetPersonId: person.id,
        label: '添加兄妹',
        x,
        y: siblingActionY,
        onTrigger: actions.onAddSibling
          ? () => actions.onAddSibling?.(person.id)
          : undefined,
        edgeSourceId: parentId,
        edgeSourceHandle: 'children-out',
      });
    }
  };

  for (const root of roots) {
    traverse(root, getPersonGeneration(root.id, graphIndex), null, null);
  }

  return { nodes, edges, minGeneration, maxGeneration };
}

/**
 * 构建谱系画布图（统一竖向与横向双视图入口）。
 */
export function buildCanvasGraph(
  persons: PersonDto[],
  options: CanvasBuildOptions
): CanvasGraphResult {
  if (!persons || persons.length === 0) {
    const baseGen = Math.max(1, Math.trunc(options.graphIndex.startGeneration || 1));
    return { nodes: [], edges: [], minGeneration: baseGen, maxGeneration: baseGen };
  }
  const tree = buildVisibleFamilyTree(
    persons,
    options.graphIndex,
    options.collapsedNodeIds,
    options.subgraphMeta
  );
  return options.viewDirection === 'horizontal'
    ? buildHorizontalGraph(persons, tree, options)
    : buildVerticalGraph(tree, options);
}

/**
 * 原地更新画布节点的展示属性、选中状态与菜单层级，
 * 保留现有节点坐标（含用户拖拽位置），竖向与横向节点共享统一派生逻辑。
 */
export function patchCanvasNodes(
  prevNodes: GenealogyFlowNode[],
  options: CanvasPatchOptions
): GenealogyFlowNode[] {
  const {
    projectId,
    persons,
    graphIndex,
    selectedPersonId = null,
    openMenuPersonId = null,
    clanSurname = '',
    subgraphMeta = null,
  } = options;
  const personById = new Map(persons.map((p) => [p.id, p]));
  let readModel: ReturnType<typeof createLineageReadModel> | null = null;
  const getRankBadge = (person: PersonDto, isFirstAncestor: boolean) => {
    if (isFirstAncestor) return person.relationTitle?.trim() || '始祖';
    if (!readModel) {
      readModel = createLineageReadModel(
        persons,
        graphIndex,
        clanSurname,
        projectId
      );
    }
    return readModel.getRankLabel(person.id) || undefined;
  };

  let mutated = false;

  const nextNodes = prevNodes.map((node): GenealogyFlowNode => {
    if (node.type === 'person') {
      const nextPerson = personById.get(node.id);
      if (!nextPerson) return node;

      const nextSelected = node.id === selectedPersonId;
      const nextMenuOpen = node.id === openMenuPersonId;
      const nextZIndex = nextMenuOpen ? 1000 : 15;
      const anchorId = resolveAttachedSpouseAnchorId(graphIndex, nextPerson.id);
      const nextIsAttachedSpouse = Boolean(anchorId && personById.has(anchorId));
      const nextGeneration = getPersonGeneration(nextPerson.id, graphIndex);
      const boundary = computeBoundaryCounts(
        nextPerson.id,
        graphIndex,
        subgraphMeta,
        nextIsAttachedSpouse
      );

      if (
        node.data.person === nextPerson &&
        node.data.projectId === projectId &&
        node.data.generation === nextGeneration &&
        node.data.clanSurname === clanSurname &&
        node.data.isSelected === nextSelected &&
        node.data.isAddMenuOpen === nextMenuOpen &&
        node.data.isAttachedSpouse === nextIsAttachedSpouse &&
        node.data.unexpandedParentCount === boundary.unexpandedParentCount &&
        node.data.unexpandedChildCount === boundary.unexpandedChildCount &&
        node.zIndex === nextZIndex
      ) {
        return node;
      }

      mutated = true;
      return {
        ...node,
        zIndex: nextZIndex,
        data: {
          ...node.data,
          person: nextPerson,
          projectId,
          generation: nextGeneration,
          isAttachedSpouse: nextIsAttachedSpouse,
          clanSurname,
          isSelected: nextSelected,
          isAddMenuOpen: nextMenuOpen,
          ...boundary,
        },
      };
    }

    if (node.type === 'horizontalPerson') {
      const nextPerson = personById.get(node.id);
      if (!nextPerson) return node;

      const nextSelected = node.id === selectedPersonId;
      const anchorId = resolveAttachedSpouseAnchorId(graphIndex, nextPerson.id);
      const nextIsAttachedSpouse = Boolean(anchorId && personById.has(anchorId));
      const nextRankBadge = nextIsAttachedSpouse
        ? undefined
        : getRankBadge(nextPerson, Boolean(node.data.isFirstAncestor));
      const boundary = computeBoundaryCounts(
        nextPerson.id,
        graphIndex,
        subgraphMeta,
        nextIsAttachedSpouse
      );

      if (
        node.data.person === nextPerson &&
        node.data.projectId === projectId &&
        node.data.clanSurname === clanSurname &&
        node.data.isSelected === nextSelected &&
        node.data.isAttachedSpouse === nextIsAttachedSpouse &&
        node.data.rankBadge === nextRankBadge &&
        node.data.unexpandedParentCount === boundary.unexpandedParentCount &&
        node.data.unexpandedChildCount === boundary.unexpandedChildCount
      ) {
        return node;
      }

      mutated = true;
      return {
        ...node,
        data: {
          ...node.data,
          person: nextPerson,
          projectId,
          isAttachedSpouse: nextIsAttachedSpouse,
          clanSurname,
          isSelected: nextSelected,
          rankBadge: nextRankBadge,
          ...boundary,
        },
      };
    }

    if (node.type === 'horizontalCollapse') {
      const person = personById.get(node.data.personId);
      if (!person) return node;
      const anchorId = resolveAttachedSpouseAnchorId(graphIndex, person.id);
      const nextIsAttachedSpouse = Boolean(anchorId && personById.has(anchorId));
      const nextPersonName = formatCanvasMemberName(
        person,
        nextIsAttachedSpouse,
        clanSurname
      );
      const boundary = computeBoundaryCounts(
        person.id,
        graphIndex,
        subgraphMeta,
        nextIsAttachedSpouse
      );
      if (
        node.data.personName === nextPersonName &&
        node.data.unexpandedChildCount === boundary.unexpandedChildCount
      ) {
        return node;
      }
      mutated = true;
      return {
        ...node,
        data: {
          ...node.data,
          personName: nextPersonName,
          unexpandedChildCount: boundary.unexpandedChildCount,
        },
      };
    }

    return node;
  });

  return mutated ? nextNodes : prevNodes;
}

/**
 * 计算选中人物的直系血脉高亮集合（ADR-0048）：
 * 包含本人、直系上溯祖辈（含双亲）、直系配偶（若选中依附配偶则同时上溯其主脉配偶的祖辈链）与直系子女。
 */
export function computeLineageHighlight(
  selectedPersonId: string | null | undefined,
  graphIndex: LineageGraphIndex
): Set<string> | null {
  if (!selectedPersonId) return null;

  const highlighted = new Set<string>([selectedPersonId]);

  const walkAncestors = (startId: string) => {
    const queue = [startId];
    const visited = new Set<string>([startId]);
    while (queue.length > 0) {
      const cur = queue.shift()!;
      for (const edge of getParents(graphIndex, cur)) {
        highlighted.add(edge.parentId);
        if (!visited.has(edge.parentId)) {
          visited.add(edge.parentId);
          queue.push(edge.parentId);
        }
      }
    }
  };

  // 1. 上溯本人直系祖辈
  walkAncestors(selectedPersonId);

  // 2. 直系配偶（若当前人物为依附配偶，也纳入锚点配偶及其祖辈链）
  const anchorPartnerId = resolveAttachedSpouseAnchorId(
    graphIndex,
    selectedPersonId
  );
  if (anchorPartnerId) {
    highlighted.add(anchorPartnerId);
    walkAncestors(anchorPartnerId);
  }
  for (const spouseEdge of getSpouses(graphIndex, selectedPersonId)) {
    highlighted.add(spouseEdge.spouseId);
  }

  // 3. 直系子女
  for (const childEdge of getChildren(graphIndex, selectedPersonId)) {
    highlighted.add(childEdge.childId);
  }

  return highlighted;
}

/**
 * 将血脉高亮与旁支退暗态无损叠加到画布节点与连线上（不触发布局重算）。
 */
export function applyLineageHighlight(
  nodes: GenealogyFlowNode[],
  edges: GenealogyFlowEdge[],
  selectedPersonId: string | null | undefined,
  graphIndex: LineageGraphIndex
): { nodes: GenealogyFlowNode[]; edges: GenealogyFlowEdge[] } {
  const highlightedPersons = computeLineageHighlight(
    selectedPersonId,
    graphIndex
  );
  if (!highlightedPersons) {
    return { nodes, edges };
  }

  const highlightedNodeIds = highlightedPersons;

  const nextNodes = nodes.map((node) => {
    if (node.type === 'person' || node.type === 'horizontalPerson') {
      const isLineageHighlighted = highlightedPersons.has(node.id);
      const isDimmed = !isLineageHighlighted;
      if (
        node.data.isLineageHighlighted === isLineageHighlighted &&
        node.data.isDimmed === isDimmed
      ) {
        return node;
      }
      return {
        ...node,
        data: {
          ...node.data,
          isLineageHighlighted,
          isDimmed,
        },
      } as GenealogyFlowNode;
    }
    return node;
  });

  const nextEdges = edges.map((edge) => {
    const relationship = edge.data?.relationship;
    if (relationship === 'horizontal_action') {
      return edge;
    }
    const isLineageHighlighted =
      highlightedNodeIds.has(edge.source) &&
      highlightedNodeIds.has(edge.target);
    const isDimmed = !isLineageHighlighted;
    if (
      edge.data?.isLineageHighlighted === isLineageHighlighted &&
      edge.data?.isDimmed === isDimmed
    ) {
      return edge;
    }
    return {
      ...edge,
      zIndex: isLineageHighlighted ? 5 : edge.zIndex,
      data: {
        ...edge.data,
        isLineageHighlighted,
        isDimmed,
      },
    };
  });

  return { nodes: nextNodes, edges: nextEdges };
}
