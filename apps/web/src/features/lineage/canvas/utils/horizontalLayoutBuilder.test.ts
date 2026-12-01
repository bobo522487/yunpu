import { describe, expect, it } from 'vitest';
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

  it('仅对当前选中人物生成上下文快捷操作节点，且始祖不生成添加兄妹', () => {
    const root = makePerson({ id: 'p-1', name: '三丰', generation: 1 });
    const child = makePerson({ id: 'p-2', name: '翠山', generation: 2 });
    const persons = [root, child];
    const graphIndex = buildLineageGraphIndex({
      persons: persons.map(({ id }) => ({ id })),
      relations: [rel('r-c1', root.id, child.id, 'biological_parent', 0)],
    });

    // 选中始祖：仅有 添加配偶 + 添加儿女，无 添加兄妹
    const rootSelected = buildHorizontalGenealogyGraph(persons, {
      graphIndex,
      selectedPersonId: root.id,
    });
    const rootActions = rootSelected.nodes
      .filter((n) => n.type === 'horizontalAction')
      .map((n) => n.data.actionKind);
    expect(rootActions).toEqual(['spouse', 'child']);

    // 选中非始祖（有父母）：有 添加配偶 + 添加儿女 + 添加兄妹
    const childSelected = buildHorizontalGenealogyGraph(persons, {
      graphIndex,
      selectedPersonId: child.id,
    });
    const childActions = childSelected.nodes
      .filter((n) => n.type === 'horizontalAction')
      .map((n) => n.data.actionKind);
    expect(childActions).toEqual(['spouse', 'child', 'sibling']);
  });

  it('折叠父节点后隐藏所有后代与后代配偶，并保留后代人数统计', () => {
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
    });

    const ids = nodes.map((n) => n.id);
    expect(ids).toEqual(['p-1']);
    const p1Node = nodes[0];
    expect(p1Node.type).toBe('horizontalPerson');
    if (p1Node.type === 'horizontalPerson') {
      expect(p1Node.data.isCollapsed).toBe(true);
      expect(p1Node.data.descendantCount).toBe(2);
    }
  });
});
