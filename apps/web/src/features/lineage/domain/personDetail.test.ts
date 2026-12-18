import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, test } from 'vitest';
import type {
  MediaAssetDto,
  MediaLinkDto,
  PersonAttributeDto,
} from '@yunpu/shared';
import { ApiError, resetApiTransportForTests } from '../../../lib/api.ts';
import type {
  LineageDto,
  LineageGraphPayload,
  PersonAggregatePayload,
  PersonDto,
  PersonMediaLinkItem,
} from '../api.ts';
import {
  buildAttributeCreateMutation,
  buildAttributeDeleteMutation,
  buildAttributeUpdateMutation,
} from '../utils/personAttributes';
import {
  createLineageSession,
  httpLineageTransport,
  type LineageTransportPort,
} from './lineageSession.ts';
import { httpPersonMediaTransport } from './personMediaActions.ts';

const UUID_PROJECT = '00000000-0000-4000-8000-000000000088';
const UUID_LINEAGE = '00000000-0000-4000-8000-000000000099';
const UUID_P1 = '00000000-0000-4000-8000-000000000001';
const UUID_P2 = '00000000-0000-4000-8000-000000000002';
const UUID_REL_SPOUSE = '00000000-0000-4000-8000-000000000011';
const UUID_ATTR_1 = '00000000-0000-4000-8000-000000000031';
const UUID_ATTR_PHONE = '00000000-0000-4000-8000-000000000032';
const UUID_ASSET_1 = '00000000-0000-4000-8000-000000000051';
const UUID_ASSET_2 = '00000000-0000-4000-8000-000000000052';
const UUID_LINK_1 = '00000000-0000-4000-8000-000000000061';
const UUID_LINK_2 = '00000000-0000-4000-8000-000000000062';

const TS = '2026-01-01T00:00:00.000Z';

const LINEAGE: LineageDto = {
  id: UUID_LINEAGE,
  projectId: UUID_PROJECT,
  folderId: null,
  name: '义门陈氏主谱系',
  surname: '陈',
  hallName: null,
  progenitor: '陈旺',
  startGeneration: 1,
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
    birthYear: 1920,
    deathYear: null,
    isLiving: true,
    generationWord: null,
    relationTitle: null,
    biography: '耕读传家',
    notes: null,
    avatarKey: null,
    avatarAssetId: null,
    version: 3,
    createdAt: TS,
    updatedAt: TS,
    ...overrides,
  };
}

function makeAttribute(
  overrides: Partial<PersonAttributeDto> = {},
): PersonAttributeDto {
  return {
    id: UUID_ATTR_1,
    projectId: UUID_PROJECT,
    personId: UUID_P1,
    kind: 'occupation',
    label: null,
    valuePlain: '教书先生',
    visibility: 'clan',
    origin: 'asserted',
    validPeriod: null,
    metadata: null,
    sortOrder: 0,
    createdAt: TS,
    updatedAt: TS,
    ...overrides,
  };
}

function makeMediaItem(
  linkId: string,
  assetId: string,
  objectKey: string,
  role: MediaLinkDto['role'] = 'gallery',
): PersonMediaLinkItem {
  const asset: MediaAssetDto = {
    id: assetId,
    projectId: UUID_PROJECT,
    namespace: 'projects',
    objectKey,
    mimeType: 'image/jpeg',
    sizeBytes: 1024,
    width: 320,
    height: 320,
    sha256: `sha-${assetId}`,
    title: null,
    caption: null,
    takenAt: null,
    takenPlace: null,
    visibility: 'clan',
    createdAt: TS,
    updatedAt: TS,
  };
  const link: MediaLinkDto = {
    id: linkId,
    projectId: UUID_PROJECT,
    assetId,
    targetType: 'person',
    targetId: UUID_P1,
    role,
    cropRect: null,
    sortOrder: 0,
    createdAt: TS,
    updatedAt: TS,
  };
  return { link, asset };
}

function createDeferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

async function flushMicrotasks(): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
}

function createUnifiedMemoryTransport(
  overrides: Partial<LineageTransportPort> = {},
): {
  transport: LineageTransportPort;
  calls: Array<{ op: string; args: unknown[] }>;
} {
  const calls: Array<{ op: string; args: unknown[] }> = [];

  const summary1 = makePerson(UUID_P1, '陈伯温');
  const summary2 = makePerson(UUID_P2, '林氏', { surname: '林', sex: 'female' });

  const defaultDetail1 = makePerson(UUID_P1, '陈伯温', {
    names: [],
    events: [],
    attributes: [
      makeAttribute(),
      makeAttribute({
        id: UUID_ATTR_PHONE,
        kind: 'phone',
        valuePlain: '13800001234',
        visibility: 'editors_only',
      }),
    ],
  });
  const defaultDetail2 = makePerson(UUID_P2, '林氏', {
    surname: '林',
    sex: 'female',
    names: [],
    events: [],
    attributes: [],
  });

  const graph: LineageGraphPayload = {
    lineage: LINEAGE,
    persons: [summary1, summary2],
    relations: [
      {
        id: UUID_REL_SPOUSE,
        projectId: UUID_PROJECT,
        fromPersonId: UUID_P1,
        toPersonId: UUID_P2,
        kind: 'spouse',
        isPrimary: false,
        fromRoleLabel: '夫',
        toRoleLabel: '妻子',
        sortOrder: 0,
        note: null,
        createdAt: TS,
        updatedAt: TS,
      },
    ],
    projections: [],
  };

  const base: LineageTransportPort = {
    async fetchGraph(projectId, lineageId) {
      calls.push({ op: 'fetchGraph', args: [projectId, lineageId] });
      return graph;
    },
    async fetchPersonDetail(projectId, personId) {
      calls.push({ op: 'fetchPersonDetail', args: [projectId, personId] });
      return {
        person: personId === UUID_P2 ? defaultDetail2 : defaultDetail1,
      };
    },
    async fetchPersonMediaLinks(projectId, personId) {
      calls.push({ op: 'fetchPersonMediaLinks', args: [projectId, personId] });
      return {
        items:
          personId === UUID_P1
            ? [makeMediaItem(UUID_LINK_1, UUID_ASSET_1, 'gallery/p1.jpg', 'gallery')]
            : [],
      };
    },
    async uploadMedia(projectId, blob, contentType) {
      calls.push({ op: 'uploadMedia', args: [projectId, blob, contentType] });
      const item = makeMediaItem(UUID_LINK_2, UUID_ASSET_2, 'avatars/new.jpg', 'avatar');
      return {
        key: 'new.jpg',
        url: '/api/v1/projects/p/media/new.jpg',
        size: 1024,
        contentType: contentType ?? 'image/jpeg',
        asset: item.asset,
      };
    },
    async createMediaLink(projectId, payload) {
      calls.push({ op: 'createMediaLink', args: [projectId, payload] });
      const isAvatar = payload.role === 'avatar';
      const item = makeMediaItem(
        isAvatar ? UUID_LINK_2 : UUID_LINK_1,
        payload.assetId,
        isAvatar ? 'avatars/p1-avatar.jpg' : 'gallery/p1.jpg',
        payload.role,
      );
      return {
        link: item.link,
        ...(isAvatar
          ? {
              avatar: {
                avatarKey: 'p1-avatar.jpg',
                avatarAssetId: payload.assetId,
              },
            }
          : {}),
      };
    },
    async deleteMediaLink(projectId, linkId) {
      calls.push({ op: 'deleteMediaLink', args: [projectId, linkId] });
      return {
        avatar: {
          avatarKey: null,
          avatarAssetId: null,
        },
      };
    },
    async createPerson() {
      throw new Error('unexpected createPerson');
    },
    async updatePersonAggregate(projectId, personId, payload) {
      calls.push({
        op: 'updatePersonAggregate',
        args: [projectId, personId, payload],
      });
      return {
        person: makePerson(personId, '陈伯温', {
          version: payload.version + 1,
          biography: payload.person?.biography ?? '耕读传家',
          names: [],
          events: [],
          attributes: [],
        }),
        relations: [],
        projection: null,
      } satisfies PersonAggregatePayload;
    },
    async createRelative() {
      throw new Error('unexpected createRelative');
    },
    async deletePerson() {
      throw new Error('unexpected deletePerson');
    },
    ...overrides,
  };

  return { transport: base, calls };
}

describe('LineageSession focusedDetail — single-flight loading, layered four-states & race protection', () => {
  test('selecting or switching a person sends exactly 1 detail + 1 media request, deduplicates same selection, and drops stale responses', async () => {
    const p1DetailDeferred = createDeferred<{ person: PersonDto }>();
    const p1MediaDeferred = createDeferred<{ items: PersonMediaLinkItem[] }>();
    const p2DetailDeferred = createDeferred<{ person: PersonDto }>();
    const p2MediaDeferred = createDeferred<{ items: PersonMediaLinkItem[] }>();

    const { transport, calls } = createUnifiedMemoryTransport({
      fetchPersonDetail(projectId, personId) {
        calls.push({ op: 'fetchPersonDetail', args: [projectId, personId] });
        return personId === UUID_P1
          ? p1DetailDeferred.promise
          : p2DetailDeferred.promise;
      },
      fetchPersonMediaLinks(projectId, personId) {
        calls.push({ op: 'fetchPersonMediaLinks', args: [projectId, personId] });
        return personId === UUID_P1
          ? p1MediaDeferred.promise
          : p2MediaDeferred.promise;
      },
    });

    const session = createLineageSession({
      projectId: UUID_PROJECT,
      lineage: LINEAGE,
      clanSurname: '陈',
      transport,
    });
    await session.loadCanvas();

    session.setSelectedPersonId(UUID_P1);
    session.setSelectedPersonId(UUID_P1);

    assert.equal(
      calls.filter((c) => c.op === 'fetchPersonDetail').length,
      1,
      'duplicate selection must not fire a second detail request',
    );
    assert.equal(
      calls.filter((c) => c.op === 'fetchPersonMediaLinks').length,
      1,
      'duplicate selection must not fire a second media request',
    );
    assert.equal(session.getSnapshot().focusedDetail.detailStatus, 'loading');
    assert.equal(session.getSnapshot().focusedDetail.mediaStatus, 'loading');
    assert.equal(session.getSnapshot().selectedPerson?.displayName, '陈伯温');

    // Switch to P2 while P1 requests are still in flight
    session.setSelectedPersonId(UUID_P2);
    assert.equal(session.getSnapshot().focusedDetail.personId, UUID_P2);
    assert.equal(session.getSnapshot().selectedPerson?.displayName, '林氏');

    // Resolve P1 late -> must be dropped without polluting P2
    p1DetailDeferred.resolve({
      person: makePerson(UUID_P1, '陈伯温', {
        events: [],
        attributes: [makeAttribute()],
      }),
    });
    p1MediaDeferred.resolve({
      items: [makeMediaItem(UUID_LINK_1, UUID_ASSET_1, 'gallery/p1.jpg')],
    });
    await flushMicrotasks();

    assert.equal(session.getSnapshot().focusedDetail.personId, UUID_P2);
    assert.equal(session.getSnapshot().focusedDetail.attributes.length, 0);
    assert.equal(session.getSnapshot().focusedDetail.mediaItems.length, 0);

    // Resolve P2 -> populates cleanly
    p2DetailDeferred.resolve({
      person: makePerson(UUID_P2, '林氏', {
        surname: '林',
        sex: 'female',
        events: [],
        attributes: [],
      }),
    });
    p2MediaDeferred.resolve({ items: [] });
    await flushMicrotasks();

    assert.equal(session.getSnapshot().focusedDetail.detailStatus, 'ready');
    assert.equal(session.getSnapshot().focusedDetail.mediaStatus, 'ready');
    assert.equal(session.getSnapshot().focusedDetail.isDetailHydrated, true);
  });

  test('detail load failure preserves canvas summary and media, surfaces explicit error, and recovers on retryDetail', async () => {
    let failFirst = true;
    const { transport } = createUnifiedMemoryTransport({
      async fetchPersonDetail(_projectId, personId) {
        if (failFirst) {
          failFirst = false;
          throw new ApiError('网络中断', 'SERVICE_UNAVAILABLE', 503);
        }
        return {
          person: makePerson(personId, '陈伯温', {
            events: [],
            attributes: [makeAttribute()],
          }),
        };
      },
    });

    const session = createLineageSession({
      projectId: UUID_PROJECT,
      lineage: LINEAGE,
      clanSurname: '陈',
      transport,
    });
    await session.loadCanvas();

    session.setSelectedPersonId(UUID_P1);
    await flushMicrotasks();

    const failed = session.getSnapshot().focusedDetail;
    assert.equal(failed.detailStatus, 'error');
    assert.equal(failed.detailError, '网络中断');
    assert.equal(failed.person?.displayName, '陈伯温');
    assert.equal(failed.mediaStatus, 'ready');
    assert.equal(failed.mediaItems.length, 1);

    await session.retryDetail();
    const recovered = session.getSnapshot().focusedDetail;
    assert.equal(recovered.detailStatus, 'ready');
    assert.equal(recovered.detailError, null);
    assert.equal(recovered.isDetailHydrated, true);
    assert.equal(recovered.attributes.length, 1);
  });

  test('media load failure isolates error to gallery without blocking archive or edits, and recovers on retryMedia', async () => {
    let failMedia = true;
    const { transport } = createUnifiedMemoryTransport({
      async fetchPersonMediaLinks() {
        if (failMedia) {
          failMedia = false;
          throw new ApiError('对象存储暂不可用', 'BAD_GATEWAY', 502);
        }
        return {
          items: [makeMediaItem(UUID_LINK_1, UUID_ASSET_1, 'gallery/p1.jpg')],
        };
      },
    });

    const session = createLineageSession({
      projectId: UUID_PROJECT,
      lineage: LINEAGE,
      clanSurname: '陈',
      transport,
    });
    await session.loadCanvas();

    session.setSelectedPersonId(UUID_P1);
    await flushMicrotasks();

    const snap = session.getSnapshot().focusedDetail;
    assert.equal(snap.detailStatus, 'ready');
    assert.equal(snap.attributes.length, 2);
    assert.equal(snap.mediaStatus, 'error');
    assert.equal(snap.mediaError, '对象存储暂不可用');

    await session.retryMedia();
    const recovered = session.getSnapshot().focusedDetail;
    assert.equal(recovered.mediaStatus, 'ready');
    assert.equal(recovered.mediaError, null);
    assert.equal(recovered.mediaItems.length, 1);
  });
});

describe('LineageSession unified store — portrait sync, non-topology vs topology reloads & error isolation', () => {
  test('initial load with selectedPersonId hydrates once (0 duplicate GET /persons/:id), and portrait changes sync locally with 0 PUT /aggregate and 0 GET /graph', async () => {
    const { transport, calls } = createUnifiedMemoryTransport();

    const session = createLineageSession({
      projectId: UUID_PROJECT,
      lineage: LINEAGE,
      clanSurname: '陈',
      selectedPersonId: UUID_P1,
      transport,
    });

    // Redundant setSelectedPersonId before loadCanvas completes must not double-fetch
    session.setSelectedPersonId(UUID_P1);
    await session.loadCanvas();
    await flushMicrotasks();

    assert.equal(
      calls.filter((c) => c.op === 'fetchGraph').length,
      1,
      'initial load fetches graph once',
    );
    assert.equal(
      calls.filter((c) => c.op === 'fetchPersonDetail').length,
      1,
      'initial load with selectedPersonId must hydrate detail exactly once',
    );
    assert.equal(
      calls.filter((c) => c.op === 'fetchPersonMediaLinks').length,
      1,
      'initial load with selectedPersonId fetches media once',
    );
    assert.equal(session.getSnapshot().focusedDetail.attributes.length, 2);
    assert.equal(session.getSnapshot().selectedPerson?.attributes?.length, 2);

    // 1. Set gallery item as avatar -> updates mediaItems, focusedDetail.person, and graph.persons without PUT /aggregate or GET /graph
    const galleryItem = session.getSnapshot().focusedDetail.mediaItems[0]!;
    const avatarAfterSet = await session.setGalleryItemAsAvatar(galleryItem);
    assert.deepEqual(avatarAfterSet, {
      avatarKey: 'p1-avatar.jpg',
      avatarAssetId: UUID_ASSET_1,
    });
    assert.equal(
      session.getSnapshot().focusedDetail.person?.avatarKey,
      'p1-avatar.jpg',
    );
    assert.equal(
      session.getSnapshot().persons.find((p) => p.id === UUID_P1)?.avatarKey,
      'p1-avatar.jpg',
    );
    assert.equal(
      calls.filter((c) => c.op === 'updatePersonAggregate').length,
      0,
      'portrait update must not call PUT /aggregate',
    );
    assert.equal(
      calls.filter((c) => c.op === 'fetchGraph').length,
      1,
      'portrait update must not reload /graph',
    );

    // 2. Remove active avatar -> clears avatarKey on both focusedDetail and graph.persons locally
    const avatarAfterRemove = await session.removeActiveAvatar();
    assert.deepEqual(avatarAfterRemove, {
      avatarKey: null,
      avatarAssetId: null,
    });
    assert.equal(session.getSnapshot().focusedDetail.person?.avatarKey, null);
    assert.equal(
      session.getSnapshot().persons.find((p) => p.id === UUID_P1)?.avatarKey,
      null,
    );
    assert.equal(
      calls.filter((c) => c.op === 'fetchGraph').length,
      1,
      'avatar removal must not reload /graph',
    );
  });

  test('non-topology edits sync both graph and focusedDetail with 0 GET /graph; topology edits reload /graph', async () => {
    const { transport, calls } = createUnifiedMemoryTransport({
      async updatePersonAggregate(projectId, personId, payload) {
        calls.push({
          op: 'updatePersonAggregate',
          args: [projectId, personId, payload],
        });
        return {
          person: makePerson(personId, '陈伯温', {
            version: payload.version + 1,
            biography: payload.person?.biography ?? '耕读传家',
            names: [],
            events: [],
            attributes: [
              makeAttribute({
                valuePlain: '私塾先生',
              }),
            ],
          }),
          relations: [],
          projection: null,
        };
      },
    });

    const session = createLineageSession({
      projectId: UUID_PROJECT,
      lineage: LINEAGE,
      clanSurname: '陈',
      selectedPersonId: UUID_P1,
      transport,
    });

    await session.loadCanvas();
    await flushMicrotasks();

    // Non-topology biography edit -> 0 extra GET /graph
    const okNonTopo = await session.updatePersonAggregate(UUID_P1, {
      person: { biography: '新修订传记' },
    });
    assert.equal(okNonTopo, true);
    assert.equal(
      calls.filter((c) => c.op === 'fetchGraph').length,
      1,
      'non-topology edit must not trigger GET /graph',
    );
    assert.equal(
      session.getSnapshot().persons.find((p) => p.id === UUID_P1)?.biography,
      '新修订传记',
    );
    assert.equal(
      session.getSnapshot().focusedDetail.person?.biography,
      '新修订传记',
    );
    assert.equal(session.getSnapshot().focusedDetail.person?.version, 4);

    // Topology relation edit -> reloads /graph
    const okTopo = await session.updatePersonAggregate(UUID_P1, {
      relations: {
        update: [
          {
            id: UUID_REL_SPOUSE,
            kind: 'spouse',
            toRoleLabel: '原配',
          },
        ],
      },
    });
    assert.equal(okTopo, true);
    assert.equal(
      calls.filter((c) => c.op === 'fetchGraph').length,
      2,
      'topology edit must reload GET /graph',
    );
  });

  test('attribute create/update/delete flow through LineageSession.updatePersonAggregate and keep version in lockstep for subsequent biography edit', async () => {
    let serverVersion = 3;
    let serverAttributes: PersonAttributeDto[] = [makeAttribute()];

    const { transport, calls } = createUnifiedMemoryTransport({
      async fetchPersonDetail(projectId, personId) {
        calls.push({ op: 'fetchPersonDetail', args: [projectId, personId] });
        return {
          person: makePerson(personId, '陈伯温', {
            version: serverVersion,
            names: [],
            events: [],
            attributes: serverAttributes,
          }),
          relations: [],
          projection: null,
        };
      },
      async updatePersonAggregate(projectId, personId, payload) {
        calls.push({
          op: 'updatePersonAggregate',
          args: [projectId, personId, payload],
        });
        assert.equal(
          payload.version,
          serverVersion,
          'optimistic lock version must stay in lockstep across attribute and biography edits',
        );
        serverVersion += 1;
        if (payload.attributes?.create) {
          for (const item of payload.attributes.create) {
            serverAttributes = [
              ...serverAttributes,
              makeAttribute({
                id: UUID_ATTR_PHONE,
                kind: item.kind,
                valuePlain: item.value,
                visibility: item.visibility ?? 'clan',
              }),
            ];
          }
        }
        if (payload.attributes?.update) {
          for (const item of payload.attributes.update) {
            serverAttributes = serverAttributes.map((existing) =>
              existing.id === item.id
                ? {
                    ...existing,
                    valuePlain: item.value ?? existing.valuePlain,
                    visibility: item.visibility ?? existing.visibility,
                  }
                : existing,
            );
          }
        }
        if (payload.attributes?.deleteIds) {
          const toDelete = new Set(payload.attributes.deleteIds);
          serverAttributes = serverAttributes.filter(
            (existing) => !toDelete.has(existing.id),
          );
        }
        return {
          person: makePerson(personId, '陈伯温', {
            version: serverVersion,
            biography: payload.person?.biography ?? '耕读传家',
            names: [],
            events: [],
            attributes: serverAttributes,
          }),
          relations: [],
          projection: null,
        };
      },
    });

    const session = createLineageSession({
      projectId: UUID_PROJECT,
      lineage: LINEAGE,
      clanSurname: '陈',
      selectedPersonId: UUID_P1,
      transport,
    });

    await session.loadCanvas();
    await flushMicrotasks();

    assert.equal(
      await session.updatePersonAggregate(
        UUID_P1,
        buildAttributeCreateMutation({
          kind: 'phone',
          value: '13900001111',
          visibility: 'editors_only',
        }),
      ),
      true,
    );
    assert.equal(session.getSnapshot().focusedDetail.attributes.length, 2);
    assert.equal(session.getSnapshot().focusedDetail.person?.version, 4);

    assert.equal(
      await session.updatePersonAggregate(
        UUID_P1,
        buildAttributeUpdateMutation(UUID_ATTR_PHONE, {
          value: '13900002222',
        })!,
      ),
      true,
    );
    assert.equal(
      session
        .getSnapshot()
        .focusedDetail.attributes.find((a) => a.id === UUID_ATTR_PHONE)
        ?.valuePlain,
      '13900002222',
    );
    assert.equal(session.getSnapshot().focusedDetail.person?.version, 5);

    assert.equal(
      await session.updatePersonAggregate(
        UUID_P1,
        buildAttributeDeleteMutation(UUID_ATTR_PHONE),
      ),
      true,
    );
    assert.equal(session.getSnapshot().focusedDetail.attributes.length, 1);
    assert.equal(session.getSnapshot().focusedDetail.person?.version, 6);

    // Subsequent biography edit must send version 6 without 409 conflict
    assert.equal(
      await session.updatePersonAggregate(UUID_P1, {
        person: { biography: '版本锁步验证通过' },
      }),
      true,
    );
    assert.equal(session.getSnapshot().focusedDetail.person?.version, 7);
    assert.equal(
      calls.filter((c) => c.op === 'fetchGraph').length,
      1,
      'attribute CRUD and biography edit must not reload /graph',
    );
  });

  test('deleteMediaLink and setGalleryItemAsAvatar record actionError without throwing unhandled rejections', async () => {
    const { transport } = createUnifiedMemoryTransport({
      async deleteMediaLink() {
        throw new ApiError('无权删除图片', 'FORBIDDEN', 403);
      },
      async createMediaLink() {
        throw new ApiError('服务端拒绝设置头像', 'INTERNAL_ERROR', 500);
      },
    });

    const session = createLineageSession({
      projectId: UUID_PROJECT,
      lineage: LINEAGE,
      clanSurname: '陈',
      selectedPersonId: UUID_P1,
      transport,
    });
    await session.loadCanvas();
    await flushMicrotasks();

    const delRes = await session.deleteMediaLink(UUID_LINK_1);
    assert.deepEqual(delRes, { ok: false, avatar: null });
    assert.equal(session.getSnapshot().focusedDetail.actionError, '无权删除图片');

    const galleryItem = session.getSnapshot().focusedDetail.mediaItems[0]!;
    const setRes = await session.setGalleryItemAsAvatar(galleryItem);
    assert.equal(setRes, null);
    assert.equal(
      session.getSnapshot().focusedDetail.actionError,
      '服务端拒绝设置头像',
    );
  });
});

describe('httpLineageTransport & httpPersonMediaTransport — HTTP adapter seam', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    resetApiTransportForTests();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    resetApiTransportForTests();
  });

  test('maps person detail & all 4 media transport operations to expected REST endpoints and methods', async () => {
    const requests: Array<{ url: string; method: string }> = [];
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString();
      const method = (init?.method ?? 'GET').toUpperCase();
      requests.push({ url, method });
      if (url.endsWith('/media') && method === 'GET') {
        return new Response(JSON.stringify({ ok: true, data: { items: [] } }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      if (url.includes('/persons/') && method === 'GET') {
        return new Response(JSON.stringify({ ok: true, data: { person: makePerson(UUID_P1, '陈伯温') } }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      if (url.includes('/media-links') && method === 'POST') {
        return new Response(
          JSON.stringify({
            ok: true,
            data: {
              link: makeMediaItem(UUID_LINK_1, UUID_ASSET_1, 'gallery/a.jpg').link,
            },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      if (url.includes('/media-links/') && method === 'DELETE') {
        return new Response(JSON.stringify({ ok: true, data: { avatar: { avatarKey: null, avatarAssetId: null } } }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      if (url.includes('/media') && method === 'POST') {
        return new Response(
          JSON.stringify({
            ok: true,
            data: {
              key: 'a.jpg',
              url: '/api/v1/projects/p/media/a.jpg',
              size: 4,
              contentType: 'image/jpeg',
              asset: makeMediaItem(UUID_LINK_1, UUID_ASSET_1, 'gallery/a.jpg').asset,
            },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      return new Response(JSON.stringify({ ok: true, data: {} }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }) as typeof fetch;

    await httpLineageTransport.fetchPersonDetail(UUID_PROJECT, UUID_P1);
    await httpPersonMediaTransport.fetchPersonMediaLinks(UUID_PROJECT, UUID_P1);
    await httpPersonMediaTransport.uploadMedia(
      UUID_PROJECT,
      new Blob(['test'], { type: 'image/jpeg' }),
      'image/jpeg',
    );
    await httpPersonMediaTransport.createMediaLink(UUID_PROJECT, {
      assetId: UUID_ASSET_1,
      targetType: 'person',
      targetId: UUID_P1,
      role: 'gallery',
    });
    await httpPersonMediaTransport.deleteMediaLink(UUID_PROJECT, UUID_LINK_1);

    assert.equal(requests.length, 5);
    assert.equal(requests[0]?.method, 'GET');
    assert.match(requests[0]!.url, new RegExp(`/projects/${UUID_PROJECT}/persons/${UUID_P1}$`));
    assert.equal(requests[1]?.method, 'GET');
    assert.match(
      requests[1]!.url,
      new RegExp(`/projects/${UUID_PROJECT}/persons/${UUID_P1}/media$`),
    );
    assert.equal(requests[2]?.method, 'POST');
    assert.match(requests[2]!.url, new RegExp(`/projects/${UUID_PROJECT}/media$`));
    assert.equal(requests[3]?.method, 'POST');
    assert.match(requests[3]!.url, new RegExp(`/projects/${UUID_PROJECT}/media-links$`));
    assert.equal(requests[4]?.method, 'DELETE');
    assert.match(
      requests[4]!.url,
      new RegExp(`/projects/${UUID_PROJECT}/media-links/${UUID_LINK_1}$`),
    );
  });

  test('drops stale in-flight media write on A -> B -> A focus switch', async () => {
    const p1 = makePerson(UUID_P1, '陈大');
    const p2 = makePerson(UUID_P2, '陈二');
    const graph: LineageGraphPayload = {
      lineage: LINEAGE,
      persons: [p1, p2],
      relations: [],
      projections: [
        { personId: UUID_P1, primaryPath: '0', generation: 0 },
        { personId: UUID_P2, primaryPath: '1', generation: 0 },
      ],
    };

    let releaseLink!: (item: PersonMediaLinkItem) => void;
    const deferredLink = new Promise<PersonMediaLinkItem>((resolve) => {
      releaseLink = resolve;
    });

    const session = createLineageSession({
      projectId: UUID_PROJECT,
      lineage: LINEAGE,
      clanSurname: '陈',
      transport: {
        fetchGraph: async () => graph,
        fetchPersonDetail: async (_proj, id) => ({
          person: id === UUID_P1 ? p1 : p2,
        }),
        createPerson: async () => ({ person: p1 }),
        updatePersonAggregate: async () => ({
          person: p1,
          relations: [],
          projection: null,
        }),
        createRelative: async () => ({
          person: p1,
          companionPerson: null,
          relations: [],
          anchorEvents: [],
        }),
        deletePerson: async () => ({}),
        fetchPersonMediaLinks: async () => ({ items: [] }),
        uploadMedia: async () => ({
          key: 'gallery/stale.jpg',
          url: '/api/v1/projects/p/media/stale.jpg',
          size: 4,
          contentType: 'image/jpeg',
          asset: makeMediaItem(UUID_LINK_1, UUID_ASSET_1, 'gallery/stale.jpg')
            .asset,
        }),
        createMediaLink: async () => ({
          link: (await deferredLink).link,
          derivedAvatar: undefined,
        }),
        deleteMediaLink: async () => ({}),
      },
    });

    await session.loadCanvas();
    session.setSelectedPersonId(UUID_P1);

    const pendingUpload = session.uploadGalleryImage(
      new File(['img'], 'stale.jpg', { type: 'image/jpeg' }),
    );
    // A -> B -> A: personId returns to P1 while focusContextSeq has moved on.
    session.setSelectedPersonId(UUID_P2);
    session.setSelectedPersonId(UUID_P1);

    releaseLink(
      makeMediaItem(UUID_LINK_1, UUID_ASSET_1, 'gallery/stale.jpg'),
    );
    const outcome = await pendingUpload;
    assert.deepEqual(outcome, { item: null, error: '当前人物已切换' });
    assert.deepEqual(session.getSnapshot().focusedDetail.mediaItems, []);
  });
});
