import {
  getChildren,
  getParents,
  getPrimaryParentId,
  getSpouses,
  resolveAttachedSpouseAnchorId,
} from '../../domain/lineageGraphIndex';
import { getSpouseSortScore } from '../../domain/lineageReadModel';
import { type PersonRecord } from '../../types';
import { computeAutoRankLabel } from '../../utils/personHelpers';
import {
  type GenealogyFlowEdge,
  type GenealogyFlowNode,
  type HorizontalActionFlowNode,
  type HorizontalPersonFlowNode,
} from '../types';
import { type LayoutOptions } from './layoutBuilder';

export const H_CARD_W = 216;
export const H_CARD_H = 64;
export const H_SPOUSE_GAP_X = 16;
export const H_GEN_STEP_X = 256;
export const H_ROW_GAP_Y = 18;
export const H_ROW_STEP_Y = H_CARD_H + H_ROW_GAP_Y; // 82px
export const H_ACTION_W = 108;
export const H_ACTION_H = 34;
export const H_ACTION_ROW_STEP_Y = H_ACTION_H + 14; // 48px
export const H_ORIGIN_X = 32;
export const H_ORIGIN_Y = 56;

export interface HorizontalGraphResult {
  nodes: GenealogyFlowNode[];
  edges: GenealogyFlowEdge[];
  maxGeneration: number;
}

/**
 * 构建横向谱系图（左树右展缩进大纲，ADR-0037）：
 * - 每代向右缩进 H_GEN_STEP_X；同代兄弟竖向依次排布；配偶同行紧随本人右侧；
 * - 仅对当前激活/选中人物在上下文位置生成虚线快捷操作节点（添加配偶/添加儿女/添加兄妹）。
 */
export function buildHorizontalGenealogyGraph(
  persons: PersonRecord[],
  options: LayoutOptions
): HorizontalGraphResult {
  if (!persons || persons.length === 0) {
    return { nodes: [], edges: [], maxGeneration: 1 };
  }

  const {
    collapsedNodeIds = new Set<string>(),
    onToggleCollapse,
    onSelectPerson,
    onAddChild,
    onAddSibling,
    onAddSpouse,
    selectedPersonId,
    clanSurname = '',
    graphIndex,
  } = options;

  const personById = new Map(persons.map((p) => [p.id, p]));
  const rawChildrenMap = new Map<string, PersonRecord[]>();
  const allSpousesByPartner = new Map<string, PersonRecord[]>();

  for (const p of persons) {
    const primaryKids: PersonRecord[] = [];
    for (const edge of getChildren(graphIndex, p.id)) {
      if (getPrimaryParentId(graphIndex, edge.childId) !== p.id) continue;
      const kid = personById.get(edge.childId);
      if (kid) primaryKids.push(kid);
    }
    primaryKids.sort((a, b) => {
      const aOrder = a.siblingOrder ?? Number.MAX_SAFE_INTEGER;
      const bOrder = b.siblingOrder ?? Number.MAX_SAFE_INTEGER;
      if (aOrder !== bOrder) return aOrder - bOrder;
      return a.id.localeCompare(b.id);
    });
    if (primaryKids.length > 0) {
      rawChildrenMap.set(p.id, primaryKids);
    }

    const attachedSpouses: PersonRecord[] = [];
    for (const spEdge of getSpouses(graphIndex, p.id)) {
      if (resolveAttachedSpouseAnchorId(graphIndex, spEdge.spouseId) === p.id) {
        const sp = personById.get(spEdge.spouseId);
        if (sp) attachedSpouses.push(sp);
      }
    }
    if (attachedSpouses.length > 0) {
      attachedSpouses.sort(
        (a, b) =>
          getSpouseSortScore(a) - getSpouseSortScore(b)
      );
      allSpousesByPartner.set(p.id, attachedSpouses);
    }
  }

  const countDescendants = (personId: string): number => {
    const kids = rawChildrenMap.get(personId) ?? [];
    let total = kids.length;
    for (const k of kids) {
      total += countDescendants(k.id);
    }
    return total;
  };

  // 根人物：既不是依附配偶，又无主父节点（或主父不在当前窗口中）
  const roots = persons.filter((p) => {
    if (resolveAttachedSpouseAnchorId(graphIndex, p.id)) return false;
    const primaryParent = getPrimaryParentId(graphIndex, p.id);
    return !primaryParent || !personById.has(primaryParent);
  });

  const nodes: GenealogyFlowNode[] = [];
  const edges: GenealogyFlowEdge[] = [];
  const visited = new Set<string>();
  let maxGeneration = 1;
  let cursorY = H_ORIGIN_Y;

  const selectedAttachedAnchorId = selectedPersonId
    ? resolveAttachedSpouseAnchorId(graphIndex, selectedPersonId)
    : null;

  const pushActionNode = (
    id: string,
    kind: HorizontalActionFlowNode['data']['actionKind'],
    targetPersonId: string,
    label: string,
    x: number,
    y: number,
    onTrigger: (() => void) | undefined,
    edgeSourceId: string,
    edgeSourceHandle: string
  ) => {
    nodes.push({
      id,
      type: 'horizontalAction',
      position: { x, y },
      draggable: false,
      selectable: false,
      data: {
        actionKind: kind,
        targetPersonId,
        label,
        onTrigger,
      },
    });
    edges.push({
      id: `e-act-${id}`,
      source: edgeSourceId,
      sourceHandle: edgeSourceHandle,
      target: id,
      targetHandle: 'left-in',
      type: 'genealogy',
      data: { relationship: 'horizontal_action' },
    });
  };

  const traverse = (person: PersonRecord, depth: number, parentId: string | null) => {
    if (visited.has(person.id)) return;
    visited.add(person.id);

    const effectiveGen = Math.max(person.generation || depth, 1);
    if (effectiveGen > maxGeneration) maxGeneration = effectiveGen;

    const x = H_ORIGIN_X + (effectiveGen - 1) * H_GEN_STEP_X;
    const y = cursorY;
    cursorY += H_ROW_STEP_Y;

    const children = rawChildrenMap.get(person.id) ?? [];
    const hasChildren = children.length > 0;
    const isCollapsed = hasChildren && collapsedNodeIds.has(person.id);
    const descendantCount = hasChildren ? countDescendants(person.id) : 0;
    const hasParents = getParents(graphIndex, person.id).length > 0;
    const isFirstAncestor = effectiveGen === 1 && !hasParents;

    const rankBadge = isFirstAncestor
      ? person.relationTitle?.trim() || '始祖'
      : computeAutoRankLabel(person, persons, graphIndex) || undefined;

    const personNode: HorizontalPersonFlowNode = {
      id: person.id,
      type: 'horizontalPerson',
      position: { x, y },
      draggable: false,
      data: {
        person,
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
        onSelect: onSelectPerson,
        onToggleCollapse,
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

    // 同行右侧依次排布配偶
    const spouses = allSpousesByPartner.get(person.id) ?? [];
    let lastRowNodeId = person.id;
    let lastRowX = x;

    spouses.forEach((sp, spIdx) => {
      if (visited.has(sp.id)) return;
      visited.add(sp.id);
      const spX = x + (spIdx + 1) * (H_CARD_W + H_SPOUSE_GAP_X);
      const spNode: HorizontalPersonFlowNode = {
        id: sp.id,
        type: 'horizontalPerson',
        position: { x: spX, y },
        draggable: false,
        data: {
          person: sp,
          generation: effectiveGen,
          isAttachedSpouse: true,
          clanSurname,
          isSelected: selectedPersonId === sp.id,
          isFirstAncestor: false,
          onSelect: onSelectPerson,
        },
      };
      nodes.push(spNode);
      edges.push({
        id: `e-hspouse-${lastRowNodeId}-${sp.id}`,
        source: lastRowNodeId,
        sourceHandle: 'spouse-out',
        target: sp.id,
        targetHandle: 'spouse-in',
        type: 'genealogy',
        data: { relationship: 'horizontal_spouse' },
      });
      lastRowNodeId = sp.id;
      lastRowX = spX;
    });

    const isSelfSelected = selectedPersonId === person.id;
    const isPartnerOfSelectedSpouse = selectedAttachedAnchorId === person.id;

    // 激活态快捷操作 1：同行右侧「+ 添加配偶」（仅选中主脉本人时）
    if (isSelfSelected) {
      const spouseActionX = lastRowX + H_CARD_W + H_SPOUSE_GAP_X;
      const spouseActionY = y + Math.round((H_CARD_H - H_ACTION_H) / 2);
      pushActionNode(
        `action-spouse-${person.id}`,
        'spouse',
        person.id,
        '添加配偶',
        spouseActionX,
        spouseActionY,
        onAddSpouse ? () => onAddSpouse(person.id) : undefined,
        lastRowNodeId,
        'spouse-out'
      );
    }

    // 展开子节点
    if (hasChildren && !isCollapsed) {
      for (const child of children) {
        traverse(child, effectiveGen + 1, person.id);
      }
    }

    // 激活态快捷操作 2：右缩进一世「+ 添加儿女」（选中本人或其依附配偶时）
    if ((isSelfSelected || isPartnerOfSelectedSpouse) && !isCollapsed) {
      const childGen = effectiveGen + 1;
      if (childGen > maxGeneration) maxGeneration = childGen;
      const childActionX = H_ORIGIN_X + (childGen - 1) * H_GEN_STEP_X;
      const childActionY = cursorY;
      cursorY += H_ACTION_ROW_STEP_Y;
      pushActionNode(
        `action-child-${person.id}`,
        'child',
        person.id,
        '添加儿女',
        childActionX,
        childActionY,
        onAddChild ? () => onAddChild(person.id) : undefined,
        person.id,
        'children-out'
      );
    }

    // 激活态快捷操作 3：同世下方「+ 添加兄妹」（仅选中本人且存在父母时）
    if (isSelfSelected && hasParents && parentId) {
      const siblingActionY = cursorY;
      cursorY += H_ACTION_ROW_STEP_Y;
      pushActionNode(
        `action-sibling-${person.id}`,
        'sibling',
        person.id,
        '添加兄妹',
        x,
        siblingActionY,
        onAddSibling ? () => onAddSibling(person.id) : undefined,
        parentId,
        'children-out'
      );
    }
  };

  for (const root of roots) {
    traverse(root, root.generation || 1, null);
  }

  return { nodes, edges, maxGeneration };
}
