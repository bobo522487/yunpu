import { describe, expect, it } from 'vitest';
import type { PersonDto } from '../../lineage/api';
import {
  buildLineageGraphIndex,
  type IndexRelation,
} from '../../lineage/domain/lineageGraphIndex';
import type { CatalogLineageNode } from '../types';
import {
  appendNoHeirNoteIfNeeded,
  buildBookLineagePlan,
  shouldAppendNoHeirNote,
} from './bookLineageOrdering';

function makePerson(
  id: string,
  givenName: string,
  opts: {
    sex?: 'male' | 'female' | 'other' | 'unknown';
    birthYear?: number;
    isLiving?: boolean;
    biography?: string | null;
  } = {},
): PersonDto {
  const events: PersonDto['events'] = [];
  if (opts.birthYear !== undefined) {
    events.push({
      id: `evt-birth-${id}`,
      projectId: 'proj-1',
      personId: id,
      relationId: null,
      type: 'birth',
      subType: null,
      structuredDate: {
        schemaVersion: 1,
        kind: 'date',
        qualifier: 'exact',
        precision: 'year',
        calendar: 'gregorian',
        parts: { year: opts.birthYear },
      },
      structuredPlace: null,
      description: null,
      sortOrder: 0,
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
    } as unknown as NonNullable<PersonDto['events']>[number]);
  }
  return {
    id,
    projectId: 'proj-1',
    lineageId: 'lin-1',
    surname: '陈',
    givenName,
    displayName: `陈${givenName}`,
    sex: opts.sex ?? 'male',
    isLiving: opts.isLiving ?? false,
    privacy: 'family',
    biography: opts.biography ?? null,
    biographySource: null,
    avatarKey: null,
    version: 1,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
    names: [],
    events,
  } as unknown as PersonDto;
}

function makeRel(
  id: string,
  fromPersonId: string,
  toPersonId: string,
  opts: {
    kind?: IndexRelation['kind'];
    isPrimary?: boolean;
    fromRoleLabel?: string | null;
    toRoleLabel?: string | null;
    sortOrder?: number | null;
  } = {},
): IndexRelation {
  return {
    id,
    fromPersonId,
    toPersonId,
    kind: opts.kind ?? 'biological_parent',
    isPrimary: opts.isPrimary ?? true,
    fromRoleLabel: opts.fromRoleLabel ?? '父',
    toRoleLabel: opts.toRoleLabel ?? null,
    sortOrder: opts.sortOrder ?? 0,
  };
}

const BASE_NODE: CatalogLineageNode = {
  id: 'node-1',
  nodeType: 'lineage',
  totalTitle: '文祥公支谱',
  eyebrowTitle: '文祥公支谱',
  chartId: 'lin-1',
  chartName: '文祥公支',
  startMemberId: 'root',
  startMemberName: '文祥',
  descendantScope: 'all',
  indexConfig: { enabled: true, inToc: true, tocTitle: '族丁检索表' },
  diaoxianConfig: { enabled: true, inToc: true, tocTitle: '吊线图' },
  shixiConfig: { enabled: true, inToc: true, tocTitle: '谱系表' },
};

describe('bookLineageOrdering (ADR-0141)', () => {
  it('orders by branch first (DFS) then by generation stably, respecting birthDate and sons_first vs birth_mixed', () => {
    const persons = [
      makePerson('root', '文祥', { birthYear: 1900 }),
      // Deliberately scrambled order in array
      makePerson('b2', '次房', { birthYear: 1925 }),
      makePerson('b1', '长房', { birthYear: 1920 }),
      makePerson('b1-d1', '长女', { sex: 'female', birthYear: 1942 }),
      makePerson('b1-s2', '长房次子', { birthYear: 1946 }),
      makePerson('b1-s1', '长房长子', { birthYear: 1944 }),
      makePerson('b2-s1', '二房长子', { birthYear: 1948 }),
    ];
    const relations: IndexRelation[] = [
      // Raw DB order has b2 before b1, and s2 before s1
      makeRel('r1', 'root', 'b2', { sortOrder: 1 }),
      makeRel('r2', 'root', 'b1', { sortOrder: 0 }),
      makeRel('r3', 'b1', 'b1-s2', { sortOrder: 2 }),
      makeRel('r4', 'b1', 'b1-d1', { sortOrder: 0 }),
      makeRel('r5', 'b1', 'b1-s1', { sortOrder: 1 }),
      makeRel('r6', 'b2', 'b2-s1', { sortOrder: 0 }),
    ];
    const graphIndex = buildLineageGraphIndex({ persons, relations });

    // 1. Default: by_branch + sons_first
    const branchSonsFirst = buildBookLineagePlan({
      allPersons: persons,
      node: BASE_NODE,
      graphIndex,
      lineageEntryOrder: 'by_branch',
      childrenOrderPolicy: 'sons_first',
    });
    expect(branchSonsFirst.orderedPersons.map((p) => p.id)).toEqual([
      'root',
      'b1',
      'b1-s1',
      'b1-s2',
      'b1-d1',
      'b2',
      'b2-s1',
    ]);
    // Branch headers on >= 2 top-level branches
    expect(branchSonsFirst.branchHeaderByPersonId.get('b1')).toBe('长房 · 长房支');
    expect(branchSonsFirst.branchHeaderByPersonId.get('b2')).toBe('二房 · 次房支');
    expect(branchSonsFirst.branchHeaderByPersonId.get('root')).toBeUndefined();

    // 2. by_branch + birth_mixed (daughter born 1942 comes before sons 1944/1946)
    const branchMixed = buildBookLineagePlan({
      allPersons: persons,
      node: BASE_NODE,
      graphIndex,
      lineageEntryOrder: 'by_branch',
      childrenOrderPolicy: 'birth_mixed',
    });
    expect(branchMixed.orderedPersons.map((p) => p.id)).toEqual([
      'root',
      'b1',
      'b1-d1',
      'b1-s1',
      'b1-s2',
      'b2',
      'b2-s1',
    ]);

    // 3. by_generation + sons_first: generations monotonic, within each generation strictly branch -> rank
    const byGen = buildBookLineagePlan({
      allPersons: persons,
      node: BASE_NODE,
      graphIndex,
      lineageEntryOrder: 'by_generation',
      childrenOrderPolicy: 'sons_first',
    });
    expect(byGen.orderedPersons.map((p) => p.id)).toEqual([
      'root',
      'b1',
      'b2',
      'b1-s1',
      'b1-s2',
      'b1-d1',
      'b2-s1',
    ]);
    // No branch divider headers in by_generation mode
    expect(byGen.branchHeaderByPersonId.size).toBe(0);
  });

  it('places adopted-out (出继) child exclusively under adoptive branch while annotating biological father', () => {
    const persons = [
      makePerson('root', '始祖', { birthYear: 1900 }),
      makePerson('b1', '大房', { birthYear: 1920 }),
      makePerson('b2', '二房', { birthYear: 1922 }),
      makePerson('c1', '承嗣子', { birthYear: 1945 }),
    ];
    // c1 is biologically b1's son, but adopted as primary heir of b2 (嗣父)
    const relations: IndexRelation[] = [
      makeRel('r1', 'root', 'b1', { sortOrder: 0 }),
      makeRel('r2', 'root', 'b2', { sortOrder: 1 }),
      makeRel('r3', 'b1', 'c1', {
        kind: 'biological_parent',
        isPrimary: false,
        toRoleLabel: '出嗣',
      }),
      makeRel('r4', 'b2', 'c1', {
        kind: 'adoptive_parent',
        isPrimary: true,
        toRoleLabel: '承嗣',
      }),
    ];
    const graphIndex = buildLineageGraphIndex({ persons, relations });
    const plan = buildBookLineagePlan({
      allPersons: persons,
      node: BASE_NODE,
      graphIndex,
      lineageEntryOrder: 'by_branch',
      childrenOrderPolicy: 'sons_first',
    });

    // c1 must appear under b2, NOT b1
    expect(plan.orderedPersons.map((p) => p.id)).toEqual([
      'root',
      'b1',
      'b2',
      'c1',
    ]);
    // b1's children list retains c1 with 出嗣 annotation
    const b1Kids = plan.childrenRefsByParentId.get('b1') ?? [];
    expect(b1Kids).toHaveLength(1);
    expect(b1Kids[0]).toMatchObject({
      id: 'c1',
      name: '承嗣子',
      isSecondary: true,
      kinshipKind: 'adopted_out',
      annotation: '出嗣二房',
    });
    // b2's children list has c1 as primary child
    const b2Kids = plan.childrenRefsByParentId.get('b2') ?? [];
    expect(b2Kids).toHaveLength(1);
    expect(b2Kids[0]).toMatchObject({
      id: 'c1',
      isSecondary: false,
    });
  });

  it('places dual-heir (兼祧) biography under primary branch and keeps cross-ref under secondary branch', () => {
    const persons = [
      makePerson('root', '始祖', { birthYear: 1900 }),
      makePerson('b1', '大房', { birthYear: 1920 }),
      makePerson('b2', '二房', { birthYear: 1922 }),
      makePerson('c1', '兼祧子', { birthYear: 1945 }),
    ];
    const relations: IndexRelation[] = [
      makeRel('r1', 'root', 'b1', { sortOrder: 0 }),
      makeRel('r2', 'root', 'b2', { sortOrder: 1 }),
      makeRel('r3', 'b1', 'c1', {
        kind: 'biological_parent',
        isPrimary: true,
        toRoleLabel: '生子',
      }),
      makeRel('r4', 'b2', 'c1', {
        kind: 'ritual_heir',
        isPrimary: false,
        toRoleLabel: '兼祧',
      }),
    ];
    const graphIndex = buildLineageGraphIndex({ persons, relations });
    const plan = buildBookLineagePlan({
      allPersons: persons,
      node: BASE_NODE,
      graphIndex,
      lineageEntryOrder: 'by_branch',
      childrenOrderPolicy: 'sons_first',
    });

    // Biography appears once, under b1 (primary)
    expect(plan.orderedPersons.map((p) => p.id)).toEqual([
      'root',
      'b1',
      'c1',
      'b2',
    ]);
    // b2 retains secondary 兼祧 cross-reference
    const b2Kids = plan.childrenRefsByParentId.get('b2') ?? [];
    expect(b2Kids).toHaveLength(1);
    expect(b2Kids[0]).toMatchObject({
      id: 'c1',
      name: '兼祧子',
      isSecondary: true,
      kinshipKind: 'dual_heir',
      annotation: '兼祧',
    });
  });

  it('triggers 无传 auto-note strictly for deceased childless males without manual biography', () => {
    const deceasedMale = makePerson('m1', '无后公', {
      sex: 'male',
      isLiving: false,
    });
    const livingMale = makePerson('m2', '在世公', {
      sex: 'male',
      isLiving: true,
    });
    const deceasedFemale = makePerson('f1', '出嫁女', {
      sex: 'female',
      isLiving: false,
    });

    expect(
      shouldAppendNoHeirNote({
        person: deceasedMale,
        hasAnyChild: false,
        useManualBio: false,
        summaryText: '生于民国十年。',
      }),
    ).toBe(true);
    expect(
      shouldAppendNoHeirNote({
        person: deceasedMale,
        hasAnyChild: true,
        useManualBio: false,
        summaryText: '生于民国十年。',
      }),
    ).toBe(false);
    expect(
      shouldAppendNoHeirNote({
        person: deceasedMale,
        hasAnyChild: false,
        useManualBio: true,
        summaryText: '手工传记内容。',
      }),
    ).toBe(false);
    expect(
      shouldAppendNoHeirNote({
        person: livingMale,
        hasAnyChild: false,
        useManualBio: false,
        summaryText: '生于1990年。',
      }),
    ).toBe(false);
    expect(
      shouldAppendNoHeirNote({
        person: deceasedFemale,
        hasAnyChild: false,
        useManualBio: false,
        summaryText: '适王氏。',
      }),
    ).toBe(false);

    expect(appendNoHeirNoteIfNeeded('生于民国十年。', true)).toBe(
      '生于民国十年。无传。',
    );
    expect(appendNoHeirNoteIfNeeded('', true)).toBe('无传。');
  });

  it('returns empty plan instead of silently falling back when startMemberId is missing', () => {
    const persons = [
      makePerson('root', '始祖', { birthYear: 1900 }),
      makePerson('b1', '大房', { birthYear: 1920 }),
    ];
    const relations: IndexRelation[] = [makeRel('r1', 'root', 'b1')];
    const graphIndex = buildLineageGraphIndex({ persons, relations });
    const plan = buildBookLineagePlan({
      allPersons: persons,
      node: { ...BASE_NODE, startMemberId: 'deleted-person-id' },
      graphIndex,
    });
    expect(plan.orderedPersons).toEqual([]);
    expect(plan.dfsPersons).toEqual([]);
  });
});
