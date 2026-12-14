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
  createLineageSession,
  type LineageTransportPort,
} from './lineageSession.ts';
import {
  buildAttributeCreateMutation,
  buildAttributeDeleteMutation,
  buildAttributeUpdateMutation,
} from '../utils/personAttributes';
import {
  createPersonDetailSession,
  httpPersonDetailTransport,
  type PersonDetailTransportPort,
} from './personDetail.ts';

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

function createMemoryDetailTransport(
  overrides: Partial<PersonDetailTransportPort> = {},
): {
  transport: PersonDetailTransportPort;
  calls: Array<{ op: string; args: unknown[] }>;
} {
  const calls: Array<{ op: string; args: unknown[] }> = [];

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

  const base: PersonDetailTransportPort = {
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
            ? [makeMediaItem(UUID_LINK_1, UUID_ASSET_1, 'projects/p/photo-1.jpg')]
            : [],
      };
    },
    async uploadMedia(projectId, blob, contentType) {
      calls.push({ op: 'uploadMedia', args: [projectId, blob, contentType] });
      const item = makeMediaItem(UUID_LINK_2, UUID_ASSET_2, 'projects/p/cropped.jpg', 'avatar');
      return {
        key: 'cropped.jpg',
        url: '/api/v1/projects/p/media/cropped.jpg',
        asset: item.asset,
      };
    },
    async createMediaLink(projectId, payload) {
      calls.push({ op: 'createMediaLink', args: [projectId, payload] });
      const fileName = payload.assetId === UUID_ASSET_2 ? 'cropped.jpg' : 'photo-1.jpg';
      const item = makeMediaItem(
        payload.role === 'avatar' ? UUID_LINK_2 : UUID_LINK_1,
        payload.assetId,
        `projects/p/${fileName}`,
        payload.role ?? 'gallery',
      );
      return {
        link: item.link,
        ...(payload.role === 'avatar'
          ? {
              avatar: {
                avatarKey: fileName,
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
  };

  const transport: PersonDetailTransportPort = { ...base, ...overrides };
  return { transport, calls };
}

function createMemoryLineageTransport(
  graph: LineageGraphPayload,
  detailTransport: PersonDetailTransportPort,
  calls: Array<{ op: string; args: unknown[] }>,
  onUpdateAggregate?: (
    personId: string,
    payload: Parameters<LineageTransportPort['updatePersonAggregate']>[2],
  ) => Promise<PersonAggregatePayload>,
): LineageTransportPort {
  return {
    async fetchGraph(projectId, lineageId) {
      calls.push({ op: 'fetchGraph', args: [projectId, lineageId] });
      return graph;
    },
    fetchPersonDetail: detailTransport.fetchPersonDetail,
    async createPerson(projectId, payload) {
      calls.push({ op: 'createPerson', args: [projectId, payload] });
      return { person: makePerson('new-p', payload.displayName) };
    },
    async updatePersonAggregate(projectId, personId, payload) {
      calls.push({
        op: 'updatePersonAggregate',
        args: [projectId, personId, payload],
      });
      if (onUpdateAggregate) {
        return onUpdateAggregate(personId, payload);
      }
      return {
        person: makePerson(personId, '陈伯温', {
          version: payload.version + 1,
          biography: payload.person?.biography ?? '耕读传家',
          names: [],
          events: [],
        }),
        relations: [],
        projection: null,
      };
    },
    async createRelative(projectId, payload) {
      calls.push({ op: 'createRelative', args: [projectId, payload] });
      return {
        person: makePerson('new-rel-p', payload.person.displayName),
        companionPerson: null,
        relations: [],
        anchorEvents: [],
      };
    },
    async deletePerson(projectId, personId) {
      calls.push({ op: 'deletePerson', args: [projectId, personId] });
    },
  };
}

describe('PersonDetail — single-flight loading, layered four-states & race protection', () => {
  test('selecting or switching a person sends exactly 1 detail + 1 media request, deduplicates same selection, and drops stale responses', async () => {
    const p1Deferred = createDeferred<{ person: PersonDto }>();
    const p2Deferred = createDeferred<{ person: PersonDto }>();
    const { transport, calls } = createMemoryDetailTransport({
      async fetchPersonDetail(projectId, personId) {
        calls.push({ op: 'fetchPersonDetail', args: [projectId, personId] });
        if (personId === UUID_P1) return p1Deferred.promise;
        return p2Deferred.promise;
      },
    });

    const detail = createPersonDetailSession({ transport });
    const summary1 = makePerson(UUID_P1, '陈伯温');
    const summary2 = makePerson(UUID_P2, '林氏');

    detail.selectPerson(UUID_PROJECT, UUID_P1, summary1);
    detail.selectPerson(UUID_PROJECT, UUID_P1, summary1);
    assert.deepEqual(
      calls.map((c) => c.op),
      ['fetchPersonDetail', 'fetchPersonMediaLinks'],
    );

    // Switch immediately to P2 before P1 resolves
    detail.selectPerson(UUID_PROJECT, UUID_P2, summary2);
    assert.deepEqual(
      calls.map((c) => c.op),
      [
        'fetchPersonDetail',
        'fetchPersonMediaLinks',
        'fetchPersonDetail',
        'fetchPersonMediaLinks',
      ],
    );

    // Resolve P1 late -> must be dropped without polluting P2
    p1Deferred.resolve({
      person: makePerson(UUID_P1, '陈伯温（旧响应）', {
        attributes: [makeAttribute()],
      }),
    });
    await flushMicrotasks();
    assert.equal(detail.getSnapshot().personId, UUID_P2);
    assert.equal(detail.getSnapshot().person?.displayName, '林氏');
    assert.equal(detail.getSnapshot().attributes.length, 0);

    // Resolve P2 -> ready
    p2Deferred.resolve({
      person: makePerson(UUID_P2, '林氏完整', { names: [], events: [] }),
    });
    await flushMicrotasks();
    assert.equal(detail.getSnapshot().detailStatus, 'ready');
    assert.equal(detail.getSnapshot().person?.displayName, '林氏完整');
  });

  test('detail load failure preserves canvas summary and media, surfaces explicit error, and recovers on retryDetail', async () => {
    let shouldFailDetail = true;
    const { transport, calls } = createMemoryDetailTransport({
      async fetchPersonDetail(projectId, personId) {
        calls.push({ op: 'fetchPersonDetail', args: [projectId, personId] });
        if (shouldFailDetail) {
          throw new ApiError('档案服务暂时不可用', 'UNAVAILABLE', 503);
        }
        return {
          person: makePerson(personId, '陈伯温', {
            attributes: [makeAttribute()],
            names: [],
            events: [],
          }),
        };
      },
    });

    const detail = createPersonDetailSession({ transport });
    const summary = makePerson(UUID_P1, '陈伯温', { biography: '画布摘要传记' });
    detail.selectPerson(UUID_PROJECT, UUID_P1, summary);
    await flushMicrotasks();

    const failedSnap = detail.getSnapshot();
    assert.equal(failedSnap.detailStatus, 'error');
    assert.equal(failedSnap.detailError, '档案服务暂时不可用');
    assert.equal(failedSnap.person?.biography, '画布摘要传记');
    assert.equal(failedSnap.mediaStatus, 'ready');
    assert.equal(failedSnap.mediaItems.length, 1);

    // Retry detail only -> 0 extra media requests
    shouldFailDetail = false;
    const callsBeforeRetry = calls.length;
    await detail.retryDetail();
    const retryCalls = calls.slice(callsBeforeRetry);
    assert.deepEqual(
      retryCalls.map((c) => c.op),
      ['fetchPersonDetail'],
    );
    assert.equal(detail.getSnapshot().detailStatus, 'ready');
    assert.equal(detail.getSnapshot().detailError, null);
    assert.equal(detail.getSnapshot().attributes.length, 1);
  });

  test('media load failure isolates error to gallery without blocking archive or edits, and recovers on retryMedia', async () => {
    let shouldFailMedia = true;
    const { transport, calls } = createMemoryDetailTransport({
      async fetchPersonMediaLinks(projectId, personId) {
        calls.push({ op: 'fetchPersonMediaLinks', args: [projectId, personId] });
        if (shouldFailMedia) {
          throw new ApiError('图集加载超时', 'INTERNAL', 500);
        }
        return {
          items: [makeMediaItem(UUID_LINK_1, UUID_ASSET_1, 'projects/p/photo-1.jpg')],
        };
      },
    });

    const detail = createPersonDetailSession({ transport });
    detail.selectPerson(UUID_PROJECT, UUID_P1, makePerson(UUID_P1, '陈伯温'));
    await flushMicrotasks();

    const snap = detail.getSnapshot();
    assert.equal(snap.detailStatus, 'ready');
    assert.equal(snap.detailError, null);
    assert.equal(snap.attributes.length, 2);
    assert.equal(snap.mediaStatus, 'error');
    assert.equal(snap.mediaError, '图集加载超时');

    // External aggregate sync updates attributes cleanly while media is in error state
    detail.syncExternalPerson(
      makePerson(UUID_P1, '陈伯温', {
        version: 2,
        events: [],
        attributes: [
          ...snap.attributes,
          makeAttribute({ id: 'attr-new', kind: 'wechat', valuePlain: 'wx-123' }),
        ],
      }),
    );
    assert.equal(detail.getSnapshot().attributes.length, 3);
    assert.equal(detail.getSnapshot().person?.version, 2);

    // Retry media only -> 0 extra detail requests
    shouldFailMedia = false;
    const callsBeforeRetry = calls.length;
    await detail.retryMedia();
    const retryCalls = calls.slice(callsBeforeRetry);
    assert.deepEqual(
      retryCalls.map((c) => c.op),
      ['fetchPersonMediaLinks'],
    );
    assert.equal(detail.getSnapshot().mediaStatus, 'ready');
    assert.equal(detail.getSnapshot().mediaError, null);
    assert.equal(detail.getSnapshot().mediaItems.length, 1);
  });
});

describe('PersonDetail + LineageSession — portrait sync, non-topology vs topology reloads & silent catch removal', () => {
  test('initial load with selectedPersonId hydrates once (0 duplicate GET /persons/:id), and portrait changes sync locally with 0 PUT /aggregate and 0 GET /graph', async () => {
    const graph: LineageGraphPayload = {
      lineage: LINEAGE,
      persons: [makePerson(UUID_P1, '陈伯温'), makePerson(UUID_P2, '林氏')],
      relations: [],
      projections: [{ personId: UUID_P1, primaryPath: '0', generation: 0 }],
    };

    const { transport: detailTransport, calls } = createMemoryDetailTransport();
    const lineageTransport = createMemoryLineageTransport(
      graph,
      detailTransport,
      calls,
    );

    const detail = createPersonDetailSession({ transport: detailTransport });
    const session = createLineageSession({
      projectId: UUID_PROJECT,
      lineage: LINEAGE,
      clanSurname: '陈',
      selectedPersonId: UUID_P1,
      transport: lineageTransport,
      hydrateSelectedPerson: (personId, summary, opts) =>
        detail.hydrateFromCanvas(UUID_PROJECT, personId, summary, opts),
      onPersonUpdated: (updated) => detail.syncExternalPerson(updated),
    });
    detail.setCollaborators({
      onPersonSynced: (p) => session.syncPersonDetail(p),
      onAvatarChanged: (pid, avatar) => session.patchPersonAvatar(pid, avatar),
    });

    await session.loadCanvas();
    // Simulate LineagePage effect running after graph loads
    detail.selectPerson(
      UUID_PROJECT,
      UUID_P1,
      session.getSnapshot().persons[0] ?? null,
    );
    await flushMicrotasks();

    assert.equal(
      calls.filter((c) => c.op === 'fetchPersonDetail').length,
      1,
    );
    assert.equal(
      calls.filter((c) => c.op === 'fetchPersonMediaLinks').length,
      1,
    );
    const callsBaseline = calls.length;

    // 1. Set gallery item as avatar -> updates mediaItems, PersonDetail.person, and LineageSession node without PUT /aggregate or GET /graph
    const galleryItem = detail.getSnapshot().mediaItems[0]!;
    const setRes = await detail.setGalleryItemAsAvatar(galleryItem);
    assert.deepEqual(setRes, {
      avatarKey: 'photo-1.jpg',
      avatarAssetId: UUID_ASSET_1,
    });
    assert.equal(detail.getSnapshot().person?.avatarKey, 'photo-1.jpg');
    assert.equal(
      session.getSnapshot().persons.find((p) => p.id === UUID_P1)?.avatarKey,
      'photo-1.jpg',
    );
    assert.equal(
      session.getSnapshot().persons.find((p) => p.id === UUID_P1)?.version,
      3,
    );

    // 2. Upload cropped avatar -> updates locally
    const uploadedAvatar = await detail.uploadAndSetAvatar(
      new Blob(['img'], { type: 'image/jpeg' }),
      'image/jpeg',
    );
    assert.deepEqual(uploadedAvatar, {
      avatarKey: 'cropped.jpg',
      avatarAssetId: UUID_ASSET_2,
    });
    assert.equal(
      session.getSnapshot().persons.find((p) => p.id === UUID_P1)?.avatarAssetId,
      UUID_ASSET_2,
    );

    // 3. Delete active avatar link -> clears avatar on both PersonDetail and canvas node
    const delRes = await detail.deleteMediaLink(UUID_LINK_2);
    assert.equal(delRes.ok, true);
    assert.deepEqual(delRes.avatar, { avatarKey: null, avatarAssetId: null });
    assert.equal(detail.getSnapshot().person?.avatarKey, null);
    assert.equal(
      session.getSnapshot().persons.find((p) => p.id === UUID_P1)?.avatarKey,
      null,
    );

    // 4. Re-upload then removeActiveAvatar -> also clears locally
    await detail.uploadAndSetAvatar(
      new Blob(['img2'], { type: 'image/jpeg' }),
      'image/jpeg',
    );
    const removed = await detail.removeActiveAvatar();
    assert.deepEqual(removed, { avatarKey: null, avatarAssetId: null });
    assert.equal(
      session.getSnapshot().persons.find((p) => p.id === UUID_P1)?.avatarKey,
      null,
    );

    const portraitOps = calls.slice(callsBaseline).map((c) => c.op);
    assert.equal(portraitOps.includes('updatePersonAggregate'), false);
    assert.equal(portraitOps.includes('fetchGraph'), false);
    assert.equal(portraitOps.includes('fetchPersonsPage'), false);
  });

  test('non-topology edits sync both LineageSession and PersonDetail with 0 GET /graph; topology edits reload /graph', async () => {
    const graph: LineageGraphPayload = {
      lineage: LINEAGE,
      persons: [makePerson(UUID_P1, '陈伯温'), makePerson(UUID_P2, '林氏')],
      relations: [
        {
          id: UUID_REL_SPOUSE,
          projectId: UUID_PROJECT,
          fromPersonId: UUID_P1,
          toPersonId: UUID_P2,
          kind: 'spouse',
          fromRoleLabel: '夫',
          toRoleLabel: '妻',
          sortOrder: 0,
          isPrimary: false,
          note: null,
          createdAt: TS,
          updatedAt: TS,
        },
      ],
      projections: [],
    };
    const { transport: detailTransport, calls } = createMemoryDetailTransport();
    const lineageTransport = createMemoryLineageTransport(
      graph,
      detailTransport,
      calls,
      async (personId, payload) => ({
        person: makePerson(personId, '陈伯温', {
          version: payload.version + 1,
          biography: payload.person?.biography ?? '更新后传记',
          names: [],
          events: [
            {
              id: 'ev-couple-1',
              projectId: UUID_PROJECT,
              personId,
              relationId: UUID_REL_SPOUSE,
              type: 'marriage',
              structuredDate: null,
              structuredPlace: null,
              description: '联姻',
              metadata: null,
              sortOrder: 0,
              createdAt: TS,
              updatedAt: TS,
            },
          ],
        }),
        relations: [],
        projection: null,
      }),
    );

    const detail = createPersonDetailSession({ transport: detailTransport });
    const session = createLineageSession({
      projectId: UUID_PROJECT,
      lineage: LINEAGE,
      clanSurname: '陈',
      selectedPersonId: UUID_P1,
      transport: lineageTransport,
      hydrateSelectedPerson: (personId, summary, opts) =>
        detail.hydrateFromCanvas(UUID_PROJECT, personId, summary, opts),
      onPersonUpdated: (updated, mergedGraph) => {
        const focusedId = detail.getSnapshot().personId;
        if (!focusedId) return;
        const target =
          focusedId === updated.id
            ? updated
            : mergedGraph.persons.find((p) => p.id === focusedId) ?? null;
        if (target) detail.syncExternalPerson(target);
      },
    });
    detail.setCollaborators({
      onPersonSynced: (p) => session.syncPersonDetail(p),
      onAvatarChanged: (pid, avatar) => session.patchPersonAvatar(pid, avatar),
    });

    await session.loadCanvas();
    await flushMicrotasks();
    const baselineCalls = calls.length;

    // Non-topology biography + couple event edit -> 0 /graph reload, preserves loaded attributes
    const ok = await session.updatePersonAggregate(UUID_P1, {
      person: { biography: '新修传记' },
      events: {
        create: [
          {
            type: 'marriage',
            relationId: UUID_REL_SPOUSE,
            description: '联姻',
          },
        ],
      },
    });
    assert.equal(ok, true);
    const nonTopoOps = calls.slice(baselineCalls).map((c) => c.op);
    assert.deepEqual(nonTopoOps, ['updatePersonAggregate']);
    assert.equal(detail.getSnapshot().person?.biography, '新修传记');
    assert.equal(detail.getSnapshot().person?.version, 4);
    assert.equal(detail.getSnapshot().attributes.length, 2);

    // Switch focus to P2 (spouse) and hydrate, then edit couple event via P1 -> P2's PersonDetail stays synced
    detail.selectPerson(
      UUID_PROJECT,
      UUID_P2,
      session.getSnapshot().persons.find((p) => p.id === UUID_P2) ?? null,
    );
    await flushMicrotasks();
    session.setSelectedPersonId(UUID_P2);
    await session.updatePersonAggregate(UUID_P1, {
      events: {
        create: [
          {
            type: 'marriage',
            relationId: UUID_REL_SPOUSE,
            description: '补记婚事',
          },
        ],
      },
    });
    assert.equal(
      detail.getSnapshot().person?.events?.some((e) => e.description === '联姻'),
      true,
    );

    // Topology mutation (addRelative) reloads /graph
    const beforeTopoGraphCount = calls.filter((c) => c.op === 'fetchGraph').length;
    await session.addRelative(
      { relation: 'child', targetPerson: session.getSnapshot().persons[0]! },
      { surname: '陈', name: '新子', gender: 'male', status: 'living' },
      { selectCreated: true },
    );
    assert.equal(
      calls.filter((c) => c.op === 'fetchGraph').length,
      beforeTopoGraphCount + 1,
    );
  });
});

describe('PersonDetail — attribute CRUD & explicit failure without unhandled rejections', () => {
  afterEach(() => {
    resetApiTransportForTests();
  });

  test('attribute create/update/delete flow through LineageSession.updatePersonAggregate and keep version in lockstep for subsequent biography edit', async () => {
    let serverAttributes = [
      makeAttribute({ id: UUID_ATTR_1, kind: 'occupation', valuePlain: '进士' }),
      makeAttribute({ id: UUID_ATTR_PHONE, kind: 'phone', valuePlain: '13800001111' }),
    ];
    let serverVersion = 3;
    let serverBiography: string | null = '耕读传家';
    const seenVersions: number[] = [];

    const graph: LineageGraphPayload = {
      lineage: LINEAGE,
      persons: [makePerson(UUID_P1, '陈伯温')],
      relations: [],
      projections: [{ personId: UUID_P1, primaryPath: '0', generation: 0 }],
    };

    const { transport: detailTransport, calls } = createMemoryDetailTransport();
    const lineageTransport = createMemoryLineageTransport(
      graph,
      detailTransport,
      calls,
      async (personId, payload) => {
        seenVersions.push(payload.version);
        if (payload.version !== serverVersion) {
          throw new ApiError('版本冲突', 'VERSION_CONFLICT', 409);
        }
        serverVersion += 1;
        if (payload.attributes?.create) {
          for (const item of payload.attributes.create) {
            serverAttributes = [
              ...serverAttributes,
              makeAttribute({
                id: 'attr-new',
                personId,
                kind: item.kind,
                label: item.label ?? null,
                valuePlain: item.value,
              }),
            ];
          }
        }
        if (payload.attributes?.update) {
          for (const patch of payload.attributes.update) {
            serverAttributes = serverAttributes.map((attr) =>
              attr.id === patch.id
                ? {
                    ...attr,
                    ...(patch.label !== undefined ? { label: patch.label } : {}),
                    ...(patch.value !== undefined ? { valuePlain: patch.value } : {}),
                  }
                : attr,
            );
          }
        }
        if (payload.attributes?.deleteIds) {
          const toDelete = new Set(payload.attributes.deleteIds);
          serverAttributes = serverAttributes.filter((a) => !toDelete.has(a.id));
        }
        if (payload.person?.biography !== undefined) {
          serverBiography = payload.person.biography;
        }
        return {
          person: makePerson(personId, '陈伯温', {
            version: serverVersion,
            biography: serverBiography,
            biographyManual: payload.person?.biographyManual ?? true,
            names: [],
            events: [],
            attributes: serverAttributes,
          }),
          relations: [],
          projection: null,
        };
      },
    );

    const detail = createPersonDetailSession({ transport: detailTransport });
    const session = createLineageSession({
      projectId: UUID_PROJECT,
      lineage: LINEAGE,
      clanSurname: '陈',
      selectedPersonId: UUID_P1,
      transport: lineageTransport,
      hydrateSelectedPerson: (personId, summary, opts) =>
        detail.hydrateFromCanvas(UUID_PROJECT, personId, summary, opts),
      onPersonUpdated: (updated) => detail.syncExternalPerson(updated),
    });
    detail.setCollaborators({
      onPersonSynced: (p) => session.syncPersonDetail(p),
    });

    await session.loadCanvas();
    detail.selectPerson(UUID_PROJECT, UUID_P1, session.getSnapshot().persons[0]!);
    await flushMicrotasks();

    assert.equal(detail.getSnapshot().attributes.length, 2);

    // 1. Create attribute via unified aggregate seam
    const createdOk = await session.updatePersonAggregate(
      UUID_P1,
      buildAttributeCreateMutation({ kind: 'wechat', value: 'wx-123' }),
    );
    assert.equal(createdOk, true);
    assert.equal(detail.getSnapshot().attributes.length, 3);
    assert.equal(detail.getSnapshot().person?.version, 4);

    // 2. Update attribute via unified aggregate seam
    const updateMutation = buildAttributeUpdateMutation(UUID_ATTR_PHONE, {
      value: '13900009999',
    });
    assert.ok(updateMutation);
    const updatedOk = await session.updatePersonAggregate(UUID_P1, updateMutation);
    assert.equal(updatedOk, true);
    assert.equal(
      detail.getSnapshot().attributes.find((a) => a.id === UUID_ATTR_PHONE)?.valuePlain,
      '13900009999',
    );
    assert.equal(detail.getSnapshot().person?.version, 5);

    // 3. Delete attribute via unified aggregate seam
    const deletedOk = await session.updatePersonAggregate(
      UUID_P1,
      buildAttributeDeleteMutation(UUID_ATTR_PHONE),
    );
    assert.equal(deletedOk, true);
    assert.equal(detail.getSnapshot().attributes.length, 2);
    assert.equal(detail.getSnapshot().person?.version, 6);

    // 4. Subsequent biography edit carries version=4 -> zero VERSION_CONFLICT
    const bioOk = await session.updatePersonAggregate(UUID_P1, {
      person: { biography: '手工修订行传', biographyManual: true },
    });
    assert.equal(bioOk, true);
    assert.equal(detail.getSnapshot().person?.biography, '手工修订行传');
    assert.equal(detail.getSnapshot().person?.version, 7);
    assert.deepEqual(seenVersions, [3, 4, 5, 6]);

    detail.dispose();
  });

  test('deleteMediaLink and setGalleryItemAsAvatar record actionError without throwing unhandled rejections', async () => {
    const unhandled: unknown[] = [];
    const onUnhandled = (reason: unknown) => unhandled.push(reason);
    process.on('unhandledRejection', onUnhandled);

    try {
      const { transport } = createMemoryDetailTransport({
        async deleteMediaLink() {
          throw new ApiError('无权删除照片', 'FORBIDDEN', 403);
        },
        async createMediaLink() {
          throw new ApiError('肖像设置失败', 'CONFLICT', 409);
        },
      });
      const detail = createPersonDetailSession({ transport });
      detail.selectPerson(UUID_PROJECT, UUID_P1, makePerson(UUID_P1, '陈伯温'));
      await flushMicrotasks();

      const deleted = await detail.deleteMediaLink(UUID_LINK_1);
      assert.equal(deleted.ok, false);
      assert.equal(detail.getSnapshot().actionError, '无权删除照片');
      assert.equal(detail.getSnapshot().mediaItems.length, 1);

      const avatarResult = await detail.setGalleryItemAsAvatar(
        detail.getSnapshot().mediaItems[0]!,
      );
      assert.equal(avatarResult, null);
      assert.equal(detail.getSnapshot().actionError, '肖像设置失败');

      await flushMicrotasks();
      assert.deepEqual(unhandled, []);
      detail.dispose();
    } finally {
      process.off('unhandledRejection', onUnhandled);
    }
  });
});

describe('httpPersonDetailTransport — HTTP adapter seam', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    resetApiTransportForTests();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    resetApiTransportForTests();
  });

  test('maps all 5 transport operations to expected REST endpoints and methods', async () => {
    const captured: Array<{ url: string; method: string }> = [];
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      captured.push({ url: String(input), method: init?.method ?? 'GET' });
      return new Response(JSON.stringify({ ok: true, data: {} }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }) as typeof fetch;

    await httpPersonDetailTransport.fetchPersonDetail(UUID_PROJECT, UUID_P1);
    await httpPersonDetailTransport.fetchPersonMediaLinks(UUID_PROJECT, UUID_P1);
    await httpPersonDetailTransport.uploadMedia(
      UUID_PROJECT,
      new Blob(['x'], { type: 'image/png' }),
      'image/png',
    );
    await httpPersonDetailTransport.createMediaLink(UUID_PROJECT, {
      assetId: UUID_ASSET_1,
      targetType: 'person',
      targetId: UUID_P1,
      role: 'avatar',
    });
    await httpPersonDetailTransport.deleteMediaLink(UUID_PROJECT, UUID_LINK_1);

    assert.deepEqual(captured, [
      { url: `/api/v1/projects/${UUID_PROJECT}/persons/${UUID_P1}`, method: 'GET' },
      {
        url: `/api/v1/projects/${UUID_PROJECT}/persons/${UUID_P1}/media`,
        method: 'GET',
      },
      { url: `/api/v1/projects/${UUID_PROJECT}/media`, method: 'POST' },
      { url: `/api/v1/projects/${UUID_PROJECT}/media-links`, method: 'POST' },
      {
        url: `/api/v1/projects/${UUID_PROJECT}/media-links/${UUID_LINK_1}`,
        method: 'DELETE',
      },
    ]);
  });
});
