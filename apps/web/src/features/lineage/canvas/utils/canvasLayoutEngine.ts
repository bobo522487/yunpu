import {
  buildTopology,
  buildVisibleTree,
  getPersonGeneration as getCorePersonGeneration,
  layoutTree,
  resolveAttachedSpouseAnchorId as resolveCoreAttachedSpouseAnchorId,
  type CorePerson,
  type CoreRelation,
  type Topology,
} from '@yunpu/genealogy-core';
import {
  getChildren,
  getParents,
  getSpouses,
  resolveAttachedSpouseAnchorId,
  type IndexRelation,
  type LineageGraphIndex,
} from '../../domain/lineageGraphIndex';
import { createLineageReadModel } from '../../domain/lineageReadModel';
import type { PersonDto } from '../../api';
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

// 竖向谱系图几何常量（约 80% 紧凑卡片尺寸 + 紧凑间距）
export const FS_CARD_W = 108;
export const FS_CARD_H = 156;
const FS_SPOUSE_GAP = 10;
export const FS_SPOUSE_STEP_X = FS_CARD_W + FS_SPOUSE_GAP; // 118px
export const FS_SIBLING_GAP = 16;
const FS_SIBLING_STEP_X = FS_CARD_W + FS_SIBLING_GAP; // 124px
const FS_BRANCH_GAP = 32;
export const FS_GEN_STEP_Y = 236;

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
}

export interface CanvasSignatureOptions {
  viewDirection: LineageViewDirection;
  collapsedNodeIds: Set<string>;
  selectedPersonId?: string | null;
  clanSurname?: string;
  graphIndex: LineageGraphIndex;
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
  readOnly?: boolean;
}

export interface CanvasGraphResult {
  nodes: GenealogyFlowNode[];
  edges: GenealogyFlowEdge[];
  minGeneration: number;
  maxGeneration: number;
}

function resolveMinGeneration(
  persons: readonly PersonDto[],
  getGeneration: (personId: string) => number,
  baseGeneration: number
): number {
  if (persons.length === 0) return baseGeneration;
  let min = Number.POSITIVE_INFINITY;
  for (const person of persons) {
    const gen = Math.max(1, getGeneration(person.id));
    if (gen < min) min = gen;
  }
  return Number.isFinite(min) ? min : baseGeneration;
}

export interface CanvasPatchOptions {
  projectId?: string;
  persons: PersonDto[];
  graphIndex: LineageGraphIndex;
  selectedPersonId?: string | null;
  openMenuPersonId?: string | null;
  clanSurname?: string;
}

interface CanvasTreeTopology {
  personById: Map<string, PersonDto>;
  childrenByParent: Map<string, PersonDto[]>;
  spousesByPartner: Map<string, PersonDto[]>;
  roots: PersonDto[];
  countDescendants: (personId: string) => number;
  getGeneration: (personId: string) => number;
  getAttachedAnchorId: (personId: string) => string | null;
  isFirstAncestor: (personId: string) => boolean;
}

/**
 * 把图索引的亲子 / 配偶关系去重后交给共享核心（配偶关系在索引中按双向各存一份）。
 * 世次、依附配偶、根节点、折叠口径全部由 `@yunpu/genealogy-core` 判定（ADR-0085）。
 */
function collectCoreRelations(graphIndex: LineageGraphIndex): CoreRelation[] {
  const relationById = new Map<string, CoreRelation>();
  const collect = (relation: IndexRelation) => {
    if (relationById.has(relation.id)) return;
    relationById.set(relation.id, {
      id: relation.id,
      fromPersonId: relation.fromPersonId,
      toPersonId: relation.toPersonId,
      // 索引中进入树拓扑的只有亲子与配偶/伴侣关系，kind 必然落在核心集合内
      kind: relation.kind as CoreRelation['kind'],
      isPrimary: relation.isPrimary,
      sortOrder: relation.sortOrder,
    });
  };
  for (const edges of graphIndex.childrenByParent.values()) {
    for (const edge of edges) collect(edge.relation);
  }
  for (const edges of graphIndex.spousesByPerson.values()) {
    for (const edge of edges) collect(edge.relation);
  }
  return [...relationById.values()];
}

function buildCoreTopology(
  persons: PersonDto[],
  graphIndex: LineageGraphIndex
): Topology {
  return buildTopology({
    persons,
    relations: collectCoreRelations(graphIndex),
    projections: [...graphIndex.projectionByPerson.values()].map((item) => ({
      personId: item.personId,
      generation: item.generation,
    })),
    parentCounts: Object.fromEntries(graphIndex.parentCountsByPerson),
    startGeneration: graphIndex.startGeneration,
  });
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
 * 构建竖向/横向双引擎共享的规范化可见家族树（VisibleFamilyTree）。
 *
 * 结构事实（可见集、折叠裁剪、主脉子女次序、依附配偶归组、根节点、绝对世次、
 * 始祖判定、夫妻组）全部来自 `@yunpu/genealogy-core` 的 `buildTopology` +
 * `buildVisibleTree` + `layoutTree`；本函数只把核心的结构节点映射回 `PersonDto`，
 * 像素几何仍由端侧两套引擎打包（ADR-0085）。
 */
export function buildVisibleFamilyTree(
  persons: PersonDto[],
  graphIndex: LineageGraphIndex,
  collapsedNodeIds: ReadonlySet<string> = new Set<string>()
): VisibleFamilyTree {
  const personById = new Map(persons.map((p) => [p.id, p]));
  const topology = buildCoreTopology(persons, graphIndex);
  const visible = buildVisibleTree(topology, collapsedNodeIds);
  const layout = layoutTree(topology, {
    direction: 'vertical',
    collapsedPersonIds: collapsedNodeIds,
  });

  const toPerson = (person: CorePerson): PersonDto | undefined =>
    personById.get(person.id);
  const toPersons = (list: readonly CorePerson[]): PersonDto[] => {
    const result: PersonDto[] = [];
    for (const person of list) {
      const dto = toPerson(person);
      if (dto) result.push(dto);
    }
    return result;
  };

  const childrenByParent = new Map<string, PersonDto[]>();
  visible.childrenByParent.forEach((kids, parentId) => {
    const mapped = toPersons(kids);
    if (mapped.length > 0) childrenByParent.set(parentId, mapped);
  });

  const spousesByPartner = new Map<string, PersonDto[]>();
  visible.spousesByPartner.forEach((spouses, partnerId) => {
    const mapped = toPersons(spouses);
    if (mapped.length > 0) spousesByPartner.set(partnerId, mapped);
  });

  const generationByPerson = new Map<string, number>();
  const firstAncestorIds = new Set<string>();
  for (const node of layout.nodes) {
    generationByPerson.set(node.personId, node.generation);
    if (node.isFirstAncestor) firstAncestorIds.add(node.personId);
  }
  const anchorByPerson = new Map<string, string | null>();
  for (const person of persons) {
    anchorByPerson.set(
      person.id,
      resolveCoreAttachedSpouseAnchorId(topology, person.id)
    );
  }

  const visiblePersons = toPersons(visible.visiblePersons);
  const allVisibleIds = new Set(visiblePersons.map((p) => p.id));
  const visibleSpousesByPartner = new Map<string, PersonDto[]>();
  visible.visibleSpousesByPartner.forEach((spouses, partnerId) => {
    const mapped = toPersons(spouses);
    if (mapped.length > 0) visibleSpousesByPartner.set(partnerId, mapped);
  });

  return {
    personById,
    childrenByParent,
    spousesByPartner,
    roots: toPersons(visible.roots),
    countDescendants: visible.countDescendants,
    getGeneration: (personId: string) =>
      generationByPerson.get(personId) ??
      getCorePersonGeneration(topology, personId),
    getAttachedAnchorId: (personId: string) =>
      anchorByPerson.get(personId) ?? null,
    isFirstAncestor: (personId: string) => firstAncestorIds.has(personId),
    hiddenPersonIds: new Set(visible.hiddenPersonIds),
    visiblePersons,
    allVisibleIds,
    visibleSpousesByPartner,
    visibleRoots: toPersons(visible.visibleRoots),
    minGeneration: visible.minGeneration,
    maxGeneration: visible.maxGeneration,
    getVisibleChildren: (personId: string) =>
      toPersons(visible.getVisibleChildren(personId)),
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
  const base = `${hasClanSurname}::${collapsedKey}::${personEntries.join(';')}`;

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

  interface SubtreeContour {
    rootId: string;
    rootGen: number;
    center: number;
    leftByGen: Map<number, number>;
    rightByGen: Map<number, number>;
  }

  const shiftSubtree = (nodeId: string, deltaX: number, seen: Set<string>) => {
    if (Math.abs(deltaX) < 0.01 || seen.has(nodeId)) return;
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

  const shiftContour = (contour: SubtreeContour, deltaX: number) => {
    if (Math.abs(deltaX) < 0.01) return;
    shiftSubtree(contour.rootId, deltaX, new Set<string>());
    contour.center += deltaX;
    for (const [g, val] of contour.leftByGen) {
      contour.leftByGen.set(g, val + deltaX);
    }
    for (const [g, val] of contour.rightByGen) {
      contour.rightByGen.set(g, val + deltaX);
    }
  };

  /**
   * 按代轮廓合并两棵子树（Reingold-Tilford 分层轮廓压缩）：
   * 仅在同代存在卡片时施加最小间距约束，避免上层兄弟被深层后代子树撑得过远。
   */
  const computeRequiredShift = (
    mergedRight: Map<number, number>,
    next: SubtreeContour,
    minGap: number,
    fallbackRight: number,
  ): number => {
    let shift = Number.NEGATIVE_INFINITY;
    for (const [g, nextLeft] of next.leftByGen) {
      const prevRight = mergedRight.get(g);
      if (prevRight !== undefined) {
        shift = Math.max(shift, prevRight + minGap - nextLeft);
      }
    }
    if (!Number.isFinite(shift)) {
      const rootLeft = next.leftByGen.get(next.rootGen) ?? 0;
      shift = fallbackRight + minGap - rootLeft;
    }
    return shift;
  };

  const mergeIntoBounds = (
    mergedLeft: Map<number, number>,
    mergedRight: Map<number, number>,
    contour: SubtreeContour,
  ) => {
    for (const [g, left] of contour.leftByGen) {
      const prev = mergedLeft.get(g);
      mergedLeft.set(g, prev === undefined ? left : Math.min(prev, left));
    }
    for (const [g, right] of contour.rightByGen) {
      const prev = mergedRight.get(g);
      mergedRight.set(g, prev === undefined ? right : Math.max(prev, right));
    }
  };

  const layoutPersonBlock = (person: PersonDto): SubtreeContour => {
    const gen = tree.getGeneration(person.id);
    if (placed.has(person.id)) {
      const existing = positions.get(person.id);
      const x = existing?.x ?? 0;
      return {
        rootId: person.id,
        rootGen: gen,
        center: x + FS_CARD_W / 2,
        leftByGen: new Map([[gen, x]]),
        rightByGen: new Map([[gen, x + FS_CARD_W]]),
      };
    }
    placed.add(person.id);

    const y = (gen - minGeneration) * FS_GEN_STEP_Y;
    const attachedSpouses = visibleSpousesByPartner.get(person.id) ?? [];
    const spouseCount = attachedSpouses.length;
    const coupleWidth = FS_CARD_W + spouseCount * FS_SPOUSE_STEP_X;

    const visibleChildren = getVisibleChildren(person.id);
    const { childrenBySpouse, unassignedChildren } = groupChildrenBySpouse(
      person.id,
      visibleChildren,
      attachedSpouses,
      graphIndex
    );

    // 固定将父亲与所有依附配偶紧挨排成一排（固定 FS_SPOUSE_GAP = 10px）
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

    const childContours: SubtreeContour[] = [];
    const childIds: string[] = [];
    for (const child of orderedChildren) {
      if (placed.has(child.id)) continue;
      childContours.push(layoutPersonBlock(child));
      childIds.push(child.id);
    }
    subtreePlacedIds.set(person.id, childIds);

    if (childContours.length === 0) {
      placeRowCards(0);
      return {
        rootId: person.id,
        rootGen: gen,
        center: coupleWidth / 2,
        leftByGen: new Map([[gen, 0]]),
        rightByGen: new Map([[gen, coupleWidth]]),
      };
    }

    const mergedLeft = new Map<number, number>();
    const mergedRight = new Map<number, number>();
    let lastChildRight = 0;

    childContours.forEach((childContour, idx) => {
      if (idx > 0) {
        const shift = computeRequiredShift(
          mergedRight,
          childContour,
          FS_SIBLING_GAP,
          lastChildRight,
        );
        shiftContour(childContour, shift);
      }
      mergeIntoBounds(mergedLeft, mergedRight, childContour);
      lastChildRight =
        childContour.rightByGen.get(childContour.rootGen) ?? lastChildRight;
    });

    const firstCenter = childContours[0]!.center;
    const lastCenter = childContours[childContours.length - 1]!.center;
    const childrenMidCenter = (firstCenter + lastCenter) / 2;
    const personX = childrenMidCenter - coupleWidth / 2;

    placeRowCards(personX);

    const prevGenLeft = mergedLeft.get(gen);
    mergedLeft.set(
      gen,
      prevGenLeft === undefined ? personX : Math.min(prevGenLeft, personX),
    );
    const prevGenRight = mergedRight.get(gen);
    mergedRight.set(
      gen,
      prevGenRight === undefined
        ? personX + coupleWidth
        : Math.max(prevGenRight, personX + coupleWidth),
    );

    return {
      rootId: person.id,
      rootGen: gen,
      center: personX + coupleWidth / 2,
      leftByGen: mergedLeft,
      rightByGen: mergedRight,
    };
  };

  const forestLeft = new Map<number, number>();
  const forestRight = new Map<number, number>();
  let lastRootRight = 0;

  roots.forEach((root, idx) => {
    const rootContour = layoutPersonBlock(root);
    if (idx > 0) {
      const shift = computeRequiredShift(
        forestRight,
        rootContour,
        FS_BRANCH_GAP,
        lastRootRight,
      );
      shiftContour(rootContour, shift);
    }
    mergeIntoBounds(forestLeft, forestRight, rootContour);
    lastRootRight =
      rootContour.rightByGen.get(rootContour.rootGen) ?? lastRootRight;
  });

  // 兜底放置未连通的孤立可见节点
  let fallbackX =
    forestRight.size > 0
      ? Math.max(...forestRight.values()) + FS_SIBLING_GAP
      : 0;
  visiblePersons.forEach((person) => {
    if (!positions.has(person.id)) {
      const y = (tree.getGeneration(person.id) - minGeneration) * FS_GEN_STEP_Y;
      positions.set(person.id, { x: fallbackX, y });
      fallbackX += FS_SIBLING_STEP_X;
    }
  });

  // 归一化全图 X 坐标，确保最左端卡片从 x = 0 起算
  if (positions.size > 0) {
    let minX = Number.POSITIVE_INFINITY;
    for (const pos of positions.values()) {
      if (pos.x < minX) minX = pos.x;
    }
    if (Number.isFinite(minX) && Math.abs(minX) > 0.01) {
      for (const [id, pos] of positions) {
        positions.set(id, { x: pos.x - minX, y: pos.y });
      }
    }
  }

  const nodes: GenealogyFlowNode[] = [];
  const edges: GenealogyFlowEdge[] = [];

  visiblePersons.forEach((person) => {
    const generation = tree.getGeneration(person.id);
    const pos = positions.get(person.id) || { x: 0, y: 0 };
    const allChildren = childrenByParent.get(person.id) ?? [];
    const allSpouses = spousesByPartner.get(person.id) ?? [];
    const anchor = tree.getAttachedAnchorId(person.id);
    const isAttachedSpouse = Boolean(anchor && allVisibleIds.has(anchor));
    const isFirstAncestor = tree.isFirstAncestor(person.id);

    // 统一折叠口径（ADR-0084）：
    // 1. 主脉族人（非始祖）有配偶或子女即可折叠，一键收放配偶与全部后代；始祖横竖均不提供折叠按钮；
    // 2. 单配偶家庭移除配偶折叠按钮；仅多配偶（>=2）且有归属子女时，配偶保留纯本地分房折叠。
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
      laneCount > 1 ? Math.min(10, Math.floor(24 / (laneCount - 1))) : 0;
    const firstLaneOffset =
      laneCount > 1 ? Math.round(44 - ((laneCount - 1) * laneStep) / 2) : 42;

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
  const minGeneration = resolveMinGeneration(
    persons,
    topology.getGeneration,
    Math.max(1, Math.trunc(graphIndex.startGeneration || 1))
  );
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
      topology.getGeneration(person.id) || depth,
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
    const isFirstAncestor = topology.isFirstAncestor(person.id);
    const canCollapse = hasExpandable && !isFirstAncestor;
    const isCollapsed = canCollapse && collapsedNodeIds.has(person.id);

    const rankBadge = isFirstAncestor
      ? person.relationTitle?.trim() || '始祖'
      : readModel.getRankLabel(person.id) || undefined;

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

    if (canCollapse) {
      const collapseCenterX =
        parentX !== null
          ? parentX + H_TRUNK_OFFSET_X
          : x + H_COLLAPSE_OFFSET_X;
      const collapseCenterY = y + H_CARD_H / 2;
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
        },
      };
      nodes.push(collapseNode);
    }

    const isSelfSelected = selectedPersonId === person.id;
    const spouseX = x + H_SPOUSE_INDENT_X;

    // 1. 依附配偶（ADR-0084）：
    //    - 主脉折叠时隐藏依附配偶；
    //    - 单配偶家庭不显示配偶折叠按钮；仅多配偶（>=2）且有归属子女时保留配偶分房折叠。
    const isMultiSpouse = attachedSpouses.length >= 2;
    if (!isCollapsed) {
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

        // 多配偶分房折叠按钮（ADR-0084：单配偶不渲染）
        if (spCanCollapse) {
          const spCollapseCenterX = x + H_TRUNK_OFFSET_X;
          const spCollapseCenterY = spY + H_CARD_H / 2;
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
    traverse(root, topology.getGeneration(root.id), null, null);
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
    options.collapsedNodeIds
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

      if (
        node.data.person === nextPerson &&
        node.data.projectId === projectId &&
        node.data.generation === nextGeneration &&
        node.data.clanSurname === clanSurname &&
        node.data.isSelected === nextSelected &&
        node.data.isAddMenuOpen === nextMenuOpen &&
        node.data.isAttachedSpouse === nextIsAttachedSpouse &&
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

      if (
        node.data.person === nextPerson &&
        node.data.projectId === projectId &&
        node.data.clanSurname === clanSurname &&
        node.data.isSelected === nextSelected &&
        node.data.isAttachedSpouse === nextIsAttachedSpouse &&
        node.data.rankBadge === nextRankBadge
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
      if (node.data.personName === nextPersonName) {
        return node;
      }
      mutated = true;
      return {
        ...node,
        data: {
          ...node.data,
          personName: nextPersonName,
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
