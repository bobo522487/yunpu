import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, test } from 'vitest';
import type { PersonDto, PersonEventDto, PersonNameDto } from '../api.ts';
import { buildLineageGraphIndex } from './lineageGraphIndex.ts';
import { buildPersonDetailSections, createLineageReadModel } from './lineageReadModel.ts';

function makePerson(
  partial: Partial<PersonDto> & Pick<PersonDto, 'id' | 'displayName'>,
): PersonDto {
  return {
    projectId: 'proj-1',
    lineageId: 'chart-1',
    sex: 'male',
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
    ...partial,
  };
}

function makeName(
  partial: Partial<PersonNameDto> & Pick<PersonNameDto, 'id' | 'personId' | 'kind' | 'value'>,
): PersonNameDto {
  return {
    projectId: 'proj-1',
    surname: null,
    label: null,
    isPrimary: false,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
    ...partial,
  };
}

function makeEvent(
  partial: Partial<PersonEventDto> & Pick<PersonEventDto, 'id' | 'personId' | 'type'>,
): PersonEventDto {
  return {
    projectId: 'proj-1',
    relationId: null,
    structuredDate: null,
    structuredPlace: null,
    description: null,
    sortOrder: 0,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
    ...partial,
  };
}

function makeGregorianYear(year: number) {
  return {
    schemaVersion: 2 as const,
    kind: 'date' as const,
    calendar: 'gregorian' as const,
    qualifier: 'exact' as const,
    precision: 'year' as const,
    date: String(year).padStart(4, '0'),
  };
}

describe('LineageReadModel — unified read interface over Person & LineageGraphIndex', () => {
  test('derives display, chronological children, rank labels, spouse order, and descendant exclusion from one indexed model', () => {
    const father = makePerson({
      id: 'p-father',
      surname: '陈',
      displayName: '陈伯温',
      biography: '耕读传家',
      names: [
        makeName({ id: 'pn-father', personId: 'p-father', kind: 'formal', value: '陈伯温', surname: '陈', isPrimary: true }),
        makeName({ id: 'a1', personId: 'p-father', kind: 'courtesy', value: '子明', label: '字' }),
      ],
      events: [makeEvent({ id: 'ev-1', personId: 'p-father', type: 'career', description: '任县丞' })],
    });
    const spouse1 = makePerson({
      id: 'p-spouse-1',
      surname: '林',
      displayName: '林淑贞',
      sex: 'female',
    });
    const spouse2 = makePerson({
      id: 'p-spouse-2',
      surname: '王',
      displayName: '王氏',
      sex: 'female',
    });
    // Younger son has lower relation sortOrder, older son has earlier birth year -> chronological sort puts older first
    const sonYounger = makePerson({
      id: 'p-son-2',
      surname: '陈',
      displayName: '陈仲礼',
      birthYear: 1925,
      events: [
        makeEvent({
          id: 'ev-birth-2',
          personId: 'p-son-2',
          type: 'birth',
          structuredDate: makeGregorianYear(1925),
        }),
      ],
    });
    const sonOlder = makePerson({
      id: 'p-son-1',
      surname: '陈',
      displayName: '陈元亮',
      birthYear: 1920,
      events: [
        makeEvent({
          id: 'ev-birth-1',
          personId: 'p-son-1',
          type: 'birth',
          structuredDate: makeGregorianYear(1920),
        }),
      ],
    });
    const grandson = makePerson({
      id: 'p-grandson',
      surname: '陈',
      displayName: '陈季常',
    });

    const persons = [father, spouse1, spouse2, sonYounger, sonOlder, grandson];
    const graphIndex = buildLineageGraphIndex({
      persons: persons.map((p) => ({ id: p.id })),
      projections: [
        { personId: father.id, primaryPath: '0', generation: 0 },
        { personId: sonOlder.id, primaryPath: '0.0', generation: 1 },
        { personId: sonYounger.id, primaryPath: '0.1', generation: 1 },
        { personId: grandson.id, primaryPath: '0.0.0', generation: 2 },
      ],
      relations: [
        {
          id: 'rel-sp-1',
          fromPersonId: father.id,
          toPersonId: spouse1.id,
          kind: 'spouse',
          isPrimary: false,
          fromRoleLabel: '夫',
          toRoleLabel: '妻子',
          sortOrder: 0,
        },
        {
          id: 'rel-sp-2',
          fromPersonId: father.id,
          toPersonId: spouse2.id,
          kind: 'spouse',
          isPrimary: false,
          fromRoleLabel: '夫',
          toRoleLabel: '妻子',
          sortOrder: 1,
        },
        {
          id: 'rel-c-1',
          fromPersonId: father.id,
          toPersonId: sonOlder.id,
          kind: 'biological_parent',
          isPrimary: true,
          fromRoleLabel: null,
          toRoleLabel: '生子',
          sortOrder: 1,
        },
        {
          id: 'rel-c-2',
          fromPersonId: father.id,
          toPersonId: sonYounger.id,
          kind: 'biological_parent',
          isPrimary: true,
          fromRoleLabel: null,
          toRoleLabel: '生子',
          sortOrder: 0,
        },
        {
          id: 'rel-gc-1',
          fromPersonId: sonOlder.id,
          toPersonId: grandson.id,
          kind: 'biological_parent',
          isPrimary: true,
          fromRoleLabel: null,
          toRoleLabel: '生子',
          sortOrder: 0,
        },
      ],
    });

    const model = createLineageReadModel(persons, graphIndex, '陈');

    // Chronological child ordering (1920 before 1925)
    assert.deepEqual(
      model.getChildren(father.id).map((c) => c.id),
      [sonOlder.id, sonYounger.id],
    );

    // Rank labels
    assert.equal(model.getRankLabel(father.id), '始祖');
    assert.equal(model.getRankLabel(sonOlder.id), '长子');
    assert.equal(model.getRankLabel(sonYounger.id), '次子');
    assert.equal(model.getRankLabel(grandson.id), '之子');
    assert.equal(model.getRankLabel(spouse1.id), '');

    // Spouse ordering & attached spouse detection
    assert.equal(model.isAttachedSpouse(spouse1.id), true);
    assert.equal(model.isAttachedSpouse(father.id), false);
    assert.equal(model.getSpouseAnchorId(spouse1.id), father.id);
    assert.deepEqual(
      model.getSpouses(father.id).map((s) => s.id),
      [spouse1.id, spouse2.id],
    );
    assert.equal(model.getSpouseOrderIndex(spouse1.id), 1);
    assert.equal(model.getSpouseOrderIndex(spouse2.id), 2);

    // Descendant exclusion BFS
    assert.deepEqual(
      Array.from(model.getDescendantExclusionSet(father.id)).sort(),
      [father.id, grandson.id, sonOlder.id, sonYounger.id].sort(),
    );

    // Display bundle
    const display = model.getDisplay(father.id);
    assert.equal(display.displayName, '陈伯温');
    assert.equal(display.aliasItems.length, 1);
    assert.match(display.aliasesText, /子明/);

    // Family units & timeline & biography
    const family = model.getFamilyUnits(father.id);
    assert.ok(family);
    assert.equal(model.getPersonalEvents(father.id).length, 1);
  });

  test('getSummary stitches aliases, rank, spouses, biography, and children; falls back when empty', () => {
    const p1 = makePerson({
      id: 'p1',
      surname: '陈',
      displayName: '陈伯温',
      biography: '耕读传家',
    });
    const child = makePerson({
      id: 'p-child',
      surname: '陈',
      displayName: '陈元亮',
    });
    const p2 = makePerson({
      id: 'p2',
      displayName: '某',
    });
    const graphIndex = buildLineageGraphIndex({
      persons: [{ id: p1.id }, { id: child.id }, { id: p2.id }],
      projections: [
        { personId: p1.id, primaryPath: '0', generation: 0 },
        { personId: child.id, primaryPath: '0.0', generation: 1 },
        { personId: p2.id, primaryPath: '1', generation: 1 },
      ],
      relations: [
        {
          id: 'rel-1',
          fromPersonId: p1.id,
          toPersonId: child.id,
          kind: 'biological_parent',
          isPrimary: true,
          fromRoleLabel: null,
          toRoleLabel: '生子',
          sortOrder: 0,
        },
      ],
    });
    const model = createLineageReadModel([p1, child, p2], graphIndex, '陈');

    const summary = model.getSummary(p1.id);
    assert.match(summary, /始祖/);
    assert.match(summary, /耕读传家/);
    assert.match(summary, /子：元亮/);

    // Detached person with no rank override and no facts
    const emptyModel = createLineageReadModel([p2], buildLineageGraphIndex({ persons: [], relations: [] }), '');
    assert.equal(
      emptyModel.getSummary(p2.id, { rankOverride: '' }),
      '世系谱名录存录，待补传记。',
    );
  });

  test('enforces unidirectional seam with zero reverse imports from lineageReadModel', () => {
    const downstreamFiles = [
      resolve(__dirname, '../utils/personDisplay.ts'),
      resolve(__dirname, './personFamilyModel.ts'),
      resolve(__dirname, './addRelativeForm.ts'),
      resolve(__dirname, './lineageGraphIndex.ts'),
    ];
    for (const filePath of downstreamFiles) {
      const content = readFileSync(filePath, 'utf8');
      assert.equal(
        content.includes('lineageReadModel'),
        false,
        `${filePath} must not import lineageReadModel`,
      );
    }
  });
});

describe('buildPersonDetailSections (ADR-0091)', () => {
  test('filters out birth/death/burial vital events and aggregates aliases, attributes, and non-vital events', () => {
    const result = buildPersonDetailSections({
      aliases: [{ id: 'a1', type: 'courtesy', surname: '陈', name: '子明' }],
      personalEvents: [
        {
          id: 'e-birth',
          eventType: 'birth',
          sourceId: 'e-birth',
          targetPersonId: 'per-1',
          title: '出生',
          yearLabel: '1920',
          structuredDate: makeGregorianYear(1920),
          structuredPlace: null,
          sortOrder: 0,
        },
        {
          id: 'e-edu',
          eventType: 'education',
          sourceId: 'e-edu',
          targetPersonId: 'per-1',
          title: '教育',
          yearLabel: '1938',
          structuredDate: makeGregorianYear(1938),
          structuredPlace: null,
          sortOrder: 1,
        },
        {
          id: 'e-death',
          eventType: 'death',
          sourceId: 'e-death',
          targetPersonId: 'per-1',
          title: '去世',
          yearLabel: '1995',
          structuredDate: makeGregorianYear(1995),
          structuredPlace: null,
          sortOrder: 2,
        },
      ],
      familyModel: null,
      attributes: [
        {
          id: 'attr-1',
          projectId: 'p1',
          personId: 'per-1',
          kind: 'custom',
          label: null,
          valuePlain: '教师',
          visibility: 'public',
          origin: 'asserted',
          validPeriod: null,
          metadata: null,
          sortOrder: 0,
          createdAt: '2026-01-01T00:00:00Z',
          updatedAt: '2026-01-01T00:00:00Z',
        },
      ],
      personBirthYear: 1920,
    });

    assert.equal(result.aliases.length, 1);
    assert.equal(result.attributes.length, 1);
    assert.equal(result.basicInfoCount, 2);
    assert.deepEqual(
      result.events.map((e) => e.id),
      ['e-edu'],
    );
    assert.equal(result.totalCount, 3);
  });

  test('filters primary burial shown in vitals while preserving additional burial records (e.g. reburial) in events', () => {
    const result = buildPersonDetailSections({
      aliases: [],
      personalEvents: [
        {
          id: 'e-burial-1',
          eventType: 'burial',
          sourceId: 'e-burial-1',
          targetPersonId: 'per-1',
          title: '安葬',
          yearLabel: '1995',
          structuredDate: makeGregorianYear(1995),
          structuredPlace: null,
          detailText: '初葬老山',
          sortOrder: 0,
        },
        {
          id: 'e-burial-2',
          eventType: 'burial',
          sourceId: 'e-burial-2',
          targetPersonId: 'per-1',
          title: '安葬',
          yearLabel: '2010',
          structuredDate: makeGregorianYear(2010),
          structuredPlace: null,
          detailText: '迁葬新陵',
          sortOrder: 1,
        },
      ],
      familyModel: null,
      attributes: [],
      personBirthYear: 1920,
      primaryBurialEventId: 'e-burial-1',
    });

    assert.deepEqual(
      result.events.map((e) => e.id),
      ['e-burial-2'],
    );
  });
});
