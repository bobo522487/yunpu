import { describe, expect, it, vi } from 'vitest';
import {
  buildLineageGraphIndex,
  type IndexRelation,
} from '../../domain/lineageGraphIndex';
import type { PersonRecord } from '../../types';
import {
  applyLineageHighlight,
  buildCanvasGraph,
  computeCanvasSignature,
  FS_SPOUSE_STEP_X,
  H_CARD_H,
  H_COLLAPSE_OFFSET_X,
  H_COLLAPSE_SIZE,
  H_TRUNK_OFFSET_X,
  H_GEN_STEP_X,
  H_ORIGIN_X,
  H_ROW_STEP_Y,
  H_SPOUSE_INDENT_X,
  H_SPOUSE_ROW_STEP_Y,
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

  it('横向视图：按世代对齐世系标尺、配偶居中缩进于父母与子女标尺之间、同代子女竖向排列', () => {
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
    expect(byId.get('p-w1')?.position.x).toBe(H_ORIGIN_X + H_SPOUSE_INDENT_X);
    expect(byId.get('p-w1')!.position.y).toBeGreaterThan(byId.get('p-1')!.position.y);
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

  it('横向视图：多配偶居中缩进分行、折叠隐藏后代且孤立配偶不丢失', () => {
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
    expect(spouseAction.position.x).toBe(H_ORIGIN_X + H_SPOUSE_INDENT_X);
    expect(expanded.edges.find((e) => e.target === spouseAction.id)?.source).toBe('p-1');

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
    const root = makePerson({ id: 'p-root', name: '始祖', generation: 1 });
    const elder = makePerson({ id: 'p-elder', name: '长子', generation: 2 });
    const younger = makePerson({ id: 'p-younger', name: '次子', generation: 2 });
    const grand = makePerson({ id: 'p-grand', name: '长孙', generation: 3 });
    const greatGrand = makePerson({ id: 'p-great', name: '曾孙', generation: 4 });
    const persons = [root, elder, younger, grand, greatGrand];
    const graphIndex = buildLineageGraphIndex({
      persons: persons.map(({ id }) => ({ id })),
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
    const elderNode = expById.get('p-elder')!;
    expect(expById.has('hcollapse-p-root')).toBe(false);
    const elderCollapse = expById.get('hcollapse-p-elder')!;
    expect(elderCollapse.type).toBe('horizontalCollapse');
    expect(elderCollapse.style?.pointerEvents).toBe('all');
    // 折叠图标中心统一距各自卡片左缘固定 24px（与丈夫、妻子完全等距）
    expect(elderCollapse.position.x + H_COLLAPSE_SIZE / 2).toBe(
      elderNode.position.x + H_COLLAPSE_OFFSET_X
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

  it('横向视图：夫妻紧凑对齐（48px 水平缩进 + 4px 竖向间距）、丈夫与妻子折叠图标等距、世代步距紧凑', () => {
    const root = makePerson({ id: 'p-root', name: '始祖', generation: 1 });
    const husband = makePerson({ id: 'p-h', name: '次子', generation: 2 });
    const wife = makePerson({ id: 'p-w', name: '李氏', gender: 'female', generation: 2 });
    const child = makePerson({ id: 'p-c', name: '孙儿', generation: 3 });
    const persons = [root, husband, wife, child];
    const graphIndex = buildLineageGraphIndex({
      persons: persons.map((p) => ({ id: p.id })),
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
    const hCollapse = byId.get(`hcollapse-${husband.id}`)!;
    const wCollapse = byId.get(`hcollapse-${wife.id}`)!;

    // 世代步距收紧为 180px，上方「X世」列宽同步缩小
    expect(H_GEN_STEP_X).toBe(180);
    // 妻子紧贴丈夫右下方：水平缩进 48px、竖向行距 48px（4px 净距）
    expect(wNode.position.x - hNode.position.x).toBe(H_SPOUSE_INDENT_X);
    expect(H_SPOUSE_INDENT_X).toBe(48);
    expect(wNode.position.y - hNode.position.y).toBe(H_SPOUSE_ROW_STEP_Y);
    // 折叠图标距离丈夫与妻子卡片左缘完全等距
    const distHusband = hNode.position.x - (hCollapse.position.x + H_COLLAPSE_SIZE / 2);
    const distWife = wNode.position.x - (wCollapse.position.x + H_COLLAPSE_SIZE / 2);
    expect(distHusband).toBe(Math.abs(H_COLLAPSE_OFFSET_X));
    expect(distWife).toBe(distHusband);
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

  it('双视图多配偶拓扑：父亲分别直连各配偶，各配偶连出各自所出子女，生母不详子女直接由父亲连出', () => {
    const father = makePerson({ id: 'p-f', name: '父亲', generation: 1 });
    const wife1 = makePerson({
      id: 'p-w1',
      name: '元配',
      surname: '张',
      gender: 'female',
      generation: 1,
      biographyOrder: 1,
    });
    const wife2 = makePerson({
      id: 'p-w2',
      name: '继室',
      surname: '李',
      gender: 'female',
      generation: 1,
      biographyOrder: 2,
    });
    const childA = makePerson({ id: 'p-a', name: '长子', generation: 2, siblingOrder: 1 });
    const childB = makePerson({ id: 'p-b', name: '次子', generation: 2, siblingOrder: 2 });
    const childC = makePerson({ id: 'p-c', name: '三子', generation: 2, siblingOrder: 3 });
    const childUnknown = makePerson({ id: 'p-u', name: '四子', generation: 2, siblingOrder: 4 });

    const persons = [father, wife1, wife2, childA, childB, childC, childUnknown];
    const nonPrimaryRel = (id: string, from: string, to: string): IndexRelation => ({
      ...rel(id, from, to, 'biological_parent', 0),
      isPrimary: false,
    });

    const graphIndex = buildLineageGraphIndex({
      persons: persons.map(({ id }) => ({ id })),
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

    // 展开态下，父亲与有子女的配偶均在卡片自身携带统一折叠属性与徽标计数（与横向图 100% 一致）
    expect(vFather.type === 'person' && vFather.data.hasExpandable).toBe(true);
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
      collapsedFatherNode?.type === 'person' && collapsedFatherNode.data.isCollapsed
    ).toBe(true);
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
    expect(vertical.nodes.some((n) => n.type === 'union')).toBe(false);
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

    // 2. 横向视图断言：父亲在 Gen1 标尺、配偶居中在 H_SPOUSE_INDENT_X、所有子女仍在 Gen2 标尺
    const horizontal = buildCanvasGraph(persons, {
      viewDirection: 'horizontal',
      graphIndex,
    });
    const hById = new Map(horizontal.nodes.map((n) => [n.id, n]));
    expect(hById.get(father.id)?.position.x).toBe(H_ORIGIN_X);
    expect(hById.get(wife1.id)?.position.x).toBe(H_ORIGIN_X + H_SPOUSE_INDENT_X);
    expect(hById.get(wife2.id)?.position.x).toBe(H_ORIGIN_X + H_SPOUSE_INDENT_X);
    for (const kid of [childA, childB, childC, childUnknown]) {
      expect(hById.get(kid.id)?.position.x).toBe(H_ORIGIN_X + H_GEN_STEP_X);
    }
    expect(
      horizontal.edges.some((e) => e.source === father.id && e.target === wife1.id)
    ).toBe(true);
    expect(
      horizontal.edges.some((e) => e.source === father.id && e.target === wife2.id)
    ).toBe(true);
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

    // 配偶前自带折叠按钮，且可单独折叠某位配偶名下的子女而不影响其他配偶
    const w1Collapse = hById.get('hcollapse-p-w1');
    const w2Collapse = hById.get('hcollapse-p-w2');
    expect(w1Collapse?.type).toBe('horizontalCollapse');
    expect(w2Collapse?.type).toBe('horizontalCollapse');
    expect(w1Collapse!.position.x + H_COLLAPSE_SIZE / 2).toBe(
      H_ORIGIN_X + H_TRUNK_OFFSET_X
    );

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
    const root = makePerson({ id: 'p-root', name: '始祖', generation: 1 });
    const elder = makePerson({ id: 'p-elder', name: '长子', generation: 2 });
    const elderWife = makePerson({
      id: 'p-ew',
      name: '长媳',
      surname: '李',
      gender: 'female',
      generation: 2,
    });
    const younger = makePerson({ id: 'p-younger', name: '次子', generation: 2 });
    const grand = makePerson({ id: 'p-grand', name: '长孙', generation: 3 });
    const persons = [root, elder, elderWife, younger, grand];
    const graphIndex = buildLineageGraphIndex({
      persons: persons.map(({ id }) => ({ id })),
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
    const father = makePerson({ id: 'p-f', surname: '苏', name: '轼', generation: 1 });
    const wife = makePerson({ id: 'p-w', surname: '王', name: '弗', gender: 'female', generation: 1 });
    const child = makePerson({ id: 'p-c', surname: '苏', name: '迈', generation: 2 });
    const graphIndex = buildLineageGraphIndex({
      persons: [{ id: father.id }, { id: wife.id }, { id: child.id }],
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
});
