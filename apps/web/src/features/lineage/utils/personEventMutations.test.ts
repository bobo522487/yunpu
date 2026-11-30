import assert from 'node:assert/strict';
import { test } from 'vitest';
import type { PersonRecord } from '../types.ts';
import {
  applyCoupleMarriageEvent,
  applyUnifiedEventToPerson,
  type EventEditContext,
  type UnifiedEventSubmitPayload,
} from './personEventMutations.ts';

function makePerson(id: string, name: string, gender: 'male' | 'female'): PersonRecord {
  return {
    id,
    branchId: 'branch-1',
    name,
    gender,
    status: 'living',
    generation: 1,
  };
}

const payload = (
  relationId: string | undefined,
  description = '成婚',
): UnifiedEventSubmitPayload => ({
  type: 'marriage',
  structuredDate: null,
  structuredPlace: null,
  description,
  ...(relationId ? { relationId } : {}),
});

const editContext = (
  context: Omit<EventEditContext, 'initialEvent'>,
  initialEvent: UnifiedEventSubmitPayload
): EventEditContext => ({ ...context, initialEvent });

test('applyUnifiedEventToPerson round-trips relationId on create and edit', () => {
  const target = makePerson('p-1', '陈夫', 'male');
  const createPayload = payload('rel-1');
  const created = applyUnifiedEventToPerson(
    target,
    [target],
    createPayload,
    editContext({ mode: 'create', targetPersonId: target.id }, createPayload),
  ).events?.[0];

  assert.equal(created?.relationId, 'rel-1');

  const withEvent = { ...target, events: [created!] };
  const editPayload = payload('rel-1', '再婚');
  const edited = applyUnifiedEventToPerson(
    withEvent,
    [withEvent],
    editPayload,
    editContext(
      { mode: 'edit', sourceId: created!.id, targetPersonId: target.id },
      editPayload,
    ),
  ).events?.[0];

  assert.equal(edited?.id, created?.id);
  assert.equal(edited?.relationId, 'rel-1');
  assert.equal(edited?.description, '再婚');

  const unrelatedPayload = payload(undefined);
  const unrelated = applyUnifiedEventToPerson(
    target,
    [target],
    unrelatedPayload,
    editContext({ mode: 'create', targetPersonId: target.id }, unrelatedPayload),
  ).events?.[0];
  assert.equal('relationId' in (unrelated ?? {}), false);
});

test('applyCoupleMarriageEvent edits real endpoint event IDs and never fabricates legacy couple IDs', () => {
  const partner: PersonRecord = {
    ...makePerson('p-1', '陈夫', 'male'),
    events: [{ id: 'real-husband-event', type: 'marriage', description: '旧婚', relationId: 'rel-1' }],
  };
  const spouse: PersonRecord = {
    ...makePerson('p-2', '林妻', 'female'),
    events: [{ id: 'real-wife-event', type: 'marriage', description: '旧婚', relationId: 'rel-1' }],
  };

  const updated = applyCoupleMarriageEvent(
    [partner, spouse],
    {
      relationId: 'rel-1',
      partnerId: partner.id,
      spouseId: spouse.id,
      partnerEventId: 'real-husband-event',
      spouseEventId: 'real-wife-event',
    },
    payload('rel-1'),
    editContext({ mode: 'edit', targetPersonId: partner.id }, payload('rel-1')),
  );

  assert.deepEqual(
    updated.map((p) => p.events?.map((e) => ({ id: e.id, relationId: e.relationId }))),
    [
      [{ id: 'real-husband-event', relationId: 'rel-1' }],
      [{ id: 'real-wife-event', relationId: 'rel-1' }],
    ],
  );

  const created = applyCoupleMarriageEvent(
    [makePerson('p-3', '新夫', 'male'), makePerson('p-4', '新妻', 'female')],
    {
      relationId: 'rel-2',
      partnerId: 'p-3',
      spouseId: 'p-4',
    },
    payload('rel-2'),
    editContext({ mode: 'create', targetPersonId: 'p-3' }, payload('rel-2')),
  );
  const ids = created.flatMap((p) => (p.events ?? []).map((e) => e.id));
  assert.equal(ids.length, 2);
  assert.equal(
    ids.some((id) => id.startsWith('ev-marriage-') || id.startsWith('ev-divorce-')),
    false,
  );
  assert.deepEqual(
    created.map((p) => p.events?.[0]?.relationId),
    ['rel-2', 'rel-2'],
  );
});
