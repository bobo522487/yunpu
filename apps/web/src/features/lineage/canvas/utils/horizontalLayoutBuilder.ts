import {
  getChildren,
  getParents,
  getPrimaryParentId,
  getSpouses,
  resolveAttachedSpouseAnchorId,
  type LineageGraphIndex,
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
const H_CARD_H = 64;
export const H_SPOUSE_GAP_X = 16;
export const H_GEN_STEP_X = 256;
const H_ROW_GAP_Y = 18;
const H_ROW_STEP_Y = H_CARD_H + H_ROW_GAP_Y; // 82px
const H_ACTION_H = 34;
const H_ACTION_ROW_STEP_Y = H_ACTION_H + 14; // 48px
export const H_ORIGIN_X = 32;
const H_ORIGIN_Y = 56;

export interface HorizontalGraphResult {
  nodes: GenealogyFlowNode[];
  edges: GenealogyFlowEdge[];
  maxGeneration: number;
}

interface HorizontalRelationMaps {
  personById: Map<string, PersonRecord>;
  rawChildrenMap: Map<string, PersonRecord[]>;
  allSpousesByPartner: Map<string, PersonRecord[]>;
}

/**
 * 预处理横向谱系图所需的主脉子女映射与依附配偶映射（已按长幼/配偶权重排序）。
 */
function buildChildrenAndSpouseMaps(
  persons: PersonRecord[],
  graphIndex: LineageGraphIndex
): HorizontalRelationMaps {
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
      attachedSpouses.sort((a, b) => {
        const diff = getSpouseSortScore(a) - getSpouseSortScore(b);
        if (diff !== 0) return diff;
        const orderA = a.siblingOrder ?? a.biographyOrder ?? 50;
        const orderB = b.siblingOrder ?? b.biographyOrder ?? 50;
        if (orderA !== orderB) return orderA - orderB;
        return a.id.localeCompare(b.id);
      });
      allSpousesByPartner.set(p.id, attachedSpouses);
    }
  }

  return { personById, rawChildrenMap, allSpousesByPartner };
}

/**
 * 统计指定人物的后代总数（带防环保护与记忆化，避免异常环数据导致栈溢出）。
 */
function createDescendantCounter(
  rawChildrenMap: Map<string, PersonRecord[]>
): (personId: string) => number {
  const memo = new Map<string, number>();

  const count = (personId: string, stack: Set<string>): number => {
    const cached = memo.get(personId);
    if (cached !== undefined) return cached;
    if (stack.has(personId)) return 0;

    stack.add(personId);
    const kids = rawChildrenMap.get(personId) ?? [];
    let total = 0;
    for (const k of kids) {
      if (stack.has(k.id)) continue;
      total += 1 + count(k.id, stack);
    }
    stack.delete(personId);
    memo.set(personId, total);
    return total;
  };

  return (personId: string) => count(personId, new Set<string>());
}

interface ActionNodeParams {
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

function appendActionNode(
  nodes: GenealogyFlowNode[],
  edges: GenealogyFlowEdge[],
  params: ActionNodeParams
): void {
  nodes.push({
    id: params.id,
    type: 'horizontalAction',
    position: { x: params.x, y: params.y },
    draggable: false,
    selectable: false,
    // @xyflow/react 在 draggable=false && selectable=false 且无 onNodeClick 时会自动注入 pointerEvents: 'none'，
    // 此处显式覆盖为 'all' 确保快捷操作按钮可点击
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

/**
 * 在主脉人物同行右侧依次排布其依附配偶，并返回该行最末节点的 ID 与 X 坐标。
 */
function appendAttachedSpouses(params: {
  person: PersonRecord;
  spouses: PersonRecord[];
  effectiveGen: number;
  x: number;
  y: number;
  clanSurname: string;
  selectedPersonId?: string | null;
  onSelectPerson?: (personId: string) => void;
  visited: Set<string>;
  nodes: GenealogyFlowNode[];
  edges: GenealogyFlowEdge[];
}): { lastRowNodeId: string; lastRowX: number } {
  const {
    person,
    spouses,
    effectiveGen,
    x,
    y,
    clanSurname,
    selectedPersonId,
    onSelectPerson,
    visited,
    nodes,
    edges,
  } = params;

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

  return { lastRowNodeId, lastRowX };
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

  const { personById, rawChildrenMap, allSpousesByPartner } =
    buildChildrenAndSpouseMaps(persons, graphIndex);
  const countDescendants = createDescendantCounter(rawChildrenMap);

  // 根人物：不是有效依附配偶（锚点存在当前窗口中），且无主父节点（或主父不在当前窗口中）
  const roots = persons.filter((p) => {
    const anchorId = resolveAttachedSpouseAnchorId(graphIndex, p.id);
    if (anchorId && personById.has(anchorId)) return false;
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

  const traverse = (
    person: PersonRecord,
    depth: number,
    parentId: string | null
  ) => {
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

    const { lastRowNodeId, lastRowX } = appendAttachedSpouses({
      person,
      spouses: allSpousesByPartner.get(person.id) ?? [],
      effectiveGen,
      x,
      y,
      clanSurname,
      selectedPersonId,
      onSelectPerson,
      visited,
      nodes,
      edges,
    });

    const isSelfSelected = selectedPersonId === person.id;
    const isPartnerOfSelectedSpouse = selectedAttachedAnchorId === person.id;

    // 激活态快捷操作 1：同行右侧「+ 添加配偶」（仅选中主脉本人时）
    if (isSelfSelected) {
      appendActionNode(nodes, edges, {
        id: `action-spouse-${person.id}`,
        kind: 'spouse',
        targetPersonId: person.id,
        label: '添加配偶',
        x: lastRowX + H_CARD_W + H_SPOUSE_GAP_X,
        y: y + Math.round((H_CARD_H - H_ACTION_H) / 2),
        onTrigger: onAddSpouse ? () => onAddSpouse(person.id) : undefined,
        edgeSourceId: lastRowNodeId,
        edgeSourceHandle: 'spouse-out',
      });
    }

    // 展开子节点
    if (hasChildren && !isCollapsed) {
      for (const child of children) {
        traverse(child, effectiveGen + 1, person.id);
      }
    }

    // 激活态快捷操作 2：右缩进一世「+ 添加儿女」（选中本人或其依附配偶时；
    // 若当前父节点处于折叠态则暂不渲染，避免在已收起的子树下挂出孤立子操作行）
    if ((isSelfSelected || isPartnerOfSelectedSpouse) && !isCollapsed) {
      const childGen = effectiveGen + 1;
      if (childGen > maxGeneration) maxGeneration = childGen;
      const childActionX = H_ORIGIN_X + (childGen - 1) * H_GEN_STEP_X;
      const childActionY = cursorY;
      cursorY += H_ACTION_ROW_STEP_Y;
      // 选中依附配偶时透传配偶 ID，便于新增弹窗在多配偶场景自动预填生母
      const childTriggerTargetId =
        isPartnerOfSelectedSpouse && selectedPersonId
          ? selectedPersonId
          : person.id;
      appendActionNode(nodes, edges, {
        id: `action-child-${person.id}`,
        kind: 'child',
        targetPersonId: person.id,
        label: '添加儿女',
        x: childActionX,
        y: childActionY,
        onTrigger: onAddChild
          ? () => onAddChild(childTriggerTargetId)
          : undefined,
        edgeSourceId: person.id,
        edgeSourceHandle: 'children-out',
      });
    }

    // 激活态快捷操作 3：同世下方「+ 添加兄妹」（仅选中本人且存在父母时）
    if (isSelfSelected && hasParents && parentId) {
      const siblingActionY = cursorY;
      cursorY += H_ACTION_ROW_STEP_Y;
      appendActionNode(nodes, edges, {
        id: `action-sibling-${person.id}`,
        kind: 'sibling',
        targetPersonId: person.id,
        label: '添加兄妹',
        x,
        y: siblingActionY,
        onTrigger: onAddSibling ? () => onAddSibling(person.id) : undefined,
        edgeSourceId: parentId,
        edgeSourceHandle: 'children-out',
      });
    }
  };

  for (const root of roots) {
    traverse(root, root.generation || 1, null);
  }

  return { nodes, edges, maxGeneration };
}
