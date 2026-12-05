import assert from 'node:assert/strict';
import { test } from 'vitest';
import { formatPersonGregorianLifespan } from '../utils/personDisplay';
import type { LineageGraphPayload } from '../api.ts';
import { buildLineageGraphIndex } from './lineageGraphIndex.ts';
import {
  directoryToTreeItems,
  mergePersonDetailIntoGraph,
  personDtosToRecords,
  subgraphToLineageGraphPayload,
} from './lineageDtoAdapters.ts';

const folder = {
  id: 'folder-1',
  projectId: 'proj-1',
  kind: 'lineage' as const,
  name: '总世系与支系',
  seq: 1,
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
};

const lineage = {
  id: 'lin-1',
  projectId: 'proj-1',
  folderId: null,
  name: '义门陈氏总世系',
  surname: '陈',
  hallName: null,
  progenitor: '陈旺',
  region: null,
  seq: 0,
  version: 1,
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
};

function personDto(id: string, overrides: Record<string, unknown> = {}) {
  return {
    id,
    projectId: 'proj-1',
    lineageId: 'lin-1',
    displayName: id,
    sex: 'male' as const,
    surname: null,
    givenName: null,
    romanizedSurname: null,
    romanizedName: null,
    romanizedSuffix: null,
    birthYear: null,
    deathYear: null,
    isLiving: true,
    birthInfo: null,
    deathInfo: null,
    generationWord: null,
    relationTitle: null,
    siblingOrder: null,
    biography: null,
    notes: null,
    avatarKey: null,
    version: 1,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
    ...overrides,
  };
}

test('directoryToTreeItems constructs flat 1-level folders and root lineages sorted by seq', () => {
  const items = directoryToTreeItems(
    [folder],
    [
      lineage,
      {
        ...lineage,
        id: 'lin-child',
        folderId: 'folder-1',
        name: '支系世系',
        seq: 0,
        createdAt: '2026-01-02T00:00:00Z',
      },
    ],
    { 'folder-1': true },
  );

  assert.equal(items.length, 2);
  assert.equal(items[0]?.id, 'lin-1');
  assert.equal(items[0]?.type, 'chart');
  assert.equal(items[1]?.id, 'folder-1');
  assert.equal(items[1]?.type, 'folder');
  assert.equal(items[1]?.collapsed, true);
  assert.equal(items[1]?.children.length, 1);
  assert.equal(items[1]?.children[0]?.id, 'lin-child');
});

test('personDtosToRecords maps display data and attaches spouse generation from the graph index', () => {
  const graph: LineageGraphPayload = {
    lineage,
    persons: [
      personDto('p-root', { displayName: '陈旺', surname: '陈', givenName: '旺' }),
      personDto('p-spouse', { displayName: '林氏', sex: 'female', surname: '林' }),
      personDto('p-child', { displayName: '陈伯宣', givenName: '伯宣' }),
    ],
    relations: [
      {
        id: 'r-spouse',
        projectId: 'proj-1',
        fromPersonId: 'p-spouse',
        toPersonId: 'p-root',
        kind: 'spouse',
        fromRoleLabel: '元配',
        toRoleLabel: '夫',
        sortOrder: 0,
        isPrimary: false,
        note: null,
        createdAt: '2026-01-01T00:00:00Z',
        updatedAt: '2026-01-01T00:00:00Z',
      },
      {
        id: 'r-parent',
        projectId: 'proj-1',
        fromPersonId: 'p-root',
        toPersonId: 'p-child',
        kind: 'biological_parent',
        fromRoleLabel: null,
        toRoleLabel: null,
        sortOrder: 0,
        isPrimary: false,
        note: null,
        createdAt: '2026-01-01T00:00:00Z',
        updatedAt: '2026-01-01T00:00:00Z',
      },
    ],
    projections: [
      { personId: 'p-root', primaryPath: 'r0', generation: 0 },
      { personId: 'p-child', primaryPath: 'r0.c0', generation: 1 },
    ],
  };

  const graphIndex = buildLineageGraphIndex(graph);
  const persons = personDtosToRecords(
    'proj-1',
    graph.persons,
    graph.projections,
    graphIndex,
  );
  const spouse = persons.find((p) => p.id === 'p-spouse');
  const child = persons.find((p) => p.id === 'p-child');

  assert.equal(spouse?.generation, 1);
  assert.equal(child?.generation, 2);
  assert.equal(child?.name, '伯宣');
  assert.deepEqual(Object.keys(spouse ?? {}).filter((key) =>
    ['fatherId', 'motherId', 'spouseOfId', 'relationType'].includes(key),
  ), []);
});

test('subgraphToLineageGraphPayload computes relative generations and merge is immutable', () => {
  const graph = subgraphToLineageGraphPayload(lineage, {
    rootPersonId: 'p-child',
    persons: [personDto('p-root'), personDto('p-child')],
    relations: [
      {
        id: 'r-parent',
        projectId: 'proj-1',
        fromPersonId: 'p-root',
        toPersonId: 'p-child',
        kind: 'biological_parent',
        fromRoleLabel: null,
        toRoleLabel: null,
        sortOrder: 0,
        isPrimary: false,
        note: null,
        createdAt: '2026-01-01T00:00:00Z',
        updatedAt: '2026-01-01T00:00:00Z',
      },
    ],
    hasMoreAncestors: false,
    hasMoreDescendants: false,
  });

  assert.equal(graph.projections.find((p) => p.personId === 'p-root')?.generation, 0);
  assert.equal(graph.projections.find((p) => p.personId === 'p-child')?.generation, 1);

  const detail = personDto('p-child', { displayName: '陈伯宣' });
  const merged = mergePersonDetailIntoGraph(graph, detail);
  assert.notEqual(merged, graph);
  assert.equal(merged.persons[1]?.displayName, '陈伯宣');
  assert.equal(graph.persons[1]?.displayName, 'p-child');
});

test('personDtosToRecords preserves birthYear/deathYear summary for initial card lifespan display', () => {
  const records = personDtosToRecords('proj-1', [
    personDto('p-lifespan', {
      displayName: '张无忌',
      surname: '张',
      givenName: '无忌',
      isLiving: false,
      birthYear: 1920,
      deathYear: 1995,
      birthInfo: null,
      deathInfo: null,
    }),
  ]);
  assert.equal(records[0]?.birthYear, 1920);
  assert.equal(records[0]?.deathYear, 1995);
  assert.equal(records[0]?.birth, undefined);
  assert.equal(formatPersonGregorianLifespan(records[0]!), '1920 - 1995 | 75');
});
