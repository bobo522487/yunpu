import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'vitest';
import { resetApiTransportForTests } from '../../lib/api.ts';
import { mergePersonDetailIntoGraph } from './domain/lineageDtoAdapters.ts';
import { getPersonAliasItems } from './utils/personAliases.ts';
import { getPersonGivenName } from './utils/personDisplay.ts';
import type { LineageDto, LineageGraphPayload, PersonDto } from './api.ts';
import { httpLineageTransport } from './domain/lineageSession.ts';

const originalFetch = globalThis.fetch;

const LINEAGE: LineageDto = {
  id: 'lin-1',
  projectId: 'proj-1',
  folderId: null,
  name: '义门陈氏总世系',
  surname: '陈',
  hallName: '义门堂',
  progenitor: '陈旺',
  startGeneration: 1,
  region: null,
  seq: 0,
  version: 1,
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
};

function makePersonDto(
  id: string,
  displayName: string,
  overrides: Partial<PersonDto> = {},
): PersonDto {
  return {
    id,
    projectId: 'proj-1',
    lineageId: 'lin-1',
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
    version: 1,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
    ...overrides,
  };
}

beforeEach(() => {
  resetApiTransportForTests();
});

afterEach(() => {
  globalThis.fetch = originalFetch;
  resetApiTransportForTests();
});

test('httpLineageTransport.fetchGraph loads full lineage via /lineages/:id/graph (ADR-0084)', async () => {
  const requestedUrls: string[] = [];
  const p1 = makePersonDto('p-1', '陈旺', { relationTitle: '始祖' });

  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = String(input);
    requestedUrls.push(url);
    const payload: LineageGraphPayload = {
      lineage: LINEAGE,
      persons: [p1],
      relations: [],
      projections: [{ personId: 'p-1', primaryPath: '0', generation: 0 }],
    };
    return new Response(JSON.stringify({ ok: true, data: payload }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  }) as typeof fetch;

  const result = await httpLineageTransport.fetchGraph('proj-1', 'lin-1');
  assert.equal(result.persons.length, 1);
  assert.deepEqual(requestedUrls, ['/api/v1/projects/proj-1/lineages/lin-1/graph']);
});

test('mergePersonDetailIntoGraph hydrates events and names for selected person without mutating others', () => {
  const light = makePersonDto('p-1', '张');
  const blank = makePersonDto('p-2', '', { surname: null });
  const graph: LineageGraphPayload = {
    lineage: LINEAGE,
    persons: [light, blank],
    relations: [],
    projections: [
      { personId: 'p-1', primaryPath: '0', generation: 0 },
      { personId: 'p-2', primaryPath: '1', generation: 0 },
    ],
  };

  const detail = makePersonDto('p-1', '张', {
    names: [
      {
        id: 'n-alias',
        projectId: 'proj-1',
        personId: 'p-1',
        kind: 'courtesy',
        value: '子敬',
        surname: null,
        romanizedSurname: null,
        romanizedName: null,
        romanizedSuffix: null,
        label: '字',
        isPrimary: false,
        createdAt: '2026-01-01T00:00:00Z',
        updatedAt: '2026-01-01T00:00:00Z',
      },
    ],
    events: [
      {
        id: 'ev-1',
        projectId: 'proj-1',
        personId: 'p-1',
        relationId: null,
        metadata: null,
        type: 'career',
        structuredDate: null,
        structuredPlace: null,
        description: '任县令',
        sortOrder: 0,
        createdAt: '2026-01-01T00:00:00Z',
        updatedAt: '2026-01-01T00:00:00Z',
      },
    ],
  });

  const merged = mergePersonDetailIntoGraph(graph, detail);
  const p1 = merged.persons.find((r) => r.id === 'p-1');
  const p2 = merged.persons.find((r) => r.id === 'p-2');

  assert.equal(p1?.events?.[0]?.description, '任县令');
  assert.equal(getPersonAliasItems(p1)[0]?.name, '子敬');
  assert.equal(getPersonGivenName(p2), '');
});
