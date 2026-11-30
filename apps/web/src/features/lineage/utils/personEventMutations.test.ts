import assert from 'node:assert/strict';
import { test } from 'vitest';
import type { PersonRecord } from '../types.ts';
import {
  applyUnifiedEventToPerson,
  type EventEditContext,
  removeUnifiedEventFromPerson,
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
  type: UnifiedEventSubmitPayload['type'] = 'marriage',
): UnifiedEventSubmitPayload => ({
  type,
  structuredDate: null,
  structuredPlace: null,
  description,
  ...(relationId ? { relationId } : {}),
});

const editContext = (
  context: Omit<EventEditContext, 'initialEvent'>,
  initialEvent: UnifiedEventSubmitPayload,
): EventEditContext => ({ ...context, initialEvent });

test('单份夫妻事件创建、编辑与删除仅操作绑定 relationId 的权威记录', () => {
  const target = makePerson('p-1', '陈夫', 'male');
  const createPayload = payload('rel-1', '初婚', 'marriage');
  const created = applyUnifiedEventToPerson(
    target,
    [target],
    createPayload,
    editContext(
      { mode: 'create', sourceKind: 'couple_event', scope: 'couple', targetPersonId: target.id },
      createPayload,
    ),
  ).events?.[0];

  assert.equal(created?.relationId, 'rel-1');
  assert.equal(created?.type, 'marriage');

  const withEvent = { ...target, events: [created!] };
  const editPayload = payload('rel-1', '补记成婚地点', 'marriage');
  const edited = applyUnifiedEventToPerson(
    withEvent,
    [withEvent],
    editPayload,
    editContext(
      {
        mode: 'edit',
        sourceKind: 'couple_event',
        scope: 'couple',
        sourceId: created!.id,
        targetPersonId: target.id,
      },
      editPayload,
    ),
  ).events?.[0];

  assert.equal(edited?.id, created?.id);
  assert.equal(edited?.relationId, 'rel-1');
  assert.equal(edited?.description, '补记成婚地点');

  // 删除夫妻事件通过 sourceKind='couple_event' 与 sourceId 精准移除
  const removed = removeUnifiedEventFromPerson(
    { ...target, events: [edited!] },
    [target],
    editContext(
      {
        mode: 'edit',
        sourceKind: 'couple_event',
        scope: 'couple',
        sourceId: edited!.id,
        targetPersonId: target.id,
        canDelete: true,
      },
      editPayload,
    ),
  );
  assert.deepEqual(removed?.events, []);

  // 普通个人事件不携带 relationId
  const personalPayload = payload(undefined, '入县学', 'education');
  const personal = applyUnifiedEventToPerson(
    target,
    [target],
    personalPayload,
    editContext(
      { mode: 'create', sourceKind: 'custom_event', scope: 'personal', targetPersonId: target.id },
      personalPayload,
    ),
  ).events?.[0];
  assert.equal('relationId' in (personal ?? {}), false);
});

test('生卒葬事件不通过时间线直接删除（ADR-0035）', () => {
  const deceased: PersonRecord = {
    ...makePerson('p-2', '先祖', 'male'),
    status: 'deceased',
    death: {
      structuredBurialPlace: {
        schemaVersion: 1,
        kind: 'phrase',
        originalText: '会稽山',
      },
    },
  };
  const dummy = payload(undefined, '', 'burial');
  const res = removeUnifiedEventFromPerson(
    deceased,
    [deceased],
    editContext(
      { mode: 'edit', sourceKind: 'burial', targetPersonId: deceased.id },
      dummy,
    ),
  );
  assert.equal(res, null);
});
