import { describe, expect, it, vi } from 'vitest';
import {
  buildLineageGraphIndex,
  type IndexRelation,
} from '../../domain/lineageGraphIndex';
import type { PersonRecord } from '../../types';
import {
  buildCanvasGraph,
  computeCanvasSignature,
  H_CARD_H,
  H_CARD_W,
  H_COLLAPSE_SIZE,
  H_GEN_STEP_X,
  H_ORIGIN_X,
  H_ROW_STEP_Y,
  H_SPOUSE_GAP_X,
  H_TRUNK_OFFSET_X,
  patchCanvasNodes,
} from './canvasLayoutEngine';

function makePerson(
  overrides: Partial<PersonRecord> & { id: string }
): PersonRecord {
  return {
    branchId: 'branch-1',
    name: '测试',
    surname: '张',
    gender: 'male',
    status: 'living',
    generation: 1,
    ...overrides,
  };
}

function rel(
  id: string,
  fromPersonId: string,
  toPersonId: string,
  kind: 'biological_parent' | 'spouse',
  sortOrder = 0
): IndexRelation {
  return {
    id,
    fromPersonId,
    toPersonId,
    kind,
    isPrimary: kind === 'biological_parent',
    fromRoleLabel: null,
    toRoleLabel: null,
    sortOrder,
  };
}

describe('CanvasLayoutEngine — 双视图构图、防环与原地属性更新', () => {
  it('空数据输入时竖向与横向均安全返回空图与 maxGeneration=1', () => {
    const graphIndex = buildLineageGraphIndex({ persons: [], relations: [] });
    expect(
      buildCanvasGraph([], { viewDirection: 'vertical', graphIndex })
    ).toEqual({ nodes: [], edges: [], maxGeneration: 1 });
    expect(
      buildCanvasGraph([], { viewDirection: 'horizontal', graphIndex })
    ).toEqual({ nodes: [], edges: [], maxGeneration: 1 });
  });

  it('竖向与横向共享防环后代统计，异常亲子环不会导致栈溢出', () => {
    const p1 = makePerson({ id: 'p-1', name: '甲', generation: 1 });
    const p2 = makePerson({ id: 'p-2', name: '乙', generation: 2 });
    const persons = [p1, p2];
    const graphIndex = buildLineageGraphIndex({
      persons: [{ id: p1.id }, { id: p2.id }],
      relations: [
        rel('r-1', p1.id, p2.id, 'biological_parent', 0),
        rel('r-2', p2.id, p1.id, 'biological_parent', 0),
      ],
    });

    const vertical = buildCanvasGraph(persons, {
      viewDirection: 'vertical',
      graphIndex,
    });
    const horizontal = buildCanvasGraph(persons, {
      viewDirection: 'horizontal',
      graphIndex,
    });
    expect(vertical.nodes.length).toBeGreaterThanOrEqual(2);
    expect(horizontal.nodes.length).toBeGreaterThanOrEqual(0);
  });

  it('横向视图：按世代自左向右缩进、同代子女竖向排列、配偶同行紧随本人右侧', () => {
    const p1 = makePerson({ id: 'p-1', name: '三丰', generation: 1 });
    const w1 = makePerson({ id: 'p-w1', name: '氏', surname: '李', gender: 'female', generation: 1 });
    const p2 = makePerson({ id: 'p-2', name: '远桥', generation: 2 });
    const p3 = makePerson({ id: 'p-3', name: '翠山', generation: 2 });
    const w3 = makePerson({ id: 'p-w3', name: '素素', surname: '殷', gender: 'female', generation: 2 });
    const p4 = makePerson({ id: 'p-4', name: '无忌', generation: 3 });

    const persons = [p1, w1, p2, p3, w3, p4];
    const graphIndex = buildLineageGraphIndex({
      persons: persons.map(({ id }) => ({ id })),
      relations: [
        rel('r-s1', p1.id, w1.id, 'spouse'),
        rel('r-c1', p1.id, p2.id, 'biological_parent', 0),
        rel('r-c2', p1.id, p3.id, 'biological_parent', 1),
        rel('r-s3', p3.id, w3.id, 'spouse'),
        rel('r-c3', p3.id, p4.id, 'biological_parent', 0),
      ],
    });

    const { nodes, edges, maxGeneration } = buildCanvasGraph(persons, {
      viewDirection: 'horizontal',
      graphIndex,
      clanSurname: '张',
    });

    const byId = new Map(nodes.map((n) => [n.id, n]));
    expect(maxGeneration).toBe(3);
    expect(byId.get('p-1')?.position.x).toBe(H_ORIGIN_X);
    expect(byId.get('p-2')?.position.x).toBe(H_ORIGIN_X + H_GEN_STEP_X);
    expect(byId.get('p-3')?.position.x).toBe(H_ORIGIN_X + H_GEN_STEP_X);
    expect(byId.get('p-4')?.position.x).toBe(H_ORIGIN_X + 2 * H_GEN_STEP_X);
    expect(byId.get('p-w1')?.position.y).toBe(byId.get('p-1')?.position.y);
    expect(byId.get('p-w1')?.position.x).toBe(H_ORIGIN_X + H_CARD_W + H_SPOUSE_GAP_X);
    expect(byId.get('p-1')!.position.y).toBeLessThan(byId.get('p-2')!.position.y);
    expect(byId.get('p-2')!.position.y).toBeLessThan(byId.get('p-3')!.position.y);
    expect(byId.get('p-3')!.position.y).toBeLessThan(byId.get('p-4')!.position.y);
    expect(nodes.filter((n) => n.type === 'horizontalAction')).toHaveLength(0);
    expect(edges.length).toBeGreaterThan(0);
  });

  it('横向视图：激活态快捷操作节点坐标、回调、pointerEvents 与始祖/配偶边界准确', () => {
    const root = makePerson({ id: 'p-1', name: '三丰', generation: 1 });
    const w1 = makePerson({
      id: 'p-w1',
      name: '氏',
      surname: '李',
      gender: 'female',
      generation: 1,
    });
    const child = makePerson({ id: 'p-2', name: '翠山', generation: 2 });
    const persons = [root, w1, child];
    const graphIndex = buildLineageGraphIndex({
      persons: persons.map(({ id }) => ({ id })),
      relations: [
        rel('r-s1', root.id, w1.id, 'spouse'),
        rel('r-c1', root.id, child.id, 'biological_parent', 0),
      ],
    });

    const onAddSpouse = vi.fn();
    const onAddChild = vi.fn();
    const onAddSibling = vi.fn();

    // 选中始祖：仅有 添加配偶 + 添加儿女
    const rootSelected = buildCanvasGraph(persons, {
      viewDirection: 'horizontal',
      graphIndex,
      selectedPersonId: root.id,
      actions: { onAddSpouse, onAddChild, onAddSibling },
    });
    expect(
      rootSelected.nodes
        .filter((n) => n.type === 'horizontalAction')
        .map((n) => n.data.actionKind)
    ).toEqual(['spouse', 'child']);

    // 选中依附配偶：仅生成挂到锚点的 添加儿女，并透传配偶 ID
    const spouseSelected = buildCanvasGraph(persons, {
      viewDirection: 'horizontal',
      graphIndex,
      selectedPersonId: w1.id,
      actions: { onAddChild },
    });
    const spouseActions = spouseSelected.nodes.filter(
      (n) => n.type === 'horizontalAction'
    );
    expect(spouseActions).toHaveLength(1);
    expect(spouseActions[0].data.targetPersonId).toBe(root.id);
    spouseActions[0].data.onTrigger?.();
    expect(onAddChild).toHaveBeenCalledWith(w1.id);

    // 选中非始祖（有父母）：3 类快捷操作节点均含 pointerEvents: 'all'
    const childSelected = buildCanvasGraph(persons, {
      viewDirection: 'horizontal',
      graphIndex,
      selectedPersonId: child.id,
      actions: { onAddSpouse, onAddChild, onAddSibling },
    });
    expect(childSelected.maxGeneration).toBe(3);
    const childActions = childSelected.nodes.filter(
      (n) => n.type === 'horizontalAction'
    );
    expect(childActions.map((n) => n.data.actionKind)).toEqual([
      'spouse',
      'child',
      'sibling',
    ]);
    for (const act of childActions) {
      expect(act.style?.pointerEvents).toBe('all');
    }
    childActions.find((n) => n.data.actionKind === 'spouse')?.data.onTrigger?.();
    childActions.find((n) => n.data.actionKind === 'sibling')?.data.onTrigger?.();
    expect(onAddSpouse).toHaveBeenCalledWith(child.id);
    expect(onAddSibling).toHaveBeenCalledWith(child.id);
  });

  it('横向视图：多配偶按权重右排、折叠隐藏后代且孤立配偶不丢失', () => {
    const p1 = makePerson({ id: 'p-1', name: '三丰', generation: 1 });
    const w1 = makePerson({
      id: 'p-w1',
      name: '元配',
      surname: '王',
      gender: 'female',
      generation: 1,
      biographyOrder: 1,
    });
    const w2 = makePerson({
      id: 'p-w2',
      name: '继室',
      surname: '赵',
      gender: 'female',
      generation: 1,
      biographyOrder: 2,
    });
    const p2 = makePerson({ id: 'p-2', name: '翠山', generation: 2 });
    const persons = [p1, w2, w1, p2];
    const graphIndex = buildLineageGraphIndex({
      persons: persons.map(({ id }) => ({ id })),
      relations: [
        rel('r-s2', p1.id, w2.id, 'spouse', 1),
        rel('r-s1', p1.id, w1.id, 'spouse', 0),
        rel('r-c1', p1.id, p2.id, 'biological_parent', 0),
      ],
    });

    const { nodes, edges } = buildCanvasGraph(persons, {
      viewDirection: 'horizontal',
      graphIndex,
      selectedPersonId: p1.id,
      collapsedNodeIds: new Set([p1.id]),
    });

    const byId = new Map(nodes.map((n) => [n.id, n]));
    expect(byId.get('p-w1')?.position.x).toBe(H_ORIGIN_X + H_CARD_W + H_SPOUSE_GAP_X);
    expect(byId.get('p-w2')?.position.x).toBe(
      H_ORIGIN_X + 2 * (H_CARD_W + H_SPOUSE_GAP_X)
    );
    expect(byId.has('p-2')).toBe(false);
    const spouseAction = nodes.find(
      (n) => n.type === 'horizontalAction' && n.data.actionKind === 'spouse'
    )!;
    expect(edges.find((e) => e.target === spouseAction.id)?.source).toBe('p-w2');

    // 孤立依附配偶（锚点不在当前窗口内）不会被丢弃
    const orphanIndex = buildLineageGraphIndex({
      persons: [{ id: 'p-missing' }, { id: w1.id }],
      relations: [rel('r-orphan', 'p-missing', w1.id, 'spouse')],
    });
    const orphanGraph = buildCanvasGraph([w1], {
      viewDirection: 'horizontal',
      graphIndex: orphanIndex,
    });
    expect(orphanGraph.nodes.map((n) => n.id)).toEqual([w1.id]);
  });

  it('横向视图：折叠按钮独立落在折线交叉处，折叠态短干线且不遮挡下方同胞', () => {
    const root = makePerson({ id: 'p-root', name: '始祖', generation: 1 });
    const elder = makePerson({ id: 'p-elder', name: '长子', generation: 2 });
    const younger = makePerson({ id: 'p-younger', name: '次子', generation: 2 });
    const grand = makePerson({ id: 'p-grand', name: '长孙', generation: 3 });
    const persons = [root, elder, younger, grand];
    const graphIndex = buildLineageGraphIndex({
      persons: persons.map(({ id }) => ({ id })),
      relations: [
        rel('r-1', root.id, elder.id, 'biological_parent', 0),
        rel('r-2', root.id, younger.id, 'biological_parent', 1),
        rel('r-3', elder.id, grand.id, 'biological_parent', 0),
      ],
    });

    // 展开态：长子的折叠节点中心精确落在长子干线（elder.x + 24）与长孙中线（grand.y + 32）交点
    const expanded = buildCanvasGraph(persons, {
      viewDirection: 'horizontal',
      graphIndex,
    });
    const expById = new Map(expanded.nodes.map((n) => [n.id, n]));
    const elderNode = expById.get('p-elder')!;
    const grandNode = expById.get('p-grand')!;
    const elderCollapse = expById.get('hcollapse-p-elder')!;
    expect(elderCollapse.type).toBe('horizontalCollapse');
    expect(elderCollapse.style?.pointerEvents).toBe('all');
    expect(elderCollapse.position.x + H_COLLAPSE_SIZE / 2).toBe(
      elderNode.position.x + H_TRUNK_OFFSET_X
    );
    expect(elderCollapse.position.y + H_COLLAPSE_SIZE / 2).toBe(
      grandNode.position.y + H_CARD_H / 2
    );
    expect(expanded.edges.some((e) => e.id === 'e-hcollapse-p-elder')).toBe(false);

    // 折叠态：长子折叠后产生短干线边，且次子 Y 坐标严格位于折叠按钮下方不重叠
    const collapsed = buildCanvasGraph(persons, {
      viewDirection: 'horizontal',
      graphIndex,
      collapsedNodeIds: new Set(['p-elder']),
    });
    const colById = new Map(collapsed.nodes.map((n) => [n.id, n]));
    const colElder = colById.get('p-elder')!;
    const colYounger = colById.get('p-younger')!;
    const colButton = colById.get('hcollapse-p-elder')!;
    expect(colById.has('p-grand')).toBe(false);
    expect(colButton.position.y).toBeGreaterThan(colElder.position.y + H_CARD_H);
    expect(colYounger.position.y).toBeGreaterThanOrEqual(
      colButton.position.y + H_COLLAPSE_SIZE
    );
    expect(colYounger.position.y - colElder.position.y).toBeGreaterThan(H_ROW_STEP_Y);
    const stemEdge = collapsed.edges.find((e) => e.id === 'e-hcollapse-p-elder');
    expect(stemEdge?.data?.relationship).toBe('horizontal_collapse_stem');
  });

  it('computeCanvasSignature 与 patchCanvasNodes 同步覆盖竖向与横向视图', () => {
    const p1 = makePerson({ id: 'p-1', name: '三丰', generation: 1 });
    const p2 = makePerson({ id: 'p-2', name: '远桥', generation: 2 });
    const graphIndex = buildLineageGraphIndex({
      persons: [{ id: p1.id }, { id: p2.id }],
      relations: [rel('r-c1', p1.id, p2.id, 'biological_parent')],
    });

    // 竖向签名不受 selectedPersonId 变化影响；横向签名纳入 selectedPersonId
    const vSig1 = computeCanvasSignature([p1, p2], {
      viewDirection: 'vertical',
      collapsedNodeIds: new Set(),
      selectedPersonId: null,
      graphIndex,
    });
    const vSig2 = computeCanvasSignature([p1, p2], {
      viewDirection: 'vertical',
      collapsedNodeIds: new Set(),
      selectedPersonId: p1.id,
      graphIndex,
    });
    expect(vSig1).toBe(vSig2);

    const hSig1 = computeCanvasSignature([p1, p2], {
      viewDirection: 'horizontal',
      collapsedNodeIds: new Set(),
      selectedPersonId: null,
      graphIndex,
    });
    const hSig2 = computeCanvasSignature([p1, p2], {
      viewDirection: 'horizontal',
      collapsedNodeIds: new Set(),
      selectedPersonId: p1.id,
      graphIndex,
    });
    expect(hSig1).not.toBe(hSig2);

    // 横向卡片非拓扑字段原地刷新
    const initial = buildCanvasGraph([p1, p2], {
      viewDirection: 'horizontal',
      graphIndex,
      clanSurname: '张',
    });
    const updatedP1: PersonRecord = {
      ...p1,
      name: '君宝',
      avatarUrl: 'https://example.com/avatar.png',
      relationTitle: '太祖',
    };
    const patched = patchCanvasNodes(initial.nodes, {
      persons: [updatedP1, p2],
      graphIndex,
      selectedPersonId: p1.id,
      clanSurname: '张',
    });
    const patchedP1 = patched.find((n) => n.id === 'p-1');
    expect(patchedP1?.type).toBe('horizontalPerson');
    if (patchedP1?.type === 'horizontalPerson') {
      expect(patchedP1.data.person.name).toBe('君宝');
      expect(patchedP1.data.isSelected).toBe(true);
      expect(patchedP1.data.rankBadge).toBe('太祖');
    }
  });
});
