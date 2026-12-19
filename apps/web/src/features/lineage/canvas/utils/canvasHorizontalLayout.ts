import { groupChildrenBySpouse } from '@yunpu/genealogy-core';
import type { PersonDto } from '../../api';
import { getParents } from '../../domain/lineageGraphIndex';
import { createLineageReadModel } from '../../domain/lineageReadModel';
import type {
  GenealogyFlowEdge,
  GenealogyFlowNode,
  HorizontalActionFlowNode,
  HorizontalCollapseFlowNode,
  HorizontalPersonFlowNode,
} from '../types';
import {
  type CanvasBuildOptions,
  type CanvasGraphResult,
  formatCanvasMemberName,
  H_ACTION_ROW_STEP_Y,
  H_CARD_H,
  H_COLLAPSE_OFFSET_X,
  H_COLLAPSE_SIZE,
  H_GEN_STEP_X,
  H_ORIGIN_X,
  H_ORIGIN_Y,
  H_ROW_STEP_Y,
  H_SPOUSE_BUS_OFFSET_X,
  H_SPOUSE_INDENT_X,
  H_TRUNK_OFFSET_X,
  resolveMinGeneration,
  type VisibleFamilyTree,
} from './canvasLayoutTypes';
import {
  resolveMainLineCollapseMeta,
  resolveSpouseBranchCollapseMeta,
} from './canvasVisibleTree';

/**
 * 横向世系大纲布局器（世代对齐列、齐头配偶婚姻总线、分房折叠与激活态上下文快捷操作，P4-1）。
 */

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
    useLeftBus?: boolean;
  },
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
    data: {
      relationship: 'horizontal_action',
      ...(params.useLeftBus ? { useLeftBus: true } : {}),
    },
  });
}

function createHorizontalCollapseNode(params: {
  person: PersonDto;
  isAttachedSpouse: boolean;
  clanSurname: string;
  centerX: number;
  centerY: number;
  isCollapsed: boolean;
  descendantCount: number;
  onToggleCollapse?: (personId: string) => void;
}): HorizontalCollapseFlowNode {
  return {
    id: `hcollapse-${params.person.id}`,
    type: 'horizontalCollapse',
    position: {
      x: params.centerX - H_COLLAPSE_SIZE / 2,
      y: params.centerY - H_COLLAPSE_SIZE / 2,
    },
    draggable: false,
    selectable: false,
    zIndex: 20,
    style: { pointerEvents: 'all' },
    data: {
      personId: params.person.id,
      personName: formatCanvasMemberName(
        params.person,
        params.isAttachedSpouse,
        params.clanSurname,
      ),
      isCollapsed: params.isCollapsed,
      descendantCount: params.descendantCount,
      onToggleCollapse: params.onToggleCollapse,
    },
  };
}

/** 构建横向世系大纲图节点与连线集合。 */
export function buildHorizontalGraph(
  persons: PersonDto[],
  topology: VisibleFamilyTree,
  options: CanvasBuildOptions,
): CanvasGraphResult {
  const {
    projectId,
    collapsedNodeIds = new Set<string>(),
    selectedPersonId = null,
    clanSurname = '',
    graphIndex,
    actions = {},
  } = options;

  const { childrenByParent, spousesByPartner, roots, countDescendants } =
    topology;
  const readModel = createLineageReadModel(
    persons,
    graphIndex,
    clanSurname,
    projectId,
  );

  const nodes: GenealogyFlowNode[] = [];
  const edges: GenealogyFlowEdge[] = [];
  const visited = new Set<string>();
  const minGeneration = resolveMinGeneration(
    persons,
    topology.getGeneration,
    Math.max(1, Math.trunc(graphIndex.startGeneration || 1)),
  );
  let maxGeneration = minGeneration;
  let cursorY = H_ORIGIN_Y;

  const allocActionRowY = () => {
    const rowY = cursorY;
    cursorY += H_ACTION_ROW_STEP_Y;
    return rowY;
  };

  const traverse = (
    person: PersonDto,
    depth: number,
    parentId: string | null,
    parentX: number | null,
  ) => {
    if (visited.has(person.id)) return;
    visited.add(person.id);

    const effectiveGen = Math.max(
      topology.getGeneration(person.id) || depth,
      minGeneration,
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
      graphIndex.topology,
    );

    const hasChildren = children.length > 0;
    const hasParents = getParents(graphIndex, person.id).length > 0;
    const isFirstAncestor = topology.isFirstAncestor(person.id);
    const collapseMeta = resolveMainLineCollapseMeta(
      person.id,
      isFirstAncestor,
      children.length,
      attachedSpouses.length,
      countDescendants,
    );
    const descendantCount = collapseMeta.descendantsCount;
    const canCollapse = collapseMeta.hasExpandable;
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
        hasHiddenAncestors:
          topology.hasHiddenAncestors && person.id === topology.visibleRootId,
        onExpandUpward: actions.onExpandUpward,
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
      nodes.push(
        createHorizontalCollapseNode({
          person,
          isAttachedSpouse: false,
          clanSurname,
          centerX:
            parentX !== null
              ? parentX + H_TRUNK_OFFSET_X
              : x + H_COLLAPSE_OFFSET_X,
          centerY: y + H_CARD_H / 2,
          isCollapsed,
          descendantCount: collapseMeta.collapseBadgeCount,
          onToggleCollapse: actions.onToggleCollapse,
        }),
      );
    }

    const isSelfSelected = selectedPersonId === person.id;
    const spouseX = x + H_SPOUSE_INDENT_X;

    // 1. 依附配偶（ADR-0084）：主脉折叠时隐藏；单配偶隐藏分房折叠；>=2 配偶且有子女保留
    if (!isCollapsed) {
      attachedSpouses.forEach((sp) => {
        if (visited.has(sp.id)) return;
        visited.add(sp.id);

        const spY = cursorY;
        cursorY += H_ROW_STEP_Y;

        const spKids = childrenBySpouse.get(sp.id) ?? [];
        const spCollapseMeta = resolveSpouseBranchCollapseMeta(
          attachedSpouses.length,
          spKids,
          countDescendants,
        );
        const spIsCollapsed =
          spCollapseMeta.hasExpandable && collapsedNodeIds.has(sp.id);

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
            hasChildren: spKids.length > 0,
            isCollapsed: spIsCollapsed,
            childrenCount: spKids.length,
            descendantCount: spCollapseMeta.descendantsCount,
            onSelect: actions.onSelectPerson,
            onToggleCollapse: actions.onToggleCollapse,
          },
        };
        nodes.push(spNode);

        // 父亲经左侧独立婚姻总线（x - H_SPOUSE_BUS_OFFSET_X）直连至每位齐头配偶
        edges.push({
          id: `e-hspouse-${person.id}-${sp.id}`,
          source: person.id,
          sourceHandle: 'spouse-bus-out',
          target: sp.id,
          targetHandle: 'spouse-in',
          type: 'genealogy',
          data: { relationship: 'horizontal_spouse' },
        });

        // 多配偶分房折叠按钮居中落在左侧婚姻总线上，避免遮挡齐头卡片
        if (spCollapseMeta.hasExpandable) {
          nodes.push(
            createHorizontalCollapseNode({
              person: sp,
              isAttachedSpouse: true,
              clanSurname,
              centerX: x - H_SPOUSE_BUS_OFFSET_X,
              centerY: spY + H_CARD_H / 2,
              isCollapsed: spIsCollapsed,
              descendantCount: spCollapseMeta.collapseBadgeCount,
              onToggleCollapse: actions.onToggleCollapse,
            }),
          );
        }

        if (!spIsCollapsed) {
          for (const child of spKids) {
            traverse(child, effectiveGen + 1, sp.id, spouseX);
          }
        }

        if (!options.readOnly && selectedPersonId === sp.id && !spIsCollapsed) {
          const childGen = effectiveGen + 1;
          if (childGen > maxGeneration) maxGeneration = childGen;
          appendHorizontalActionNode(nodes, edges, {
            id: `action-child-${sp.id}`,
            kind: 'child',
            targetPersonId: person.id,
            label: '添加儿女',
            x: H_ORIGIN_X + (childGen - minGeneration) * H_GEN_STEP_X,
            y: allocActionRowY(),
            onTrigger: actions.onAddChild
              ? () => actions.onAddChild?.(sp.id)
              : undefined,
            edgeSourceId: sp.id,
            edgeSourceHandle: 'children-out',
          });
        }
      });
    }

    // 激活态快捷操作 1：选中主脉本人且未折叠时，在配偶齐头列挂出「+ 添加配偶」
    if (!options.readOnly && isSelfSelected && !isCollapsed) {
      appendHorizontalActionNode(nodes, edges, {
        id: `action-spouse-${person.id}`,
        kind: 'spouse',
        targetPersonId: person.id,
        label: '添加配偶',
        x: spouseX,
        y: allocActionRowY(),
        onTrigger: actions.onAddSpouse
          ? () => actions.onAddSpouse?.(person.id)
          : undefined,
        edgeSourceId: person.id,
        edgeSourceHandle: 'spouse-bus-out',
        useLeftBus: true,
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
      appendHorizontalActionNode(nodes, edges, {
        id: `action-child-${person.id}`,
        kind: 'child',
        targetPersonId: person.id,
        label: '添加儿女',
        x: H_ORIGIN_X + (childGen - minGeneration) * H_GEN_STEP_X,
        y: allocActionRowY(),
        onTrigger: actions.onAddChild
          ? () => actions.onAddChild?.(person.id)
          : undefined,
        edgeSourceId: person.id,
        edgeSourceHandle: 'children-out',
      });
    }

    // 激活态快捷操作 3：同世下方「+ 添加兄妹」（仅选中本人且存在父母时）
    if (!options.readOnly && isSelfSelected && hasParents && parentId) {
      appendHorizontalActionNode(nodes, edges, {
        id: `action-sibling-${person.id}`,
        kind: 'sibling',
        targetPersonId: person.id,
        label: '添加兄妹',
        x,
        y: allocActionRowY(),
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
