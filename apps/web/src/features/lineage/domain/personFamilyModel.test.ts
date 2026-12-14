import { describe, expect, it } from 'vitest';
import {
  buildLineageGraphIndex,
  type IndexPersonEvent,
  type IndexRelation,
  type LineageGraphIndex,
} from './lineageGraphIndex';
import {
  derivePersonFamilyModel,
  formatPersonLifespan,
  lifecycleEventsFromRelation,
} from './personFamilyModel';
import type { PersonDto } from '../api';

function makePerson(overrides: Partial<PersonDto> & { id: string }): PersonDto {
  return {
    projectId: 'proj-1',
    lineageId: 'branch-1',
    displayName: overrides.displayName ?? overrides.id,
    sex: 'unknown',
    surname: null,
    birthYear: null,
    deathYear: null,
    isLiving: false,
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
  persons: PersonDto[],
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
    const husband = makePerson({ id: 'p-h', surname: '陈', displayName: '陈兴恕', sex: 'male' });
    const wife1 = makePerson({ id: 'p-w1', surname: '张', displayName: '张氏', sex: 'female' });
    const wife2 = makePerson({ id: 'p-w2', surname: '李', displayName: '李氏', sex: 'female' });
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
    const husband = makePerson({ id: 'p-h', surname: '陈', displayName: '陈兴恕', sex: 'male' });
    const wife = makePerson({ id: 'p-w', surname: '张', displayName: '张氏', sex: 'female' });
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
    const solo = makePerson({ id: 'solo', surname: '陈', displayName: '陈独' });
    const model = derivePersonFamilyModel(solo, [solo], '陈', makeIndex([solo]));
    expect(model.hasAnyFamily).toBe(false);
    expect(model.coupleUnits).toHaveLength(0);
    expect(model.parentUnits).toHaveLength(0);
    expect(model.parentUnit).toBeNull();
  });

  it('uses spouse relations for couple units and parent relations for children', () => {
    const father = makePerson({ id: 'p-f', surname: '陈', displayName: '陈兴恕', sex: 'male' });
    const wife1 = makePerson({ id: 'p-w1', surname: '张', displayName: '张氏', sex: 'female' });
    const wife2 = makePerson({ id: 'p-w2', surname: '李', displayName: '李氏', sex: 'female' });
    const child1 = makePerson({ id: 'p-c1', surname: '陈', displayName: '陈洪', sex: 'male' });
    const child2 = makePerson({ id: 'p-c2', surname: '陈', displayName: '陈波', sex: 'male' });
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
    const father = makePerson({ id: 'p-f', surname: '陈', displayName: '陈兴恕', sex: 'male' });
    const mother = makePerson({ id: 'p-m', surname: '张', displayName: '张宗仙', sex: 'female' });
    const child1 = makePerson({ id: 'p-c1', surname: '陈', displayName: '陈洪', sex: 'male' });
    const child2 = makePerson({ id: 'p-c2', surname: '陈', displayName: '陈波', sex: 'male' });
    const all = [father, mother, child1, child2];
    const graphIndex = makeIndex(all, [
      makeRelation('rel-parents', father.id, mother.id, 'spouse', false, '夫', '妻'),
      makeRelation('rel-c1-f', father.id, child1.id, 'biological_parent', true, '父', '子', 0),
      makeRelation('rel-c1-m', mother.id, child1.id, 'biological_parent', false, '母', '子', 0),
      makeRelation('rel-c2-f', father.id, child2.id, 'biological_parent', true, '父', '子', 1),
      makeRelation('rel-c2-m', mother.id, child2.id, 'biological_parent', false, '母', '子', 1),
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
    const mother = makePerson({ id: 'p-m', surname: '林', displayName: '林婉', sex: 'female' });
    const child = makePerson({ id: 'p-c', surname: '陈', displayName: '陈明', sex: 'male' });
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
    const father = makePerson({ id: 'p-f', surname: '陈', displayName: '陈伯温', sex: 'male' });
    const wife = makePerson({ id: 'p-w', surname: '林', displayName: '林氏', sex: 'female' });
    const childWithMother = makePerson({ id: 'p-c1', surname: '陈', displayName: '陈长子', sex: 'male' });
    const motherlessChild = makePerson({ id: 'p-c2', surname: '陈', displayName: '陈次子', sex: 'male' });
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
    const bioFather = makePerson({ id: 'p-bio', surname: '陈', displayName: '陈生父', sex: 'male' });
    const ritualFather = makePerson({ id: 'p-ritual', surname: '陈', displayName: '陈嗣父', sex: 'male' });
    const heir = makePerson({ id: 'p-heir', surname: '陈', displayName: '陈嗣子', sex: 'male' });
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
    const husband = makePerson({ id: 'p-h', surname: '陈', displayName: '陈兴恕', sex: 'male' });
    const wife = makePerson({ id: 'p-w', surname: '林', displayName: '林玉兰', sex: 'female' });
    const wifeFather = makePerson({ id: 'p-wf', surname: '林', displayName: '林外祖', sex: 'male' });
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
    const husband = makePerson({ id: 'p-h', surname: '苏', displayName: '苏轼', sex: 'male' });
    const wife = makePerson({ id: 'p-w', surname: '王', displayName: '王弗', sex: 'female' });
    const child = makePerson({ id: 'p-c', surname: '苏', displayName: '苏迈', sex: 'male' });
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

  it('appends age to formatPersonLifespan from birthYear/deathYear and clamps living age at 120', () => {
    const deceased = makePerson({
      id: 'p-age-deceased',
      isLiving: false,
      birthYear: 1920,
      deathYear: 1995,
    });
    expect(formatPersonLifespan(deceased)).toBe('1920 – 1995 | 75');

    const ancientLiving = makePerson({
      id: 'p-age-ancient-living',
      isLiving: true,
      birthYear: 1850,
    });
    expect(formatPersonLifespan(ancientLiving)).toBe('1850 – 存');
  });

  it('resolves marriage and divorce lifecycle events strictly by relationId without description string guessing', () => {
    const husband = makePerson({ id: 'p-h', surname: '陈', displayName: '陈兴恕', sex: 'male' });
    const wife1 = makePerson({ id: 'p-w1', surname: '张', displayName: '张氏', sex: 'female' });
    const wife2 = makePerson({ id: 'p-w2', surname: '李', displayName: '李氏', sex: 'female' });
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

  it('preserves subType on couple lifecycle event summaries', () => {
    const husband = makePerson({ id: 'p-h', surname: '陈', displayName: '陈兴恕', sex: 'male' });
    const wife = makePerson({ id: 'p-w', surname: '张', displayName: '张氏', sex: 'female' });
    const rel = makeRelation('rel-sp-1', husband.id, wife.id, 'spouse', false, '夫', '妻', 0);
    const graphIndex = makeIndex([husband, wife], [rel], [
      { ...makeEvent('ev-m-1', husband.id, rel.id, 'marriage', 1965), subType: '冥婚' },
    ]);

    const events = lifecycleEventsFromRelation(graphIndex, rel.id);
    expect(events.marriage?.subType).toBe('冥婚');
  });

  it('omits clan surname for same-clan members in family relationships while keeping different-surname and spouse surnames (ADR-0072)', () => {
    const father = makePerson({ id: 'p-f', surname: '陈', displayName: '伯温', sex: 'male' });
    const wife = makePerson({ id: 'p-w', surname: '林', displayName: '芳', sex: 'female' });
    const sameClanChild = makePerson({ id: 'p-c1', surname: '陈', displayName: '文昭', sex: 'male' });
    const diffSurnameChild = makePerson({ id: 'p-c2', surname: '王', displayName: '王明', sex: 'male' });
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

  it('attaches relationMeta to spouse/parent/child but omits it on siblings and focus (ADR-0087)', () => {
    const father = makePerson({ id: 'p-f', surname: '陈', displayName: '陈伯温', sex: 'male' });
    const mother = makePerson({ id: 'p-m', surname: '王', displayName: '王氏', sex: 'female' });
    const focus = makePerson({ id: 'p-me', surname: '陈', displayName: '陈文昭', sex: 'male' });
    const sibling = makePerson({ id: 'p-sib', surname: '陈', displayName: '陈文远', sex: 'male' });
    const wife = makePerson({ id: 'p-w', surname: '林', displayName: '林芳', sex: 'female' });
    const child = makePerson({ id: 'p-c', surname: '陈', displayName: '陈明', sex: 'male' });
    const all = [father, mother, focus, sibling, wife, child];
    const graphIndex = makeIndex(all, [
      makeRelation('rel-pm', father.id, mother.id, 'spouse', false, '夫', '妻'),
      makeRelation('rel-f-me', father.id, focus.id, 'biological_parent', true, '父', '子', 1),
      makeRelation('rel-m-me', mother.id, focus.id, 'biological_parent', false, '母', '子', 1),
      makeRelation('rel-f-sib', father.id, sibling.id, 'biological_parent', true, '父', '子', 2),
      makeRelation('rel-m-sib', mother.id, sibling.id, 'biological_parent', false, '母', '子', 2),
      makeRelation('rel-sp', focus.id, wife.id, 'spouse', false, '夫', '妻', 0),
      makeRelation('rel-me-c', focus.id, child.id, 'biological_parent', true, '父', '子', 1),
      makeRelation('rel-w-c', wife.id, child.id, 'biological_parent', false, '母', '子', 1),
    ]);

    const model = derivePersonFamilyModel(focus, all, '陈', graphIndex);
    expect(model.totalMemberCount).toBe(5);
    expect(model.coupleUnits[0]?.topItem.relationMeta).toBeUndefined();
    expect(model.coupleUnits[0]?.bottomItem?.relationMeta).toMatchObject({
      relationId: 'rel-sp',
      role: 'spouse',
      kind: 'spouse',
    });
    expect(model.coupleUnits[0]?.children[0]?.relationMeta).toMatchObject({
      relationId: 'rel-me-c',
      role: 'child',
      kind: 'biological_parent',
      isPrimary: true,
    });
    expect(model.parentUnits[0]?.topItem.relationMeta).toMatchObject({
      relationId: 'rel-f-me',
      role: 'parent',
      kind: 'biological_parent',
      isPrimary: true,
    });
    expect(model.parentUnits[0]?.bottomItem?.relationMeta).toMatchObject({
      relationId: 'rel-m-me',
      role: 'parent',
      kind: 'biological_parent',
    });
    const sibItem = model.parentUnits[0]?.children.find((c) => c.personId === sibling.id);
    expect(sibItem).toBeDefined();
    expect(sibItem?.relationMeta).toBeUndefined();
  });
});
