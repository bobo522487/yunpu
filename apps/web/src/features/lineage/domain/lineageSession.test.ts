import type {
  CreatePersonInput,
  CreateRelativeInput,
  UpdatePersonAggregateInput,
} from '@yunpu/shared'
import assert from 'node:assert/strict'
import { afterEach, beforeEach, describe, test } from 'vitest'
import { ApiError, resetApiTransportForTests } from '../../../lib/api.ts'
import type {
  CreateRelativePayload,
  LineageDto,
  LineageGraphPayload,
  PersonAggregatePayload,
  PersonDto,
} from '../api.ts'
import {
  createLineageSession,
  httpLineageTransport,
  type LineageTransportPort,
} from './lineageSession.ts'

const UUID_PROJECT = '00000000-0000-4000-8000-000000000088'
const UUID_LINEAGE = '00000000-0000-4000-8000-000000000099'
const UUID_FATHER_UNKNOWN_SEX = '00000000-0000-4000-8000-000000000001'
const UUID_FATHER_NEW = '00000000-0000-4000-8000-000000000002'
const UUID_MOTHER = '00000000-0000-4000-8000-000000000003'
const UUID_CHILD = '00000000-0000-4000-8000-000000000004'
const UUID_EDGE_FATHER = '00000000-0000-4000-8000-000000000011'
const UUID_EDGE_MOTHER = '00000000-0000-4000-8000-000000000012'
const UUID_RELATION_EVENT = '00000000-0000-4000-8000-000000000013'
const UUID_NAME_ALIAS = '00000000-0000-4000-8000-000000000021'
const UUID_EVENT_1 = '00000000-0000-4000-8000-000000000031'

const TS = '2026-01-01T00:00:00Z'

const LINEAGE: LineageDto = {
  id: UUID_LINEAGE,
  projectId: UUID_PROJECT,
  folderId: null,
  name: '主世系',
  surname: '陈',
  hallName: null,
  progenitor: '陈始',
  startGeneration: 1,
  region: null,
  seq: 0,
  version: 1,
  createdAt: TS,
  updatedAt: TS,
}

function makePerson(
  id: string,
  displayName: string,
  overrides: Partial<PersonDto> = {}
): PersonDto {
  return {
    id,
    projectId: UUID_PROJECT,
    lineageId: UUID_LINEAGE,
    displayName,
    sex: 'male',
    surname: '陈',
    birthYear: null,
    deathYear: null,
    isLiving: true,
    generationWord: null,
    relationTitle: null,
    biography: null,
    notes: null,
    avatarKey: null,
    avatarAssetId: null,
    version: 3,
    createdAt: TS,
    updatedAt: TS,
    ...overrides,
  }
}

function makeRichGraph(
  options: { hydratedChild?: boolean } = {}
): LineageGraphPayload {
  const hydratedChild = options.hydratedChild ?? true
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
  })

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
  }
}

interface RecordedCall {
  op: string
  args: unknown[]
}

function createInMemoryTransport(seed: {
  graph: LineageGraphPayload
  personDetails?: Record<string, PersonDto>
  onUpdateAggregate?: (
    projectId: string,
    personId: string,
    payload: UpdatePersonAggregateInput
  ) => Promise<PersonAggregatePayload>
}): { transport: LineageTransportPort; calls: RecordedCall[] } {
  const calls: RecordedCall[] = []
  const transport: LineageTransportPort = {
    async fetchGraph(projectId, lineageId): Promise<LineageGraphPayload> {
      calls.push({ op: 'fetchGraph', args: [projectId, lineageId] })
      return seed.graph
    },
    async fetchPersonDetail(projectId, personId) {
      calls.push({ op: 'fetchPersonDetail', args: [projectId, personId] })
      const person =
        seed.personDetails?.[personId] ??
        seed.graph.persons.find((p) => p.id === personId)
      if (!person) throw new Error(`Person not found: ${personId}`)
      return { person }
    },
    async createPerson(projectId, payload: CreatePersonInput) {
      calls.push({ op: 'createPerson', args: [projectId, payload] })
      return {
        person: makePerson('new-person-id', payload.displayName, {
          sex: payload.sex ?? 'male',
          surname: payload.surname ?? null,
        }),
      }
    },
    async updatePersonAggregate(
      projectId,
      personId,
      payload: UpdatePersonAggregateInput
    ): Promise<PersonAggregatePayload> {
      calls.push({
        op: 'updatePersonAggregate',
        args: [projectId, personId, payload],
      })
      if (seed.onUpdateAggregate) {
        return seed.onUpdateAggregate(projectId, personId, payload)
      }
      const existing = seed.graph.persons.find((p) => p.id === personId)!
      return { person: existing, relations: [], projection: null }
    },
    async createRelative(
      projectId,
      payload: CreateRelativeInput
    ): Promise<CreateRelativePayload> {
      calls.push({ op: 'createRelative', args: [projectId, payload] })
      return {
        person: makePerson('new-relative-id', payload.person.displayName),
        companionPerson: payload.companion
          ? makePerson('new-companion-id', payload.companion.person.displayName)
          : null,
        relations: [],
        anchorEvents: [],
      }
    },
    async deletePerson(projectId, personId) {
      calls.push({ op: 'deletePerson', args: [projectId, personId] })
    },
  }
  return { transport, calls }
}

describe('LineageSession — single full-graph loading & local search (ADR-0084)', () => {
  test('loads full lineage directly via /graph and builds graphIndex once', async () => {
    const graph = makeRichGraph()
    const { transport, calls } = createInMemoryTransport({ graph })
    const session = createLineageSession({
      projectId: UUID_PROJECT,
      lineage: LINEAGE,
      clanSurname: '陈',
      transport,
    })

    const snapshot = await session.loadCanvas()

    assert.equal(snapshot.persons.length, 4)
    assert.equal(
      snapshot.graphIndex.personById.has(UUID_FATHER_UNKNOWN_SEX),
      true
    )
    assert.deepEqual(
      calls.map((c) => c.op),
      ['fetchGraph']
    )
    assert.deepEqual(calls[0]?.args, [UUID_PROJECT, UUID_LINEAGE])
  })

  test('searchLineagePersons filters loaded persons locally without network calls', async () => {
    const graph = makeRichGraph()
    const { transport, calls } = createInMemoryTransport({ graph })
    const session = createLineageSession({
      projectId: UUID_PROJECT,
      lineage: LINEAGE,
      clanSurname: '陈',
      transport,
    })

    await session.loadCanvas()
    const callsBeforeSearch = calls.length

    const results = session.searchLineagePersons('旧字')
    assert.equal(results.length, 1)
    assert.equal(results[0]?.id, UUID_CHILD)
    const motherResults = session.searchLineagePersons('林母')
    assert.equal(motherResults.length, 1)
    assert.equal(motherResults[0]?.id, UUID_MOTHER)
    assert.equal(calls.length, callsBeforeSearch)
    assert.deepEqual(session.searchLineagePersons('   '), [])
  })
})

describe('LineageSession — explicit aggregate updates, portrait decoupling & conflict recovery', () => {
  test('updatePersonAggregate forwards explicit names/events intent without fetching detail or sending legacy scalars', async () => {
    const graph = makeRichGraph({ hydratedChild: false })
    const { transport, calls } = createInMemoryTransport({ graph })
    const session = createLineageSession({
      projectId: UUID_PROJECT,
      lineage: LINEAGE,
      clanSurname: '陈',
      transport,
    })
    await session.loadCanvas()

    const ok = await session.updatePersonAggregate(UUID_CHILD, {
      person: { surname: '陈' },
      names: {
        create: [
          {
            kind: 'former',
            value: '青峰',
            label: '曾用名',
            isPrimary: false,
          },
        ],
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
    })

    assert.equal(ok, true)
    assert.equal(
      calls.some((c) => c.op === 'fetchPersonDetail'),
      false
    )
    const aggCall = calls.find((c) => c.op === 'updatePersonAggregate')
    assert.ok(aggCall)
    assert.deepEqual(aggCall.args[2], {
      version: 3,
      person: { surname: '陈' },
      names: {
        create: [
          {
            kind: 'former',
            value: '青峰',
            label: '曾用名',
            isPrimary: false,
          },
        ],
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
    })
  })

  test('patchPersonAvatar updates avatarKey and avatarAssetId locally without bumping version or reloading /graph (ADR-0041 §4)', async () => {
    const graph = makeRichGraph()
    const { transport, calls } = createInMemoryTransport({ graph })
    const session = createLineageSession({
      projectId: UUID_PROJECT,
      lineage: LINEAGE,
      clanSurname: '陈',
      transport,
    })
    await session.loadCanvas()
    const callsBefore = calls.length

    session.patchPersonAvatar(UUID_CHILD, {
      avatarKey: 'portrait-new.webp',
      avatarAssetId: '00000000-0000-4000-8000-000000000777',
    })

    const child = session.getSnapshot().persons.find((p) => p.id === UUID_CHILD)
    assert.equal(child?.avatarKey, 'portrait-new.webp')
    assert.equal(child?.avatarAssetId, '00000000-0000-4000-8000-000000000777')
    assert.equal(child?.version, 3)
    assert.equal(calls.length, callsBefore)
  })

  test('选中人物非拓扑更新（事件/传记/别名）直接局部同步当前人物与已水合配偶，0 次 /graph 重载且 0 次重复详情拉取', async () => {
    const graph = makeRichGraph()
    const makeEventDto = (
      id: string,
      type: NonNullable<PersonDto['events']>[number]['type'],
      description: string | null,
      sortOrder: number,
      relationId: string | null = null
    ): NonNullable<PersonDto['events']>[number] => ({
      id,
      projectId: UUID_PROJECT,
      personId: UUID_CHILD,
      relationId,
      type,
      structuredDate: null,
      structuredPlace: null,
      description,
      sortOrder,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    })

    graph.relations.push({
      id: UUID_RELATION_EVENT,
      projectId: UUID_PROJECT,
      fromPersonId: UUID_CHILD,
      toPersonId: UUID_FATHER_NEW,
      kind: 'spouse',
      fromRoleLabel: '夫',
      toRoleLabel: '妻',
      sortOrder: 0,
      isPrimary: false,
      note: null,
      createdAt: TS,
      updatedAt: TS,
    })
    graph.persons = graph.persons.map((p) =>
      p.id === UUID_FATHER_NEW
        ? {
            ...p,
            events: [
              makeEventDto(
                'ev-old-couple',
                'marriage',
                '旧婚期',
                0,
                UUID_RELATION_EVENT
              ),
            ],
          }
        : p
    )

    let serverEvents: NonNullable<PersonDto['events']> = [
      makeEventDto(UUID_EVENT_1, 'education', '初学', 0),
    ]
    let serverVersion = 3

    const { transport, calls } = createInMemoryTransport({
      graph,
      personDetails: new Proxy({} as Record<string, PersonDto>, {
        get(_target, prop) {
          if (prop !== UUID_CHILD) return undefined
          return makePerson(UUID_CHILD, '陈子', {
            version: serverVersion,
            names: [],
            events: [...serverEvents],
          })
        },
      }),
      onUpdateAggregate: async (_projectId, personId, payload) => {
        serverVersion += 1
        if (payload.events?.deleteIds?.length) {
          const del = new Set(payload.events.deleteIds)
          serverEvents = serverEvents.filter((e) => !del.has(e.id))
        }
        if (payload.events?.create?.length) {
          payload.events.create.forEach((ev, idx) => {
            serverEvents.push(
              makeEventDto(
                `server-ev-${serverVersion}-${idx}`,
                ev.type,
                ev.description ?? null,
                ev.sortOrder ?? serverEvents.length,
                ev.relationId ?? null
              )
            )
          })
        }
        return {
          person: makePerson(personId, '陈子', {
            version: serverVersion,
            names: [],
            events: [...serverEvents],
          }),
          relations: [],
          projection: null,
        }
      },
    })

    const session = createLineageSession({
      projectId: UUID_PROJECT,
      lineage: LINEAGE,
      clanSurname: '陈',
      selectedPersonId: UUID_CHILD,
      transport,
    })

    await session.loadCanvas()
    const graphCallsAfterLoad = calls.filter(
      (c) => c.op === 'fetchGraph'
    ).length
    const detailCallsAfterLoad = calls.filter(
      (c) => c.op === 'fetchPersonDetail'
    ).length

    // 1. 新增个人事件与夫妻事件：原地局部刷新，0 次 fetchGraph、0 次 fetchPersonDetail
    const createdOk = await session.updatePersonAggregate(UUID_CHILD, {
      events: {
        create: [
          { type: 'career', description: '入职研究院', sortOrder: 1 },
          {
            type: 'marriage',
            description: '辛亥完婚',
            relationId: UUID_RELATION_EVENT,
            sortOrder: 2,
          },
        ],
      },
    })
    assert.equal(createdOk, true)
    assert.equal(
      calls.filter((c) => c.op === 'fetchGraph').length,
      graphCallsAfterLoad
    )
    assert.equal(
      calls.filter((c) => c.op === 'fetchPersonDetail').length,
      detailCallsAfterLoad
    )
    assert.equal(session.getSnapshot().focusedDetail.person?.version, 5)

    const afterAddPerson = session
      .getSnapshot()
      .persons.find((p) => p.id === UUID_CHILD)
    assert.equal(afterAddPerson?.version, 5)
    assert.deepEqual(
      afterAddPerson?.events?.map((e) => e.description),
      ['初学', '入职研究院', '辛亥完婚']
    )
    const syncedSpouse = session
      .getSnapshot()
      .persons.find((p) => p.id === UUID_FATHER_NEW)
    assert.deepEqual(
      syncedSpouse?.events?.map((e) => e.description),
      ['辛亥完婚']
    )

    // 2. 删除个人事件：同样局部刷新，0 次 /graph 重载
    const addedEvent = afterAddPerson?.events?.find(
      (e) => e.description === '入职研究院'
    )
    assert.ok(addedEvent)
    const deleteOk = await session.updatePersonAggregate(UUID_CHILD, {
      events: { deleteIds: [addedEvent.id] },
    })
    assert.equal(deleteOk, true)
    assert.equal(
      calls.filter((c) => c.op === 'fetchGraph').length,
      graphCallsAfterLoad
    )
    const afterDeleteEvents =
      session.getSnapshot().persons.find((p) => p.id === UUID_CHILD)?.events ??
      []
    assert.deepEqual(
      afterDeleteEvents.map((e) => e.description),
      ['初学', '辛亥完婚']
    )
  })

  test('topology mutations (reparent / relations / addRelative / deletePerson) reload /graph and surface hydration errors loudly', async () => {
    const graph = makeRichGraph({ hydratedChild: false })
    const { transport, calls } = createInMemoryTransport({ graph })
    const baseDetail = transport.fetchPersonDetail
    let failDetail = false
    transport.fetchPersonDetail = async (projectId, personId) => {
      if (failDetail) {
        throw new ApiError('详情加载失败', 'INTERNAL', 500)
      }
      return baseDetail(projectId, personId)
    }

    const session = createLineageSession({
      projectId: UUID_PROJECT,
      lineage: LINEAGE,
      clanSurname: '陈',
      selectedPersonId: UUID_CHILD,
      transport,
    })
    await session.loadCanvas()
    assert.equal(calls.filter((c) => c.op === 'fetchGraph').length, 1)

    failDetail = true
    await session.hydrateSelectedPerson(UUID_CHILD)
    assert.equal(session.getSnapshot().detailError, '详情加载失败')
    assert.equal(
      session.getSnapshot().persons.some((p) => p.id === UUID_CHILD),
      true
    )

    // Topology mutation via updatePersonAggregate({ relations }) reloads /graph and surfaces hydration failure without clearing graph
    await session.updatePersonAggregate(UUID_CHILD, {
      relations: { deleteIds: [UUID_EDGE_MOTHER] },
    })
    assert.equal(calls.filter((c) => c.op === 'fetchGraph').length, 2)
    assert.equal(session.getSnapshot().detailError, '详情加载失败')

    // Recovery when detail endpoint succeeds again
    failDetail = false
    await session.hydrateSelectedPerson(UUID_CHILD)
    assert.equal(session.getSnapshot().detailError, null)
  })

  test('captures VERSION_CONFLICT error state and recovers on refresh', async () => {
    const graph = makeRichGraph()
    const { transport, calls } = createInMemoryTransport({
      graph,
      onUpdateAggregate: async () => {
        throw new ApiError('数据已被他人修改', 'VERSION_CONFLICT', 409)
      },
    })
    const session = createLineageSession({
      projectId: UUID_PROJECT,
      lineage: LINEAGE,
      clanSurname: '陈',
      transport,
    })
    await session.loadCanvas()

    const ok = await session.updatePersonAggregate(UUID_CHILD, {
      person: { biography: '新传记' },
    })

    assert.equal(ok, false)
    assert.equal(session.getSnapshot().isVersionConflict, true)
    assert.equal(session.getSnapshot().mutationError, '数据已被他人修改')

    await session.refresh()
    assert.equal(session.getSnapshot().isVersionConflict, false)
    assert.equal(session.getSnapshot().mutationError, null)
    assert.equal(calls.filter((c) => c.op === 'fetchGraph').length, 2)
  })
})

describe('LineageSession — reparent, addRelative (ADR-0035) & direct CRUD', () => {
  test('reparentPerson diffs parent edges by ID and removes edge when nextParentId is null', async () => {
    const graph = makeRichGraph()
    const { transport, calls } = createInMemoryTransport({ graph })
    const session = createLineageSession({
      projectId: UUID_PROJECT,
      lineage: LINEAGE,
      clanSurname: '陈',
      transport,
    })
    await session.loadCanvas()

    await session.reparentPerson(
      UUID_CHILD,
      UUID_FATHER_NEW,
      '养子',
      UUID_FATHER_UNKNOWN_SEX
    )
    await session.reparentPerson(
      UUID_CHILD,
      null,
      undefined,
      UUID_FATHER_UNKNOWN_SEX
    )

    const aggCalls = calls.filter(
      (c) =>
        c.op === 'updatePersonAggregate' &&
        Boolean((c.args[2] as { relations?: unknown }).relations)
    )
    assert.equal(aggCalls.length, 2)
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
    })
    assert.deepEqual(aggCalls[1]?.args[2], {
      version: 3,
      relations: { deleteIds: [UUID_EDGE_FATHER] },
    })
  })

  test('addRelative for spouse writes a single marriage event without duplicate anchorEvents (ADR-0035 §3)', async () => {
    const graph = makeRichGraph()
    const { transport, calls } = createInMemoryTransport({ graph })
    const session = createLineageSession({
      projectId: UUID_PROJECT,
      lineage: LINEAGE,
      clanSurname: '陈',
      transport,
    })
    await session.loadCanvas()
    const father = session
      .getSnapshot()
      .persons.find((p) => p.id === UUID_FATHER_NEW)!

    const result = await session.addRelative(
      { relation: 'spouse', targetPerson: father },
      {
        surname: '林',
        name: '氏',
        gender: 'female',
        status: 'living',
        marriageDate: {
          schemaVersion: 2,
          kind: 'date',
          calendar: 'gregorian',
          qualifier: 'exact',
          precision: 'year',
          date: '1990',
        },
      }
    )

    assert.equal(result?.selectId, 'new-relative-id')
    const relCall = calls.find((c) => c.op === 'createRelative')
    assert.ok(relCall)
    const body = relCall.args[1] as CreateRelativeInput
    assert.equal('givenName' in body.person, false)
    assert.equal('siblingOrder' in body.person, false)
    assert.equal(body.relations[0]?.sortOrder, 0)
    assert.equal(body.events?.length, 1)
    assert.equal(body.events?.[0]?.type, 'marriage')
    assert.equal(body.anchorEvents, undefined)
  })

  test('addRelative for child without mother links directly to father without creating companion node', async () => {
    const graph = makeRichGraph()
    const { transport, calls } = createInMemoryTransport({ graph })
    const session = createLineageSession({
      projectId: UUID_PROJECT,
      lineage: LINEAGE,
      clanSurname: '陈',
      transport,
    })
    await session.loadCanvas()
    const father = session
      .getSnapshot()
      .persons.find((p) => p.id === UUID_FATHER_NEW)!

    const result = await session.addRelative(
      { relation: 'child', targetPerson: father },
      {
        surname: '陈',
        name: '季常',
        gender: 'male',
        status: 'living',
      }
    )

    assert.equal(result?.selectId, 'new-relative-id')
    const relCall = calls.find((c) => c.op === 'createRelative')
    assert.ok(relCall)
    const body = relCall.args[1] as CreateRelativeInput
    assert.equal(body.anchorPersonId, UUID_FATHER_NEW)
    assert.equal(body.companion, undefined)
    assert.equal(body.relations.length, 1)
  })

  test('addPersonDirectly and deletePerson invoke transport port', async () => {
    const graph = makeRichGraph()
    const { transport, calls } = createInMemoryTransport({ graph })
    const session = createLineageSession({
      projectId: UUID_PROJECT,
      lineage: LINEAGE,
      clanSurname: '陈',
      transport,
    })
    await session.loadCanvas()

    const created = await session.addPersonDirectly({ givenName: '新族人' })
    const deleted = await session.deletePerson(UUID_CHILD)

    assert.equal(created?.id, 'new-person-id')
    assert.equal(deleted, true)
    assert.equal(
      calls.some((c) => c.op === 'createPerson'),
      true
    )
    assert.equal(
      calls.some((c) => c.op === 'deletePerson'),
      true
    )
  })
})

describe('httpLineageTransport — HTTP adapter seam', () => {
  const originalFetch = globalThis.fetch

  beforeEach(() => {
    resetApiTransportForTests()
  })

  afterEach(() => {
    globalThis.fetch = originalFetch
    resetApiTransportForTests()
  })

  test('maps all 6 transport operations to expected REST endpoints and HTTP methods', async () => {
    const captured: Array<{ url: string; method: string }> = []
    globalThis.fetch = (async (
      input: RequestInfo | URL,
      init?: RequestInit
    ) => {
      captured.push({ url: String(input), method: init?.method ?? 'GET' })
      return new Response(JSON.stringify({ ok: true, data: {} }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    }) as typeof fetch

    await httpLineageTransport.fetchGraph(UUID_PROJECT, UUID_LINEAGE)
    await httpLineageTransport.fetchPersonDetail(UUID_PROJECT, UUID_CHILD)
    await httpLineageTransport.createPerson(UUID_PROJECT, {
      lineageId: UUID_LINEAGE,
      displayName: '陈新',
      sex: 'male',
      isLiving: true,
    })
    await httpLineageTransport.updatePersonAggregate(UUID_PROJECT, UUID_CHILD, {
      version: 3,
      person: { biography: '测试' },
    })
    await httpLineageTransport.createRelative(UUID_PROJECT, {
      anchorPersonId: UUID_FATHER_NEW,
      person: {
        lineageId: UUID_LINEAGE,
        displayName: '陈子',
        sex: 'male',
        isLiving: true,
      },
      relations: [{ direction: 'other_to_new', kind: 'biological_parent' }],
    })
    await httpLineageTransport.deletePerson(UUID_PROJECT, UUID_CHILD)

    assert.deepEqual(captured, [
      {
        url: `/api/v1/projects/${UUID_PROJECT}/lineages/${UUID_LINEAGE}/graph`,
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
        url: `/api/v1/projects/${UUID_PROJECT}/persons/${UUID_CHILD}/aggregate`,
        method: 'PUT',
      },
      {
        url: `/api/v1/projects/${UUID_PROJECT}/relatives`,
        method: 'POST',
      },
      {
        url: `/api/v1/projects/${UUID_PROJECT}/persons/${UUID_CHILD}`,
        method: 'DELETE',
      },
    ])
  })
})

describe('LineageSession — ADR-0080 auto-biography persistence & manual-edit guard', () => {
  test('auto-updates person.biography on edit when not manually edited, and stops once manually edited', async () => {
    const graph = makeRichGraph({ hydratedChild: true })
    const { transport } = createInMemoryTransport({
      graph,
      onUpdateAggregate: async (_projectId, personId, payload) => {
        const idx = graph.persons.findIndex((p) => p.id === personId)
        const existing = graph.persons[idx]!
        const nextEvents = [
          ...(existing.events ?? []),
          ...(payload.events?.create ?? []).map((e, i) => ({
            id: `ev-${existing.version}-${i}`,
            projectId: UUID_PROJECT,
            personId,
            relationId: e.relationId ?? null,
            type: e.type,
            subType: e.subType ?? null,
            structuredDate: e.structuredDate ?? null,
            structuredPlace: e.structuredPlace ?? null,
            description: e.description ?? null,
            sortOrder: e.sortOrder ?? 0,
            createdAt: '2026-01-01T00:00:00.000Z',
            updatedAt: '2026-01-01T00:00:00.000Z',
          })),
        ]
        const updated = {
          ...existing,
          ...(payload.person?.biography !== undefined
            ? { biography: payload.person.biography }
            : {}),
          ...(payload.person?.extras !== undefined
            ? { extras: payload.person.extras }
            : {}),
          events: nextEvents,
          version: existing.version + 1,
        }
        graph.persons[idx] = updated
        return { person: updated, relations: [], projection: null }
      },
    })
    const session = createLineageSession({
      projectId: UUID_PROJECT,
      lineage: LINEAGE,
      clanSurname: '陈',
      transport,
    })
    await session.loadCanvas()

    // 1. 新增生平事件 -> 自动生成并持久化 biography，且 extras.biographyManual === false
    const ok1 = await session.updatePersonAggregate(UUID_CHILD, {
      events: {
        create: [
          { type: 'career', description: '任教于桐梓中学', sortOrder: 1 },
        ],
      },
    })
    assert.equal(ok1, true)
    const afterAuto = session
      .getSnapshot()
      .persons.find((p) => p.id === UUID_CHILD)
    assert.ok(
      afterAuto?.biography?.includes('任教于桐梓中学'),
      afterAuto?.biography ?? ''
    )
    assert.equal(afterAuto?.extras?.biographyManual, false)

    // 2. 人工编辑 biography -> 设置 extras.biographyManual = true
    const ok2 = await session.updatePersonAggregate(UUID_CHILD, {
      person: {
        biography: '人工修订后的定制传记。',
        extras: { ...(afterAuto?.extras ?? {}), biographyManual: true },
      },
    })
    assert.equal(ok2, true)
    const afterManual = session
      .getSnapshot()
      .persons.find((p) => p.id === UUID_CHILD)
    assert.equal(afterManual?.biography, '人工修订后的定制传记。')
    assert.equal(afterManual?.extras?.biographyManual, true)

    // 3. 再次编辑事件 -> 不再覆盖人工修订的 biography
    const ok3 = await session.updatePersonAggregate(UUID_CHILD, {
      events: {
        create: [{ type: 'residence', description: '迁居贵阳', sortOrder: 2 }],
      },
    })
    assert.equal(ok3, true)
    const afterSecondEdit = session
      .getSnapshot()
      .persons.find((p) => p.id === UUID_CHILD)
    assert.equal(afterSecondEdit?.biography, '人工修订后的定制传记。')
  })

  test('switches viewScope (wufu <-> full) in place without recreating session and delegates remote search', async () => {
    const father = makePerson(UUID_FATHER_UNKNOWN_SEX, '陈父')
    const child = makePerson(UUID_CHILD, '陈子')
    const fullGraph: LineageGraphPayload = {
      lineage: LINEAGE,
      persons: [father, child],
      relations: [],
      projections: [
        { personId: UUID_FATHER_UNKNOWN_SEX, primaryPath: 'a', generation: 0 },
        { personId: UUID_CHILD, primaryPath: 'a.c', generation: 1 },
      ],
    }
    const remoteSearchCalls: unknown[] = []
    let fullGraphCalls = 0
    let refreshHookCalls = 0

    const { transport } = createInMemoryTransport({ graph: fullGraph })
    transport.fetchGraph = async () => {
      fullGraphCalls += 1
      return fullGraph
    }
    transport.searchPersonsRemote = async (_projId, params) => {
      remoteSearchCalls.push(params)
      return { persons: [father] }
    }

    const session = createLineageSession({
      projectId: UUID_PROJECT,
      lineage: LINEAGE,
      clanSurname: '陈',
      wufuRootPersonId: UUID_CHILD,
      transport,
      onRefresh: () => {
        refreshHookCalls += 1
      },
    })

    assert.equal(session.getSnapshot().viewScope, 'wufu')
    await session.loadCanvas()
    // ADR-0092：五服视角统一走单次 `/graph`，LineageTransportPort 不再暴露 `fetchSubgraph`
    assert.equal(fullGraphCalls, 1)
    assert.equal(session.getSnapshot().persons.length, 2)

    // 远程搜索直走 LineageTransportPort.searchPersonsRemote
    const found = await session.searchPersonsRemote(' 陈父 ', 15)
    assert.deepEqual(
      found.map((p) => p.id),
      [UUID_FATHER_UNKNOWN_SEX]
    )
    assert.equal(remoteSearchCalls.length, 1)
    assert.deepEqual(await session.searchPersonsRemote('   '), [])
    assert.equal(remoteSearchCalls.length, 1)

    // 原地切换到全谱视角（0ms 纯本地，不触发额外网络请求）
    await session.setViewScope('full')
    assert.equal(session.getSnapshot().viewScope, 'full')
    assert.equal(fullGraphCalls, 1)
    assert.equal(session.getSnapshot().persons.length, 2)

    // 异步 syncWufuRoot 不应覆盖用户显式切换的 full 偏好，也不触发二次请求
    session.syncWufuRoot(UUID_FATHER_UNKNOWN_SEX)
    assert.equal(session.getSnapshot().viewScope, 'full')
    assert.equal(fullGraphCalls, 1)
    assert.equal(
      session.getSnapshot().wufuRootPersonId,
      UUID_FATHER_UNKNOWN_SEX
    )

    // refresh 触发一次 onRefresh 钩子并重载
    await session.refresh()
    assert.equal(refreshHookCalls, 1)
    assert.equal(fullGraphCalls, 2)
  })

  test('addRelative invalidates graph cache (onMutated) BEFORE reloading canvas', async () => {
    const order: string[] = []
    const { transport } = createInMemoryTransport({
      graph: {
        lineage: LINEAGE,
        persons: [makePerson(UUID_FATHER_UNKNOWN_SEX, '陈父')],
        relations: [],
        projections: [],
      },
    })
    const baseFetchGraph = transport.fetchGraph
    const baseCreateRelative = transport.createRelative
    transport.fetchGraph = async (projectId, lineageId) => {
      order.push('fetchGraph')
      return baseFetchGraph(projectId, lineageId)
    }
    transport.createRelative = async (projectId, payload) => {
      order.push('createRelative')
      return baseCreateRelative(projectId, payload)
    }

    const session = createLineageSession({
      projectId: UUID_PROJECT,
      lineage: LINEAGE,
      clanSurname: '陈',
      transport,
      onMutated: async () => {
        order.push('onMutated')
      },
    })

    await session.loadCanvas()
    order.length = 0

    const anchor = session.getSnapshot().persons[0]
    assert.ok(anchor)
    const result = await session.addRelative(
      { targetPerson: anchor, relation: 'child' },
      {
        surname: '陈',
        name: '季常',
        gender: 'male',
        status: 'living',
      }
    )
    assert.ok(result)

    const createIdx = order.indexOf('createRelative')
    const invalidateIdx = order.indexOf('onMutated')
    const fetchIdx = order.indexOf('fetchGraph')
    assert.ok(createIdx >= 0, 'createRelative should be called')
    assert.ok(
      invalidateIdx > createIdx,
      'onMutated should run after createRelative'
    )
    assert.ok(
      fetchIdx > invalidateIdx,
      `fetchGraph must run AFTER onMutated invalidation, got order: ${order.join(' -> ')}`
    )
  })
})
