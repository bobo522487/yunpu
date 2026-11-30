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
          id: 'ev-m2',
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
