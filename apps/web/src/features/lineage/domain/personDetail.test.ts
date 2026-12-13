import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, test, vi } from 'vitest';
import type {
  MediaAssetDto,
  MediaLinkDto,
  PersonAddressDto,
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
  createPersonDetailSession,
  httpPersonDetailTransport,
  PII_REVEAL_TTL_SECONDS,
  type PersonDetailTransportPort,
} from './personDetail.ts';

const UUID_PROJECT = '00000000-0000-4000-8000-000000000088';
const UUID_LINEAGE = '00000000-0000-4000-8000-000000000099';
const UUID_P1 = '00000000-0000-4000-8000-000000000001';
const UUID_P2 = '00000000-0000-4000-8000-000000000002';
const UUID_REL_SPOUSE = '00000000-0000-4000-8000-000000000011';
const UUID_ATTR_1 = '00000000-0000-4000-8000-000000000031';
const UUID_ATTR_PII = '00000000-0000-4000-8000-000000000032';
const UUID_ADDR_1 = '00000000-0000-4000-8000-000000000041';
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
    isEncrypted: false,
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

function makeAddress(
  overrides: Partial<PersonAddressDto> = {},
): PersonAddressDto {
  return {
    id: UUID_ADDR_1,
    projectId: UUID_PROJECT,
    personId: UUID_P1,
    kind: 'current',
    place: {
      schemaVersion: 1,
      kind: 'structured',
      country: '中国',
      province: '江西省',
      city: '九江市',
      district: '德安县',
    },
    streetLine: '义门路1号',
    postalCode: null,
    isPrimary: true,
    visibility: 'clan',
    validFrom: null,
    validTo: null,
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
        id: UUID_ATTR_PII,
        kind: 'id_card',
        valuePlain: '3604**********1234',
        isEncrypted: true,
        visibility: 'editors_only',
      }),
    ],
    addresses: [makeAddress()],
  });
  const defaultDetail2 = makePerson(UUID_P2, '林氏', {
    surname: '林',
    sex: 'female',
    names: [],
    events: [],
    attributes: [],
    addresses: [],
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
    async createAttribute(projectId, personId, payload) {
      calls.push({ op: 'createAttribute', args: [projectId, personId, payload] });
      return {
        attribute: makeAttribute({
          id: 'attr-new',
          personId,
          kind: payload.kind,
          label: payload.label ?? null,
          valuePlain: payload.value,
        }),
      };
    },
    async updateAttribute(projectId, personId, attributeId, payload) {
      calls.push({
        op: 'updateAttribute',
        args: [projectId, personId, attributeId, payload],
      });
      return {
        attribute: makeAttribute({
          id: attributeId,
          personId,
          kind: 'id_card',
          isEncrypted: true,
          valuePlain: '3604**********9999',
        }),
      };
    },
    async deleteAttribute(projectId, personId, attributeId) {
      calls.push({
        op: 'deleteAttribute',
        args: [projectId, personId, attributeId],
      });
      return { ok: true };
    },
    async revealAttribute(projectId, personId, attributeId) {
      calls.push({
        op: 'revealAttribute',
        args: [projectId, personId, attributeId],
      });
      return {
        id: attributeId,
        kind: 'id_card',
        value: '360426199001011234',
      };
    },
    async createAddress(projectId, personId, payload) {
      calls.push({ op: 'createAddress', args: [projectId, personId, payload] });
      return {
        address: makeAddress({
          id: 'addr-new',
          personId,
          kind: payload.kind,
          streetLine: payload.streetLine ?? null,
          isPrimary: Boolean(payload.isPrimary),
        }),
      };
    },
    async updateAddress(projectId, personId, addressId, payload) {
      calls.push({
        op: 'updateAddress',
        args: [projectId, personId, addressId, payload],
      });
      return {
        address: makeAddress({
          id: addressId,
          personId,
          streetLine: payload.streetLine ?? '新地址',
        }),
      };
    },
    async deleteAddress(projectId, personId, addressId) {
      calls.push({ op: 'deleteAddress', args: [projectId, personId, addressId] });
      return { ok: true };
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
    async fetchPersonsPage(projectId, options) {
      calls.push({ op: 'fetchPersonsPage', args: [projectId, options] });
      return { persons: graph.persons, nextCursor: null };
    },
    async fetchSubgraph(projectId, options) {
      calls.push({ op: 'fetchSubgraph', args: [projectId, options] });
      return {
        rootPersonId: options.rootPersonId ?? graph.persons[0]?.id ?? null,
        persons: graph.persons,
        relations: graph.relations,
        hasMoreAncestors: false,
        hasMoreDescendants: false,
      };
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
            addresses: [makeAddress()],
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

    // Editing attributes remains fully functional while media is in error state
    const created = await detail.createAttribute({
      kind: 'wechat',
      value: 'wx-123',
    });
    assert.ok(created);
    assert.equal(detail.getSnapshot().attributes.length, 3);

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

    // Non-topology biography + couple event edit -> 0 /graph reload, preserves loaded attributes/addresses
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
    const beforeTopoGraphCount = calls.filter((c) => c.op === 'fetchSubgraph').length;
    await session.addRelative(
      { relation: 'child', targetPerson: session.getSnapshot().persons[0]! },
      { surname: '陈', name: '新子', gender: 'male', status: 'living' },
      { selectCreated: true },
    );
    assert.equal(
      calls.filter((c) => c.op === 'fetchSubgraph').length,
      beforeTopoGraphCount + 1,
    );
  });
});

describe('PersonDetail — 30s PII reveal timer, async race discard & explicit failure without unhandled rejections', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-06-01T00:00:00.000Z'));
  });

  afterEach(() => {
    vi.useRealTimers();
    resetApiTransportForTests();
  });

  test('reveals PII for 30s with 1s countdown, auto-remasks on expiry, and clears on update/delete', async () => {
    const { transport } = createMemoryDetailTransport();
    const detail = createPersonDetailSession({ transport });
    detail.selectPerson(UUID_PROJECT, UUID_P1, makePerson(UUID_P1, '陈伯温'));
    await vi.advanceTimersByTimeAsync(0);

    const revealedOk = await detail.toggleRevealAttribute(UUID_ATTR_PII);
    assert.equal(revealedOk, true);
    assert.equal(
      detail.getSnapshot().revealed[UUID_ATTR_PII]?.value,
      '360426199001011234',
    );
    const startNow = detail.getSnapshot().nowMs;

    await vi.advanceTimersByTimeAsync(1000);
    assert.equal(detail.getSnapshot().nowMs, startNow + 1000);

    // Advance remainder to 30s -> auto-remasked
    await vi.advanceTimersByTimeAsync(PII_REVEAL_TTL_SECONDS * 1000 - 1000);
    assert.equal(detail.getSnapshot().revealed[UUID_ATTR_PII], undefined);

    // Reveal again, then updateAttribute -> immediately clears plaintext
    await detail.toggleRevealAttribute(UUID_ATTR_PII);
    assert.ok(detail.getSnapshot().revealed[UUID_ATTR_PII]);
    await detail.updateAttribute(UUID_ATTR_PII, { value: '360426199001019999' });
    assert.equal(detail.getSnapshot().revealed[UUID_ATTR_PII], undefined);

    // Reveal again, then deleteAttribute -> immediately clears plaintext
    await detail.toggleRevealAttribute(UUID_ATTR_PII);
    assert.ok(detail.getSnapshot().revealed[UUID_ATTR_PII]);
    await detail.deleteAttribute(UUID_ATTR_PII);
    assert.equal(detail.getSnapshot().revealed[UUID_ATTR_PII], undefined);

    detail.dispose();
  });

  test('discards in-flight toggleRevealAttribute response when switching person, closing drawer, or disposing', async () => {
    const reveal1 = createDeferred<{ id: string; kind: 'id_card'; value: string }>();
    const reveal2 = createDeferred<{ id: string; kind: 'id_card'; value: string }>();
    const reveal3 = createDeferred<{ id: string; kind: 'id_card'; value: string }>();
    let revealCall = 0;

    const { transport } = createMemoryDetailTransport({
      async revealAttribute() {
        revealCall += 1;
        if (revealCall === 1) return reveal1.promise;
        if (revealCall === 2) return reveal2.promise;
        return reveal3.promise;
      },
    });

    const detail = createPersonDetailSession({ transport });

    // Scenario A: switch person while reveal is in flight
    detail.selectPerson(UUID_PROJECT, UUID_P1, makePerson(UUID_P1, '陈伯温'));
    await vi.advanceTimersByTimeAsync(0);
    const p1RevealPromise = detail.toggleRevealAttribute(UUID_ATTR_PII);
    detail.selectPerson(UUID_PROJECT, UUID_P2, makePerson(UUID_P2, '林氏'));
    reveal1.resolve({ id: UUID_ATTR_PII, kind: 'id_card', value: 'SECRET-P1' });
    assert.equal(await p1RevealPromise, false);
    assert.deepEqual(detail.getSnapshot().revealed, {});

    // Scenario B: close drawer (selectPerson null) while reveal is in flight
    await vi.advanceTimersByTimeAsync(0);
    const p2RevealPromise = detail.toggleRevealAttribute(UUID_ATTR_PII);
    detail.selectPerson(UUID_PROJECT, null, null);
    reveal2.resolve({ id: UUID_ATTR_PII, kind: 'id_card', value: 'SECRET-P2' });
    assert.equal(await p2RevealPromise, false);
    assert.deepEqual(detail.getSnapshot().revealed, {});

    // Scenario C: dispose() while reveal is in flight
    detail.selectPerson(UUID_PROJECT, UUID_P1, makePerson(UUID_P1, '陈伯温'));
    await vi.advanceTimersByTimeAsync(0);
    const disposeRevealPromise = detail.toggleRevealAttribute(UUID_ATTR_PII);
    detail.dispose();
    reveal3.resolve({ id: UUID_ATTR_PII, kind: 'id_card', value: 'SECRET-DISPOSED' });
    assert.equal(await disposeRevealPromise, false);
    assert.deepEqual(detail.getSnapshot().revealed, {});
    assert.equal(vi.getTimerCount(), 0);

    // Scenario D: StrictMode reactivate() after dispose() + stale failed reveal does not clear active revealingId
    const staleFail = createDeferred<{ id: string; kind: 'id_card'; value: string }>();
    const activeSuccess = createDeferred<{ id: string; kind: 'id_card'; value: string }>();
    let seqCall = 0;
    const { transport: raceTransport } = createMemoryDetailTransport({
      async revealAttribute() {
        seqCall += 1;
        return seqCall === 1 ? staleFail.promise : activeSuccess.promise;
      },
    });
    const strictDetail = createPersonDetailSession({ transport: raceTransport });
    strictDetail.reactivate();
    strictDetail.dispose();
    strictDetail.reactivate();
    strictDetail.selectPerson(UUID_PROJECT, UUID_P1, makePerson(UUID_P1, '陈伯温'));
    await vi.advanceTimersByTimeAsync(0);

    const firstTry = strictDetail.toggleRevealAttribute(UUID_ATTR_PII);
    strictDetail.hideRevealed(UUID_ATTR_PII);
    const secondTry = strictDetail.toggleRevealAttribute(UUID_ATTR_PII);
    assert.equal(strictDetail.getSnapshot().revealingId, UUID_ATTR_PII);

    staleFail.reject(new ApiError('旧请求超时', 'UNAVAILABLE', 503));
    assert.equal(await firstTry, false);
    // Stale failure must not overwrite actionError or clear the active second request's revealingId
    assert.equal(strictDetail.getSnapshot().actionError, null);
    assert.equal(strictDetail.getSnapshot().revealingId, UUID_ATTR_PII);

    activeSuccess.resolve({ id: UUID_ATTR_PII, kind: 'id_card', value: 'STRICT-OK' });
    assert.equal(await secondTry, true);
    assert.equal(strictDetail.getSnapshot().revealed[UUID_ATTR_PII]?.value, 'STRICT-OK');
    strictDetail.dispose();
  });

  test('deleteAttribute and setGalleryItemAsAvatar record actionError without throwing unhandled rejections', async () => {
    const unhandled: unknown[] = [];
    const onUnhandled = (reason: unknown) => unhandled.push(reason);
    process.on('unhandledRejection', onUnhandled);

    try {
      const { transport } = createMemoryDetailTransport({
        async deleteAttribute() {
          throw new ApiError('无权删除证件', 'FORBIDDEN', 403);
        },
        async createMediaLink() {
          throw new ApiError('肖像设置失败', 'CONFLICT', 409);
        },
      });
      const detail = createPersonDetailSession({ transport });
      detail.selectPerson(UUID_PROJECT, UUID_P1, makePerson(UUID_P1, '陈伯温'));
      await vi.advanceTimersByTimeAsync(0);

      const deleted = await detail.deleteAttribute(UUID_ATTR_1);
      assert.equal(deleted, false);
      assert.equal(detail.getSnapshot().actionError, '无权删除证件');
      assert.equal(detail.getSnapshot().attributes.length, 2);

      const avatarResult = await detail.setGalleryItemAsAvatar(
        detail.getSnapshot().mediaItems[0]!,
      );
      assert.equal(avatarResult, null);
      assert.equal(detail.getSnapshot().actionError, '肖像设置失败');

      await vi.advanceTimersByTimeAsync(0);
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

  test('maps all 12 transport operations to expected REST endpoints and methods', async () => {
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
    await httpPersonDetailTransport.createAttribute(UUID_PROJECT, UUID_P1, {
      kind: 'phone',
      value: '13800000000',
    });
    await httpPersonDetailTransport.updateAttribute(
      UUID_PROJECT,
      UUID_P1,
      UUID_ATTR_1,
      { value: '13900000000' },
    );
    await httpPersonDetailTransport.deleteAttribute(
      UUID_PROJECT,
      UUID_P1,
      UUID_ATTR_1,
    );
    await httpPersonDetailTransport.revealAttribute(
      UUID_PROJECT,
      UUID_P1,
      UUID_ATTR_PII,
    );
    await httpPersonDetailTransport.createAddress(UUID_PROJECT, UUID_P1, {
      kind: 'current',
      streetLine: '十号院',
    });
    await httpPersonDetailTransport.updateAddress(
      UUID_PROJECT,
      UUID_P1,
      UUID_ADDR_1,
      { streetLine: '十二号院' },
    );
    await httpPersonDetailTransport.deleteAddress(
      UUID_PROJECT,
      UUID_P1,
      UUID_ADDR_1,
    );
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
      {
        url: `/api/v1/projects/${UUID_PROJECT}/persons/${UUID_P1}/attributes`,
        method: 'POST',
      },
      {
        url: `/api/v1/projects/${UUID_PROJECT}/persons/${UUID_P1}/attributes/${UUID_ATTR_1}`,
        method: 'PATCH',
      },
      {
        url: `/api/v1/projects/${UUID_PROJECT}/persons/${UUID_P1}/attributes/${UUID_ATTR_1}`,
        method: 'DELETE',
      },
      {
        url: `/api/v1/projects/${UUID_PROJECT}/persons/${UUID_P1}/attributes/${UUID_ATTR_PII}/reveal`,
        method: 'POST',
      },
      {
        url: `/api/v1/projects/${UUID_PROJECT}/persons/${UUID_P1}/addresses`,
        method: 'POST',
      },
      {
        url: `/api/v1/projects/${UUID_PROJECT}/persons/${UUID_P1}/addresses/${UUID_ADDR_1}`,
        method: 'PATCH',
      },
      {
        url: `/api/v1/projects/${UUID_PROJECT}/persons/${UUID_P1}/addresses/${UUID_ADDR_1}`,
        method: 'DELETE',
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
