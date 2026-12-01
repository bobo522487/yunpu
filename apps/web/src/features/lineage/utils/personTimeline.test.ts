import assert from 'node:assert/strict';
import { describe, test } from 'vitest';
import type { GenealogyDate } from '../../date-input/date.types.ts';
import { buildLineageGraphIndex } from '../domain/lineageGraphIndex.ts';
import type { PersonRecord } from '../types.ts';
import {
  buildPersonalEvents,
  buildPersonTimelineEvents,
  COUPLE_EVENT_TYPE_OPTIONS,
  EVENT_TYPE_LABELS,
  PERSONAL_EVENT_TYPE_OPTIONS,
} from './personTimeline.ts';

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
  overrides: Partial<PersonRecord> = {},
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

describe('personTimeline (ADR-0035)', () => {
  test('事件词表与新增作用域选项严格分离，去世与葬事文案区分', () => {
    assert.equal(EVENT_TYPE_LABELS.death, '去世');
    assert.equal(EVENT_TYPE_LABELS.burial, '葬事');
    assert.equal(EVENT_TYPE_LABELS.marriage, '结婚');
    assert.equal(EVENT_TYPE_LABELS.divorce, '离婚');

    assert.deepEqual(
      PERSONAL_EVENT_TYPE_OPTIONS.map((o) => o.value),
      ['education', 'career', 'residence', 'other'],
    );
    assert.deepEqual(
      COUPLE_EVENT_TYPE_OPTIONS.map((o) => o.value),
      ['marriage', 'divorce'],
    );
  });

  test('同一对配偶支持多条结婚/离婚事件投影，且无记录时不生成空壳婚姻节点', () => {
    const husband = makePerson('p-h', '明远', {
      birth: { structuredDate: gregorianYear(1965) },
    });
    const wife1 = makePerson('p-w1', '林氏', { gender: 'female', surname: '林' });
    const wife2 = makePerson('p-w2', '王氏', { gender: 'female', surname: '王' });

    const graphIndex = buildLineageGraphIndex({
      persons: [
        { id: husband.id },
        { id: wife1.id },
        { id: wife2.id },
      ],
      relations: [
        {
          id: 'rel-1',
          fromPersonId: husband.id,
          toPersonId: wife1.id,
          kind: 'spouse',
          isPrimary: false,
          fromRoleLabel: null,
          toRoleLabel: null,
          sortOrder: 0,
        },
        {
          id: 'rel-2',
          fromPersonId: husband.id,
          toPersonId: wife2.id,
          kind: 'spouse',
          isPrimary: false,
          fromRoleLabel: null,
          toRoleLabel: null,
          sortOrder: 1,
        },
      ],
      events: [
        {
          id: 'ev-m1',
          personId: null,
          relationId: 'rel-1',
          type: 'marriage',
          structuredDate: gregorianYear(1990),
          description: '初婚',
        },
        {
          id: 'ev-d1',
          personId: null,
          relationId: 'rel-1',
          type: 'divorce',
          structuredDate: gregorianYear(1995),
          description: '离异',
        },
        {
          id: 'ev-m2',
          personId: null,
          relationId: 'rel-1',
          type: 'marriage',
          structuredDate: gregorianYear(1998),
          description: '复婚',
        },
      ],
    });

    const timeline = buildPersonTimelineEvents(
      husband,
      [husband, wife1, wife2],
      '陈',
      graphIndex,
    );

    const coupleItems = timeline.filter((e) => e.sourceKind === 'couple_event');
    assert.deepEqual(
      coupleItems.map((e) => ({
        id: e.sourceId,
        type: e.eventType,
        title: e.title,
        year: e.yearLabel,
        relationId: e.relationId,
      })),
      [
        { id: 'ev-m1', type: 'marriage', title: '结婚', year: '1990', relationId: 'rel-1' },
        { id: 'ev-d1', type: 'divorce', title: '离婚', year: '1995', relationId: 'rel-1' },
        { id: 'ev-m2', type: 'marriage', title: '结婚', year: '1998', relationId: 'rel-1' },
      ],
    );
    // rel-2 无婚离事件，不应生成空壳条目
    assert.equal(
      timeline.some((e) => e.relationId === 'rel-2'),
      false,
    );
  });

  test('子女出生作为衍生事件标记为只读并携带跳转目标', () => {
    const father = makePerson('p-f', '父', {
      birth: { structuredDate: gregorianYear(1960) },
    });
    const daughter = makePerson('p-c', '女', {
      gender: 'female',
      birth: { structuredDate: gregorianYear(1988) },
    });

    const graphIndex = buildLineageGraphIndex({
      persons: [{ id: father.id }, { id: daughter.id }],
      relations: [
        {
          id: 'rel-fc',
          fromPersonId: father.id,
          toPersonId: daughter.id,
          kind: 'biological_parent',
          isPrimary: true,
          fromRoleLabel: null,
          toRoleLabel: null,
          sortOrder: 0,
        },
      ],
    });

    const timeline = buildPersonTimelineEvents(
      father,
      [father, daughter],
      '陈',
      graphIndex,
    );
    const childEv = timeline.find((e) => e.sourceKind === 'child_birth');
    assert.ok(childEv);
    assert.equal(childEv.isReadOnly, true);
    assert.equal(childEv.jumpPersonId, daughter.id);
    assert.equal(childEv.title, '女儿出生');
  });

  test('缺年事件严格按「出生 → 有公历年中间事件 → 无公历年中间事件 → 去世 → 葬事」排序', () => {
    const ancestor = makePerson('p-anc', '始祖', {
      status: 'deceased',
      birth: { structuredDate: phraseDate('明万历年间') },
      death: {
        structuredDate: phraseDate('明末'),
        structuredBurialDate: phraseDate('清初'),
        structuredBurialPlace: {
          schemaVersion: 1,
          kind: 'phrase',
          originalText: '会稽山',
        },
      },
      events: [
        {
          id: 'ev-undated-1',
          type: 'residence',
          structuredDate: phraseDate('早年'),
          description: '迁居绍兴',
        },
        {
          id: 'ev-dated-1620',
          type: 'career',
          structuredDate: gregorianYear(1620),
          description: '任县丞',
        },
        {
          id: 'ev-dated-1605',
          type: 'education',
          structuredDate: gregorianYear(1605),
          description: '入县学',
        },
        {
          id: 'ev-undated-2',
          type: 'other',
          description: '修祠堂',
        },
      ],
    });

    const graphIndex = buildLineageGraphIndex({
      persons: [{ id: ancestor.id }],
      relations: [],
    });

    const timeline = buildPersonTimelineEvents(
      ancestor,
      [ancestor],
      '陈',
      graphIndex,
    );

    assert.deepEqual(
      timeline.map((e) => ({
        sourceKind: e.sourceKind,
        type: e.eventType,
        title: e.title,
        desc: e.description ?? null,
      })),
      [
        { sourceKind: 'birth', type: 'birth', title: '出生', desc: null },
        { sourceKind: 'custom_event', type: 'education', title: '教育', desc: '入县学' },
        { sourceKind: 'custom_event', type: 'career', title: '职业', desc: '任县丞' },
        { sourceKind: 'custom_event', type: 'residence', title: '迁居', desc: '迁居绍兴' },
        { sourceKind: 'custom_event', type: 'other', title: '其他', desc: '修祠堂' },
        { sourceKind: 'death', type: 'death', title: '去世', desc: null },
        { sourceKind: 'burial', type: 'burial', title: '葬事', desc: null },
      ],
    );
  });

  test('buildPersonalEvents 仅保留个人可重复事件并按有年升序、缺年置后排序（ADR-0038）', () => {
    const person = makePerson('p-pe', '文昭', {
      status: 'deceased',
      birth: { structuredDate: gregorianYear(1950) },
      death: { structuredDate: gregorianYear(2020) },
      events: [
        { id: 'e-couple', type: 'marriage', relationId: 'rel-1', structuredDate: gregorianYear(1975), description: '结婚' },
        { id: 'e-vital', type: 'burial', structuredDate: gregorianYear(2020), description: '安葬' },
        { id: 'e-undated', type: 'residence', structuredDate: phraseDate('中年'), description: '迁居贵阳', sortOrder: 2 },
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
        { id: 'e-undated', type: 'residence', title: '迁居', ageLabel: null, desc: '迁居贵阳' },
      ],
    );
  });
});
