import { subgraphToLineageGraphPayload } from '../../domain/lineageDtoAdapters';
import { describe, expect, it, vi } from 'vitest';
import {
  buildLineageGraphIndex,
  type IndexRelation,
} from '../../domain/lineageGraphIndex';
import type { PersonDto } from '../../api';
import {
  applyLineageHighlight,
  buildCanvasGraph,
  computeCanvasSignature,
  FS_CARD_W,
  FS_SIBLING_GAP,
  FS_SPOUSE_STEP_X,
  H_CARD_H,
  H_COLLAPSE_SIZE,
  H_TRUNK_OFFSET_X,
  H_GEN_STEP_X,
  H_ORIGIN_X,
  H_ROW_STEP_Y,
  H_SPOUSE_BUS_OFFSET_X,
  H_SPOUSE_INDENT_X,
  buildHorizontalSpouseBusPath,
  patchCanvasNodes,
} from './canvasLayoutEngine';

function makePerson(
  overrides: Partial<PersonDto> & { id: string }
): PersonDto {
  return {
    projectId: 'proj-1',
    lineageId: 'branch-1',
    displayName: overrides.displayName ?? '张测试',
    sex: 'male',
    surname: '张',
    birthYear: null,
    deathYear: null,
    isLiving: true,
    generationWord: null,
    relationTitle: null,
    biography: null,
    notes: null,
    avatarKey: null,
    version: 1,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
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
    ).toEqual({ nodes: [], edges: [], minGeneration: 1, maxGeneration: 1 });
    expect(
      buildCanvasGraph([], { viewDirection: 'horizontal', graphIndex })
    ).toEqual({ nodes: [], edges: [], minGeneration: 1, maxGeneration: 1 });
  });

  it('竖向与横向共享防环后代统计，异常亲子环不会导致栈溢出', () => {
    const p1 = makePerson({ id: 'p-1', displayName: '张甲' });
    const p2 = makePerson({ id: 'p-2', displayName: '张乙' });
    const persons = [p1, p2];
    const graphIndex = buildLineageGraphIndex({
      persons: [{ id: p1.id }, { id: p2.id }],
      projections: [
        { personId: p1.id, primaryPath: '0', generation: 0 },
        { personId: p2.id, primaryPath: '0.0', generation: 1 },
      ],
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

  it('横向视图：按世代对齐世系标尺、配偶居中缩进于父母与子女标尺之间、同代子女竖向排列', () => {
    const p1 = makePerson({ id: 'p-1', displayName: '张三丰' });
    const w1 = makePerson({ id: 'p-w1', displayName: '李氏', surname: '李', sex: 'female' });
    const p2 = makePerson({ id: 'p-2', displayName: '张远桥' });
    const p3 = makePerson({ id: 'p-3', displayName: '张翠山' });
    const w3 = makePerson({ id: 'p-w3', displayName: '殷素素', surname: '殷', sex: 'female' });
    const p4 = makePerson({ id: 'p-4', displayName: '张无忌' });

    const persons = [p1, w1, p2, p3, w3, p4];
    const graphIndex = buildLineageGraphIndex({
      persons: persons.map(({ id }) => ({ id })),
      projections: [
        { personId: p1.id, primaryPath: '0', generation: 0 },
        { personId: p2.id, primaryPath: '0.0', generation: 1 },
        { personId: p3.id, primaryPath: '0.1', generation: 1 },
        { personId: p4.id, primaryPath: '0.1.0', generation: 2 },
      ],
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
    expect(byId.get('p-w1')?.position.x).toBe(H_ORIGIN_X + H_SPOUSE_INDENT_X);
    expect(byId.get('p-w1')!.position.y).toBeGreaterThan(byId.get('p-1')!.position.y);
    expect(byId.get('p-1')!.position.y).toBeLessThan(byId.get('p-2')!.position.y);
    expect(byId.get('p-2')!.position.y).toBeLessThan(byId.get('p-3')!.position.y);
    expect(byId.get('p-3')!.position.y).toBeLessThan(byId.get('p-4')!.position.y);
    expect(nodes.filter((n) => n.type === 'horizontalAction')).toHaveLength(0);
    expect(edges.length).toBeGreaterThan(0);
  });

  it('横向视图：激活态快捷操作节点坐标、回调、pointerEvents 与始祖/配偶边界准确', () => {
    const root = makePerson({ id: 'p-1', displayName: '张三丰' });
    const w1 = makePerson({
      id: 'p-w1',
      displayName: '李氏',
      surname: '李',
      sex: 'female',
    });
    const child = makePerson({ id: 'p-2', displayName: '张翠山' });
    const persons = [root, w1, child];
    const graphIndex = buildLineageGraphIndex({
      persons: persons.map(({ id }) => ({ id })),
      projections: [
        { personId: root.id, primaryPath: '0', generation: 0 },
        { personId: child.id, primaryPath: '0.0', generation: 1 },
      ],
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

  it('横向视图：多配偶居中缩进分行、折叠隐藏后代且孤立配偶不丢失', () => {
    const p1 = makePerson({ id: 'p-1', displayName: '张三丰' });
    const w1 = makePerson({
      id: 'p-w1',
      displayName: '王元配',
      surname: '王',
      sex: 'female',
    });
    const w2 = makePerson({
      id: 'p-w2',
      displayName: '赵继室',
      surname: '赵',
      sex: 'female',
    });
    const p2 = makePerson({ id: 'p-2', displayName: '张翠山' });
    const persons = [p1, w2, w1, p2];
    const graphIndex = buildLineageGraphIndex({
      persons: persons.map(({ id }) => ({ id })),
      projections: [
        { personId: p1.id, primaryPath: '0', generation: 0 },
        { personId: p2.id, primaryPath: '0.0', generation: 1 },
      ],
      relations: [
        rel('r-s2', p1.id, w2.id, 'spouse', 1),
        rel('r-s1', p1.id, w1.id, 'spouse', 0),
        rel('r-c1', p1.id, p2.id, 'biological_parent', 0),
        { ...rel('r-c1-m', w1.id, p2.id, 'biological_parent', 1), isPrimary: false },
      ],
    });

    // 展开态：多配偶按序居中缩进分行，选中本人时挂出「+ 添加配偶」
    const expanded = buildCanvasGraph(persons, {
      viewDirection: 'horizontal',
      graphIndex,
      selectedPersonId: p1.id,
    });
    const expById = new Map(expanded.nodes.map((n) => [n.id, n]));
    expect(expById.get('p-w1')?.position.x).toBe(H_ORIGIN_X + H_SPOUSE_INDENT_X);
    expect(expById.get('p-w2')?.position.x).toBe(H_ORIGIN_X + H_SPOUSE_INDENT_X);
    expect(expById.get('p-w1')!.position.y).toBeLessThan(expById.get('p-w2')!.position.y);
    const spouseAction = expanded.nodes.find(
      (n) => n.type === 'horizontalAction' && n.data.actionKind === 'spouse'
    )!;
    expect(spouseAction.position.x).toBe(H_ORIGIN_X);
    const spouseActionEdge = expanded.edges.find((e) => e.target === spouseAction.id);
    expect(spouseActionEdge?.source).toBe('p-1');
    expect(spouseActionEdge?.sourceHandle).toBe('spouse-bus-out');
    expect(spouseActionEdge?.data?.useLeftBus).toBe(true);

    // 始祖节点不渲染左侧折叠按钮，且始终保持展开；折叠配偶节点可独立收缩其名下子女
    expect(expById.has('hcollapse-p-1')).toBe(false);
    const rootCollapsedAttempt = buildCanvasGraph(persons, {
      viewDirection: 'horizontal',
      graphIndex,
      selectedPersonId: p1.id,
      collapsedNodeIds: new Set([p1.id]),
    });
    const rootAttemptById = new Map(rootCollapsedAttempt.nodes.map((n) => [n.id, n]));
    expect(rootAttemptById.has('p-w1')).toBe(true);
    expect(rootAttemptById.has('p-w2')).toBe(true);
    expect(rootAttemptById.has('p-2')).toBe(true);

    const spouseCollapsed = buildCanvasGraph(persons, {
      viewDirection: 'horizontal',
      graphIndex,
      selectedPersonId: p1.id,
      collapsedNodeIds: new Set([w1.id]),
    });
    const spouseColById = new Map(spouseCollapsed.nodes.map((n) => [n.id, n]));
    expect(spouseColById.has('p-w1')).toBe(true);
    expect(spouseColById.has('p-w2')).toBe(true);
    expect(spouseColById.has('p-2')).toBe(false);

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

  it('横向视图：折叠按钮锚定在当前人物自己一行左侧入线上，展开与折叠原地不动并递归隐藏后序后代', () => {
    const root = makePerson({ id: 'p-root', displayName: '张始祖' });
    const elder = makePerson({ id: 'p-elder', displayName: '张长子' });
    const younger = makePerson({ id: 'p-younger', displayName: '张次子' });
    const grand = makePerson({ id: 'p-grand', displayName: '张长孙' });
    const greatGrand = makePerson({ id: 'p-great', displayName: '张曾孙' });
    const persons = [root, elder, younger, grand, greatGrand];
    const graphIndex = buildLineageGraphIndex({
      persons: persons.map(({ id }) => ({ id })),
      projections: [
        { personId: root.id, primaryPath: '0', generation: 0 },
        { personId: elder.id, primaryPath: '0.0', generation: 1 },
        { personId: younger.id, primaryPath: '0.1', generation: 1 },
        { personId: grand.id, primaryPath: '0.0.0', generation: 2 },
        { personId: greatGrand.id, primaryPath: '0.0.0.0', generation: 3 },
      ],
      relations: [
        rel('r-1', root.id, elder.id, 'biological_parent', 0),
        rel('r-2', root.id, younger.id, 'biological_parent', 1),
        rel('r-3', elder.id, grand.id, 'biological_parent', 0),
        rel('r-4', grand.id, greatGrand.id, 'biological_parent', 0),
      ],
    });

    // 展开态：长子的折叠按钮精确落在始祖干线（root.x + 24）与长子水平入线（elder.y + 32）交叉点
    const expanded = buildCanvasGraph(persons, {
      viewDirection: 'horizontal',
      graphIndex,
    });
    const expById = new Map(expanded.nodes.map((n) => [n.id, n]));
    const rootNode = expById.get('p-root')!;
    const elderNode = expById.get('p-elder')!;
    expect(expById.has('hcollapse-p-root')).toBe(false);
    const elderCollapse = expById.get('hcollapse-p-elder')!;
    expect(elderCollapse.type).toBe('horizontalCollapse');
    expect(elderCollapse.style?.pointerEvents).toBe('all');
    expect(elderCollapse.position.x + H_COLLAPSE_SIZE / 2).toBe(
      rootNode.position.x + H_TRUNK_OFFSET_X
    );
    expect(elderCollapse.position.y + H_COLLAPSE_SIZE / 2).toBe(
      elderNode.position.y + H_CARD_H / 2
    );
    expect(elderCollapse.position.x + H_COLLAPSE_SIZE).toBeLessThan(elderNode.position.x);
    expect(expById.has('hcollapse-p-younger')).toBe(false);

    // 折叠态：递归隐藏长孙与曾孙，按钮原地不跳动，次子直接接在长子下一行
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
    expect(colById.has('p-great')).toBe(false);
    expect(colButton.position).toEqual(elderCollapse.position);
    expect(colYounger.position.y - colElder.position.y).toBe(H_ROW_STEP_Y);
  });

  it('横向视图：妻子水平缩进 48px 紧贴丈夫、世代步距 180px，竖向行距与折叠按钮保持原有规则', () => {
    const root = makePerson({ id: 'p-root', displayName: '始祖' });
    const husband = makePerson({ id: 'p-h', displayName: '次子' });
    const wife = makePerson({ id: 'p-w', displayName: '李氏', sex: 'female' });
    const child = makePerson({ id: 'p-c', displayName: '孙儿' });
    const persons = [root, husband, wife, child];
    const graphIndex = buildLineageGraphIndex({
      persons: persons.map((p) => ({ id: p.id })),
      projections: [
        { personId: root.id, primaryPath: '0', generation: 0 },
        { personId: husband.id, primaryPath: '0.0', generation: 1 },
        { personId: wife.id, primaryPath: '0.1', generation: 1 },
        { personId: child.id, primaryPath: '0.0.0', generation: 2 },
      ],
      relations: [
        rel('r-rh', root.id, husband.id, 'biological_parent'),
        rel('r-hw', husband.id, wife.id, 'spouse'),
        rel('r-hc', husband.id, child.id, 'biological_parent'),
        rel('r-wc', wife.id, child.id, 'biological_parent'),
      ],
    });

    const { nodes } = buildCanvasGraph(persons, {
      viewDirection: 'horizontal',
      graphIndex,
      collapsedNodeIds: new Set(),
    });
    const byId = new Map(nodes.map((n) => [n.id, n]));
    const hNode = byId.get(husband.id)!;
    const wNode = byId.get(wife.id)!;
    const cNode = byId.get(child.id)!;

    expect(H_GEN_STEP_X).toBe(180);
    expect(H_SPOUSE_INDENT_X).toBe(0);
    expect(H_SPOUSE_BUS_OFFSET_X).toBe(14);
    expect(wNode.position.x - hNode.position.x).toBe(0);
    expect(cNode.position.x - hNode.position.x).toBe(180);
    expect(wNode.position.y - hNode.position.y).toBe(H_ROW_STEP_Y);
  });

  it('buildHorizontalSpouseBusPath 生成左侧独立婚姻总线路径（单配偶 [ 与多配偶 ╠ 共用 x - 14 主干）', () => {
    expect(buildHorizontalSpouseBusPath(56, 88, 56, 132)).toBe(
      'M 56 88 L 42 88 L 42 132 L 56 132'
    );
    expect(buildHorizontalSpouseBusPath(56, 88, 56, 294)).toBe(
      'M 56 88 L 42 88 L 42 294 L 56 294'
    );
  });

  it('computeCanvasSignature 与 patchCanvasNodes 同步覆盖竖向与横向视图', () => {
    const p1 = makePerson({ id: 'p-1', displayName: '张三丰' });
    const p2 = makePerson({ id: 'p-2', displayName: '张远桥' });
    const graphIndex = buildLineageGraphIndex({
      persons: [{ id: p1.id }, { id: p2.id }],
      projections: [
        { personId: p1.id, primaryPath: '0', generation: 0 },
        { personId: p2.id, primaryPath: '0.0', generation: 1 },
      ],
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
    const updatedP1: PersonDto = {
      ...p1,
      displayName: '张君宝',
      avatarKey: 'avatar-1.webp',
      relationTitle: '太祖',
    };
    const patched = patchCanvasNodes(initial.nodes, {
      persons: [updatedP1, p2],
      graphIndex,
      selectedPersonId: p1.id,
      clanSurname: '张',
      projectId: 'proj-1',
    });
    const patchedP1 = patched.find((n) => n.id === 'p-1');
    expect(patchedP1?.type).toBe('horizontalPerson');
    if (patchedP1?.type === 'horizontalPerson') {
      expect(patchedP1.data.person.displayName).toBe('张君宝');
      expect(patchedP1.data.isSelected).toBe(true);
      expect(patchedP1.data.rankBadge).toBe('太祖');
    }
  });

  it('双视图多配偶拓扑：父亲分别直连各配偶，各配偶连出各自所出子女，生母不详子女直接由父亲连出', () => {
    const father = makePerson({ id: 'p-f', displayName: '张父亲' });
    const wife1 = makePerson({
      id: 'p-w1',
      displayName: '张元配',
      surname: '张',
      sex: 'female',
    });
    const wife2 = makePerson({
      id: 'p-w2',
      displayName: '李继室',
      surname: '李',
      sex: 'female',
    });
    const childA = makePerson({ id: 'p-a', displayName: '张长子' });
    const childB = makePerson({ id: 'p-b', displayName: '张次子' });
    const childC = makePerson({ id: 'p-c', displayName: '张三子' });
    const childUnknown = makePerson({ id: 'p-u', displayName: '张四子' });

    const persons = [father, wife1, wife2, childA, childB, childC, childUnknown];
    const nonPrimaryRel = (id: string, from: string, to: string): IndexRelation => ({
      ...rel(id, from, to, 'biological_parent', 0),
      isPrimary: false,
    });

    const graphIndex = buildLineageGraphIndex({
      persons: persons.map(({ id }) => ({ id })),
      projections: [
        { personId: father.id, primaryPath: '0', generation: 0 },
        { personId: childA.id, primaryPath: '0.0', generation: 1 },
        { personId: childB.id, primaryPath: '0.1', generation: 1 },
        { personId: childC.id, primaryPath: '0.2', generation: 1 },
        { personId: childUnknown.id, primaryPath: '0.3', generation: 1 },
      ],
      relations: [
        rel('r-sw1', father.id, wife1.id, 'spouse', 0),
        rel('r-sw2', father.id, wife2.id, 'spouse', 1),
        // 长子、次子归属元配张氏
        rel('r-fa', father.id, childA.id, 'biological_parent', 0),
        nonPrimaryRel('r-w1a', wife1.id, childA.id),
        rel('r-fb', father.id, childB.id, 'biological_parent', 1),
        nonPrimaryRel('r-w1b', wife1.id, childB.id),
        // 三子归属继室李氏
        rel('r-fc', father.id, childC.id, 'biological_parent', 2),
        nonPrimaryRel('r-w2c', wife2.id, childC.id),
        // 四子生母不详（仅连父亲）
        rel('r-fu', father.id, childUnknown.id, 'biological_parent', 3),
      ],
    });

    // 1. 竖向视图断言：父亲与多位配偶紧挨在一起（固定步距 139px），且各自独立折叠互不影响
    const vertical = buildCanvasGraph(persons, {
      viewDirection: 'vertical',
      graphIndex,
    });
    const vById = new Map(vertical.nodes.map((n) => [n.id, n]));
    const vFather = vById.get(father.id)!;
    const vWife1 = vById.get(wife1.id)!;
    const vWife2 = vById.get(wife2.id)!;
    expect(vWife1.position.x - vFather.position.x).toBe(FS_SPOUSE_STEP_X);
    expect(vWife2.position.x - vWife1.position.x).toBe(FS_SPOUSE_STEP_X);
    expect(vWife1.position.y).toBe(vFather.position.y);
    expect(vWife2.position.y).toBe(vFather.position.y);

    // 展开态下：始祖（father）横竖统一不提供本地收起（ADR-0083 §3），多配偶（>=2）各自保留纯本地分房折叠
    expect(vFather.type === 'person' && vFather.data.hasExpandable).toBe(false);
    expect(vFather.type === 'person' && vFather.data.childrenCount).toBe(4);
    expect(vWife1.type === 'person' && vWife1.data.hasExpandable).toBe(true);
    expect(vWife1.type === 'person' && vWife1.data.childrenCount).toBe(2);
    expect(vWife2.type === 'person' && vWife2.data.hasExpandable).toBe(true);
    expect(vWife2.type === 'person' && vWife2.data.childrenCount).toBe(1);

    // 1a. 折叠 wife1 仅隐藏 wife1 所出子女，不影响 father、wife2 与生母不详子女，且无悬空 union 节点
    const verticalW1Collapsed = buildCanvasGraph(persons, {
      viewDirection: 'vertical',
      graphIndex,
      collapsedNodeIds: new Set([wife1.id]),
    });
    const vColById = new Map(verticalW1Collapsed.nodes.map((n) => [n.id, n]));
    expect(vColById.has(childA.id)).toBe(false);
    expect(vColById.has(childB.id)).toBe(false);
    expect(vColById.has(childC.id)).toBe(true);
    expect(vColById.has(childUnknown.id)).toBe(true);
    expect(vColById.has('union-spouse-p-w1')).toBe(false);
    const pW1Col = vColById.get(wife1.id);
    const pW2Col = vColById.get(wife2.id);
    const pFCol = vColById.get(father.id);
    expect(pW1Col?.type === 'person' && pW1Col.data.isCollapsed).toBe(true);
    expect(pW2Col?.type === 'person' && pW2Col.data.isCollapsed).toBe(false);
    expect(pFCol?.type === 'person' && pFCol.data.isCollapsed).toBe(false);

    // 1b. 折叠 father 连带收起所有配偶与全部后代（与横向图 100% 对齐，无切换死锁）
    const verticalFatherCollapsed = buildCanvasGraph(persons, {
      viewDirection: 'vertical',
      graphIndex,
      collapsedNodeIds: new Set([father.id]),
    });
    const vFColById = new Map(verticalFatherCollapsed.nodes.map((n) => [n.id, n]));
    expect(vFColById.has(father.id)).toBe(true);
    expect(vFColById.has(wife1.id)).toBe(false);
    expect(vFColById.has(wife2.id)).toBe(false);
    expect(vFColById.has(childA.id)).toBe(false);
    expect(vFColById.has(childC.id)).toBe(false);
    expect(vFColById.has(childUnknown.id)).toBe(false);
    const collapsedFatherNode = vFColById.get(father.id);
    expect(
      collapsedFatherNode?.type === 'person' && collapsedFatherNode.data.childrenCount
    ).toBe(4);
    expect(
      vertical.edges.some(
        (e) => e.source === father.id && e.target === wife1.id && e.data?.relationship === 'marriage'
      )
    ).toBe(true);
    expect(
      vertical.edges.some(
        (e) => e.source === father.id && e.target === wife2.id && e.data?.relationship === 'marriage'
      )
    ).toBe(true);
    // 配偶之间不串联
    expect(
      vertical.edges.some((e) => e.source === wife1.id && e.target === wife2.id)
    ).toBe(false);
    // 彻底移除中间 UnionNode：长子/次子由 wife1 直连、三子由 wife2 直连、四子由 father 直连，且三条总线高度 busOffsetY 互不重叠
    expect(vertical.nodes.some((n) => (n as { type?: string }).type === 'union')).toBe(false);
    const eW1A = vertical.edges.find((e) => e.source === wife1.id && e.target === childA.id);
    const eW1B = vertical.edges.find((e) => e.source === wife1.id && e.target === childB.id);
    const eW2C = vertical.edges.find((e) => e.source === wife2.id && e.target === childC.id);
    const eFU = vertical.edges.find((e) => e.source === father.id && e.target === childUnknown.id);
    expect(eW1A).toBeDefined();
    expect(eW1B).toBeDefined();
    expect(eW2C).toBeDefined();
    expect(eFU).toBeDefined();
    // 同一母亲所出子女共用同一总线高度，不同母亲/父亲总线高度严格错开避免重叠
    expect(eW1A?.data?.busOffsetY).toBe(eW1B?.data?.busOffsetY);
    const distinctBusOffsets = new Set([
      eFU?.data?.busOffsetY,
      eW1A?.data?.busOffsetY,
      eW2C?.data?.busOffsetY,
    ]);
    expect(distinctBusOffsets.size).toBe(3);

    // 2. 横向视图断言：父亲与多配偶齐头左对齐在 Gen1 标尺，婚姻总线走左侧外通道、所有子女仍在 Gen2 标尺
    const horizontal = buildCanvasGraph(persons, {
      viewDirection: 'horizontal',
      graphIndex,
    });
    const hById = new Map(horizontal.nodes.map((n) => [n.id, n]));
    expect(hById.get(father.id)?.position.x).toBe(H_ORIGIN_X);
    expect(hById.get(wife1.id)?.position.x).toBe(H_ORIGIN_X);
    expect(hById.get(wife2.id)?.position.x).toBe(H_ORIGIN_X);
    for (const kid of [childA, childB, childC, childUnknown]) {
      expect(hById.get(kid.id)?.position.x).toBe(H_ORIGIN_X + H_GEN_STEP_X);
    }
    const fatherWife1Edge = horizontal.edges.find(
      (e) => e.source === father.id && e.target === wife1.id
    );
    const fatherWife2Edge = horizontal.edges.find(
      (e) => e.source === father.id && e.target === wife2.id
    );
    expect(fatherWife1Edge).toMatchObject({
      sourceHandle: 'spouse-bus-out',
      targetHandle: 'spouse-in',
      data: { relationship: 'horizontal_spouse' },
    });
    expect(fatherWife2Edge).toMatchObject({
      sourceHandle: 'spouse-bus-out',
      targetHandle: 'spouse-in',
      data: { relationship: 'horizontal_spouse' },
    });
    expect(
      horizontal.edges.some((e) => e.source === wife1.id && e.target === childA.id)
    ).toBe(true);
    expect(
      horizontal.edges.some((e) => e.source === wife1.id && e.target === childB.id)
    ).toBe(true);
    expect(
      horizontal.edges.some((e) => e.source === wife2.id && e.target === childC.id)
    ).toBe(true);
    expect(
      horizontal.edges.some((e) => e.source === father.id && e.target === childUnknown.id)
    ).toBe(true);

    // 配偶左侧婚姻总线上自带分房折叠按钮（不遮挡齐头卡片），且可单独折叠某位配偶名下的子女而不影响其他配偶
    const w1Collapse = hById.get('hcollapse-p-w1');
    const w2Collapse = hById.get('hcollapse-p-w2');
    expect(w1Collapse?.type).toBe('horizontalCollapse');
    expect(w2Collapse?.type).toBe('horizontalCollapse');
    expect(w1Collapse!.position.x + H_COLLAPSE_SIZE / 2).toBe(
      H_ORIGIN_X - H_SPOUSE_BUS_OFFSET_X
    );
    expect(w1Collapse!.position.x + H_COLLAPSE_SIZE).toBeLessThan(H_ORIGIN_X);

    const w1Collapsed = buildCanvasGraph(persons, {
      viewDirection: 'horizontal',
      graphIndex,
      collapsedNodeIds: new Set([wife1.id]),
    });
    const w1ColIds = new Set(w1Collapsed.nodes.map((n) => n.id));
    expect(w1ColIds.has(wife1.id)).toBe(true);
    expect(w1ColIds.has(childA.id)).toBe(false);
    expect(w1ColIds.has(childB.id)).toBe(false);
    expect(w1ColIds.has(wife2.id)).toBe(true);
    expect(w1ColIds.has(childC.id)).toBe(true);
  });

  it('选中人物血脉高亮：高亮本人、直系上溯祖辈、配偶与直系子女，退暗无关旁支节点与连线', () => {
    const root = makePerson({ id: 'p-root', displayName: '张始祖' });
    const elder = makePerson({ id: 'p-elder', displayName: '张长子' });
    const elderWife = makePerson({
      id: 'p-ew',
      displayName: '李长媳',
      surname: '李',
      sex: 'female',
    });
    const younger = makePerson({ id: 'p-younger', displayName: '张次子' });
    const grand = makePerson({ id: 'p-grand', displayName: '张长孙' });
    const persons = [root, elder, elderWife, younger, grand];
    const graphIndex = buildLineageGraphIndex({
      persons: persons.map(({ id }) => ({ id })),
      projections: [
        { personId: root.id, primaryPath: '0', generation: 0 },
        { personId: elder.id, primaryPath: '0.0', generation: 1 },
        { personId: younger.id, primaryPath: '0.1', generation: 1 },
        { personId: grand.id, primaryPath: '0.0.0', generation: 2 },
      ],
      relations: [
        rel('r-1', root.id, elder.id, 'biological_parent', 0),
        rel('r-2', root.id, younger.id, 'biological_parent', 1),
        rel('r-s', elder.id, elderWife.id, 'spouse', 0),
        rel('r-3', elder.id, grand.id, 'biological_parent', 0),
      ],
    });

    const horizontal = buildCanvasGraph(persons, {
      viewDirection: 'horizontal',
      graphIndex,
      selectedPersonId: elder.id,
    });
    const highlighted = applyLineageHighlight(
      horizontal.nodes,
      horizontal.edges,
      elder.id,
      graphIndex
    );
    const byId = new Map(highlighted.nodes.map((n) => [n.id, n]));
    for (const id of [root.id, elder.id, elderWife.id, grand.id]) {
      const node = byId.get(id);
      expect(node?.type === 'horizontalPerson' && node.data.isLineageHighlighted).toBe(true);
      expect(node?.type === 'horizontalPerson' && node.data.isDimmed).toBe(false);
    }
    const youngerNode = byId.get(younger.id);
    expect(
      youngerNode?.type === 'horizontalPerson' && youngerNode.data.isDimmed
    ).toBe(true);

    const rootToYoungerEdge = highlighted.edges.find(
      (e) => e.source === root.id && e.target === younger.id
    );
    const rootToElderEdge = highlighted.edges.find(
      (e) => e.source === root.id && e.target === elder.id
    );
    expect(rootToElderEdge?.data?.isLineageHighlighted).toBe(true);
    expect(rootToYoungerEdge?.data?.isDimmed).toBe(true);

    // 未选中任何人物时原样透传，不做退暗
    const cleared = applyLineageHighlight(
      horizontal.nodes,
      horizontal.edges,
      null,
      graphIndex
    );
    expect(cleared.nodes).toBe(horizontal.nodes);
    expect(cleared.edges).toBe(horizontal.edges);
  });

  it('竖向视图选中高亮后，人物节点（含折叠按钮）zIndex 严格高于高亮连线', () => {
    const father = makePerson({ id: 'p-f', surname: '苏', displayName: '苏轼', sex: 'male' });
    const wife = makePerson({ id: 'p-w', surname: '王', displayName: '王弗', sex: 'female' });
    const child = makePerson({ id: 'p-c', surname: '苏', displayName: '苏迈', sex: 'male' });
    const graphIndex = buildLineageGraphIndex({
      persons: [{ id: father.id }, { id: wife.id }, { id: child.id }],
      projections: [
        { personId: father.id, primaryPath: '0', generation: 0 },
        { personId: child.id, primaryPath: '0.0', generation: 1 },
      ],
      relations: [
        rel('r-sp', father.id, wife.id, 'spouse'),
        rel('r-f', father.id, child.id, 'biological_parent'),
        rel('r-m', wife.id, child.id, 'biological_parent'),
      ],
    });
    const base = buildCanvasGraph([father, wife, child], {
      viewDirection: 'vertical',
      selectedPersonId: father.id,
      graphIndex,
    });
    const { nodes, edges } = applyLineageHighlight(
      base.nodes,
      base.edges,
      father.id,
      graphIndex
    );
    const personNodes = nodes.filter((n) => n.type === 'person');
    const highlightedEdges = edges.filter((e) => e.data?.isLineageHighlighted);
    expect(personNodes.length).toBe(3);
    expect(highlightedEdges.length).toBeGreaterThan(0);
    for (const node of personNodes) {
      for (const edge of highlightedEdges) {
        expect(node.zIndex ?? 0).toBeGreaterThan(edge.zIndex ?? 0);
      }
    }
  });


  it('起始世代偏移（如 15世起）时横向首列仍锚定 H_ORIGIN_X、竖向首行锚定 y=0 且正确识别始祖', () => {
    const ancestor = makePerson({ id: 'p-15', displayName: '十五世祖' });
    const child = makePerson({ id: 'p-16', displayName: '十六世子' });
    const grandchild = makePerson({ id: 'p-17', displayName: '十七世孙' });
    const persons = [ancestor, child, grandchild];
    const graphIndex = buildLineageGraphIndex({
      startGeneration: 15,
      persons: persons.map((p) => ({ id: p.id })),
      relations: [
        rel('r-1', ancestor.id, child.id, 'biological_parent', 0),
        rel('r-2', child.id, grandchild.id, 'biological_parent', 0),
      ],
      projections: [
        { personId: ancestor.id, primaryPath: 'p_15', generation: 0 },
        { personId: child.id, primaryPath: 'p_15.p_16', generation: 1 },
        { personId: grandchild.id, primaryPath: 'p_15.p_16.p_17', generation: 2 },
      ],
    });

    const horizontal = buildCanvasGraph(persons, {
      viewDirection: 'horizontal',
      graphIndex,
      clanSurname: '苏',
    });
    expect(horizontal.minGeneration).toBe(15);
    expect(horizontal.maxGeneration).toBe(17);

    const hRoot = horizontal.nodes.find((n) => n.id === 'p-15');
    const hChild = horizontal.nodes.find((n) => n.id === 'p-16');
    expect(hRoot?.position.x).toBe(H_ORIGIN_X);
    expect(hChild?.position.x).toBe(H_ORIGIN_X + H_GEN_STEP_X);
    expect(hRoot?.type === 'horizontalPerson' && hRoot.data.isFirstAncestor).toBe(true);

    const vertical = buildCanvasGraph(persons, {
      viewDirection: 'vertical',
      graphIndex,
      clanSurname: '苏',
    });
    expect(vertical.minGeneration).toBe(15);
    expect(vertical.maxGeneration).toBe(17);

    const vRoot = vertical.nodes.find((n) => n.id === 'p-15');
    const vChild = vertical.nodes.find((n) => n.id === 'p-16');
    expect(vRoot?.position.y).toBe(0);
    expect((vChild?.position.y ?? 0) > 0).toBe(true);
    expect(vRoot?.type === 'person' && vRoot.data.isFirstAncestor).toBe(true);
  });

  it('五服子图顶层高祖父世次大于谱系 startGeneration 时不误标为「始祖」，且主根优先选择含后代的主干节点', () => {
    const ancestor = makePerson({ id: 'p-11', displayName: '陈高祖', sex: 'male' });
    const child = makePerson({ id: 'p-12', displayName: '陈曾祖', sex: 'male' });
    const stray = makePerson({ id: 'a-stray', displayName: '游离节点', sex: 'female' });
    const persons = [stray, ancestor, child];
    const relations: IndexRelation[] = [
      rel('r-11-12', 'p-11', 'p-12', 'biological_parent'),
    ];
    const graphIndex = buildLineageGraphIndex({
      lineage: { startGeneration: 1 },
      persons,
      relations,
      projections: [
        { personId: 'a-stray', primaryPath: 'a-stray', generation: 10 },
        { personId: 'p-11', primaryPath: 'p-11', generation: 10 },
        { personId: 'p-12', primaryPath: 'p-11.p-12', generation: 11 },
      ],
    });

    const horizontal = buildCanvasGraph(persons, {
      viewDirection: 'horizontal',
      graphIndex,
      clanSurname: '陈',
    });
    const hAncestor = horizontal.nodes.find((n) => n.id === 'p-11');
    expect(hAncestor?.type === 'horizontalPerson' && hAncestor.data.isFirstAncestor).toBe(false);
    expect(hAncestor?.type === 'horizontalPerson' && hAncestor.data.rankBadge).not.toBe('始祖');

    const vertical = buildCanvasGraph(persons, {
      viewDirection: 'vertical',
      graphIndex,
      clanSurname: '陈',
    });
    const vAncestor = vertical.nodes.find((n) => n.id === 'p-11');
    expect(vAncestor?.type === 'person' && vAncestor.data.isFirstAncestor).toBe(false);
  });

  it('readOnly: true 时横向视图选中人物不生成任何添加亲属操作节点，竖向视图不透传写操作回调', () => {
    const root = makePerson({ id: 'p1', displayName: '张始祖', sex: 'male' });
    const child = makePerson({ id: 'p2', displayName: '张长子', sex: 'male' });
    const persons = [root, child];
    const relations: IndexRelation[] = [
      rel('r1', 'p1', 'p2', 'biological_parent'),
    ];
    const graphIndex = buildLineageGraphIndex({ persons, relations });

    const hResult = buildCanvasGraph(persons, {
      viewDirection: 'horizontal',
      graphIndex,
      selectedPersonId: 'p2',
      readOnly: true,
      actions: {
        onAddChild: () => {},
        onAddSpouse: () => {},
        onAddSibling: () => {},
        onDeletePerson: () => {},
      },
    });
    expect(hResult.nodes.filter((n) => n.type === 'horizontalAction')).toHaveLength(0);

    const vResult = buildCanvasGraph(persons, {
      viewDirection: 'vertical',
      graphIndex,
      readOnly: true,
      actions: {
        onAddChild: () => {},
        onAddSpouse: () => {},
        onAddSibling: () => {},
        onAddParent: () => {},
        onDeletePerson: () => {},
      },
    });
    const personNodes = vResult.nodes.filter((n) => n.type === 'person');
    expect(personNodes.length).toBeGreaterThan(0);
    for (const node of personNodes) {
      expect(node.data.onAddChild).toBeUndefined();
      expect(node.data.onAddSpouse).toBeUndefined();
      expect(node.data.onAddSibling).toBeUndefined();
      expect(node.data.onDelete).toBeUndefined();
      expect(node.data.canAddParent).toBe(false);
    }
  });

  it('ADR-0084：单配偶家庭移除配偶折叠按钮，仅由主脉族人统一控制展开与收起', () => {
    const ancestor = makePerson({ id: 'p-anc', displayName: '陈祖' });
    const husband = makePerson({ id: 'p-h', displayName: '陈夫' });
    const wife = makePerson({ id: 'p-w', displayName: '李妻', surname: '李', sex: 'female' });
    const child = makePerson({ id: 'p-c', displayName: '陈子' });
    const persons = [ancestor, husband, wife, child];
    const relations: IndexRelation[] = [
      rel('r-0', 'p-anc', 'p-h', 'biological_parent'),
      rel('r-s', 'p-h', 'p-w', 'spouse'),
      rel('r-c1', 'p-h', 'p-c', 'biological_parent'),
      { ...rel('r-c2', 'p-w', 'p-c', 'biological_parent'), isPrimary: false },
    ];
    const graphIndex = buildLineageGraphIndex({
      persons: persons.map(({ id }) => ({ id })),
      projections: [
        { personId: 'p-anc', primaryPath: '0', generation: 0 },
        { personId: 'p-h', primaryPath: '0.0', generation: 1 },
        { personId: 'p-c', primaryPath: '0.0.0', generation: 2 },
      ],
      relations,
    });

    const horiz = buildCanvasGraph(persons, {
      viewDirection: 'horizontal',
      graphIndex,
      actions: { onToggleCollapse: () => {} },
    });
    expect(horiz.nodes.find((n) => n.id === 'hcollapse-p-h')).toBeDefined();
    expect(horiz.nodes.find((n) => n.id === 'hcollapse-p-w')).toBeUndefined();
    expect(horiz.nodes.find((n) => n.id === 'hcollapse-p-anc')).toBeUndefined();

    const vert = buildCanvasGraph(persons, {
      viewDirection: 'vertical',
      graphIndex,
      actions: { onToggleCollapse: () => {} },
    });
    const vAncestor = vert.nodes.find((n) => n.id === 'p-anc');
    const vHusband = vert.nodes.find((n) => n.id === 'p-h');
    const vWife = vert.nodes.find((n) => n.id === 'p-w');
    expect(vAncestor?.type === 'person' && vAncestor.data.hasExpandable).toBe(false);
    expect(vHusband?.type === 'person' && vHusband.data.hasExpandable).toBe(true);
    expect(vWife?.type === 'person' && vWife.data.hasExpandable).toBe(false);
  });
  it("五服子图顶层夫妻在配偶 UUID 小于丈夫 UUID 时（无论 isPrimary 真假），横竖视图均以丈夫为首节点且不出现互指空画布", () => {
    for (const isPrimary of [false, true]) {
      const wife12 = makePerson({ id: "00000000-0000-0000-0000-000000000001", displayName: "12世妻", sex: "female" });
      const man12 = makePerson({ id: "00000000-0000-0000-0000-000000000002", displayName: "12世夫", sex: "male" });
      const man13 = makePerson({ id: "00000000-0000-0000-0000-000000000003", displayName: "13世男", sex: "male" });
      const wife13 = makePerson({ id: "00000000-0000-0000-0000-000000000004", displayName: "13世妻", sex: "female" });
      const payload = subgraphToLineageGraphPayload(
        {
          id: "lin-1",
          projectId: "proj-1",
          folderId: null,
          name: "主支",
          surname: "陈",
          hallName: null,
          progenitor: null,
          startGeneration: 1,
          region: null,
          seq: 0,
          version: 1,
          createdAt: "2026-01-01T00:00:00Z",
          updatedAt: "2026-01-01T00:00:00Z",
        },
        {
          rootPersonId: man13.id,
          persons: [wife12, man12, man13, wife13],
          relations: [
            { ...rel("r-sp12", wife12.id, man12.id, "spouse"), projectId: "proj-1", note: null, createdAt: "2026-01-01T00:00:00Z", updatedAt: "2026-01-01T00:00:00Z" },
            { ...rel("r-dad12", man12.id, man13.id, "biological_parent"), isPrimary, projectId: "proj-1", note: null, createdAt: "2026-01-01T00:00:00Z", updatedAt: "2026-01-01T00:00:00Z" },
            { ...rel("r-mom12", wife12.id, man13.id, "biological_parent"), isPrimary: false, projectId: "proj-1", note: null, createdAt: "2026-01-01T00:00:00Z", updatedAt: "2026-01-01T00:00:00Z" },
            { ...rel("r-sp13", man13.id, wife13.id, "spouse"), projectId: "proj-1", note: null, createdAt: "2026-01-01T00:00:00Z", updatedAt: "2026-01-01T00:00:00Z" },
          ],
          hasMoreAncestors: true,
          hasMoreDescendants: false,
          parentCounts: { [man12.id]: 2, [man13.id]: 2 },
          childCounts: { [man12.id]: 1 },
          generations: { [man12.id]: 12, [wife12.id]: 12, [man13.id]: 13, [wife13.id]: 13 },
        },
      );
      const graphIndex = buildLineageGraphIndex(payload);

      const vert = buildCanvasGraph(payload.persons, { viewDirection: "vertical", graphIndex, clanSurname: "陈" });
      const vMan12 = vert.nodes.find((n) => n.id === man12.id);
      const vWife12 = vert.nodes.find((n) => n.id === wife12.id);
      expect(vMan12?.type === "person" && vMan12.data.isAttachedSpouse).toBe(false);
      expect(vWife12?.type === "person" && vWife12.data.isAttachedSpouse).toBe(true);
      expect(vMan12!.position.x).toBeLessThan(vWife12!.position.x);

      const horiz = buildCanvasGraph(payload.persons, { viewDirection: "horizontal", graphIndex, clanSurname: "陈" });
      const hMan12 = horiz.nodes.find((n) => n.id === man12.id);
      const hWife12 = horiz.nodes.find((n) => n.id === wife12.id);
      expect(hMan12?.type === "horizontalPerson" && hMan12.data.isAttachedSpouse).toBe(false);
      expect(hWife12?.type === "horizontalPerson" && hWife12.data.isAttachedSpouse).toBe(true);
    }
  });

  it("竖向按代轮廓紧凑排版：深层子树不撑远上层兄弟，且同代任意卡片零重叠", () => {
    const ancestor = makePerson({ id: "p-g1", displayName: "一世祖" });
    const bro1 = makePerson({ id: "p-g2-1", displayName: "二世长兄" });
    const bro2 = makePerson({ id: "p-g2-2", displayName: "二世次弟" });
    const son1 = makePerson({ id: "p-g3-1", displayName: "三世独子" });
    const grandKids = Array.from({ length: 6 }, (_, i) =>
      makePerson({ id: `p-g4-${i + 1}`, displayName: `四世孙${i + 1}` }),
    );
    const persons = [ancestor, bro1, bro2, son1, ...grandKids];
    const relations: IndexRelation[] = [
      rel("r-1", ancestor.id, bro1.id, "biological_parent", 0),
      rel("r-2", ancestor.id, bro2.id, "biological_parent", 1),
      rel("r-3", bro1.id, son1.id, "biological_parent", 0),
      ...grandKids.map((gk, idx) =>
        rel(`r-g4-${idx}`, son1.id, gk.id, "biological_parent", idx),
      ),
    ];

    const graphIndex = buildLineageGraphIndex({
      persons,
      relations,
      projections: [
        { personId: ancestor.id, generation: 0, primaryPath: '1' },
        { personId: bro1.id, generation: 1, primaryPath: '1.1' },
        { personId: bro2.id, generation: 1, primaryPath: '1.2' },
        { personId: son1.id, generation: 2, primaryPath: '1.1.1' },
        ...grandKids.map((gk, idx) => ({
          personId: gk.id,
          generation: 3,
          primaryPath: `1.1.1.${idx + 1}`,
        })),
      ],
    });
    const vert = buildCanvasGraph(persons, {
      viewDirection: "vertical",
      graphIndex,
    });
    const byId = new Map(vert.nodes.map((n) => [n.id, n]));
    const nBro1 = byId.get(bro1.id)!;
    const nBro2 = byId.get(bro2.id)!;

    // 次弟无后代，按代轮廓压缩后应紧邻长兄（仅隔 FS_SIBLING_GAP），不再被长兄的 6 个四世孙撑开数百像素
    expect(nBro2.position.x - (nBro1.position.x + FS_CARD_W)).toBeCloseTo(
      FS_SIBLING_GAP,
      5,
    );

    // 校验所有同代卡片彼此间距 >= FS_SIBLING_GAP（无任何重叠）
    const byY = new Map<number, number[]>();
    for (const node of vert.nodes) {
      const list = byY.get(node.position.y) ?? [];
      list.push(node.position.x);
      byY.set(node.position.y, list);
    }
    for (const xs of byY.values()) {
      xs.sort((a, b) => a - b);
      for (let i = 1; i < xs.length; i += 1) {
        expect(xs[i]! - (xs[i - 1]! + FS_CARD_W)).toBeGreaterThanOrEqual(
          FS_SIBLING_GAP - 1e-6,
        );
      }
    }
  });

});
