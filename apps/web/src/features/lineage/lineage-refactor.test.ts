import assert from 'node:assert/strict';
import { test } from 'vitest';
import {
  buildCanvasGraph,
  computeCanvasSignature,
  patchCanvasNodes,
} from './canvas/utils/canvasLayoutEngine.ts';
import {
  buildLineageGraphIndex,
  type IndexRelation,
  type LineageGraphIndex,
} from './domain/lineageGraphIndex.ts';
import type { PersonRecord } from './types.ts';
import { extractGregorianYear, extractYearDisplay } from './utils/dateRange.ts';
import { createLineageReadModel } from './domain/lineageReadModel.ts';

function makeSampleFamily(): {
  family: PersonRecord[];
  relations: IndexRelation[];
  graphIndex: LineageGraphIndex;
} {
  const family: PersonRecord[] = [
    {
      id: 'p-root',
      branchId: 'branch-1',
      name: '刘邦',
      surname: '刘',
      gender: 'male',
      generation: 1,
      status: 'deceased',
    },
    {
      id: 'p-spouse-1',
      branchId: 'branch-1',
      name: '吕雉',
      surname: '吕',
      gender: 'female',
      generation: 1,
      status: 'deceased',
      siblingOrder: 1,
    },
    {
      id: 'p-spouse-2',
      branchId: 'branch-1',
      name: '戚氏',
      surname: '戚',
      gender: 'female',
      generation: 1,
      status: 'deceased',
      siblingOrder: 2,
    },
    {
      id: 'p-child-1',
      branchId: 'branch-1',
      name: '刘盈',
      surname: '刘',
      gender: 'male',
      generation: 2,
      status: 'deceased',
      siblingOrder: 1,
    },
    {
      id: 'p-child-2',
      branchId: 'branch-1',
      name: '刘如意',
      surname: '刘',
      gender: 'male',
      generation: 2,
      status: 'deceased',
      siblingOrder: 2,
    },
    {
      id: 'p-grandchild-1',
      branchId: 'branch-1',
      name: '刘恭',
      surname: '刘',
      gender: 'male',
      generation: 3,
      status: 'deceased',
      siblingOrder: 1,
    },
  ];

  const relations: IndexRelation[] = [
      {
        id: 'rel-root-w1',
        fromPersonId: 'p-root',
        toPersonId: 'p-spouse-1',
        kind: 'spouse',
        isPrimary: false,
        fromRoleLabel: '夫',
        toRoleLabel: '原配',
        sortOrder: 0,
      },
      {
        id: 'rel-root-w2',
        fromPersonId: 'p-root',
        toPersonId: 'p-spouse-2',
        kind: 'spouse',
        isPrimary: false,
        fromRoleLabel: '夫',
        toRoleLabel: '继室',
        sortOrder: 1,
      },
      {
        id: 'rel-root-c1',
        fromPersonId: 'p-root',
        toPersonId: 'p-child-1',
        kind: 'biological_parent',
        isPrimary: true,
        fromRoleLabel: '父',
        toRoleLabel: '子',
        sortOrder: 0,
      },
      {
        id: 'rel-w1-c1',
        fromPersonId: 'p-spouse-1',
        toPersonId: 'p-child-1',
        kind: 'biological_parent',
        isPrimary: false,
        fromRoleLabel: '母',
        toRoleLabel: '子',
        sortOrder: 0,
      },
      {
        id: 'rel-root-c2',
        fromPersonId: 'p-root',
        toPersonId: 'p-child-2',
        kind: 'biological_parent',
        isPrimary: true,
        fromRoleLabel: '父',
        toRoleLabel: '子',
        sortOrder: 1,
      },
      {
        id: 'rel-w2-c2',
        fromPersonId: 'p-spouse-2',
        toPersonId: 'p-child-2',
        kind: 'biological_parent',
        isPrimary: false,
        fromRoleLabel: '母',
        toRoleLabel: '子',
        sortOrder: 0,
      },
      {
        id: 'rel-c1-gc1',
        fromPersonId: 'p-child-1',
        toPersonId: 'p-grandchild-1',
        kind: 'biological_parent',
        isPrimary: true,
        fromRoleLabel: '父',
        toRoleLabel: '子',
        sortOrder: 0,
      },
  ];

  const graphIndex = buildLineageGraphIndex({
    persons: family.map(({ id }) => ({ id })),
    relations,
  });

  return { family, relations, graphIndex };
}

test('buildLineageGraphIndex exposes O(1) bidirectional indices without legacy cache', () => {
  const { family, relations, graphIndex } = makeSampleFamily();
  const secondIndex = buildLineageGraphIndex({
    persons: family.map(({ id }) => ({ id })),
    relations,
  });

  // Same input produces the same structural view; no WeakMap identity cache is required.
  assert.equal(graphIndex.personById.size, secondIndex.personById.size);
  assert.deepEqual(
    Array.from(graphIndex.childrenByParent.keys()).sort(),
    Array.from(secondIndex.childrenByParent.keys()).sort()
  );

  // Children indexed by both parent edges
  assert.deepEqual(
    createLineageReadModel(family, graphIndex).getChildren('p-root').map((c) => c.id),
    ['p-child-1', 'p-child-2']
  );
  assert.deepEqual(
    createLineageReadModel(family, graphIndex).getChildren('p-spouse-2').map((c) => c.id),
    ['p-child-2']
  );
  assert.deepEqual(
    createLineageReadModel(family, graphIndex).getSpouses('p-root').map((s) => s.id),
    ['p-spouse-1', 'p-spouse-2']
  );

  // Descendant exclusion covers self + descendants recursively
  const excluded = createLineageReadModel(family, graphIndex).getDescendantExclusionSet('p-child-1');
  assert.ok(excluded.has('p-child-1'));
  assert.ok(excluded.has('p-grandchild-1'));
  assert.equal(excluded.has('p-child-2'), false);

  assert.equal(createLineageReadModel(family, graphIndex).getRankLabel(family[3].id), '长子');
  assert.equal(createLineageReadModel(family, graphIndex).getRankLabel(family[4].id), '次子');
});

test('computeTopologySignature ignores display/selection edits while patchFlowNodesAttributes preserves custom ELK coordinates', () => {
  const { family, relations, graphIndex } = makeSampleFamily();
  const collapsed = new Set<string>();

  const sigBefore = computeCanvasSignature(family, { viewDirection: 'vertical', collapsedNodeIds: collapsed, clanSurname: '刘', graphIndex: graphIndex });

  // Build graph and assign custom ELK-like coordinates
  const graph = buildCanvasGraph(family, {
    viewDirection: 'vertical',
    selectedPersonId: null,
    openMenuPersonId: null,
    clanSurname: '刘',
    collapsedNodeIds: collapsed,
    graphIndex,
  });
  const elkMovedNodes = graph.nodes.map((node, idx) => ({
    ...node,
    position: { x: 900 + idx * 50, y: 400 + idx * 25 },
  }));

  // Non-structural edit: rename person + change biography
  const renamedFamily = family.map((p) =>
    p.id === 'p-child-1' ? { ...p, name: '刘盈（孝惠帝）', biography: '西汉第二位皇帝' } : p
  );
  const renamedIndex = buildLineageGraphIndex({
    persons: renamedFamily.map(({ id }) => ({ id })),
    relations,
  });
  const sigAfterRename = computeCanvasSignature(renamedFamily, { viewDirection: 'vertical', collapsedNodeIds: collapsed, clanSurname: '刘', graphIndex: renamedIndex
   });
  assert.equal(sigAfterRename, sigBefore);

  const patched = patchCanvasNodes(elkMovedNodes, {
    persons: renamedFamily,
    graphIndex: renamedIndex,
    selectedPersonId: 'p-child-1',
    openMenuPersonId: 'p-child-1',
    clanSurname: '刘',
  });

  const childNode = patched.find((n) => n.id === 'p-child-1');
  assert.ok(childNode && childNode.type === 'person');
  const origIdx = elkMovedNodes.findIndex((n) => n.id === 'p-child-1');
  assert.deepEqual(childNode.position, {
    x: 900 + origIdx * 50,
    y: 400 + origIdx * 25,
  });
  assert.equal(childNode.data.person.name, '刘盈（孝惠帝）');
  assert.equal(childNode.data.isSelected, true);
  assert.equal(childNode.data.isAddMenuOpen, true);
  assert.equal(childNode.zIndex, 1000);

  // Structural edit: collapse a subtree -> topology signature changes
  const nextCollapsed = new Set<string>(['p-child-1']);
  assert.notEqual(
    computeCanvasSignature(family, { viewDirection: 'vertical', collapsedNodeIds: nextCollapsed, clanSurname: '刘', graphIndex: graphIndex }),
    sigBefore
  );
});

test('unified dateRange helpers preserve BCE/CE gregorian year extraction', () => {
  const bceDate = {
    schemaVersion: 1 as const,
    kind: 'date' as const,
    calendar: 'gregorian' as const,
    qualifier: 'exact' as const,
    precision: 'year' as const,
    parts: { year: -256 },
  };
  assert.equal(extractGregorianYear(bceDate), -256);
  assert.equal(extractYearDisplay(bceDate), '-256');
});
