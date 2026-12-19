import { groupChildrenBySpouse } from '@yunpu/genealogy-core';
import type { PersonDto } from '../../api';
import { getParents } from '../../domain/lineageGraphIndex';
import type { GenealogyFlowEdge, GenealogyFlowNode, PersonFlowNode } from '../types';
import {
  type CanvasBuildOptions,
  type CanvasGraphResult,
  FS_BRANCH_GAP,
  FS_CARD_H,
  FS_CARD_W,
  FS_GEN_STEP_Y,
  FS_SIBLING_GAP,
  FS_SIBLING_STEP_X,
  FS_SPOUSE_STEP_X,
  type VisibleFamilyTree,
} from './canvasLayoutTypes';
import {
  resolveMainLineCollapseMeta,
  resolveSpouseBranchCollapseMeta,
} from './canvasVisibleTree';

/**
 * 竖向世系树轮廓压缩排版器与直接总线连接生成器（ADR-0050 / P4-1）。
 */

interface SubtreeContour {
  rootId: string;
  rootGen: number;
  center: number;
  leftByGen: Map<number, number>;
  rightByGen: Map<number, number>;
}

/**
 * 按代轮廓合并两棵子树（Reingold-Tilford 分层轮廓压缩）：
 * 仅在同代存在卡片时施加最小间距约束，避免上层兄弟被深层后代子树撑得过远。
 */
function computeRequiredShift(
  mergedRight: Map<number, number>,
  next: SubtreeContour,
  minGap: number,
  fallbackRight: number,
): number {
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
}

function mergeIntoBounds(
  mergedLeft: Map<number, number>,
  mergedRight: Map<number, number>,
  contour: SubtreeContour,
): void {
  for (const [g, left] of contour.leftByGen) {
    const prev = mergedLeft.get(g);
    mergedLeft.set(g, prev === undefined ? left : Math.min(prev, left));
  }
  for (const [g, right] of contour.rightByGen) {
    const prev = mergedRight.get(g);
    mergedRight.set(g, prev === undefined ? right : Math.max(prev, right));
  }
}

function solveVerticalLayoutPositions(
  tree: VisibleFamilyTree,
  options: CanvasBuildOptions,
): Map<string, { x: number; y: number }> {
  const {
    visiblePersons,
    visibleSpousesByPartner,
    visibleRoots: roots,
    minGeneration,
    getVisibleChildren,
  } = tree;

  const positions = new Map<string, { x: number; y: number }>();
  const subtreePlacedIds = new Map<string, string[]>();
  const placed = new Set<string>();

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
      options.graphIndex.topology,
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

  return positions;
}

function appendVerticalEdgesForMainPerson(
  person: PersonDto,
  tree: VisibleFamilyTree,
  options: CanvasBuildOptions,
  edges: GenealogyFlowEdge[],
): void {
  const attachedSpouses = tree.visibleSpousesByPartner.get(person.id) ?? [];
  const visibleChildren = tree.getVisibleChildren(person.id);

  const visibleGrouped = groupChildrenBySpouse(
    person.id,
    visibleChildren,
    attachedSpouses,
    options.graphIndex.topology,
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
  //    直接从出线源直连子女并为多配偶错开各自专属水平总线高度 busOffsetY，防止连线重叠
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
}

/** 构建竖向世系图节点与连线集合。 */
export function buildVerticalGraph(
  tree: VisibleFamilyTree,
  options: CanvasBuildOptions,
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
    minGeneration,
    maxGeneration,
  } = tree;

  const positions = solveVerticalLayoutPositions(tree, options);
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

    const collapseMeta =
      isAttachedSpouse && anchor
        ? (() => {
            const anchorSpouses = spousesByPartner.get(anchor) ?? [];
            const anchorKids = childrenByParent.get(anchor) ?? [];
            const spAllKids = anchorKids.filter((kid) =>
              getParents(graphIndex, kid.id).some(
                (e) => e.parentId === person.id,
              ),
            );
            return resolveSpouseBranchCollapseMeta(
              anchorSpouses.length,
              spAllKids,
              countDescendants,
            );
          })()
        : resolveMainLineCollapseMeta(
            person.id,
            isFirstAncestor,
            allChildren.length,
            allSpouses.length,
            countDescendants,
          );

    const { hasExpandable, collapseBadgeCount } = collapseMeta;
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
        hasHiddenAncestors:
          !isAttachedSpouse &&
          tree.hasHiddenAncestors &&
          person.id === tree.visibleRootId,
        onExpandUpward: actions.onExpandUpward,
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

    if (!isAttachedSpouse) {
      appendVerticalEdgesForMainPerson(person, tree, options, edges);
    }
  });

  return { nodes, edges, minGeneration, maxGeneration };
}
