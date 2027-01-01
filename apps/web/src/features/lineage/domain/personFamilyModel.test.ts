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
import type { PersonDto } from '../api';
import { formatPersonLifespan } from '../utils/personDisplay';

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
      schemaVersion: 2,
      kind: 'date',
      calendar: 'gregorian',
      qualifier: 'exact',
      precision: 'year',
      date: String(year).padStart(4, '0'),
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
    expect(model.totalMemberCount).toBe(0);
    expect(model.parents).toHaveLength(0);
    expect(model.siblings).toHaveLength(0);
    expect(model.spouses).toHaveLength(0);
    expect(model.children).toHaveLength(0);
  });

  it('derives spouses with relationId and children in deterministic order', () => {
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
      makeRelation('rel-c1-f', father.id, child1.id, 'biological_parent', true, '父', '生子', 0),
      makeRelation('rel-c1-w1', wife1.id, child1.id, 'biological_parent', false, '母', '生子', 0),
      makeRelation('rel-c2-f', father.id, child2.id, 'biological_parent', true, '父', '生子', 1),
      makeRelation('rel-c2-w2', wife2.id, child2.id, 'biological_parent', false, '母', '生子', 1),
    ]);

    const model = derivePersonFamilyModel(father, all, '陈', graphIndex);
    expect(model.hasAnyFamily).toBe(true);
    expect(model.totalMemberCount).toBe(4);
    expect(model.parents).toHaveLength(0);
    expect(model.siblings).toHaveLength(0);
    expect(model.spouses.map((s) => ({ id: s.personId, relationId: s.relationId }))).toEqual([
      { id: 'p-w1', relationId: relW1.id },
      { id: 'p-w2', relationId: relW2.id },
    ]);
    expect(model.children.map((c) => c.personId)).toEqual(['p-c1', 'p-c2']);
  });

  it('derives parents and siblings with birth-order rank labels (including focus in ranking and respecting relationTitle)', () => {
    const father = makePerson({ id: 'p-f', surname: '陈', displayName: '陈兴恕', sex: 'male' });
    const mother = makePerson({ id: 'p-m', surname: '张', displayName: '张宗仙', sex: 'female' });
    const child1 = makePerson({ id: 'p-c1', surname: '陈', displayName: '陈洪', sex: 'male' });
    const child2 = makePerson({ id: 'p-c2', surname: '陈', displayName: '陈波', sex: 'male' });
    const child3 = makePerson({ id: 'p-c3', surname: '陈', displayName: '陈涛', sex: 'male' });
    const child4 = makePerson({ id: 'p-c4', surname: '陈', displayName: '陈静', sex: 'female', relationTitle: '掌上明珠' });
    const all = [father, mother, child1, child2, child3, child4];
    const graphIndex = makeIndex(all, [
      makeRelation('rel-parents', father.id, mother.id, 'spouse', false, '夫', '妻'),
      makeRelation('rel-c1-f', father.id, child1.id, 'biological_parent', true, '父', '生子', 0),
      makeRelation('rel-c1-m', mother.id, child1.id, 'biological_parent', false, '母', '生子', 0),
      makeRelation('rel-c2-f', father.id, child2.id, 'biological_parent', true, '父', '生子', 1),
      makeRelation('rel-c2-m', mother.id, child2.id, 'biological_parent', false, '母', '生子', 1),
      makeRelation('rel-c3-f', father.id, child3.id, 'biological_parent', true, '父', '生子', 2),
      makeRelation('rel-c4-f', father.id, child4.id, 'biological_parent', true, '父', '生子', 3),
    ]);

    const model = derivePersonFamilyModel(child2, all, '陈', graphIndex);
    expect(model.hasAnyFamily).toBe(true);
    expect(model.spouses).toHaveLength(0);
    expect(model.children).toHaveLength(0);
    expect(model.parents.map((p) => p.personId)).toEqual(['p-f', 'p-m']);
    expect(model.siblings.map((s) => ({ id: s.personId, role: s.roleLabel, rel: s.relationLabel }))).toEqual([
      { id: 'p-c1', role: '大哥', rel: '' },
      { id: 'p-c3', role: '三弟', rel: '' },
      { id: 'p-c4', role: '妹妹', rel: '' },
    ]);
  });

  it('supports a single parent without spouse', () => {
    const mother = makePerson({ id: 'p-m', surname: '林', displayName: '林婉', sex: 'female' });
    const child = makePerson({ id: 'p-c', surname: '陈', displayName: '陈明', sex: 'male' });
    const all = [mother, child];
    const graphIndex = makeIndex(all, [
      makeRelation('rel-mc', mother.id, child.id, 'biological_parent', true, '母', '生子'),
    ]);

    const model = derivePersonFamilyModel(child, all, '陈', graphIndex);
    expect(model.hasAnyFamily).toBe(true);
    expect(model.parents.map((p) => p.personId)).toEqual(['p-m']);
    expect(model.siblings).toHaveLength(0);
  });

  it('displays both biological and ritual_heir fathers with their traditional relation labels', () => {
    const bioFather = makePerson({ id: 'p-bio', surname: '陈', displayName: '陈生父', sex: 'male' });
    const ritualFather = makePerson({ id: 'p-ritual', surname: '陈', displayName: '陈嗣父', sex: 'male' });
    const heir = makePerson({ id: 'p-heir', surname: '陈', displayName: '陈嗣子', sex: 'male' });
    const all = [bioFather, ritualFather, heir];
    const graphIndex = makeIndex(all, [
      makeRelation('rel-bio', bioFather.id, heir.id, 'biological_parent', false, '生父', '生子'),
      makeRelation('rel-ritual', ritualFather.id, heir.id, 'ritual_heir', true, '嗣父', '承嗣'),
    ]);

    const heirModel = derivePersonFamilyModel(heir, all, '陈', graphIndex);
    expect(heirModel.parents).toHaveLength(2);
    expect(heirModel.parents.map((p) => p.personId).sort()).toEqual(['p-bio', 'p-ritual']);
    expect(heirModel.parents.find((p) => p.personId === 'p-ritual')?.relationLabel).toBe('承嗣');

    const ritualModel = derivePersonFamilyModel(ritualFather, all, '陈', graphIndex);
    expect(ritualModel.children[0]?.personId).toBe('p-heir');
    expect(ritualModel.children[0]?.roleLabel).toBe('之子');
    expect(ritualModel.children[0]?.relationLabel).toBe('承嗣');
  });

  it('displays native parents and husband naturally for a spouse person', () => {
    const husband = makePerson({ id: 'p-h', surname: '陈', displayName: '陈兴恕', sex: 'male' });
    const wife = makePerson({ id: 'p-w', surname: '林', displayName: '林玉兰', sex: 'female' });
    const wifeFather = makePerson({ id: 'p-wf', surname: '林', displayName: '林外祖', sex: 'male' });
    const all = [husband, wife, wifeFather];
    const graphIndex = makeIndex(all, [
      makeRelation('rel-sp', husband.id, wife.id, 'spouse', false, '夫', '妻'),
      makeRelation('rel-wf', wifeFather.id, wife.id, 'biological_parent', true, '父', '生子'),
    ]);

    const wifeModel = derivePersonFamilyModel(wife, all, '陈', graphIndex);
    expect(wifeModel.parents.map((p) => p.personId)).toEqual(['p-wf']);
    expect(wifeModel.spouses.map((s) => s.personId)).toEqual(['p-h']);
  });

  it('appends age to formatPersonLifespan from birthYear/deathYear and clamps living age at 120', () => {
    const deceased = makePerson({
      id: 'p-age-deceased',
      isLiving: false,
      birthYear: 1920,
      deathYear: 1995,
    });
    expect(formatPersonLifespan(deceased)).toBe('1920 - 1995 | 76');

    const ancientLiving = makePerson({
      id: 'p-age-ancient-living',
      isLiving: true,
      birthYear: 1850,
    });
    expect(formatPersonLifespan(ancientLiving)).toBe('1850');
  });

  it('resolves marriage and divorce lifecycle events on spouse rows strictly by relationId', () => {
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
    expect(model.spouses[0]?.relationLabel).toBe('离婚');
    expect(model.spouses[0]?.lifespan).toContain('1965');
    expect(model.spouses[0]?.lifecycleEvents?.marriage?.dateText).toContain('1965');
    expect(model.spouses[0]?.lifecycleEvents?.divorce?.dateText).toContain('1972');
    expect(model.spouses[1]?.relationLabel).toBe('结婚');
    expect(model.spouses[0]?.lifespan).toBe('1965 - 1972');
    expect(model.spouses[1]?.lifespan).toBe('1975');
    expect(model.spouses[1]?.lifecycleEvents?.marriage?.dateText).toContain('1975');
    expect(model.spouses[1]?.lifecycleEvents?.divorce).toBeUndefined();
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

  it('omits clan surname for same-clan members in family tables while keeping different-surname and spouse surnames (ADR-0072)', () => {
    const father = makePerson({ id: 'p-f', surname: '陈', displayName: '伯温', sex: 'male' });
    const wife = makePerson({ id: 'p-w', surname: '林', displayName: '芳', sex: 'female' });
    const sameClanChild = makePerson({ id: 'p-c1', surname: '陈', displayName: '文昭', sex: 'male' });
    const diffSurnameChild = makePerson({ id: 'p-c2', surname: '王', displayName: '王明', sex: 'male' });
    const all = [father, wife, sameClanChild, diffSurnameChild];
    const graphIndex = makeIndex(all, [
      makeRelation('rel-sp', father.id, wife.id, 'spouse', false, '夫', '妻'),
      makeRelation('rel-fc1', father.id, sameClanChild.id, 'biological_parent', true, '父', '生子'),
      makeRelation('rel-mc1', wife.id, sameClanChild.id, 'biological_parent', false, '母', '生子'),
      makeRelation('rel-fc2', father.id, diffSurnameChild.id, 'biological_parent', true, '父', '生子'),
      makeRelation('rel-mc2', wife.id, diffSurnameChild.id, 'biological_parent', false, '母', '生子'),
    ]);

    const model = derivePersonFamilyModel(father, all, '陈', graphIndex);
    expect(model.spouses[0]?.displayName).toBe('林芳');
    expect(model.children.map((c) => c.displayName)).toEqual(['文昭', '王明']);
  });

  it('attaches editableRelation to both parents and children, relationId to spouses, and relative role labels to siblings', () => {
    const father = makePerson({ id: 'p-f', surname: '陈', displayName: '陈伯温', sex: 'male' });
    const mother = makePerson({ id: 'p-m', surname: '王', displayName: '王氏', sex: 'female' });
    const focus = makePerson({ id: 'p-me', surname: '陈', displayName: '陈文昭', sex: 'male' });
    const sibling = makePerson({ id: 'p-sib', surname: '陈', displayName: '陈文远', sex: 'male' });
    const wife = makePerson({ id: 'p-w', surname: '林', displayName: '林芳', sex: 'female' });
    const child = makePerson({ id: 'p-c', surname: '陈', displayName: '陈明', sex: 'male' });
    const all = [father, mother, focus, sibling, wife, child];
    const graphIndex = makeIndex(all, [
      makeRelation('rel-pm', father.id, mother.id, 'spouse', false, '夫', '妻'),
      makeRelation('rel-f-me', father.id, focus.id, 'biological_parent', true, '父', '生子', 1),
      makeRelation('rel-m-me', mother.id, focus.id, 'biological_parent', false, '母', '生子', 1),
      makeRelation('rel-f-sib', father.id, sibling.id, 'biological_parent', true, '父', '生子', 2),
      makeRelation('rel-m-sib', mother.id, sibling.id, 'biological_parent', false, '母', '生子', 2),
      makeRelation('rel-sp', focus.id, wife.id, 'spouse', false, '夫', '妻', 0),
      makeRelation('rel-me-c', focus.id, child.id, 'biological_parent', true, '父', '生子', 1),
      makeRelation('rel-w-c', wife.id, child.id, 'biological_parent', false, '母', '生子', 1),
    ]);

    const model = derivePersonFamilyModel(focus, all, '陈', graphIndex);
    expect(model.totalMemberCount).toBe(5);
    expect(model.parents[0]?.editableRelation).toMatchObject({
      relationId: 'rel-f-me',
      kind: 'biological_parent',
      toRoleLabel: '生子',
    });
    expect(model.parents[1]?.editableRelation).toMatchObject({
      relationId: 'rel-m-me',
      kind: 'biological_parent',
      toRoleLabel: '生子',
    });
    expect(model.siblings[0]?.editableRelation).toBeUndefined();
    expect(model.siblings[0]?.relationId).toBeUndefined();
    expect(model.siblings[0]?.roleLabel).toBe('弟弟');
    expect(model.siblings[0]?.relationLabel).toBe('');
    expect(model.spouses[0]?.relationId).toBe('rel-sp');
    expect(model.spouses[0]?.roleLabel).toBe('配偶');
    expect(model.spouses[0]?.editableRelation).toBeUndefined();
    expect(model.children[0]?.roleLabel).toBe('之子');
    expect(model.children[0]?.relationLabel).toBe('生子');
    expect(model.children[0]?.editableRelation).toMatchObject({
      relationId: 'rel-me-c',
      kind: 'biological_parent',
      toRoleLabel: '生子',
    });
  });

  it('ignores honorific relationTitle (e.g. 曲逆侯) in children roleLabel and normalizes non-canonical toRoleLabel to canonical 13-item labels', () => {
    const father = makePerson({ id: 'p-f', surname: '陈', displayName: '陈父', sex: 'male', relationTitle: '始祖' });
    const son1 = makePerson({ id: 'p-s1', surname: '陈', displayName: '陈平', sex: 'male', relationTitle: '曲逆侯' });
    const son2 = makePerson({ id: 'p-s2', surname: '陈', displayName: '陈买', sex: 'male', relationTitle: '二世曲逆侯' });
    const daughter1 = makePerson({ id: 'p-d1', surname: '陈', displayName: '陈婉', sex: 'female', relationTitle: '郡主' });
    const all = [father, son1, son2, daughter1];
    const graphIndex = makeIndex(all, [
      makeRelation('rel-1', father.id, son1.id, 'biological_parent', true, '父', '长子', 0),
      makeRelation('rel-2', father.id, son2.id, 'adoptive_parent', true, '父', '曲逆侯', 1),
      makeRelation('rel-3', father.id, daughter1.id, 'biological_parent', true, '父', '出嗣', 2),
    ]);

    const fatherModel = derivePersonFamilyModel(father, all, '陈', graphIndex);
    expect(
      fatherModel.children.map((c) => ({
        id: c.personId,
        role: c.roleLabel,
        rel: c.relationLabel,
      })),
    ).toEqual([
      { id: 'p-s1', role: '长子', rel: '生子' },
      { id: 'p-s2', role: '次子', rel: '养子' },
      { id: 'p-d1', role: '之女', rel: '出嗣' },
    ]);

    // Child's parent row also falls back non-canonical toRoleLabel ("长子") to canonical "生子"
    const son1Model = derivePersonFamilyModel(son1, all, '陈', graphIndex);
    expect(son1Model.parents[0]).toMatchObject({
      personId: 'p-f',
      roleLabel: '父亲',
      relationLabel: '生子',
    });
  });
});
