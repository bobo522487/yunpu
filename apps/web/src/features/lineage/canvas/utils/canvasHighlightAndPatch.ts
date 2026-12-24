import type { PersonDto } from '../../api';
import {
  getChildren,
  getParents,
  getSpouses,
  resolveAttachedSpouseAnchorId,
  type LineageGraphIndex,
} from '../../domain/lineageGraphIndex';
import { createLineageReadModel } from '../../domain/lineageReadModel';
import { getPersonGeneration } from '../../utils/personDisplay';
import type { GenealogyFlowEdge, GenealogyFlowNode } from '../types';
import {
  type CanvasPatchOptions,
  formatCanvasMemberName,
} from './canvasLayoutTypes';

/**
 * 世系画布节点原地增量修补（保留拖拽位置）与直系血脉高亮叠加器（ADR-0048 / P4-1）。
 */

/**
 * 原地更新画布节点的展示属性、选中状态与菜单层级，
 * 保留现有节点坐标（含用户拖拽位置），竖向与横向节点共享统一派生逻辑。
 */
export function patchCanvasNodes(
  prevNodes: GenealogyFlowNode[],
  options: CanvasPatchOptions,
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
        projectId,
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
        clanSurname,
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
  graphIndex: LineageGraphIndex,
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
    selectedPersonId,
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
  graphIndex: LineageGraphIndex,
): { nodes: GenealogyFlowNode[]; edges: GenealogyFlowEdge[] } {
  const highlightedPersons = computeLineageHighlight(
    selectedPersonId,
    graphIndex,
  );
  if (!highlightedPersons) {
    return { nodes, edges };
  }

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
      highlightedPersons.has(edge.source) &&
      highlightedPersons.has(edge.target);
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
