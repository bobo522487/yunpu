import { describe, expect, it } from 'vitest';
import type { PersonDto } from '../../lineage/api';
import {
  buildLineageGraphIndex,
  type IndexRelation,
} from '../../lineage/domain/lineageGraphIndex';
import type { CatalogLineageNode } from '../types';
import { buildCanonicalLineageGraph } from './canonicalLineageGraph';

function makePerson(
  id: string,
  givenName: string,
  opts: {
    sex?: 'male' | 'female' | 'other' | 'unknown';
    birthYear?: number;
    generation?: number;
  } = {},
): PersonDto {
  const events: PersonDto['events'] = [];
  if (opts.birthYear !== undefined) {
    events.push({
      id: `evt-birth-${id}`,
      projectId: 'proj-1',
      personId: id,
      relationId: null,
      type: 'birth',
      subType: null,
      structuredDate: {
        schemaVersion: 1,
        kind: 'date',
        qualifier: 'exact',
        precision: 'year',
        calendar: 'gregorian',
        parts: { year: opts.birthYear },
      },
      structuredPlace: null,
      description: null,
      sortOrder: 0,
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
    } as unknown as NonNullable<PersonDto['events']>[number]);
  }
  return {
    id,
    projectId: 'proj-1',
    lineageId: 'lin-1',
    surname: '张',
    givenName,
    displayName: `张${givenName}`,
    sex: opts.sex ?? 'male',
    isLiving: false,
    privacy: 'family',
    biography: null,
    biographySource: null,
    avatarKey: null,
    version: 1,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
    names: [],
    events,
    ...(opts.generation !== undefined ? { generation: opts.generation } : {}),
  } as unknown as PersonDto;
}

function makeRel(
  id: string,
  fromPersonId: string,
  toPersonId: string,
  opts: {
    kind?: IndexRelation['kind'];
    isPrimary?: boolean;
    toRoleLabel?: string | null;
    sortOrder?: number;
  } = {},
): IndexRelation {
  return {
    id,
    fromPersonId,
    toPersonId,
    kind: opts.kind ?? 'biological_parent',
    isPrimary: opts.isPrimary ?? true,
    fromRoleLabel: '父',
    toRoleLabel: opts.toRoleLabel ?? null,
    sortOrder: opts.sortOrder ?? 0,
  };
}

const NODE: CatalogLineageNode = {
  id: 'node-1',
  nodeType: 'lineage',
  totalTitle: '清河张氏世系',
  eyebrowTitle: '清河张氏',
  chartId: 'lin-1',
  chartName: '主世系',
  startMemberId: 'root',
  startMemberName: '始祖',
  descendantScope: 'all',
  indexConfig: { enabled: true, inToc: true, tocTitle: '世系目录' },
  diaoxianConfig: { enabled: true, inToc: true, tocTitle: '世系图' },
  shixiConfig: { enabled: true, inToc: true, tocTitle: '世系表' },
};

describe('canonicalLineageGraph (ADR-0182)', () => {
  it('excludes terminal daughters under male_only_in_chart while keeping matrilineal (入赘) daughters and register refs', () => {
    const persons = [
      makePerson('root', '始祖', { birthYear: 1900 }),
      makePerson('s1', '长子', { birthYear: 1920 }),
      makePerson('d1', '长女', { sex: 'female', birthYear: 1922 }),
      makePerson('d2', '赘女', { sex: 'female', birthYear: 1924 }),
      makePerson('d2-son', '赘外孙', { birthYear: 1950 }),
    ];
    const relations = [
      makeRel('r1', 'root', 's1'),
      makeRel('r2', 'root', 'd1'),
      makeRel('r3', 'root', 'd2'),
      makeRel('r4', 'd2', 'd2-son', { toRoleLabel: '赘子' }),
    ];
    const graphIndex = buildLineageGraphIndex({ persons, relations });

    const allGraph = buildCanonicalLineageGraph({
      allPersons: persons,
      node: NODE,
      graphIndex,
      chartMemberScope: 'all_members',
    });
    expect(allGraph.chartNodes.map((n) => n.id)).toContain('d1');
    expect(allGraph.chartNodes.map((n) => n.id)).toContain('d2');
    expect(allGraph.chartNodes.map((n) => n.id)).toContain('d2-son');

    const maleGraph = buildCanonicalLineageGraph({
      allPersons: persons,
      node: NODE,
      graphIndex,
      chartMemberScope: 'male_only_in_chart',
    });
    expect(maleGraph.chartNodes.map((n) => n.id)).not.toContain('d1');
    expect(maleGraph.chartNodes.map((n) => n.id)).toContain('s1');
    expect(maleGraph.chartNodes.map((n) => n.id)).toContain('d2');
    expect(maleGraph.chartNodes.map((n) => n.id)).toContain('d2-son');
    // 父世系表子女列表仍完整保留长女 d1
    const rootKids = maleGraph.childrenRefsByParentId.get('root') ?? [];
    expect(rootKids.map((c) => c.id)).toContain('d1');
  });

  it('emits terminal adopted_out and dual_heir ref nodes and preserves养子/继子 kinshipNote', () => {
    const persons = [
      makePerson('root', '始祖', { birthYear: 1900 }),
      makePerson('b1', '长房', { birthYear: 1920 }),
      makePerson('b2', '二房', { birthYear: 1922 }),
      makePerson('child-out', '过继子', { birthYear: 1945 }),
      makePerson('child-dual', '兼祧子', { birthYear: 1947 }),
      makePerson('child-adopt', '异姓养子', { birthYear: 1949 }),
    ];
    const relations = [
      makeRel('r1', 'root', 'b1'),
      makeRel('r2', 'root', 'b2'),
      // child-out 生父 b1 (出嗣), 嗣父 b2 (主)
      makeRel('r3', 'b1', 'child-out', {
        kind: 'biological_parent',
        isPrimary: false,
        toRoleLabel: '出嗣',
      }),
      makeRel('r4', 'b2', 'child-out', {
        kind: 'adoptive_parent',
        isPrimary: true,
        toRoleLabel: '承嗣',
      }),
      // child-dual 主父 b1, 次承嗣 b2 (兼祧)
      makeRel('r5', 'b1', 'child-dual', {
        kind: 'biological_parent',
        isPrimary: true,
      }),
      makeRel('r6', 'b2', 'child-dual', {
        kind: 'ritual_heir',
        isPrimary: false,
        toRoleLabel: '兼祧',
      }),
      // child-adopt 养子
      makeRel('r7', 'b1', 'child-adopt', {
        kind: 'adoptive_parent',
        isPrimary: true,
        toRoleLabel: '养子',
      }),
    ];
    const graphIndex = buildLineageGraphIndex({ persons, relations });

    const graph = buildCanonicalLineageGraph({
      allPersons: persons,
      node: NODE,
      graphIndex,
    });

    const outRef = graph.chartNodes.find((n) => n.isAdoptedOutRef);
    expect(outRef).toBeDefined();
    expect(outRef?.fatherId).toBe('b1');
    expect(outRef?.targetPersonId).toBe('child-out');
    expect(outRef?.kinshipNote).toContain('出嗣');
    expect(graph.refTargetByNodeId.get(outRef!.id)).toBe('child-out');

    const dualRef = graph.chartNodes.find((n) => n.isDualHeirRef);
    expect(dualRef).toBeDefined();
    expect(dualRef?.fatherId).toBe('b2');
    expect(dualRef?.targetPersonId).toBe('child-dual');
    expect(dualRef?.kinshipNote).toBe('兼祧');
    expect(graph.refTargetByNodeId.get(dualRef!.id)).toBe('child-dual');

    const adoptNode = graph.chartNodes.find((n) => n.id === 'child-adopt');
    expect(adoptNode?.kinshipNote).toBe('养子');
  });

  it('inserts missing placeholder (失考) nodes across generation gaps and propagates generationWord', () => {
    const persons = [
      makePerson('root', '始祖', { birthYear: 1800 }),
      makePerson('g3', '三世孙', { birthYear: 1860 }),
    ];
    const relations = [makeRel('r1', 'root', 'g3')];
    const graphIndex = buildLineageGraphIndex({
      persons,
      relations,
      projections: [
        { personId: 'root', generation: 0, primaryPath: 'root' },
        { personId: 'g3', generation: 2, primaryPath: 'root.g3' },
      ],
    });
    const words = new Map([
      [1, '德'],
      [2, '明'],
      [3, '振'],
    ]);

    const graph = buildCanonicalLineageGraph({
      allPersons: persons,
      node: NODE,
      graphIndex,
      generationWordsByGen: words,
    });

    const gapNode = graph.chartNodes.find((n) => n.isMissingPlaceholder);
    expect(gapNode).toBeDefined();
    expect(gapNode?.name).toBe('失考');
    expect(gapNode?.generation).toBe(2);
    expect(gapNode?.fatherId).toBe('root');
    expect(gapNode?.generationWord).toBe('明');

    const g3Node = graph.chartNodes.find((n) => n.id === 'g3');
    expect(g3Node?.fatherId).toBe(gapNode?.id);
    expect(g3Node?.generationWord).toBe('振');
  });
});
