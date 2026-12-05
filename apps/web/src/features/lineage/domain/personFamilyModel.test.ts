import { describe, expect, it } from 'vitest';
import {
  buildLineageGraphIndex,
  type IndexPersonEvent,
  type IndexRelation,
  type LineageGraphIndex,
} from './lineageGraphIndex';
import {
  derivePersonFamilyModel,
  lifecycleEventsFromRelation,
} from './personFamilyModel';
import type { PersonRecord } from '../types';

function makePerson(overrides: Partial<PersonRecord> & { id: string }): PersonRecord {
  return {
    branchId: 'branch-1',
    name: overrides.id,
    gender: 'unknown',
    status: 'deceased',
    generation: 1,
    ...overrides,
  };
}

function makeRelation(
  id: string,
  fromPersonId: string,
  toPersonId: string,
  kind: IndexRelation['kind'],
  isPrimary: boolean,
  fromRoleLabel: string,
  toRoleLabel: string,
  sortOrder = 0
): IndexRelation {
  return {
    id,
    fromPersonId,
    toPersonId,
    kind,
    isPrimary,
    fromRoleLabel,
    toRoleLabel,
    sortOrder,
  };
}

function makeEvent(
  id: string,
  personId: string,
  relationId: string | null,
  type: IndexPersonEvent['type'],
  year: number
): IndexPersonEvent {
  return {
    id,
    personId,
    relationId,
    type,
    structuredDate: {
      schemaVersion: 1,
      kind: 'date',
      calendar: 'gregorian',
      qualifier: 'exact',
      precision: 'year',
      parts: { year },
    },
    description: '',
  };
}

function makeIndex(
  persons: PersonRecord[],
  relations: IndexRelation[] = [],
  events: IndexPersonEvent[] = []
): LineageGraphIndex {
  return buildLineageGraphIndex({
    persons: persons.map(({ id }) => ({ id })),
    relations,
    events,
  });
}

describe('lifecycleEventsFromRelation (relationId-only)', () => {
  it('extracts marriage/divorce from real relation events and ignores description guessing', () => {
    const husband = makePerson({ id: 'p-h', surname: '陈', name: '兴恕', gender: 'male' });
    const wife1 = makePerson({ id: 'p-w1', surname: '张', name: '氏', gender: 'female' });
    const wife2 = makePerson({ id: 'p-w2', surname: '李', name: '氏', gender: 'female' });
    const relM1 = makeRelation('rel-m1', 'p-h', 'p-w1', 'spouse', false, '夫', '原配', 0);
    const relM2 = makeRelation('rel-m2', 'p-h', 'p-w2', 'spouse', false, '夫', '继室', 1);
    const graphIndex = makeIndex(
      [husband, wife1, wife2],
      [relM1, relM2],
      [
        makeEvent('ev-m-1', 'p-h', relM1.id, 'marriage', 1965),
        makeEvent('ev-d-1', 'p-h', relM1.id, 'divorce', 1972),
        makeEvent('ev-m-2', 'p-h', relM2.id, 'marriage', 1975),
        {
          ...makeEvent('ev-orphan', 'p-h', null, 'marriage', 1990),
          relationId: null,
          description: '与张氏结婚',
        },
      ]
    );

    const events1 = lifecycleEventsFromRelation(graphIndex, relM1.id);
    expect(events1.marriage?.dateText).toContain('1965');
    expect(events1.divorce?.dateText).toContain('1972');

    const events2 = lifecycleEventsFromRelation(graphIndex, relM2.id);
    expect(events2.marriage?.dateText).toContain('1975');
    expect(events2.divorce).toBeUndefined();

    expect(lifecycleEventsFromRelation(graphIndex, undefined)).toEqual({});
    expect(lifecycleEventsFromRelation(graphIndex, 'rel-unknown')).toEqual({});
  });

  it('returns summaries with the canonical labels and no synthetic couple event IDs', () => {
    const husband = makePerson({ id: 'p-h', surname: '陈', name: '兴恕', gender: 'male' });
    const wife = makePerson({ id: 'p-w', surname: '张', name: '氏', gender: 'female' });
    const rel = makeRelation('rel-spouse-only', 'p-h', 'p-w', 'spouse', false, '夫', '妻');
    const graphIndex = makeIndex(
      [husband, wife],
      [rel],
      [
        { ...makeEvent('ev-m', 'p-h', rel.id, 'marriage', 1980), description: '成婚' },
        { ...makeEvent('ev-d', 'p-h', rel.id, 'divorce', 1990), description: '离异' },
      ]
    );

    const events = lifecycleEventsFromRelation(graphIndex, rel.id);
    expect(events.marriage?.label).toBe('结婚');
    expect(events.divorce?.label).toBe('离婚');
    expect(events.marriage?.description).toBe('成婚');
    expect(events.divorce?.description).toBe('离异');
  });
});

describe('derivePersonFamilyModel with LineageGraphIndex', () => {
  it('shows no family for an isolated person', () => {
    const solo = makePerson({ id: 'solo', surname: '陈', name: '独' });
    const model = derivePersonFamilyModel(solo, [solo], '陈', makeIndex([solo]));
    expect(model.hasAnyFamily).toBe(false);
    expect(model.coupleUnits).toHaveLength(0);
    expect(model.parentUnits).toHaveLength(0);
    expect(model.parentUnit).toBeNull();
  });

  it('uses spouse relations for couple units and parent relations for children', () => {
    const father = makePerson({ id: 'p-f', surname: '陈', name: '兴恕', gender: 'male' });
    const wife1 = makePerson({ id: 'p-w1', surname: '张', name: '氏', gender: 'female' });
    const wife2 = makePerson({ id: 'p-w2', surname: '李', name: '氏', gender: 'female' });
    const child1 = makePerson({ id: 'p-c1', surname: '陈', name: '洪', generation: 2, gender: 'male' });
    const child2 = makePerson({ id: 'p-c2', surname: '陈', name: '波', generation: 2, gender: 'male' });
    const all = [father, wife1, wife2, child1, child2];
    const relW1 = makeRelation('rel-w1', father.id, wife1.id, 'spouse', false, '夫', '原配', 0);
    const relW2 = makeRelation('rel-w2', father.id, wife2.id, 'spouse', false, '夫', '继室', 1);
    const graphIndex = makeIndex(all, [
      relW1,
      relW2,
      makeRelation('rel-c1-f', father.id, child1.id, 'biological_parent', true, '父', '子'),
      makeRelation('rel-c1-w1', wife1.id, child1.id, 'biological_parent', false, '母', '子'),
      makeRelation('rel-c2-f', father.id, child2.id, 'biological_parent', true, '父', '子'),
      makeRelation('rel-c2-w2', wife2.id, child2.id, 'biological_parent', false, '母', '子'),
    ]);

    const model = derivePersonFamilyModel(father, all, '陈', graphIndex);
    expect(model.hasSpouseOrChildren).toBe(true);
    expect(model.hasParentsOrSiblings).toBe(false);
    expect(model.hasAnyFamily).toBe(true);
    expect(model.coupleUnits).toHaveLength(2);
    expect(model.coupleUnits[0].relationId).toBe(relW1.id);
    expect(model.coupleUnits[0].bottomItem?.personId).toBe('p-w1');
    expect(model.coupleUnits[0].children.map((c) => c.personId)).toEqual(['p-c1']);
    expect(model.coupleUnits[1].relationId).toBe(relW2.id);
    expect(model.coupleUnits[1].bottomItem?.personId).toBe('p-w2');
    expect(model.coupleUnits[1].children.map((c) => c.personId)).toEqual(['p-c2']);
  });

  it('shows only parents/siblings group when a child has no spouse or children', () => {
    const father = makePerson({ id: 'p-f', surname: '陈', name: '兴恕', gender: 'male' });
    const mother = makePerson({ id: 'p-m', surname: '张', name: '宗仙', gender: 'female' });
    const child1 = makePerson({ id: 'p-c1', surname: '陈', name: '洪', generation: 2, gender: 'male' });
    const child2 = makePerson({ id: 'p-c2', surname: '陈', name: '波', generation: 2, gender: 'male' });
    const all = [father, mother, child1, child2];
    const graphIndex = makeIndex(all, [
      makeRelation('rel-parents', father.id, mother.id, 'spouse', false, '夫', '妻'),
      makeRelation('rel-c1-f', father.id, child1.id, 'biological_parent', true, '父', '子'),
      makeRelation('rel-c1-m', mother.id, child1.id, 'biological_parent', false, '母', '子'),
      makeRelation('rel-c2-f', father.id, child2.id, 'biological_parent', true, '父', '子'),
      makeRelation('rel-c2-m', mother.id, child2.id, 'biological_parent', false, '母', '子'),
    ]);

    const model = derivePersonFamilyModel(child2, all, '陈', graphIndex);
    expect(model.hasSpouseOrChildren).toBe(false);
    expect(model.hasParentsOrSiblings).toBe(true);
    expect(model.hasAnyFamily).toBe(true);
    expect(model.parentUnit?.topItem.personId).toBe('p-f');
    expect(model.parentUnit?.bottomItem?.personId).toBe('p-m');
    expect(model.parentUnit?.children.map((c) => c.personId)).toEqual(['p-c1', 'p-c2']);
    expect(model.parentUnit?.children[1].isFocus).toBe(true);
    expect(model.parentUnit?.children[1].genderLabel).toBe('男');
  });

  it('supports a single parent without spouse', () => {
    const mother = makePerson({ id: 'p-m', surname: '林', name: '婉', gender: 'female' });
    const child = makePerson({ id: 'p-c', surname: '陈', name: '明', generation: 2, gender: 'male' });
    const all = [mother, child];
    const graphIndex = makeIndex(all, [
      makeRelation('rel-mc', mother.id, child.id, 'biological_parent', true, '母', '子'),
    ]);

    const model = derivePersonFamilyModel(child, all, '陈', graphIndex);
    expect(model.hasParentsOrSiblings).toBe(true);
    expect(model.parentUnit?.topItem.personId).toBe('p-m');
    expect(model.parentUnit?.bottomItem).toBeUndefined();
  });

  it('places motherless children in an independent group instead of attributing them to the first spouse', () => {
    const father = makePerson({ id: 'p-f', surname: '陈', name: '伯温', gender: 'male' });
    const wife = makePerson({ id: 'p-w', surname: '林', name: '氏', gender: 'female' });
    const childWithMother = makePerson({ id: 'p-c1', surname: '陈', name: '长子', gender: 'male', generation: 2 });
    const motherlessChild = makePerson({ id: 'p-c2', surname: '陈', name: '次子', gender: 'male', generation: 2 });
    const all = [father, wife, childWithMother, motherlessChild];
    const graphIndex = makeIndex(all, [
      makeRelation('rel-sp', father.id, wife.id, 'spouse', false, '夫', '妻'),
      makeRelation('rel-fc1', father.id, childWithMother.id, 'biological_parent', true, '父', '子'),
      makeRelation('rel-mc1', wife.id, childWithMother.id, 'biological_parent', false, '母', '子'),
      makeRelation('rel-fc2', father.id, motherlessChild.id, 'biological_parent', true, '父', '子'),
    ]);

    const model = derivePersonFamilyModel(father, all, '陈', graphIndex);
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
    const all = [bioFather, ritualFather, heir];
    const graphIndex = makeIndex(all, [
      makeRelation('rel-bio', bioFather.id, heir.id, 'biological_parent', false, '生父', '子'),
      makeRelation('rel-ritual', ritualFather.id, heir.id, 'ritual_heir', true, '嗣父', '嗣子'),
    ]);

    const heirModel = derivePersonFamilyModel(heir, all, '陈', graphIndex);
    expect(heirModel.parentUnits).toHaveLength(2);
    expect(heirModel.parentUnits.map((u) => u.topItem.personId).sort()).toEqual([
      'p-bio',
      'p-ritual',
    ]);
    expect(
      heirModel.parentUnits.find((u) => u.topItem.personId === 'p-ritual')?.unitLabel
    ).toContain('嗣父母');

    const ritualModel = derivePersonFamilyModel(ritualFather, all, '陈', graphIndex);
    expect(ritualModel.coupleUnits[0]?.children[0]?.personId).toBe('p-heir');
    expect(ritualModel.coupleUnits[0]?.children[0]?.badges).toContain('过继');
  });

  it('displays native parents for a spouse person naturally', () => {
    const husband = makePerson({ id: 'p-h', surname: '陈', name: '兴恕', gender: 'male', generation: 2 });
    const wife = makePerson({ id: 'p-w', surname: '林', name: '玉兰', gender: 'female', generation: 2 });
    const wifeFather = makePerson({ id: 'p-wf', surname: '林', name: '外祖', gender: 'male', generation: 1 });
    const all = [husband, wife, wifeFather];
    const graphIndex = makeIndex(all, [
      makeRelation('rel-sp', husband.id, wife.id, 'spouse', false, '夫', '妻'),
      makeRelation('rel-wf', wifeFather.id, wife.id, 'biological_parent', true, '父', '女'),
    ]);

    const wifeModel = derivePersonFamilyModel(wife, all, '陈', graphIndex);
    expect(wifeModel.parentUnits).toHaveLength(1);
    expect(wifeModel.parentUnits[0]?.topItem.personId).toBe('p-wf');
    expect(wifeModel.coupleUnits).toHaveLength(1);
    // 选中妻子时男方置于顶层 L0，妻子置于 L1（焦点高亮），与横向谱系图层级一致
    expect(wifeModel.coupleUnits[0]?.topItem.personId).toBe('p-h');
    expect(wifeModel.coupleUnits[0]?.bottomItem?.personId).toBe('p-w');
    expect(wifeModel.coupleUnits[0]?.bottomItem?.isFocus).toBe(true);
  });

  it('infers male co-parent at L0 when selecting a wife who shares children without an explicit spouse edge', () => {
    const husband = makePerson({ id: 'p-h', surname: '苏', name: '轼', gender: 'male', generation: 1 });
    const wife = makePerson({ id: 'p-w', surname: '王', name: '弗', gender: 'female', generation: 1 });
    const child = makePerson({ id: 'p-c', surname: '苏', name: '迈', gender: 'male', generation: 2 });
    const all = [husband, wife, child];
    const graphIndex = makeIndex(all, [
      makeRelation('rel-f-c', husband.id, child.id, 'biological_parent', true, '父', '子'),
      makeRelation('rel-m-c', wife.id, child.id, 'biological_parent', false, '母', '子'),
    ]);

    const wifeModel = derivePersonFamilyModel(wife, all, '苏', graphIndex);
    expect(wifeModel.coupleUnits).toHaveLength(1);
    expect(wifeModel.coupleUnits[0]?.topItem.personId).toBe('p-h');
    expect(wifeModel.coupleUnits[0]?.bottomItem?.personId).toBe('p-w');
    expect(wifeModel.coupleUnits[0]?.bottomItem?.isFocus).toBe(true);
    expect(wifeModel.coupleUnits[0]?.children.map((c) => c.personId)).toEqual(['p-c']);
  });

  it('resolves marriage and divorce lifecycle events strictly by relationId without description string guessing', () => {
    const husband = makePerson({ id: 'p-h', surname: '陈', name: '兴恕', gender: 'male' });
    const wife1 = makePerson({ id: 'p-w1', surname: '张', name: '氏', gender: 'female' });
    const wife2 = makePerson({ id: 'p-w2', surname: '李', name: '氏', gender: 'female' });
    const rel1 = makeRelation('rel-sp-1', husband.id, wife1.id, 'spouse', false, '夫', '原配', 0);
    const rel2 = makeRelation('rel-sp-2', husband.id, wife2.id, 'spouse', false, '夫', '继室', 1);
    const all = [husband, wife1, wife2];
    const graphIndex = makeIndex(all, [rel1, rel2], [
      makeEvent('ev-m-1', husband.id, rel1.id, 'marriage', 1965),
      makeEvent('ev-d-1', husband.id, rel1.id, 'divorce', 1972),
      makeEvent('ev-m-2', husband.id, rel2.id, 'marriage', 1975),
      { ...makeEvent('ev-orphan', husband.id, 'rel-unknown', 'marriage', 1999), description: '与李氏结婚' },
    ]);

    const model = derivePersonFamilyModel(husband, all, '陈', graphIndex);
    expect(model.coupleUnits[0]?.lifecycleEvents.marriage?.dateText).toContain('1965');
    expect(model.coupleUnits[0]?.lifecycleEvents.divorce?.dateText).toContain('1972');
    expect(model.coupleUnits[1]?.lifecycleEvents.marriage?.dateText).toContain('1975');
    expect(model.coupleUnits[1]?.lifecycleEvents.divorce).toBeUndefined();
  });

  it('omits clan surname for same-clan members in family relationships while keeping different-surname and spouse surnames (ADR-0072)', () => {
    const father = makePerson({ id: 'p-f', surname: '陈', name: '伯温', gender: 'male' });
    const wife = makePerson({ id: 'p-w', surname: '林', name: '芳', gender: 'female' });
    const sameClanChild = makePerson({ id: 'p-c1', surname: '陈', name: '文昭', gender: 'male', generation: 2 });
    const diffSurnameChild = makePerson({ id: 'p-c2', surname: '王', name: '明', gender: 'male', generation: 2 });
    const all = [father, wife, sameClanChild, diffSurnameChild];
    const graphIndex = makeIndex(all, [
      makeRelation('rel-sp', father.id, wife.id, 'spouse', false, '夫', '妻'),
      makeRelation('rel-fc1', father.id, sameClanChild.id, 'biological_parent', true, '父', '子'),
      makeRelation('rel-mc1', wife.id, sameClanChild.id, 'biological_parent', false, '母', '子'),
      makeRelation('rel-fc2', father.id, diffSurnameChild.id, 'biological_parent', true, '父', '子'),
      makeRelation('rel-mc2', wife.id, diffSurnameChild.id, 'biological_parent', false, '母', '子'),
    ]);

    const model = derivePersonFamilyModel(father, all, '陈', graphIndex);
    expect(model.coupleUnits[0]?.topItem.displayName).toBe('伯温');
    expect(model.coupleUnits[0]?.bottomItem?.displayName).toBe('林芳');
    expect(model.coupleUnits[0]?.children.map((c) => c.displayName)).toEqual([
      '文昭',
      '王明',
    ]);
  });
});
