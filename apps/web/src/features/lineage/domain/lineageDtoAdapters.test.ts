import assert from 'node:assert/strict';
import { test } from 'vitest';
import {
  formatPersonGregorianLifespan,
  getPersonGeneration,
  getPersonGivenName,
} from '../utils/personDisplay';
import type { LineageGraphPayload, PersonDto } from '../api.ts';
import { buildLineageGraphIndex } from './lineageGraphIndex.ts';
import {
  directoryToTreeItems,
  mergePersonDetailIntoGraph,
  patchPersonAvatarInGraph,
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
  startGeneration: 1,
  region: null,
  seq: 0,
  version: 1,
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
};

function personDto(id: string, overrides: Partial<PersonDto> = {}): PersonDto {
  return {
    id,
    projectId: 'proj-1',
    lineageId: 'lin-1',
    displayName: id,
    sex: 'male',
    surname: null,
    birthYear: null,
    deathYear: null,
    isLiving: true,
    generationWord: null,
    relationTitle: null,
    biography: null,
    notes: null,
    avatarKey: null,
    avatarAssetId: null,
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

test('selectors derive given name and spouse generation from canonical PersonDto and graph index', () => {
  const graph: LineageGraphPayload = {
    lineage,
    persons: [
      personDto('p-root', { displayName: '陈旺', surname: '陈' }),
      personDto('p-spouse', { displayName: '林氏', sex: 'female', surname: '林' }),
      personDto('p-child', { displayName: '陈伯宣', surname: '陈' }),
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
  const child = graph.persons.find((p) => p.id === 'p-child');

  assert.equal(getPersonGeneration('p-spouse', graphIndex), 1);
  assert.equal(getPersonGeneration('p-child', graphIndex), 2);
  assert.equal(getPersonGivenName(child), '伯宣');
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

test('formatPersonGregorianLifespan formats birthYear/deathYear summary with age directly from PersonDto', () => {
  const p = personDto('p-lifespan', {
    displayName: '张无忌',
    surname: '张',
    isLiving: false,
    birthYear: 1920,
    deathYear: 1995,
  });
  assert.equal(p.birthYear, 1920);
  assert.equal(p.deathYear, 1995);
  assert.equal(formatPersonGregorianLifespan(p), '1920 - 1995 | 76');
});

test('patchPersonAvatarInGraph updates avatarKey/avatarAssetId immutably without incrementing version', () => {
  const graph: LineageGraphPayload = {
    lineage,
    persons: [
      personDto('p-1', { displayName: '陈旺', version: 4 }),
      personDto('p-2', { displayName: '陈兴', version: 2 }),
    ],
    relations: [],
    projections: [],
  };

  const patched = patchPersonAvatarInGraph(graph, 'p-1', {
    avatarKey: 'avatar-1.webp',
    avatarAssetId: '00000000-0000-7000-8000-000000000123',
  });
  assert.notEqual(patched, graph);
  assert.equal(patched.persons[0]?.avatarKey, 'avatar-1.webp');
  assert.equal(
    patched.persons[0]?.avatarAssetId,
    '00000000-0000-7000-8000-000000000123',
  );
  assert.equal(patched.persons[0]?.version, 4);
  assert.equal(patched.persons[1], graph.persons[1]);

  const noOp = patchPersonAvatarInGraph(patched, 'p-1', {
    avatarKey: 'avatar-1.webp',
    avatarAssetId: '00000000-0000-7000-8000-000000000123',
  });
  assert.equal(noOp, patched);

  const cleared = patchPersonAvatarInGraph(patched, 'p-1', {
    avatarKey: null,
    avatarAssetId: null,
  });
  assert.equal(cleared.persons[0]?.avatarKey, null);
  assert.equal(cleared.persons[0]?.avatarAssetId, null);
  assert.equal(cleared.persons[0]?.version, 4);
});

test('mergePersonDetailIntoGraph syncs shared couple events to hydrated spouses while preserving personal events and unhydrated spouses', () => {
  const graph: LineageGraphPayload = {
    lineage,
    persons: [
      personDto('p-husband', {
        displayName: '陈旺',
        events: [
          {
            id: 'ev-h-personal',
            projectId: 'proj-1',
            personId: 'p-husband',
            relationId: null,
            type: 'career',
            structuredDate: null,
            structuredPlace: null,
            description: '入仕',
            metadata: null,
            sortOrder: 0,
            createdAt: '2026-01-01T00:00:00Z',
            updatedAt: '2026-01-01T00:00:00Z',
          },
          {
            id: 'ev-marriage-old',
            projectId: 'proj-1',
            personId: 'p-husband',
            relationId: 'rel-spouse',
            type: 'marriage',
            structuredDate: null,
            structuredPlace: null,
            description: '旧婚约',
            metadata: null,
            sortOrder: 1,
            createdAt: '2026-01-01T00:00:00Z',
            updatedAt: '2026-01-01T00:00:00Z',
          },
        ],
      }),
      personDto('p-wife', { displayName: '林氏', sex: 'female' }),
      personDto('p-unhydrated-concubine', { displayName: '王氏', sex: 'female' }),
    ],
    relations: [
      {
        id: 'rel-spouse',
        projectId: 'proj-1',
        fromPersonId: 'p-husband',
        toPersonId: 'p-wife',
        kind: 'spouse',
        fromRoleLabel: '夫',
        toRoleLabel: '妻',
        sortOrder: 0,
        isPrimary: false,
        note: null,
        createdAt: '2026-01-01T00:00:00Z',
        updatedAt: '2026-01-01T00:00:00Z',
      },
      {
        id: 'rel-spouse-2',
        projectId: 'proj-1',
        fromPersonId: 'p-husband',
        toPersonId: 'p-unhydrated-concubine',
        kind: 'spouse',
        fromRoleLabel: '夫',
        toRoleLabel: '侧室',
        sortOrder: 1,
        isPrimary: false,
        note: null,
        createdAt: '2026-01-01T00:00:00Z',
        updatedAt: '2026-01-01T00:00:00Z',
      },
    ],
    projections: [],
  };

  const updatedWife = personDto('p-wife', {
    displayName: '林氏',
    sex: 'female',
    events: [
      {
        id: 'ev-marriage-new',
        projectId: 'proj-1',
        personId: 'p-wife',
        relationId: 'rel-spouse',
        type: 'marriage',
        structuredDate: null,
        structuredPlace: null,
        description: '更新婚事',
        metadata: null,
        sortOrder: 0,
        createdAt: '2026-01-01T00:00:00Z',
        updatedAt: '2026-01-01T00:00:00Z',
      },
    ],
  });

  const merged = mergePersonDetailIntoGraph(graph, updatedWife);
  const syncedHusband = merged.persons.find((p) => p.id === 'p-husband');
  const unhydrated = merged.persons.find((p) => p.id === 'p-unhydrated-concubine');

  assert.deepEqual(
    syncedHusband?.events?.map((ev) => ev.description),
    ['入仕', '更新婚事'],
  );
  assert.equal(unhydrated?.events, undefined);
});


test('getPersonGeneration shifts generations by lineage startGeneration', () => {
  const graphIndex = buildLineageGraphIndex({
    lineage: { ...lineage, startGeneration: 15 },
    persons: [
      personDto('p-root', { displayName: '陈旺', surname: '陈' }),
      personDto('p-spouse', { displayName: '李氏', sex: 'female' }),
      personDto('p-child', { displayName: '陈机', surname: '陈' }),
    ],
    relations: [
      {
        id: 'r-spouse',
        fromPersonId: 'p-root',
        toPersonId: 'p-spouse',
        kind: 'spouse',
        isPrimary: true,
        fromRoleLabel: '夫',
        toRoleLabel: '配',
        sortOrder: 0,
      },
      {
        id: 'r-child',
        fromPersonId: 'p-root',
        toPersonId: 'p-child',
        kind: 'biological_parent',
        isPrimary: true,
        fromRoleLabel: '父',
        toRoleLabel: '子',
        sortOrder: 0,
      },
    ],
    projections: [
      { personId: 'p-root', primaryPath: 'p_root', generation: 0 },
      { personId: 'p-spouse', primaryPath: 'p_spouse', generation: 0 },
      { personId: 'p-child', primaryPath: 'p_root.p_child', generation: 1 },
    ],
  });

  assert.equal(getPersonGeneration('p-root', graphIndex), 15);
  assert.equal(getPersonGeneration('p-spouse', graphIndex), 15);
  assert.equal(getPersonGeneration('p-child', graphIndex), 16);
});


test('subgraphToLineageGraphPayload uses authoritative server generations so getPersonGeneration returns real absolute generations', () => {
  const graph = subgraphToLineageGraphPayload(
    { ...lineage, startGeneration: 5 },
    {
      rootPersonId: 'p-self',
      persons: [
        personDto('p-ancestor', { displayName: '陈高祖' }),
        personDto('p-self', { displayName: '陈本人' }),
        personDto('p-spouse', { displayName: '林氏', sex: 'female' }),
      ],
      relations: [
        {
          id: 'r-parent',
          projectId: 'proj-1',
          fromPersonId: 'p-ancestor',
          toPersonId: 'p-self',
          kind: 'biological_parent',
          fromRoleLabel: null,
          toRoleLabel: null,
          sortOrder: 0,
          isPrimary: false,
          note: null,
          createdAt: '2026-01-01T00:00:00Z',
          updatedAt: '2026-01-01T00:00:00Z',
        },
        {
          id: 'r-spouse',
          projectId: 'proj-1',
          fromPersonId: 'p-self',
          toPersonId: 'p-spouse',
          kind: 'spouse',
          fromRoleLabel: null,
          toRoleLabel: null,
          sortOrder: 0,
          isPrimary: false,
          note: null,
          createdAt: '2026-01-01T00:00:00Z',
          updatedAt: '2026-01-01T00:00:00Z',
        },
      ],
      hasMoreAncestors: true,
      hasMoreDescendants: false,
      generations: {
        'p-ancestor': 14,
        'p-self': 15,
        'p-spouse': 15,
      },
    },
  );

  assert.equal(graph.projections.find((p) => p.personId === 'p-ancestor')?.generation, 9);
  assert.equal(graph.projections.find((p) => p.personId === 'p-self')?.generation, 10);
  assert.equal(graph.projections.find((p) => p.personId === 'p-spouse')?.generation, 10);

  const graphIndex = buildLineageGraphIndex(graph);
  assert.equal(getPersonGeneration('p-ancestor', graphIndex), 14);
  assert.equal(getPersonGeneration('p-self', graphIndex), 15);
  assert.equal(getPersonGeneration('p-spouse', graphIndex), 15);
});
