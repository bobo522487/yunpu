import { describe, expect, it } from 'vitest';
import type { PersonRecord } from '../types';
import {
  buildCoupleDivorceEventId,
  buildCoupleMarriageEventId,
  findCoupleLifecycleEvents,
} from '../utils/personMarriageEvents';
import { normalizeEventType } from '../utils/personNormalization';
import {
  buildPersonTimelineEvents,
  EVENT_TYPE_LABELS,
  EVENT_TYPE_OPTIONS,
} from '../utils/personTimeline';
import { buildLineageGraphIndex } from './lineageGraphIndex';
import { derivePersonFamilyModel } from './personFamilyModel';

function makePerson(overrides: Partial<PersonRecord> & { id: string }): PersonRecord {
  return {
    branchId: 'branch-1',
    name: '测试',
    gender: 'male',
    status: 'living',
    generation: 1,
    fatherId: null,
    ...overrides,
  };
}

describe('divorce event type & timeline integration (T3)', () => {
  it('recognizes divorce as a first-class PersonEventType in normalization and timeline labels', () => {
    expect(normalizeEventType('divorce')).toBe('divorce');
    expect(EVENT_TYPE_LABELS.divorce).toBe('离婚');
    expect(EVENT_TYPE_OPTIONS.some((opt) => opt.value === 'divorce')).toBe(true);
  });

  it('includes divorce events in buildPersonTimelineEvents with 离婚 title', () => {
    const father = makePerson({
      id: 'p-1',
      surname: '陈',
      name: '兴恕',
      birth: {
        structuredDate: {
          schemaVersion: 1,
          kind: 'date',
          calendar: 'gregorian',
          qualifier: 'exact',
          precision: 'year',
          parts: { year: 1943 },
        },
      },
      events: [
        {
          id: 'ev-div-1',
          type: 'divorce',
          structuredDate: {
            schemaVersion: 1,
            kind: 'date',
            calendar: 'gregorian',
            qualifier: 'exact',
            precision: 'year',
            parts: { year: 1985 },
          },
          description: '与张宗仙离异',
        },
      ],
    });

    const timeline = buildPersonTimelineEvents(father, [father], '陈');
    const divorceEntry = timeline.find((ev) => ev.eventType === 'divorce');
    expect(divorceEntry).toBeDefined();
    expect(divorceEntry?.title).toBe('离婚');
    expect(divorceEntry?.yearLabel).toBe('1985');
  });
});

describe('findCoupleLifecycleEvents (T3)', () => {
  it('resolves both marriage and divorce summaries for a couple without cross-spouse leakage', () => {
    const husband = makePerson({
      id: 'p-h',
      surname: '陈',
      name: '兴恕',
      events: [
        {
          id: buildCoupleMarriageEventId('p-h', 'p-w1'),
          type: 'marriage',
          structuredDate: {
            schemaVersion: 1,
            kind: 'date',
            calendar: 'gregorian',
            qualifier: 'exact',
            precision: 'year',
            parts: { year: 1970 },
          },
          structuredPlace: {
            schemaVersion: 1,
            kind: 'phrase',
            originalText: '贵州贵阳',
          },
        },
        {
          id: buildCoupleDivorceEventId('p-h', 'p-w1'),
          type: 'divorce',
          structuredDate: {
            schemaVersion: 1,
            kind: 'date',
            calendar: 'gregorian',
            qualifier: 'exact',
            precision: 'year',
            parts: { year: 1985 },
          },
        },
        {
          id: buildCoupleMarriageEventId('p-h', 'p-w2'),
          type: 'marriage',
          structuredDate: {
            schemaVersion: 1,
            kind: 'date',
            calendar: 'gregorian',
            qualifier: 'exact',
            precision: 'year',
            parts: { year: 1988 },
          },
          description: '与李梅再婚',
        },
      ],
    });
    const wife1 = makePerson({
      id: 'p-w1',
      surname: '张',
      name: '宗仙',
      gender: 'female',
      spouseOfId: 'p-h',
      siblingOrder: 1,
    });
    const wife2 = makePerson({
      id: 'p-w2',
      surname: '李',
      name: '梅',
      gender: 'female',
      spouseOfId: 'p-h',
      siblingOrder: 2,
    });

    const couple1 = findCoupleLifecycleEvents(husband, wife1, 2, '陈');
    expect(couple1.marriage?.label).toBe('结婚');
    expect(couple1.marriage?.summaryText).toBe('1970年 · 贵州贵阳');
    expect(couple1.divorce?.label).toBe('离婚');
    expect(couple1.divorce?.summaryText).toBe('1985年');

    const couple2 = findCoupleLifecycleEvents(husband, wife2, 2, '陈');
    expect(couple2.marriage?.summaryText).toBe('1988年');
    expect(couple2.divorce).toBeUndefined();
  });

  it('omits both marriage and divorce when no event exists for the couple', () => {
    const husband = makePerson({ id: 'p-h', surname: '陈', name: '兴恕' });
    const wife = makePerson({
      id: 'p-w',
      surname: '张',
      name: '宗仙',
      gender: 'female',
      spouseOfId: 'p-h',
    });

    const events = findCoupleLifecycleEvents(husband, wife, 1, '陈');
    expect(events.marriage).toBeUndefined();
    expect(events.divorce).toBeUndefined();
  });
});

describe('derivePersonFamilyModel (T3)', () => {
  it('returns hasAnyFamily = false for an isolated person with no spouse, children, parents, or siblings', () => {
    const solo = makePerson({ id: 'p-solo', surname: '陈', name: '始祖' });
    const model = derivePersonFamilyModel(solo, [solo], '陈');
    expect(model.hasSpouseOrChildren).toBe(false);
    expect(model.hasParentsOrSiblings).toBe(false);
    expect(model.hasAnyFamily).toBe(false);
    expect(model.coupleUnits).toHaveLength(0);
    expect(model.parentUnit).toBeNull();
  });

  it('hides parents group when only spouse/children exist and buckets children per spouse', () => {
    const father = makePerson({ id: 'p-f', surname: '陈', name: '兴恕' });
    const wife1 = makePerson({
      id: 'p-w1',
      surname: '张',
      name: '宗仙',
      gender: 'female',
      spouseOfId: 'p-f',
      siblingOrder: 1,
    });
    const wife2 = makePerson({
      id: 'p-w2',
      surname: '李',
      name: '梅',
      gender: 'female',
      spouseOfId: 'p-f',
      siblingOrder: 2,
    });
    const child1 = makePerson({
      id: 'p-c1',
      surname: '陈',
      name: '洪',
      generation: 2,
      fatherId: 'p-f',
      motherId: 'p-w1',
      siblingOrder: 1,
    });
    const child2 = makePerson({
      id: 'p-c2',
      surname: '陈',
      name: '波',
      generation: 2,
      fatherId: 'p-f',
      motherId: 'p-w2',
      siblingOrder: 2,
    });
    const all = [father, wife1, wife2, child1, child2];

    const model = derivePersonFamilyModel(father, all, '陈');
    expect(model.hasSpouseOrChildren).toBe(true);
    expect(model.hasParentsOrSiblings).toBe(false);
    expect(model.hasAnyFamily).toBe(true);
    expect(model.coupleUnits).toHaveLength(2);
    expect(model.coupleUnits[0].bottomItem?.personId).toBe('p-w1');
    expect(model.coupleUnits[0].children.map((c) => c.personId)).toEqual(['p-c1']);
    expect(model.coupleUnits[1].bottomItem?.personId).toBe('p-w2');
    expect(model.coupleUnits[1].children.map((c) => c.personId)).toEqual(['p-c2']);
  });

  it('shows only parents/siblings group when a child has no spouse or children', () => {
    const father = makePerson({ id: 'p-f', surname: '陈', name: '兴恕' });
    const mother = makePerson({
      id: 'p-m',
      surname: '张',
      name: '宗仙',
      gender: 'female',
      spouseOfId: 'p-f',
    });
    const child1 = makePerson({
      id: 'p-c1',
      surname: '陈',
      name: '洪',
      generation: 2,
      fatherId: 'p-f',
      motherId: 'p-m',
      siblingOrder: 1,
    });
    const child2 = makePerson({
      id: 'p-c2',
      surname: '陈',
      name: '波',
      generation: 2,
      fatherId: 'p-f',
      motherId: 'p-m',
      siblingOrder: 2,
    });
    const all = [father, mother, child1, child2];

    const model = derivePersonFamilyModel(child2, all, '陈');
    expect(model.hasSpouseOrChildren).toBe(false);
    expect(model.hasParentsOrSiblings).toBe(true);
    expect(model.hasAnyFamily).toBe(true);
    expect(model.parentUnit?.topItem.personId).toBe('p-f');
    expect(model.parentUnit?.bottomItem?.personId).toBe('p-m');
    expect(model.parentUnit?.children.map((c) => c.personId)).toEqual(['p-c1', 'p-c2']);
    expect(model.parentUnit?.children[1].isFocus).toBe(true);
    expect(model.parentUnit?.children[1].genderLabel).toBe('男');
  });

  it('supports single parent without spouse and omits empty children list cleanly', () => {
    const mother = makePerson({
      id: 'p-m',
      surname: '林',
      name: '婉',
      gender: 'female',
    });
    const child = makePerson({
      id: 'p-c',
      surname: '陈',
      name: '明',
      generation: 2,
      fatherId: null,
      motherId: 'p-m',
    });
    const model = derivePersonFamilyModel(child, [mother, child], '陈');
    expect(model.hasParentsOrSiblings).toBe(true);
    expect(model.parentUnit?.topItem.personId).toBe('p-m');
    expect(model.parentUnit?.bottomItem).toBeUndefined();
  });
});

describe('derivePersonFamilyModel with LineageGraphIndex (P2-T2 / #31)', () => {
  it('places motherless children in an independent group instead of attributing them to the first spouse', () => {
    const father = makePerson({ id: 'p-f', surname: '陈', name: '伯温', gender: 'male' });
    const wife = makePerson({ id: 'p-w', surname: '林', name: '氏', gender: 'female' });
    const childWithMother = makePerson({ id: 'p-c1', surname: '陈', name: '长子', gender: 'male', generation: 2 });
    const motherlessChild = makePerson({ id: 'p-c2', surname: '陈', name: '次子', gender: 'male', generation: 2 });

    const graphIndex = buildLineageGraphIndex({
      persons: [father, wife, childWithMother, motherlessChild].map((x) => ({ id: x.id })),
      relations: [
        {
          id: 'rel-sp-1',
          fromPersonId: 'p-f',
          toPersonId: 'p-w',
          kind: 'spouse',
          isPrimary: false,
          fromRoleLabel: '夫',
          toRoleLabel: '妻',
          sortOrder: 0,
        },
        {
          id: 'rel-fc-1',
          fromPersonId: 'p-f',
          toPersonId: 'p-c1',
          kind: 'biological_parent',
          isPrimary: true,
          fromRoleLabel: '父',
          toRoleLabel: '子',
          sortOrder: 0,
        },
        {
          id: 'rel-mc-1',
          fromPersonId: 'p-w',
          toPersonId: 'p-c1',
          kind: 'biological_parent',
          isPrimary: false,
          fromRoleLabel: '母',
          toRoleLabel: '子',
          sortOrder: 0,
        },
        {
          id: 'rel-fc-2',
          fromPersonId: 'p-f',
          toPersonId: 'p-c2',
          kind: 'biological_parent',
          isPrimary: true,
          fromRoleLabel: '父',
          toRoleLabel: '子',
          sortOrder: 1,
        },
      ],
    });

    const model = derivePersonFamilyModel(
      father,
      [father, wife, childWithMother, motherlessChild],
      '陈',
      graphIndex
    );

    expect(model.coupleUnits).toHaveLength(2);
    expect(model.coupleUnits[0]?.bottomItem?.personId).toBe('p-w');
    expect(model.coupleUnits[0]?.children.map((c) => c.personId)).toEqual(['p-c1']);
    expect(model.coupleUnits[1]?.bottomItem).toBeUndefined();
    expect(model.coupleUnits[1]?.unitLabel).toBe('未关联另一方父母的子女');
    expect(model.coupleUnits[1]?.children.map((c) => c.personId)).toEqual(['p-c2']);
  });

  it('displays both biological and ritual_heir fathers as separate parent units and badges heir children', () => {
    const bioFather = makePerson({ id: 'p-bio', surname: '陈', name: '生父', gender: 'male' });
    const ritualFather = makePerson({ id: 'p-ritual', surname: '陈', name: '嗣父', gender: 'male' });
    const heir = makePerson({ id: 'p-heir', surname: '陈', name: '嗣子', gender: 'male', generation: 2 });

    const graphIndex = buildLineageGraphIndex({
      persons: [bioFather, ritualFather, heir].map((x) => ({ id: x.id })),
      relations: [
        {
          id: 'rel-bio',
          fromPersonId: 'p-bio',
          toPersonId: 'p-heir',
          kind: 'biological_parent',
          isPrimary: false,
          fromRoleLabel: '生父',
          toRoleLabel: '子',
          sortOrder: 0,
        },
        {
          id: 'rel-ritual',
          fromPersonId: 'p-ritual',
          toPersonId: 'p-heir',
          kind: 'ritual_heir',
          isPrimary: true,
          fromRoleLabel: '嗣父',
          toRoleLabel: '嗣子',
          sortOrder: 1,
        },
      ],
    });

    // 子女视角：生父家庭与嗣父家庭双卡片展示
    const heirModel = derivePersonFamilyModel(
      heir,
      [bioFather, ritualFather, heir],
      '陈',
      graphIndex
    );
    expect(heirModel.parentUnits).toHaveLength(2);
    expect(heirModel.parentUnits.map((u) => u.topItem.personId).sort()).toEqual([
      'p-bio',
      'p-ritual',
    ]);
    expect(
      heirModel.parentUnits.find((u) => u.topItem.personId === 'p-ritual')?.unitLabel
    ).toContain('嗣父母');

    // 嗣父视角：子女列表带「过继」徽章
    const ritualModel = derivePersonFamilyModel(
      ritualFather,
      [bioFather, ritualFather, heir],
      '陈',
      graphIndex
    );
    expect(ritualModel.coupleUnits[0]?.children[0]?.personId).toBe('p-heir');
    expect(ritualModel.coupleUnits[0]?.children[0]?.badges).toContain('过继');
  });

  it('displays native parents for a spouse person naturally without spouseOfId blocking', () => {
    const husband = makePerson({ id: 'p-h', surname: '陈', name: '兴恕', gender: 'male', generation: 2 });
    const wife = makePerson({ id: 'p-w', surname: '林', name: '玉兰', gender: 'female', generation: 2 });
    const wifeFather = makePerson({ id: 'p-wf', surname: '林', name: '外祖', gender: 'male', generation: 1 });

    const graphIndex = buildLineageGraphIndex({
      persons: [husband, wife, wifeFather].map((x) => ({ id: x.id })),
      relations: [
        {
          id: 'rel-sp',
          fromPersonId: 'p-h',
          toPersonId: 'p-w',
          kind: 'spouse',
          isPrimary: false,
          fromRoleLabel: '夫',
          toRoleLabel: '妻',
          sortOrder: 0,
        },
        {
          id: 'rel-wf',
          fromPersonId: 'p-wf',
          toPersonId: 'p-w',
          kind: 'biological_parent',
          isPrimary: true,
          fromRoleLabel: '父',
          toRoleLabel: '女',
          sortOrder: 0,
        },
      ],
    });

    const wifeModel = derivePersonFamilyModel(
      wife,
      [husband, wife, wifeFather],
      '陈',
      graphIndex
    );
    expect(wifeModel.parentUnits).toHaveLength(1);
    expect(wifeModel.parentUnits[0]?.topItem.personId).toBe('p-wf');
    expect(wifeModel.coupleUnits).toHaveLength(1);
    expect(wifeModel.coupleUnits[0]?.bottomItem?.personId).toBe('p-h');
  });

  it('resolves marriage and divorce lifecycle events strictly by relationId without description string guessing', () => {
    const husband = makePerson({ id: 'p-h', surname: '陈', name: '兴恕', gender: 'male' });
    const wife1 = makePerson({ id: 'p-w1', surname: '张', name: '氏', gender: 'female' });
    const wife2 = makePerson({ id: 'p-w2', surname: '李', name: '氏', gender: 'female' });

    const graphIndex = buildLineageGraphIndex({
      persons: [husband, wife1, wife2].map((x) => ({ id: x.id })),
      relations: [
        {
          id: 'rel-sp-1',
          fromPersonId: 'p-h',
          toPersonId: 'p-w1',
          kind: 'spouse',
          isPrimary: false,
          fromRoleLabel: '夫',
          toRoleLabel: '原配',
          sortOrder: 0,
        },
        {
          id: 'rel-sp-2',
          fromPersonId: 'p-h',
          toPersonId: 'p-w2',
          kind: 'spouse',
          isPrimary: false,
          fromRoleLabel: '夫',
          toRoleLabel: '继室',
          sortOrder: 1,
        },
      ],
      events: [
        {
          id: 'ev-m-1',
          personId: 'p-h',
          relationId: 'rel-sp-1',
          type: 'marriage',
          structuredDate: {
            schemaVersion: 1,
            kind: 'date',
            calendar: 'gregorian',
            qualifier: 'exact',
            precision: 'year',
            parts: { year: 1965 },
          },
          description: '',
        },
        {
          id: 'ev-d-1',
          personId: 'p-h',
          relationId: 'rel-sp-1',
          type: 'divorce',
          structuredDate: {
            schemaVersion: 1,
            kind: 'date',
            calendar: 'gregorian',
            qualifier: 'exact',
            precision: 'year',
            parts: { year: 1972 },
          },
          description: '',
        },
        {
          id: 'ev-m-2',
          personId: 'p-h',
          relationId: 'rel-sp-2',
          type: 'marriage',
          structuredDate: {
            schemaVersion: 1,
            kind: 'date',
            calendar: 'gregorian',
            qualifier: 'exact',
            precision: 'year',
            parts: { year: 1975 },
          },
          description: '',
        },
      ],
    });

    const model = derivePersonFamilyModel(
      husband,
      [husband, wife1, wife2],
      '陈',
      graphIndex
    );
    expect(model.coupleUnits[0]?.lifecycleEvents.marriage?.dateText).toContain('1965');
    expect(model.coupleUnits[0]?.lifecycleEvents.divorce?.dateText).toContain('1972');
    expect(model.coupleUnits[1]?.lifecycleEvents.marriage?.dateText).toContain('1975');
    expect(model.coupleUnits[1]?.lifecycleEvents.divorce).toBeUndefined();
  });
});
