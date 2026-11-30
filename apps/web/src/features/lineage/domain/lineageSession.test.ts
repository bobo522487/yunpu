import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, test } from 'vitest';
import type {
  CreatePersonInput,
  CreateRelativeInput,
  UpdatePersonAggregateInput,
} from '@yunpu/shared';
import { ApiError, resetApiTransportForTests } from '../../../lib/api.ts';
import type {
  CreateRelativePayload,
  LineageDto,
  LineageGraphPayload,
  PersonAggregatePayload,
  PersonDto,
  PersonPagePayload,
  SubgraphPayload,
  SubgraphQueryOptions,
} from '../api.ts';
import {
  createLineageSession,
  httpLineageTransport,
  type LineageTransportPort,
} from './lineageSession.ts';

const UUID_PROJECT = '00000000-0000-4000-8000-000000000088';
const UUID_LINEAGE = '00000000-0000-4000-8000-000000000099';
const UUID_FATHER_UNKNOWN_SEX = '00000000-0000-4000-8000-000000000001';
const UUID_FATHER_NEW = '00000000-0000-4000-8000-000000000002';
const UUID_MOTHER = '00000000-0000-4000-8000-000000000003';
const UUID_CHILD = '00000000-0000-4000-8000-000000000004';
const UUID_EDGE_FATHER = '00000000-0000-4000-8000-000000000011';
const UUID_EDGE_MOTHER = '00000000-0000-4000-8000-000000000012';
const UUID_RELATION_EVENT = '00000000-0000-4000-8000-000000000013';
const UUID_NAME_ALIAS = '00000000-0000-4000-8000-000000000021';
const UUID_EVENT_1 = '00000000-0000-4000-8000-000000000031';

const TS = '2026-01-01T00:00:00Z';

const LINEAGE: LineageDto = {
  id: UUID_LINEAGE,
  projectId: UUID_PROJECT,
  folderId: null,
  name: '主世系',
  surname: '陈',
  hallName: null,
  progenitor: '陈始',
  region: null,
  seq: 0,
  version: 1,
  createdAt: TS,
  updatedAt: TS,
};

function makePerson(
  id: string,
  displayName: string,
  overrides: Partial<PersonDto> = {},
): PersonDto {
  return {
    id,
    projectId: UUID_PROJECT,
    lineageId: UUID_LINEAGE,
    displayName,
    sex: 'male',
    surname: '陈',
    givenName: displayName,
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
    version: 3,
    createdAt: TS,
    updatedAt: TS,
    ...overrides,
  };
}

function makeRichGraph(options: { hydratedChild?: boolean } = {}): LineageGraphPayload {
  const hydratedChild = options.hydratedChild ?? true;
  const child = makePerson(UUID_CHILD, '子', {
    ...(hydratedChild
      ? {
          names: [
            {
              id: UUID_NAME_ALIAS,
              projectId: UUID_PROJECT,
              personId: UUID_CHILD,
              kind: 'courtesy',
              value: '旧字',
              surname: null,
              romanizedSurname: null,
              romanizedName: null,
              romanizedSuffix: null,
              label: '字',
              isPrimary: false,
              createdAt: TS,
              updatedAt: TS,
            },
          ],
          events: [
            {
              id: UUID_EVENT_1,
              projectId: UUID_PROJECT,
              personId: UUID_CHILD,
              relationId: null,
              metadata: null,
              type: 'career',
              structuredDate: null,
              structuredPlace: null,
              description: '旧事',
              sortOrder: 0,
              createdAt: TS,
              updatedAt: TS,
            },
          ],
        }
      : {}),
  });

  return {
    lineage: LINEAGE,
    persons: [
      makePerson(UUID_FATHER_UNKNOWN_SEX, '父甲', {
        sex: 'unknown',
        relationTitle: '始祖',
      }),
      makePerson(UUID_FATHER_NEW, '父乙', { sex: 'male' }),
      makePerson(UUID_MOTHER, '林母', { sex: 'female' }),
      child,
    ],
    relations: [
      {
        id: UUID_EDGE_FATHER,
        projectId: UUID_PROJECT,
        fromPersonId: UUID_FATHER_UNKNOWN_SEX,
        toPersonId: UUID_CHILD,
        kind: 'biological_parent',
        fromRoleLabel: null,
        toRoleLabel: '生子',
        sortOrder: 0,
        isPrimary: false,
        note: null,
        createdAt: TS,
        updatedAt: TS,
      },
      {
        id: UUID_EDGE_MOTHER,
        projectId: UUID_PROJECT,
        fromPersonId: UUID_MOTHER,
        toPersonId: UUID_CHILD,
        kind: 'biological_parent',
        fromRoleLabel: null,
        toRoleLabel: '生子',
        sortOrder: 0,
        isPrimary: false,
        note: null,
        createdAt: TS,
        updatedAt: TS,
      },
    ],
    projections: [
      { personId: UUID_FATHER_UNKNOWN_SEX, primaryPath: 'a', generation: 0 },
      { personId: UUID_CHILD, primaryPath: 'a.c', generation: 1 },
    ],
  };
}

interface RecordedCall {
  op: string;
  args: unknown[];
}

function createInMemoryTransport(seed: {
  graph: LineageGraphPayload;
  probeNextCursor?: string | null;
  probePersons?: PersonDto[];
  subgraph?: SubgraphPayload;
  personDetails?: Record<string, PersonDto>;
  onUpdateAggregate?: (
    projectId: string,
    personId: string,
    payload: UpdatePersonAggregateInput,
  ) => Promise<PersonAggregatePayload>;
}): { transport: LineageTransportPort; calls: RecordedCall[] } {
  const calls: RecordedCall[] = [];
  const transport: LineageTransportPort = {
    async fetchPersonsPage(projectId, options): Promise<PersonPagePayload> {
      calls.push({ op: 'fetchPersonsPage', args: [projectId, options] });
      return {
        persons: seed.probePersons ?? seed.graph.persons,
        nextCursor: seed.probeNextCursor ?? null,
      };
    },
    async fetchGraph(projectId, lineageId): Promise<LineageGraphPayload> {
      calls.push({ op: 'fetchGraph', args: [projectId, lineageId] });
      return seed.graph;
    },
    async fetchSubgraph(
      projectId,
      options: SubgraphQueryOptions,
    ): Promise<SubgraphPayload> {
      calls.push({ op: 'fetchSubgraph', args: [projectId, options] });
      if (!seed.subgraph) {
        throw new Error('Unexpected fetchSubgraph call');
      }
      return seed.subgraph;
    },
    async fetchPersonDetail(projectId, personId) {
      calls.push({ op: 'fetchPersonDetail', args: [projectId, personId] });
      const person =
        seed.personDetails?.[personId] ??
        seed.graph.persons.find((p) => p.id === personId);
      if (!person) throw new Error(`Person not found: ${personId}`);
      return { person };
    },
    async createPerson(projectId, payload: CreatePersonInput) {
      calls.push({ op: 'createPerson', args: [projectId, payload] });
      return {
        person: makePerson('new-person-id', payload.displayName, {
          sex: payload.sex ?? 'male',
          surname: payload.surname ?? null,
          givenName: payload.givenName ?? null,
        }),
      };
    },
    async updatePersonAggregate(
      projectId,
      personId,
      payload: UpdatePersonAggregateInput,
    ): Promise<PersonAggregatePayload> {
      calls.push({
        op: 'updatePersonAggregate',
        args: [projectId, personId, payload],
      });
      if (seed.onUpdateAggregate) {
        return seed.onUpdateAggregate(projectId, personId, payload);
      }
      const existing = seed.graph.persons.find((p) => p.id === personId)!;
      return { person: existing, relations: [], projection: null };
    },
    async createRelative(
      projectId,
      payload: CreateRelativeInput,
    ): Promise<CreateRelativePayload> {
      calls.push({ op: 'createRelative', args: [projectId, payload] });
      return {
        person: makePerson('new-relative-id', payload.person.displayName),
        companionPerson: payload.companion
          ? makePerson('new-companion-id', payload.companion.person.displayName)
          : null,
        relations: [],
        anchorEvents: [],
      };
    },
    async deletePerson(projectId, personId) {
      calls.push({ op: 'deletePerson', args: [projectId, personId] });
    },
  };
  return { transport, calls };
}

describe('LineageSession — canvas loading & windowing', () => {
  test('loads full /graph when lineage size is within threshold and builds graphIndex once', async () => {
    const graph = makeRichGraph();
    const { transport, calls } = createInMemoryTransport({ graph });
    const session = createLineageSession({
      projectId: UUID_PROJECT,
      lineage: LINEAGE,
      clanSurname: '陈',
      transport,
      threshold: 10,
    });

    const snapshot = await session.loadCanvas();

    assert.equal(snapshot.mode, 'graph');
    assert.equal(snapshot.subgraphMeta, null);
    assert.equal(snapshot.persons.length, 4);
    assert.equal(snapshot.graphIndex.personById.has(UUID_FATHER_UNKNOWN_SEX), true);
    assert.deepEqual(
      calls.map((c) => c.op),
      ['fetchPersonsPage', 'fetchGraph'],
    );
  });

  test('switches to /subgraph centered on progenitor when probe returns nextCursor and supports window expansion', async () => {
    const graph = makeRichGraph();
    const { transport, calls } = createInMemoryTransport({
      graph,
      probeNextCursor: 'cursor-1',
      subgraph: {
        rootPersonId: UUID_FATHER_UNKNOWN_SEX,
        persons: graph.persons.slice(0, 2),
        relations: [],
        hasMoreAncestors: true,
        hasMoreDescendants: true,
      },
    });
    const session = createLineageSession({
      projectId: UUID_PROJECT,
      lineage: LINEAGE,
      clanSurname: '陈',
      transport,
      threshold: 2,
    });

    const initial = await session.loadCanvas();
    assert.equal(initial.mode, 'subgraph');
    assert.equal(initial.subgraphMeta?.rootPersonId, UUID_FATHER_UNKNOWN_SEX);
    assert.equal(initial.subgraphMeta?.hasMoreAncestors, true);
    assert.deepEqual(
      calls.map((c) => c.op),
      ['fetchPersonsPage', 'fetchSubgraph'],
    );

    await session.recenterWindow(UUID_FATHER_NEW);
    await session.expandAncestors();
    await session.expandDescendants();
    await session.expandLimit();

    const subgraphCalls = calls
      .filter((c) => c.op === 'fetchSubgraph')
      .map((c) => c.args[1] as SubgraphQueryOptions);
    assert.equal(subgraphCalls[1]?.rootPersonId, UUID_FATHER_NEW);
    assert.equal(subgraphCalls[2]?.upDepth, 4);
    assert.equal(subgraphCalls[3]?.downDepth, 6);
    assert.equal(subgraphCalls[4]?.limit, 500);
  });
});

describe('LineageSession — hydration, updates & conflict recovery', () => {
  test('hydrates unhydrated person before diffing alias/event updates and sends one aggregate patch', async () => {
    const slimGraph = makeRichGraph({ hydratedChild: false });
    const hydratedChild = makeRichGraph({ hydratedChild: true }).persons[3]!;
    const { transport, calls } = createInMemoryTransport({
      graph: slimGraph,
      personDetails: { [UUID_CHILD]: hydratedChild },
    });
    const session = createLineageSession({
      projectId: UUID_PROJECT,
      lineage: LINEAGE,
      clanSurname: '陈',
      transport,
    });
    await session.loadCanvas();

    const ok = await session.updatePerson(UUID_CHILD, {
      name: '新子',
      aliasItems: [{ id: 'alias-new', type: '号', name: '青峰' }],
      events: [
        {
          id: UUID_EVENT_1,
          type: 'marriage',
          description: '婚事',
          relationId: UUID_EDGE_MOTHER,
        },
        {
          id: 'new-event-id',
          type: 'marriage',
          description: '再婚',
          relationId: UUID_RELATION_EVENT,
        },
      ],
    });

    assert.equal(ok, true);
    assert.equal(
      calls.some((c) => c.op === 'fetchPersonDetail' && c.args[1] === UUID_CHILD),
      true,
    );
    const aggCall = calls.find((c) => c.op === 'updatePersonAggregate');
    assert.ok(aggCall);
    assert.deepEqual(aggCall.args[2], {
      version: 3,
      person: { displayName: '陈新子', givenName: '新子' },
      names: {
        create: [{ kind: 'art', value: '青峰', label: '号' }],
        deleteIds: [UUID_NAME_ALIAS],
      },
      events: {
        update: [
          {
            id: UUID_EVENT_1,
            type: 'marriage',
            structuredDate: null,
            structuredPlace: null,
            description: '婚事',
            sortOrder: 0,
            relationId: UUID_EDGE_MOTHER,
          },
        ],
        create: [
          {
            type: 'marriage',
            structuredDate: null,
            structuredPlace: null,
            description: '再婚',
            relationId: UUID_RELATION_EVENT,
            sortOrder: 1,
          },
        ],
      },
    });
  });

  test('captures VERSION_CONFLICT error state and clears it on clearError', async () => {
    const graph = makeRichGraph();
    const { transport } = createInMemoryTransport({
      graph,
      onUpdateAggregate: async () => {
        throw new ApiError('数据已被他人修改', 'VERSION_CONFLICT', 409);
      },
    });
    const session = createLineageSession({
      projectId: UUID_PROJECT,
      lineage: LINEAGE,
      clanSurname: '陈',
      transport,
    });
    await session.loadCanvas();

    const ok = await session.updatePerson(UUID_CHILD, { biography: '新传记' });

    assert.equal(ok, false);
    assert.equal(session.getSnapshot().isVersionConflict, true);
    assert.equal(session.getSnapshot().mutationError, '数据已被他人修改');

    session.clearError();
    assert.equal(session.getSnapshot().isVersionConflict, false);
    assert.equal(session.getSnapshot().mutationError, null);
  });
});

describe('LineageSession — reparent, addRelative (ADR-0035) & direct CRUD', () => {
  test('reparentPerson diffs parent edges by ID and removes edge when nextParentId is null', async () => {
    const graph = makeRichGraph();
    const { transport, calls } = createInMemoryTransport({ graph });
    const session = createLineageSession({
      projectId: UUID_PROJECT,
      lineage: LINEAGE,
      clanSurname: '陈',
      transport,
    });
    await session.loadCanvas();

    await session.reparentPerson(
      UUID_CHILD,
      UUID_FATHER_NEW,
      '养子',
      UUID_FATHER_UNKNOWN_SEX,
    );
    await session.reparentPerson(
      UUID_CHILD,
      null,
      undefined,
      UUID_FATHER_UNKNOWN_SEX,
    );

    const aggCalls = calls.filter((c) => c.op === 'updatePersonAggregate');
    assert.equal(aggCalls.length, 2);
    assert.deepEqual(aggCalls[0]?.args[2], {
      version: 3,
      relations: {
        create: [
          {
            fromPersonId: UUID_FATHER_NEW,
            toPersonId: UUID_CHILD,
            kind: 'adoptive_parent',
            toRoleLabel: '养子',
          },
        ],
        deleteIds: [UUID_EDGE_FATHER],
      },
    });
    assert.deepEqual(aggCalls[1]?.args[2], {
      version: 3,
      relations: { deleteIds: [UUID_EDGE_FATHER] },
    });
  });

  test('addRelative for spouse writes a single marriage event without duplicate anchorEvents (ADR-0035 §3)', async () => {
    const graph = makeRichGraph();
    const { transport, calls } = createInMemoryTransport({ graph });
    const session = createLineageSession({
      projectId: UUID_PROJECT,
      lineage: LINEAGE,
      clanSurname: '陈',
      transport,
    });
    await session.loadCanvas();
    const father = session
      .getSnapshot()
      .persons.find((p) => p.id === UUID_FATHER_NEW)!;

    const result = await session.addRelative(
      { relation: 'spouse', targetPerson: father },
      {
        surname: '林',
        name: '氏',
        gender: 'female',
        status: 'living',
        marriageDate: {
          schemaVersion: 1,
          kind: 'date',
          calendar: 'gregorian',
          qualifier: 'exact',
          parts: { year: 1990 },
          precision: 'year',
        },
      },
    );

    assert.equal(result?.selectId, 'new-relative-id');
    const relCall = calls.find((c) => c.op === 'createRelative');
    assert.ok(relCall);
    const body = relCall.args[1] as CreateRelativeInput;
    assert.equal(body.events?.length, 1);
    assert.equal(body.events?.[0]?.type, 'marriage');
    assert.equal(body.anchorEvents, undefined);
  });

  test('addRelative for child with auto-created mother sends companion payload', async () => {
    const graph = makeRichGraph();
    const { transport, calls } = createInMemoryTransport({ graph });
    const session = createLineageSession({
      projectId: UUID_PROJECT,
      lineage: LINEAGE,
      clanSurname: '陈',
      transport,
    });
    await session.loadCanvas();
    const father = session
      .getSnapshot()
      .persons.find((p) => p.id === UUID_FATHER_NEW)!;

    const result = await session.addRelative(
      { relation: 'child', targetPerson: father },
      {
        surname: '陈',
        name: '季常',
        gender: 'male',
        status: 'living',
        shouldAutoCreateMother: true,
        motherName: '王氏',
      },
    );

    assert.equal(result?.selectId, 'new-relative-id');
    const relCall = calls.find((c) => c.op === 'createRelative');
    assert.ok(relCall);
    const body = relCall.args[1] as CreateRelativeInput;
    assert.equal(body.anchorPersonId, UUID_FATHER_NEW);
    assert.ok(body.companion);
  });

  test('addPersonDirectly and deletePerson invoke transport port', async () => {
    const graph = makeRichGraph();
    const { transport, calls } = createInMemoryTransport({ graph });
    const session = createLineageSession({
      projectId: UUID_PROJECT,
      lineage: LINEAGE,
      clanSurname: '陈',
      transport,
    });
    await session.loadCanvas();

    const created = await session.addPersonDirectly({ name: '新族人' });
    const deleted = await session.deletePerson(UUID_CHILD);

    assert.equal(created?.id, 'new-person-id');
    assert.equal(deleted, true);
    assert.equal(calls.some((c) => c.op === 'createPerson'), true);
    assert.equal(calls.some((c) => c.op === 'deletePerson'), true);
  });
});

describe('httpLineageTransport — HTTP adapter seam', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    resetApiTransportForTests();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    resetApiTransportForTests();
  });

  test('routes updatePersonAggregate to PUT /api/v1/projects/:projectId/persons/:personId/aggregate', async () => {
    const captured: Array<{ url: string; method: string }> = [];
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      captured.push({ url: String(input), method: init?.method ?? 'GET' });
      return new Response(
        JSON.stringify({
          ok: true,
          data: { person: makePerson(UUID_CHILD, '子'), relations: [], projection: null },
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    }) as typeof fetch;

    await httpLineageTransport.updatePersonAggregate(UUID_PROJECT, UUID_CHILD, {
      version: 3,
      person: { biography: '测试' },
    });

    assert.deepEqual(captured, [
      {
        url: `/api/v1/projects/${UUID_PROJECT}/persons/${UUID_CHILD}/aggregate`,
        method: 'PUT',
      },
    ]);
  });
});

describe('LineageSession — refresh, hydrateSelectedPerson & full HTTP adapter seam', () => {
  test('refresh clears VERSION_CONFLICT and reloads canvas while notifying subscribers', async () => {
    const graph = makeRichGraph();
    const { transport, calls } = createInMemoryTransport({
      graph,
      onUpdateAggregate: async () => {
        throw new ApiError('数据已被他人修改', 'VERSION_CONFLICT', 409);
      },
    });
    const session = createLineageSession({
      projectId: UUID_PROJECT,
      lineage: LINEAGE,
      clanSurname: '陈',
      transport,
    });
    let notifications = 0;
    const unsubscribe = session.subscribe(() => {
      notifications += 1;
    });

    await session.loadCanvas();
    await session.updatePerson(UUID_CHILD, { biography: '冲突写入' });
    assert.equal(session.getSnapshot().isVersionConflict, true);

    await session.refresh();
    unsubscribe();

    assert.equal(session.getSnapshot().isVersionConflict, false);
    assert.equal(session.getSnapshot().mutationError, null);
    assert.equal(calls.filter((c) => c.op === 'fetchGraph').length, 2);
    assert.ok(notifications >= 3);
  });

  test('hydrateSelectedPerson merges detail into active graph without recreating session', async () => {
    const slimGraph = makeRichGraph({ hydratedChild: false });
    const hydratedChild = makeRichGraph({ hydratedChild: true }).persons[3]!;
    const { transport } = createInMemoryTransport({
      graph: slimGraph,
      personDetails: { [UUID_CHILD]: hydratedChild },
    });
    const session = createLineageSession({
      projectId: UUID_PROJECT,
      lineage: LINEAGE,
      clanSurname: '陈',
      transport,
    });
    await session.loadCanvas();
    assert.equal(
      session.getSnapshot().graph?.persons.find((p) => p.id === UUID_CHILD)?.events,
      undefined,
    );

    await session.hydrateSelectedPerson(UUID_CHILD);

    const updated = session
      .getSnapshot()
      .graph?.persons.find((p) => p.id === UUID_CHILD);
    assert.equal(updated?.events?.length, 1);
    assert.equal(session.getSnapshot().isDetailFetching, false);
  });

  test('httpLineageTransport routes all 8 operations to expected REST endpoints', async () => {
    const originalFetch = globalThis.fetch;
    resetApiTransportForTests();
    const captured: Array<{ url: string; method: string }> = [];
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      captured.push({ url: String(input), method: init?.method ?? 'GET' });
      return new Response(JSON.stringify({ ok: true, data: {} }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }) as typeof fetch;

    try {
      await httpLineageTransport.fetchPersonsPage(UUID_PROJECT, {
        lineageId: UUID_LINEAGE,
        limit: 50,
      });
      await httpLineageTransport.fetchGraph(UUID_PROJECT, UUID_LINEAGE);
      await httpLineageTransport.fetchSubgraph(UUID_PROJECT, {
        rootPersonId: UUID_CHILD,
        upDepth: 2,
        downDepth: 4,
        limit: 100,
      });
      await httpLineageTransport.fetchPersonDetail(UUID_PROJECT, UUID_CHILD);
      await httpLineageTransport.createPerson(UUID_PROJECT, {
        lineageId: UUID_LINEAGE,
        displayName: '陈新',
        sex: 'male',
        isLiving: true,
      });
      await httpLineageTransport.createRelative(UUID_PROJECT, {
        anchorPersonId: UUID_FATHER_NEW,
        person: {
          lineageId: UUID_LINEAGE,
          displayName: '陈嗣',
          sex: 'male',
          isLiving: true,
        },
        relations: [{ direction: 'other_to_new', kind: 'biological_parent' }],
      });
      await httpLineageTransport.deletePerson(UUID_PROJECT, UUID_CHILD);
    } finally {
      globalThis.fetch = originalFetch;
      resetApiTransportForTests();
    }

    assert.deepEqual(captured, [
      {
        url: `/api/v1/projects/${UUID_PROJECT}/persons?lineageId=${UUID_LINEAGE}&limit=50`,
        method: 'GET',
      },
      {
        url: `/api/v1/projects/${UUID_PROJECT}/lineages/${UUID_LINEAGE}/graph`,
        method: 'GET',
      },
      {
        url: `/api/v1/projects/${UUID_PROJECT}/subgraph?rootPersonId=${UUID_CHILD}&upDepth=2&downDepth=4&limit=100`,
        method: 'GET',
      },
      {
        url: `/api/v1/projects/${UUID_PROJECT}/persons/${UUID_CHILD}`,
        method: 'GET',
      },
      {
        url: `/api/v1/projects/${UUID_PROJECT}/persons`,
        method: 'POST',
      },
      {
        url: `/api/v1/projects/${UUID_PROJECT}/relatives`,
        method: 'POST',
      },
      {
        url: `/api/v1/projects/${UUID_PROJECT}/persons/${UUID_CHILD}`,
        method: 'DELETE',
      },
    ]);
  });
});
