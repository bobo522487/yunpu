import { describe, expect, it, vi } from 'vitest';
import {
  buildLineageGraphIndex,
  type IndexRelation,
} from '../../domain/lineageGraphIndex';
import type { PersonRecord } from '../../types';
import {
  buildHorizontalGenealogyGraph,
  H_CARD_W,
  H_GEN_STEP_X,
  H_ORIGIN_X,
  H_SPOUSE_GAP_X,
} from './horizontalLayoutBuilder';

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

describe('buildHorizontalGenealogyGraph (ADR-0037)', () => {
  it('空数据输入时安全返回空图与 maxGeneration=1', () => {
    const graphIndex = buildLineageGraphIndex({ persons: [], relations: [] });
    const result = buildHorizontalGenealogyGraph([], { graphIndex });
    expect(result).toEqual({ nodes: [], edges: [], maxGeneration: 1 });
  });

  it('按世代自左向右缩进、同代子女竖向排列、配偶同行紧随本人右侧', () => {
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

    const { nodes, edges, maxGeneration } = buildHorizontalGenealogyGraph(persons, {
      graphIndex,
      clanSurname: '张',
    });

    const byId = new Map(nodes.map((n) => [n.id, n]));
    expect(maxGeneration).toBe(3);

    // 世代 X 坐标严格缩进
    expect(byId.get('p-1')?.position.x).toBe(H_ORIGIN_X);
    expect(byId.get('p-2')?.position.x).toBe(H_ORIGIN_X + H_GEN_STEP_X);
    expect(byId.get('p-3')?.position.x).toBe(H_ORIGIN_X + H_GEN_STEP_X);
    expect(byId.get('p-4')?.position.x).toBe(H_ORIGIN_X + 2 * H_GEN_STEP_X);

    // 配偶与本人同行且紧随右侧
    expect(byId.get('p-w1')?.position.y).toBe(byId.get('p-1')?.position.y);
    expect(byId.get('p-w1')?.position.x).toBe(H_ORIGIN_X + H_CARD_W + H_SPOUSE_GAP_X);
    expect(byId.get('p-w3')?.position.y).toBe(byId.get('p-3')?.position.y);

    // 纵向严格递增：p1 < p2 < p3 < p4
    expect(byId.get('p-1')!.position.y).toBeLessThan(byId.get('p-2')!.position.y);
    expect(byId.get('p-2')!.position.y).toBeLessThan(byId.get('p-3')!.position.y);
    expect(byId.get('p-3')!.position.y).toBeLessThan(byId.get('p-4')!.position.y);

    // 未选中人物时不生成快捷操作节点
    expect(nodes.filter((n) => n.type === 'horizontalAction')).toHaveLength(0);
    expect(edges.length).toBeGreaterThan(0);
  });

  it('仅对当前选中人物生成上下文快捷操作节点，验证坐标、回调与始祖边界', () => {
    const root = makePerson({ id: 'p-1', name: '三丰', generation: 1 });
    const child = makePerson({ id: 'p-2', name: '翠山', generation: 2 });
    const persons = [root, child];
    const graphIndex = buildLineageGraphIndex({
      persons: persons.map(({ id }) => ({ id })),
      relations: [rel('r-c1', root.id, child.id, 'biological_parent', 0)],
    });

    const onAddSpouse = vi.fn();
    const onAddChild = vi.fn();
    const onAddSibling = vi.fn();

    // 选中始祖：仅有 添加配偶 + 添加儿女，无 添加兄妹
    const rootSelected = buildHorizontalGenealogyGraph(persons, {
      graphIndex,
      selectedPersonId: root.id,
      onAddSpouse,
      onAddChild,
      onAddSibling,
    });
    const rootActions = rootSelected.nodes.filter(
      (n) => n.type === 'horizontalAction'
    );
    expect(rootActions.map((n) => n.data.actionKind)).toEqual(['spouse', 'child']);

    // 选中非始祖（有父母）：有 添加配偶 + 添加儿女 + 添加兄妹，且坐标与 maxGeneration 准确
    const childSelected = buildHorizontalGenealogyGraph(persons, {
      graphIndex,
      selectedPersonId: child.id,
      onAddSpouse,
      onAddChild,
      onAddSibling,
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
    // 防止 @xyflow/react 对 draggable=false + selectable=false 节点注入 pointerEvents: 'none' 导致无法点击
    for (const act of childActions) {
      expect(act.style?.pointerEvents).toBe('all');
    }

    const childNode = childSelected.nodes.find((n) => n.id === child.id)!;
    const spouseAction = childActions.find((n) => n.data.actionKind === 'spouse')!;
    const childAction = childActions.find((n) => n.data.actionKind === 'child')!;
    const siblingAction = childActions.find((n) => n.data.actionKind === 'sibling')!;

    expect(childAction.position.x).toBe(H_ORIGIN_X + 2 * H_GEN_STEP_X);
    expect(siblingAction.position.x).toBe(childNode.position.x);
    expect(siblingAction.position.y).toBeGreaterThan(childAction.position.y);

    spouseAction.data.onTrigger?.();
    childAction.data.onTrigger?.();
    siblingAction.data.onTrigger?.();
    expect(onAddSpouse).toHaveBeenCalledWith(child.id);
    expect(onAddChild).toHaveBeenCalledWith(child.id);
    expect(onAddSibling).toHaveBeenCalledWith(child.id);
  });

  it('选中依附配偶时仅生成挂到主脉锚点的添加儿女操作，并透传配偶 ID', () => {
    const p1 = makePerson({ id: 'p-1', name: '三丰', generation: 1 });
    const w1 = makePerson({
      id: 'p-w1',
      name: '氏',
      surname: '李',
      gender: 'female',
      generation: 1,
    });
    const persons = [p1, w1];
    const graphIndex = buildLineageGraphIndex({
      persons: persons.map(({ id }) => ({ id })),
      relations: [rel('r-s1', p1.id, w1.id, 'spouse')],
    });
    const onAddChild = vi.fn();

    const result = buildHorizontalGenealogyGraph(persons, {
      graphIndex,
      selectedPersonId: w1.id,
      onAddChild,
    });

    const actions = result.nodes.filter((n) => n.type === 'horizontalAction');
    expect(actions).toHaveLength(1);
    expect(actions[0].data.actionKind).toBe('child');
    expect(actions[0].data.targetPersonId).toBe(p1.id);
    actions[0].data.onTrigger?.();
    expect(onAddChild).toHaveBeenCalledWith(w1.id);
  });

  it('多配偶按权重同行右排，且添加配偶节点紧贴最末配偶右侧', () => {
    const p1 = makePerson({ id: 'p-1', name: '三丰', generation: 1 });
    const w1 = makePerson({
      id: 'p-w1',
      name: '元配',
      surname: '王',
      gender: 'female',
      generation: 1,
      relationTitle: '元配',
      biographyOrder: 1,
    });
    const w2 = makePerson({
      id: 'p-w2',
      name: '继室',
      surname: '赵',
      gender: 'female',
      generation: 1,
      relationTitle: '继室',
      biographyOrder: 2,
    });
    const persons = [p1, w2, w1];
    const graphIndex = buildLineageGraphIndex({
      persons: persons.map(({ id }) => ({ id })),
      relations: [
        rel('r-s2', p1.id, w2.id, 'spouse', 1),
        rel('r-s1', p1.id, w1.id, 'spouse', 0),
      ],
    });

    const { nodes, edges } = buildHorizontalGenealogyGraph(persons, {
      graphIndex,
      selectedPersonId: p1.id,
    });

    const byId = new Map(nodes.map((n) => [n.id, n]));
    expect(byId.get('p-w1')?.position.x).toBe(H_ORIGIN_X + H_CARD_W + H_SPOUSE_GAP_X);
    expect(byId.get('p-w2')?.position.x).toBe(
      H_ORIGIN_X + 2 * (H_CARD_W + H_SPOUSE_GAP_X)
    );

    const spouseAction = nodes.find(
      (n) => n.type === 'horizontalAction' && n.data.actionKind === 'spouse'
    )!;
    expect(spouseAction.position.x).toBe(
      H_ORIGIN_X + 3 * (H_CARD_W + H_SPOUSE_GAP_X)
    );
    const spouseActionEdge = edges.find((e) => e.target === spouseAction.id);
    expect(spouseActionEdge?.source).toBe('p-w2');
  });

  it('折叠父节点后隐藏所有后代与后代配偶、保留后代统计且不渲染孤立添加儿女', () => {
    const p1 = makePerson({ id: 'p-1', name: '三丰', generation: 1 });
    const p2 = makePerson({ id: 'p-2', name: '翠山', generation: 2 });
    const w2 = makePerson({ id: 'p-w2', name: '素素', surname: '殷', gender: 'female', generation: 2 });
    const p3 = makePerson({ id: 'p-3', name: '无忌', generation: 3 });
    const persons = [p1, p2, w2, p3];
    const graphIndex = buildLineageGraphIndex({
      persons: persons.map(({ id }) => ({ id })),
      relations: [
        rel('r-c1', p1.id, p2.id, 'biological_parent', 0),
        rel('r-s2', p2.id, w2.id, 'spouse'),
        rel('r-c2', p2.id, p3.id, 'biological_parent', 0),
      ],
    });

    const { nodes } = buildHorizontalGenealogyGraph(persons, {
      graphIndex,
      collapsedNodeIds: new Set([p1.id]),
      selectedPersonId: p1.id,
    });

    const personIds = nodes
      .filter((n) => n.type === 'horizontalPerson')
      .map((n) => n.id);
    expect(personIds).toEqual(['p-1']);
    const p1Node = nodes[0];
    expect(p1Node.type).toBe('horizontalPerson');
    if (p1Node.type === 'horizontalPerson') {
      expect(p1Node.data.isCollapsed).toBe(true);
      expect(p1Node.data.descendantCount).toBe(2);
    }

    // 折叠态选中父节点时仅显示同行添加配偶，不挂出孤立的添加儿女行
    const actionKinds = nodes
      .filter((n) => n.type === 'horizontalAction')
      .map((n) => n.data.actionKind);
    expect(actionKinds).toEqual(['spouse']);
  });

  it('孤立依附配偶（锚点不在当前窗口内）不会被静默丢弃', () => {
    const missingAnchorId = 'p-missing';
    const w1 = makePerson({
      id: 'p-w1',
      name: '素素',
      surname: '殷',
      gender: 'female',
      generation: 2,
    });
    const graphIndex = buildLineageGraphIndex({
      persons: [{ id: missingAnchorId }, { id: w1.id }],
      relations: [rel('r-s1', missingAnchorId, w1.id, 'spouse')],
    });

    const { nodes } = buildHorizontalGenealogyGraph([w1], { graphIndex });
    expect(nodes.map((n) => n.id)).toEqual(['p-w1']);
  });
});
