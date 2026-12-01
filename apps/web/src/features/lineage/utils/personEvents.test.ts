import assert from 'node:assert/strict';
import { describe, test } from 'vitest';
import type { GenealogyDate } from '../../date-input/date.types.ts';
import type { PersonRecord } from '../types.ts';
import {
  buildPersonalEvents,
  COUPLE_EVENT_TYPE_OPTIONS,
  EVENT_TYPE_LABELS,
  type EventEditContext,
  PERSONAL_EVENT_TYPE_OPTIONS,
  removePersonEvent,
  type UnifiedEventSubmitPayload,
  upsertPersonEvent,
} from './personEvents.ts';

function gregorianYear(year: number): GenealogyDate {
  return {
    schemaVersion: 1,
    kind: 'date',
    calendar: 'gregorian',
    qualifier: 'exact',
    precision: 'year',
    parts: { year },
  };
}

function phraseDate(text: string): GenealogyDate {
  return {
    schemaVersion: 1,
    kind: 'phrase',
    originalText: text,
  };
}

function makePerson(
  id: string,
  name: string,
  overrides: Partial<PersonRecord> = {}
): PersonRecord {
  return {
    id,
    branchId: 'branch-1',
    name,
    surname: '陈',
    gender: 'male',
    status: 'living',
    generation: 1,
    ...overrides,
  };
}

describe('personEvents — 事件词表、个人事件投影与增删改（ADR-0035 / ADR-0038）', () => {
  test('个人事件与夫妻事件词表严格分离并采用标准中文标签', () => {
    assert.deepEqual(
      PERSONAL_EVENT_TYPE_OPTIONS.map((o) => o.value),
      ['education', 'career', 'residence', 'other']
    );
    assert.deepEqual(
      PERSONAL_EVENT_TYPE_OPTIONS.map((o) => o.label),
      ['教育', '职业', '迁居', '其他']
    );
    assert.deepEqual(
      COUPLE_EVENT_TYPE_OPTIONS.map((o) => o.value),
      ['marriage', 'divorce']
    );
    assert.equal(EVENT_TYPE_LABELS.death, '去世');
    assert.equal(EVENT_TYPE_LABELS.burial, '葬事');
  });

  test('无事件时返回空数组', () => {
    const emptyPerson = makePerson('p-empty', '无事');
    assert.deepEqual(buildPersonalEvents(emptyPerson), []);
    assert.deepEqual(buildPersonalEvents({ ...emptyPerson, events: [] }), []);
  });

  test('仅保留个人可重复事件（过滤生卒葬与婚离）并按有年升序、缺年置后排序', () => {
    const person = makePerson('p-pe', '文昭', {
      status: 'deceased',
      birth: { structuredDate: gregorianYear(1950) },
      death: { structuredDate: gregorianYear(2020) },
      events: [
        { id: 'e-couple-m', type: 'marriage', relationId: 'rel-1', structuredDate: gregorianYear(1975), description: '结婚' },
        { id: 'e-couple-d', type: 'divorce', relationId: 'rel-1', structuredDate: gregorianYear(1985), description: '离婚' },
        { id: 'e-birth', type: 'birth', structuredDate: gregorianYear(1950), description: '出生' },
        { id: 'e-death', type: 'death', structuredDate: gregorianYear(2020), description: '去世' },
        { id: 'e-burial', type: 'burial', structuredDate: gregorianYear(2020), description: '安葬' },
        { id: 'e-undated-2', type: 'other', description: '修谱记', sortOrder: 5 },
        { id: 'e-undated-1', type: 'residence', structuredDate: phraseDate('中年'), description: '迁居贵阳', sortOrder: 2 },
        { id: 'e-career', type: 'career', structuredDate: gregorianYear(1978), description: '任工程师', sortOrder: 1 },
        { id: 'e-edu', type: 'education', structuredDate: gregorianYear(1968), description: '毕业于贵州大学', sortOrder: 0 },
      ],
    });

    const list = buildPersonalEvents(person);
    assert.deepEqual(
      list.map((e) => ({
        id: e.sourceId,
        type: e.eventType,
        title: e.title,
        ageLabel: e.ageLabel ?? null,
        desc: e.detailText ?? null,
      })),
      [
        { id: 'e-edu', type: 'education', title: '教育', ageLabel: '年龄 18', desc: '毕业于贵州大学' },
        { id: 'e-career', type: 'career', title: '职业', ageLabel: '年龄 28', desc: '任工程师' },
        { id: 'e-undated-1', type: 'residence', title: '迁居', ageLabel: null, desc: '迁居贵阳' },
        { id: 'e-undated-2', type: 'other', title: '其他', ageLabel: null, desc: '修谱记' },
      ]
    );
  });

  test('同年事件按类型序（教育→职业→迁居→其他）排序，越界年龄不展示', () => {
    const person = makePerson('p-same-year', '子明', {
      birth: { structuredDate: gregorianYear(1980) },
      events: [
        { id: 'e-other', type: 'other', structuredDate: gregorianYear(2005), description: '其他记事' },
        { id: 'e-res', type: 'residence', structuredDate: gregorianYear(2005), description: '迁居' },
        { id: 'e-career', type: 'career', structuredDate: gregorianYear(2005), description: '入职' },
        { id: 'e-edu', type: 'education', structuredDate: gregorianYear(2005), description: '毕业' },
        { id: 'e-before-birth', type: 'other', structuredDate: gregorianYear(1970), description: '早于出生年' },
        { id: 'e-over-130', type: 'other', structuredDate: gregorianYear(2120), description: '超过130岁' },
      ],
    });

    const list = buildPersonalEvents(person);
    assert.deepEqual(
      list.map((e) => ({ id: e.sourceId, ageLabel: e.ageLabel ?? null })),
      [
        { id: 'e-before-birth', ageLabel: null },
        { id: 'e-edu', ageLabel: '年龄 25' },
        { id: 'e-career', ageLabel: '年龄 25' },
        { id: 'e-res', ageLabel: '年龄 25' },
        { id: 'e-other', ageLabel: '年龄 25' },
        { id: 'e-over-130', ageLabel: null },
      ]
    );
  });

  test('单份夫妻事件与个人事件的创建、编辑与删除行为准确', () => {
    const target = makePerson('p-1', '陈夫');
    const makePayload = (
      relationId: string | undefined,
      description: string,
      type: UnifiedEventSubmitPayload['type']
    ): UnifiedEventSubmitPayload => ({
      type,
      structuredDate: null,
      structuredPlace: null,
      description,
      ...(relationId ? { relationId } : {}),
    });
    const makeCtx = (
      ctx: Omit<EventEditContext, 'initialEvent'>,
      initialEvent: UnifiedEventSubmitPayload
    ): EventEditContext => ({ ...ctx, initialEvent });

    const createPayload = makePayload('rel-1', '初婚', 'marriage');
    const created = upsertPersonEvent(
      target,
      [target],
      createPayload,
      makeCtx(
        { mode: 'create', sourceKind: 'couple_event', scope: 'couple', targetPersonId: target.id },
        createPayload
      )
    ).events?.[0];
    assert.equal(created?.relationId, 'rel-1');

    const withEvent = { ...target, events: [created!] };
    const editPayload = makePayload('rel-1', '补记成婚地点', 'marriage');
    const edited = upsertPersonEvent(
      withEvent,
      [withEvent],
      editPayload,
      makeCtx(
        { mode: 'edit', sourceKind: 'couple_event', scope: 'couple', sourceId: created!.id, targetPersonId: target.id },
        editPayload
      )
    ).events?.[0];
    assert.equal(edited?.id, created?.id);
    assert.equal(edited?.description, '补记成婚地点');

    const removed = removePersonEvent(
      { ...target, events: [edited!] },
      [target],
      makeCtx(
        { mode: 'edit', sourceKind: 'couple_event', scope: 'couple', sourceId: edited!.id, targetPersonId: target.id, canDelete: true },
        editPayload
      )
    );
    assert.deepEqual(removed?.events, []);

    const personalPayload = makePayload(undefined, '毕业于贵州大学', 'education');
    const personal = upsertPersonEvent(
      target,
      [target],
      personalPayload,
      makeCtx(
        { mode: 'create', sourceKind: 'custom_event', scope: 'personal', targetPersonId: target.id },
        personalPayload
      )
    ).events?.[0];
    assert.equal('relationId' in (personal ?? {}), false);
  });
});
